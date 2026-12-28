// apps/game-client/src/features/questing/questHome.ts
//
// Which of the five quest homes a character quests from, and where that came from. The order (plan P6, the owner's):
//   1. the character's own choice, 2. their clan or kingdom, 3. for a renegade or loner (neither), a guess from the kingdom around
//   their recall room, 4. the user's default home, 5. none (the start then asks the player to choose).
// A pure function: the affiliation, the recall kingdom and the settings are read elsewhere and passed in.

import { affiliationKeys } from '../plugins/core-plugins/who-line';
import { HOME_PATHS, type HomeKey } from './questHomes';

/** The clan or kingdom names that belong to each home. Data, in one place; a name not listed here gives "unknown", never a guess. */
export const HOME_AFFILIATIONS: Readonly<Record<HomeKey, readonly string[]>> = {
  wargar: ['Wargar'],
  thaxanos: ['Thaxanos'],
  shadow: ['Shadow'],
  darkonin: ['Darkonin'],
  verm: ['Verminasia'],
};

export type HomeSource = 'choice' | 'affiliation' | 'recall-guess' | 'user-default';

export type HomeResolution =
  | {
      home: HomeKey;
      source: HomeSource;
      /** Set when the home came from a choice or the affiliation and the recall room's kingdom points at another home (said once, never acted on). */
      recallHome?: HomeKey;
    }
  | { home: null };

/** What the game said at login: a name, `null` for "has none" (the flag was false), `undefined` for "not said" (E47, GAMETEXT-02). */
export interface AffiliationNames {
  clan: string | null | undefined;
  kingdom: string | null | undefined;
}

export interface HomeInputs {
  /** The home this character set for themselves (any other value, such as "auto", is no choice). */
  choice: string | null | undefined;
  affiliation: AffiliationNames | null;
  /** The name of the kingdom around the recall room, from the map; null when the recall room is not known for sure. */
  recallKingdom: string | null;
  /** The user's own default home (any value that is not a home is none). */
  userDefault: string | null | undefined;
}

export const isHomeKey = (value: unknown): value is HomeKey =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(HOME_PATHS, value);

/** The home a clan or kingdom name belongs to, matched case-insensitively and across long and short forms; null when it belongs to none. */
export function homeOfAffiliation(name: string | null | undefined): HomeKey | null {
  if (typeof name !== 'string' || name.trim() === '') return null;
  const keys = new Set(affiliationKeys(name));
  for (const home of Object.keys(HOME_AFFILIATIONS) as HomeKey[]) {
    if (HOME_AFFILIATIONS[home].some((own) => affiliationKeys(own).some((key) => keys.has(key)))) return home;
  }
  return null;
}

export function resolveHome(input: HomeInputs): HomeResolution {
  const recallHome = homeOfAffiliation(input.recallKingdom);
  const withNote = (home: HomeKey, source: HomeSource): HomeResolution =>
    recallHome !== null && recallHome !== home ? { home, source, recallHome } : { home, source };

  if (isHomeKey(input.choice)) return withNote(input.choice, 'choice');

  const affiliation = input.affiliation;
  if (affiliation) {
    const own = homeOfAffiliation(affiliation.clan) ?? homeOfAffiliation(affiliation.kingdom);
    if (own !== null) return withNote(own, 'affiliation');
    // A renegade or loner: the game said both are none. A name that is merely not one of the five homes, or not said at all, is no guess.
    if (affiliation.clan === null && affiliation.kingdom === null && recallHome !== null) {
      return { home: recallHome, source: 'recall-guess' };
    }
  }

  if (isHomeKey(input.userDefault)) return { home: input.userDefault, source: 'user-default' };
  return { home: null };
}

/** The words the window shows next to the home ("from your clan", "from your recall room, a guess"). */
export function describeHomeSource(resolution: HomeResolution): string {
  if (resolution.home === null) return 'not chosen';
  switch (resolution.source) {
    case 'choice':
      return 'your choice';
    case 'affiliation':
      return 'from your clan or kingdom';
    case 'recall-guess':
      return 'from your recall room, a guess';
    case 'user-default':
      return 'your default';
  }
}
