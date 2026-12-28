// apps/game-client/src/components/MapRoomSearch.tsx
//
// The search over the map picture: part of a name. Continents, areas and parts of areas that match come first, each with Go; then the room matches
// by continent and area. Choosing an area hands the window the loaded area with every match to mark; choosing a room hands it that room too. With
// fog of war on only visited rooms are listed (place names are not rooms, and are always listed).

import React from 'react';
import type { LoadedArea, WorldMapApi, WorldMapIndex } from '../features/worldmap/api';
import {
  MAX_QUERY,
  findRooms,
  groupMatches,
  matchPlaces,
  queryProblem,
  searchProblem,
  type MatchArea,
  type MatchGroup,
  type Place,
  type RoomMatches,
} from '../features/worldmap/search';
import type { Destination } from '../features/worldmap/route/destination';
import { areaDestination, continentDestination, matchDestination, subzoneDestination } from '../features/worldmap/route/destinations';
import styles from '../styles/WorldMapWindow.module.scss';

export interface PickedMatches {
  area: LoadedArea;
  ids: string[];
  /** The one room chosen, or '' for the whole area. */
  roomId: string;
  q: string;
}

export interface MapRoomSearchProps {
  api: WorldMapApi;
  /** The rooms fog of war lets the player see; null when fog is off. */
  visible: ReadonlySet<string> | null;
  onPick: (picked: PickedMatches) => void;
  /** Go to a match, or to every match of an area: offered when given. Built from the matches held here, so a match on a page not shown is as good as any. */
  onGo?: (destination: Destination) => void;
  onClose: () => void;
}

/** Wait after the last keystroke before asking the site. */
export const SEARCH_WAIT_MS = 300;

type Answer = { q: string; fogged: boolean } & ({ ok: true; matches: RoomMatches } | { ok: false; message: string });

const PLACE_KINDS: Record<Place['kind'], string> = { continent: 'continent', area: 'area', subzone: 'part of an area' };

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

function summary(groups: readonly MatchGroup[], cut: boolean, fogged: boolean): string {
  const areas = groups.reduce((sum, group) => sum + group.areas.length, 0);
  const rooms = groups.reduce((sum, group) => sum + group.areas.reduce((n, area) => n + area.rooms.length, 0), 0);
  if (rooms === 0) {
    if (cut) return 'No room you have visited was among the matches looked through: type more of the name.';
    return fogged ? 'No room you have visited has that in its name.' : 'No room on the map has that in its name.';
  }
  const found = `${plural(rooms, 'room')} in ${plural(areas, 'area')}.`;
  const hidden = fogged ? ' Only rooms you have visited are listed.' : '';
  return cut ? `${found} Not every match is listed: type more of the name.${hidden}` : `${found}${hidden}`;
}

const MapRoomSearch: React.FC<MapRoomSearchProps> = ({ api, visible, onPick, onGo, onClose }) => {
  const [text, setText] = React.useState('');
  const [index, setIndex] = React.useState<WorldMapIndex | 'failed' | null>(null);
  const [answer, setAnswer] = React.useState<Answer | null>(null);
  const [problem, setProblem] = React.useState('');
  const picking = React.useRef<AbortController | null>(null);
  const fogged = visible !== null;
  // read when a search runs, so that a visit recorded while the panel is open does not start another one
  const seen = React.useRef(visible);
  React.useEffect(() => {
    seen.current = visible;
  }, [visible]);

  React.useEffect(() => {
    const controller = new AbortController();
    void api.getIndex(controller.signal).then((result) => {
      if (!controller.signal.aborted) setIndex(result.ok ? result.value : 'failed');
    });
    return () => {
      controller.abort();
      picking.current?.abort();
    };
  }, [api]);

  const q = text.trim();
  const invalid = queryProblem(q);

  // one search at a time: typing again aborts the one before, so an older answer is never shown over a newer one
  React.useEffect(() => {
    if (invalid !== null) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void findRooms(api, q, controller.signal, seen.current).then((result) => {
        if (controller.signal.aborted) return;
        setAnswer(
          result.ok
            ? { q, fogged, ok: true, matches: result.value }
            : { q, fogged, ok: false, message: searchProblem(result.error) },
        );
      });
    }, SEARCH_WAIT_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [api, q, invalid, fogged]);

  const named = invalid === null && onGo && index !== null && index !== 'failed' ? matchPlaces(index, q) : null;
  const current = invalid === null && answer !== null && answer.q === q && answer.fogged === fogged ? answer : null;
  const groups =
    current?.ok && index !== null && index !== 'failed' ? groupMatches(current.matches.hits, index) : [];

  const status = (): string => {
    if (invalid !== null) return invalid;
    if (index === 'failed') return 'The list of areas could not be loaded.';
    if (current === null || index === null) return 'Searching…';
    return current.ok ? summary(groups, current.matches.cut, fogged) : current.message;
  };

  /** Load an area and use it; the latest choice wins. */
  const withArea = async (areaId: string, then: (area: LoadedArea) => void): Promise<void> => {
    picking.current?.abort();
    const mine = new AbortController();
    picking.current = mine;
    setProblem('');
    const loaded = await api.getArea(areaId, mine.signal);
    if (mine.signal.aborted) return;
    if (loaded.ok) then(loaded.value);
    else setProblem('That area could not be loaded.');
  };

  const choose = (area: MatchArea, roomId: string): Promise<void> =>
    withArea(area.id, (loaded) => onPick({ area: loaded, ids: area.rooms.map((r) => r.roomId), roomId, q }));

  const goPlace = (place: Place, go: (destination: Destination) => void): void => {
    if (place.kind === 'continent') {
      picking.current?.abort(); // an area still on its way must not replace it
      setProblem('');
      go(continentDestination(place));
      return;
    }
    void withArea(place.kind === 'area' ? place.id : place.areaId, (loaded) => {
      const destination = place.kind === 'area' ? areaDestination(loaded) : subzoneDestination(loaded, place.id);
      if (destination) go(destination);
      else setProblem('That area has no room to go to.');
    });
  };

  const placeName = (place: Place): string => (place.kind === 'subzone' ? `${place.name} (${place.areaName})` : place.name);

  return (
    <div className={styles.panel} data-ui role="group" aria-label="Rooms">
      <div className={styles.panelHead}>
        <input
          type="search"
          className={styles.panelSearch}
          aria-label="Find a room, area or continent"
          placeholder="Find a room, area or continent…"
          maxLength={MAX_QUERY}
          value={text}
          autoFocus
          onChange={(event) => setText(event.target.value)}
        />
        <button type="button" className={styles.iconButton} aria-label="Close the room search" onClick={onClose}>
          ×
        </button>
      </div>
      <p className={styles.panelNote} role="status">
        {status()}
      </p>
      {problem !== '' && <p className={styles.panelNote}>{problem}</p>}
      <div className={styles.panelList}>
        {named && named.places.length > 0 && onGo && (
          <section aria-label="Places">
            <h4>Places</h4>
            <ul>
              {named.places.map((place) => (
                <li key={`${place.kind}:${place.id}`} className={styles.foundRow}>
                  <span>
                    {placeName(place)}
                    <small>{PLACE_KINDS[place.kind]}</small>
                  </span>
                  <button type="button" className={styles.goButton} aria-label={`Go to ${placeName(place)}`} onClick={() => goPlace(place, onGo)}>
                    Go
                  </button>
                </li>
              ))}
            </ul>
            {named.more > 0 && <p className={styles.panelNote}>{named.more} more: type more of the name.</p>}
          </section>
        )}
        {groups.map((group) => (
          <section key={group.id} aria-label={group.name}>
            <h4>{group.name}</h4>
            <ul>
              {group.areas.map((area) => (
                <li key={area.id}>
                  <div className={styles.foundRow}>
                    <button type="button" className={styles.foundArea} onClick={() => void choose(area, '')}>
                      {area.name} ({area.rooms.length})
                    </button>
                    {onGo && (
                      <button
                        type="button"
                        className={styles.goButton}
                        aria-label={`Go to the ${area.rooms.length} matches in ${area.name}`}
                        title="Go to the nearest of these rooms"
                        onClick={() => onGo(matchDestination(area, ''))}
                      >
                        Go
                      </button>
                    )}
                  </div>
                  <ul className={styles.foundRooms}>
                    {area.rooms.map((room) => (
                      <li key={room.roomId} className={styles.foundRow}>
                        <button type="button" onClick={() => void choose(area, room.roomId)}>
                          {room.label}
                        </button>
                        {onGo && (
                          <button
                            type="button"
                            className={styles.goButton}
                            aria-label={`Go to ${room.label}`}
                            onClick={() => onGo(matchDestination(area, room.roomId))}
                          >
                            Go
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
};

export default MapRoomSearch;
