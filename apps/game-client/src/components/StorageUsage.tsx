// apps/game-client/src/components/StorageUsage.tsx
// "Stored here: 12 KB in 3 sessions. This browser has used 5 MB of about 100 MB for this site." Shared by the windows that
// list the player's stored files; the browser part is left out when the browser gives no estimate.
import React from 'react';
import styles from '../styles/StoredItemList.module.scss';
import { formatBytes } from '../features/storedFiles/storedFilesFormat';
import type { StorageEstimateInfo } from '../features/storedFiles/storageEstimate';

export interface StorageUsageProps {
  totalBytes: number;
  count: number;
  /** What is counted, singular and plural: `['session', 'sessions']`. */
  noun: readonly [string, string];
  estimate?: StorageEstimateInfo;
}

export const StorageUsage: React.FC<StorageUsageProps> = ({ totalBytes, count, noun, estimate }) => (
  <div className={styles.usage}>
    Stored here: {formatBytes(totalBytes)} in {count} {count === 1 ? noun[0] : noun[1]}.
    {estimate && (
      <>
        {' '}
        This browser has used {formatBytes(estimate.usage)} of about {formatBytes(estimate.quota)} for this site.
      </>
    )}
  </div>
);

export default StorageUsage;
