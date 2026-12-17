/**
 * Exit lists a room has shown that the map does not list: a door that is usually shut, a hidden exit some characters see, a map that is out of
 * date. Counting them lets the locator stay sure of a room it already knows by title and description. Pure: the game client stores what this
 * returns, and the replay keeps it in memory, so both count the same way.
 *
 * A list counts only when it holds the map's exits or is held by them, never a different set: an unmapped room that shares a mapped title
 * would otherwise teach the map its own exits. It counts by the days it was seen on, not by how often, and fades when it is not seen again.
 */

import type { Direction } from '../schema.js';

export const MAX_VARIANTS_PER_ROOM = 5;
/** A variant's weight halves for each of these without a sighting. In whole steps, so it does not fall under the line overnight. */
export const VARIANT_HALF_LIFE_DAYS = 45;
/** Days kept per variant: more would not change an answer for months. */
export const MAX_VARIANT_DAYS = 10;

export interface ExitSighting {
  mask: number;
  /** How often it was seen. */
  n: number;
  /** The different days it was seen on, `YYYY-MM-DD`, oldest first. */
  days: string[];
  /** The latest of them. */
  last: string;
}

/** Whether a seen exit list is worth counting for a room: another set than the map's, but holding it or held by it. */
export function isExitVariant(seen: readonly Direction[], known: readonly Direction[]): boolean {
  const a = new Set(seen);
  const b = new Set(known);
  const aInB = [...a].every((d) => b.has(d));
  const bInA = [...b].every((d) => a.has(d));
  return aInB !== bInA;
}

export function variantWeight(sighting: ExitSighting, today: string): number {
  const days = (Date.parse(today) - Date.parse(sighting.last)) / 86_400_000;
  const halves = days > 0 ? Math.floor(days / VARIANT_HALF_LIFE_DAYS) : 0;
  return Math.min(sighting.n, sighting.days.length) * 0.5 ** halves;
}

/** The list with one more sighting. The lightest goes when the room has too many; the one given is not changed. */
export function seeVariant(list: readonly ExitSighting[], mask: number, today: string): ExitSighting[] {
  const old = list.find((s) => s.mask === mask);
  const days = old ? old.days : [];
  const seen: ExitSighting = {
    ...old,
    mask,
    n: (old?.n ?? 0) + 1,
    days: days.includes(today) ? days : [...days, today].slice(-MAX_VARIANT_DAYS),
    last: old && old.last > today ? old.last : today,
  };
  const others = list.filter((s) => s.mask !== mask);
  if (others.length >= MAX_VARIANTS_PER_ROOM) {
    others.sort((a, b) => variantWeight(b, today) - variantWeight(a, today) || b.last.localeCompare(a.last));
    others.length = MAX_VARIANTS_PER_ROOM - 1;
  }
  return [...others, seen];
}

/** What the locator is told about a room's variants today. */
export function variantsFor(list: readonly ExitSighting[], today: string): { mask: number; weight: number }[] {
  return list.map((s) => ({ mask: s.mask, weight: variantWeight(s, today) }));
}
