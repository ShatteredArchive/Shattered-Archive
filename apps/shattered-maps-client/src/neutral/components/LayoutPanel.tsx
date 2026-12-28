import { useMemo, useState, type ChangeEvent } from 'react';
import {
  layoutFileFromMap,
  parseBuilderLayout,
  type BuilderLayout,
  type LayoutFromMap,
} from '@shatteredarchive/shattered-maps-core';
import { defaultFileName } from '../builderExport';
import { downloadText, readFileText } from '../fileio';
import { previewLayout, skippedText } from '../layoutApply';
import { useNeutral } from '../state';
import styles from '../../styles/ExportPanel.module.scss';

/**
 * Layout files: the file the MUD Builder's Map tab exports puts its room positions on the audited map (rooms matched by room number), and an
 * area of the audited map goes back to the Builder as the same kind of file. Nothing is sent anywhere: the file is chosen here and the export
 * is downloaded, as with the Builder export above (this page never calls the Builder).
 */

const today = (): string => new Date().toISOString().slice(0, 10);

export default function LayoutPanel() {
  const { state, dispatch } = useNeutral();
  const { audited, focus, view } = state;
  const [loaded, setLoaded] = useState<{ name: string; layout: BuilderLayout } | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const preview = useMemo(() => (loaded ? previewLayout(audited, loaded.layout) : null), [loaded, audited]);

  const pick = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setLoaded(null);
    let text: string;
    try {
      text = await readFileText(file);
    } catch (error) {
      setRefusal(`${file.name}: ${error instanceof Error ? error.message : 'the file could not be read'}`);
      return;
    }
    const parsed = parseBuilderLayout(text);
    if (!parsed.ok) {
      setRefusal(`${file.name}: ${parsed.error}`);
      return;
    }
    setRefusal(null);
    setLoaded({ name: file.name, layout: parsed.layout });
  };

  const apply = (file: { name: string; layout: BuilderLayout }): void => {
    dispatch({ type: 'apply-layout', layout: file.layout, fileName: file.name, meta: { at: today() } });
    setLoaded(null);
  };

  const skipped = preview ? skippedText(preview) : '';
  const canExport = view === 'audited' && focus !== null && focus.level === 'area';

  return (
    <section className={styles.panel} aria-label="Layout files">
      <h3>Layout files</h3>
      <p className={styles.hint}>
        A layout file from the Builder&apos;s Map tab puts its room positions on the audited map. Rooms are matched by
        room number.
      </p>
      <label>
        Load a layout file…
        <input type="file" accept=".json,application/json" onChange={pick} aria-label="Load a layout file" />
      </label>

      {refusal && (
        <ul className={styles.errors} role="alert">
          <li>{refusal}</li>
        </ul>
      )}

      {loaded && preview && (
        <div className={styles.result} role="status">
          <p>
            <strong>{loaded.name}</strong> is the layout of <strong>{loaded.layout.area}</strong>: {preview.named}{' '}
            {preview.named === 1 ? 'room' : 'rooms'}. {preview.placed} would move, {preview.unchanged}{' '}
            {preview.unchanged === 1 ? 'is' : 'are'} already there.
          </p>
          {skipped && <p>{skipped}.</p>}
          {preview.areas.length > 0 && <p>Areas changed: {preview.areas.join(', ')}.</p>}
          <div className={styles.actions}>
            <button type="button" onClick={() => apply(loaded)} disabled={preview.placed === 0}>
              Apply to the audited map
            </button>
            <button type="button" onClick={() => setLoaded(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {canExport && focus ? (
        <ExportLayout key={focus.id} areaId={focus.id} />
      ) : (
        <p className={styles.hint}>Zoom to an area of the audited map to export its layout.</p>
      )}
    </section>
  );
}

function ExportLayout({ areaId }: { areaId: string }) {
  const { state } = useNeutral();
  const [fileName, setFileName] = useState(() => defaultFileName(areaId));
  const [result, setResult] = useState<LayoutFromMap | { error: string } | null>(null);

  const run = (): void => {
    try {
      const made = layoutFileFromMap(state.audited, areaId, fileName.trim());
      if (made.text !== null) downloadText(`${fileName.trim().replace(/\.are$/, '')}.layout.json`, made.text);
      setResult(made);
    } catch {
      setResult({
        error: `${JSON.stringify(fileName.trim())} is not a file name the Builder accepts: use letters, digits, _ - and .`,
      });
    }
  };

  return (
    <div>
      <div className={styles.fields}>
        <label>
          Builder file the layout is for
          <input value={fileName} onChange={(e) => setFileName(e.target.value)} maxLength={60} spellCheck={false} />
        </label>
      </div>
      <button type="button" onClick={run}>
        Export layout
      </button>
      {result && 'error' in result && (
        <ul className={styles.errors} role="alert">
          <li>{result.error}</li>
        </ul>
      )}
      {result && !('error' in result) && (
        <p role="status">
          {result.text === null
            ? `Nothing to export: no room of this area has both a room number and a position (${result.skipped} left out).`
            : `Exported ${result.rooms} ${result.rooms === 1 ? 'room' : 'rooms'}${result.skipped > 0 ? `, ${result.skipped} left out (no room number or position)` : ''}${result.rounded > 0 ? `, ${result.rounded} rounded to a whole cell` : ''}. Import it in the Builder's Map tab.`}
        </p>
      )}
    </div>
  );
}
