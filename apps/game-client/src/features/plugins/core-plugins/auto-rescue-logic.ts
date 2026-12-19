// apps/game-client/src/features/plugins/core-plugins/auto-rescue-logic.ts
//
// Pure text parsing and decisions for the Auto Rescue plugin. The plugin file owns every side effect
// (commands, timers, the people DB). The allow/exclude order and the affiliation memory are Auto
// Group's (auto-group-logic.ts): a rescue is allowed exactly where a `group` would be.
//
// Every line shape below was confirmed against the Docker game-server log corpus
// (C:\Projects\DSL\GameLogs\ShatteredArchive\Docker\game-server, 2026-12-18):
//   "Archal tells the group 'rescue'"        the formation call (168 times)
//   "Archal tells the group 'rescue me'"     the same call, longer (79 times)
//   "Kabal rescues you!"  / "Someone rescues you!"   somebody rescued us (rescue back)
//   "A raven rescues you!", "Yan Luo rescues you!"   an NPC rescued us: NOT a name to rescue back
//   "You rescue Khexisth!"                   our own rescue worked

import { decide, parseAffiliationList, parseList, type AutoGroupRules, type Decision } from './auto-group-logic';

export type RescueMode = 'rules' | 'target';
export type RescueDecision =
  | { action: 'rescue' | 'ignore'; reason: string }
  | { action: 'need-affiliation'; reason: string };

// A player is one capitalised word. NPCs print as "A raven", "An earth elemental" and, in two words,
// "Yan Luo": none of them match. "Someone" is the game hiding a name we cannot see.
const NAME = "([A-Z][A-Za-z']+)";
const RE_GROUP_TELL = new RegExp(`^${NAME} tells the group '(.*)'$`);
const RE_RESCUED_BY = new RegExp(`^${NAME} rescues you!$`);
const RE_YOU_RESCUE = new RegExp(`^You rescue ${NAME}!$`);
const HIDDEN_NAME = 'someone';

export const DEFAULT_CALL_PHRASES = 'rescue\nrescue me';

/** "Rescue me!" and "rescue  me" both count as the call "rescue me". A question ("rescue?") is not a call. */
export function normalizeCall(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[.!\s]+$/, '')
    .replace(/\s+/g, ' ');
}

export interface GroupTell {
  speaker: string;
  text: string;
}

/** "Archal tells the group 'rescue me'" -> { speaker: 'Archal', text: 'rescue me' }. Our own tells read "You tell the group" and do not match. */
export function parseGroupTell(line: string): GroupTell | null {
  const m = RE_GROUP_TELL.exec(line);
  if (!m || m[1].toLowerCase() === HIDDEN_NAME) return null;
  return { speaker: m[1], text: m[2] };
}

/** The set of phrases that count as a call, normalised; empty when the user cleared the list. */
export function readCallPhrases(value: unknown): Set<string> {
  return new Set([...parseList(value)].map(normalizeCall).filter((p) => p !== ''));
}

/** A call is the WHOLE tell, so "someone rescue soraea" or "Call the rescue, I can take the blows." are not one. */
export function isCall(text: string, phrases: Set<string>): boolean {
  return phrases.has(normalizeCall(text));
}

/** "Kabal rescues you!" -> 'Kabal'. NPCs and "Someone" give null. */
export function parseRescuedBy(line: string): string | null {
  const name = RE_RESCUED_BY.exec(line)?.[1] ?? null;
  return name !== null && name.toLowerCase() !== HIDDEN_NAME ? name : null;
}

/** "You rescue Khexisth!" -> 'Khexisth': our rescue went through. */
export function parseYouRescue(line: string): string | null {
  return RE_YOU_RESCUE.exec(line)?.[1] ?? null;
}

/**
 * Our own health as a whole percent (rounded down; 0 or less when dying) from a `game:char-data` GMCP
 * payload ({ hp, max_hp, ... }), or null when the payload has no usable pair. Never throws on odd input.
 */
export function hpPercentFromCharData(payload: unknown): number | null {
  const d = payload as { hp?: unknown; max_hp?: unknown } | null | undefined;
  if (d === null || d === undefined || typeof d !== 'object') return null;
  if (d.hp === undefined || d.hp === null || d.max_hp === undefined || d.max_hp === null) return null;
  const hp = Number(d.hp);
  const max = Number(d.max_hp);
  if (!Number.isFinite(hp) || !Number.isFinite(max) || max <= 0) return null;
  return Math.floor((hp * 100) / max);
}

// ── Config ──────────────────────────────────────────────────────────────

export function readMode(cfg: Record<string, unknown>): { mode: RescueMode; target: string } {
  return {
    mode: cfg.mode === 'target' ? 'target' : 'rules',
    target: typeof cfg.targetName === 'string' ? cfg.targetName.trim().toLowerCase() : '',
  };
}

/** Only players the lists allow are rescued; anyone else is ignored (there is no "everyone" setting). */
export function readRescueRules(cfg: Record<string, unknown>): AutoGroupRules {
  return {
    allowedUsers: parseList(cfg.allowedUsers),
    excludedUsers: parseList(cfg.excludedUsers),
    allowedAffiliations: parseAffiliationList(cfg.allowedAffiliations),
    excludedAffiliations: new Set(),
    defaultAction: 'ignore',
  };
}

/** Same order as Auto Group's decide (excluded user, allowed user, allowed affiliation), in rescue words. */
export function decideRescue(
  name: string,
  rules: AutoGroupRules,
  affiliation: string | null | undefined,
): RescueDecision {
  const d: Decision = decide(name, rules, affiliation);
  if (d.action === 'need-affiliation') return d;
  return { action: d.action === 'group' ? 'rescue' : 'ignore', reason: d.reason };
}
