// apps/game-client/src/components/gamePanels/PanelFrame.tsx
//
// One of the player's panels, floating in the page: no backdrop, not closed by Escape, and it does not take the keyboard
// from the game's command input.
import React from 'react';
import styles from '../../styles/GamePanels.module.scss';
import { useFloatingPanel } from '../../hooks/useFloatingPanel';
import { useWindowLayer } from '../../hooks/useWindowLayer';
import { panelGeometryKey } from '../../features/gamePanels/panelStore';
import { keepGameFocus, returnGameFocus } from './panelFocus';
import PanelChrome from './PanelChrome';
import type { PanelChromeProps } from './PanelChrome';

const WIDTH = 280;
const HEIGHT = 320;
const STEP = 28;
const LIMITS = { minWidth: 200, minHeight: 120 };

const ignoreEscape = (): void => undefined;

export type PanelFrameProps = Omit<PanelChromeProps, 'onHeaderPointerDown' | 'onReturn'> & {
  panelId: string;
  /** Where a panel opens when it has no saved place: each one a step further from the corner. */
  index: number;
};

export const PanelFrame: React.FC<PanelFrameProps> = ({ panelId, index, ...chrome }) => {
  const [initial] = React.useState(() => ({
    width: WIDTH,
    height: HEIGHT,
    x: window.innerWidth - WIDTH - 16 - index * STEP,
    y: 64 + index * STEP,
  }));
  const floating = useFloatingPanel({ storageKey: panelGeometryKey(panelId), initial, limits: LIMITS });
  const layer = useWindowLayer({ open: true, onEscape: ignoreEscape, escape: false });
  const { x, y, width, height } = floating.geometry;

  return (
    <section
      className={styles.panel}
      aria-label={chrome.title}
      data-ui
      onPointerDownCapture={layer.bringToFront}
      onMouseDown={keepGameFocus}
      onChange={returnGameFocus}
      onSubmit={returnGameFocus}
      style={{ left: x, top: y, width, height, zIndex: layer.zIndex }}
    >
      <PanelChrome {...chrome} onHeaderPointerDown={floating.onHeaderPointerDown} />
      <div className={styles.resize} data-testid="panel-resize" onPointerDown={floating.onResizePointerDown} />
    </section>
  );
};

export default PanelFrame;
