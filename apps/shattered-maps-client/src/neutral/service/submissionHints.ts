import type { MapSubmission } from '@shatteredarchive/shattered-maps-core';

/**
 * What a reviewer should look at twice. Guesses from the wording only: a way into a guild or clan place may not be open to everyone, and free
 * text may carry a person's name or contact. They never block a decision.
 */

export const MEMBERS_HINT = 'This may be a members-only way or place. Check that everyone can use it before publishing.';
export const NAME_HINT = 'The text may name a player or a way to reach one. Edit it before accepting.';

const MEMBERS = /\b(guild|clan|kingdom|order|tribe|members?|private|sanctum|initiates?)\b/i;
/** A possessive capitalised word ("Arlo's"), a handle, an address or a chat invite. */
const PERSON = /\b[A-Z][a-z]{2,}'s\b|@|\bdiscord\b|\bhttps?:\/\//;

export function submissionHints(submission: MapSubmission): string[] {
  const places = [
    ...submission.rooms.flatMap((r) => [r.title, r.place.area, r.place.subzone, r.description ?? '']),
    ...submission.portals.map((p) => p.command),
    ...submission.routes.map((r) => r.name),
  ];
  const free = [...submission.rooms.flatMap((r) => [r.title, r.description ?? '']), ...submission.routes.map((r) => r.name)];
  const hints: string[] = [];
  if (places.some((text) => MEMBERS.test(text))) hints.push(MEMBERS_HINT);
  if (free.some((text) => PERSON.test(text))) hints.push(NAME_HINT);
  return hints;
}
