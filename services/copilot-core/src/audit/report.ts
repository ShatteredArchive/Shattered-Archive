import { AUDIT_VERDICTS, type AuditResult, type AuditVerdict } from './types.js';

export interface AuditSummary {
  total: number;
  counts: Record<AuditVerdict, number>;
  /** Share of steps that were identical, 0 to 1 (0 for an empty run). */
  matchRate: number;
}

export function summarizeAudit(results: readonly AuditResult[]): AuditSummary {
  const counts = Object.fromEntries(AUDIT_VERDICTS.map((v) => [v, 0])) as Record<AuditVerdict, number>;
  for (const r of results) counts[r.verdict] += 1;
  return { total: results.length, counts, matchRate: results.length === 0 ? 0 : counts.identical / results.length };
}

const MAX_DIFFERENCES_SHOWN = 5;

/** The report as text: the counts, then every step that was not identical (at most `maxListed`), with how it differs. */
export function renderAuditReport(results: readonly AuditResult[], maxListed = 50): string {
  const s = summarizeAudit(results);
  const out = [
    `Audit of ${s.total} DSL step(s) replayed on the Simulacrum: ${s.counts.identical} identical, ${s.counts.different} different, ${s.counts.refused} refused, ${s.counts['dsl-only']} DSL-only (${Math.round(s.matchRate * 100)}% match).`,
  ];
  const odd = results.filter((r) => r.verdict !== 'identical');
  for (const r of odd.slice(0, maxListed)) {
    const where = r.step.roomBefore === undefined ? '' : ` in "${r.step.roomBefore}"`;
    out.push(`#${r.step.index} ${r.verdict}: ${r.step.command}${where}`);
    if (r.reason !== undefined) out.push(`    ${r.reason}`);
    for (const d of r.differences.slice(0, MAX_DIFFERENCES_SHOWN)) out.push(`    ${d}`);
    if (r.differences.length > MAX_DIFFERENCES_SHOWN) out.push(`    ... and ${r.differences.length - MAX_DIFFERENCES_SHOWN} more`);
  }
  if (odd.length > maxListed) out.push(`... and ${odd.length - maxListed} more step(s) that were not identical`);
  return out.join('\n');
}
