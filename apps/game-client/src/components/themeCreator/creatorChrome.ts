import type React from 'react';

/**
 * The Theme Creator window keeps its own fixed colours. It edits the theme that is applied to the whole page, and a colour typed into it
 * (a dark page colour with dark text, say) would otherwise make the labels of the editor itself unreadable. These are the Default dark
 * values, set on the window as inline custom properties so everything inside it (the picker, the buttons, the fields) reads them, and the
 * page keeps showing the edited theme. One value per ui token: creatorChrome.test.ts fails when themeTokens.json gains a token this misses.
 */
export const CREATOR_CHROME: Record<string, string> = {
  bg: '#101010',
  surface1: '#181818',
  surface2: '#222222',
  surface3: '#333333',
  strong: '#777777',
  text: '#cccccc',
  textMuted: '#b4b4b4',
  textDim: '#a4a4a4',
  textInverse: '#101010',
  borderSubtle: '#2a2a2a',
  border: '#3a3a3a',
  borderStrong: '#555555',
  accent: '#4caf50',
  danger: '#f08a8a',
  ok: '#7bc67e',
  warn: '#e0b341',
  'shade-rgb': '0 0 0',
  'tint-rgb': '255 255 255',
  'accent-rgb': '76 175 80',
  scheme: 'dark',
};

/** The same values as the inline style object React takes (custom properties are not in CSSProperties, hence the cast). */
export const CREATOR_CHROME_STYLE = Object.fromEntries(Object.entries(CREATOR_CHROME).map(([name, value]) => [`--sa-ui-${name}`, value])) as React.CSSProperties;
