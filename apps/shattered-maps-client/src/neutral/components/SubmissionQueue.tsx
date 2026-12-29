import { useCallback, useEffect, useMemo, useState } from 'react';
import { buildIndex, portalKey, roomKey, routeKey, submissionKeys, type SubmissionEdits } from '@shatteredarchive/shattered-maps-core';
import type { PendingSubmission, SubmissionQueueData } from '../service/serviceClient';
import { useService } from '../service/serviceState';
import { submissionHints } from '../service/submissionHints';
import { useNeutral } from '../state';
import styles from '../../styles/SubmissionQueue.module.scss';

/**
 * Player submissions for a builder to review: every text the player sent, where each thing sits in the map, what a correction would change, and
 * the choice of what to take. Accepting goes into the saved map at once (publishing stays its own step); rejecting needs a reason the sender sees.
 * Shown only where the server takes submissions.
 */

const day = (iso: string): string => iso.slice(0, 10);

function Item({ entry, queue, onDone }: { entry: PendingSubmission; queue: SubmissionQueueData; onDone: () => void }) {
  const service = useService()!;
  const { state, dispatch } = useNeutral();
  const { submission } = entry;
  const index = useMemo(() => buildIndex(state.audited), [state.audited]);
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [edits, setEdits] = useState<SubmissionEdits>({});
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const sent = new Map(submission.rooms.map((r) => [r.id, r.title]));
  const title = (id: string): string => index.rooms.get(id)?.room.title ?? sent.get(id) ?? `a room not in the map (${id})`;
  const accept = submissionKeys(submission).filter((key) => !skipped.has(key));
  const blocked = service.dirty ? 'Save or discard your own changes first: accepting loads the new saved map.' : null;

  const edit = (key: string, field: string, value: string): void => setEdits((was) => ({ ...was, [key]: { ...was[key], [field]: value } }));
  const value = (key: string, field: 'title' | 'description' | 'sector' | 'command' | 'to' | 'name', original: string): string => edits[key]?.[field] ?? original;

  const show = (roomId: string): void => {
    dispatch({ type: 'focus', focus: { level: 'room', id: roomId } });
    dispatch({ type: 'select', selected: { kind: 'room', id: roomId } });
  };
  const showButton = (roomId: string | undefined, label: string) =>
    roomId !== undefined && index.rooms.has(roomId) ? (
      <button type="button" onClick={() => show(roomId)}>
        {label}
      </button>
    ) : null;

  const take = (key: string, label: string) => (
    <label className={styles.take}>
      <input
        type="checkbox"
        checked={!skipped.has(key)}
        onChange={() =>
          setSkipped((was) => {
            const next = new Set(was);
            if (!next.delete(key)) next.add(key);
            return next;
          })
        }
      />
      <strong>{label}</strong>
    </label>
  );

  const decide = async (keys: string[]): Promise<void> => {
    if (keys.length === 0 && reason.trim() === '') {
      setProblem('Say why it is rejected: the sender sees it.');
      return;
    }
    setBusy(true);
    setProblem(null);
    const refusal = await service.decideSubmission(entry.id, { baseRevision: service.revision, accept: keys, edits: keys.length === 0 ? {} : edits, reason: reason.trim() });
    setBusy(false);
    if (refusal !== null) setProblem(refusal);
    else onDone();
  };

  return (
    <li className={styles.item}>
      <p className={styles.meta}>
        From sender {entry.submitter}, {day(entry.createdAt)}
      </p>
      {submissionHints(submission).map((hint) => (
        <p key={hint} className={styles.hint}>
          {hint}
        </p>
      ))}

      {submission.rooms.map((room) => {
        const key = roomKey(room.id);
        const published = index.rooms.get(room.id);
        const exits = Object.entries(room.exits);
        const neighbour = exits.map(([, to]) => to).find((to): to is string => to !== null && to !== undefined && index.rooms.has(to));
        return (
          <fieldset key={key} className={styles.part}>
            <legend>{take(key, 'Room')}</legend>
            {published ? (
              <p className={styles.dim}>Already published as “{published.room.title}”. Its text stays; only exits the map does not know are filled.</p>
            ) : null}
            <label>
              Title
              <input value={value(key, 'title', room.title)} onChange={(e) => edit(key, 'title', e.target.value)} />
            </label>
            <label>
              Terrain
              <input value={value(key, 'sector', room.sector ?? '')} onChange={(e) => edit(key, 'sector', e.target.value)} />
            </label>
            <label>
              Description
              <textarea rows={3} value={value(key, 'description', room.description ?? '')} onChange={(e) => edit(key, 'description', e.target.value)} />
            </label>
            <p className={styles.dim}>
              {room.place.continent} / {room.place.area} / {room.place.subzone}
            </p>
            <ul className={styles.plain}>
              {exits.map(([dir, to]) => (
                <li key={dir}>
                  {dir} → {to === null || to === undefined ? 'not known' : title(to)}
                </li>
              ))}
            </ul>
            {published ? showButton(room.id, 'Show on the map') : showButton(neighbour, 'Show a neighbour on the map')}
          </fieldset>
        );
      })}

      {submission.portals.map((portal, i) => {
        const key = portalKey(i);
        const existing = (state.audited.typedLinks ?? []).find((t) => t.from === portal.from && t.command === portal.command);
        return (
          <fieldset key={key} className={styles.part}>
            <legend>{take(key, 'Portal')}</legend>
            <p>
              {title(portal.from)} → {title(value(key, 'to', portal.to))}
            </p>
            {existing && existing.to !== portal.to ? <p className={styles.hint}>The map already sends this command to {existing.to === null ? 'an unknown room' : title(existing.to)}.</p> : null}
            <label>
              Command
              <input value={value(key, 'command', portal.command)} onChange={(e) => edit(key, 'command', e.target.value)} />
            </label>
            <label>
              Leads to (room id)
              <input value={value(key, 'to', portal.to)} onChange={(e) => edit(key, 'to', e.target.value)} />
            </label>
            {showButton(portal.from, 'Show where it starts')}
            {showButton(portal.to, 'Show where it leads')}
          </fieldset>
        );
      })}

      {submission.routes.map((route) => {
        const key = routeKey(route.id);
        const old = route.publishedId === undefined ? undefined : queue.routes.find((r) => r.id === route.publishedId);
        const steps = (ids: readonly string[]) => (
          <ol className={styles.steps}>
            {ids.map((id, i) => (
              <li key={`${id}-${i}`}>{title(id)}</li>
            ))}
          </ol>
        );
        return (
          <fieldset key={key} className={styles.part}>
            <legend>{take(key, 'Route')}</legend>
            <label>
              Name
              <input value={value(key, 'name', route.name)} onChange={(e) => edit(key, 'name', e.target.value)} />
            </label>
            {route.publishedId !== undefined && !old ? <p className={styles.hint}>The route this corrects is gone: it would be added as a new one.</p> : null}
            {old ? (
              <div className={styles.compare}>
                <section aria-label="Published now">
                  <h4>Published now: {old.name}</h4>
                  {steps(old.rooms)}
                </section>
                <section aria-label="Sent">
                  <h4>Sent</h4>
                  {steps(route.rooms)}
                </section>
              </div>
            ) : (
              steps(route.rooms)
            )}
            {showButton(route.rooms.find((id) => index.rooms.has(id)), 'Show where it starts')}
          </fieldset>
        );
      })}

      <label>
        Reason (needed to reject; the sender sees it)
        <input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
      </label>
      {blocked !== null && <p className={styles.hint}>{blocked}</p>}
      {problem !== null && (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      )}
      <div className={styles.actions}>
        <button type="button" disabled={busy || blocked !== null || accept.length === 0} onClick={() => void decide(accept)}>
          Accept ticked ({accept.length})
        </button>
        <button type="button" disabled={busy || blocked !== null} onClick={() => void decide([])}>
          Reject all
        </button>
      </div>
    </li>
  );
}

export default function SubmissionQueue() {
  const service = useService();
  const may = service?.who.can.accept === true;
  const list = service?.listSubmissions;
  const [queue, setQueue] = useState<SubmissionQueueData | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [offered, setOffered] = useState(true);

  const refresh = useCallback(async (): Promise<void> => {
    if (!may || !list) return;
    const out = await list();
    if (out.ok) {
      setQueue(out);
      setProblem(null);
    } else if (out.code === 'no-submissions') setOffered(false);
    else setProblem(out.message);
  }, [may, list]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!may || !offered) return null;
  return (
    <section className={styles.panel} aria-label="Player submissions">
      <div className={styles.head}>
        <h3>Player submissions</h3>
        <button type="button" onClick={() => void refresh()}>
          Refresh
        </button>
      </div>
      {problem !== null && (
        <p className={styles.problem} role="alert">
          {problem}
        </p>
      )}
      {queue === null && problem === null && <p className={styles.dim}>Loading…</p>}
      {queue !== null && queue.unreadable.length > 0 && <p className={styles.hint}>Files the server could not read: {queue.unreadable.join(', ')}</p>}
      {queue !== null && queue.submissions.length === 0 && <p className={styles.dim}>Nothing is waiting.</p>}
      {queue !== null && queue.submissions.length > 0 && (
        <ul className={styles.list}>
          {queue.submissions.map((entry) => (
            <Item key={entry.id} entry={entry} queue={queue} onDone={() => void refresh()} />
          ))}
        </ul>
      )}
    </section>
  );
}
