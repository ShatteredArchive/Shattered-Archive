import { FightExtractor, type Fight } from './extract.js';
import { BUFFER_LINES, GAP_LINES } from './limits.js';

// Every name here is invented.
function run(lines: string[], extractor = new FightExtractor()): Fight[] {
  return lines.flatMap((line) => extractor.push(line));
}
const bounds = (fights: Fight[]) => fights.map(({ name, lo, hi }) => ({ name, lo, hi }));
const filler = (count: number) => Array.from({ length: count }, (_, i) => `The wind blows ${i}.`);

const HIT = "Kessa's slash hits Vorn!"; // 9-12
const WOUND = 'Your slash wounds Vorn!'; // 17-20
const DEAD = 'Vorn is DEAD!!';

describe('one fight', () => {
  it('bounds the life by the hits before the killing hit and by all hits', () => {
    expect(bounds(run([HIT, WOUND, DEAD]))).toEqual([{ name: 'Vorn', lo: 10, hi: 32 }]);
  });

  it('leaves the upper bound unknown when no hit is seen just before the death', () => {
    expect(bounds(run([HIT, WOUND, ...filler(5), DEAD]))).toEqual([{ name: 'Vorn', lo: 27, hi: null }]);
    expect(bounds(run([HIT, WOUND, ...filler(4), DEAD]))).toEqual([{ name: 'Vorn', lo: 10, hi: 32 }]);
  });

  it('leaves the upper bound unknown for a hit with no upper limit', () => {
    const fights = run([HIT, "Kessa's cone of fire does UNSPEAKABLE things to Vorn!", DEAD]);
    expect(bounds(fights)).toEqual([{ name: 'Vorn', lo: 10, hi: null }]);
  });

  it('ignores hits on others, and a death with no hit seen on it', () => {
    expect(run(["Kessa's slash hits Ilvane!", DEAD])).toEqual([]);
    expect(bounds(run([HIT, "Kessa's slash MUTILATES Ilvane!", WOUND, DEAD]))).toEqual([{ name: 'Vorn', lo: 10, hi: 32 }]);
  });

  it('counts a hit on a line that carries the reader prompt', () => {
    const fights = run([`<900/900hp 1/1m 1/1mv 1tnl> [A Hall] [N] [1:00pm] ${HIT}`, WOUND, DEAD]);
    expect(bounds(fights)).toEqual([{ name: 'Vorn', lo: 10, hi: 32 }]);
  });

  it('gives no fight for a creature named with an article', () => {
    expect(run(["Kessa's slash hits an ogre!", 'An ogre is DEAD!!'])).toEqual([]);
  });

  it('adds weapon flags: one to the lower bound each, twice their value to the upper', () => {
    const flags = [
      'Vorn is struck by lightning from a test blade.', // 3
      'Vorn is burned by a test blade.', // 4
      'A test blade freezes Vorn.', // 4
      'A test blade draws life from Vorn.', // 4
    ];
    expect(bounds(run([...flags, HIT, WOUND, DEAD]))).toEqual([{ name: 'Vorn', lo: 14, hi: 62 }]);
  });

  it('scores a proc line that says "hits" as a weapon flag, not as the hits band', () => {
    const fights = run(['A flash of holy power erupts from a test ring and hits Vorn!', WOUND, DEAD]);
    expect(bounds(fights)).toEqual([{ name: 'Vorn', lo: 2, hi: 30 }]);
  });
});

describe('where a fight begins', () => {
  it('keeps a shadow apart from its owner', () => {
    const fights = run([HIT, "Kessa's slash MUTILATES Vorn's shadow!", "Vorn's shadow is DEAD!!", WOUND, DEAD]);
    expect(bounds(fights)).toEqual([{ name: 'Vorn', lo: 10, hi: 32 }]);
  });

  it('uses the first life of a revived player and not the second', () => {
    const fights = run([HIT, WOUND, DEAD, 'Vorn shudders and rises to his feet.', HIT, DEAD]);
    expect(bounds(fights)).toEqual([{ name: 'Vorn', lo: 10, hi: 32 }]);
  });

  it('starts again at full health and after an earlier death', () => {
    expect(bounds(run([HIT, 'Vorn is in excellent condition.', WOUND, DEAD]))).toEqual([{ name: 'Vorn', lo: 1, hi: 20 }]);
    expect(bounds(run([HIT, DEAD, WOUND, DEAD]))).toEqual([
      { name: 'Vorn', lo: 1, hi: 12 },
      { name: 'Vorn', lo: 1, hi: 20 },
    ]);
  });

  it(`gives up after more than ${GAP_LINES} lines that do not mention the name`, () => {
    expect(bounds(run([HIT, ...filler(GAP_LINES), WOUND, DEAD]))).toEqual([{ name: 'Vorn', lo: 10, hi: 32 }]);
    expect(bounds(run([HIT, ...filler(GAP_LINES + 1), WOUND, DEAD]))).toEqual([{ name: 'Vorn', lo: 1, hi: 20 }]);
  });

  it('still reads a fight after far more lines than it keeps', () => {
    const extractor = new FightExtractor();
    run(filler(BUFFER_LINES * 2 + 5), extractor);
    expect(bounds(run([HIT, WOUND, DEAD], extractor))).toEqual([{ name: 'Vorn', lo: 10, hi: 32 }]);
  });
});

describe('two sessions in one server log', () => {
  const prompt = (max: number, text: string) => `<${max}/${max}hp 1/1m 1/1mv 1tnl> ${text}`;

  it('drops a fight whose prompts switch between two characters and back', () => {
    expect(run([prompt(900, HIT), prompt(1200, HIT), prompt(900, WOUND), DEAD])).toEqual([]);
  });

  it('keeps a fight where the max HP changes once, as a buff does', () => {
    expect(run([prompt(900, HIT), prompt(950, WOUND), DEAD])).toHaveLength(1);
  });
});

it('gives the same fingerprint to the same fight and another to a different one', () => {
  const [first] = run([HIT, WOUND, DEAD]);
  const [again] = run(['Something unrelated.', HIT, WOUND, DEAD]);
  const [other] = run([WOUND, HIT, DEAD]);
  expect(again.fingerprint).toBe(first.fingerprint);
  expect(other.fingerprint).not.toBe(first.fingerprint);
});

describe('condition bands and damage absorbed', () => {
  const SCRATCHED = 'Vorn has a few scratches.';
  const WOUNDED = 'Vorn has some small wounds and bruises.';
  const HURT = 'Vorn has quite a few wounds.';

  it('adds the middle of each damage word and each weapon flag', () => {
    const [fight] = run([HIT, WOUND, 'Vorn is burned by a test blade.', DEAD]); // 10.5 + 18.5 + 4
    expect(fight.absorbed).toBe(33);
    expect(fight.bands).toEqual([]);
  });

  it('counts a proc as its flag and a word with no upper limit as its least', () => {
    const [proc] = run(['A flash of holy power erupts from a test ring and hits Vorn!', HIT, DEAD]); // about 5 + 10.5
    const [unspeakable] = run(["Kessa's cone of fire does UNSPEAKABLE things to Vorn!", DEAD]);
    expect(proc.absorbed).toBeGreaterThan(12);
    expect(proc.absorbed).toBeLessThan(19);
    expect(unspeakable.absorbed).toBeGreaterThan(100);
  });

  it('measures the bands in the order they were reached, from full health', () => {
    const lines = ['Vorn is in excellent condition.', HIT, SCRATCHED, WOUND, WOUNDED, WOUND, WOUND, HURT, DEAD];
    expect(run(lines)[0].bands).toEqual([
      [1, 185],
      [2, 247],
    ]);
  });
});
