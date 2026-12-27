import { FightExtractor, type Fight } from './extract.js';
import { GAP_LINES } from './limits.js';

// Every name here is invented.
const HIT = "Kessa's slash hits Vorn!"; // 10.5
const WOUND = 'Your slash wounds Vorn!'; // 18.5
const FULL = 'Vorn is in excellent condition.';
const SCRATCHED = 'Vorn has a few scratches.';
const SMALL = 'Vorn has some small wounds and bruises.';
const FEW = 'Vorn has quite a few wounds.';
const filler = (count: number) => Array.from({ length: count }, (_, i) => `The wind blows ${i}.`);
// one reading of the small wounds band: 37 damage is 15% of 247
const BAND = [SCRATCHED, HIT, SMALL, WOUND, WOUND, FEW];

function run(lines: string[]): Fight[] {
  const extractor = new FightExtractor();
  return [...lines.flatMap((line) => extractor.push(line)), ...extractor.flush()];
}

it('reads a band from a fight nobody lost', () => {
  expect(run(BAND)).toEqual([expect.objectContaining({ name: 'Vorn', lo: null, hi: null, absorbed: 48, bands: [[2, 247]] })]);
});

it('gives nothing for reports that never cross a whole band', () => {
  expect(run([SCRATCHED, HIT, SMALL, HIT])).toEqual([]);
});

it('ends a stretch at full health and measures the next from there', () => {
  const fights = run([...BAND, FULL, HIT, SCRATCHED, WOUND, SMALL]);
  expect(fights.map((fight) => fight.bands)).toEqual([[[2, 247]], [[1, 185]]]);
});

it('ends a stretch after too long without the name, and keeps one that is mentioned in time', () => {
  const split = (quiet: number) => run([SCRATCHED, HIT, SMALL, ...filler(quiet), WOUND, WOUND, FEW]);
  expect(split(GAP_LINES)).toHaveLength(1);
  expect(split(GAP_LINES + 1)).toEqual([]);
  expect(run([...BAND, ...filler(GAP_LINES + 1), 'The end.'])).toHaveLength(1);
});

it('counts a defeat once, from the walk back', () => {
  const fights = run([...BAND, 'Vorn is DEAD!!']);
  expect(fights).toHaveLength(1);
  expect(fights[0].lo).not.toBeNull();
  expect(fights[0].bands).toEqual([[2, 247]]);
});

it('counts weapon flags and procs, and ignores other lines that mention the name', () => {
  const [fight] = run([SCRATCHED, HIT, SMALL, 'Vorn waves.', 'Vorn is burned by a test blade.', 'A flash of holy power erupts from a test ring and hits Vorn!', FEW]);
  expect(fight.absorbed).toBeGreaterThan(18);
  expect(fight.bands).toHaveLength(1);
});

it('does not follow a creature named with an article', () => {
  expect(run(BAND.map((line) => line.replaceAll('Vorn', 'An ogre')))).toEqual([]);
});

it('drops a stretch read from two sessions written into one log', () => {
  const prompt = (max: number, line: string) => `<${max}/${max}hp 1/1m 1/1mv 1tnl> ${line}`;
  expect(run([SCRATCHED, prompt(900, HIT), prompt(1200, SMALL), prompt(900, WOUND), WOUND, FEW])).toEqual([]);
});
