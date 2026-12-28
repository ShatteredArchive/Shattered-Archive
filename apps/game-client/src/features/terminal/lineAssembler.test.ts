import { cleanLine, createLineAssembler } from './lineAssembler';

describe('createLineAssembler', () => {
  it('returns a line only once its newline has arrived', () => {
    const lines = createLineAssembler();

    expect(lines.push('You are car')).toEqual([]);
    expect(lines.unfinished()).toBe('You are car');
    expect(lines.push('rying:\n\r     Nothing.\n\r<prompt> ')).toEqual(['You are carrying:', '     Nothing.']);
    expect(lines.unfinished()).toBe('<prompt> ');
  });

  it('joins a colour code and a title sequence split across chunks before stripping them', () => {
    const lines = createLineAssembler();

    lines.push('\u001b[1;3');
    lines.push('1mred\u001b[0m \u001b]0;Ti');
    expect(lines.push('tle\u0007there\u0007\n')).toEqual(['red there']);
  });

  it('drops an over-long line whole and resumes at the next one', () => {
    const lines = createLineAssembler(8);

    expect(lines.push('123456789')).toEqual([]);
    expect(lines.unfinished()).toBe('');
    expect(lines.push('tail')).toEqual([]);
    expect(lines.push(' end\nnext\n')).toEqual(['next']);
  });

  it('forgets the unfinished text on reset', () => {
    const lines = createLineAssembler(4);
    lines.push('123456');
    lines.reset();

    expect(lines.push('ab\n')).toEqual(['ab']);
  });
});

describe('cleanLine', () => {
  it('keeps plain text and parentheses', () => {
    expect(cleanLine('( 2) (Glowing) a ring (old)\r')).toBe('( 2) (Glowing) a ring (old)');
  });
});
