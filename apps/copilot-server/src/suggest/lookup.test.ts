import { makeSituation } from '../testing/situations';
import { httpLookup } from './lookup';

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });

const GUARD = { name: 'a market guard', level: 40, alignment: 'Neutral', health: 900, area: 'Verminasia', room: 'Market Square' };
const BEGGAR = { name: 'a beggar', level: 2, alignment: 'Good', health: 20, area: 'Midgaard', room: 'market square' };
/** The search matches any room that merely contains the words. */
const BLACK_MARKET = { name: 'a black market dealer', level: 1, area: 'Dolundir', room: 'Black Market Square' };

/** The two endpoints as they answer: the areas reply starts with a legend of its flags. */
const archive = (urls: string[], bestiary: unknown): typeof fetch => async (url) => {
  urls.push(String(url));
  if (!String(url).includes('/areas')) return json(bestiary);
  return json({
    total: 483,
    flagLegend: [{ name: 'IsVerified', bit: 1, meaning: 'verified' }],
    areas: [{ name: 'Verminasia Sewers', continent: 'Arkania', minLevel: 5, maxLevel: 20 }, { name: 'Verminasia', continent: 'Arkania', minLevel: 1, maxLevel: 51 }],
  });
};

describe('httpLookup', () => {
  it('gives fighting the creatures recorded in a room of exactly this title, level first, and asks nothing else', async () => {
    const urls: string[] = [];
    const lookup = httpLookup({ baseUrl: 'https://archive.example/', fetch: archive(urls, { creatures: [GUARD, BLACK_MARKET, BEGGAR] }) });
    const facts = await lookup('fighting', makeSituation());
    expect(facts).toEqual([
      'a market guard: level 40, Neutral, 900 health, recorded in Verminasia',
      'a beggar: level 2, Good, 20 health, recorded in Midgaard',
    ]);
    expect(urls).toEqual(['https://archive.example/api/agent/bestiary?q=Market%20Square&limit=50']);
  });

  it('gives the world sphere those creatures and the areas their rooms belong to, read from the areas list and never from the legend before it', async () => {
    const urls: string[] = [];
    const lookup = httpLookup({ baseUrl: 'https://archive.example', fetch: archive(urls, { creatures: [GUARD, BEGGAR] }) });
    expect(await lookup('world', makeSituation())).toEqual([
      'a market guard: level 40, Neutral, 900 health, recorded in Verminasia',
      'a beggar: level 2, Good, 20 health, recorded in Midgaard',
      'A room of this name is recorded in the area Verminasia (Arkania, levels 1 to 51)',
      'A room of this name is recorded in the area Midgaard',
    ]);
    expect(urls.slice(1)).toEqual([
      'https://archive.example/api/agent/areas?q=Verminasia&limit=50',
      'https://archive.example/api/agent/areas?q=Midgaard&limit=50',
    ]);
  });

  it('has no facts when no creature is recorded in a room of this title, so the neighbour sphere is asked', async () => {
    const urls: string[] = [];
    const lookup = httpLookup({ baseUrl: 'https://archive.example', fetch: archive(urls, { creatures: [BLACK_MARKET] }) });
    expect(await lookup('world', makeSituation())).toEqual([]);
    expect(await lookup('fighting', makeSituation())).toEqual([]);
    expect(urls).toHaveLength(2);
  });

  it('keeps the area name when its record cannot be read', async () => {
    const lookup = httpLookup({
      baseUrl: 'https://archive.example',
      fetch: async (url) => {
        if (String(url).includes('/areas')) throw new TypeError('down');
        return json({ creatures: [GUARD] });
      },
    });
    expect(await lookup('world', makeSituation())).toEqual([
      'a market guard: level 40, Neutral, 900 health, recorded in Verminasia',
      'A room of this name is recorded in the area Verminasia',
    ]);
  });

  it('has no facts for a sphere without an endpoint, for an unknown room, or for an answer that holds no list', async () => {
    let calls = 0;
    const lookup = httpLookup({
      baseUrl: 'https://archive.example',
      fetch: async () => {
        calls++;
        return json({ total: 0 });
      },
    });
    expect(await lookup('interaction', makeSituation())).toEqual([]);
    expect(await lookup('things', makeSituation())).toEqual([]);
    expect(await lookup('world', makeSituation({ game: { room: undefined } }))).toEqual([]);
    expect(calls).toBe(0);
    expect(await lookup('world', makeSituation())).toEqual([]);
    const text = httpLookup({ baseUrl: 'https://archive.example', fetch: async () => json('just text') });
    expect(await text('world', makeSituation())).toEqual([]);
    const nul = httpLookup({ baseUrl: 'https://archive.example', fetch: async () => json(null) });
    expect(await nul('fighting', makeSituation())).toEqual([]);
  });

  it('has no facts for an HTTP error, a network failure, a bad body or a timeout, and obeys the caller signal', async () => {
    const make = (fetchImpl: typeof fetch, timeoutMs?: number) => httpLookup({ baseUrl: 'https://archive.example', fetch: fetchImpl, timeoutMs });
    expect(await make(async () => json({}, 500))('world', makeSituation())).toEqual([]);
    expect(
      await make(async () => {
        throw new TypeError('down');
      })('world', makeSituation()),
    ).toEqual([]);
    expect(await make(async () => new Response('not json'))('world', makeSituation())).toEqual([]);
    const hang = (_u: unknown, init?: RequestInit): Promise<Response> =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    expect(await make(hang as typeof fetch, 20)('world', makeSituation())).toEqual([]);
    const controller = new AbortController();
    const pending = make(hang as typeof fetch, 5000)('world', makeSituation(), controller.signal);
    setTimeout(() => controller.abort(), 10);
    expect(await pending).toEqual([]);
  });

  it('uses the global fetch and a default timeout when none are given', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () => json({ creatures: [GUARD] })) as typeof fetch;
    try {
      expect(await httpLookup({ baseUrl: 'https://archive.example' })('fighting', makeSituation())).toHaveLength(1);
    } finally {
      globalThis.fetch = original;
    }
  });
});
