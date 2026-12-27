import { abilityCommand, groupedAbilityOptions, levelTag } from './abilityOptions';
import type { AutoPilotAbility } from './autoleveling-content-types';

const ability = (name: string, type: AutoPilotAbility['type'], level: number): AutoPilotAbility => ({
  name,
  type,
  level,
  groups: [],
});

describe('levelTag', () => {
  it('is the level, and says so when the character has not reached it', () => {
    expect(levelTag(ability('Fly', 'spell', 12), 20)).toBe('(L12)');
    expect(levelTag(ability('Fly', 'spell', 12), 12)).toBe('(L12)');
    expect(levelTag(ability('Gate', 'spell', 40), 20)).toBe('(L40 — above your level)');
  });

  it('is only the level when the character level is not known', () => {
    expect(levelTag(ability('Gate', 'spell', 40), null)).toBe('(L40)');
    expect(levelTag(ability('Gate', 'spell', 40), undefined)).toBe('(L40)');
  });
});

describe('groupedAbilityOptions', () => {
  it('lists Skills, then Spells, then Songs, each A to Z, with the level tag in the label', () => {
    const options = groupedAbilityOptions(
      [
        ability('Sing B', 'song', 5),
        ability('Haste', 'spell', 30),
        ability('Bash', 'skill', 1),
        ability('Armor', 'spell', 3),
      ],
      10,
    );
    expect(options).toEqual([
      { value: 'Bash', label: 'Bash (L1)', group: 'Skills' },
      { value: 'Armor', label: 'Armor (L3)', group: 'Spells' },
      { value: 'Haste', label: 'Haste (L30 — above your level)', group: 'Spells' },
      { value: 'Sing B', label: 'Sing B (L5)', group: 'Songs' },
    ]);
  });

  it('does not reorder the list it was given', () => {
    const given = [ability('B', 'spell', 1), ability('A', 'spell', 1)];
    groupedAbilityOptions(given, 5);
    expect(given.map((a) => a.name)).toEqual(['B', 'A']);
  });
});

describe('abilityCommand', () => {
  it('casts a spell by its lower case name in quotes, as the Autopilot buffs do', () => {
    expect(abilityCommand({ name: 'Pass Door', type: 'spell' })).toBe("cast 'pass door'");
  });

  it('uses the lower case name for a skill or a song', () => {
    expect(abilityCommand({ name: 'Sneak', type: 'skill' })).toBe('sneak');
    expect(abilityCommand({ name: 'Lullaby', type: 'song' })).toBe('lullaby');
  });
});
