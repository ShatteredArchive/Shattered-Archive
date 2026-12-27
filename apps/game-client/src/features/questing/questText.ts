// apps/game-client/src/features/questing/questText.ts
//
// The text helpers, the stats printout and the quest item tables of the quest bot, moved out of questbot.plugin.ts unchanged
// (work item 2026-12-23_quest-tool-window-and-shadow-route-fixes, Phase 1).

import type { AllTimeRecord, AreaRecord, SessionRecord } from '../plugins/core-plugins/questbot-stats-idb';

// ── Helpers ──────────────────────────────────────────────────────────────────

/** The last word of a name: the keyword `get all.<keyword>` takes. */
export function lastWord(name: string): string {
  return name.slice(name.lastIndexOf(' ') + 1);
}

export function stripAnsi(s: string): string {
  if (!s || !s.includes('\x1b')) return s;
  return s.replace(/\[[0-9;]*m/g, '');
}

// ── Stats display helpers ─────────────────────────────────────────────────────

export function quoteArg(s: string): string {
  return s.includes(' ') ? `'${s}'` : s;
}

export function fmtN(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function fmtMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}h ${m % 60}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

export function fmtTime(ts: number): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function fmtDate(ts: number): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleDateString('en-CA');
}

export function qph(totalQp: number, totalMs: number): string {
  if (totalMs < 1000) return '—';
  return fmtN((totalQp / totalMs) * 3_600_000);
}

/**
 * Quest points an hour projected from a session's average: its quest points over the time from its start to the reward that last changed
 * them, scaled to an hour. Worked once after each quest (the engine keeps it), never from the clock; null for under a second.
 */
export function projectedQph(totalQp: number, startedAt: number, at: number): number | null {
  const ms = at - startedAt;
  return ms < 1000 ? null : Math.round((totalQp / ms) * 3_600_000);
}

export function buildStatsLines(session: SessionRecord | null, at: AllTimeRecord, areas: AreaRecord[]): string[] {
  const lines: string[] = [];

  if (session) {
    const wallMs = (session.endedAt || Date.now()) - session.startedAt;
    lines.push(`{C[QuestBot] ── Session ───────────────────────────────────{x`);
    lines.push(
      `  Started {w${fmtTime(session.startedAt)}{x   Duration {W${fmtMs(wallMs)}{x   Quests {W${fmtN(session.questCount)}{x`,
    );
    if (session.questCount > 0) {
      const avgQp = Math.round(session.totalQp / session.questCount);
      const avgGold = Math.round(session.totalGold / session.questCount);
      const avgMs = Math.round(session.totalQuestMs / session.questCount);
      lines.push(`  Earned  {W${fmtN(session.totalQp)}{x QP   {W${fmtN(session.totalGold)}{x gold`);
      lines.push(`  /quest  {W${fmtN(avgQp)}{x QP   {W${fmtN(avgGold)}{x gold   {W${fmtMs(avgMs)}{x avg`);
      lines.push(`  Rate    {W${qph(session.totalQp, wallMs)}{x QP/hr`);
    } else {
      lines.push(`  {w(no quests completed yet){x`);
    }
  } else {
    lines.push(`{C[QuestBot] No active session{x`);
  }

  if (at.questCount > 0) {
    const avgQp = Math.round(at.totalQp / at.questCount);
    const avgGold = Math.round(at.totalGold / at.questCount);
    const avgMs = Math.round(at.totalQuestMs / at.questCount);
    lines.push(`{C[QuestBot] ── All Time ──────────────────────────────────{x`);
    lines.push(
      `  {W${fmtN(at.sessionCount)}{x sessions   {W${fmtN(at.questCount)}{x quests   since {w${fmtDate(at.firstQuestAt)}{x`,
    );
    lines.push(`  Earned  {W${fmtN(at.totalQp)}{x QP   {W${fmtN(at.totalGold)}{x gold`);
    lines.push(`  /quest  {W${fmtN(avgQp)}{x QP   {W${fmtN(avgGold)}{x gold   {W${fmtMs(avgMs)}{x avg`);
    lines.push(`  Rate    {W${qph(at.cycleQp, at.totalCycleMs)}{x QP/hr (run time, waits included)`);
  }

  if (areas.length > 0) {
    lines.push(`{C[QuestBot] ── Areas (by quests) ───────────────────────{x`);
    for (const a of areas.slice(0, 15)) {
      const avgQp = a.questCount > 0 ? Math.round(a.totalQp / a.questCount) : 0;
      const avgMs = a.questCount > 0 ? Math.round(a.totalQuestMs / a.questCount) : 0;
      const name = a.name.length > 20 ? a.name.slice(0, 19) + '…' : a.name.padEnd(20);
      lines.push(
        `  {W${name}{x  ${String(a.questCount).padStart(4)} q   ${fmtN(a.totalQp).padStart(8)} QP   ${fmtN(avgQp).padStart(5)}/q   ${fmtMs(avgMs)} avg`,
      );
    }
  }

  return lines;
}

// ── Item map ──────────────────────────────────────────────────────────────────
// Maps the full item name from the quest dialogue to the in-game keyword.

export const ITEM_KEYWORDS: Record<string, string> = {
  'a valuable painting': 'painting',
  'a bright green emerald': 'emerald',
  'the crown jewels': 'crown',
  "the king's sceptre": 'sceptre',
  'a blue diamond shard': 'shard',
};

// Strings that signal successful pickup of any quest item.
export const PICKUP_PATTERNS = [
  'You get a valuable painting.',
  'You get the Crown Jewels.',
  "You get the King's sceptre.",
  'You get a bright green emerald.',
  'You get a Blue diamond shard.',
];
