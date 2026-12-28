import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadAssessment } from './load.js';
import { httpCalculator, run } from './run.js';

// Every name here is invented.
let root: string;
let players: string;

async function add(name: string, player: object, base?: object): Promise<void> {
  await mkdir(path.join(players, name), { recursive: true });
  await writeFile(path.join(players, name, 'player.json'), JSON.stringify({ name, ...player }));
  if (base !== undefined) await writeFile(path.join(players, name, 'opponent-card.json'), JSON.stringify({ base }));
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'assess-'));
  players = path.join(root, 'players');
  await mkdir(players);
});
afterEach(() => rm(root, { recursive: true, force: true }));

const base = { low: 2000, likely: 2100, high: 2200, readings: 6 };
const calculator = jest.fn(async () => new Map([['Paladin', { min: 800, max: 1200, average: 1000 }]]));

describe('run', () => {
  it('writes each assessment and the race and class folders, and clears what no longer applies', async () => {
    await add('Testvorn', { level: 51, race: 'Human', class: 'Pal' }, base);
    await add('Testopen', { level: 51, race: 'Human', class: 'Pal' }, base);
    await add('Noclass', { level: 51, race: 'Human' }, base);
    await add('Nocard', { level: 51 });
    await add('Nobase', { level: 51 }, null as unknown as object);
    await writeFile(path.join(players, 'Nocard', 'assessment.json'), '{}');
    await writeFile(path.join(players, 'Testvorn', 'card.md'), '# Testvorn\n');
    await mkdir(path.join(players, 'empty'));
    await writeFile(path.join(players, 'stray.txt'), '');
    await mkdir(path.join(root, 'Race-Data'));
    await writeFile(path.join(root, 'Race-Data', 'Gone.md'), '');
    calculator.mockClear();

    const counts = await run(players, root, calculator);

    expect(counts).toEqual({ players: 5, assessed: 3, red: 0, unusual: 2, races: 1, classes: 1, review: 0 });
    expect(calculator).toHaveBeenCalledTimes(1);
    expect(await readFile(path.join(players, 'Testvorn', 'card.md'), 'utf8')).toContain('## Assessment');
    expect((await loadAssessment(players, 'Testvorn'))!.peers).toBe(1);
    expect(await loadAssessment(players, 'Nocard')).toBeNull();
    // 1200 and a +25 set make 1350: a likely 2100 is within the 400 of other gear, the whole band is over it
    expect(await readFile(path.join(players, 'Out-Of-Range.md'), 'utf8')).toContain('| Testvorn | Human Paladin | 2100 (2000 to 2200) | 1350 | +25 | 750 | beyond other gear | 6 |');
    expect((await readdir(path.join(root, 'Race-Data'))).sort()).toEqual(['Human.md', 'README.md']);
    expect((await readdir(path.join(root, 'Class-Data'))).sort()).toEqual(['Paladin.md', 'README.md']);
  });

  it('stops on a damaged player file', async () => {
    await mkdir(path.join(players, 'Broken'));
    await writeFile(path.join(players, 'Broken', 'player.json'), '{');
    await expect(run(players, root, calculator)).rejects.toThrow(SyntaxError);
  });
});

describe('loadAssessment', () => {
  it('is null without a folder or with a damaged file', async () => {
    await mkdir(path.join(players, 'Testvorn'));
    await writeFile(path.join(players, 'Testvorn', 'assessment.json'), '{');
    expect(await loadAssessment(undefined, 'Testvorn')).toBeNull();
    expect(await loadAssessment(players, 'Testvorn')).toBeNull();
  });
});

describe('httpCalculator', () => {
  const range = (min: number, max: number) => ({ min, max, average: (min + max) / 2 });
  const path = { reclass_level: 51, spread: false, con_bonus: 3 };
  // Blade comes from Early (better reclassed at 11) or Late (better at 51); Mage is not a base of it
  const answers = (url: URL): unknown => {
    const cls = url.searchParams.get('class');
    const from = url.searchParams.get('baseClass');
    if (url.pathname.endsWith('race-class-estimates')) {
      return { classes: ['Early', 'Late', 'Mage', 'Blade', 'Silent', 'Gone', 'Stuck', 'Unwanted'].map((name) => ({ class: name })) };
    }
    if (url.pathname.endsWith('class-estimate')) {
      if (cls === 'Gone') return null;
      if (cls === 'Silent') return { spread: false, con_bonus: 0, hp: null };
      if (cls === 'Stuck') return { reclass_level: 51, spread: true, con_bonus: 0 };
      if (cls === 'Blade') {
        if (from === null) return { reclass_level: 51, spread: true, con_bonus: 3 };
        if (from === 'Early') return path;
        if (from === 'Late') return { reclass_level: 51 }; // a bonus of 0 and spread false are left out
        return { ...path, spread: true };
      }
      if (cls === 'Early') return { con_bonus: 4 };
      if (cls === 'Late') return {};
      return { spread: false, con_bonus: 0, hp: { min: 700, max: 900 } }; // a base class: the server leaves reclass_level out
    }
    const early = from === 'Early';
    const at11 = url.searchParams.get('reclassLevel') === '11';
    return { per_level: { min: 10, max: 10 }, total: early === at11 ? { min: early ? 1000 : 1100, max: early ? 1200 : 1300 } : { min: 500, max: 600 } };
  };
  const fake = () => {
    const fetcher = jest.fn(async (address: string) => {
      const body = answers(new URL(address));
      return new Response(JSON.stringify(body), { status: body === null ? 404 : 200 });
    });
    return fetcher as jest.Mock & typeof fetch;
  };

  it('takes the better reclass level of each base class, then spans the base classes', async () => {
    const fetcher = fake();
    const figures = await httpCalculator('http://calc.test', fetcher)('Half Elf', new Set(['Blade']), 51);
    expect(figures).toEqual(new Map([['Blade', range(1000 + 15 * 51, 1300 + 15 * 51)]]));
    const asked = fetcher.mock.calls.map(([address]) => String(address));
    expect(asked[0]).toBe('http://calc.test/library/race-class-estimates?race=Half+Elf');
    expect(asked.find((u) => u.includes('simulator-hp') && u.includes('baseClass=Early'))).toContain('conStatBonus=3&baseConStatBonus=4');
    expect(asked.find((u) => u.includes('simulator-hp') && u.includes('baseClass=Late'))).toContain('conStatBonus=0&baseConStatBonus=0');
  });

  it('takes off the levels not yet gained, and only the paths that level can be on', async () => {
    // at 41 both reclasses are possible: ten levels come off each
    expect(await httpCalculator('http://calc.test', fake())('Human', new Set(['Blade']), 41)).toEqual(
      new Map([['Blade', range(900 + 15 * 41, 1200 + 15 * 41)]]),
    );
    // at 20 nobody has reclassed at 51, so only the reclass at 11 counts, even where it is the worse one
    const fetcher = fake();
    expect(await httpCalculator('http://calc.test', fetcher)('Human', new Set(['Blade']), 20)).toEqual(
      new Map([['Blade', range(190 + 15 * 20, 890 + 15 * 20)]]),
    );
    expect(fetcher.mock.calls.map(([address]) => String(address)).filter((u) => u.includes('reclassLevel=51'))).toEqual([]);
  });

  it('gives a base class its own range and leaves out what has none', async () => {
    const figures = await httpCalculator('http://calc.test', fake())('Human', new Set(['Mage', 'Silent', 'Gone', 'Stuck']), 51);
    expect(figures).toEqual(new Map([['Mage', range(700 + 15 * 50, 900 + 15 * 50)]]));
  });

  it('asks for the sex of the player on every figure, male when it is not known', async () => {
    for (const [sex, asked] of [['female', 'female'], [undefined, 'male']] as const) {
      const fetcher = fake();
      await httpCalculator('http://calc.test', fetcher)('Human', new Set(['Blade']), 51, sex);
      const figures = fetcher.mock.calls.map(([address]) => new URL(address)).filter((url) => !url.pathname.endsWith('race-class-estimates'));
      expect(figures.map((url) => url.searchParams.get('sex'))).toEqual(figures.map(() => asked));
      expect(figures.some((url) => url.pathname.endsWith('simulator-hp'))).toBe(true);
    }
  });

  it('leaves out a class whose reclass the calculator refuses', async () => {
    const fetcher = jest.fn(async (address: string) => {
      const url = new URL(address);
      const status = url.pathname.endsWith('simulator-hp') ? 400 : 200;
      return new Response(JSON.stringify(answers(url)), { status });
    }) as unknown as typeof fetch;
    expect(await httpCalculator('http://calc.test', fetcher)('Human', new Set(['Blade']), 51)).toEqual(new Map());
  });

  it('is empty for an unknown race and fails on any other answer', async () => {
    const answer = (status: number) => jest.fn(async () => new Response('{}', { status })) as unknown as typeof fetch;
    const classes = new Set(['Mage']);
    expect(await httpCalculator('http://calc.test', answer(404))('Dra', classes, 51)).toEqual(new Map());
    expect(await httpCalculator('http://calc.test', answer(200))('Dra', classes, 51)).toEqual(new Map());
    await expect(httpCalculator('http://calc.test', answer(500))('Human', classes, 51)).rejects.toThrow('500');
  });
});
