// Reads an exported Player-Data folder, writes each player's assessment and the Race-Data and Class-Data folders beside it.

import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { assessAll, LEVEL, type Calculated, type Estimate, type Subject } from './assess.js';
import { className, raceName } from './names.js';
import { fileName, groupFile, indexFile, outOfRangeFile, withAssessment, withBaseLine, type Ranged } from './report.js';

/** The calculator's figures for some of one race's classes at a level, by class name. What it does not know is left out. */
export type Sex = 'male' | 'female';
export type Calculator = (race: string, classes: ReadonlySet<string>, level: number, sex?: Sex) => Promise<Map<string, Calculated>>;

/** The levels players reclass at: as soon as it is allowed, or at the top. They pick whichever ends with more HP. */
const RECLASS_LEVELS = [11, 51];

interface Range {
  min: number;
  max: number;
}
interface Estimated {
  hp?: Range | null;
  reclass_level?: number | null;
  /** True when the base class asked for is not one this class can come from. */
  spread: boolean;
  con_bonus?: number;
}

const span = (ranges: readonly Range[], pick: (values: number[]) => Range): Range => pick(ranges.flatMap((r) => [r.min, r.max]));
const widest = (ranges: readonly Range[]): Calculated => {
  const { min, max } = span(ranges, (values) => ({ min: Math.min(...values), max: Math.max(...values) }));
  return { min, max, average: (min + max) / 2 };
};

/**
 * The calculator counts level-ups only, but players spend every training session on HP: 3 a level, 5 HP each (measured in the
 * logs). A reclass halves the level and the HP, so players train first and end with as much as `level` levels of training.
 */
export const trainedHp = (level: number, reclassed: boolean): number => 3 * 5 * (reclassed ? level : level - 1);

export function httpCalculator(base: string, fetcher: typeof fetch = fetch): Calculator {
  const get = async <T>(route: string, query: Record<string, string>): Promise<T | null> => {
    const response = await fetcher(`${base}/library/${route}?${new URLSearchParams(query)}`);
    if (response.status === 400 || response.status === 404) return null;
    if (!response.ok) throw new Error(`the calculator answered ${response.status}`);
    return (await response.json()) as T;
  };

  /**
   * The most HP each end can reach through one base class. The calculator is asked for level ${LEVEL}, and the levels not yet
   * gained are taken off: it cannot describe someone who reclassed at 51 and is still climbing back.
   */
  const through = async (cls: string, race: string, from: string, at: number, sex: Sex): Promise<Range | null> => {
    const path = await get<Estimated>('class-estimate', { class: cls, race, baseClass: from, sex });
    if (!path || path.spread) return null;
    // the levels before the reclass get the base class's own Constitution bonus, which only the base class's estimate says
    const lived = await get<Estimated>('class-estimate', { class: from, race, sex });
    const totals: Range[] = [];
    for (const level of RECLASS_LEVELS) {
      if (at < Math.floor(level / 2)) continue; // a reclass drops to half its level, so they cannot be lower than that
      const answer = await get<{ total: Range; per_level: Range }>('character-creation-simulator-hp', {
        class: cls,
        sex,
        baseClass: from,
        reclassLevel: String(level),
        toLevel: String(LEVEL),
        // the server leaves a bonus of 0 out of its answers, and would read an unsent base bonus as the class's own
        conStatBonus: String(path.con_bonus ?? 0),
        baseConStatBonus: String(lived?.con_bonus ?? 0),
      });
      if (!answer) continue;
      const short = LEVEL - at;
      const { total, per_level: gain } = answer;
      totals.push({ min: total.min - short * gain.min, max: total.max - short * gain.max });
    }
    if (totals.length === 0) return null;
    return { min: Math.max(...totals.map((t) => t.min)), max: Math.max(...totals.map((t) => t.max)) };
  };

  // the calculator takes an unsent sex as male
  return async (race, classes, level, sex = 'male') => {
    const trained = (figures: Calculated, reclassed: boolean): Calculated => {
      const hp = trainedHp(level, reclassed);
      return { min: figures.min + hp, max: figures.max + hp, average: figures.average + hp };
    };
    const toLevel = String(level);
    const listed = (await get<{ classes?: { class: string }[] }>('race-class-estimates', { race }))?.classes ?? [];
    const names = listed.map((entry) => entry.class);
    const figures = new Map<string, Calculated>();
    for (const cls of names.filter((name) => classes.has(name))) {
      const own = await get<Estimated>('class-estimate', { class: cls, race, toLevel, sex });
      if (!own) continue;
      if (own.reclass_level == null) {
        if (own.hp) figures.set(cls, trained(widest([own.hp]), false));
        continue;
      }
      const paths: Range[] = [];
      for (const from of names) {
        const path = await through(cls, race, from, level, sex);
        if (path) paths.push(path);
      }
      if (paths.length > 0) figures.set(cls, trained(widest(paths), true));
    }
    return figures;
  };
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

interface Player {
  dir: string;
  subject: Subject;
}

async function readPlayers(playerDir: string): Promise<Player[]> {
  const players: Player[] = [];
  for (const entry of await readdir(playerDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(playerDir, entry.name);
    const player = await readJson<{ name: string; level?: number; race?: string; class?: string; sex?: Sex }>(path.join(dir, 'player.json'));
    if (!player) continue;
    const card = await readJson<{ base: Estimate | null }>(path.join(dir, 'opponent-card.json'));
    players.push({
      dir,
      subject: {
        name: player.name,
        level: player.level,
        sex: player.sex,
        race: raceName(player.race),
        cls: className(player.class),
        hp: card?.base ?? undefined,
      },
    });
  }
  return players;
}

export interface Counts {
  players: number;
  assessed: number;
  red: number;
  unusual: number;
  races: number;
  classes: number;
  review: number;
}

/** `outDir` receives Race-Data and Class-Data; both are made again from nothing. */
export async function run(playerDir: string, outDir: string, calculator: Calculator): Promise<Counts> {
  const players = await readPlayers(playerDir);
  // by race, level and sex: a level outside the calculator's (no level, or above the top) gets no figures
  const wanted = new Map<string, { race: string; level: number; sex?: Sex; classes: Set<string> }>();
  const keyOf = ({ race, level, sex }: Subject): string => `${race} ${level} ${sex ?? 'male'}`;
  for (const { subject } of players) {
    const { hp, race, cls, level, sex } = subject;
    if (!hp || !race || !cls || level === undefined || level > LEVEL) continue;
    if (!wanted.has(keyOf(subject))) wanted.set(keyOf(subject), { race, level, sex, classes: new Set() });
    wanted.get(keyOf(subject))!.classes.add(cls);
  }
  const figures = new Map<string, Map<string, Calculated>>();
  for (const [key, { race, level, sex, classes }] of wanted) figures.set(key, await calculator(race, classes, level, sex));
  for (const { subject } of players) {
    if (subject.cls) subject.calc = figures.get(keyOf(subject))?.get(subject.cls);
  }
  const report = assessAll(players.map((player) => player.subject));
  const byName = new Map(report.assessments.map((assessment) => [assessment.name, assessment]));
  for (const { dir, subject } of players) {
    const assessment = byName.get(subject.name) ?? null;
    const file = path.join(dir, 'assessment.json');
    if (assessment) await writeFile(file, `${JSON.stringify(assessment, null, 2)}\n`);
    else await rm(file, { force: true });
    const cardFile = path.join(dir, 'card.md');
    const card = await readFile(cardFile, 'utf8').catch(() => `# ${subject.name}\n`);
    await writeFile(cardFile, withBaseLine(withAssessment(card, assessment), assessment));
  }
  const ranged = players.flatMap(({ subject }): Ranged[] => {
    const assessment = byName.get(subject.name);
    if (!assessment?.theoretical) return [];
    return [{ level: subject.level!, race: subject.race!, cls: subject.cls!, band: subject.hp!, assessment: { ...assessment, theoretical: assessment.theoretical } }];
  });
  await writeFile(path.join(playerDir, 'Out-Of-Range.md'), outOfRangeFile(ranged));
  for (const by of ['race', 'class'] as const) {
    const dir = path.join(outDir, by === 'race' ? 'Race-Data' : 'Class-Data');
    const groups = report.groups.filter((group) => group.by === by);
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    for (const group of groups) await writeFile(path.join(dir, fileName(group.group)), groupFile(group, report.usualGap));
    await writeFile(path.join(dir, 'README.md'), indexFile(by, groups, report.usualGap));
  }
  return {
    players: players.length,
    assessed: report.assessments.length,
    red: report.assessments.filter((assessment) => assessment.flag === 'red').length,
    unusual: report.assessments.filter((assessment) => assessment.flag === 'unusual').length,
    races: report.groups.filter((group) => group.by === 'race').length,
    classes: report.groups.filter((group) => group.by === 'class').length,
    review: report.groups.filter((group) => group.review).length,
  };
}
