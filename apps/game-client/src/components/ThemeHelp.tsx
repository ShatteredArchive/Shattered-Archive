// apps/game-client/src/components/ThemeHelp.tsx
//
// The Theme picker's help: what a theme changes and what it leaves alone. It replaces the picker in Graphics, Layout while the blue (i) is on.
// Production feature, like the picker. The player-facing page is docs/game/themes.md; the developer side is docs/themes/.
import React from 'react';
import styles from '../styles/HelpInfo.module.scss';

export interface ThemeHelpProps {
  onBack: () => void;
}

const ThemeHelp: React.FC<ThemeHelpProps> = ({ onBack }) => (
  <article className={styles.help} aria-label="Themes help">
    <button type="button" className={styles.helpBack} onClick={onBack}>
      ← Back to layout settings
    </button>
    <h3>About themes</h3>
    <p>
      A theme recolours the whole client: the menu bar, the side panels, the windows you open from the menus and the
      frame around the terminal. The change applies at once and is remembered in this browser.
    </p>
    <ul>
      <li>Themes are in two lists side by side, Light themes and Dark themes. The list your current theme is in is highlighted.</li>
      <li>The terminal stays black with light text in every theme.</li>
      <li>
        Text the game colours keeps the colours the game sends, so on a light theme some of it is paler than the page.
      </li>
    </ul>
  </article>
);

export default ThemeHelp;
