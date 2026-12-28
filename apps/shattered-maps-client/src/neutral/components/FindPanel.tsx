import type { ChangeEvent } from 'react';
import { MAX_QUERY, MIN_QUERY, type AreaGroup, type FindResult, type PlaceHit, type RoomHit } from '../find';
import styles from '../../styles/FindPanel.module.scss';

/**
 * The search bar above the picture: type part of a room's title, an area's or a continent's name; the matches are listed by continent and area,
 * and choosing one opens it in the picture. The results are worked out by the page (from the text it is given, one frame later than the typing),
 * so this component only shows them. A key typed here never reaches the picture: its keys are handled on the picture itself.
 */

export interface FindPanelProps {
  /** What is in the box now. */
  text: string;
  onText: (text: string) => void;
  /** The result for the text (it may lag the box by a frame). */
  result: FindResult;
  onPickPlace: (place: PlaceHit) => void;
  onPickArea: (area: AreaGroup) => void;
  onPickRoom: (room: RoomHit) => void;
  /** Shown only after a first choice was made from here: it takes the viewer back to where it was before. */
  canGoBack: boolean;
  onBack: () => void;
  /** Rings are on the picture; Escape takes them off. */
  ringed: boolean;
  /** The area finder's button sits in this bar when `onAreas` is given; `areasOpen` says whether its panel is showing. */
  areasOpen?: boolean;
  onAreas?: () => void;
}

const plural = (n: number, one: string, many: string): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

export default function FindPanel({ text, onText, result, onPickPlace, onPickArea, onPickRoom, canGoBack, onBack, ringed, areasOpen, onAreas }: FindPanelProps) {
  const change = (event: ChangeEvent<HTMLInputElement>): void => onText(event.target.value);
  const listed = result.status === 'ready';
  const hint = [result.status === 'short' ? `Type at least ${MIN_QUERY} letters.` : '', result.clipped ? `Only the first ${MAX_QUERY} characters are used.` : ''].filter(Boolean).join(' ');

  return (
    <div className={styles.find} role="search" aria-label="Find a place">
      <div className={styles.bar}>
        <label className={styles.label}>
          Find
          <input
            type="text"
            value={text}
            onChange={change}
            placeholder="part of a room, area or continent name"
            autoComplete="off"
            spellCheck={false}
            aria-describedby={hint ? 'find-hint' : undefined}
          />
        </label>
        {onAreas && (
          <button type="button" aria-expanded={areasOpen === true} aria-controls="area-finder" onClick={onAreas}>
            Areas
          </button>
        )}
        {canGoBack && (
          <button type="button" onClick={onBack}>
            Back to start
          </button>
        )}
        {ringed && <span className={styles.ringNote}>Matches are ringed in the picture. Esc takes the rings off.</span>}
      </div>

      {hint && (
        <p id="find-hint" className={styles.hint} role="status">
          {hint}
        </p>
      )}

      {listed && (
        <div className={styles.results} role="region" aria-label="Search results">
          {result.total === 0 && result.places.length === 0 && <p className={styles.none}>Nothing is called “{result.query}”.</p>}

          {result.places.length > 0 && (
            <>
              <h3 className={styles.heading}>Places</h3>
              <ul className={styles.list} aria-label="Places">
                {result.places.map((place) => (
                  <li key={`${place.kind}:${place.id}`}>
                    <button type="button" onClick={() => onPickPlace(place)}>
                      {place.name} <span className={styles.dim}>{place.kind === 'continent' ? 'continent' : `area in ${place.where}`}, {plural(place.rooms, 'room', 'rooms')}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {result.morePlaces > 0 && <p className={styles.dim}>and {plural(result.morePlaces, 'more place', 'more places')}: type more of the name.</p>}
            </>
          )}

          {result.groups.map((continent) => (
            <section key={continent.continentId} aria-label={continent.continentName}>
              <h3 className={styles.heading}>{continent.continentName}</h3>
              {continent.areas.map((area) => (
                <div key={area.areaId} className={styles.area}>
                  <button type="button" className={styles.areaButton} onClick={() => onPickArea(area)} aria-label={`Open ${area.areaName}, ${plural(area.count, 'match', 'matches')}`}>
                    {area.areaName} <span className={styles.dim}>{plural(area.count, 'match', 'matches')}</span>
                  </button>
                  {area.rooms.length > 0 && (
                    <ul className={styles.rooms}>
                      {area.rooms.map((room) => (
                        <li key={room.id}>
                          <button type="button" onClick={() => onPickRoom(room)}>
                            {room.title}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </section>
          ))}

          {result.total > result.shown && (
            <p className={styles.cut}>
              Showing {result.shown.toLocaleString('en-US')} of {plural(result.total, 'room', 'rooms')}. Type more to narrow it, or open an area above to see its matches in the picture.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
