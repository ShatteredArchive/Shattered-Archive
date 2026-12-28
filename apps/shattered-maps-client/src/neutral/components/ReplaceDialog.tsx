import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { describeTarget } from '../service/flagTargets';
import type { RefCounts, ReplacePreview } from '../service/serviceClient';
import { useService } from '../service/serviceState';
import { useNeutral } from '../state';
import styles from '../../styles/ReplaceDialog.module.scss';

/**
 * Replace from source, for a manager: reads the world's source again and shows what replacing the shared copy with it would change
 * (what is added, what is edited back to the source, what somebody made here and would be lost, the hand-placed positions that reset,
 * the flags that stay open and the ones that close), and only then asks. The numbers are the server's own plan: the commit reads the
 * source a second time and works the same plan out again, so a source that changed in between is the one thing the preview can
 * not promise, and a shared copy somebody saved meanwhile is refused (the base revision) and sent back to be reviewed again.
 */

const KINDS: Record<string, [string, string]> = {
  continent: ['continent', 'continents'],
  area: ['area', 'areas'],
  subzone: ['subzone', 'subzones'],
  room: ['room', 'rooms'],
  link: ['exit', 'exits'],
  'typed-link': ['typed link', 'typed links'],
};
const kindWord = (kind: string, n: number): string => (KINDS[kind] ?? [kind, kind])[n === 1 ? 0 : 1];
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** "12 rooms, 1 area" from the counts by kind, biggest part first; empty kinds are left out. */
const byKindText = (counts: RefCounts): string =>
  Object.entries(counts.byKind)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([kind, n]) => `${n} ${kindWord(kind, n)}`)
    .join(', ');

type View =
  | { step: 'reading' }
  | { step: 'ready'; preview: ReplacePreview }
  | { step: 'replacing'; preview: ReplacePreview }
  | { step: 'failed'; message: string; stale: boolean; revision?: number };

function Changes({ title, counts, hint }: { title: string; counts: RefCounts; hint: string }) {
  const id = useId();
  if (counts.total === 0) {
    return (
      <section className={styles.group} aria-labelledby={id}>
        <h4 id={id}>{title}: none</h4>
      </section>
    );
  }
  const more = counts.total - counts.examples.length;
  return (
    <section className={styles.group} aria-labelledby={id}>
      <h4 id={id}>
        {title}: {counts.total}
      </h4>
      <p className={styles.dim}>
        {byKindText(counts)}. {hint}
      </p>
      <ul className={styles.list} tabIndex={0} aria-label={`${title}, the first ${counts.examples.length}`}>
        {counts.examples.map((entity) => (
          <li key={`${entity.kind}:${entity.id}`}>
            <span className={styles.kind}>{kindWord(entity.kind, 1)}</span> {entity.id}
          </li>
        ))}
        {more > 0 && <li className={styles.dim}>and {more} more</li>}
      </ul>
    </section>
  );
}

export default function ReplaceDialog({ onClose }: { onClose: () => void }) {
  const { previewReplace, replaceFromSource, dirty, world, worlds } = useService()!; // only the account bar opens this, and only in service mode
  const { state } = useNeutral();
  const [view, setView] = useState<View>({ step: 'reading' });
  const [round, setRound] = useState(0);
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);

  // the preview: asked when the dialog opens and again on "Review again"; an answer that comes after the dialog went away is dropped
  useEffect(() => {
    let current = true;
    void previewReplace().then((out) => {
      if (!current) return;
      setView(out.ok ? { step: 'ready', preview: out.preview } : { step: 'failed', message: out.message, stale: false });
    });
    return () => {
      current = false;
    };
  }, [previewReplace, round]);

  // focus goes into the dialog and back to what opened it
  useEffect(() => {
    const opener = document.activeElement;
    box.current!.focus();
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  const name = worlds.find((w) => w.id === world)?.name ?? world;
  const replacing = view.step === 'replacing';

  const confirm = async (preview: ReplacePreview): Promise<void> => {
    setView({ step: 'replacing', preview });
    const out = await replaceFromSource(preview.baseRevision);
    if (out.ok) {
      onClose();
      return;
    }
    // somebody saved since the preview: only a fresh look at the new numbers is safe
    setView({ step: 'failed', message: out.message, stale: out.code === 'stale-revision', revision: out.revision });
  };

  const reviewAgain = (): void => {
    setView({ step: 'reading' });
    setRound((n) => n + 1);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      if (!replacing) onClose();
      return;
    }
    if (event.key !== 'Tab' || !box.current) return;
    const items = Array.from(box.current.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"]'));
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) {
      event.preventDefault();
      box.current.focus();
    } else if (event.shiftKey && (document.activeElement === first || document.activeElement === box.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const preview = view.step === 'ready' || view.step === 'replacing' ? view.preview : null;

  return (
    <div className={styles.backdrop}>
      <div ref={box} className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onKeyDown={onKeyDown}>
        <h3 id={titleId}>Replace {name} from its source</h3>

        {view.step === 'reading' && <p role="status">Reading the source…</p>}

        {view.step === 'failed' && (
          <>
            <p role="alert" className={styles.problem}>
              {view.stale ? `The shared map changed while you were looking${view.revision === undefined ? '' : ` (it is now revision ${view.revision})`}. Nothing was replaced. Review the new numbers before you decide.` : view.message}
            </p>
            <div className={styles.buttons}>
              <button type="button" onClick={reviewAgain}>
                {view.stale ? 'Review again' : 'Try again'}
              </button>
              <button type="button" onClick={onClose}>
                Close
              </button>
            </div>
          </>
        )}

        {preview && (
          <>
            <p className={styles.dim}>
              Source: {plural(preview.source.areas, 'area')}, {plural(preview.source.rooms, 'room')}. Shared map now (revision {preview.baseRevision}): {plural(preview.current.areas, 'area')}, {plural(preview.current.rooms, 'room')}. The map as it is now is kept once as the previous copy on the server.
            </p>
            {preview.withheld.length > 0 && <p className={styles.dim}>{plural(preview.withheld.length, 'file is', 'files are')} left out on purpose: {preview.withheld.join(', ')}.</p>}

            <Changes title="Added from the source" counts={preview.added} hint="They are new here." />
            <Changes title="Set back to the source" counts={preview.modified} hint="Changes made here to these are undone." />
            <Changes title="Lost" counts={preview.removed} hint="Made here and not in the source: they are removed from the shared map." />

            <section className={styles.group}>
              <h4>What else happens</h4>
              <ul className={styles.plain}>
                <li>{preview.arrangedLost === 0 ? 'No hand-placed positions are reset.' : `${plural(preview.arrangedLost, 'hand-placed position')} reset to the source's.`}</li>
                <li>The review log keeps its {plural(preview.logKept, 'decision')}.</li>
                <li>
                  {plural(preview.flags.open, 'open flag')}: {preview.flags.kept} kept open, {preview.flags.closing} closed as dismissed with the note "replaced from source".
                </li>
              </ul>
              {preview.flags.closingList.length > 0 && (
                <ul className={styles.list} tabIndex={0} aria-label="Flags that close">
                  {preview.flags.closingList.map((flag) => {
                    const where = describeTarget(state.audited, flag.target);
                    return <li key={flag.id}>{where === null ? `${flag.target.kind === 'link' ? 'exit' : 'room'} ${flag.target.id}` : where.label}</li>;
                  })}
                </ul>
              )}
            </section>

            {dirty && <p className={styles.warn}>You have unsaved changes here. They stay in this browser as a draft that can be downloaded, but they are not applied to the new copy.</p>}

            <div className={styles.buttons}>
              <button type="button" className={styles.danger} disabled={replacing} onClick={() => void confirm(preview)}>
                {replacing ? 'Replacing…' : 'Replace the shared map'}
              </button>
              <button type="button" disabled={replacing} onClick={onClose}>
                Cancel
              </button>
            </div>
          </>
        )}

        {view.step === 'reading' && (
          <div className={styles.buttons}>
            <button type="button" onClick={onClose}>
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
