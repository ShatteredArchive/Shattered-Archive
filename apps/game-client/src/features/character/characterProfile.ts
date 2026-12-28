// apps/game-client/src/features/character/characterProfile.ts
//
// What this browser last learned about each character: level, class and race. The game says them in text the client already reads (the login
// data, the score sheet), so nothing is sent to learn them (E58). Each character has one record (`character-profile-v1`) and the identity plugin
// clears class and race when a new name logs in, so the profile keeps what it last saw (E57, E60). A class is stored only when it is a class of
// the served catalog and a race only when it looks like a race name (a title or a colour code is not one: E56).
//
// `resolveClass` is the order the tools use when only the character is known: their own choice, the class seen this session, the last known
// class, then the default class (warrior). The source is always returned, and the default is never reported as seen (E58).

import { ListenEvent } from '../event-emitter/event-dispatcher';
import { createCharacterRecords } from './characterRecords';
import { currentCharacterKey, startCharacterStore, subscribeCharacter } from './characterStore';

export interface CharacterProfile {
  level: number | null;
  className: string | null;
  raceName: string | null;
  /** When anything in the record last changed (ms since epoch). */
  seenAt: number;
  /** When the game last showed the class (ms since epoch); absent when it never did. Tells "seen this session" from "last known". */
  classSeenAt?: number;
}

export const PROFILE_STORAGE_KEY = 'character-profile-v1';
export const DEFAULT_CLASS = 'Warrior';

/** When this page started: a class said again after this is "seen this session" even when it is the one already kept. */
const pageStart = Date.now();

const isProfile = (value: unknown): value is CharacterProfile => {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  const text = (x: unknown): boolean => x === null || typeof x === 'string';
  return (
    (v.level === null || (typeof v.level === 'number' && Number.isFinite(v.level))) &&
    text(v.className) &&
    text(v.raceName) &&
    typeof v.seenAt === 'number' &&
    (v.classSeenAt === undefined || typeof v.classSeenAt === 'number')
  );
};

const records = createCharacterRecords<CharacterProfile>(PROFILE_STORAGE_KEY, isProfile);

export const getCharacterProfile = (characterKey: string | null): CharacterProfile | null =>
  characterKey === null ? null : records.get(characterKey);
export const subscribeCharacterProfile = records.subscribe;

/** Test-only: forget what is held and who listens. */
export const resetCharacterProfileForTests = (): void => records.reset();

// ── what is worth keeping ────────────────────────────────────────────────────

/** A race name: letters, spaces, hyphens and apostrophes, short; no colour codes, digits or sentences (E56). */
export function isRaceName(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z][A-Za-z '-]{1,23}$/.test(value.trim());
}

function levelOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 999 ? value : null;
}

/** The class as the catalog spells it, or null when it is not a catalog class. */
export function catalogClass(value: unknown, catalog: readonly string[]): string | null {
  if (typeof value !== 'string') return null;
  const wanted = value.trim().toLowerCase();
  return catalog.find((name) => name.trim().toLowerCase() === wanted) ?? null;
}

function save(characterKey: string, patch: Partial<Omit<CharacterProfile, 'seenAt'>>, now = Date.now()): void {
  const before = records.get(characterKey) ?? { level: null, className: null, raceName: null, seenAt: 0 };
  const next: CharacterProfile = {
    ...before,
    ...patch,
    seenAt: now,
    ...(patch.className != null ? { classSeenAt: now } : {}),
  };
  const same = next.level === before.level && next.className === before.className && next.raceName === before.raceName;
  // the same class said again is still news for "seen this session"
  const classAgain = patch.className != null && (before.classSeenAt ?? 0) < pageStart;
  if (!same || before.seenAt === 0 || classAgain) records.set(characterKey, next);
}

// ── the class to use ─────────────────────────────────────────────────────────

export type ClassSource = 'chosen' | 'seen' | 'last-known' | 'default';

export interface ClassChoice {
  chosen?: string | null;
  seen?: string | null;
  lastKnown?: string | null;
}

const named = (value: string | null | undefined): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

/** Own choice, then seen this session, then last known, then the default class. The default is a source of its own, never "seen". */
export function resolveClass(input: ClassChoice): { className: string; source: ClassSource } {
  const chosen = named(input.chosen);
  if (chosen) return { className: chosen, source: 'chosen' };
  const seen = named(input.seen);
  if (seen) return { className: seen, source: 'seen' };
  const lastKnown = named(input.lastKnown);
  if (lastKnown) return { className: lastKnown, source: 'last-known' };
  return { className: DEFAULT_CLASS, source: 'default' };
}

/** The words a window shows next to a class. */
export function describeClassSource(source: ClassSource): string {
  switch (source) {
    case 'chosen':
      return 'your choice';
    case 'seen':
      return 'seen at login';
    case 'last-known':
      return 'last known';
    case 'default':
      return 'default, none known yet';
  }
}

// ── learning it ──────────────────────────────────────────────────────────────

export interface ProfileDeps {
  /** The classes of the served catalog (the public list Autopilot uses, cache first); empty when it cannot be had (then no class is stored yet). */
  classNames: () => Promise<readonly string[]>;
}

const KEY_LOGIN = 'CharacterProfile::login';
const KEY_IDENTITY = 'CharacterProfile::identity';
const KEY_SCORE = 'CharacterProfile::score';

const nameOf = (characterKey: string): string => characterKey.slice(characterKey.lastIndexOf('::') + 2);

/**
 * Keeps each character's profile from what the game says: the login data (level), the score sheet (level) and the identity the score sheet fills
 * (class, race). A reading is kept for the character in the game now, and only when it names that character (or none). Returns the release.
 */
export function bindCharacterProfile(deps: ProfileDeps): () => void {
  startCharacterStore();
  /** A login that arrived before the store knew who is in the game. */
  let pending: { name: string; level: number | null } | null = null;
  let released = false;

  const keyFor = (name: unknown): string | null => {
    const key = currentCharacterKey();
    if (key === null) return null;
    if (typeof name === 'string' && name.trim() !== '' && nameOf(key) !== name.trim().toLowerCase()) return null;
    return key;
  };

  const flushLogin = (): void => {
    if (pending === null) return;
    const key = keyFor(pending.name);
    if (key === null) return;
    if (pending.level !== null) save(key, { level: pending.level });
    pending = null;
  };

  const learnIdentity = async (key: string, className: unknown, raceName: unknown): Promise<void> => {
    const patch: Partial<Omit<CharacterProfile, 'seenAt'>> = {};
    if (isRaceName(raceName)) patch.raceName = raceName.trim();
    if (typeof className === 'string' && className.trim() !== '') {
      const catalog = await deps.classNames();
      if (released) return;
      const known = catalogClass(className, catalog);
      // a class the catalog cannot vouch for (or a catalog not loaded yet) is not stored: the next score sheet says it again
      if (known !== null) patch.className = known;
    }
    if (Object.keys(patch).length > 0) save(key, patch);
  };

  const disposers = [
    ListenEvent<{ name?: unknown; level?: unknown }>(
      'game:character-login',
      (data) => {
        pending = { name: typeof data?.name === 'string' ? data.name : '', level: levelOf(data?.level) };
        flushLogin();
      },
      { key: KEY_LOGIN },
    ),
    subscribeCharacter(flushLogin),
    ListenEvent<{ characterName?: unknown; className?: unknown; raceName?: unknown }>(
      'shatteredarchive:identity-updated',
      (snap) => {
        const key = keyFor(snap?.characterName);
        if (key !== null) void learnIdentity(key, snap?.className, snap?.raceName);
      },
      { key: KEY_IDENTITY },
    ),
    ListenEvent<{ characterName?: unknown; level?: unknown }>(
      'shatteredarchive:score-sheet-exp',
      (data) => {
        const key = keyFor(data?.characterName);
        const level = levelOf(data?.level);
        if (key !== null && level !== null) save(key, { level });
      },
      { key: KEY_SCORE },
    ),
  ];

  return () => {
    released = true;
    pending = null;
    for (const dispose of disposers) {
      try {
        dispose?.();
      } catch {
        // a listener already gone is not a failure
      }
    }
  };
}
