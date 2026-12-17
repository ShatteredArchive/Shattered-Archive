// apps/game-client/src/features/terminal/terminalFont.ts
// The terminal's font size (px) and line height (xterm's multiplier, at least 1).
import { DispatchEvent } from '../event-emitter/event-dispatcher';

export type TerminalFont = { fontSize: number; lineHeight: number };

export const DEFAULT_TERMINAL_FONT: Readonly<TerminalFont> = { fontSize: 13, lineHeight: 1.2 };
export const TERMINAL_FONT_SIZE_MIN = 8;
export const TERMINAL_FONT_SIZE_MAX = 32;
export const TERMINAL_LINE_HEIGHTS = [1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.75, 2] as const;

export const TERMINAL_FONT_CHANGED_EVENT = 'shatteredarchive:terminal-font-changed';
export const TERMINAL_FONT_STORAGE_KEY = 'shatteredArchive.terminal.font.v1';

/** A size is cut to a whole number inside the range; anything unusable, and a line height that is not offered, is the default. */
export function normalizeTerminalFont(value: Partial<TerminalFont> | null | undefined): TerminalFont {
  const size = Math.trunc(Number(value?.fontSize));
  return {
    fontSize:
      Number.isFinite(size) && size > 0
        ? Math.max(TERMINAL_FONT_SIZE_MIN, Math.min(TERMINAL_FONT_SIZE_MAX, size))
        : DEFAULT_TERMINAL_FONT.fontSize,
    lineHeight:
      TERMINAL_LINE_HEIGHTS.find((option) => option === Number(value?.lineHeight)) ?? DEFAULT_TERMINAL_FONT.lineHeight,
  };
}

function loadFont(): TerminalFont {
  try {
    return normalizeTerminalFont(JSON.parse(window.localStorage.getItem(TERMINAL_FONT_STORAGE_KEY) ?? 'null'));
  } catch {
    return normalizeTerminalFont(null);
  }
}

let active: TerminalFont | null = null;

export function getTerminalFont(): TerminalFont {
  if (active === null) active = loadFont();
  return { ...active };
}

export function setTerminalFont(value: TerminalFont): void {
  const next = normalizeTerminalFont(value);
  const current = getTerminalFont();
  if (next.fontSize === current.fontSize && next.lineHeight === current.lineHeight) return;
  active = next;

  try {
    window.localStorage.setItem(TERMINAL_FONT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // storage blocked or full: the choice still holds for this page
  }

  DispatchEvent<{ font: TerminalFont }>(TERMINAL_FONT_CHANGED_EVENT, { font: { ...next } });
}
