// apps/game-client/src/features/questing/affiliation.ts
//
// The clan and kingdom of the character playing, as the game said them at login (`login_data` reaches the client as
// `game:character-login`). The game says them once per login, so they are kept for exactly that session: forgotten on the quit line,
// on a dropped connection and when another login arrives (E46, E47). A login that does not carry a field says nothing about it
// (`undefined`), which is not the same as "has none" (`null`, from a false flag): GAMETEXT-02.

import { getCharacterState, subscribeCharacter } from '../character/characterStore';
import { ListenEvent } from '../event-emitter/event-dispatcher';
import type { AffiliationNames } from './questHome';

interface Remembered extends AffiliationNames {
  /** The character's name, lower case: the part of a character key after the connection. */
  name: string;
}

let remembered: Remembered | null = null;
let disposers: Array<() => void> = [];

const textOrNull = (flag: unknown, name: unknown): string | null | undefined => {
  if (flag === false) return null;
  if (flag === true && typeof name === 'string' && name.trim() !== '') return name.trim();
  return undefined;
};

function onLogin(payload: unknown): void {
  const data = (payload ?? {}) as Record<string, unknown>;
  const name = typeof data.name === 'string' ? data.name.trim().toLowerCase() : '';
  // a login with no name cannot be tied to a character, and must not leave the last character's answer in place
  remembered = name
    ? { name, clan: textOrNull(data.is_clan, data.clan), kingdom: textOrNull(data.is_kingdom, data.kingdom) }
    : null;
}

/** Starts listening. Safe to call again: the listeners are bound once, with keys of their own (EVENTBUS-01). */
export function startAffiliation(): void {
  if (disposers.length > 0) return;
  disposers = [
    ListenEvent<unknown>('game:character-login', onLogin, { key: 'QuestEngine::login' }),
    ListenEvent('game:remote-server:close', () => (remembered = null), { key: 'QuestEngine::login-close' }),
    // the quit line leaves the connection open and no GMCP event says so: the character store notices it
    subscribeCharacter(() => {
      if (!getCharacterState().inGame) remembered = null;
    }),
  ];
}

export function stopAffiliation(): void {
  disposers.forEach((dispose) => dispose());
  disposers = [];
  remembered = null;
}

/** The clan and kingdom of the character with this key (`<connection>::<name>`), or null when nothing is known of them. */
export function affiliationOf(characterKey: string | null): AffiliationNames | null {
  if (!characterKey || !remembered) return null;
  const name = characterKey.slice(characterKey.lastIndexOf('::') + 2);
  return name === remembered.name ? { clan: remembered.clan, kingdom: remembered.kingdom } : null;
}
