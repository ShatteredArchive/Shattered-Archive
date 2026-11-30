import { displayText } from './roomText';

const E = '\u001b';

describe('displayText', () => {
  it('rejoins a colour code cut by a line wrap and keeps the others', () => {
    expect(displayText(`${E}[0;\n36mGate${E}[0m`, false)).toBe(`${E}[0;36mGate${E}[0m`);
  });

  it('drops what the converter cannot show: commands, bells, carriage returns and trailing breaks', () => {
    expect(displayText(`${E}]0;title\u0007Go\u0007ne\r\n\n`, false)).toBe('Gone');
    expect(displayText(`${E}]8;;x${E}\\Link`, false)).toBe('Link');
  });

  it('single-spaces recorded text whose every line break is doubled, keeping paragraph breaks', () => {
    expect(displayText('one\n\ntwo\n\n\r\n\nthree\n\n\r\n', true)).toBe('one\ntwo\n\nthree');
  });

  it('leaves recorded text with single breaks, and any text from elsewhere, as it is', () => {
    expect(displayText('one\ntwo\n\nthree', true)).toBe('one\ntwo\n\nthree');
    expect(displayText('one\n\ntwo', false)).toBe('one\n\ntwo');
  });
});
