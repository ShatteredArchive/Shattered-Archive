import type { Direction, Link, MapFile, Room } from '../schema.js';
import { createLocatorReplay, isReplayLogFile, type LocatorReplay } from './replay.js';

const TARGET = 'game.example:4000';

// ── a small synthetic map ────────────────────────────────────────────────────

interface Spec {
  id: string;
  title: string;
  to?: Partial<Record<Direction, string | null>>;
  area?: string;
  aliasOf?: string;
  description?: string;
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
