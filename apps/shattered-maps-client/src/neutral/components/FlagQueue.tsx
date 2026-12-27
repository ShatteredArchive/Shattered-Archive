import { useState } from 'react';
import { FLAG_NOTE_MAX, type Flag } from '../service/serviceClient';
import { describeTarget } from '../service/flagTargets';
import { useService } from '../service/serviceState';
import { useNeutral } from '../state';
import styles from '../../styles/FlagQueue.module.scss';

/**
 * The flags for review. A builder (or higher) sees the open queue, can go to what a flag points at, and closes a flag as resolved or
 * dismissed with a note. A trusted account sees its own flags and what became of them. Shown to anyone who may flag.
 */

const day = (iso: string): string => iso.slice(0, 10);

function Item({ flag, canClose }: { flag: Flag; canClose: boolean }) {
  const service = useService()!;
  const { state, dispatch } = useNeutral();
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const where = describeTarget(state.audited, flag.target);

  const goTo =
    where === null
      ? undefined
      : (): void => {
          dispatch({ type: 'focus', focus: { level: 'room', id: where.roomId } });
          dispatch({ type: 'select', selected: { kind: flag.target.kind, id: flag.target.id } });
        };

  const close = async (status: 'resolved' | 'dismissed'): Promise<void> => {
    setBusy(true);
    setProblem(null);
    const refusal = await service.closeFlag(flag.id, status, note.trim());
    setBusy(false);
    if (refusal !== null) setProblem(refusal);
  };

  return (
    <li className={styles.flag} data-status={flag.status}>
      <div className={styles.where}>
        <strong>{where === null ? 'No longer in the map' : where.label}</strong>
        <span className={styles.status}>{flag.status}</span>
        <span className={styles.meta}>
          {flag.mine ? 'you' : flag.by}, {day(flag.at)}
        </span>
      </div>
      <p className={styles.text}>{flag.note}</p>
      {flag.resolution && (
        <p className={styles.resolution}>
          {flag.status === 'resolved' ? 'Resolved' : 'Dismissed'} by {flag.resolution.by}, {day(flag.resolution.at)}
          {flag.resolution.note ? `: ${flag.resolution.note}` : ''}
        </p>
      )}
      {canClose && flag.status === 'open' && (
        <>
          <div className={styles.close}>
            <button type="button" disabled={goTo === undefined} onClick={goTo}>
              Go to it
            </button>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={FLAG_NOTE_MAX} placeholder="Note (optional)" aria-label={`Note for the flag on ${where?.label ?? 'a place that is gone'}`} />
            <button type="button" disabled={busy} onClick={() => void close('resolved')}>
              Resolved
            </button>
            <button type="button" disabled={busy} onClick={() => void close('dismissed')}>
              Dismiss
            </button>
          </div>
          {problem !== null && (
            <p className={styles.problem} role="alert">
              {problem}
            </p>
          )}
        </>
      )}
    </li>
  );
}

export default function FlagQueue() {
  const service = useService();
  if (!service || !(service.who.can.flag || service.who.can.reviewFlags)) return null;
  const { flags, refreshFlags } = service;
  const reviewer = service.who.can.reviewFlags;

  return (
    <section className={styles.panel} aria-label={reviewer ? 'Review queue' : 'Your flags'}>
      <div className={styles.head}>
        <h3>{reviewer ? 'Review queue' : 'Your flags'}</h3>
        <button type="button" onClick={() => void refreshFlags()}>
          Refresh
        </button>
      </div>
      {flags.error !== null && (
        <p className={styles.problem} role="alert">
          {flags.error}
        </p>
      )}
      {flags.loaded && flags.error === null && flags.items.length === 0 && <p className={styles.dim}>{reviewer ? 'No flags are waiting.' : 'You have not flagged anything.'}</p>}
      {!flags.loaded && flags.error === null && <p className={styles.dim}>Loading…</p>}
      {flags.items.length > 0 && (
        <ul className={styles.list}>
          {flags.items.map((flag) => (
            <Item key={flag.id} flag={flag} canClose={reviewer} />
          ))}
        </ul>
      )}
    </section>
  );
}
