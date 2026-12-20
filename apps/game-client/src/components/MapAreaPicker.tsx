// apps/game-client/src/components/MapAreaPicker.tsx
//
// Every area of the published map, as a List (continent by continent, both in alphabetical order, with a box to narrow them by name) or as a
// Map (a continent's picture, MapContinentView). Choosing one loads it and hands it to the window to look at; where the player is stays where
// it was. Go sends the route there instead: a continent, an area or a named part of one.

import React from 'react';
import type { LoadedArea, WorldMapApi, WorldMapIndex } from '../features/worldmap/api';
import { groupAreas } from '../features/worldmap/areaGroups';
import type { BrowseView } from '../features/worldmap/settings';
import MapContinentView from './MapContinentView';
import styles from '../styles/WorldMapWindow.module.scss';

export interface MapAreaPickerProps {
  api: WorldMapApi;
  /** The area shown now, marked in the list. */
  currentId: string | null;
  view: BrowseView;
  onView: (view: BrowseView) => void;
  onPick: (area: LoadedArea) => void;
  /** Go to an area (every room of it is a goal): offered on each area of the list when given. */
  onGo?: (area: LoadedArea) => void;
  /** Go to the nearest room of a continent: offered on each continent heading when given. */
  onGoContinent?: (continent: { id: string; name: string }) => void;
  /** Go to a named part of an area: its parts are listed under it, with Go when given. */
  onGoSubArea?: (area: LoadedArea, subzoneId: string) => void;
  onClose: () => void;
}

type Listing = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; index: WorldMapIndex };

const MapAreaPicker: React.FC<MapAreaPickerProps> = ({ api, currentId, view, onView, onPick, onGo, onGoContinent, onGoSubArea, onClose }) => {
  const [listing, setListing] = React.useState<Listing>({ state: 'loading' });
  const [filter, setFilter] = React.useState('');
  const [problem, setProblem] = React.useState('');
  const picking = React.useRef<AbortController | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    void api.getIndex(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setListing(result.ok ? { state: 'ready', index: result.value } : { state: 'failed' });
    });
    return () => {
      controller.abort();
      picking.current?.abort();
    };
  }, [api]);

  const choose = async (areaId: string, then: (area: LoadedArea) => void = onPick): Promise<void> => {
    picking.current?.abort();
    const mine = new AbortController();
    picking.current = mine;
    setProblem('');
    const loaded = await api.getArea(areaId, mine.signal);
    if (mine.signal.aborted) return;
    if (loaded.ok) then(loaded.value);
    else setProblem('That area could not be loaded.');
  };

  // a continent needs nothing loaded, so an area still on its way must not replace it
  const goContinent = (continent: { id: string; name: string }): void => {
    picking.current?.abort();
    setProblem('');
    onGoContinent?.({ id: continent.id, name: continent.name });
  };

  const groups = listing.state === 'ready' ? groupAreas(listing.index, filter) : [];

  return (
    <div className={view === 'map' ? `${styles.panel} ${styles.panelWide}` : styles.panel} data-ui role="group" aria-label="Areas">
      <div className={styles.panelHead}>
        <div className={styles.switch} role="group" aria-label="Show the areas as">
          <button type="button" aria-pressed={view === 'list'} onClick={() => onView('list')}>
            List
          </button>
          <button type="button" aria-pressed={view === 'map'} onClick={() => onView('map')}>
            Map
          </button>
        </div>
        {view === 'list' && (
          <input
            type="search"
            className={styles.panelSearch}
            aria-label="Find an area"
            placeholder="Find an area…"
            value={filter}
            autoFocus
            onChange={(event) => setFilter(event.target.value)}
          />
        )}
        <button type="button" className={styles.iconButton} aria-label="Close the area list" onClick={onClose}>
          ×
        </button>
      </div>
      {problem !== '' && <p className={styles.panelNote}>{problem}</p>}
      {listing.state === 'ready' && view === 'map' ? (
        <MapContinentView index={listing.index} currentId={currentId} onChoose={(id) => void choose(id)} />
      ) : (
      <div className={styles.panelList}>
        {listing.state === 'loading' && <p className={styles.panelNote}>Loading the areas…</p>}
        {listing.state === 'failed' && <p className={styles.panelNote}>The list of areas could not be loaded.</p>}
        {listing.state === 'ready' && groups.length === 0 && <p className={styles.panelNote}>No area matches.</p>}
        {groups.map((group) => (
          <section key={group.id} aria-label={group.name}>
            <div className={styles.continentRow}>
              <h4>{group.name}</h4>
              {onGoContinent && (
                <button
                  type="button"
                  className={styles.goButton}
                  aria-label={`Go to ${group.name}`}
                  title="Go to the nearest room of this continent"
                  onClick={() => goContinent(group)}
                >
                  Go
                </button>
              )}
            </div>
            <ul>
              {group.areas.map((area) => (
                <li key={area.id}>
                  <div className={styles.foundRow}>
                    <button type="button" aria-current={area.id === currentId} onClick={() => void choose(area.id)}>
                      {area.name}
                    </button>
                    {onGo && (
                      <button
                        type="button"
                        className={styles.goButton}
                        aria-label={`Go to ${area.name}`}
                        title="Go to the nearest room of this area"
                        onClick={() => void choose(area.id, onGo)}
                      >
                        Go
                      </button>
                    )}
                  </div>
                  {area.subzones.length > 0 && (
                    <ul className={styles.foundRooms} aria-label={`Parts of ${area.name}`}>
                      {area.subzones.map((part) => (
                        <li key={part.id} className={styles.foundRow}>
                          <button type="button" onClick={() => void choose(area.id)}>
                            {part.name}
                          </button>
                          {onGoSubArea && (
                            <button
                              type="button"
                              className={styles.goButton}
                              aria-label={`Go to ${part.name} (${area.name})`}
                              title="Go to the nearest room of this part"
                              onClick={() => void choose(area.id, (loaded) => onGoSubArea(loaded, part.id))}
                            >
                              Go
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      )}
    </div>
  );
};

export default MapAreaPicker;
