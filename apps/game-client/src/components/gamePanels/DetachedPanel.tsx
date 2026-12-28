// apps/game-client/src/components/gamePanels/DetachedPanel.tsx
//
// A panel drawn into its own browser window. Typing there does not reach the game, and Escape is left to that window.
import React from 'react';
import { createPortal } from 'react-dom';
import styles from '../../styles/GamePanels.module.scss';
import PanelChrome from './PanelChrome';
import type { PanelChromeProps } from './PanelChrome';

export type DetachedPanelProps = Omit<PanelChromeProps, 'onHeaderPointerDown' | 'onDetach'> & {
  target: Window;
};

export const DetachedPanel: React.FC<DetachedPanelProps> = ({ target, ...chrome }) =>
  createPortal(
    <section className={`${styles.panel} ${styles.detached}`} aria-label={chrome.title}>
      <PanelChrome {...chrome} />
    </section>,
    target.document.body,
  );

export default DetachedPanel;
