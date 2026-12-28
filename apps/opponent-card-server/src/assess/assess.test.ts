import { assessAll, quantile, type Calculated, type Subject } from './assess.js';
import { className, craftedBonus, raceName } from './names.js';
import { fileName, groupFile, withBaseLine, indexFile, outOfRangeFile, section, withAssessment, type Ranged } from './report.js';

// Every name here is invented.
const calc: Calculated = { min: 800, max: 1200, average: 1000 };
const player = (name: string, likely: number, over: Partial<Subject> & { readings?: number; low?: number } = {}): Subject => {
  const { readings = 12, low = Math.min(likely - 50, 1000), ...rest } = over;
  return { name, level: 51, race: 'Human', cls: 'Paladin', calc, hp: { low, likely, high: likely + 50, readings }, ...rest };
};
const crowd = (count: number, likely: number, over: Parameters<typeof player>[2] = {}, prefix = 'Peer'): Subject[] =>
  Array.from({ length: count }, (_, index) => player(`${prefix}${index}`, likely + index * 10, over));
const find = (subjects: Subject[], name: string) => assessAll(subjects).assessments.find((entry) => entry.name === name)!;

describe('names', () => {
  it('spells out short codes and keeps the rest', () => {
    expect(raceName('H-Ogre')).toBe('Half Ogre');
    expect(raceName('Human')).toBe('Human');
    expect(raceName(undefined)).toBeUndefined();
    expect(className('Slr')).toBe('Dragonslayer');
    expect(className('Dra')).toBe('Dra');
    expect(className('')).toBeUndefined();
  });

  it('reads the rosters own spellings', () => {
    expect(raceName('Shalonesti elf')).toBe('Shalonesti Elf');
    expect(raceName('Half ogre')).toBe('Half Ogre');
    expect(className('Shadow Knight')).toBe('Shadowknight');
    expect(className('Dragon Slayer')).toBe('Dragonslayer');
    expect(className('Wu Jen')).toBe('Wu Jen');
  });
});

describe('craftedBonus', () => {
  it('counts six crafted pieces, more for casters and healers', () => {
    expect(craftedBonus('Battlerager')).toBe(150);
    expect(craftedBonus('Mage')).toBe(240);
    expect(craftedBonus('Cleric')).toBe(240);
    expect(craftedBonus('Paladin')).toBe(150);
    expect(craftedBonus('Shadowknight')).toBe(150);
  });
});

describe('quantile', () => {
  it('falls between neighbours', () => {
    expect(quantile([10, 20], 0.5)).toBe(15);
    expect(quantile([10, 20, 30], 1)).toBe(30);
  });
});

describe('assessAll', () => {
  const others = crowd(5, 2000, { race: 'Ogre', cls: 'Warrior' }, 'Other');

  it('places a player against the level and against the same race and class', () => {
    const found = find([...crowd(5, 1500), player('Testvorn', 1700), ...others], 'Testvorn');
    expect(found).toMatchObject({ levelPosition: 'mid', peers: 5, peerPosition: 'high', confidence: 'solid' });
    expect(found.theoretical).toEqual({ hp: 1350, set: 25 });
  });

  it('ranks against even one peer, and counts an equal one as the middle', () => {
    const found = find([player('Peer', 1500), player('Thin', 1600, { readings: 2 }), player('Testvorn', 1500), ...others], 'Testvorn');
    expect(found).toMatchObject({ peers: 1, peerPosition: 'mid', levelPosition: 'low' });
  });

  it('never compares across levels, and has a theoretical max at any level the calculator knows', () => {
    const found = find([...crowd(8, 2000), player('Young', 900, { level: 30, readings: 3 })], 'Young');
    expect(found).toMatchObject({ levelPosition: null, peers: 0, peerPosition: null, confidence: 'thin' });
    expect(found.theoretical).toEqual({ hp: 1350, set: 25 });
  });

  it('leaves out what is unknown', () => {
    expect(find([player('Lost', 900, { level: undefined })], 'Lost')).toMatchObject({ levelPosition: null, peers: 0, flag: null });
    const found = find([...crowd(5, 2000), player('Blank', 2000, { race: undefined, cls: undefined })], 'Blank');
    expect(found).toMatchObject({ peers: 0, peerPosition: null, theoretical: null });
    expect(find([player('Nocalc', 1, { calc: undefined })], 'Nocalc').theoretical).toBeNull();
  });

  it('knows the usual distance from the calculator only with enough players', () => {
    expect(assessAll(crowd(5, 2000)).usualGap).toBe(1020);
    expect(assessAll(crowd(2, 2000)).usualGap).toBeNull();
  });

  // the theoretical max here is 1200 + 150 (a +25 set) = 1350, so other gear reaches 1750
  const flagged = (likely: number, over: Parameters<typeof player>[2] = {}) =>
    find([player('Testvorn', likely, { low: 1000, ...over })], 'Testvorn');

  it('is nothing unusual up to the theoretical max, unusual over it, and red beyond the other gear', () => {
    expect(flagged(1350)).toMatchObject({ flag: 'none', why: null, theoretical: { hp: 1350, set: 25 } });
    expect(flagged(1351)).toMatchObject({ flag: 'unusual', why: 'likely over' });
    expect(flagged(1750)).toMatchObject({ flag: 'unusual', why: 'likely over' });
    expect(flagged(1751)).toMatchObject({ flag: 'red', why: 'beyond other gear' });
    expect(flagged(1500, { low: 1351 })).toMatchObject({ flag: 'red', why: 'whole band over' });
  });

  it('shows a high end far past the max, and holds back a red flag on few readings', () => {
    const wide = (high: number) => find([player('Testvorn', 1300, { hp: { low: 1000, likely: 1300, high, readings: 12 } })], 'Testvorn');
    expect(wide(1750).flag).toBe('none');
    expect(wide(1751)).toMatchObject({ flag: 'unusual', why: 'swings high' });
    expect(flagged(3000, { readings: 9 })).toMatchObject({ flag: 'unusual', why: 'beyond other gear' });
  });

  it('has no flag without a max to compare with', () => {
    for (const over of [{ calc: undefined }, { level: undefined }, { cls: undefined }]) {
      expect(flagged(5000, over)).toMatchObject({ flag: null, why: null, theoretical: null });
    }
  });
});

describe('group summaries', () => {
  it('leaves out red-flagged players and far outliers, and counts against the calculator', () => {
    const report = assessAll([...crowd(8, 1500), player('Big', 3000)]);
    const summary = report.groups.find((group) => group.by === 'class')!;
    expect(summary).toMatchObject({ group: 'Paladin', players: 8, excluded: 1, lowest: 1500, highest: 1570, review: false });
    expect(summary.calculator).toMatchObject({ players: 8, below: 0, inside: 8, above: 0, min: 950, max: 1750 });
  });

  it('gives no expected range to a member of unknown class', () => {
    const summary = assessAll([player('Blank', 1500, { cls: undefined })]).groups[0];
    expect(summary.calculator).toMatchObject({ players: 1, below: 0, inside: 0, above: 0 });
  });

  it('flags a group whose players are mostly far from the usual distance', () => {
    const odd = crowd(6, 2600, { race: 'Ogre', cls: 'Warrior', calc: { ...calc, max: 2600 } }, 'Odd');
    const report = assessAll([...crowd(20, 1900), ...odd]);
    expect(report.groups.filter((group) => group.review).map((group) => group.group).sort()).toEqual(['Ogre', 'Warrior']);
    const file = groupFile(report.groups.find((group) => group.group === 'Ogre')!, report.usualGap);
    expect(file).toContain('**Flagged for review:**');
    expect(indexFile('race', report.groups.filter((group) => group.by === 'race'), report.usualGap)).toContain('| review |');
  });

  it('says so when a group is small, has no calculator figure or nothing is known', () => {
    const report = assessAll([player('Alone', 1500, { calc: undefined })]);
    const file = groupFile(report.groups[0], report.usualGap);
    expect(file).toContain('Fewer than 5 players');
    expect(file).toContain('No calculator figure.');
    const index = indexFile('class', report.groups.slice(1), null);
    expect(index).toContain('unknown');
    expect(index).toContain('| - | too few |');
    expect(groupFile(assessAll([player('Alone', 1500)]).groups[0], null)).not.toContain('all players:');
    expect(fileName('Wu Jen/..')).toBe('Wu Jen.md');
  });
});

describe('a group of nothing but red-flagged players', () => {
  it('has no summary', () => {
    const report = assessAll([...crowd(6, 1500), player('Big', 2600, { race: 'Ogre', cls: 'Paladin' })]);
    expect(report.assessments.find((entry) => entry.name === 'Big')!.flag).toBe('red');
    expect(report.groups.map((group) => group.group)).toEqual(['Paladin', 'Human']);
  });
});

describe('the card section', () => {
  const subjects = [...crowd(6, 1500), player('Big', 2401), player('Young', 900, { level: 30, readings: 1 })];

  it('is five lines', () => {
    expect(section(find(subjects, 'Big'))).toBe(
      '## Assessment\n\n- **Red flag**: beyond other gear\n- **HIGH** hp for their level\n- **HIGH** hp against **6** peers\n' +
        '- **12** readings\n- **1350** theoretical max (+25 set), **1750** with other hp gear\n',
    );
  });

  it('says what is unknown, and when nothing is unusual', () => {
    expect(section(find([player('Young', 900, { level: 30, readings: 1, calc: undefined })], 'Young'))).toBe(
      '## Assessment\n\n- **Flag unknown**\n- **UNKNOWN** hp for their level\n- **UNKNOWN** hp against **0** peers\n' +
        '- **1** reading\n- **UNKNOWN** theoretical max\n',
    );
    expect(section(find([player('Testvorn', 1000)], 'Testvorn'))).toContain('- **Nothing unusual**\n');
    expect(section(find([player('Peer', 2), player('Testvorn', 1)], 'Testvorn'))).toContain('**1** peer\n');
  });

  it('is replaced on a second run and removed when there is no estimate', () => {
    const assessment = find(subjects, 'Big');
    const once = withAssessment('# Big\n\n- Level: 51\n', assessment);
    expect(withAssessment(once, assessment)).toBe(once);
    expect(withAssessment(once, null)).toBe('# Big\n\n- Level: 51\n');
  });
});

describe('the list of players above the theoretical max', () => {
  const row = (name: string, likely: number, readings = 12, level = 51): Ranged => {
    const assessment = find([player(name, likely, { low: 1000, readings, level })], name);
    return {
      race: 'Human',
      cls: 'Paladin',
      level,
      band: { low: 1000, high: likely },
      assessment: { ...assessment, theoretical: assessment.theoretical! },
    };
  };

  it('lists red flags apart from the unusual, each the furthest over first', () => {
    const wide = row('Wide', 1300);
    wide.assessment = { ...wide.assessment, flag: 'unusual', why: 'swings high' };
    wide.band = { low: 1000, high: 2000 };
    const file = outOfRangeFile([
      row('Fine', 1300), row('Over', 1360, 4), row('More', 1500), row('Same', 1500), row('Huge', 2400), row('Big', 1800),
      row('Barely', 5000, 3), row('Young', 5000, 12, 30), wide,
    ]);
    expect(file).toContain('7 level 51 players with 4 or more readings.');
    expect(file).not.toMatch(/Barely|Young|Fine/);
    expect(file.split('\n').filter((line) => /^(##|\| [A-Z][a-z]+ \|)/.test(line) && !line.startsWith('| Name'))).toEqual([
      '## Red flags (2)',
      '| Huge | Human Paladin | 2400 (1000 to 2400) | 1350 | +25 | 1050 | beyond other gear | 12 |',
      '| Big | Human Paladin | 1800 (1000 to 1800) | 1350 | +25 | 450 | beyond other gear | 12 |',
      '## Unusual (3)',
      '| More | Human Paladin | 1500 (1000 to 1500) | 1350 | +25 | 150 | likely over | 12 |',
      '| Same | Human Paladin | 1500 (1000 to 1500) | 1350 | +25 | 150 | likely over | 12 |',
      '| Over | Human Paladin | 1360 (1000 to 1360) | 1350 | +25 | 10 | likely over | 4 (thin) |',
      '## Watch: likely is within, only the high estimate is far over (1)',
      '| Wide | Human Paladin | 1300 (1000 to 2000) | 1350 | +25 | -50 | swings high | 12 |',
    ]);
  });

  it('says when there is nobody', () => {
    expect(outOfRangeFile([])).toContain('## Red flags (0)\n\nNone.');
  });
});

describe('the theoretical max line', () => {
  const card = '# A\n\n- Likely base HP: 1500 (likely band 1400 to 1600, 12 readings)\n- Defeats seen: 1\n';

  it('goes under the likely base once however often it runs, replacing an older line', () => {
    const assessment = find([player('Testvorn', 1500)], 'Testvorn');
    const once = withBaseLine(card.replace('- Defeats', '- Expected base HP: 1 to 2\n- Defeats'), assessment);
    expect(once).toContain('12 readings)\n- Theoretical max: 1350 (+25 set)\n- Defeats');
    expect(once).not.toContain('Expected base HP');
    expect(withBaseLine(once, assessment)).toBe(once);
    expect(withBaseLine(once, null)).toBe(card);
  });

  it('says unknown without a figure', () => {
    expect(withBaseLine(card, find([player('Testvorn', 1500, { calc: undefined })], 'Testvorn'))).toContain('- Theoretical max: unknown');
  });
});
