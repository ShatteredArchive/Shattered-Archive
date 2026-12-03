import { PATTERNS, createWeaponFlagSquelchPlugin } from './weapon-flag-squelch.plugin';

function enable(config: Record<string, unknown>) {
  const registerOmitRules = jest.fn();
  const api: any = {
    getConfig: () => config,
    registerOmitRules,
    registerAction: jest.fn(),
    log: jest.fn(),
  };
  createWeaponFlagSquelchPlugin().onEnable!(api);
  return registerOmitRules.mock.calls[0][0] as Array<{ pattern: string; flags: string }>;
}

const squelched = (rules: Array<{ pattern: string; flags: string }>, line: string) =>
  rules.some((r) => new RegExp(r.pattern, r.flags).test(`${line}\n`));

// Item procs. The unholy line is the most common weapon-flag line in the server log corpus (461,858 against 1,596
// for holy, 2026-12-02) and was missing from this plugin.
const HOLY = 'A flash of holy power erupts from a pair of bull elephant leather pit wraps and hits Tobryck!';
const UNHOLY = [
  'A flash of unholy power erupts from an adamantium great polearm and hits a gnome in a protective aura!',
  'A flash of unholy power erupts from a pair of bull elephant leather pit wraps and hits Tobryck!',
];

describe('flash-of-power procs', () => {
  it('squelches the holy and unholy procs by default, including with the raw line\'s trailing newline', () => {
    const rules = enable({});
    for (const l of [HOLY, ...UNHOLY]) expect([l, squelched(rules, l)]).toEqual([l, true]);
  });

  it('gives the unholy proc its own default-on toggle in the Unholy group', () => {
    const p = PATTERNS.find((x) => x.configKey === 'squelchUnholyFlashPower');
    expect([p?.categoryLabel, p?.defaultSquelch]).toEqual(['Unholy (U)', true]);
  });

  it('switching the unholy toggle off shows only the unholy proc', () => {
    const rules = enable({ squelchUnholyFlashPower: false });
    for (const l of UNHOLY) expect([l, squelched(rules, l)]).toEqual([l, false]);
    expect(squelched(rules, HOLY)).toBe(true);
  });

  it('does not squelch look-alikes that are not procs', () => {
    const rules = enable({});
    for (const l of [
      'A flash of unholy power erupts from the altar.',
      'You see a flash of unholy power erupts from X and hits Y!',
      'A flash of unholy power fades.',
    ]) expect([l, squelched(rules, l)]).toEqual([l, false]);
  });
});
