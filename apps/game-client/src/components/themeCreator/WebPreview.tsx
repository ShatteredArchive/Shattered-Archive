import React, { useMemo } from 'react';
import { customThemeVariables } from '../../features/hudLayout/customThemeSkin';
import type { ThemePalette } from '../../features/hudLayout/themePalettes';
import styles from '../../styles/ThemePreview.module.scss';

export interface WebPreviewProps {
  palette: ThemePalette;
  /** Names the preview for a screen reader and the caption, e.g. the theme's name. */
  label: string;
}

/**
 * A miniature of the game client drawn with a draft palette. The palette's variables go on THIS element as inline custom properties, and
 * every colour below reads them, so only the miniature changes: the page keeps the theme that is applied (nothing here touches the document
 * element, the custom theme style or the stored theme). The pieces are fixed markup, not live components, because the real ones need a game
 * connection; the shapes (menu bar, HUD panels, terminal, modal with its controls, the four states) are the ones the themes are judged on.
 */
export const WebPreview: React.FC<WebPreviewProps> = ({ palette, label }) => {
  const style = useMemo(() => {
    const vars = Object.fromEntries(customThemeVariables(palette)) as Record<string, string>;
    return { ...vars, colorScheme: palette.ui.scheme } as React.CSSProperties;
  }, [palette]);

  return (
    <div className={styles.web} style={style} role="img" aria-label={`Game client preview: ${label}`} data-preview="web">
      <div className={styles.webMenu}>
        <span>File</span>
        <span className={styles.webMenuOpen}>Game</span>
        <span>Plugins</span>
        <span>Help</span>
        <div className={styles.webSubmenu}>
          <div>Settings</div>
          <div className={styles.webSubmenuHot}>Theme Creator…</div>
        </div>
      </div>
      <div className={styles.webBody}>
        <div className={styles.webTerminal}>
          <div>You are standing in a quiet square.</div>
          <div className={styles.webTermGreen}>A fountain trickles in the middle.</div>
          <div className={styles.webTermRed}>A rat bites you!</div>
          <div>&gt; look</div>
        </div>
        <div className={styles.webSide}>
          <div className={styles.hudPanel}>
            <div className={styles.hudTitle}>Vitals</div>
            <div className={styles.bar}>
              <span className={styles.barHp} />
            </div>
            <div className={styles.bar}>
              <span className={styles.barMana} />
            </div>
            <div className={styles.hudWarn}>Hungry</div>
            <div className={styles.hudCrit}>Poisoned</div>
          </div>
          <div className={styles.hudPanel}>
            <div className={styles.hudTitle}>Chat</div>
            <div className={styles.chatLine}>Mira: hello there</div>
          </div>
        </div>
      </div>
      <div className={styles.webModal}>
        <div className={styles.webModalHeader}>Settings</div>
        <div className={styles.webModalBody}>
          <div className={styles.controls}>
            <span className={styles.btnPrimary}>Save</span>
            <span className={styles.btn}>Cancel</span>
            <span className={styles.input}>Search…</span>
            <span className={styles.select}>Theme ▾</span>
            <span className={styles.check}>
              <i /> Enabled
            </span>
          </div>
          <div className={styles.states}>
            <span className={styles.stAccent}>Accent</span>
            <span className={styles.stOk}>Success</span>
            <span className={styles.stWarn}>Warning</span>
            <span className={styles.stDanger}>Danger</span>
          </div>
          <div className={styles.listBox}>
            <div className={styles.rowSelected}>Selected row</div>
            <div className={styles.row}>Row</div>
            <div className={styles.rowAlt}>Table row</div>
            <div className={styles.row}>Row</div>
            <div className={styles.row}>Row</div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default WebPreview;
