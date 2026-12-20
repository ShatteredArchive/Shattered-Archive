// apps/game-client/src/features/character/characterStore.ts
//
// Which character is playing, for everything kept per character (equipment, panels, carried items, abilities).
// `key` outlives the session so views can go on showing the last character; anything that RECORDS game data must use
// `currentCharacterKey`, which is null unless that character is in the game.
import { connectionIdForHost, SHARED_CONNECTION_ID } from '../connection/connectionId';
import { ListenEvent } from '../event-emitter/event-dispatcher';
import { extractTerminalText } from '../terminal/extractTerminalText';
import { createLineAssembler } from '../terminal/lineAssembler';

/** The game's line when a character quits; the connection stays open and no GMCP event says so. */
export const QUIT_LINE = 'Alas, all good things must come to an end.';

export type CharacterState = {
  /** `<connectionId>::<lowercased name>` */
  key: string | null;
  name: string | null;
  inGame: boolean;
};

const NOBODY: CharacterState = { key: null, name: null, inGame: false };

let state: CharacterState = NOBODY;
let connectionId = SHARED_CONNECTION_ID;
let disposers: Array<() => void> = [];
const listeners = new Set<() => void>();
const lines = createLineAssembler();

function publish(next: CharacterState): void {
  if (next.key === state.key && next.name === state.name && next.inGame === state.inGame) return;

  state = next;
  for (const listener of [...listeners]) listener();
}

function leaveGame(): void {
  publish({ ...state, inGame: false });
}

function enterGame(rawName: unknown): void {
  const name = typeof rawName === 'string' ? rawName.trim() : '';
  if (!name) return;

  publish({ key: `${connectionId}::${name.toLowerCase()}`, name, inGame: true });
}

export function startCharacterStore(): void {
  if (disposers.length > 0) return;

  disposers = [
    ListenEvent<{ host?: string; port?: number }>(
      'game:remote-server:open',
      (payload) => {
        connectionId = connectionIdForHost(payload?.host, payload?.port);
        lines.reset();
        leaveGame();
      },
      { key: 'characterStore::open' },
    ),
    ListenEvent(
      'game:remote-server:close',
      () => {
        lines.reset();
        leaveGame();
      },
      { key: 'characterStore::close' },
    ),
    ListenEvent<{ name?: unknown }>('game:character-login', (data) => enterGame(data?.name), {
      key: 'characterStore::login',
    }),
    // A `score` reply names the character when login data was missed (GMCP switched off during a character change).
    ListenEvent<{ characterName?: unknown }>(
      'shatteredarchive:score-sheet-exp',
      (data) => enterGame(data?.characterName),
      { key: 'characterStore::score-sheet' },
    ),
    ListenEvent<unknown>(
      'shatteredarchive:raw-data',
      (payload) => {
        // The whole line must match: a chat line quoting it starts with a speaker.
        if (lines.push(extractTerminalText(payload)).some((line) => line.trim() === QUIT_LINE)) leaveGame();
      },
      { key: 'characterStore::terminal' },
    ),
  ];
}

export function getCharacterState(): CharacterState {
  return state;
}

export function subscribeCharacter(listener: () => void): () => void {
  startCharacterStore();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The character playing right now, or null. */
export function currentCharacterKey(): string | null {
  return state.inGame ? state.key : null;
}

/** The connection a character key belongs to. */
export function connectionOfCharacter(key: string): string {
  return key.slice(0, key.lastIndexOf('::'));
}

/** Test-only: drop listeners and state so cases cannot leak into each other. */
export function __resetForTests(): void {
  disposers.forEach((dispose) => dispose());
  disposers = [];
  listeners.clear();
  lines.reset();
  connectionId = SHARED_CONNECTION_ID;
  state = NOBODY;
}
