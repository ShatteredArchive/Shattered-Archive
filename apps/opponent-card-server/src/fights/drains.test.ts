import { ADJACENT_LINES, DrainLedger, RECENT_LINES } from '@shatteredarchive/combat-text';
import { FightExtractor, type Fight } from './extract.js';

// Every name and weapon here is invented.
const SWING = "Vorn's slash hits Kessa!";
const DRAIN = 'A test blade draws life from Kessa.';
const wait = (count: number) => Array.from({ length: count }, (_, i) => `The wind blows ${i}.`);
const last = (lines: string[]) => {
  const ledger = new DrainLedger();
  return lines.map((line) => ledger.push(line)).pop();
};
const learnt = [SWING, DRAIN, SWING, DRAIN, SWING, DRAIN];

describe('who a drain heals', () => {
  it('is whoever swung at the victim just before', () => {
    expect(last([SWING, DRAIN])).toBe('Vorn');
    expect(last(["Vorn's slash misses you!", 'You feel a test blade drawing your life away.'])).toBe('Vorn');
    expect(last([SWING, ...wait(ADJACENT_LINES), DRAIN])).toBeNull();
  });

  it('matches a creature named with an article, as a hit names it without one', () => {
    expect(last(["Vorn's slash devastates a test purist!", 'A test blade draws life from a test purist.'])).toBe('Vorn');
    expect(last(["Vorn's slash hits an ogre!", 'A test blade draws life from An ogre.'])).toBe('Vorn');
  });

  it('is the known wielder of the weapon while they are still attacking the victim', () => {
    expect(last([...learnt, SWING, ...wait(ADJACENT_LINES), DRAIN])).toBe('Vorn');
    expect(last([...learnt, ...wait(RECENT_LINES + 1), DRAIN])).toBeNull();
  });

  it('is nobody when the weapon has been seen with two wielders', () => {
    const other = "Ilvane's slash hits Kessa!";
    expect(last([...learnt, other, DRAIN, other, DRAIN, SWING, ...wait(ADJACENT_LINES), DRAIN])).toBeNull();
  });
});

describe('the heal in a fight', () => {
  const run = (lines: string[]): Fight[] => {
    const extractor = new FightExtractor();
    return [...lines.flatMap((line) => extractor.push(line)), ...extractor.flush()];
  };
  const own = ["Vorn's slash hits Kessa!", DRAIN];
  const HIT = "Kessa's slash hits Vorn!"; // 9-12
  const WOUND = 'Your slash wounds Vorn!'; // 17-20

  it('comes off both bounds of a defeat, but not off what was absorbed', () => {
    const [fight] = run([WOUND, ...own, HIT, 'Vorn is DEAD!!']);
    expect(fight).toMatchObject({ lo: 16, hi: 30, absorbed: 29 });
  });

  it('never takes the lower bound below one', () => {
    expect(run([...own, ...own, HIT, 'Vorn is DEAD!!'])[0]).toMatchObject({ lo: 1, hi: 8 });
  });

  it('comes off a band reading', () => {
    const lines = ['Vorn has a few scratches.', HIT, 'Vorn has some small wounds and bruises.', WOUND, ...own, WOUND, 'Vorn has quite a few wounds.'];
    expect(run(lines)[0].bands).toEqual([[2, 233]]); // (18.5 + 18.5 - 2) / 0.15
  });
});
