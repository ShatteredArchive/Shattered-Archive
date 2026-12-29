// apps/game-client/src/components/MapFixtureModal.tsx
//
// The fixtures of one room of the map, as the player records them: today only a fixed portal ("in this room, `enter <word>` comes out in that room").
// The room it comes out in is picked from select lists (area, then the exact room) over the published map with the player's own rooms in it, never
// typed: a room that is in neither has to be added to the player's map first. Nothing here sends a command, and nothing leaves the browser.
// Drawn on the page, not inside the map window, like the room description popup.

import React from 'react';
import { createPortal } from 'react-dom';
import type { MapFile } from '@shatteredarchive/shattered-maps-core';
import type { WorldMapApi } from '../features/worldmap/api';
import type { OwnPortal, PortalRefusal, PortalStore } from '../features/worldmap/mine/portalStore';
import { useResizableModal } from '../hooks/useResizableModal';
import { useWindowLayer } from '../hooks/useWindowLayer';
import styles from '../styles/MapRoomModal.module.scss';
import { ResizeGrip } from './ResizeGrip';

export interface FixtureRoom {
  roomId: string;
  title: string;
  areaId: string;
}

export interface MapFixtureModalProps {
  api: WorldMapApi;
  store: PortalStore;
  world: { id: string; label: string };
  /** The room whose fixtures these are. */
  room: FixtureRoom;
  /** A portal to open for editing straight away (from the list of all portals). */
  editId?: string;
  onClose: () => void;
  /** The room wanted is on no map yet: go and add it. */
  onAddRoom: () => void;
}

const REFUSALS: Record<PortalRefusal, string> = {
  keyword: 'Type the word you use with "enter" (letters, numbers, spaces, - and \').',
  room: 'Choose the room you come out in.',
  'same-room': 'A portal cannot lead to the room it is in.',
  duplicate: 'You already have a portal with that word in this room.',
  missing: 'That portal has been removed since you opened it.',
  storage: 'This browser could not save it.',
};

interface AreaChoice {
  id: string;
  name: string;
  continentId: string;
}

interface Choice {
  roomId: string;
  label: string;
  title: string;
}

/** Every room of the area, labelled so that rooms of one name can be told apart: the subzone and the exits, and a number when those match too. */
function roomChoices(map: MapFile, areaId: string, except: string): Choice[] {
  const rooms = map.continents
    .flatMap((c) => c.areas.filter((a) => a.id === areaId))
    .flatMap((a) => a.subzones.flatMap((s) => s.rooms.map((r) => ({ room: r, subzone: s.name }))))
    .filter(({ room }) => room.id !== except)
    .map(({ room, subzone }) => {
      const exits = Object.keys(room.exits).join(', ');
      return { roomId: room.id, title: room.title, label: `${room.title} · ${subzone}${exits ? ` · exits ${exits}` : ''}` };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
  const seen = new Map<string, number>();
  return rooms.map((choice) => {
    const n = (seen.get(choice.label) ?? 0) + 1;
    seen.set(choice.label, n);
    return n === 1 ? choice : { ...choice, label: `${choice.label} (${n})` };
  });
}

const MapFixtureModal: React.FC<MapFixtureModalProps> = ({ api, store, world, room, editId, onClose, onAddRoom }) => {
  const [portals, setPortals] = React.useState<readonly OwnPortal[]>([]);
  const [areas, setAreas] = React.useState<AreaChoice[]>([]);
  const [continents, setContinents] = React.useState<{ id: string; name: string }[]>([]);
  const [published, setPublished] = React.useState<string[]>([]);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [keyword, setKeyword] = React.useState('');
  const [areaId, setAreaId] = React.useState('');
  const [choices, setChoices] = React.useState<{ areaId: string; rooms: Choice[] } | null>(null);
  const [to, setTo] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);

  const edit = (portal: OwnPortal): void => {
    setEditing(portal.id);
    setKeyword(portal.command.replace(/^enter /, ''));
    setAreaId(portal.toAreaId);
    setTo(portal.to);
    setError(null);
  };
  const clear = (): void => {
    setEditing(null);
    setKeyword('');
    setAreaId('');
    setTo('');
    setError(null);
  };

  // the portals that start in this room; the one asked for is opened once it has been read
  const opened = React.useRef(false);
  React.useEffect(() => {
    let live = true;
    const refresh = (): void => {
      void store.list(world.id).then((list) => {
        if (!live) return;
        const here = list.filter((p) => p.from === room.roomId);
        setPortals(here);
        const asked = here.find((p) => p.id === editId);
        if (asked && !opened.current) {
          opened.current = true;
          edit(asked);
        }
      });
    };
    refresh();
    const off = store.subscribe((changed) => changed === world.id && refresh());
    return () => {
      live = false;
      off();
    };
  }, [store, world.id, room.roomId, editId]);

  React.useEffect(() => {
    const controller = new AbortController();
    void api.getIndex(controller.signal).then((index) => {
      if (controller.signal.aborted) return;
      if (!index.ok) return setError('The list of areas could not be read.');
      setContinents(index.value.continents.map((c) => ({ id: c.id, name: c.name })));
      setAreas(index.value.areas.map((a) => ({ id: a.id, name: a.name, continentId: a.continentId })));
    });
    // what the map itself already lists in this room, so a word the player types is known to replace it
    void api.getArea(room.areaId, controller.signal).then((area) => {
      if (controller.signal.aborted || !area.ok) return;
      setPublished((area.value.map.typedLinks ?? []).filter((t) => t.from === room.roomId).map((t) => t.command));
    });
    return () => controller.abort();
  }, [api, room.areaId, room.roomId]);

  React.useEffect(() => {
    if (areaId === '') return undefined;
    const controller = new AbortController();
    void api.getArea(areaId, controller.signal).then((area) => {
      if (controller.signal.aborted) return;
      if (!area.ok) return setError('That area could not be read.');
      setChoices({ areaId, rooms: roomChoices(area.value.map, areaId, room.roomId) });
    });
    return () => controller.abort();
  }, [api, areaId, room.roomId]);

  // the keyboard goes back to the game when the popup closes
  React.useEffect(() => () => document.getElementById('game-command-input')?.focus(), []);

  const layer = useWindowLayer({ open: true, onEscape: onClose });
  const { attach: resizeAttach, style: resizeStyle, gripProps: resizeGrip } = useResizableModal({
    storageKey: 'shatteredarchive:modal-size:MapFixtureModal:v1',
    centered: true,
  });

  // rooms of the area chosen now; a list still on its way for it shows as none
  const rooms = choices !== null && choices.areaId === areaId ? choices.rooms : [];

  const submit = async (): Promise<void> => {
    const target = rooms.find((r) => r.roomId === to);
    if (!target) return setError(REFUSALS.room);
    const spec = {
      keyword,
      from: room.roomId,
      fromTitle: room.title,
      fromAreaId: room.areaId,
      to: target.roomId,
      toTitle: target.title,
      toAreaId: areaId,
      at: new Date().toISOString().slice(0, 10),
    };
    const result = editing === null ? await store.add(world.id, spec) : await store.update(world.id, editing, spec);
    if (!result.ok) return setError(REFUSALS[result.reason]);
    clear();
  };

  return createPortal(
    <div className={styles.backdrop} style={{ zIndex: layer.zIndex }}>
      <div ref={resizeAttach} className={styles.modal} role="dialog" aria-modal="true" aria-label="Room fixtures" style={resizeStyle} data-ui>
        <header className={styles.header}>
          <div className={styles.title}>Fixtures in {room.title}</div>
          <button type="button" className={styles.close} aria-label="Close the fixtures" onClick={onClose}>
            ✕
          </button>
        </header>
        <div className={`${styles.body} ${styles.form}`}>
          <p className={styles.note}>Saved in this browser only, for {world.label === '' ? 'this game' : world.label}. Routes use them.</p>
          {published.length > 0 && (
            <p className={styles.note}>The map already has: {published.join(', ')}. A portal of yours with the same word takes its place for you.</p>
          )}
          {portals.length > 0 && (
            <ul aria-label="Portals in this room">
              {portals.map((p) => (
                <li key={p.id}>
                  <span>
                    <code>{p.command}</code> → {p.toTitle}
                  </span>
                  <span>
                    <button type="button" aria-label={`Edit ${p.command}`} onClick={() => edit(p)}>
                      Edit
                    </button>{' '}
                    <button
                      type="button"
                      aria-label={`Remove ${p.command}`}
                      onClick={() => {
                        if (editing === p.id) clear();
                        void store.remove(world.id, p.id);
                      }}
                    >
                      Remove
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <fieldset>
              <legend>{editing === null ? 'Add a fixture' : 'Edit the fixture'}</legend>
              <div className={styles.rows}>
                <label htmlFor="fixture-type">Fixture</label>
                <select id="fixture-type" defaultValue="portal">
                  <option value="portal">Portal</option>
                </select>
                <label htmlFor="fixture-word">Enter what</label>
                <input id="fixture-word" type="text" maxLength={80} placeholder="mirror" autoFocus value={keyword} onChange={(e) => setKeyword(e.target.value)} />
                <label htmlFor="fixture-area">Comes out in</label>
                <select
                  id="fixture-area"
                  value={areaId}
                  onChange={(e) => {
                    setAreaId(e.target.value);
                    setTo('');
                    setError(null);
                  }}
                >
                  <option value="">Choose an area…</option>
                  {continents.map((c) => (
                    <optgroup key={c.id} label={c.name}>
                      {areas
                        .filter((a) => a.continentId === c.id)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
                <label htmlFor="fixture-room">Exact room</label>
                <select id="fixture-room" value={to} disabled={rooms.length === 0} onChange={(e) => setTo(e.target.value)}>
                  <option value="">Choose a room…</option>
                  {rooms.map((r) => (
                    <option key={r.roomId} value={r.roomId}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            </fieldset>
            <div className={styles.actions}>
              <button type="submit">{editing === null ? 'Add portal' : 'Save changes'}</button>
              {editing !== null && (
                <button type="button" onClick={clear}>
                  Cancel the edit
                </button>
              )}
              <button type="button" onClick={onClose}>
                Close
              </button>
            </div>
          </form>

          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}

          <p className={styles.note}>
            Room not in the lists? It has to be on your map first.{' '}
            <button type="button" onClick={onAddRoom}>
              Add a room…
            </button>
          </p>
        </div>
        <ResizeGrip {...resizeGrip} />
      </div>
    </div>,
    document.body,
  );
};

export default MapFixtureModal;
