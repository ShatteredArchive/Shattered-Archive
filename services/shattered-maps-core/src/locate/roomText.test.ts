import { LIMITS } from '../schema.js';
import { MAX_VIEW_LINES, plainRoomText, readRoomText, roomViewLines } from './roomText.js';

const ESC = '\u001b';
const BEL = '\u0007';

describe('plainRoomText', () => {
  it('removes colour codes, one cut by a line wrap included, and leaves unknown colours as plain text', () => {
    expect(plainRoomText(`${ESC}[1;31mRed${ESC}[0m wall`)).toBe('Red wall');
    expect(plainRoomText(`a ${ESC}[1;31\r\nmred door`)).toBe('a red door');
    expect(plainRoomText(`${ESC}[38;5;201mpink${ESC}[m`)).toBe('pink');
  });

  it('removes an operating-system command before the bell that ends it, then other bells', () => {
    const raw = `${ESC}]0;Title${BEL}Hello ${BEL}there\r`;
    expect(plainRoomText(raw)).toBe('Hello there');
    expect(plainRoomText(`${ESC}]0;Title${ESC}\\Hello`)).toBe('Hello');
    expect(raw).toContain(BEL); // the raw text is left as it was
  });
});

describe('roomViewLines', () => {
  it('keeps only what follows the last prompt and drops trailing empty lines', () => {
    expect(roomViewLines(['Old Room', '<12/20 hp 5/5 m 3/3 mv> ', 'Hall', 'Text.   ', '', ''])).toEqual([
      'Hall',
      'Text.',
    ]);
  });

  it('keeps an indented blank line, which the game prints for an unnamed object', () => {
    expect(roomViewLines(['[Exits: east]', '     '])).toEqual(['[Exits: east]', '     ']);
  });

  it('cuts a very long view at the start', () => {
    const many = Array.from({ length: MAX_VIEW_LINES + 10 }, (_, i) => `line ${i}`);
    const lines = roomViewLines(many);
    expect(lines).toHaveLength(MAX_VIEW_LINES);
    expect(lines[0]).toBe('line 10');
  });
});

describe('readRoomText', () => {
  const lines = [
    'Hall of Lanterns',
    '  Paper lanterns sway.',
    '',
    '',
    'Dust hangs.',
    '',
    ' [Exits: north south]',
    'A rat is here.',
  ];

  it('reads the description between the title and the exits line, and keeps the exits line', () => {
    expect(readRoomText(lines, 'hall  of lanterns')).toEqual({
      text: 'ok',
      titleAt: 0,
      exitsAt: 6,
      exitsLine: '[Exits: north south]',
      description: 'Paper lanterns sway.\n\nDust hangs.',
    });
  });

  it('has no description when nothing is printed between them', () => {
    expect(readRoomText(['Hall', '[Exits: north]'], 'Hall').description).toBeUndefined();
  });

  it('says why nothing was read', () => {
    expect(readRoomText([], 'Hall')).toEqual({ text: 'absent' });
    expect(readRoomText(['It is pitch black.'], 'Hall')).toEqual({ text: 'dark' });
    expect(readRoomText(['Somebody says hello.'], 'Hall')).toEqual({ text: 'disagrees' });
    expect(readRoomText(['Another Room', '[Exits: north]'], 'Hall')).toEqual({ text: 'disagrees' });
  });

  it('cuts a description at the schema limit', () => {
    const read = readRoomText(['Hall', 'y'.repeat(LIMITS.description + 50), '[Exits: none]'], 'Hall');
    expect(read.description).toHaveLength(LIMITS.description);
  });
});
