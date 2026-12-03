import { createRoomTextBuffer, MAX_BUFFERED_LINES } from './roomTextBuffer';

const ESC = '\u001b';

describe('createRoomTextBuffer', () => {
  it('joins chunks into whole lines and keeps the unfinished one for later', () => {
    const buffer = createRoomTextBuffer();
    buffer.push('Hall of ');
    expect(buffer.take()).toEqual([]);
    buffer.push('Lanterns\r\nPaper sways.\r\n<12/12 hp');
    expect(buffer.take()).toEqual(['Hall of Lanterns', 'Paper sways.']);
    buffer.push('> done\r\n');
    expect(buffer.take()).toEqual(['<12/12 hp> done']);
    expect(buffer.take()).toEqual([]);
  });

  it('rejoins a colour code cut by a line wrap or by a chunk', () => {
    const buffer = createRoomTextBuffer();
    buffer.push(`${ESC}[1;31\r\nmRed wall\r\n${ESC}[0;`);
    buffer.push('36mCold light.\r\n');
    expect(buffer.take()).toEqual(['Red wall', 'Cold light.']);
  });

  it('keeps at most the newest lines, and forgets everything on clear', () => {
    const buffer = createRoomTextBuffer();
    buffer.push(Array.from({ length: MAX_BUFFERED_LINES + 5 }, (_, i) => `line ${i}`).join('\n') + '\npartial');
    const lines = buffer.take();
    expect(lines).toHaveLength(MAX_BUFFERED_LINES);
    expect(lines[0]).toBe('line 5');
    buffer.push('\nmore\n');
    buffer.clear();
    buffer.push('after\n');
    expect(buffer.take()).toEqual(['after']);
  });
});
