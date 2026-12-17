import {
  MAX_COMMAND_LENGTH,
  MAX_ROUTE_COMMANDS,
  commandsFromText,
  isRouteCustomized,
  parseRouteOverrides,
  stringifyRouteOverrides,
  textFromCommands,
  validateCommands,
  withRoute,
  withoutRoute,
} from './routeOverrides';

describe('commandsFromText / textFromCommands', () => {
  it('reads one command per line, trimmed, dropping blank lines, for LF and CRLF alike', () => {
    expect(commandsFromText('  s \r\n\r\nopen south\n  \n c fly ')).toEqual(['s', 'open south', 'c fly']);
  });

  it('treats missing text as no commands', () => {
    expect(commandsFromText(undefined as unknown as string)).toEqual([]);
    expect(commandsFromText(null as unknown as string)).toEqual([]);
    expect(commandsFromText('')).toEqual([]);
  });

  it('writes the commands back one per line, and an empty route as empty text', () => {
    expect(textFromCommands(['s', 'open south'])).toBe('s\nopen south');
    expect(textFromCommands([])).toBe('');
    expect(commandsFromText(textFromCommands(['n', 'c gate bloody nose']))).toEqual(['n', 'c gate bloody nose']);
  });
});

describe('validateCommands', () => {
  it('accepts a list of text commands (and an empty list) and trims them', () => {
    expect(validateCommands([' s ', 'open south'])).toEqual({ ok: true, commands: ['s', 'open south'] });
    expect(validateCommands([])).toEqual({ ok: true, commands: [] });
  });

  it.each([
    ['not a list', 'n', 'a route is a list of commands'],
    ['a non-text command', ['n', 3], 'every command must be non-empty text'],
    ['a blank command', ['n', '  '], 'every command must be non-empty text'],
  ])('refuses %s', (_name, input, reason) => {
    expect(validateCommands(input)).toEqual({ ok: false, reason });
  });

  it('refuses a route with too many commands and a command that is too long, saying which limit', () => {
    const many = validateCommands(Array.from({ length: MAX_ROUTE_COMMANDS + 1 }, () => 'n'));
    expect(many).toEqual({ ok: false, reason: `a route holds at most ${MAX_ROUTE_COMMANDS} commands` });
    expect(validateCommands(Array.from({ length: MAX_ROUTE_COMMANDS }, () => 'n')).ok).toBe(true);

    const long = validateCommands(['x'.repeat(MAX_COMMAND_LENGTH + 1)]);
    expect(long.ok).toBe(false);
    expect(!long.ok && long.reason).toContain(`${MAX_COMMAND_LENGTH} characters`);
    expect(validateCommands(['x'.repeat(MAX_COMMAND_LENGTH)]).ok).toBe(true);
  });
});

describe('parseRouteOverrides / stringifyRouteOverrides', () => {
  it('round-trips the overrides, and nothing overridden is the text {} (the default, so it is never saved)', () => {
    const o = { 'shadow:quest_master': ['s', 'open south'], 'shadow:gem_merchant': [] };
    expect(parseRouteOverrides(stringifyRouteOverrides(o))).toEqual(o);
    expect(stringifyRouteOverrides({})).toBe('{}');
  });

  it('reads an object as well as text, so a stored object does not lose its edits', () => {
    expect(parseRouteOverrides({ 'a:b': ['n'] })).toEqual({ 'a:b': ['n'] });
  });

  it.each([
    ['nothing', undefined],
    ['blank text', '  '],
    ['torn JSON', '{"a:b": ["n"'],
    ['an array', '["n"]'],
    ['a number', 7],
    ['null', 'null'],
  ])('treats %s as no overrides, never an error', (_name, raw) => {
    expect(parseRouteOverrides(raw)).toEqual({});
  });

  it('keeps the valid routes and drops the damaged ones (a bad entry never costs the good ones)', () => {
    const raw = JSON.stringify({ 'a:ok': ['n', ' s '], 'a:text': 'n', 'a:blank': ['n', ''], 'a:num': ['n', 4] });
    expect(parseRouteOverrides(raw)).toEqual({ 'a:ok': ['n', 's'] });
  });
});

describe('withRoute / withoutRoute / isRouteCustomized', () => {
  const def = ['s', 'e'];

  it('sets a changed route without touching the others, and does not change its input', () => {
    const before = { 'x:keep': ['n'] };
    const after = withRoute(before, 'x:a', ['s', 'w'], def);
    expect(after).toEqual({ 'x:keep': ['n'], 'x:a': ['s', 'w'] });
    expect(before).toEqual({ 'x:keep': ['n'] });
    expect(isRouteCustomized(after, 'x:a')).toBe(true);
    expect(isRouteCustomized(after, 'x:b')).toBe(false);
  });

  it('drops the override when the commands are edited back to the default (same order)', () => {
    expect(withRoute({ 'x:a': ['n'] }, 'x:a', ['s', 'e'], def)).toEqual({});
    expect(withRoute({}, 'x:a', ['e', 's'], def)).toEqual({ 'x:a': ['e', 's'] }); // order matters
  });

  it('keeps an empty route as an override when the default has commands, and drops it when the default is empty', () => {
    expect(withRoute({}, 'x:a', [], def)).toEqual({ 'x:a': [] });
    expect(withRoute({ 'x:a': ['n'] }, 'x:a', [], [])).toEqual({});
  });

  it('withoutRoute removes only that route and tolerates a route that was never edited', () => {
    expect(withoutRoute({ 'x:a': ['n'], 'x:b': ['s'] }, 'x:a')).toEqual({ 'x:b': ['s'] });
    expect(withoutRoute({ 'x:b': ['s'] }, 'x:zzz')).toEqual({ 'x:b': ['s'] });
  });
});
