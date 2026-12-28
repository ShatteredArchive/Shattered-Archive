import { useState } from 'react';
import { FLAG_NOTE_MAX } from '../service/serviceClient';
import { describeTarget } from '../service/flagTargets';
import { useService } from '../service/serviceState';
import { useNeutral } from '../state';
import styles from '../../styles/FlagPanel.module.scss';

/**
 * Flag what looks wrong for a builder to look at: the selected room or exit, with a short note. Shown to accounts that may flag; the server
 * decides (and counts: a trusted account has a small number of open flags), and says why in its own words when it refuses.
 */

export default function FlagPanel() {
  const service = useService();
  const { state } = useNeutral();
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!service || !service.who.can.flag) return null;

  const target = state.selected !== null && state.view === 'audited' ? { kind: state.selected.kind, id: state.selected.id } : null;
  const where = target === null ? null : describeTarget(state.audited, target);
  const text = note.trim();

  // only a flag that has a target, a place in the map and words can be sent; until then there is nothing to press
  const send =
    target !== null && where !== null && text !== ''
      ? async (): Promise<void> => {
          setBusy(true);
          setProblem(null);
          const refusal = await service.raiseFlag(target, text);
          setBusy(false);
          if (refusal === null) setNote('');
          else setProblem(refusal);
        }
      : undefined;

  return (
    <section className={styles.panel} aria-label="Flag for review">
      <h3>Flag for review</h3>
      <p className={styles.target}>
        {where === null
          ? state.view === 'audited'
            ? 'Select a room or one of its exits to flag it.'
            : 'Switch to the audited map to flag something in it.'
          : `Flagging: ${where.label}`}
      </p>
      <label className={styles.field}>
        What looks wrong
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={FLAG_NOTE_MAX} disabled={where === null} />
        <span className={styles.count}>
          {note.length}/{FLAG_NOTE_MAX}
        </span>
      </label>
      <button
        type="button"
        disabled={send === undefined || busy}
        title={where === null ? 'Select a room or an exit first.' : text === '' ? 'Say what looks wrong in a few words.' : undefined}
        onClick={send === undefined ? undefined : () => void send()}
      >
        {busy ? 'Flagging…' : 'Flag for review'}
      </button>
      {problem !== null && (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
