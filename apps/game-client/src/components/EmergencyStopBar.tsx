// apps/game-client/src/components/EmergencyStopBar.tsx
import React from 'react';
import styles from '../styles/EmergencyStopBar.module.scss';
import {
  isEmergencyStopHeld,
  releaseEmergencyStop,
  subscribeEmergencyStop,
} from '../features/emergencyStop/emergencyStop';

/** Shown while the player's emergency stop holds. The Resume button is the only way to lift it; it restarts nothing. */
export const EmergencyStopBar: React.FC = () => {
  const held = React.useSyncExternalStore(subscribeEmergencyStop, isEmergencyStopHeld);
  if (!held) return null;

  return (
    <div className={styles.bar} role="status">
      <span className={styles.text}>Automation stopped. Triggers and timers still run.</span>
      <button
        type="button"
        className={styles.resume}
        onMouseDown={(e) => e.preventDefault()} // the command input keeps the focus
        onClick={releaseEmergencyStop}
      >
        Resume automation
      </button>
    </div>
  );
};

export default EmergencyStopBar;
