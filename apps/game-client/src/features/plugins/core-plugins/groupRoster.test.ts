// The roster is a module-level singleton: every test gets a fresh module graph.
type Roster = typeof import('./groupRoster');

const GR = (leader: string, members: string[]) =>
  [`${leader}'s group:`, ...[leader, ...members].map((n) => `[51 Arm] ${n.padEnd(16)} 100% hp  83% mana 100% mv`)];
const PROMPT = '<1645/1645hp 962/1240m 406/406mv>';

function load() {
  jest.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const roster = require('./groupRoster') as Roster;
  const reader = roster.createGroupReader();
  const feed = (...lines: string[]) => lines.forEach((l) => reader.feed(l));
  return { ...roster, reader, feed };
}

const MAX = 120_000;

describe('groupRoster', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('knows nothing before anything is read', () => {
    const { isGrouped } = load();
    expect(isGrouped('Kabal', MAX)).toBeUndefined();
  });

  it('reads a whole `gr` reply, leader included, when the first non-row line ends it', () => {
    const { feed, isGrouped } = load();
    feed(...GR('Archal', ['Kabal', 'Tiberius']));
    expect(isGrouped('Kabal', MAX)).toBeUndefined(); // the reply is not over until a line that is not a row
    feed(PROMPT);
    expect(isGrouped('kabal', MAX)).toBe(true);
    expect(isGrouped('Archal', MAX)).toBe(true);
    expect(isGrouped('Ezrianne', MAX)).toBe(false);
  });

  it('a new list replaces the old one', () => {
    const { feed, isGrouped } = load();
    feed(...GR('Archal', ['Kabal']), PROMPT);
    feed(...GR('Archal', ['Tiberius']), PROMPT);
    expect(isGrouped('Kabal', MAX)).toBe(false);
    expect(isGrouped('Tiberius', MAX)).toBe(true);
  });

  it('handles mob rows and a leader we cannot see', () => {
    const { feed, isGrouped } = load();
    feed("someone's group:", '[51 Mob] An earth elemental  95% hp 100% mana 100% mv', PROMPT);
    expect(isGrouped('An earth elemental', MAX)).toBe(true);
  });

  it('a group tell proves its speaker is in, and says nothing about anyone else', () => {
    const { feed, isGrouped } = load();
    feed("Archal tells the group 'rescue'");
    expect(isGrouped('Archal', MAX)).toBe(true);
    expect(isGrouped('Kabal', MAX)).toBeUndefined();
    feed("Someone tells the group 'A rescue'", "You tell the group 'hello'");
    expect(isGrouped('Someone', MAX)).toBeUndefined();
  });

  it('a join to our own group is a member; a join to a stranger\'s group is not', () => {
    const { feed, isGrouped } = load();
    feed('Ithelim joins your group.');
    expect(isGrouped('Ithelim', MAX)).toBe(true);

    feed(...GR('Archal', []), PROMPT);
    feed("Taeborlin joins Maccus's group.");
    expect(isGrouped('Taeborlin', MAX)).toBe(false);
    feed("Kabal joins Archal's group.");
    expect(isGrouped('Kabal', MAX)).toBe(true);
  });

  it('ignores a join to a leader we have never seen, and to "someone"', () => {
    const { feed, isGrouped } = load();
    feed("Kabal joins Archal's group.");
    expect(isGrouped('Kabal', MAX)).toBeUndefined();
    feed("someone's group:", PROMPT);
    feed("Erindor joins someone's group.");
    expect(isGrouped('Erindor', MAX)).toBe(false);
  });

  it('a removal takes a member out', () => {
    const { feed, isGrouped } = load();
    feed(...GR('Archal', ['Aeshma']), PROMPT);
    feed('You remove Aeshma from your group.');
    expect(isGrouped('Aeshma', MAX)).toBe(false);
  });

  it('goes back to "unknown" once the information is older than the caller allows', () => {
    const { feed, isGrouped } = load();
    feed(...GR('Archal', ['Kabal']), PROMPT);
    jest.advanceTimersByTime(60_000);
    expect(isGrouped('Kabal', 120_000)).toBe(true);
    expect(isGrouped('Ezrianne', 120_000)).toBe(false);
    expect(isGrouped('Kabal', 30_000)).toBeUndefined();
    expect(isGrouped('Ezrianne', 30_000)).toBeUndefined();
  });

  it('clearRoster forgets everything', () => {
    const { feed, isGrouped, clearRoster } = load();
    feed(...GR('Archal', ['Kabal']), PROMPT);
    clearRoster();
    expect(isGrouped('Kabal', MAX)).toBeUndefined();
    feed("Kabal joins Archal's group."); // the leader is forgotten too
    expect(isGrouped('Kabal', MAX)).toBeUndefined();
  });

  it('tells listeners when something was learned, until they unsubscribe', () => {
    const { feed, onRosterChange } = load();
    const heard = jest.fn();
    const off = onRosterChange(heard);
    feed(...GR('Archal', ['Kabal']));
    expect(heard).not.toHaveBeenCalled();
    feed(PROMPT);
    expect(heard).toHaveBeenCalledTimes(1);
    feed('Ithelim joins your group.');
    expect(heard).toHaveBeenCalledTimes(2);
    off();
    feed('Ithelim joins your group.');
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('two readers over the same text do not disturb each other', () => {
    const { createGroupReader, isGrouped } = load();
    const a = createGroupReader();
    const b = createGroupReader();
    for (const l of [...GR('Archal', ['Kabal']), PROMPT]) {
      a.feed(l);
      b.feed(l);
    }
    expect(isGrouped('Kabal', MAX)).toBe(true);
    expect(isGrouped('Archal', MAX)).toBe(true);
  });

  it('ignores unrelated lines, including a row-shaped line outside a reply', () => {
    const { feed, isGrouped } = load();
    feed('A wolf bites you.', '[51 Arm] Kabal 100% hp 83% mana 100% mv', PROMPT);
    expect(isGrouped('Kabal', MAX)).toBeUndefined();
  });
});
