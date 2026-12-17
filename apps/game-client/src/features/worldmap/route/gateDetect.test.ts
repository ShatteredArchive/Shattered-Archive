// apps/game-client/src/features/worldmap/route/gateDetect.test.ts
// A cast becomes a record only when the character arrives where one creature of that area answers to the words. Fixtures use made-up creature names.
import { startSessionGate } from '../../connection/sessionGate';
import { DispatchEvent, ListenEvent } from '../../event-emitter/event-dispatcher';
import type { Location } from '../session';
import { joinAreaMeta, type AreaMetaState } from './areaMeta';
import {
  CAST_WINDOW_MS,
  createGateDetector,
  ENTER_WINDOW_MS,
  matchGatepost,
  parseCast,
  PORTAL_WINDOW_MS,
  type GateDetector,
} from './gateDetect';
import type { GateRecord } from './gateRecords';

const META: AreaMetaState = {
  status: 'ready',
  meta: joinAreaMeta(
    [
      { areaId: 'd-tower', mapAreaId: 'm-tower' },
      { areaId: 'd-home', mapAreaId: 'm-home' },
    ],
    [
      {
        id: 'd-tower',
        name: 'Tower',
        flags: [],
        gateposts: [{ name: 'old tower keeper', recommendedLevel: 18 }, { name: 'tower rat' }],
      },
      { id: 'd-home', name: 'Home', flags: [], gateposts: [{ name: 'door warden' }] },
    ],
  ),
};

/** An area whose rooms are joined only by the links given. */
const area = (id: string, rooms: string[], links: [string, string][] = []) => ({
  id,
  continentId: 'c1',
  map: {
    version: 1,
    continents: [
      {
        id: 'c1',
        name: 'c',
        areas: [
          { id, name: id, subzones: [{ id: `${id}-s`, name: id, rooms: rooms.map((r) => ({ id: r, title: r })) }] },
        ],
      },
    ],
    links: links.map(([from, to], i) => ({ id: `l${i}-${from}`, from, to, dir: 'N', state: 'candidate' })),
  },
});
const home = area(
  'm-home',
  ['h1', 'h2'],
  [
    ['h1', 'h2'],
    ['h2', 't9'],
  ],
);
const tower = area('m-tower', ['t1', 't2', 't9']);

const placed = (where: typeof home, ...roomIds: string[]): Location =>
  ({ status: 'located', area: where, roomIds, sure: roomIds.length === 1 }) as unknown as Location;

let saved: { character: string; record: GateRecord }[];
let listeners: ((location: Location) => void)[];
let character: string;
let time: number;
let facts: () => Promise<AreaMetaState>;
let detector: GateDetector;
let release: () => void;

const arrive = async (location: Location): Promise<void> => {
  listeners.forEach((listener) => listener(location));
  await detector.whenSettled();
};
const type = (text: string): void => DispatchEvent('shatteredarchive:command-sent', { text });

beforeEach(async () => {
  saved = [];
  listeners = [];
  character = '<character>';
  time = 1000;
  facts = async () => META;
  detector = createGateDetector({
    store: { save: async (scope, record) => void saved.push({ character: scope.character, record }) },
    position: {
      onPlaced: (listener) => {
        const own = (location: Location) => listener(location, undefined);
        listeners.push(own);
        return () => void (listeners = listeners.filter((l) => l !== own));
      },
    },
    scope: () => ({ world: 'dsl', account: 'local', character }),
    facts: () => facts(),
    now: () => time,
  });
  release = detector.bind();
  await arrive(placed(home, 'h1'));
});
afterEach(() => release());

describe('reading a cast', () => {
  it.each([
    ["cast 'gate' keeper", 'gate', 'keeper'],
    ['cast "portal" tower keeper', 'portal', 'tower keeper'],
    ['c gat 2.rat ', 'gate', '2.rat'],
    ['CAS Nex warden', 'nexus', 'warden'],
  ])('reads %s', (line, spell, words) => {
    expect(parseCast(line)).toEqual({ spell, words });
  });

  it.each(['cast gate', 'cast ga keeper', "cast 'armor' keeper", 'say cast gate keeper', 'cast gate keeper\nquit', ''])(
    'does not take %j for one',
    (line) => {
      expect(parseCast(line)).toBeNull();
    },
  );

  it('matches a creature when every word begins one of its words, and only when it is the only one', () => {
    const posts = [{ name: 'old tower keeper' }, { name: 'tower rat' }];
    expect(matchGatepost(posts, 'keep')?.name).toBe('old tower keeper');
    expect(matchGatepost(posts, "'tower keeper'")?.name).toBe('old tower keeper');
    expect(matchGatepost(posts, '2.rat')?.name).toBe('tower rat');
    expect(matchGatepost(posts, 'tower')).toBeNull();
    expect(matchGatepost(posts, 'dragon')).toBeNull();
    expect(matchGatepost(posts, "''")).toBeNull();
  });
});

describe('learning a gate', () => {
  it('records the line as typed, the creature and where it landed, after an arrival that was no ordinary move', async () => {
    type("c 'gate'  keeper ");
    // a look at the same room does not settle it
    await arrive(placed(home, 'h1'));
    await arrive(placed(tower, 't1', 't2'));
    expect(saved).toEqual([
      {
        character: '<character>',
        record: {
          spell: 'gate',
          command: "c 'gate'  keeper ",
          gatepostName: 'old tower keeper',
          recommendedLevel: 18,
          areaId: 'm-tower',
          landingRoomIds: ['t1', 't2'],
          at: 1000,
        },
      },
    ]);
    await arrive(placed(tower, 't2'));
    expect(saved).toHaveLength(1);
  });

  it('records a portal only once it has been entered, with the line that entered it', async () => {
    type('cast portal rat');
    await arrive(placed(tower, 't1'));
    expect(saved).toEqual([]);
    await arrive(placed(home, 'h1'));
    type('ent portal');
    await arrive(placed(tower, 't1'));
    expect(saved.map((s) => s.record)).toEqual([
      {
        spell: 'portal',
        command: 'cast portal rat',
        enter: 'ent portal',
        gatepostName: 'tower rat',
        areaId: 'm-tower',
        landingRoomIds: ['t1'],
        at: 1000,
      },
    ]);
  });

  it.each<[string, () => Promise<void>]>([
    [
      'no creature there answers to the words',
      async () => {
        type('cast gate dragon');
        await arrive(placed(tower, 't1'));
      },
    ],
    [
      'two creatures answer to the words',
      async () => {
        type('cast gate tower');
        await arrive(placed(tower, 't1'));
      },
    ],
    [
      'the arrival is an ordinary move',
      async () => {
        type('cast gate warden');
        await arrive(placed(home, 'h2'));
      },
    ],
    [
      'the arrival is one exit away in another area',
      async () => {
        await arrive(placed(home, 'h2'));
        type('cast gate keeper');
        await arrive(placed(tower, 't9'));
      },
    ],
    [
      'a move was sent before the arrival',
      async () => {
        type('cast gate keeper');
        type('n');
        await arrive(placed(tower, 't1'));
      },
    ],
    [
      'the arrival came too late',
      async () => {
        type('cast gate keeper');
        time += CAST_WINDOW_MS + 1;
        await arrive(placed(tower, 't1'));
      },
    ],
    [
      'the portal was entered too late',
      async () => {
        type('cast portal rat');
        time += PORTAL_WINDOW_MS + 1;
        await arrive(placed(home, 'h1'));
        type('enter portal');
        await arrive(placed(tower, 't1'));
      },
    ],
    [
      'entering took too long',
      async () => {
        type('cast portal rat');
        type('enter portal');
        time += ENTER_WINDOW_MS + 1;
        await arrive(placed(tower, 't1'));
      },
    ],
    [
      'another character is playing now',
      async () => {
        type('cast gate keeper');
        character = '<other>';
        await arrive(placed(tower, 't1'));
      },
    ],
    [
      'the site has no creature list',
      async () => {
        facts = async () => ({ status: 'unavailable', reason: 'no-agent-api' });
        type('cast gate keeper');
        await arrive(placed(tower, 't1'));
      },
    ],
    [
      'the creature list cannot be read',
      async () => {
        facts = async () => {
          throw new Error('down');
        };
        type('cast gate keeper');
        await arrive(placed(tower, 't1'));
      },
    ],
    [
      'there was no cast',
      async () => {
        type('enter portal');
        await arrive(placed(tower, 't1'));
      },
    ],
  ])('records nothing when %s', async (_name, play) => {
    await play();
    expect(saved).toEqual([]);
  });

  it('keeps waiting through a room it cannot place', async () => {
    type('cast gate keeper');
    await arrive({ status: 'unmapped' });
    await arrive(placed(tower, 't1'));
    expect(saved).toHaveLength(1);
  });

  it('forgets the cast and the room when the connection closes, so a cast with no known room records nothing', async () => {
    const stopGate = startSessionGate();
    DispatchEvent('game:remote-server:open', { host: 'test', port: 1 });
    type('cast gate keeper');
    DispatchEvent('game:remote-server:close', { host: 'test', port: 1 });
    await arrive(placed(tower, 't1'));
    expect(saved).toEqual([]);
    DispatchEvent('game:remote-server:close', { host: 'test', port: 1 });
    DispatchEvent('game:remote-server:open', { host: 'test', port: 1 });
    DispatchEvent('game:remote-server:close', { host: 'test', port: 1 });
    type('cast gate warden');
    await arrive(placed(home, 'h1'));
    expect(saved).toEqual([]);
    stopGate();
  });

  it('sends nothing, logs nothing, and leaves other listeners of the line alone', async () => {
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map((m) => jest.spyOn(console, m));
    const sent = jest.fn();
    const other = jest.fn();
    const offs = [
      ListenEvent('shatteredarchive:send-command', sent, { key: 'test::gate-sent' }),
      ListenEvent('shatteredarchive:command-sent', other),
    ];
    type('cast gate keeper');
    await arrive(placed(tower, 't1'));
    expect(saved).toHaveLength(1);
    expect(sent).not.toHaveBeenCalled();
    expect(other).toHaveBeenCalledTimes(1);
    for (const spy of spies) {
      expect(JSON.stringify(spy.mock.calls)).not.toMatch(/keeper|<character>/);
      spy.mockRestore();
    }
    offs.forEach((off) => off());
  });

  it('stops listening when released', async () => {
    type('cast gate keeper');
    release();
    await arrive(placed(tower, 't1'));
    expect(saved).toEqual([]);
    expect(listeners).toEqual([]);
  });
});
