// apps/game-client/src/components/MapTutorialCard.tsx
//
// Shown the first time a map with tangled exits is on screen: what to do about the chips. The window puts it away, for good, when the player
// presses the button or clicks a room, and the gear can bring it back.

import React from 'react';
import styles from '../styles/WorldMapWindow.module.scss';

const MapTutorialCard: React.FC<{ onDone: () => void }> = ({ onDone }) => (
  <div className={styles.tutorial} data-ui role="note" aria-label="About tangled exits">
    <p>
      Some exits here do not lead straight on: they carry a small round or square mark. <strong>Click a room</strong> to see where each of its
      exits leads.
    </p>
    <button type="button" className={styles.addButton} onClick={onDone}>
      Got it
    </button>
  </div>
);

export default MapTutorialCard;
