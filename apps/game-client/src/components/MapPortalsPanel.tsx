// apps/game-client/src/components/MapPortalsPanel.tsx
//
// The map window's "My portals": every fixed portal the player entered, each with what is wrong with it, if anything, with Edit and Delete. Adding
// and editing are MapFixtureModal's. Nothing here sends a command or starts a walk, and nothing leaves the browser.

import React from 'react';
import { buildIndex } from '@shatteredarchive/shattered-maps-core';
import styles from '../styles/WorldMapWindow.module.scss';
import type { WorldMapApi } from '../features/worldmap/api';
import type { OwnPortal, PortalStore } from '../features/worldmap/mine/portalStore';

export interface MapPortalsPanelProps {
  api: WorldMapApi;
  store: PortalStore;
  world: { id: string; label: string };
  /** Edit this portal (the window opens the fixtures of the room it starts in). */
  onEdit: (portal: OwnPortal) => void;
  onClose: () => void;
}

/** What the map says about a portal's two rooms now. */
interface Marks {
  missing: boolean;
  overrides: boolean;
}

async function marksOf(api: WorldMapApi, portals: readonly OwnPortal[], signal: AbortSignal): Promise<Map<string, Marks>> {
  const areas = new Map<string, { rooms: ReadonlySet<string>; typed: ReadonlySet<string> } | null | undefined>();
  for (const areaId of new Set(portals.flatMap((p) => [p.fromAreaId, p.toAreaId]))) {
    const result = await api.getArea(areaId, signal);
    if (result.ok)
      areas.set(areaId, {
        rooms: new Set(buildIndex(result.value.map).rooms.keys()),
        typed: new Set((result.value.map.typedLinks ?? []).map((t) => `${t.from}|${t.command}`)),
      });
    // an area that is gone says its rooms are gone; one that could not be read says nothing
    else areas.set(areaId, result.error.kind === 'http' && result.error.status === 404 ? null : undefined);
  }
  const gone = (areaId: string, roomId: string): boolean => {
    const area = areas.get(areaId);
    return area === null || (area !== undefined && !area.rooms.has(roomId));
  };
  return new Map(
    portals.map((p) => [
      p.id,
      {
        missing: gone(p.fromAreaId, p.from) || gone(p.toAreaId, p.to),
        overrides: areas.get(p.fromAreaId)?.typed.has(`${p.from}|${p.command}`) === true,
      },
    ]),
  );
}

const MapPortalsPanel: React.FC<MapPortalsPanelProps> = ({ api, store, world, onEdit, onClose }) => {
  const [mine, setMine] = React.useState<readonly OwnPortal[]>([]);
  const [marks, setMarks] = React.useState<ReadonlyMap<string, Marks>>(new Map());

  React.useEffect(() => {
    let live = true;
    const refresh = (): void => {
      void store.list(world.id).then((list) => {
        if (live) setMine(list);
      });
    };
    refresh();
    const off = store.subscribe((changed) => changed === world.id && refresh());
    return () => {
      live = false;
      off();
    };
  }, [store, world.id]);

  React.useEffect(() => {
    const controller = new AbortController();
    void marksOf(api, mine, controller.signal).then((found) => {
      if (!controller.signal.aborted) setMarks(found);
    });
    return () => controller.abort();
  }, [api, mine]);

  // the keyboard goes back to the game when the panel closes
  React.useEffect(() => () => document.getElementById('game-command-input')?.focus(), []);

  return (
    <div className={styles.addPanel} role="group" aria-label="My portals" data-ui>
      <h3>My portals</h3>
      <p>
        Portals you know of in {world.label === '' ? 'this game' : world.label}. To add one, press <strong>Add fixture…</strong> at the bottom of the map when
        you are in the room or have clicked it. They are saved in this browser only.
      </p>

      <div className={styles.addMine}>
        <strong>Saved ({mine.length})</strong>
        {mine.length === 0 ? (
          <p>No portals yet.</p>
        ) : (
          <ul aria-label="Saved portals">
            {mine.map((p) => (
              <li key={p.id}>
                <span>
                  <code>{p.command}</code>: {p.fromTitle} → {p.toTitle}
                  {marks.get(p.id)?.overrides && <em> · overrides the published portal</em>}
                  {marks.get(p.id)?.missing && <em> · room not on the map</em>}
                </span>
                <button type="button" aria-label={`Edit ${p.command} from ${p.fromTitle}`} disabled={marks.get(p.id)?.missing === true} onClick={() => onEdit(p)}>
                  Edit
                </button>
                <button type="button" aria-label={`Delete ${p.command} from ${p.fromTitle}`} onClick={() => void store.remove(world.id, p.id)}>
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={styles.addActions}>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
};

export default MapPortalsPanel;
