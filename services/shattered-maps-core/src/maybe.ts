// services/shattered-maps-core/src/maybe.ts
//
// A "maybe" room: one Copilot proposed from its own walking and nobody has confirmed. It is told by its sources alone, so it needs no flag of its own and
// stops being a maybe the moment any other source (the community map, the Builder, the player's own walking or typing, the archive) also names it.
// The renderer draws such a room with a diagonal-stripe fill so nobody mistakes it for a confirmed one (render.ts).

import type { Room } from './schema.js';

/** The confidence of a link Copilot proposed: lower than a single walked traversal (identity.ts SINGLE_TRAVERSAL_CONFIDENCE, 0.6). */
export const COPILOT_LINK_CONFIDENCE = 0.3;

export function isMaybeRoom(room: Pick<Room, 'sources'>): boolean {
  return room.sources.length > 0 && room.sources.every((s) => s.kind === 'copilot');
}

/** The stripe and outline colour of a maybe tile: an amber that reads on the light and the dark surface and is the colour of no terrain. */
export const MAYBE_STRIPE = '#d98e04';

/** Added to the hover title of a maybe tile. */
export const MAYBE_NOTE = ' (maybe: found by Copilot, not confirmed)';

/** The id of the stripe pattern for a tile colour; the colour is in the id so a light and a dark picture on one page do not share a definition. */
export function maybePatternId(tile: string): string {
  return `sa-maybe-${tile.replace(/[^0-9a-z]/gi, '')}`;
}

/** The `<defs>` of the stripe pattern: diagonal amber stripes over the plain tile colour. Written once per picture, only when a maybe tile is drawn. */
export function maybePattern(tile: string): string {
  const id = maybePatternId(tile);
  return `<defs><pattern id="${id}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="${tile}"/><rect width="3" height="6" fill="${MAYBE_STRIPE}"/></pattern></defs>`;
}
