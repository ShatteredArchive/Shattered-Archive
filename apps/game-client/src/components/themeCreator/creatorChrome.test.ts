import { contrastRatio } from '../../features/hudLayout/themeContrast';
import { isValidTokenValue } from '../../features/hudLayout/themeEditorModel';
import { UI_TOKENS } from '../../features/hudLayout/themeTokens';
import { CREATOR_CHROME, CREATOR_CHROME_STYLE } from './creatorChrome';

describe('the Theme Creator chrome', () => {
  it('sets exactly the ui tokens of themeTokens.json, each in the form its kind takes', () => {
    expect(Object.keys(CREATOR_CHROME).sort()).toEqual(UI_TOKENS.map((t) => t.name).sort());
    for (const token of UI_TOKENS) {
      const kind = token.kind === 'rgb' ? 'triplet' : token.kind === 'scheme' ? 'scheme' : 'hex';
      expect([token.name, isValidTokenValue(kind, CREATOR_CHROME[token.name])]).toEqual([token.name, true]);
    }
  });

  it('keeps text readable on every surface of the window, whatever theme is being edited', () => {
    for (const surface of ['bg', 'surface1', 'surface2', 'surface3']) {
      for (const text of ['text', 'textMuted', 'textDim', 'accent', 'danger', 'ok', 'warn']) {
        expect([`${text} on ${surface}`, contrastRatio(CREATOR_CHROME[text], CREATOR_CHROME[surface]) >= 4.5]).toEqual([`${text} on ${surface}`, true]);
      }
    }
    expect(contrastRatio(CREATOR_CHROME.textInverse, CREATOR_CHROME.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it('is offered as inline custom properties named --sa-ui-<token>', () => {
    const style = CREATOR_CHROME_STYLE as Record<string, string>;
    expect(style['--sa-ui-bg']).toBe('#101010');
    expect(style['--sa-ui-scheme']).toBe('dark');
    expect(Object.keys(style)).toHaveLength(UI_TOKENS.length);
  });
});
