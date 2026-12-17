import { StripAnsi } from './strip-ansi.js';

const ESC = '\u001b';

describe('StripAnsi', () => {
  it('removes colour and cursor codes and leaves everything else, BEL included', () => {
    expect(StripAnsi(`\u0007${ESC}[1;32mBob${ESC}[0m tells you ${ESC}[2J'hi'\r\n`)).toBe("\u0007Bob tells you 'hi'\r\n");
  });

  it('returns plain and empty text as it is', () => {
    expect(StripAnsi('plain')).toBe('plain');
    expect(StripAnsi('')).toBe('');
  });
});
