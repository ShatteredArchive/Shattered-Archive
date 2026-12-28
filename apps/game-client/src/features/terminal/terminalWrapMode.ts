// apps/game-client/src/features/terminal/terminalWrapMode.ts
// How the terminal wraps a line that does not fit: at a word boundary (the default), or anywhere, as xterm does on its own.
// Only the non-default choice is stored, so a later change of the default reaches a player who never chose.
import { DispatchEvent } from '../event-emitter/event-dispatcher';

export const TERMINAL_WRAP_OPTIONS = ['word', 'anywhere'] as const;

export type TerminalWrapMode = (typeof TERMINAL_WRAP_OPTIONS)[number];

export const DEFAULT_TERMINAL_WRAP_MODE: TerminalWrapMode = 'word';

export const TERMINAL_WRAP_CHANGED_EVENT = 'shatteredarchive:terminal-wrap-changed';
export const TERMINAL_WRAP_STORAGE_KEY = 'shatteredArchive.terminal.wrap.v1';

/** Anything that is not exactly one of the offered modes means the default. */
export function parseTerminalWrapMode(value: unknown): TerminalWrapMode {
  return TERMINAL_WRAP_OPTIONS.find((option) => option === value) ?? DEFAULT_TERMINAL_WRAP_MODE;
}

function loadMode(): TerminalWrapMode {
  try {
    return parseTerminalWrapMode(window.localStorage.getItem(TERMINAL_WRAP_STORAGE_KEY));
  } catch {
    return DEFAULT_TERMINAL_WRAP_MODE;
  }
}

let active: TerminalWrapMode | null = null;

export function getTerminalWrapMode(): TerminalWrapMode {
  if (active === null) active = loadMode();
  return active;
}

export function setTerminalWrapMode(mode: TerminalWrapMode): void {
  if (mode === getTerminalWrapMode()) return;
  active = mode;

  try {
    if (mode === DEFAULT_TERMINAL_WRAP_MODE) window.localStorage.removeItem(TERMINAL_WRAP_STORAGE_KEY);
    else window.localStorage.setItem(TERMINAL_WRAP_STORAGE_KEY, mode);
  } catch {
    // storage blocked or full: the choice still holds for this page
  }

  DispatchEvent<{ mode: TerminalWrapMode }>(TERMINAL_WRAP_CHANGED_EVENT, { mode });
}
