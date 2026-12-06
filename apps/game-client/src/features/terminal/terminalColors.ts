import { DispatchEvent } from '../event-emitter/event-dispatcher';

/** The two colours xterm paints with; the 16 ANSI colours are the server's and stay as they are. */
export interface TerminalColors {
  background: string;
  foreground: string;
}

/** What every shipped theme sets today (owner decision: black for all), and what the terminal is built with before any theme loads. */
export const DEFAULT_TERMINAL_COLORS: TerminalColors = { background: '#000000', foreground: '#e0e0e0' };

/** Fired when the active colours change. Payload: TerminalColors. A terminal built later reads getActiveTerminalColors() instead. */
export const TERMINAL_COLORS_CHANGED_EVENT = 'shatteredarchive:terminal-colors-changed';

let active: TerminalColors = DEFAULT_TERMINAL_COLORS;

export function getActiveTerminalColors(): TerminalColors {
  return active;
}

/**
 * The active theme's terminal colours. Kept in module state so a terminal that mounts after the theme was applied starts with them, and
 * announced through the event so a terminal that is already open repaints. A repeat of the current colours announces nothing.
 */
export function setActiveTerminalColors(colors: TerminalColors): void {
  if (colors.background === active.background && colors.foreground === active.foreground) return;
  active = { background: colors.background, foreground: colors.foreground };
  DispatchEvent<TerminalColors>(TERMINAL_COLORS_CHANGED_EVENT, active);
}
