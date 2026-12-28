import { enabledBuffs, isKnownBuff, parseBuffLine, TRAVEL_BUFFS } from './travelBuffs';

describe('enabledBuffs', () => {
  it('is the buffs a setting names, in the player\u0027s order, whatever the case or separator', () => {
    expect(enabledBuffs('fly, pass door, invisibility').map((b) => b.id)).toEqual(['fly', 'pass door', 'invisibility']);
    expect(enabledBuffs('Invisibility;FLY\npass door').map((b) => b.id)).toEqual(['invisibility', 'fly', 'pass door']);
    expect(enabledBuffs('pass door').map((b) => b.command)).toEqual(['c pass']);
  });

  it('is none for an empty setting or a missing one', () => {
    expect(enabledBuffs('')).toEqual([]);
    expect(enabledBuffs(undefined)).toEqual([]);
    expect(enabledBuffs(' , ; ')).toEqual([]);
  });
});

describe('enabledBuffs: commands', () => {
  it('knows fly, pass door and invisibility by the command as the player wrote it, and sends it as written', () => {
    const found = enabledBuffs("cast 'fly'; c pass; cast 'invis self'");
    expect(found.map((b) => b.id)).toEqual(['fly', 'pass door', 'invisibility']);
    expect(found.map((b) => b.command)).toEqual(["cast 'fly'", 'c pass', "cast 'invis self'"]);
    expect(found.every((b) => b.on !== null && b.off !== null)).toBe(true);
  });

  it('keeps any other command as it is, with no lines to read', () => {
    const [custom] = enabledBuffs("cast 'sanctuary'");
    expect(custom).toEqual({ id: 'sanctuary', command: "cast 'sanctuary'", on: null, off: null });
  });

  it('lists a spell once however it is written, and keeps the player\u0027s order', () => {
    expect(enabledBuffs("c fly, cast 'bless', fly, cast fly").map((b) => b.id)).toEqual(['fly', 'bless']);
  });

  it('tells known spells from the rest', () => {
    expect(isKnownBuff('pass door')).toBe(true);
    expect(isKnownBuff('bless')).toBe(false);
  });
});

describe('parseBuffLine', () => {
  it.each([
    ['Your feet rise off the ground.', 'fly', true],
    ['You float gently to the ground.', 'fly', false],
    ['You slowly float to the ground.', 'fly', false],
    ['You turn translucent.', 'pass door', true],
    ['You feel solid again.', 'pass door', false],
    ['You fade out of existence.', 'invisibility', true],
    ['You are no longer invisible.', 'invisibility', false],
  ])('reads "%s" as %s %s', (line, id, on) => {
    expect(parseBuffLine(line)).toEqual({ id, on });
  });

  it('is null for other lines, including a failed cast, part of a line and the same words said by a player', () => {
    expect(parseBuffLine('You lost your concentration.')).toBeNull();
    expect(parseBuffLine('You turn translucent. Pass.')).toBeNull();
    expect(parseBuffLine("Ann says 'You turn translucent.'")).toBeNull();
    expect(parseBuffLine('')).toBeNull();
  });

  it('knows each buff by one command the player types', () => {
    expect(TRAVEL_BUFFS.map((b) => b.command)).toEqual(['c fly', 'c pass', 'c invis self']);
  });
});
