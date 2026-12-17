import { makeSituation } from '../testing/situations';
import { addArea, createSimulacrumIndex, isLocalBuilder, isMirroredRoom, simulacrumLookup, simulacrumMonsterLookup, type SimulacrumIndex } from './simulacrumLookup';

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });

const FIRE = {
  sections: [
    { kind: 'rooms', rooms: [{ vnum: 20001, name: 'The Cinder Hall' }, { vnum: 20002, name: 'The Forge' }] },
    {
      kind: 'mobiles',
      mobiles: [
        { vnum: 20050, name: 'imp fire', shortDescr: 'a fire imp', level: 3, act: 33 },
        { vnum: 20055, name: 'blacksmith weathered', shortDescr: 'a weathered blacksmith', level: 10, act: 1 },
      ],
    },
    { kind: 'objects', objects: [{ vnum: 20070, name: 'sword iron', shortDescr: 'an iron sword', itemType: 'weapon', cost: 40 }, { vnum: 20071, name: 'ember', shortDescr: 'a glowing ember', itemType: 'treasure', cost: 1 }] },
    { kind: 'shops', shops: [{ keeper: 20055 }] },
    {
      kind: 'resets',
      resets: [
        { command: 'M', arg1: 20050, arg3: 20001 },
        { command: 'M', arg1: 20055, arg3: 20002 },
        { command: 'G', arg1: 20070 },
        { command: 'O', arg1: 20071, arg3: 20001 },
        { command: 'D', arg1: 20001, arg2: 1, arg3: 1 },
      ],
    },
  ],
};

const empty = (): SimulacrumIndex => ({ mobs: new Map(), objects: new Map(), rooms: new Map() });
const built = (): SimulacrumIndex => {
  const index = empty();
  addArea(index, 'firefield.are', FIRE);
  return index;
};
const source = (index: SimulacrumIndex = built()) => ({ get: async () => index });
const room = (name: string) => makeSituation({ game: { room: { name, sector: 'inside', exits: [] } } });

describe('addArea', () => {
  it('indexes rooms, mobs (level, aggression, shop), objects and where resets place them', () => {
    const index = built();
    expect(index.rooms.get(20002)).toEqual({ vnum: 20002, name: 'The Forge', area: 'firefield', exits: expect.any(Array) });
    expect(index.mobs.get(20050)).toMatchObject({ level: 3, aggressive: true, shop: false, rooms: [20001] });
    expect(index.mobs.get(20055)).toMatchObject({ level: 10, aggressive: false, shop: true, rooms: [20002] });
    expect(index.objects.get(20070)).toMatchObject({ carriedBy: [20055], rooms: [] });
    expect(index.objects.get(20071)).toMatchObject({ rooms: [20001], type: 'treasure' });
  });

  it('leaves the area file\'s colour codes out of names, as the game does, and notes exits with a door', () => {
    const index = empty();
    addArea(index, 'c.are', {
      sections: [
        { kind: 'rooms', rooms: [{ vnum: 1, name: '{RAshen Trailhead{x', exits: [{ door: 1, toVnum: 2, locks: 0 }, { door: 0, toVnum: 3, locks: 1 }] }] },
        { kind: 'mobiles', mobiles: [{ vnum: 2, name: 'imp', shortDescr: '{ra fire imp{x' }] },
        { kind: 'objects', objects: [{ vnum: 3, name: 'bread', shortDescr: '{ya loaf{x' }] },
      ],
    });
    expect(index.rooms.get(1)).toMatchObject({ name: 'Ashen Trailhead', exits: [{ door: 1, to: 2, closed: false }, { door: 0, to: 3, closed: true }] });
    expect(index.mobs.get(2)?.name).toBe('a fire imp');
    expect(index.objects.get(3)?.name).toBe('a loaf');
  });

  it('names a mob placed in a room the index does not hold by its vnum and area', async () => {
    const index = empty();
    addArea(index, 'half.are', { sections: [{ kind: 'mobiles', mobiles: [{ vnum: 1, name: 'rat', shortDescr: 'a rat', level: 1, act: 1 }] }, { kind: 'resets', resets: [{ command: 'M', arg1: 1, arg3: 999 }] }] });
    const facts = await simulacrumMonsterLookup({ get: async () => index }, () => 'sandbox', undefined)('rat');
    expect(JSON.parse(facts.facts[0] ?? '').where).toEqual([{ room: 'room 999', area: 'half' }]);
  });

  it('ignores a malformed area and resets that name nothing known', () => {
    const index = empty();
    addArea(index, 'x.are', 'nonsense');
    addArea(index, 'y.are', { sections: [{ kind: 'resets', resets: [{ command: 'G', arg1: 1 }, { command: 'M', arg1: 9, arg3: 3 }, { command: 'O', arg1: 9, arg3: 3 }] }, { kind: 'shops', shops: [{ keeper: 5 }] }] });
    expect([index.mobs.size, index.objects.size, index.rooms.size]).toEqual([0, 0, 0]);
  });
});

describe('isLocalBuilder', () => {
  it('accepts only the local dev Builder', () => {
    expect(isLocalBuilder('https://build.shatteredarchive.dev')).toBe(true);
    expect(isLocalBuilder('http://localhost:61000')).toBe(true);
    expect(isLocalBuilder('http://127.0.0.1:61000/')).toBe(true);
    expect(isLocalBuilder('https://shatteredarchive.com')).toBe(false);
    expect(isLocalBuilder('https://user:pw@localhost')).toBe(false);
    expect(isLocalBuilder('ftp://localhost')).toBe(false);
    expect(isLocalBuilder('not a url')).toBe(false);
  });
});

describe('simulacrumLookup', () => {
  const fallback = jest.fn(async () => ['archive fact']);
  beforeEach(() => fallback.mockClear());

  it('answers the world sphere for a room by name, with the area, its mobs and items', async () => {
    const lookup = simulacrumLookup(source(), () => 'sandbox', fallback);
    const facts = await lookup('world', room('The Cinder Hall'));
    expect(facts).toHaveLength(1);
    expect(JSON.parse(facts[0] ?? '')).toEqual({
      world: 'simulacrum', kind: 'room', name: 'The Cinder Hall', area: 'firefield',
      mobs: [{ name: 'a fire imp', level: 3, shop: false }], items: ['a glowing ember'],
    });
    expect(fallback).not.toHaveBeenCalled();
  });

  it('says what a shopkeeper in the room sells, and says nothing of selling in a room without one', async () => {
    const lookup = simulacrumLookup(source(), () => 'sandbox', fallback);
    const [forge] = await lookup('world', room('The Forge'));
    expect(JSON.parse(forge ?? '')).toMatchObject({ name: 'The Forge', sells: ['an iron sword'], mobs: [{ name: 'a weathered blacksmith', level: 10, shop: true }] });
    const [hall] = await lookup('world', room('The Cinder Hall'));
    expect(JSON.parse(hall ?? '')).not.toHaveProperty('sells');
  });

  it('answers the fighting sphere with the mobs placed in the room, their level and aggression', async () => {
    const lookup = simulacrumLookup(source(), () => 'sandbox', fallback);
    const facts = await lookup('fighting', room('The Cinder Hall'));
    expect(facts.map((f) => JSON.parse(f))).toEqual([
      { world: 'simulacrum', kind: 'mob', name: 'a fire imp', level: 3, aggressive: true, shop: false, where: [{ room: 'The Cinder Hall', area: 'firefield' }] },
    ]);
  });

  it('has no facts for an unknown room, for the spheres without data, and for a connection without a room (never a guess)', async () => {
    const lookup = simulacrumLookup(source(), () => 'sandbox', fallback);
    expect(await lookup('world', room('Nowhere At All'))).toEqual([]);
    expect(await lookup('fighting', room('Nowhere At All'))).toEqual([]);
    expect(await lookup('things', room('The Forge'))).toEqual([]);
    expect(await lookup('interaction', room('The Forge'))).toEqual([]);
    expect(await lookup('world', makeSituation({ game: { room: undefined } }))).toEqual([]);
    expect(fallback).not.toHaveBeenCalled();
  });

  it('never asks the DSL archive for the Simulacrum, even with no Builder configured', async () => {
    const lookup = simulacrumLookup(undefined, () => 'sandbox', fallback);
    expect(await lookup('world', room('The Forge'))).toEqual([]);
    expect(fallback).not.toHaveBeenCalled();
  });

  it('hands every other world, and an unknown one, to the archive lookup unchanged', async () => {
    for (const world of ['dsl', undefined] as const) {
      const lookup = simulacrumLookup(source(), () => world, fallback);
      expect(await lookup('world', room('The Forge'))).toEqual(['archive fact']);
    }
    expect(fallback).toHaveBeenCalledTimes(2);
  });
});

describe('simulacrumMonsterLookup', () => {
  const archive = jest.fn(async () => ({ found: true, facts: ['dsl bestiary'] }));
  beforeEach(() => archive.mockClear());

  it('identifies a mob by the word typed for it (a prefix of one of its keywords) in the sandbox', async () => {
    const lookup = simulacrumMonsterLookup(source(), () => 'sandbox', archive);
    const found = await lookup('imp');
    expect(found.found).toBe(true);
    expect(JSON.parse(found.facts[0] ?? '')).toMatchObject({ name: 'a fire imp', level: 3, aggressive: true });
    expect(await lookup('fi')).toMatchObject({ found: true });
    expect(archive).not.toHaveBeenCalled();
  });

  it('does not identify a stranger, a blank word, or anything with no Builder', async () => {
    const lookup = simulacrumMonsterLookup(source(), () => 'sandbox', archive);
    expect(await lookup('dragon')).toEqual({ found: false, facts: [] });
    expect(await lookup('  ')).toEqual({ found: false, facts: [] });
    expect(await simulacrumMonsterLookup(undefined, () => 'sandbox', archive)('imp')).toEqual({ found: false, facts: [] });
    expect(archive).not.toHaveBeenCalled();
  });

  it('uses the archive outside the sandbox, or nothing when there is none', async () => {
    expect(await simulacrumMonsterLookup(source(), () => 'dsl', archive)('imp')).toEqual({ found: true, facts: ['dsl bestiary'] });
    expect(await simulacrumMonsterLookup(source(), () => undefined, undefined)('imp')).toEqual({ found: false, facts: [] });
  });
});

describe('createSimulacrumIndex', () => {
  const answer = (calls: string[], failing = false) => async (url: URL | RequestInfo, init?: RequestInit): Promise<Response> => {
    const path = new URL(String(url)).pathname;
    calls.push(`${path} ${(init?.headers as Record<string, string>).authorization}`);
    if (failing) return json({}, 500);
    return path === '/api/areas' ? json({ areas: [{ file: 'firefield.are' }, { file: '' }] }) : json({ file: 'firefield.are', area: FIRE });
  };
  const make = (extra: Partial<Parameters<typeof createSimulacrumIndex>[0]> & { calls?: string[]; failing?: boolean } = {}) => {
    const { calls = [], failing, ...rest } = extra;
    return createSimulacrumIndex({ baseUrl: 'https://build.shatteredarchive.dev', token: 'k', fetch: answer(calls, failing), gapMs: 0, ...rest });
  };

  it('refuses a Builder that is not local', () => {
    expect(() => createSimulacrumIndex({ baseUrl: 'https://shatteredarchive.com', token: 'k' })).toThrow(/local Builder/);
  });

  it('loads the list and each area once, sends the key only to the Builder, and caches until the ttl', async () => {
    const calls: string[] = [];
    let clock = 0;
    const index = make({ calls, now: () => clock, ttlMs: 1000 });
    const first = await index.get();
    expect(first.mobs.get(20050)?.name).toBe('a fire imp');
    expect(calls).toEqual(['/api/areas Bearer k', '/api/areas/firefield.are Bearer k']);
    await index.get();
    expect(calls).toHaveLength(2);
    clock = 5000;
    await index.get(); // stale: served at once, refreshed in the background
    await new Promise((resolve) => setImmediate(resolve));
    expect(calls.length).toBeGreaterThan(2);
  });

  it('never reads a withheld area file', async () => {
    const calls: string[] = [];
    const index = make({ calls, withhold: ['firefield.are'] });
    expect((await index.get()).rooms.size).toBe(0);
    expect(calls).toEqual(['/api/areas Bearer k']);
  });

  it('waits between requests by the gap', async () => {
    const waits: number[] = [];
    await make({ gapMs: 50, sleep: async (ms) => void waits.push(ms) }).get();
    expect(waits).toEqual([50, 50]);
  });

  it('gives an empty index for a failed load and does not ask again before the retry time', async () => {
    const calls: string[] = [];
    let clock = 0;
    const index = make({ calls, failing: true, now: () => clock, retryMs: 100 });
    expect((await index.get()).mobs.size).toBe(0);
    await index.get();
    expect(calls).toHaveLength(1);
    clock = 200;
    await index.get();
    await new Promise((resolve) => setImmediate(resolve));
    expect(calls).toHaveLength(2);
  });

  it('obeys the caller signal, and uses the default gap and retry when none is given', async () => {
    const calls: string[] = [];
    const seen: (AbortSignal | null | undefined)[] = [];
    const index = createSimulacrumIndex({
      baseUrl: 'http://localhost:61000',
      token: 'k',
      sleep: async () => undefined,
      fetch: async (url, init) => {
        seen.push(init?.signal);
        calls.push(String(url));
        return json({}, 500);
      },
    });
    const controller = new AbortController();
    expect((await index.get(controller.signal)).rooms.size).toBe(0);
    expect(seen[0]).toBeInstanceOf(AbortSignal);
    expect(seen[0]).not.toBe(controller.signal);
    await index.get(); // inside the default thirty-second retry window: no second request
    expect(calls).toEqual(['http://localhost:61000/api/areas']);
  });

  it('shares one load between concurrent askers', async () => {
    const calls: string[] = [];
    const index = make({ calls });
    await Promise.all([index.get(), index.get(), index.get()]);
    expect(calls).toHaveLength(2);
  });
});

describe('isMirroredRoom', () => {
  const source = (areas: [string, string][]) => {
    const index: SimulacrumIndex = { mobs: new Map(), objects: new Map(), rooms: new Map() };
    areas.forEach(([name, area], vnum) => index.rooms.set(vnum, { vnum, name, area, exits: [] }));
    return { get: async () => index };
  };

  it('is true only when every room of the name lies in a mirror area', async () => {
    const rooms = source([['Market Square', 'arkane_verminasia'], ['Market Square', 'arkane_tower'], ['Gate', 'arkane_verminasia'], ['Gate', 'firefield'], ['Yard', 'firefield']]);
    expect(await isMirroredRoom(rooms, 'Market Square')).toBe(true);
    expect(await isMirroredRoom(rooms, 'Gate')).toBe(false); // the name is shared with a room that is not a copy
    expect(await isMirroredRoom(rooms, 'Yard')).toBe(false);
    expect(await isMirroredRoom(rooms, 'Nowhere')).toBe(false);
    expect(await isMirroredRoom(undefined, 'Market Square')).toBe(false);
  });
});
