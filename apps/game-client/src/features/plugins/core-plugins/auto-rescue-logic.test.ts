import {
  DEFAULT_CALL_PHRASES,
  decideRescue,
  hpPercentFromCharData,
  isCall,
  normalizeCall,
  parseGroupTell,
  parseRescuedBy,
  parseYouRescue,
  readCallPhrases,
  readMode,
  readRescueRules,
} from './auto-rescue-logic';

// Lines are real captures from the Docker game-server logs (ANSI stripped), 2026-12-18.
describe('parseGroupTell', () => {
  it('reads the speaker and the text of a group tell', () => {
    expect(parseGroupTell("Archal tells the group 'rescue me'")).toEqual({ speaker: 'Archal', text: 'rescue me' });
    expect(parseGroupTell("Khexisth tells the group 'Just need archal to tank, ill resche arch'")).toEqual({
      speaker: 'Khexisth',
      text: 'Just need archal to tank, ill resche arch',
    });
  });

  it('ignores our own tells, a hidden speaker, and other channels', () => {
    expect(parseGroupTell("You tell the group 'i'll try to sneak an ele for rescues'")).toBeNull();
    expect(parseGroupTell("Someone tells the group 'A rescue'")).toBeNull();
    expect(parseGroupTell("Archal tells you 'rescue'")).toBeNull();
    expect(parseGroupTell("Joat gossips 'No one asked the Light to rescue it.'")).toBeNull();
  });
});

describe('isCall', () => {
  const phrases = readCallPhrases(DEFAULT_CALL_PHRASES);

  it('accepts the whole tell "rescue" or "rescue me", whatever the case or trailing punctuation', () => {
    for (const text of ['rescue', 'rescue me', 'Rescue', 'RESCUE ME!', 'rescue.', '  rescue   me ']) {
      expect(isCall(text, phrases)).toBe(true);
    }
  });

  it('rejects tells that merely mention rescue, and a question', () => {
    for (const text of [
      'someone rescue soraea',
      'Rescue I meant.',
      'Call the rescue, I can take the blows.',
      'rescue?',
      'Ah dame was it "rescue me" you were attuned to?',
      '',
    ]) {
      expect(isCall(text, phrases)).toBe(false);
    }
  });

  it('uses the configured phrases, comma or line separated, and none when the list is empty', () => {
    const custom = readCallPhrases('help, SAVE ME\n# comment\nrescue');
    expect([...custom].sort()).toEqual(['help', 'rescue', 'save me']);
    expect(isCall('Save me!', custom)).toBe(true);
    expect(isCall('rescue me', custom)).toBe(false);
    expect(isCall('rescue', readCallPhrases(''))).toBe(false);
    expect(readCallPhrases(undefined).size).toBe(0);
  });

  it('normalizes the same way the list does', () => {
    expect(normalizeCall(' Rescue   Me! ')).toBe('rescue me');
  });
});

describe('parseRescuedBy / parseYouRescue', () => {
  it('reads the name of a player who rescued us', () => {
    expect(parseRescuedBy('Kabal rescues you!')).toBe('Kabal');
    expect(parseRescuedBy("D'Arcy rescues you!")).toBe("D'Arcy");
  });

  it('never gives an NPC or a hidden rescuer', () => {
    for (const line of [
      'A raven rescues you!',
      'Yan Luo rescues you!',
      'An earth elemental rescues you!',
      'a menacing felbeast rescues you!',
      'Someone rescues you!',
      'Kabal rescues Archal!',
      'You rescue Khexisth!',
    ]) {
      expect(parseRescuedBy(line)).toBeNull();
    }
  });

  it('reads our own rescue', () => {
    expect(parseYouRescue('You rescue Khexisth!')).toBe('Khexisth');
    expect(parseYouRescue('Kabal rescues Archal!')).toBeNull();
    expect(parseYouRescue('You practice rescue.')).toBeNull();
  });
});

describe('hpPercentFromCharData', () => {
  it('reads the percent from a real char_data packet, rounding down', () => {
    expect(hpPercentFromCharData({ hp: 1549, max_hp: 1645, mana: 389, max_mana: 1240 })).toBe(94);
    expect(hpPercentFromCharData({ hp: 494, max_hp: 1645 })).toBe(30);
    expect(hpPercentFromCharData({ hp: 1645, max_hp: 1645 })).toBe(100);
  });

  it('gives 0 for no hit points and a negative value when dying', () => {
    expect(hpPercentFromCharData({ hp: 0, max_hp: 1645 })).toBe(0);
    expect(hpPercentFromCharData({ hp: -12, max_hp: 1645 })).toBeLessThan(0);
  });

  it('accepts numbers sent as strings', () => {
    expect(hpPercentFromCharData({ hp: '822', max_hp: '1644' })).toBe(50);
  });

  it('gives null for anything without a usable pair', () => {
    for (const bad of [null, undefined, 'x', 5, {}, { hp: 5 }, { max_hp: 5 }, { hp: 'a', max_hp: 10 }, { hp: 5, max_hp: 0 }, { hp: null, max_hp: 10 }]) {
      expect(hpPercentFromCharData(bad)).toBeNull();
    }
  });
});

describe('config', () => {
  it('reads the mode, defaulting to group rules, and a lowercased target', () => {
    expect(readMode({})).toEqual({ mode: 'rules', target: '' });
    expect(readMode({ mode: 'target', targetName: ' Archal ' })).toEqual({ mode: 'target', target: 'archal' });
    expect(readMode({ mode: 'nonsense', targetName: 42 })).toEqual({ mode: 'rules', target: '' });
  });

  it('builds rules that never rescue "everyone"', () => {
    const rules = readRescueRules({ allowedAffiliations: 'Shadow', allowedUsers: 'Archal', excludedUsers: 'Kevyn' });
    expect(rules.defaultAction).toBe('ignore');
    expect(rules.allowedAffiliations.has('shadow')).toBe(true);
    expect(rules.allowedUsers.has('archal')).toBe(true);
    expect(rules.excludedUsers.has('kevyn')).toBe(true);
    expect(rules.excludedAffiliations.size).toBe(0);
  });
});

describe('decideRescue', () => {
  const rules = readRescueRules({ allowedAffiliations: 'Shadow', allowedUsers: 'Archal', excludedUsers: 'Kevyn' });

  it('rescues a Shadow player and an always-rescue user, in rescue words', () => {
    expect(decideRescue('Tiberius', rules, 'Shadow')).toEqual({ action: 'rescue', reason: 'allowed affiliation shadow' });
    expect(decideRescue('archal', rules, 'Bloodlust')).toEqual({ action: 'rescue', reason: 'allowed user' });
  });

  it('does not rescue another clan, a player with no clan, or an excluded user (even a Shadow one)', () => {
    expect(decideRescue('Ezrianne', rules, 'Bloodlust').action).toBe('ignore');
    expect(decideRescue('Lohla', rules, '').action).toBe('ignore');
    expect(decideRescue('Kevyn', rules, 'Shadow')).toEqual({ action: 'ignore', reason: 'excluded user' });
  });

  it('asks for the affiliation when it is not known yet', () => {
    expect(decideRescue('Tiberius', rules, undefined).action).toBe('need-affiliation');
  });

  it('with no clan list, rescues only the allowed users and never asks for a whois', () => {
    const onlyUsers = readRescueRules({ allowedAffiliations: '', allowedUsers: 'Archal' });
    expect(decideRescue('Tiberius', onlyUsers, undefined).action).toBe('ignore');
    expect(decideRescue('Archal', onlyUsers, undefined).action).toBe('rescue');
  });
});
