// apps/game-client/src/components/quest/RunTab.tsx
//
// The Run tab: what the bot is doing now, the quest in hand, the wait for the next quest and the session counters. It only reads the
// status store; it sends nothing (opening the window is not a command, E1).

import React from 'react';
import { fmtMs, fmtN } from '../../features/questing/questText';
import { asOf, type QuestStatus } from '../../features/questing/questStatus';
import { countdownText, stateText } from '../../features/questing/questWindowModel';
import styles from '../../styles/QuestWindow.module.scss';

export interface RunTabProps {
  status: QuestStatus;
  /** The clock, passed in so the countdown is the window's one tick. */
  now: number;
}

export const RunTab: React.FC<RunTabProps> = ({ status, now }) => {
  const waiting = status.running && status.nextQuestAt !== null && status.nextQuestAt > now;
  const quest = status.item
    ? `${status.item}${status.area ? ` in ${status.area}` : ''}${status.room ? `, ${status.room}` : ''}`
    : 'none';
  return (
    <div>
      <dl className={styles.grid} aria-label="Quest status">
        <dt>State</dt>
        <dd>{stateText(status.state, status.running)}</dd>
        <dt>Quest</dt>
        <dd>{quest}</dd>
        <dt>Attempt</dt>
        <dd>{status.attempt > 0 ? status.attempt : '—'}</dd>
        <dt>Next quest</dt>
        <dd>
          {countdownText(status.nextQuestAt, now)}
          {waiting ? ' (waiting on the cooldown)' : ''}
        </dd>
      </dl>
      <div className={styles.sectionTitle}>This session</div>
      <dl className={styles.grid} aria-label="Session">
        <dt>Quests</dt>
        <dd>{fmtN(status.sessionQuests)}</dd>
        <dt>Quest points</dt>
        <dd>{fmtN(status.sessionQp)}</dd>
        <dt>Gold earned</dt>
        <dd>{fmtN(status.sessionGold)}</dd>
        <dt>Quest points an hour</dt>
        <dd>{status.sessionQpPerHour === null ? '—' : fmtN(status.sessionQpPerHour)}</dd>
        <dt>Running for</dt>
        <dd>{status.sessionStartedAt > 0 ? fmtMs(now - status.sessionStartedAt) : '—'}</dd>
        <dt>Gold on hand</dt>
        <dd>
          {fmtN(status.gold)} ({asOf(status.goldAt, now)})
        </dd>
        <dt>Quest points on hand</dt>
        <dd>
          {fmtN(status.qp)} ({asOf(status.qpAt, now)})
        </dd>
      </dl>
    </div>
  );
};

export default RunTab;
