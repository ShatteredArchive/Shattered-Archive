// What one log line says about one target, shared by the walk back from a defeat and the forward follow of condition reports.

import { DAMAGE_RANGES, WEAPON_FLAG_DAMAGE, dmgTarget, parseDmgLine, trimEndChars } from '@shatteredarchive/combat-text';
import { VAMPIRIC_DAMAGE } from './limits.js';

export const PROC_RE = /\berupts from\b.*\band hits?\b/i;

export /** A weapon flag on `name`: its usual damage, or 0 when the line is not one. */
function flagValue(line: string, name: string): number {
  if (line.startsWith(`${name} is struck by lightning from `)) return WEAPON_FLAG_DAMAGE.shocking;
  if (line.startsWith(`${name} is burned by `)) return WEAPON_FLAG_DAMAGE.flaming;
  if (line.endsWith(` freezes ${name}.`)) return WEAPON_FLAG_DAMAGE.frost;
  if (line.endsWith(` draws life from ${name}.`)) return VAMPIRIC_DAMAGE;
  return 0;
}

/** The damage range of a line that hits `name`, or null. */
export function hitOn(text: string, name: string): { min: number; max: number } | null {
  const hit = parseDmgLine(text);
  if (!hit) return null;
  const target = trimEndChars(dmgTarget(text.slice(hit.plainIndex + hit.key.length)), /[\s<>*=!.-]/);
  return target === name ? DAMAGE_RANGES[hit.key] : null;
}

/** A word with no upper limit counts as its least. */
export const middle = ({ min, max }: { min: number; max: number }): number => (Number.isFinite(max) ? (min + max) / 2 : min);

export /**
 * Two players' sessions written into one server log show up as prompts whose max HP goes there and back again. Every line
 * of a shared fight is then in the log twice, so the sums mean nothing.
 */
function isMixed(maxima: number[]): boolean {
  const changes = maxima.filter((value, i) => i === 0 || value !== maxima[i - 1]);
  return changes.some((value, i) => i >= 2 && value === changes[i - 2]);
}
