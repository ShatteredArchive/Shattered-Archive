// apps/game-client/src/features/autoleveling/autolevelingClass.ts
//
// The class the Autopilot wizard preselects for the character in the game, and where it came from. The character's own choice comes first
// (their overlay on the preferences), then the class the game showed this session, then the last known class (the profile, or the class the
// preferences held before they were per character), then the default class. The wizard shows the source, and says when the game showed
// a different class than the one chosen, and changes nothing (E60).

import { connectionOfCharacter, currentCharacterKey } from '../character/characterStore';
import { getCharacterProfile, resolveClass, type ClassSource } from '../character/characterProfile';
import { getCharacterPrefs, getPrefs } from './autoleveling-user-data';

/** When this page started: a profile written since then was learned in this session ("seen"), an older one is "last known". */
const PAGE_STARTED_AT = Date.now();

/** The character in the game on THIS connection, or null: a character of another connection never supplies a class (CONNLIFE-03). */
export function characterKeyOn(connectionId: string): string | null {
  const key = currentCharacterKey();
  return key && connectionOfCharacter(key) === connectionId ? key : null;
}

export interface WizardClass {
  className: string;
  source: ClassSource;
  /** The class the game showed that is not the one in use because the character chose another, or null. */
  seenDiffers: string | null;
  /** The race on the profile, for the defaults seam. */
  raceName: string | null;
}

export async function readWizardClass(
  characterKey: string | null,
  pageStartedAt = PAGE_STARTED_AT,
): Promise<WizardClass> {
  const profile = getCharacterProfile(characterKey);
  const own = (await getCharacterPrefs(characterKey)).playerClass ?? null;
  const user = (await getPrefs()).playerClass ?? null;
  const shown = profile?.className ?? null;
  const seenNow = shown !== null && (profile?.classSeenAt ?? 0) >= pageStartedAt ? shown : null;
  const resolved = resolveClass({ chosen: own, seen: seenNow, lastKnown: shown ?? user });
  const differs = own !== null && shown !== null && own.trim().toLowerCase() !== shown.trim().toLowerCase();
  return { ...resolved, seenDiffers: differs ? shown : null, raceName: profile?.raceName ?? null };
}
