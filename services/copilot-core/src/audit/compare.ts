import { stripAnsi } from '../color/ansi.js';
import type { AuditOutcome } from './types.js';

export interface CompareOptions {
  /** Lines matching any of these do not matter (a prompt, a clock). Default: {@link DEFAULT_IGNORE}. */
  ignore?: readonly RegExp[];
  /** Digits count for nothing: damage, coins and hit points vary between two runs. Default true. */
  numbers?: boolean;
}

/** A prompt line is only `<...>` or `[...]`; the vitals in it differ every run. */
export const DEFAULT_IGNORE: readonly RegExp[] = [/^<[^<>]*>$/, /^\[[^[\]]*\]$/];

/**
 * The lines that matter, in order: ANSI removed, spaces collapsed, blank and ignored lines dropped, the echo of the command itself dropped (the
 * first line equal to it), and digit runs written as `#` unless `numbers` is false.
 */
export function normalizeLines(lines: readonly string[], options: CompareOptions = {}, echo?: string): string[] {
  const ignore = options.ignore ?? DEFAULT_IGNORE;
  const numbers = options.numbers ?? true;
  const out: string[] = [];
  let echoed = echo === undefined;
  for (const raw of lines) {
    let line = stripAnsi(raw).replace(/\s+/g, ' ').trim();
    if (line === '') continue;
    if (!echoed && line.toLowerCase() === echo!.trim().toLowerCase()) {
      echoed = true;
      continue;
    }
    if (ignore.some((pattern) => pattern.test(line))) continue;
    if (numbers) line = line.replace(/\d+/g, '#');
    out.push(line);
  }
  return out;
}

export interface Comparison {
  identical: boolean;
  differences: string[];
}

function counts(lines: readonly string[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const line of lines) map.set(line, (map.get(line) ?? 0) + 1);
  return map;
}

/**
 * What differs between the DSL's recorded outcome and the Simulacrum's: the room (when the DSL one is known), then each line only one side showed
 * (`missing` = the DSL showed it, the Simulacrum did not; `extra` = the reverse), then the order when the lines are the same set in another order.
 */
export function compareOutcomes(expected: AuditOutcome, actual: AuditOutcome, options: CompareOptions = {}, command?: string): Comparison {
  const differences: string[] = [];
  if (expected.room !== undefined && expected.room !== actual.room) {
    differences.push(`room: "${expected.room}" -> ${actual.room === undefined ? '(none shown)' : `"${actual.room}"`}`);
  }
  const want = normalizeLines(expected.lines, options, command);
  const got = normalizeLines(actual.lines, options, command);
  const have = counts(got);
  const wanted = counts(want);
  for (const [line, n] of wanted) {
    const missing = n - (have.get(line) ?? 0);
    for (let i = 0; i < missing; i += 1) differences.push(`missing: ${line}`);
  }
  for (const [line, n] of have) {
    const extra = n - (wanted.get(line) ?? 0);
    for (let i = 0; i < extra; i += 1) differences.push(`extra: ${line}`);
  }
  if (differences.length === 0 && want.some((line, i) => line !== got[i])) differences.push('order of the lines differs');
  return { identical: differences.length === 0, differences };
}
