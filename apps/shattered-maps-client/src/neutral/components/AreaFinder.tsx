import { useEffect, useMemo, useState, type ChangeEvent, type MouseEvent } from 'react';
import { renderSvg, sliceMap, worldSlice, type MapFile } from '@shatteredarchive/shattered-maps-core';
import PanZoomButtons from './PanZoomButtons';
import { ZOOM_STEP } from '../panZoom';
import { usePanZoom } from '../usePanZoom';
import { loadView, saveView, type FinderMode } from '../viewSettings';
import { breadcrumb, children, type Child, type Focus } from '../zoom';
import styles from '../../styles/AreaFinder.module.scss';

/**
 * Where to go, by area: the areas of every continent as a plain list, or a picture of one continent (or of the world, when there is more than one
 * continent) where a box opens its area. The choice between the two is kept in this browser, and written only when a switch is pressed. The picture
 * has its own pan and zoom stage, so moving it never moves the map behind this panel.
 */

/** More names than this in one list are cut (a catalog lists hundreds of areas nobody has mapped). */
export const MAX_FINDER_LISTED = 300;

const WORLD = 'world';

export interface AreaFinderProps {
  map: MapFile;
  /** Where the viewer is now: its area is marked. */
  focus: Focus;
  /** An area was chosen, from the list or from a box in the picture. */
  onPickArea: (areaId: string) => void;
}

const rooms = (n: number): string => `${n.toLocaleString('en-US')} ${n === 1 ? 'room' : 'rooms'}`;

/** The areas of one continent, as buttons: those with rooms first (with their counts), the empty ones after them, cut at `MAX_FINDER_LISTED`. */
function AreaButtons({ areas, currentArea, onPickArea }: { areas: readonly Child[]; currentArea: string | null; onPickArea: (id: string) => void }) {
  const button = (area: Child) => (
    <li key={area.id}>
      <button type="button" aria-current={area.id === currentArea ? 'true' : undefined} onClick={() => onPickArea(area.id)}>
        {area.name} <span className={styles.dim}>{area.rooms > 0 ? rooms(area.rooms) : 'no rooms yet'}</span>
      </button>
    </li>
  );
  const shown = areas.slice(0, MAX_FINDER_LISTED);
  return (
    <>
      <ul className={styles.names}>{shown.map(button)}</ul>
      {areas.length > shown.length && (
        <p className={styles.cut}>
          Showing the first {shown.length.toLocaleString('en-US')} of {areas.length.toLocaleString('en-US')} areas; use Find to narrow it by name.
        </p>
      )}
    </>
  );
}

export default function AreaFinder({ map, focus, onPickArea }: AreaFinderProps) {
  // the choice is read once; the running value is what the last press saved
  const [mode, setMode] = useState<FinderMode>(() => loadView().finder);
  const choose = (next: FinderMode): void => setMode(saveView({ finder: next }).view.finder);

  const currentArea = useMemo(() => breadcrumb(map, focus).find((crumb) => crumb.level === 'area')?.id ?? null, [map, focus]);
  const currentContinent = useMemo(() => breadcrumb(map, focus).find((crumb) => crumb.level === 'continent')?.id ?? null, [map, focus]);
  const many = map.continents.length > 1;
  const first = map.continents[0]?.id ?? WORLD;

  // which picture the Map shows: the world (several continents only) or one continent; a choice that is no longer in the map falls back
  const [picked, setPicked] = useState<string>(() => currentContinent ?? (many ? WORLD : first));
  const exists = (id: string): boolean => (id === WORLD ? many : map.continents.some((c) => c.id === id));
  const shownId = exists(picked) ? picked : many ? WORLD : first;
  const asWorld = shownId === WORLD;

  const slice = useMemo(() => (asWorld ? worldSlice(map) : sliceMap(map, 'continent', shownId)), [map, asWorld, shownId]);
  // a continent whose areas have no placement has nothing to draw (the world, likewise, when no continent is placed): say so and list instead (E28)
  const placed = slice !== null && slice.areas.some((area) => area.placement !== null);
  const svg = useMemo(() => (slice !== null && placed ? renderSvg(slice, { layout: 'grid', theme: 'dark' }) : ''), [slice, placed]);
  // one object per drawing, so a pan or a zoom never has the browser parse the svg again (MARKUP-01)
  const markup = useMemo(() => ({ __html: svg }), [svg]);
  const { attachViewport, attachStage, stage, stageStyle, canZoomIn, canZoomOut, zoomBy, fitAll, swallowClick, ...gestures } = usePanZoom({ viewKey: `finder:${shownId}`, svg });

  // mark the area the viewer is in (when it is a placed box of the drawn continent)
  const marked = !asWorld && currentArea !== null && slice !== null && slice.areas.some((area) => area.id === currentArea && area.placement !== null);
  useEffect(() => {
    if (!stage) return;
    stage.querySelectorAll('[data-area]').forEach((el) => {
      if (el.getAttribute('data-area') === currentArea) el.setAttribute('data-current', 'true');
      else el.removeAttribute('data-current');
    });
  }, [svg, currentArea, stage]);

  const continentKids = useMemo(() => (asWorld ? [] : children(map, { level: 'continent', id: shownId })), [map, asWorld, shownId]);
  const worldKids = useMemo(() => (asWorld ? children(map, { level: 'world', id: WORLD }) : []), [map, asWorld]);

  const click = (event: MouseEvent<HTMLDivElement>): void => {
    if (swallowClick()) return; // the click that ends a drag is not a choice
    const target = event.target as Element;
    const area = target.closest('[data-area]')?.getAttribute('data-area');
    if (area) {
      onPickArea(area);
      return;
    }
    const continent = target.closest('[data-continent]')?.getAttribute('data-continent');
    if (continent) setPicked(continent);
  };

  return (
    <section className={styles.finder} id="area-finder" aria-label="Areas">
      <div className={styles.bar}>
        <h2 className={styles.title}>Areas</h2>
        <div className={styles.switch} role="group" aria-label="Show the areas as">
          <button type="button" aria-pressed={mode === 'list'} className={mode === 'list' ? styles.active : undefined} onClick={() => choose('list')}>
            List
          </button>
          <button type="button" aria-pressed={mode === 'map'} className={mode === 'map' ? styles.active : undefined} onClick={() => choose('map')}>
            Map
          </button>
        </div>
        {mode === 'map' && (
          <label className={styles.pick}>
            Picture of
            <select value={shownId} onChange={(event: ChangeEvent<HTMLSelectElement>) => setPicked(event.target.value)}>
              {many && <option value={WORLD}>World</option>}
              {map.continents.map((continent) => (
                <option key={continent.id} value={continent.id}>
                  {continent.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {mode === 'list' ? (
        <div className={styles.body}>
          {map.continents.map((continent) => (
            <div key={continent.id} className={styles.continent}>
              <h3 className={styles.heading}>{continent.name}</h3>
              <AreaButtons areas={children(map, { level: 'continent', id: continent.id })} currentArea={currentArea} onPickArea={onPickArea} />
            </div>
          ))}
        </div>
      ) : placed ? (
        <div className={styles.picture}>
          <PanZoomButtons canZoomIn={canZoomIn} canZoomOut={canZoomOut} onZoomIn={() => zoomBy(ZOOM_STEP)} onZoomOut={() => zoomBy(1 / ZOOM_STEP)} onFit={fitAll} />
          <div
            className={styles.viewport}
            ref={attachViewport}
            role="group"
            tabIndex={0}
            aria-label={asWorld ? 'World picture. Click a continent to show it. Drag to move, scroll to zoom.' : 'Continent picture. Click an area to open it. Drag to move, scroll to zoom.'}
            onClick={click}
            onPointerDown={(event) => gestures.onPointerDown(event, false)}
            onPointerMove={gestures.onPointerMove}
            onPointerUp={gestures.onPointerUp}
            onPointerCancel={gestures.onPointerCancel}
            onKeyDown={gestures.onKeyDown}
          >
            <div className={styles.stage} ref={attachStage} style={stageStyle} dangerouslySetInnerHTML={markup} />
          </div>
          {marked && <p className={styles.note}>The green outline is the area you are in.</p>}
        </div>
      ) : (
        <div className={styles.body}>
          <p className={styles.none} role="status">
            {asWorld
              ? 'No continent has been placed on the world map yet, so there is nothing to draw. Choose a continent from the list.'
              : 'No area of this continent has been placed on its map yet, so there is nothing to draw. Choose an area from the list.'}
          </p>
          {asWorld ? (
            <ul className={styles.names}>
              {worldKids.map((kid) => (
                <li key={kid.id}>
                  <button type="button" onClick={() => setPicked(kid.id)}>
                    {kid.name} <span className={styles.dim}>{rooms(kid.rooms)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <AreaButtons areas={continentKids} currentArea={currentArea} onPickArea={onPickArea} />
          )}
        </div>
      )}
    </section>
  );
}
