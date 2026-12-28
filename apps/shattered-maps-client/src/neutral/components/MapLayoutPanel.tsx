import { useMemo, useState, type ChangeEvent } from 'react';
import {
  MAP_LAYOUT_WORLDS,
  applyMapLayout,
  layoutFromMaps,
  makeMapLayoutText,
  parseMapLayout,
  type ApplyMapLayoutReport,
  type MapLayout,
  type MapLayoutWorld,
} from '@shatteredarchive/shattered-maps-core';
import { seedOf } from '../arrange';
import { downloadText, readFileText } from '../fileio';
import { useNeutral } from '../state';
import styles from '../../styles/ExportPanel.module.scss';

/**
 * The map layout file (`shattered-map-layout`): everything moved by hand, written by id as an overlay on the pre-generated seed, and the same
 * kind of file read back. The file is what the owner applies to the published map with `apply-map-layout.mjs`; nothing is sent anywhere, the
 * export is downloaded and the import is chosen here. What the file can hold is only what was moved since the audited file was opened in this browser.
 */

const today = (): string => new Date().toISOString().slice(0, 10);
const noun = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const total = (c: { continents: number; areas: number; subzones: number; rooms: number }): number => c.continents + c.areas + c.subzones + c.rooms;

/** The words for what a layout names or moves, by kind, leaving out the kinds with none. */
function kinds(c: { continents: number; areas: number; subzones: number; rooms: number }): string {
  return [
    c.continents > 0 ? noun(c.continents, 'continent', 'continents') : '',
    c.areas > 0 ? noun(c.areas, 'area', 'areas') : '',
    c.subzones > 0 ? noun(c.subzones, 'subzone', 'subzones') : '',
    c.rooms > 0 ? noun(c.rooms, 'room', 'rooms') : '',
  ]
    .filter(Boolean)
    .join(', ');
}

type Loaded = { name: string; layout: MapLayout };
type Preview = { ok: true; report: ApplyMapLayoutReport } | { ok: false; errors: string[] };

export default function MapLayoutPanel() {
  const { state, dispatch } = useNeutral();
  const { audited, arranged, view } = state;
  const onAudited = view === 'audited';
  const [world, setWorld] = useState<MapLayoutWorld>('dsl');
  const [made, setMade] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const preview = useMemo<Preview | null>(() => {
    if (!loaded) return null;
    const out = applyMapLayout(audited, loaded.layout);
    return out.ok ? { ok: true, report: out.report } : { ok: false, errors: out.errors };
  }, [loaded, audited]);

  const exportLayout = (): void => {
    const out = layoutFromMaps(seedOf(audited, arranged), audited, world);
    const count = total({ continents: out.layout.continents.length, areas: out.layout.areas.length, subzones: out.layout.subzones.length, rooms: out.layout.rooms.length });
    if (count === 0) {
      setMade(`Nothing to export: nothing has been moved from the seed${out.skipped > 0 ? ` (${out.skipped} difference${out.skipped === 1 ? '' : 's'} a layout cannot hold)` : ''}.`);
      return;
    }
    downloadText(`map-layout-${world}-${today()}.json`, makeMapLayoutText(out.layout));
    const parts = [
      `Exported ${kinds({ continents: out.layout.continents.length, areas: out.layout.areas.length, subzones: out.layout.subzones.length, rooms: out.layout.rooms.length })} for the ${world} world`,
      out.rounded > 0 ? `${out.rounded} rounded to two decimals` : '',
      out.skipped > 0 ? `${out.skipped} difference${out.skipped === 1 ? '' : 's'} a layout cannot hold left out` : '',
    ].filter(Boolean);
    setMade(`${parts.join(', ')}.`);
  };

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
    const parsed = parseMapLayout(text);
    if (!parsed.ok) {
      setRefusal(`${file.name}: ${parsed.error}`);
      return;
    }
    setRefusal(null);
    setLoaded({ name: file.name, layout: parsed.layout });
  };

  const apply = (file: Loaded): void => {
    dispatch({ type: 'apply-map-layout', layout: file.layout, fileName: file.name, meta: { at: today() } });
    setLoaded(null);
  };

  return (
    <section className={styles.panel} aria-label="Map layout">
      <h3>Map layout</h3>
      <p className={styles.hint}>
        Everything you moved by hand, saved by id as a small file on top of the pre-generated seed, and read back. The owner applies it to the published map.
      </p>

      {onAudited ? (
        <div>
          <div className={styles.fields}>
            <label>
              The layout is for the world
              <select value={world} onChange={(e) => setWorld(e.target.value as MapLayoutWorld)}>
                {MAP_LAYOUT_WORLDS.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button type="button" onClick={exportLayout}>
            Export map layout
          </button>
          {made && <p role="status">{made}</p>}
        </div>
      ) : (
        <p className={styles.hint}>Show the audited map to export or import a map layout.</p>
      )}

      {onAudited && (
        <label>
          Load a map layout file…
          <input type="file" accept=".json,application/json" onChange={pick} aria-label="Load a map layout file" />
        </label>
      )}

      {refusal && (
        <ul className={styles.errors} role="alert">
          <li>{refusal}</li>
        </ul>
      )}

      {loaded && preview && !preview.ok && (
        <ul className={styles.errors} role="alert">
          {preview.errors.slice(0, 5).map((e) => (
            <li key={e}>
              {loaded.name}: {e}
            </li>
          ))}
          {preview.errors.length > 5 && <li>and {preview.errors.length - 5} more</li>}
        </ul>
      )}

      {loaded && preview?.ok && (
        <div className={styles.result} role="status">
          <p>
            <strong>{loaded.name}</strong> is a layout for the <strong>{loaded.layout.world}</strong> world: {kinds(preview.report.named) || 'nothing'}. {noun(total(preview.report.moved), 'entry', 'entries')}{' '}
            would move, {total(preview.report.unchanged)} {total(preview.report.unchanged) === 1 ? 'is' : 'are'} already there.
          </p>
          {preview.report.collisions.length > 0 && (
            <p>
              {noun(preview.report.collisions.length, 'cell', 'cells')} would hold more than one room on a floor (the seed has some of its own).
            </p>
          )}
          <div className={styles.actions}>
            <button type="button" onClick={() => apply(loaded)} disabled={total(preview.report.moved) === 0}>
              Apply to the audited map
            </button>
            <button type="button" onClick={() => setLoaded(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
