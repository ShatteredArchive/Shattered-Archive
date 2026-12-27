// apps/game-client/src/components/quest/AreaChecklist.tsx
//
// The areas of the published map as a checklist: continents A to Z, each with its areas A to Z and each area's named parts, and a box that
// narrows the list as you type. The value is the picked names as one comma separated text (what the engine reads), so a name saved before this
// list existed, or one the map does not know, stays in the "Picked" row where it can be removed.

import React from 'react';
import type { WorldMapApi, WorldMapIndex } from '../../features/worldmap/api';
import { splitList } from '../../features/questing/listText';
import { groupAreas } from '../../features/worldmap/areaGroups';
import styles from '../../styles/QuestWindow.module.scss';
import PickerDropdown from './PickerDropdown';

export interface AreaChecklistProps {
  /** The picked names, comma separated. */
  value: string;
  onChange: (value: string) => void;
  /** Accessible name of the list. */
  label: string;
  /** The map client the list is read from; without one the list says the map cannot be read. */
  api?: WorldMapApi;
}

type Listing = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; index: WorldMapIndex };

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

export const AreaChecklist: React.FC<AreaChecklistProps> = ({ value, onChange, label, api }) => {
  const [listing, setListing] = React.useState<Listing>(api ? { state: 'loading' } : { state: 'failed' });
  const [filter, setFilter] = React.useState('');
  const picked = splitList(value);

  React.useEffect(() => {
    const controller = new AbortController();
    if (!api) return () => controller.abort();
    void api.getIndex(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setListing(result.ok ? { state: 'ready', index: result.value } : { state: 'failed' });
    });
    return () => controller.abort();
  }, [api]);

  const isPicked = (name: string): boolean => picked.some((p) => same(p, name));
  const toggle = (name: string): void => {
    onChange((isPicked(name) ? picked.filter((p) => !same(p, name)) : [...picked, name]).join(', '));
  };

  const groups = listing.state === 'ready' ? groupAreas(listing.index, filter) : [];

  return (
    <div>
      {picked.length > 0 ? (
        <div className={styles.chips} aria-label="Picked">
          {picked.map((name) => (
            <button
              key={name}
              type="button"
              className={styles.chip}
              onClick={() => toggle(name)}
              title="Remove"
              aria-label={`Remove ${name}`}
            >
              {name} ×
            </button>
          ))}
        </div>
      ) : (
        <div className={styles.desc}>None picked.</div>
      )}
      <PickerDropdown summary={`Pick areas (${picked.length} picked)`} label={label}>
        <input
          className={styles.input}
          type="text"
          value={filter}
          placeholder="Type to filter areas"
          aria-label="Filter areas"
          onChange={(e) => setFilter(e.target.value)}
        />
        <div className={styles.checklist} role="group" aria-label={label}>
          {listing.state === 'loading' ? <div className={styles.desc}>Loading the map&apos;s areas…</div> : null}
          {listing.state === 'failed' ? (
            <div className={styles.desc}>
              The map&apos;s areas could not be loaded. Picked areas can still be removed.
            </div>
          ) : null}
          {listing.state === 'ready' && groups.length === 0 ? (
            <div className={styles.desc}>No area matches.</div>
          ) : null}
          {groups.map((group) => (
            <div key={group.id}>
              <div className={styles.listHead}>{group.name}</div>
              {group.areas.map((area) => (
                <React.Fragment key={area.id}>
                  <label className={styles.checkboxRow}>
                    <input type="checkbox" checked={isPicked(area.name)} onChange={() => toggle(area.name)} />
                    <span>{area.name}</span>
                  </label>
                  {area.subzones.map((part) => (
                    <label key={part.id} className={`${styles.checkboxRow} ${styles.subItem}`}>
                      <input type="checkbox" checked={isPicked(part.name)} onChange={() => toggle(part.name)} />
                      <span>{part.name}</span>
                    </label>
                  ))}
                </React.Fragment>
              ))}
            </div>
          ))}
        </div>
      </PickerDropdown>
    </div>
  );
};

export default AreaChecklist;
