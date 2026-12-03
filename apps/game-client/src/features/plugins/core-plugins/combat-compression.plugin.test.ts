import { PATTERNS, createCombatCompressionPlugin } from './combat-compression.plugin';

// Real chain-lightning output with anti-magic shell up (user capture, 2026-11-17).
const CHAIN_LIGHTNING = [
  'Your lightning does HORRID things to the Palimpsest!',
  'You are struck by your own lightning!',
  'Your lightning misses you.',
  'Your lightning hits the Palimpsest.',
  'You are struck by your own lightning!',
  'Your lightning misses you.',
  'The Palimpsest has quite a few wounds. ',
];

const ECHO = PATTERNS.find((p) => p.configKey === 'squelchSelfLightningEcho')!;
const echoRe = new RegExp(ECHO.pattern, 'm');

function enable(config: Record<string, unknown>) {
  const registerOmitRules = jest.fn();
  const api: any = {
    getConfig: () => config,
    registerOmitRules,
    registerAction: jest.fn(),
    log: jest.fn(),
  };
  createCombatCompressionPlugin().onEnable!(api);
  return registerOmitRules.mock.calls[0][0] as Array<{ pattern: string; flags: string }>;
}

const survivors = (rules: Array<{ pattern: string; flags: string }>) =>
  CHAIN_LIGHTNING.filter((line) => !rules.some((r) => new RegExp(r.pattern, r.flags).test(`${line}\n`)));

describe('self lightning echo toggle', () => {
  it('matches only the two rebound lines, including with the trailing newline of a raw line', () => {
    expect(CHAIN_LIGHTNING.filter((l) => echoRe.test(`${l}\n`))).toEqual([
      'You are struck by your own lightning!',
      'Your lightning misses you.',
      'You are struck by your own lightning!',
      'Your lightning misses you.',
    ]);
  });

  it('does not match lightning aimed at someone else or a hit on you by another caster', () => {
    expect(echoRe.test('Your lightning misses Bob.\n')).toBe(false);
    expect(echoRe.test("Bob's lightning misses you.\n")).toBe(false);
    expect(echoRe.test('You are struck by Bob\'s lightning!\n')).toBe(false);
  });

  it('is visible by default (opt-in)', () => {
    expect(ECHO.defaultSquelch).toBe(false);
    expect(survivors(enable({}))).toEqual(CHAIN_LIGHTNING);
  });

  it('hides exactly the rebound lines when switched on, leaving the damage and condition lines', () => {
    expect(survivors(enable({ squelchSelfLightningEcho: true }))).toEqual([
      'Your lightning does HORRID things to the Palimpsest!',
      'Your lightning hits the Palimpsest.',
      'The Palimpsest has quite a few wounds. ',
    ]);
  });

  it('uses its own category so the arena-observer squelch filter ignores it', () => {
    expect(ECHO.categoryLabel).toBe('Self Spell Echo');
  });
});

// Defence lines, one per individual defence. [corpus] = copied from the server log corpus,
// [owner] = the owner's wording for messages newer than the corpus (2026-12-02).
const DEFENCE_LINES: Array<{ key: string; lines: string[] }> = [
  // The attacked-with word can be a skill ("dodges your uppercut.", "parries your tiger strike.", "blocks your jab with a shield.").
  { key: 'squelchAvoidDodge', lines: ["A gnome stone excavator dodges your attack.", "You dodge a thread vendor's attack.", 'Tobryck dodges your uppercut.', "You dodge Yulik's uppercut."] }, // [corpus]
  { key: 'squelchAvoidParry', lines: ['The corrupted golem parries your attack.', "You parry a gnome stone excavator's attack.", 'Tobryck parries your jab.', 'Tobryck parries your tiger strike.', "You parry Yulik's jab."] }, // [corpus]
  { key: 'squelchAvoidBlock', lines: ['Someone blocks your attack with a shield.', "You block a gnome's attack with your shield.", 'Tobryck blocks your jab with a shield.', "You block Yulik's jab with your shield."] }, // [corpus]
  { key: 'squelchAvoidSenseAttack', lines: ['Hoelun senses your attack coming and avoids its blow.'] }, // [corpus]
  { key: 'squelchAvoidBardDeflect', lines: ["Maccus senses they're about to be hit and deflects the blow."] }, // [corpus]
  { key: 'squelchAvoidDangerSenseSelf', lines: ["You sense you're about to be hit and deflect the blow."] }, // [owner]
  { key: 'squelchAvoidSlip', lines: ["You step clear of Altacas's swing.", 'Altacas steps clear of your swing.'] }, // [owner]
  {
    key: 'squelchAvoidPitGuard',
    lines: [
      "You catch Altacas's blow on your forearms.", // [owner]
      'Altacas catches your blow on his forearms.', // [owner]
      "Maiko catches a gnome student's blow on her forearms.", // [corpus]
      'You turn aside another blow from Altacas with your other forearm.', // [owner]
      'Altacas turns aside another of your blows with his other forearm.', // [owner]
    ],
  },
];

const NOT_DEFENCES = [
  "Altacas's punch hits you.",
  'Your thrust *** DEVASTATES *** a gnome stone excavator!',
  'Altacas catches a cold.',
  'You step into the room.',
  'Altacas steps clear of the doorway.',
  'You turn aside and leave.',
  'You dodge the falling rock.',
  'Tobryck blocks your path.',
  'Tobryck parries your attack and laughs at you in front of everyone.',
];

const squelched = (rules: Array<{ pattern: string; flags: string }>, line: string) =>
  rules.some((r) => new RegExp(r.pattern, r.flags).test(`${line}\n`));

describe('defence lines (dodge, parry, shield block, danger sense, slip, pit guard)', () => {
  it('every defence line is squelched by default, including with the raw line\'s trailing newline', () => {
    const rules = enable({});
    for (const { lines } of DEFENCE_LINES) {
      for (const l of lines) expect([l, squelched(rules, l)]).toEqual([l, true]);
    }
  });

  it('each defence has its own toggle in the Avoidance category, default on', () => {
    for (const { key } of DEFENCE_LINES) {
      const p = PATTERNS.find((x) => x.configKey === key);
      expect(p?.categoryLabel).toBe('Avoidance');
      expect(p?.defaultSquelch).toBe(true);
    }
  });

  it('switching one defence off shows only that defence', () => {
    for (const { key, lines } of DEFENCE_LINES) {
      const rules = enable({ [key]: false });
      for (const l of lines) expect([key, l, squelched(rules, l)]).toEqual([key, l, false]);
      for (const other of DEFENCE_LINES.filter((o) => o.key !== key)) {
        for (const l of other.lines) expect([key, l, squelched(rules, l)]).toEqual([key, l, true]);
      }
    }
  });

  it('leaves ordinary combat and movement lines alone', () => {
    const rules = enable({});
    for (const l of NOT_DEFENCES) expect([l, squelched(rules, l)]).toEqual([l, false]);
  });
});
