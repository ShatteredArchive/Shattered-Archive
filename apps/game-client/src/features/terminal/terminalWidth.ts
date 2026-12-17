// apps/game-client/src/features/terminal/terminalWidth.ts
// The terminal's line width: the pane's own width ('full'), or a fixed column count.
import { DispatchEvent } from '../event-emitter/event-dispatcher';

export const TERMINAL_WIDTH_OPTIONS = ['full', 80, 120] as const;

export type TerminalWidth = (typeof TERMINAL_WIDTH_OPTIONS)[number];

export const TERMINAL_WIDTH_CHANGED_EVENT = 'shatteredarchive:terminal-width-changed';
export const TERMINAL_WIDTH_STORAGE_KEY = 'shatteredArchive.terminal.width.v1';

/** Anything that is not one of the offered widths means 'full'. */
export function parseTerminalWidth(value: unknown): TerminalWidth {
  return TERMINAL_WIDTH_OPTIONS.find((option) => String(option) === String(value)) ?? 'full';
}

function loadWidth(): TerminalWidth {
  try {
    return parseTerminalWidth(window.localStorage.getItem(TERMINAL_WIDTH_STORAGE_KEY));
  } catch {
    return 'full';
  }
}

let active: TerminalWidth | null = null;

export function getTerminalWidth(): TerminalWidth {
  if (active === null) active = loadWidth();
  return active;
}

export function setTerminalWidth(width: TerminalWidth): void {
  if (width === getTerminalWidth()) return;
  active = width;

  try {
    window.localStorage.setItem(TERMINAL_WIDTH_STORAGE_KEY, String(width));
  } catch {
    // storage blocked or full: the choice still holds for this page
  }

  DispatchEvent<{ width: TerminalWidth }>(TERMINAL_WIDTH_CHANGED_EVENT, { width });
}
