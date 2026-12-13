import { compareOutcomes, normalizeLines, type CompareOptions } from './compare.js';
import type { AuditResult, AuditStep, SimulacrumPort } from './types.js';

/**
 * Commands that are never sent to the Simulacrum even when the DSL log holds them: they end the session or change the account, and replaying them
 * would stop the run or change something the audit is not about. They are reported as `refused`, not dropped, so the report still counts them.
 */
export const NEVER_REPLAYED = /^(quit|password|delete|shutdown|reboot|copyover|reset|suicide)\b/i;

/** What the engine answers to a command it does not know (merc-mud `interp.c`). */
const UNKNOWN_ANSWER = 'huh?';

export interface ReplayOptions {
  compare?: CompareOptions;
  /** Called after each step, for progress. */
  onResult?: (result: AuditResult, total: number) => void;
}

/** Thrown when a step is not a DSL recording: the audit replays the DSL onto the Simulacrum, never the other way and never a world onto itself. */
export class AuditWorldError extends Error {
  constructor(index: number, world: unknown) {
    super(`step ${index} is not a DSL recording (world: ${String(world)}); only the DSL is audited`);
    this.name = 'AuditWorldError';
  }
}

/**
 * Replays recorded DSL steps through a Simulacrum port, in order, and says per step whether the Simulacrum behaved the same. The steps are offline
 * recordings: nothing here reads from or talks to the DSL. A port error stops the run (a half-replayed audit is reported by the caller as such).
 */
export async function auditReplay(steps: readonly AuditStep[], port: SimulacrumPort, options: ReplayOptions = {}): Promise<AuditResult[]> {
  for (const step of steps) if ((step.world as string) !== 'dsl') throw new AuditWorldError(step.index, step.world);
  const results: AuditResult[] = [];
  for (const step of steps) {
    const result = await replayStep(step, port, options.compare);
    results.push(result);
    options.onResult?.(result, steps.length);
  }
  return results;
}

async function replayStep(step: AuditStep, port: SimulacrumPort, compare: CompareOptions | undefined): Promise<AuditResult> {
  if (NEVER_REPLAYED.test(step.command)) {
    return { step, verdict: 'refused', differences: [], reason: `not replayed: ${step.command.split(/\s+/)[0]!.toLowerCase()} ends the session or changes the account` };
  }
  const reply = await port.perform(step.command, step);
  if (reply.refused !== undefined) return { step, verdict: 'refused', differences: [], reason: reply.refused };
  const actual = reply.room === undefined ? { lines: reply.lines } : { room: reply.room, lines: reply.lines };
  const shown = normalizeLines(reply.lines, compare, step.command);
  const dslSaidHuh = normalizeLines(step.expected.lines, compare, step.command).join('|').toLowerCase() === UNKNOWN_ANSWER;
  if ((reply.unknown === true || (shown.length === 1 && shown[0]!.toLowerCase() === UNKNOWN_ANSWER)) && !dslSaidHuh) {
    return { step, verdict: 'dsl-only', differences: [], actual };
  }
  const comparison = compareOutcomes(step.expected, actual, compare, step.command);
  return { step, verdict: comparison.identical ? 'identical' : 'different', differences: comparison.differences, actual };
}
