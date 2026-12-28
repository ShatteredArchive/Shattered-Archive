// apps/game-client/src/components/quest/StatsTab.tsx
//
// The Stats tab: the saved totals, the same figures `pq stats` prints (the saved records are account-wide in the browser, not per
// character). Reset clears them and sits behind a question.

import React, { useCallback, useEffect, useState } from 'react';
import {
  loadAllAreaStats,
  loadAllTime,
  resetStats,
  type AllTimeRecord,
  type AreaRecord,
} from '../../features/plugins/core-plugins/questbot-stats-idb';
import { fmtMs, fmtN, qph } from '../../features/questing/questText';
import styles from '../../styles/QuestWindow.module.scss';

type Loaded = { allTime: AllTimeRecord; areas: AreaRecord[] };

export const StatsTab: React.FC = () => {
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    try {
      const [allTime, areas] = await Promise.all([loadAllTime(), loadAllAreaStats()]);
      setData({ allTime, areas });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the saved records are read once when the tab opens
    void load();
  }, [load]);

  const reset = async () => {
    setConfirming(false);
    try {
      await resetStats();
    } catch {
      setFailed(true);
      return;
    }
    await load();
  };

  if (failed) return <div className={styles.empty}>The saved statistics could not be read in this browser.</div>;
  if (!data) return <div className={styles.empty}>Loading…</div>;
  const { allTime, areas } = data;

  return (
    <div>
      {allTime.questCount === 0 ? (
        <div className={styles.empty}>No quests are saved yet.</div>
      ) : (
        <dl className={styles.grid} aria-label="All time">
          <dt>Quests</dt>
          <dd>{fmtN(allTime.questCount)}</dd>
          <dt>Quest points</dt>
          <dd>{fmtN(allTime.totalQp)}</dd>
          <dt>Gold earned</dt>
          <dd>{fmtN(allTime.totalGold)}</dd>
          <dt>Time on quests</dt>
          <dd>{fmtMs(allTime.totalQuestMs)}</dd>
          <dt>Quest points an hour</dt>
          <dd>{qph(allTime.cycleQp, allTime.totalCycleMs)}</dd>
          <dt>Sessions</dt>
          <dd>{fmtN(allTime.sessionCount)}</dd>
        </dl>
      )}
      {areas.length > 0 ? (
        <>
          <div className={styles.sectionTitle}>By area</div>
          <dl className={styles.grid} aria-label="By area">
            {areas.slice(0, 12).map((a) => (
              <React.Fragment key={a.name}>
                <dt>{a.name}</dt>
                <dd>
                  {fmtN(a.questCount)} quests, {fmtN(a.totalQp)} QP
                </dd>
              </React.Fragment>
            ))}
          </dl>
        </>
      ) : null}
      <div style={{ marginTop: 12 }}>
        {confirming ? (
          <>
            <span className={styles.desc}>Clear every saved figure? </span>
            <button type="button" className={styles.primaryButton} onClick={() => void reset()}>
              Yes, clear them
            </button>{' '}
            <button type="button" className={styles.secondaryButton} onClick={() => setConfirming(false)}>
              Keep them
            </button>
          </>
        ) : (
          <button type="button" className={styles.secondaryButton} onClick={() => setConfirming(true)}>
            Reset statistics…
          </button>
        )}
      </div>
    </div>
  );
};

export default StatsTab;
