import type { Direction, Link, MapFile, Room } from '../schema.js';
import { DEFAULT_RULES } from './locator.js';
import {
  createLocatorReplay,
  isReplayLogFile,
  locatorRules,
  type LocatorReplay,
  type ReplayView,
} from './replay.js';

const TARGET = 'game.example:4000';

// ── a small synthetic map ────────────────────────────────────────────────────

interface Spec {
  id: string;
  title: string;
  to?: Partial<Record<Direction, string | null>>;
  area?: string;
  aliasOf?: string;
  description?: string;
  altTitles?: string[];
}

function mapOf(specs: Spec[]): MapFile {
  const links: Link[] = [];
  const areas = new Map<string, Room[]>();
  for (const spec of specs) {
    const exits: Room['exits'] = {};
    for (const [dir, to] of Object.entries(spec.to ?? {}) as [Direction, string | null][]) {
      const id = `l-${spec.id}-${dir}`;
      exits[dir] = id;
      links.push({
        id,
        from: spec.id,
        dir,
        to,
        state: to === null ? 'unknown-target' : 'confirmed',
        confidence: to === null ? 0 : 0.95,
        offPage: false,
        traversals: 2,
        reverse: false,
      });
    }
    const room: Room = { id: spec.id, title: spec.title, exits, sources: [] };
    if (spec.aliasOf !== undefined) room.aliasOf = spec.aliasOf;
    if (spec.description !== undefined) room.description = spec.description;
    if (spec.altTitles !== undefined) room.altTitles = spec.altTitles;
    const area = spec.area ?? 'area1';
    areas.set(area, [...(areas.get(area) ?? []), room]);
  }
  return {
    version: 1,
    continents: [
      {
        id: 'world',
        name: 'World',
        areas: [...areas].map(([id, rooms]) => ({
          id,
          name: id,
          placement: null,
          subzones: [{ id: `${id}-s`, name: 'Main', kind: 'consistent' as const, rooms }],
        })),
      },
    ],
    links,
  };
}

const lookAlikes = (title: string, count: number): Spec[] =>
  Array.from({ length: count }, (_, i) => ({ id: `${title.toLowerCase()}${i}`, title, to: { E: null } }));

// corridors and passages alternate along the walk, so every step of it shows something new; rooms of one title differ by an exit
const MAP = mapOf([
  { id: 'gate', title: 'The Gate', to: { E: 'c1' } },
  { id: 'c1', title: 'A Corridor', to: { E: 'p1', W: 'gate', N: null } },
  { id: 'c2', title: 'A Corridor', to: { E: 'end', W: 'p1', S: null } },
  { id: 'c3', title: 'A Corridor', to: { E: 'p2', W: null, U: null } },
  { id: 'p1', title: 'A Passage', to: { E: 'c2', W: 'c1', N: null } },
  { id: 'p2', title: 'A Passage', to: { E: null, W: 'c3', N: 'shrine', U: null } },
  { id: 'end', title: 'The End', to: { W: 'c2' } },
  { id: 'shrine', title: 'The Shrine', to: { S: 'p2' }, area: 'area2' },
  { id: 'old', title: 'A Corridor', aliasOf: 'c1' },
  ...lookAlikes('Dune', 5),
  ...lookAlikes('Fog', 11),
]);

// ── synthetic log records ────────────────────────────────────────────────────

let clock = 0;
const stamp = (): string => new Date(Date.UTC(2026, 0, 1) + (clock += 10)).toISOString();
const record = (type: string, payload: unknown, at = stamp()): string =>
  JSON.stringify({ type, timestamp: at, payload });
const connect = (target = TARGET): string => {
  const [host, port] = target.split(':');
  return record('game:remote-server:connect', { host, port: Number(port) });
};
const raw = (text: string): string => record('game:remote-server:raw', { type: 'raw', data: text });
const gmcp = (data: string): string => record('game:remote-server:gmcp', { type: 'gmcp', data });
const roomData = (room: string, exits: string[], sector = 'inside'): string =>
  gmcp(`room_data ${JSON.stringify({ room, sector, exits })}`);
const type = (command: string): string => record('game:client:input', JSON.stringify({ type: 'data', data: command }));

function replay(lines: string[], map = MAP): ReturnType<LocatorReplay['report']> {
  const run = createLocatorReplay(map, { targets: [TARGET] });
  for (const line of lines) run.line(line);
  return run.report();
}

const corridor = (): string => roomData('A Corridor', ['east', 'west', 'north']);
const passage = (): string => roomData('A Passage', ['east', 'west', 'north']);
const walkToCorridor = (): string[] => [connect(), roomData('The Gate', ['east']), type('e'), corridor()];

describe('isReplayLogFile', () => {
  it('takes the jsonl log only, never its plain text twin or an archive', () => {
    expect(isReplayLogFile('server.log-2026-01-02.jsonl')).toBe(true);
    expect(isReplayLogFile('server-2026-01-02.log')).toBe(false);
    expect(isReplayLogFile('server.log-2026-01-02.jsonl.gz')).toBe(false);
  });
});

describe('locator replay: the views it hands out', () => {
  it('says a view is an arrival for a move or changed room data, and not for the repeat before a prompt', () => {
    const views: ReplayView[] = [];
    const run = createLocatorReplay(MAP, { targets: [TARGET], onView: (v) => views.push(v) });
    const lines = [
      connect(),
      roomData('The Gate', ['east']), // new room data: an arrival
      roomData('The Gate', ['east']), // the same again, nothing sent: a repeat
      type('e'),
      corridor(), // a move: an arrival
      corridor(), // a repeat
      roomData('A Corridor', ['east', 'west', 'south']), // changed room data with no move: an arrival
      roomData('Nowhere Known', ['east']), // off the map, changed: an arrival
    ];
    for (const line of lines) run.line(line);
    expect(views.map((v) => [v.title, v.arrival, v.titled.length > 0])).toEqual([
      ['The Gate', true, true],
      ['The Gate', false, true],
      ['A Corridor', true, true],
      ['A Corridor', false, true],
      ['A Corridor', true, true],
      ['Nowhere Known', true, false],
    ]);
    // the report counts exactly the views that said arrival
    expect(run.report().arrivals).toBe(views.filter((v) => v.arrival).length);
  });
});

describe('locator replay: the moves it matched', () => {
  it('hands out the move that led to each view and the refused moves with their kind', () => {
    const views: ReplayView[] = [];
    const refused: { move: string | null; kind: string }[] = [];
    const run = createLocatorReplay(MAP, {
      targets: [TARGET],
      onView: (v) => views.push(v),
      onFailure: (f) => refused.push({ move: f.move, kind: f.kind }),
    });
    const lines = [
      connect(),
      roomData('The Gate', ['east']),
      type('e'),
      corridor(),
      type('n'),
      raw('Alas, you cannot go that way.\r\n'),
      corridor(), // the repeat of the room data after a refusal
      type('e'),
      raw('The door is closed.\r\n'),
      type('w'),
      raw('You are too exhausted.\r\n'),
      raw('Alas, you cannot go that way.\r\n'), // nothing typed is waiting: no move to name
    ];
    for (const line of lines) run.line(line);
    expect(views.filter((v) => v.arrival).map((v) => v.move ?? null)).toEqual([null, 'E']);
    expect(refused).toEqual([
      { move: 'N', kind: 'no-exit' },
      { move: 'E', kind: 'shut' },
      { move: 'W', kind: 'other' },
    ]);
  });
});

describe('locator replay', () => {
  it('follows a walk through rooms of the same title and confirms its sure claims backwards', () => {
    const report = replay([
      ...walkToCorridor(),
      type('e'),
      passage(),
      type('e'),
      roomData('A Corridor', ['east', 'west', 'south']),
      type('e'),
      roomData('The End', ['west']),
    ]);
    expect(report).toMatchObject({ arrivals: 5, onMap: 5, offMap: 0, withMove: 4, withoutMove: 1, sure: 5 });
    expect(report.locator).toEqual({ one: 5, few: 0, several: 0, many: 0 });
    expect(report.titleRule).toEqual({ one: 5, few: 0, several: 0, many: 0 });
    expect(report.sureChecked).toBe(4);
    expect(report.sureContradicted).toBe(0);
  });

  it('places a view under an older title of a room as that room, and the same view is off the map without it', () => {
    const rooms: Spec[] = [
      { id: 'gate', title: 'The Gate', to: { E: 'tower' } },
      { id: 'tower', title: 'Eclipse Tower', altTitles: ['Common Room'], to: { W: 'gate' } },
    ];
    const walk = [
      connect(),
      roomData('The Gate', ['east']),
      type('e'),
      roomData('Common Room', ['west']),
      type('w'),
      roomData('The Gate', ['east']),
      type('e'),
      roomData('Eclipse Tower', ['west']),
    ];
    expect(replay(walk, mapOf(rooms))).toMatchObject({ arrivals: 4, onMap: 4, offMap: 0, sure: 4, contradictions: 0 });
    const plain = replay(walk, mapOf([rooms[0], { id: 'tower', title: 'Eclipse Tower', to: { W: 'gate' } }]));
    expect(plain).toMatchObject({ arrivals: 4, onMap: 3, offMap: 1 });
  });

  it('counts a sure claim a later one-title room cannot have come from', () => {
    const report = replay([...walkToCorridor(), type('e'), passage(), type('n'), roomData('The Shrine', ['south'])]);
    expect(report.sureChecked).toBe(2);
    expect(report.sureContradicted).toBe(2);
  });

  it('counts a move that leads nowhere that fits, and the recovery after it', () => {
    const report = replay([
      ...walkToCorridor(),
      type('u'),
      roomData('Dune', ['east']),
      type('e'),
      roomData('The End', ['west']),
    ]);
    expect(report.contradictions).toBe(1);
    expect(report.recoveries).toBe(1);
    expect(report.locator.several).toBe(1);
  });

  it('does not count the room data the game repeats before every prompt', () => {
    const report = replay([connect(), roomData('The Gate', ['east']), roomData('The Gate', ['east'])]);
    expect(report.arrivals).toBe(1);
  });

  it('splits candidates into the four buckets and notes exits no room has', () => {
    const report = replay([
      connect(),
      roomData('Dune', ['east']),
      type('e'),
      roomData('Fog', ['north']),
      roomData('Nowhere', []),
    ]);
    expect(report.locator).toEqual({ one: 0, few: 0, several: 1, many: 1 });
    expect(report.titleRule).toEqual({ one: 0, few: 0, several: 1, many: 1 });
    expect(report.noExactExits).toBe(1);
    expect(report.offMap).toBe(1);
  });

  it('takes a description printed before the room data', () => {
    const map = mapOf([
      { id: 'a', title: 'Cell', to: {}, description: 'Straw.' },
      { id: 'b', title: 'Cell', to: {}, description: 'Water.' },
    ]);
    const report = replay([connect(), raw('Cell\r\n  Straw.\r\n [Exits: none]\r\n'), roomData('Cell', [])], map);
    expect(report.locator.one).toBe(1);
    expect(report.sure).toBe(1);
  });

  it('forgets the move after darkness', () => {
    const report = replay([
      connect(),
      roomData('The Gate', ['east']),
      type('e'),
      roomData('darkness', []),
      type('e'),
      corridor(),
    ]);
    expect(report.darkness).toBe(1);
    expect(report.withMove).toBe(0);
    expect(report.withoutMove).toBe(2);
  });

  it('drops a move that failed with a message, or was never answered in time', () => {
    for (const failure of ['Alas, you cannot go that way.\r\n', 'The door is closed.\r\n']) {
      const report = replay([connect(), roomData('The Gate', ['east']), type('n'), raw(failure), corridor()]);
      expect(report.movementFailures).toBe(1);
      expect(report.withMove).toBe(0);
    }
    clock = 0;
    const late = replay([
      connect(),
      roomData('The Gate', ['east']),
      type('n;s'),
      record('game:remote-server:raw', { data: 'x\r\n' }, new Date(Date.UTC(2026, 0, 1) + 60_000).toISOString()),
      corridor(),
    ]);
    expect(late.withMove).toBe(0);
    expect(late.movementFailures).toBe(0);
  });

  it('queues stacked moves and ignores other commands', () => {
    const report = replay([connect(), roomData('The Gate', ['east']), type('look; e;e'), corridor(), passage()]);
    expect(report.withMove).toBe(2);
    expect(report.sure).toBe(3);
  });

  it('reads nothing outside a connection to the game', () => {
    const other = replay([roomData('The Gate', ['east']), connect('other.example:23'), roomData('The Gate', ['east'])]);
    expect(other.arrivals).toBe(0);
    const closed = replay([
      connect(),
      record('game:server:connection:client-closed', { code: 1000 }),
      roomData('The Gate', ['east']),
    ]);
    expect(closed.arrivals).toBe(0);
  });

  it('counts unreadable records, a half-written last line included, and carries on', () => {
    const report = replay([
      connect(),
      '',
      gmcp('room_data {"room": '),
      gmcp('room_data {"sector":"inside"}'),
      gmcp('tick {"time":"day"}'),
      record('game:client:input', '{not json'),
      record('game:client:input', JSON.stringify({ type: 'connect' })),
      record('game:remote-server:raw', 'text'),
      record('game:remote-server:raw', { data: 'x' }, 'never'),
      roomData('The Gate', ['east']),
      '{"type":"game:remote-server:gm',
    ]);
    expect(report.unreadable).toBe(3);
    expect(report.arrivals).toBe(1);
  });

  it('reads exits in short or long form, skips what is not a direction, and takes no exit list at all', () => {
    const odd = replay([connect(), gmcp('room_data {"room":"The Gate","exits":["E",null,"sideways"]}')]);
    expect(odd.noExactExits).toBe(0);
    expect(odd.sure).toBe(1);
    const none = replay([connect(), gmcp('room_data {"room":"The Gate"}')]);
    expect(none.noExactExits).toBe(1);
  });

  it('holds raw text until its line is finished', () => {
    const map = mapOf([
      { id: 'a', title: 'Cell', to: {}, description: 'Straw.' },
      { id: 'b', title: 'Cell', to: {}, description: 'Water.' },
    ]);
    const report = replay(
      [connect(), raw('Ce'), raw('ll\r\n  Str'), raw('aw.\r\n [Exits: none]\r\n'), roomData('Cell', [])],
      map,
    );
    expect(report.sure).toBe(1);
  });

  it('does not keep to an area when the old rule marked rooms in more than one', () => {
    const map = mapOf([
      { id: 'here', title: 'Twin', to: {} },
      { id: 'there', title: 'Twin', to: {}, area: 'area2' },
    ]);
    const report = replay([connect(), roomData('Twin', []), roomData('Twin', [], 'city')], map);
    expect(report.titleRule.few).toBe(2);
  });

  it('keeps its text buffer and backward chain bounded on a long walk', () => {
    const lines = [...walkToCorridor(), raw('noise\r\n'.repeat(1200))];
    for (let i = 0; i < 210; i += 1) lines.push(type('w'), roomData('The Gate', ['east']), type('e'), corridor());
    const report = replay(lines);
    expect(report.arrivals).toBe(422);
    expect(report.sureContradicted).toBe(0);
  });
});

describe('locator replay by area and by half of the days', () => {
  const none = {
    arrivals: 0,
    described: 0,
    one: 0,
    sure: 0,
    contradicted: 0,
    refined: 0,
    capped: 0,
    sureChecked: 0,
    sureContradicted: 0,
  };
  const on = (day: number, line: string): string =>
    line.replace(/"timestamp":"2026-01-01/, `"timestamp":"2026-01-0${day}`);

  it('counts an arrival in its area, in the half of its day, and checks its claim there', () => {
    clock = 0;
    const report = replay([
      ...walkToCorridor(),
      type('e'),
      passage(),
      type('n'),
      roomData('The Shrine', ['south']),
      roomData('Nowhere', []),
    ]);
    expect(report.halves.even).toEqual(none);
    expect(report.halves.odd).toEqual({ ...none, arrivals: 4, one: 4, sure: 4, sureChecked: 2, sureContradicted: 2 });
    // the two wrong claims were made in the first area; the off-map room is counted nowhere
    expect(Object.keys(report.areas).sort()).toEqual(['area1', 'area2']);
    expect(report.areas.area1.odd).toEqual({
      ...none,
      arrivals: 3,
      one: 3,
      sure: 3,
      sureChecked: 2,
      sureContradicted: 2,
    });
    expect(report.areas.area2.odd).toEqual({ ...none, arrivals: 1, one: 1, sure: 1 });
    expect(report.areas.area1.even).toEqual(none);
  });

  it('keeps odd and even days apart, and says when a description was read', () => {
    const map = mapOf([
      { id: 'a', title: 'Cell', to: {}, description: 'Straw.' },
      { id: 'b', title: 'Cell', to: {}, description: 'Water.' },
    ]);
    clock = 0;
    const run = createLocatorReplay(map, { targets: [TARGET] });
    for (const line of [connect(), raw('Cell\r\n  Straw.\r\n [Exits: none]\r\n'), roomData('Cell', [])]) run.line(line);
    for (const line of [connect(), roomData('Cell', [])]) run.line(on(2, line));
    const report = run.report();
    expect(report.areas.area1.odd).toEqual({ ...none, arrivals: 1, described: 1, one: 1, sure: 1 });
    expect(report.areas.area1.even).toEqual({ ...none, arrivals: 1 });
    // the report is a copy: later lines do not change it
    run.line(roomData('Cell', ['east']));
    expect(report.areas.area1.even.arrivals).toBe(1);
  });

  it('counts an arrival in no area when its rooms are in two and none is sure', () => {
    const map = mapOf([
      { id: 'here', title: 'Twin', to: {} },
      { id: 'there', title: 'Twin', to: {}, area: 'area2' },
    ]);
    const report = replay([connect(), roomData('Twin', [])], map);
    expect(report.areas).toEqual({});
    expect(report.halves.odd.arrivals).toBe(1);
  });

  it('counts a different description as a changed view only when asked to', () => {
    const map = mapOf([
      { id: 'a', title: 'Cell', to: {}, description: 'Straw.' },
      { id: 'b', title: 'Cell', to: {}, description: 'Water.' },
    ]);
    const lines = (): string[] => {
      clock = 0;
      return [
        connect(),
        raw('Cell\r\n  Straw.\r\n [Exits: none]\r\n'),
        roomData('Cell', []),
        roomData('Cell', []), // a prompt: no text, so nothing changed
        raw('Cell\r\n  Water.\r\n [Exits: none]\r\n'),
        roomData('Cell', []),
        raw('Cell\r\n  water. \r\n [Exits: none]\r\n'),
        roomData('Cell', []), // the same text in other letters
        roomData('Cell', ['east']), // new data without text: the old text is forgotten
        raw('Cell\r\n  Straw.\r\n [Exits: none]\r\n'),
        roomData('Cell', ['east']),
      ];
    };
    const count = (descriptionChanges: boolean): number => {
      const run = createLocatorReplay(map, { targets: [TARGET], descriptionChanges });
      for (const line of lines()) run.line(line);
      return run.report().arrivals;
    };
    expect(count(false)).toBe(2);
    expect(count(true)).toBe(3);
    expect(replay(lines(), map).arrivals).toBe(2);
  });

  it('uses the rules it is given', () => {
    const run = createLocatorReplay(MAP, { targets: [TARGET], rules: locatorRules({ sureConfidence: 2 }) });
    for (const line of walkToCorridor()) run.line(line);
    expect(run.report().sure).toBe(0);
  });
});

describe('locatorRules', () => {
  it('is the defaults with the given numbers in their place', () => {
    const rules = locatorRules({ unsettledTrustCap: 1, linkTrust: { conflict: 0.2 } });
    expect(rules).toEqual({
      ...DEFAULT_RULES,
      unsettledTrustCap: 1,
      linkTrust: { ...DEFAULT_RULES.linkTrust, conflict: 0.2 },
    });
    expect(DEFAULT_RULES.linkTrust.conflict).toBe(0.5);
  });

  it('refuses what the locator does not have', () => {
    expect(() => locatorRules(null)).toThrow('rules must be an object');
    expect(() => locatorRules([1])).toThrow('rules must be an object');
    expect(() => locatorRules({ nope: 1 })).toThrow('unknown rule: nope');
    expect(() => locatorRules({ linkTrust: { nope: 1 } })).toThrow('unknown rule: linkTrust.nope');
    expect(() => locatorRules({ linkTrust: 1 })).toThrow('rule linkTrust must be an object');
    expect(() => locatorRules({ trustStep: '1' })).toThrow('rule trustStep must be a number');
    expect(() => locatorRules({ trustStep: Infinity })).toThrow('rule trustStep must be a number');
  });
});

describe('locator replay with the exit lists rooms have shown', () => {
  const map = mapOf([{ id: 'a', title: 'Cell', to: { E: null, W: null } }]);
  const visit = (day: number, exits: string[]): string[] =>
    [connect(), roomData('Cell', exits)].map((line) =>
      line.replace(/"timestamp":"2026-01-01/, `"timestamp":"2026-01-0${day}`),
    );
  const sure = (variants: boolean, exits: string[]): number => {
    const run = createLocatorReplay(map, { targets: [TARGET], variants });
    for (let day = 1; day <= 3; day += 1) for (const line of visit(day, exits)) run.line(line);
    return run.report().sure;
  };

  it('is sure once a room has shown the same other list on two days, only when asked to count them', () => {
    expect(sure(true, ['east'])).toBe(1); // the third day: the first two taught it
    expect(sure(false, ['east'])).toBe(0);
  });

  it('never learns a list that is neither within the map’s nor holds it', () => {
    expect(sure(true, ['north'])).toBe(0);
  });
});

describe('locator replay with the descriptions rooms have shown', () => {
  // the replay learns from a room that is the only one of its title (as the client does from a unique answer), and an answer
  // with its text is never made worse by what it learned
  const map = mapOf([
    { id: 'a', title: 'Cell', to: { E: null }, description: 'Straw.' },
    { id: 'plain', title: 'Hall', to: { E: null } },
  ]);
  const visit = (day: number, title: string, text: string | null): string[] =>
    [
      connect(),
      ...(text === null ? [] : [raw(`${title}\r\n  ${text}\r\n [Exits: none]\r\n`)]),
      roomData(title, ['east']),
    ].map((line) => line.replace(/"timestamp":"2026-01-01/, `"timestamp":"2026-01-0${day}`));
  const answered = (variants: boolean): { one: number; sure: number } => {
    const run = createLocatorReplay(map, { targets: [TARGET], variants });
    for (const day of [1, 2, 3])
      for (const line of [
        ...visit(day, 'Cell', 'Snow.'), // another text than the map's: counted
        ...visit(day, 'Cell', null), // no text: nothing to count
        ...visit(day, 'Cell', 'Straw.'), // the map's own: not counted
        ...visit(day, 'Hall', 'Dusty.'), // a room with no text of its own to differ from: not counted
      ])
        run.line(line);
    const { locator, sure } = run.report();
    return { one: locator.one, sure };
  };

  it('answers the same with the texts counted as without', () => {
    expect(answered(true)).toEqual(answered(false));
    expect(answered(true).sure).toBeGreaterThan(0);
  });
});

describe('locator replay with the trail', () => {
  // look-alike halls in a row behind one gate
  const halls = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
  const map = mapOf([
    { id: 'door', title: 'The Door', to: { E: 'h1' } },
    ...halls.map((id, i) => ({ id, title: 'Hall', to: { E: halls[i + 1] ?? null } })),
    { id: 'old', title: 'Hall', aliasOf: 'h1' },
  ]);
  const lines = (): string[] => [
    connect(),
    roomData('The Door', ['east']),
    ...[1, 2, 3, 4].flatMap(() => [type('e'), roomData('Hall', ['east'], `s${clock}`)]),
  ];
  const run = (trail: boolean) => {
    clock = 0;
    const replayed = createLocatorReplay(map, { targets: [TARGET], trail });
    for (const line of lines()) replayed.line(line);
    return replayed.report();
  };

  it('follows the trail only when asked to, and counts the arrivals it answered', () => {
    const without = run(false);
    expect(without).toMatchObject({ refined: 0, capped: 0, sure: 1 });
    const with_ = run(true);
    expect(with_.refined).toBeGreaterThan(0);
    expect(with_.sure).toBeGreaterThan(without.sure);
    expect(with_.halves.odd.refined).toBe(with_.refined);
  });

  it('counts the arrivals where the trail met a bound', () => {
    clock = 0;
    const replayed = createLocatorReplay(map, { targets: [TARGET], trail: true, rules: locatorRules({ maxWork: 1 }) });
    for (const line of lines()) replayed.line(line);
    expect(replayed.report().capped).toBeGreaterThan(0);
  });
});
