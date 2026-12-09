/**
 * Small numbers that stand for what a room shows, so views can be compared without keeping or comparing long texts: the exit list as ten
 * bits and the title with its description as a hash. Pure.
 */

import { DIRECTIONS, type Direction } from '../schema.js';

/** How a description is compared: spacing and case do not count. */
export function normalizeDescription(text: string | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** 32-bit FNV-1a of the normalized text. */
export function hashText(text: string): number {
  const plain = normalizeDescription(text);
  let hash = 0x811c9dc5;
  for (let i = 0; i < plain.length; i += 1) {
    hash ^= plain.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** The exits as bits, in the order of `DIRECTIONS`. */
export function exitMask(exits: readonly Direction[]): number {
  let mask = 0;
  for (const exit of exits) mask |= 1 << DIRECTIONS.indexOf(exit);
  return mask;
}

export interface ViewFingerprint {
  mask: number;
  /** Title and whole description; absent when no description is known, which is then never a mismatch. */
  whole?: number;
  /** Title and the first characters of the description, for a text that differs only further on. */
  start?: number;
}

export function viewFingerprint(
  view: { title: string; mask: number; description?: string },
  prefix = 100,
): ViewFingerprint {
  const description = normalizeDescription(view.description);
  if (description === '') return { mask: view.mask };
  const title = normalizeDescription(view.title);
  return {
    mask: view.mask,
    whole: hashText(`${title}|${description}`),
    start: hashText(`${title}|${description.slice(0, prefix)}`),
  };
}
