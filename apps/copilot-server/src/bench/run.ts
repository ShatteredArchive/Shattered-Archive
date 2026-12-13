import type { ModelClient } from '../models/types.js';
import { whyItCannotWork } from '../suggest/check.js';
import { createProducer } from '../suggest/producer.js';
import { routeSituation } from '../suggest/router.js';
import { inferMode, recentLines, situationKeyFor, type Situation } from '../suggest/situation.js';
import { BUILT_IN_SPHERES } from '../suggest/spheres.js';
import type { Scenario } from './scenarios.js';
import { verdictOf, type Scored } from './score.js';

/** As many lines as the live server shows the model (wiring.ts). */
const RECENT_LINES = 12;

export function situationOf(scenario: Scenario): Situation {
  const inFight = scenario.inFight === true;
  const game = {
    connected: true,
    inFight,
    room: { name: scenario.room.name, sector: '', exits: scenario.room.exits },
    vitals: { hp: scenario.hp ?? 100, maxHp: 100, mana: 100, maxMana: 100, move: scenario.move ?? 100, maxMove: 100 },
  };
  const mode = inferMode(game);
  return {
    character: 'Bench-F',
    mode,
    game,
    lines: recentLines([{ type: 'lines', at: 0, lines: scenario.lines }], RECENT_LINES, (text) => text),
    sent: scenario.sent,
    now: 0,
    situationKey: situationKeyFor(mode, game),
  };
}

export interface BenchResult extends Scored {
  /** Why nothing was shown: the check's or the fight rule's reason, a model failure, or an unusable answer. */
  note?: string;
  ms: number;
}

export interface BenchOptions {
  model: ModelClient;
  scenarios: readonly Scenario[];
  onResult?: (result: BenchResult) => void;
  now?: () => number;
}

/**
 * Each scenario through the live router and producer, as on the Simulacrum, with no archive facts, hints or lessons and without the fight
 * gate (it needs a log feed): the score is the model's answer and what the producer itself does with it.
 */
export async function runBench(options: BenchOptions): Promise<BenchResult[]> {
  const now = options.now ?? Date.now;
  const producer = createProducer({
    model: options.model,
    route: (situation, routing) =>
      routeSituation(situation, { spheres: BUILT_IN_SPHERES, lookup: async () => [], lessons: () => [], world: () => 'sandbox' }, routing),
    mapEvidence: () => null,
    check: (situation, command, route) => whyItCannotWork(situation, command, route, 'sandbox'),
    now,
  });
  const results: BenchResult[] = [];
  for (const scenario of options.scenarios) {
    const started = now();
    const produced = await producer.produce(situationOf(scenario));
    const command = produced.suggestion?.command;
    const note = produced.held ?? (produced.failure !== undefined ? `model: ${produced.failure}` : command === undefined ? 'no usable answer' : undefined);
    const result: BenchResult = {
      id: scenario.id,
      area: scenario.area,
      half: scenario.half,
      verdict: verdictOf(scenario, command),
      ...(command === undefined ? {} : { command }),
      ...(note === undefined ? {} : { note }),
      ms: now() - started,
    };
    results.push(result);
    options.onResult?.(result);
  }
  return results;
}
