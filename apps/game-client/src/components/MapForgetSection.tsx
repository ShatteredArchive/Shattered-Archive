// apps/game-client/src/components/MapForgetSection.tsx
//
// "Forget what the map learned" in the map window's gear popover: throws away what the page worked out for this world while the player walked
// (links the map did not have, other exit lists and descriptions rooms showed), so the position finder starts again from the published map.
// Visits and the player's own rooms are not touched. Asks once, inline like the cloud backup's Erase; closing the popover (Escape) cancels.

import React from 'react';
import styles from '../styles/WorldMapWindow.module.scss';
import { sharedWorldMapSession } from '../features/worldmap/useWorldMap';
import type { WorldMapSession } from '../features/worldmap/session';

export interface MapForgetSectionProps {
  /** Tests give their own; the page uses the shared session of the shown world. */
  session?: WorldMapSession;
}

const MapForgetSection: React.FC<MapForgetSectionProps> = ({ session }) => {
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState<string | null>(null);

  const forget = async (): Promise<void> => {
    setBusy(true);
    setConfirming(false);
    try {
      await (session ?? sharedWorldMapSession()).forget();
      setDone('Forgotten. The map now finds your position from the published map alone.');
    } catch {
      setDone('Could not forget what the map learned.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.backup}>
      {confirming ? (
        <>
          <p className={styles.backupNote}>
            Forget the links and the exit lists and descriptions this world learned from your walking? Your visited
            rooms and the rooms you added stay.
          </p>
          <button type="button" className={styles.menuAction} disabled={busy} onClick={() => void forget()}>
            Yes, forget them
          </button>
          <button type="button" className={styles.menuAction} disabled={busy} onClick={() => setConfirming(false)}>
            Keep them
          </button>
        </>
      ) : (
        <button
          type="button"
          className={styles.menuAction}
          disabled={busy}
          onClick={() => {
            setDone(null);
            setConfirming(true);
          }}
        >
          Forget what the map learned…
        </button>
      )}
      {done !== null && (
        <p className={styles.backupResult} aria-live="polite" data-testid="map-forget-result">
          {done}
        </p>
      )}
    </div>
  );
};

export default MapForgetSection;
