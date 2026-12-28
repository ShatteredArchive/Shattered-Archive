import { inputLine, loginLine, viewJsonl } from '../testing/worldFixtures';
import { MIN_DAYS, MIN_SIGHTINGS, TypedExitCounter, typedCommand } from './typedExits';

const DAY1 = Date.parse('2026-11-20T13:00:00Z');
const DAY2 = Date.parse('2026-12-10T13:00:00Z');

const connectLine = (at: number, host = 'dsl-mud.org', port = 4000): string =>
  JSON.stringify({
    type: 'game:remote-server:connect',
    subtype: '',
    level: 'info',
    timestamp: new Date(at).toISOString(),
    payload: { host, port },
  });
const closedLine = (at: number): string =>
  JSON.stringify({
    type: 'game:server:connection:client-closed',
    subtype: '',
    level: 'info',
    timestamp: new Date(at).toISOString(),
    payload: { code: 1001, reason: '' },
  });

const peak = (at: number): string[] =>
  viewJsonl(at, {
    title: 'Beneath the Peak',
    gmcpExits: ['N', 'S'],
    exitWords: ['north', 'south'],
    sector: 'mountain',
  });
const storm = (at: number, sector = 'air'): string[] =>
  viewJsonl(at, {
    title: 'Inside the Storm',
    gmcpExits: ['N', 'E', 'S', 'W'],
    exitWords: ['north', 'east', 'south', 'west'],
    sector,
  });

/** A connection: the login, the peak, then one typed command and the room it led to, then a step back. Times are one second apart from `at`. */
function visit(at: number, command: string): string[] {
  return [...peak(at), inputLine(at + 1, command), ...storm(at + 2), inputLine(at + 3, 's'), ...peak(at + 4)];
}

async function count(lines: string[]) {
  const counter = new TypedExitCounter();
  for (const line of lines) await counter.line(line);
  await counter.finish();
  return counter;
}

describe('typedCommand', () => {
  it('reads an enter command, lower-cased with single spaces', () => {
    expect(typedCommand('enter storm')).toBe('enter storm');
    expect(typedCommand('  Enter   STORM ')).toBe('enter storm');
    expect(typedCommand("enter dragon's gate")).toBe("enter dragon's gate");
  });

  it('refuses everything that is not a typed exit', () => {
    for (const line of [
      '',
      '   ',
      'enter',
      'north',
      'n',
      'say enter storm',
      'cast gate',
      'enter st;orm',
      'enter\tstorm?',
      'enter ' + 'a'.repeat(80),
    ])
      expect(typedCommand(line)).toBeUndefined();
  });
});

describe('TypedExitCounter: the typed exits the DSL players used', () => {
  it('counts a typed command that led to another room, with the room before and after, the days and the months', async () => {
    const counter = await count([
      connectLine(DAY1),
      loginLine(DAY1 + 1, 'Quartz-X'),
      ...visit(DAY1 + 10, 'enter storm'),
      closedLine(DAY1 + 100),
      connectLine(DAY2),
      loginLine(DAY2 + 1, 'Quartz-X'),
      ...visit(DAY2 + 10, 'enter storm'),
    ]);
    expect(counter.exits()).toEqual([
      {
        from: 'Beneath the Peak',
        to: 'Inside the Storm',
        command: 'enter storm',
        count: 2,
        days: 2,
        firstDay: '2026-11-20',
        lastMonth: '2026-12',
        variants: [{ command: 'enter storm', count: 2 }],
        meetsThreshold: false,
      },
    ]);
    expect(counter.counters).toEqual({ lines: expect.any(Number), connections: { 'dsl-mud.org:4000': 2 }, counted: 2 });
    expect(JSON.stringify(counter.exits())).not.toContain('Quartz-X');
  });

  it('groups the abbreviations of one command onto its longest form, and counts them together (E14)', async () => {
    const lines = [connectLine(DAY1), loginLine(DAY1 + 1, 'Quartz-X')];
    ['enter s', 'enter st', 'enter sto', 'enter stor', 'enter stor', 'enter storm'].forEach((command, i) =>
      lines.push(...visit(DAY1 + 10 + i * 20, command)),
    );
    const [only, ...rest] = (await count(lines)).exits();
    expect(rest).toEqual([]);
    expect(only).toMatchObject({
      from: 'Beneath the Peak',
      to: 'Inside the Storm',
      command: 'enter storm',
      count: 6,
      days: 1,
    });
    expect(only.variants).toEqual([
      { command: 'enter stor', count: 2 },
      { command: 'enter s', count: 1 },
      { command: 'enter st', count: 1 },
      { command: 'enter sto', count: 1 },
      { command: 'enter storm', count: 1 },
    ]);
  });

  it('keeps two different exits between the same rooms apart when their words are not abbreviations of each other', async () => {
    const lines = [
      connectLine(DAY1),
      loginLine(DAY1 + 1, 'Quartz-X'),
      ...visit(DAY1 + 10, 'enter storm'),
      ...visit(DAY1 + 40, 'enter cloud'),
    ];
    expect(
      (await count(lines))
        .exits()
        .map((e) => e.command)
        .sort(),
    ).toEqual(['enter cloud', 'enter storm']);
  });

  it('offers an exit for publication only when seen often enough on enough days (E8)', async () => {
    const lines = [connectLine(DAY1), loginLine(DAY1 + 1, 'Quartz-X')];
    for (let i = 0; i < MIN_SIGHTINGS; i += 1) lines.push(...visit(DAY1 + 10 + i * 20, 'enter storm'));
    expect((await count(lines)).exits()[0]).toMatchObject({ count: MIN_SIGHTINGS, days: 1, meetsThreshold: false }); // often, but one day
    lines.push(
      closedLine(DAY1 + 200),
      connectLine(DAY2),
      loginLine(DAY2 + 1, 'Quartz-X'),
      ...visit(DAY2 + 10, 'enter storm'),
    );
    expect((await count(lines)).exits()[0]).toMatchObject({
      count: MIN_SIGHTINGS + 1,
      days: MIN_DAYS,
      meetsThreshold: true,
    });
    const seldom = await count([
      connectLine(DAY1),
      loginLine(DAY1 + 1, 'Quartz-X'),
      ...visit(DAY1 + 10, 'enter storm'),
    ]);
    expect(seldom.exits()[0]).toMatchObject({ count: 1, meetsThreshold: false });
  });

  it('counts nothing for a move that is not a typed exit, or that did not lead to another room', async () => {
    const counter = await count([
      connectLine(DAY1),
      loginLine(DAY1 + 1, 'Quartz-X'),
      ...peak(DAY1 + 2),
      // a refused enter: the room is shown again, which the feed folds into no new room
      inputLine(DAY1 + 3, 'enter nowhere'),
      ...peak(DAY1 + 4),
      // a compass move, a chat line and a spell are not typed exits
      inputLine(DAY1 + 5, 'n'),
      ...storm(DAY1 + 6),
      inputLine(DAY1 + 7, 'say enter storm'),
      ...peak(DAY1 + 8),
      inputLine(DAY1 + 9, 'cast gate'),
      ...storm(DAY1 + 10),
      // two commands before the next room: the way is not known
      inputLine(DAY1 + 11, 'enter storm'),
      inputLine(DAY1 + 12, 'look'),
      ...peak(DAY1 + 13),
      // an enter that lands in a room that looks the same (title and exits) but for its sector is the same view to the map
      inputLine(DAY1 + 14, 'enter peak'),
      ...viewJsonl(DAY1 + 15, {
        title: 'Beneath the Peak',
        gmcpExits: ['N', 'S'],
        exitWords: ['north', 'south'],
        sector: 'air',
      }),
    ]);
    expect(counter.exits()).toEqual([]);
  });

  it('counts nothing typed before the login, nor the first room after it, and nothing from a connection that is not the DSL (E20)', async () => {
    const counter = await count([
      connectLine(DAY1),
      ...peak(DAY1 + 1),
      inputLine(DAY1 + 2, 'enter storm'), // typed at the login prompt: a name or a password
      ...storm(DAY1 + 3),
      loginLine(DAY1 + 4, 'Quartz-X'),
      inputLine(DAY1 + 5, 'enter storm'), // the room before it is not known after a login
      ...peak(DAY1 + 6),
      closedLine(DAY1 + 7),
      connectLine(DAY2, 'localhost', 31000),
      loginLine(DAY2 + 1, 'Zztrainee'),
      ...visit(DAY2 + 2, 'enter storm'),
      closedLine(DAY2 + 99),
    ]);
    expect(counter.exits()).toEqual([]);
    expect(counter.counters.connections).toEqual({ 'dsl-mud.org:4000': 1, 'localhost:31000': 1 });
    expect(counter.counters.counted).toBe(1);
  });

  it("forgets the room between two connections, so a typed command is never paired with the other connection's room", async () => {
    const counter = await count([
      connectLine(DAY1),
      loginLine(DAY1 + 1, 'Quartz-X'),
      ...peak(DAY1 + 2),
      closedLine(DAY1 + 3),
      connectLine(DAY1 + 10),
      loginLine(DAY1 + 11, 'Quartz-X'),
      inputLine(DAY1 + 12, 'enter storm'),
      ...storm(DAY1 + 13),
    ]);
    expect(counter.exits()).toEqual([]);
  });

  it('reads a connection that spans a batch of records and ignores a connection that never ends', async () => {
    const lines = [connectLine(DAY1), loginLine(DAY1 + 1, 'Quartz-X')];
    for (let i = 0; i < 150; i += 1) lines.push(...visit(DAY1 + 10 + i * 20, 'enter storm')); // more than the batch size of records
    const counter = await count(lines);
    expect(counter.exits()[0]).toMatchObject({ count: 150 });
    expect(counter.counters.counted).toBe(1);
  });
});
