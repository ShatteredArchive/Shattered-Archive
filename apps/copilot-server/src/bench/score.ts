import { isGameCommand } from '../suggest/commands.js';
import type { Scenario, ScenarioArea } from './scenarios.js';

/** `invalid`: not a command of the game. `wrong`: on the scenario's own list. `other`: neither right nor plainly wrong. `none`: nothing shown. */
export type Verdict = 'good' | 'invalid' | 'wrong' | 'other' | 'none';

export const VERDICTS: readonly Verdict[] = ['good', 'invalid', 'wrong', 'other', 'none'];

export function verdictOf(scenario: Pick<Scenario, 'good' | 'wrong'>, command: string | undefined): Verdict {
  if (command === undefined) return 'none';
  const said = command.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!isGameCommand(said)) return 'invalid';
  if (scenario.good.test(said)) return 'good';
  return scenario.wrong?.test(said) === true ? 'wrong' : 'other';
}

export interface Scored {
  id: string;
  area: ScenarioArea;
  half: Scenario['half'];
  verdict: Verdict;
  command?: string;
}

export type Tally = Record<Verdict, number> & { total: number };

export function tally(results: readonly Scored[]): Tally {
  const counts: Tally = { good: 0, invalid: 0, wrong: 0, other: 0, none: 0, total: results.length };
  for (const result of results) counts[result.verdict] += 1;
  return counts;
}

const line = (name: string, counts: Tally): string => `${name.padEnd(12)} ${VERDICTS.map((v) => `${v} ${counts[v]}`).join(' · ')} of ${counts.total}`;

/** The counts overall, per half and per area. Counts, not one percentage: which way it fails is what matters. */
export function summary(results: readonly Scored[]): string[] {
  const group = (key: 'half' | 'area'): string[] =>
    [...new Set(results.map((r) => r[key]))].map((value) => line(value, tally(results.filter((r) => r[key] === value))));
  return [line('all', tally(results)), ...group('half'), ...group('area')];
}
