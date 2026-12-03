// apps/game-client/src/features/worldmap/roomText.ts
//
// A room's text as the popup shows it, colours kept. The converter to HTML knows colour codes only, so what the game or the log capture adds
// around them is put right first.

/** A colour code the game's line wrap cut in two. */
const CSI_WITH_BREAKS = /\u001b\[[0-9;\r\n]*[A-Za-z]/g;
/** Operating-system commands, and the bell: nothing to show. */
const NOT_SHOWN = /\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|[\u0007\r]/g;
/** A break between two printed characters: the text's lines are single-spaced. */
const SINGLE_BREAK = /[^\n]\n(?!\n)[^\n]/;

/**
 * The text to hand to the converter. `seen` text (as play recorded it) often carries every line's own break plus the one the lines were
 * joined with: when no two lines are a single break apart, each pair is one line end.
 */
export function displayText(raw: string, seen: boolean): string {
  const text = raw
    .replace(CSI_WITH_BREAKS, (sequence) => sequence.replace(/[\r\n]+/g, ''))
    .replace(NOT_SHOWN, '');
  const spaced = seen && !SINGLE_BREAK.test(text) ? text.replace(/\n\n/g, '\n') : text;
  return spaced.replace(/\n+$/, '');
}
