// WordWrapper: the text it gives xterm, checked on a minimal screen that applies the controls the way xterm does
// (printing at the last column leaves the cursor waiting to wrap, CSI G moves the cursor, CSI K erases to the end of the line).
import { MAX_PENDING_ESCAPE, MAX_STYLE, MAX_WORD_REPLAY, WordWrapper } from './terminalWordWrap';

const ESC = '\u001b';
const BEL = '\u0007';
const sgr = (params: string) => `${ESC}[${params}m`;

type Cell = { ch: string; attr: string };

class Screen {
  public lines: Cell[][] = [[]];
  /** The colour state at each erase: an erase painted in a colour would leave a stub on the old line. */
  public eraseAttrs: string[] = [];
  public attr = '';
  private x = 0;
  private y = 0;
  private static readonly CSI = /\u001b\[([0-9;]*)([A-Za-z])/y;
  private static readonly OSC = /\u001b\][^\u0007]*\u0007/y;
  private static readonly FORM = /\u001b[ -/]*[0-~]/y;

  constructor(private readonly cols: number) {}

  public feed(data: string): void {
    let i = 0;
    while (i < data.length) {
      const c = data[i];
      if (c === ESC) {
        Screen.CSI.lastIndex = i;
        const csi = Screen.CSI.exec(data);
        if (csi) {
          this.csi(csi[1], csi[2]);
          i += csi[0].length;
          continue;
        }
        Screen.OSC.lastIndex = i;
        const osc = Screen.OSC.exec(data);
        if (osc) {
          i += osc[0].length;
          continue;
        }
        Screen.FORM.lastIndex = i;
        const form = Screen.FORM.exec(data);
        i += form ? form[0].length : 1;
        continue;
      }
      i++;
      if (c === '\r') this.x = 0;
      else if (c === '\n') this.newLine();
      else if (c >= ' ') this.print(c);
    }
  }

  public text(): string[] {
    return this.lines.map((line) => line.map((cell) => cell.ch).join(''));
  }

  private newLine(): void {
    this.y++;
    this.x = 0;
    if (!this.lines[this.y]) this.lines[this.y] = [];
  }

  private print(ch: string): void {
    if (this.x >= this.cols) this.newLine();
    this.lines[this.y][this.x] = { ch, attr: this.attr };
    this.x++;
  }

  private csi(params: string, final: string): void {
    if (final === 'm') {
      this.attr = params === '' || params === '0' ? '' : `${this.attr}<${params}>`;
    } else if (final === 'G') {
      this.x = Number(params) - 1;
    } else if (final === 'K') {
      this.lines[this.y].length = Math.min(this.lines[this.y].length, this.x);
      this.eraseAttrs.push(this.attr);
    }
  }
}

/** Feeds the chunks through one wrapper and one screen; returns what was given to xterm, and the screen. */
function run(chunks: string[], cols: number) {
  const wrapper = new WordWrapper();
  const screen = new Screen(cols);
  const outs = chunks.map((chunk) => wrapper.write(chunk, cols));
  outs.forEach((out) => screen.feed(out));
  return { outs, out: outs.join(''), screen, lines: screen.text() };
}

const PARAGRAPH =
  'The old lighthouse keeper climbed the spiral stairs every evening, carrying a lantern and a battered tin of biscuits, ' +
  'because the fog rolled in from the northern cliffs faster than any traveller could outrun it, and ships needed the light.';

describe('text that needs no change comes out as it went in (TERMW-01)', () => {
  const cases: Array<[string, string]> = [
    ['a short line', 'hello world\r\n'],
    ['colours', `${sgr('1;31')}red${sgr('0')} text\r\n`],
    ['a bell', `bell${BEL} here\r\n`],
    ['an OSC title', `${ESC}]0;Title${BEL}Hello\r\n`],
    ['an OSC ended by ESC backslash', `${ESC}]0;Title${ESC}\\Hello\r\n`],
    ['a character set select', `${ESC}(Bplain\r\n`],
    ['a prompt with no newline', '<10hp 5m 3mv> '],
    ['spaces inside a line', 'a  b   c\r\n'],
    ['a line exactly as wide as the terminal, then a newline', `${'x'.repeat(80)}\r\n`],
    ['that line followed by a space and a newline', `${'x'.repeat(80)} \r\n`],
    ['a bare newline', 'one\ntwo\n'],
  ];

  it.each(cases)('%s', (_name, text) => {
    expect(new WordWrapper().write(text, 80)).toBe(text);
  });

  it('adds no blank row after a line that exactly fills the terminal', () => {
    const { lines } = run([`${'x'.repeat(20)}\r\nnext\r\n`], 20);
    expect(lines).toEqual(['x'.repeat(20), 'next', '']);
  });
});

describe('wrapping at word boundaries', () => {
  it.each([20, 80, 120])('never cuts a word, in %i columns', (cols) => {
    const { lines } = run([`${PARAGRAPH}\r\n${PARAGRAPH}\r\n`], cols);
    const words = lines
      .join(' ')
      .split(/\s+/)
      .filter((w) => w);
    expect(words).toEqual(`${PARAGRAPH} ${PARAGRAPH}`.split(' '));
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(cols);
    expect(lines.filter((l) => l).length).toBeGreaterThan(1);
  });

  it('puts the word that does not fit on the next line, and erases it from the old one', () => {
    const { lines, out } = run(['aaaa bbbb cccc dddd eeee'], 18);
    expect(lines).toEqual(['aaaa bbbb cccc ', 'dddd eeee']);
    expect(out).toContain(`${ESC}[16G${ESC}[K`);
  });

  it('breaks at a space without moving anything when the line is full at the space', () => {
    const { lines, out } = run(['aaaa bbbb cccc dddd eeee'], 20);
    expect(lines).toEqual(['aaaa bbbb cccc dddd ', 'eeee']);
    expect(out).not.toContain(`${ESC}[K`);
  });

  it('breaks a word longer than the line where xterm would, and one that starts the line', () => {
    expect(run(['x'.repeat(50)], 20).lines).toEqual(['x'.repeat(20), 'x'.repeat(20), 'x'.repeat(10)]);
    expect(run([`ab ${'y'.repeat(30)}`], 20).lines).toEqual(['ab ', 'y'.repeat(20), 'y'.repeat(10)]);
  });

  it('replaces the spaces at the edge by one newline and drops the run', () => {
    expect(run(['aaaaaaaaaa bbb'], 10).lines).toEqual(['aaaaaaaaaa', 'bbb']);
    expect(run(['aaaaaaaaaa     bbb'], 10).lines).toEqual(['aaaaaaaaaa', 'bbb']);
  });

  it('writes the held spaces back when a newline or a carriage return follows', () => {
    expect(new WordWrapper().write(`${'a'.repeat(10)}   \r\nnext`, 10)).toBe(`${'a'.repeat(10)}   \r\nnext`);
    expect(new WordWrapper().write(`${'a'.repeat(10)} \rover`, 10)).toBe(`${'a'.repeat(10)} \rover`);
  });
});

describe('a break never leaves a word against the right edge', () => {
  it('moves a word that ends in the last column when more text follows', () => {
    const { lines, out } = run(['aaaa bbbb cccc dddd eeee'], 14);
    expect(lines).toEqual(['aaaa bbbb ', 'cccc dddd eeee']);
    expect(out).toContain(`${ESC}[11G${ESC}[K`);
  });

  it('keeps every space that came after the moved word, up to the free column', () => {
    expect(run(['aaaa bbbb cccc   dddd'], 14).lines).toEqual(['aaaa bbbb ', 'cccc   dddd']);
    expect(run(['aaaa bbbb cccc       dddd'], 14).lines).toEqual(['aaaa bbbb ', `cccc${' '.repeat(7)}`, 'dddd']);
  });

  it('leaves a line alone when the game ends it in the last column', () => {
    const text = `${'aaaa bbbb cccc'}   \r\nnext`;
    expect(new WordWrapper().write(text, 14)).toBe(text);
  });

  it('leaves a word that is the whole line where it is, and breaks after it', () => {
    expect(run(['x'.repeat(14) + ' next'], 14).lines).toEqual(['x'.repeat(14), 'next']);
  });

  it('breaks after a word that leaves no room for the space once moved', () => {
    expect(run([' bcdefghij next'], 10).lines).toEqual([' bcdefghij', 'next']);
  });

  it('moves the colours of the word with it, and the colour that follows it stays on what follows', () => {
    const { screen, lines } = run([`aaaa bbbb ${sgr('31')}cccc${sgr('0')} ${sgr('34')}dddd`], 14);
    expect(lines).toEqual(['aaaa bbbb ', 'cccc dddd']);
    expect(screen.lines[1].map((c) => c.attr)).toEqual([...Array(4).fill('<31>'), '', ...Array(4).fill('<34>')]);
    expect(screen.eraseAttrs).toEqual(['']);
  });

  it('puts a colour code that came after the spaces behind them', () => {
    const { screen, lines } = run([`aaaa bbbb cccc ${sgr('34')}dddd`], 14);
    expect(lines).toEqual(['aaaa bbbb ', 'cccc dddd']);
    expect(screen.lines[1].map((c) => c.attr)).toEqual([...Array(5).fill(''), ...Array(4).fill('<34>')]);
  });
});

describe('what does not take a cell is not counted (colours, bells, controls)', () => {
  it('leaves a line of 64 visible characters alone however many codes it holds', () => {
    const text = `${(sgr('1;31') + 'abcdefg ' + BEL + sgr('0') + '\u0001\u007f').repeat(8)}`;
    const { outs, lines } = run([text], 80);
    expect(text.length).toBeGreaterThan(150);
    expect(outs[0]).toBe(text);
    expect(lines).toHaveLength(1);
  });

  it('counts only the visible characters when it does have to wrap', () => {
    const word = `${sgr('36')}${BEL}wrapped${sgr('0')}`;
    expect(run([`1234567 ${word}`], 12).lines).toEqual(['1234567 ', 'wrapped']);
  });
});

describe('colours of a word that is moved (ANSI-01)', () => {
  it('keeps the colour on the moved word, erases without a colour, and leaves the colour state as it was', () => {
    const { screen, lines } = run([`one ${sgr('1;31')}redredredd`], 12);
    expect(lines).toEqual(['one ', 'redredredd']);
    expect(screen.lines[1].every((cell) => cell.attr === '<1;31>')).toBe(true);
    expect(screen.eraseAttrs).toEqual(['']);
    expect(screen.attr).toBe('<1;31>');
  });

  it('replays colour codes inside the word too', () => {
    const { screen, lines } = run([`ab xxxxx${sgr('32')}xxxxxx`], 12);
    expect(lines).toEqual(['ab ', 'xxxxxxxxxxx']);
    expect(screen.lines[1].map((c) => c.attr)).toEqual([...Array(5).fill(''), ...Array(6).fill('<32>')]);
  });

  it('takes a bare reset (no number) as a reset', () => {
    const { screen, lines } = run([`xx ${sgr('31')}ab${ESC}[mcdefghijklmnop`], 12);
    expect(lines).toEqual(['xx ', 'abcdefghijkl', 'mnop']);
    expect(screen.lines[1].map((c) => c.attr).slice(0, 4)).toEqual(['<31>', '<31>', '', '']);
  });

  it('does not ring the bell twice when a word holding a bell is moved', () => {
    const { out, lines } = run([`aa bbbb${BEL}bbbbb`], 10);
    expect(lines).toEqual(['aa ', 'bbbbbbbbb']);
    expect(out.split(BEL)).toHaveLength(2);
  });

  it('takes a reset with more codes as the new colour state', () => {
    const { screen } = run([`xx ${sgr('1')}${sgr('0;32')}aaaaaaaaa${sgr('0')}`], 10);
    expect(screen.lines[1].every((c) => c.attr === '<0;32>')).toBe(true);
  });

  it('keeps only the latest code once the codes since a reset pass the limit', () => {
    const codes = sgr('1').repeat(Math.ceil(MAX_STYLE / 4) + 10);
    const out = new WordWrapper().write(`${codes}ab cccccccc`, 10);
    const replayed = out.slice(out.indexOf('\r\n') + 2);
    expect(replayed.startsWith(sgr('1'))).toBe(true);
    expect(replayed.endsWith('cccccccc')).toBe(true);
    expect(replayed.length).toBeLessThan(codes.length / 2);
  });
});

describe('escape sequences that move the cursor and characters that are not measured (TERMW-02)', () => {
  const triggers: Array<[string, string]> = [
    ['a cursor position', `${ESC}[5;5H`],
    ['a backspace', '\b'],
    ['a tab', '\t'],
    ['a wide character', '\u4e2d'],
    ['an escape form that moves the cursor', `${ESC}c`],
  ];

  it.each(triggers)('%s mid-line: the rest of that line passes unchanged and the next line wraps', (_name, trigger) => {
    const wrapper = new WordWrapper();
    const first = `xx${trigger} ${'y'.repeat(30)} zz yy`;
    expect(wrapper.write(first, 20)).toBe(first);

    const next = wrapper.write('\r\naaaaaaaaa bbbbbbbbbbb', 20);
    const screen = new Screen(20);
    screen.feed(next);
    expect(screen.text().slice(-2)).toEqual(['aaaaaaaaa ', 'bbbbbbbbbbb']);
  });

  it('invalidate() does the same for a resize, a width change or a mode switch', () => {
    const wrapper = new WordWrapper();
    wrapper.write('aaaa bbbb', 20);
    wrapper.invalidate();
    expect(wrapper.write('cccc dddd eeee ffff gggg\r\n', 20)).toBe('cccc dddd eeee ffff gggg\r\n');
    expect(wrapper.write('aaaaaaaaa bbbbbbbbbbb', 20)).toContain(`${ESC}[11G`);
  });

  it('invalidate() lets go of spaces that were being held', () => {
    const wrapper = new WordWrapper();
    wrapper.write(`${'a'.repeat(10)}  `, 10);
    wrapper.invalidate();
    expect(wrapper.write('next', 10)).toBe('next');
  });

  it('treats a column beyond the new width (the terminal was narrowed) as unknown', () => {
    const wrapper = new WordWrapper();
    wrapper.write('x'.repeat(30), 40);
    expect(wrapper.write(' more more more', 20)).toBe(' more more more');
  });

  it('writes held spaces back, in order, before a sequence that moves the cursor', () => {
    const wrapper = new WordWrapper();
    expect(wrapper.write(`${'a'.repeat(10)}  ${ESC}[2K`, 10)).toBe(`${'a'.repeat(10)}  ${ESC}[2K`);
  });

  it('lets a character-set select and an OSC through without losing the column', () => {
    expect(run([`${ESC}(B${ESC}]0;t${BEL}aaaa bbbb cccc dddd`], 12).lines).toEqual(['aaaa bbbb ', 'cccc dddd']);
  });

  it('ends an unterminated OSC where the next escape starts, and a malformed CSI where it goes wrong', () => {
    expect(new WordWrapper().write(`${ESC}]0;title${sgr('31')}red`, 80)).toBe(`${ESC}]0;title${sgr('31')}red`);
    expect(new WordWrapper().write(`${ESC}[1\u0001ab`, 80)).toBe(`${ESC}[1\u0001ab`);
  });
});

describe('chunks cut at any byte (TERMW-03)', () => {
  const FIXTURE =
    `The ${sgr('1;31')}quick${sgr('0')} brown${BEL} fox ${ESC}]0;Title${BEL}jumps over the lazy dog and keeps running ` +
    `far past the edge of ${ESC}(Bthis narrow line, ${sgr('32')}right up to the very last column${sgr('0')}\r\n` +
    `${sgr('33')}supercalifragilisticexpialidocious${sgr('0')} is a long word that must move together\r\n` +
    `xxxxxxxxxx yyyyyyyyyy zzzzzzzz ${sgr('34')}ends in the last column${sgr('0')}\r\n`;
  const COLS = 30;
  const expected = new WordWrapper().write(FIXTURE, COLS);

  it('wraps the fixture at all (so the comparison below means something)', () => {
    expect(expected).not.toBe(FIXTURE);
    expect(expected).toContain(`${ESC}[K`);
  });

  it('gives the same joined output split at every position', () => {
    for (let k = 1; k < FIXTURE.length; k++) {
      const wrapper = new WordWrapper();
      const joined = wrapper.write(FIXTURE.slice(0, k), COLS) + wrapper.write(FIXTURE.slice(k), COLS);
      expect(joined).toBe(expected);
    }
  });

  it('gives the same joined output split in three pieces', () => {
    for (let a = 1; a < FIXTURE.length - 1; a += 3) {
      for (let b = a + 1; b < FIXTURE.length; b += 5) {
        const wrapper = new WordWrapper();
        const joined = wrapper.write(FIXTURE.slice(0, a), COLS) + wrapper.write(FIXTURE.slice(a, b), COLS) + wrapper.write(FIXTURE.slice(b), COLS);
        expect(joined).toBe(expected);
      }
    }
  });

  it('holds a short unfinished escape sequence for the next chunk', () => {
    const wrapper = new WordWrapper();
    expect(wrapper.write(`ab${ESC}`, 20)).toBe('ab');
    expect(wrapper.write('[3', 20)).toBe('');
    expect(wrapper.write('1mcd', 20)).toBe(`${sgr('31')}cd`);
  });

  it('holds an OSC that is cut right after its ESC, and finishes it with the next chunk', () => {
    const wrapper = new WordWrapper();
    expect(wrapper.write(`${ESC}]0;t${ESC}`, 20)).toBe('');
    expect(wrapper.write('\\ab', 20)).toBe(`${ESC}]0;t${ESC}\\ab`);
  });

  it('releases an escape sequence that never completes once it passes the cap, and stops counting the line', () => {
    const wrapper = new WordWrapper();
    const stuck = `ab${ESC}[${'1;'.repeat(MAX_PENDING_ESCAPE)}`;
    expect(wrapper.write(stuck, 20)).toBe(stuck);
    expect(wrapper.write('z'.repeat(100), 20)).toBe('z'.repeat(100));
  });
});

describe('limits and odd input', () => {
  it.each([0, 1, NaN, -5, Infinity])('passes the text unchanged when the column count is %p', (cols) => {
    const text = `${PARAGRAPH}\r\n`;
    expect(new WordWrapper().write(text, cols)).toBe(text);
  });

  it('wraps again once a usable column count comes back', () => {
    const wrapper = new WordWrapper();
    wrapper.write('abc', 0);
    expect(wrapper.write('\r\naaaaaaaaa bbbbbbbbbbb', 20)).toContain(`${ESC}[11G`);
  });

  it('breaks a word that is too long to replay where xterm would, with no move', () => {
    const noisy = ('x' + sgr('1;31;42;4;7').repeat(6)).repeat(17);
    expect(noisy.length).toBeGreaterThan(MAX_WORD_REPLAY);
    const { out, lines } = run([`ab ${noisy}y`], 20);
    expect(lines).toEqual([`ab ${'x'.repeat(17)}`, 'y']);
    expect(out).not.toContain(`${ESC}[K`);
  });

  it('handles one 200,000 character chunk in a single pass and never cuts a word', () => {
    const { lines } = run(['words '.repeat(33334)], 80);
    const words = lines
      .join(' ')
      .split(/\s+/)
      .filter((w) => w);
    expect(words).toHaveLength(33334);
    expect(words.every((w) => w === 'words')).toBe(true);
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(80);
  });
});
