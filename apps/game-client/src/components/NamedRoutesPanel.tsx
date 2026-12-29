// apps/game-client/src/components/NamedRoutesPanel.tsx
//
// The map window's "My routes": save the route that is shown, record a walk, and follow, rename, mark, record again or delete what is saved. Following
// only sets the destination (the route window shows it and Walk starts it); recording only listens. Nothing here sends a command.

import React from 'react';
import { SUBMISSION_LIMITS, buildIndex, type NamedRoute } from '@shatteredarchive/shattered-maps-core';
import styles from '../styles/WorldMapWindow.module.scss';
import form from '../styles/MapRoomModal.module.scss';
import type { WorldMapApi } from '../features/worldmap/api';
import type { Destination } from '../features/worldmap/route/destination';
import { namedRouteDestination } from '../features/worldmap/route/namedRouteFollow';
import type { NamedRouteRecorder } from '../features/worldmap/route/namedRouteRecorder';
import type { NamedRouteRefusal, NamedRouteStore } from '../features/worldmap/route/namedRoutes';
import type { NamedRouteMode } from '../features/worldmap/route/routeSettings';

export interface NamedRoutesPanelProps {
  api: WorldMapApi;
  store: NamedRouteStore;
  recorder: NamedRouteRecorder;
  world: { id: string; label: string };
  /** The route on screen, which can be saved; null when none is shown. */
  shown: { rooms: readonly string[]; areaIds: readonly string[] } | null;
  mode: NamedRouteMode;
  onMode: (mode: NamedRouteMode) => void;
  onFollow: (destination: Destination) => void;
  onClose: () => void;
}

const REFUSALS: Record<NamedRouteRefusal, string> = {
  invalid: 'That is not a route that can be saved: it needs a name and at least two rooms.',
  duplicate: 'You already have a route with that name.',
  full: 'You have as many routes as can be saved. Delete one first.',
  missing: 'That route is no longer saved.',
  storage: 'This browser would not save it.',
};

/** Room id to title, for every room of these areas; an area that cannot be read is left out and counted as unknown, not as gone. */
async function titlesOf(api: WorldMapApi, areaIds: readonly string[], signal: AbortSignal): Promise<{ titles: Map<string, string>; unread: Set<string> }> {
  const titles = new Map<string, string>();
  const unread = new Set<string>();
  for (const areaId of areaIds) {
    const area = await api.getArea(areaId, signal);
    if (area.ok) for (const [id, { room }] of buildIndex(area.value.map).rooms) titles.set(id, room.title);
    else if (!(area.error.kind === 'http' && area.error.status === 404)) unread.add(areaId);
  }
  return { titles, unread };
}

const NamedRoutesPanel: React.FC<NamedRoutesPanelProps> = ({ api, store, recorder, world, shown, mode, onMode, onFollow, onClose }) => {
  const [routes, setRoutes] = React.useState<readonly NamedRoute[]>([]);
  const [rooms, setRooms] = React.useState<{ titles: ReadonlyMap<string, string>; unread: ReadonlySet<string> } | null>(null);
  const [name, setName] = React.useState('');
  const [open, setOpen] = React.useState<string | null>(null);
  const [renaming, setRenaming] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [shared, setShared] = React.useState<readonly NamedRoute[]>([]);
  const recording = React.useSyncExternalStore(recorder.subscribe, recorder.get, recorder.get);

  React.useEffect(() => {
    let live = true;
    const refresh = (): void => {
      void store.list(world.id).then((list) => {
        if (live) setRoutes(list);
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
    void titlesOf(api, [...new Set(routes.flatMap((r) => r.areaIds))], controller.signal).then((found) => {
      if (!controller.signal.aborted) setRooms(found);
    });
    return () => controller.abort();
  }, [api, routes]);

  React.useEffect(() => {
    const controller = new AbortController();
    void api.getRoutes?.(controller.signal).then((found) => {
      if (found.ok && !controller.signal.aborted) setShared(found.value);
    });
    return () => controller.abort();
  }, [api]);

  /** A published route kept as one's own, marked with what it came from so that sending it back proposes a correction. */
  const copy = async (route: NamedRoute): Promise<void> => {
    const { id, ...rest } = route;
    report(await store.add(world.id, { ...rest, publishedId: id }));
  };

  // the keyboard goes back to the game when the panel closes
  React.useEffect(() => () => document.getElementById('game-command-input')?.focus(), []);

  const titleOf = (room: string): string => rooms?.titles.get(room) ?? 'a room not on the map';
  const broken = (route: NamedRoute): boolean =>
    rooms !== null && !route.areaIds.some((a) => rooms.unread.has(a)) && route.rooms.some((r) => !rooms.titles.has(r));

  const report = (result: { ok: true } | { ok: false; reason: NamedRouteRefusal }): boolean => {
    setError(result.ok ? null : REFUSALS[result.reason]);
    return result.ok;
  };

  /** What was recorded or is shown, saved under the name typed (or over the route being recorded again, keeping its name). */
  const save = async (walk: { rooms: readonly string[]; areaIds: readonly string[] }, replaces: string | null): Promise<boolean> => {
    const old = routes.find((r) => r.id === replaces);
    const spec = {
      name: old?.name ?? name,
      rooms: [...walk.rooms],
      areaIds: [...walk.areaIds],
      waypoints: old ? old.waypoints.filter((w) => walk.rooms.includes(w)) : [],
      ...(old?.publishedId === undefined ? {} : { publishedId: old.publishedId }),
    };
    const saved = report(old ? await store.update(world.id, old.id, spec) : await store.add(world.id, spec));
    if (saved) setName('');
    return saved;
  };

  const change = async (route: NamedRoute, patch: Partial<NamedRoute>): Promise<void> => {
    const { id, ...rest } = { ...route, ...patch };
    report(await store.update(world.id, id, rest));
  };

  const replaced = routes.find((r) => r.id === recording.replaces);

  return (
    <div className={`${styles.addPanel} ${form.form}`} role="group" aria-label="My routes" data-ui>
      <h3>My routes</h3>
      <p>Routes of your own in {world.label === '' ? 'this game' : world.label}, saved in this browser only.</p>

      <label>
        Name{' '}
        <input type="text" value={name} maxLength={SUBMISSION_LIMITS.routeName} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className={form.actions}>
        <button type="button" disabled={shown === null || shown.rooms.length < 2 || recording.recording} onClick={() => shown && void save(shown, null)}>
          Save the route shown
        </button>
        {recording.recording ? (
          <button type="button" onClick={() => recorder.stop()}>
            Stop recording
          </button>
        ) : (
          <button type="button" onClick={() => recorder.start()}>
            Record a walk
          </button>
        )}
      </div>
      {recording.recording && (
        <p role="status">
          Recording{replaced ? ` “${replaced.name}” again` : ''}: {recording.rooms.length} room{recording.rooms.length === 1 ? '' : 's'}. Walk the way, then stop.
        </p>
      )}
      {recording.ended !== null && <p className={form.error}>{recording.ended}</p>}
      {!recording.recording && recording.rooms.length > 1 && (
        <div className={form.actions}>
          <button type="button" onClick={() => void save(recording, recording.replaces).then((saved) => saved && recorder.clear())}>
            {replaced ? `Replace “${replaced.name}” with the walk` : `Save the walk of ${recording.rooms.length} rooms`}
          </button>
          <button type="button" onClick={() => recorder.clear()}>
            Discard it
          </button>
        </div>
      )}
      {error !== null && (
        <p className={form.error} role="alert">
          {error}
        </p>
      )}

      <fieldset>
        <legend>Following a route</legend>
        <label>
          <input type="radio" name="named-route-mode" checked={mode === 'exact'} onChange={() => onMode('exact')} /> Exactly the saved steps
        </label>{' '}
        <label>
          <input type="radio" name="named-route-mode" checked={mode === 'waypoints'} onChange={() => onMode('waypoints')} /> Any way through its marked rooms
        </label>
      </fieldset>

      {routes.length === 0 ? (
        <p>No routes yet.</p>
      ) : (
        <ul aria-label="Saved routes">
          {routes.map((route) => (
            <li key={route.id}>
              <span>
                <strong>{route.name}</strong>: {route.rooms.length} rooms
                {broken(route) && <em> · some of its rooms are not on the map</em>}
              </span>
              <button type="button" aria-label={`Follow ${route.name}`} onClick={() => onFollow(namedRouteDestination(route, mode))}>
                Follow
              </button>
              <button
                type="button"
                aria-label={`Edit ${route.name}`}
                aria-expanded={open === route.id}
                onClick={() => {
                  setOpen(open === route.id ? null : route.id);
                  setRenaming(route.name);
                  setError(null);
                }}
              >
                Edit
              </button>
              <button type="button" aria-label={`Delete ${route.name}`} onClick={() => void store.remove(world.id, route.id)}>
                Delete
              </button>
              {open === route.id && (
                <fieldset>
                  <legend>{route.name}</legend>
                  <label>
                    New name{' '}
                    <input type="text" value={renaming} maxLength={SUBMISSION_LIMITS.routeName} onChange={(e) => setRenaming(e.target.value)} />
                  </label>
                  <div className={form.actions}>
                    <button type="button" onClick={() => void change(route, { name: renaming })}>
                      Rename
                    </button>
                    <button type="button" disabled={recording.recording} onClick={() => recorder.start(route.id)}>
                      Record again from here
                    </button>
                  </div>
                  <p>Marked rooms are the ones a way through them has to pass.</p>
                  <ol>
                    {route.rooms.map((room, i) => (
                      <li key={`${room}-${i}`}>
                        <label>
                          <input
                            type="checkbox"
                            checked={route.waypoints.includes(room)}
                            disabled={!route.waypoints.includes(room) && route.waypoints.length >= SUBMISSION_LIMITS.waypoints}
                            onChange={(e) => void change(route, { waypoints: e.target.checked ? [...route.waypoints, room] : route.waypoints.filter((w) => w !== room) })}
                          />{' '}
                          {titleOf(room)}
                        </label>
                      </li>
                    ))}
                  </ol>
                </fieldset>
              )}
            </li>
          ))}
        </ul>
      )}

      {shared.length > 0 && (
        <>
          <h4>Shared routes</h4>
          <ul aria-label="Shared routes">
            {shared.map((route) => (
              <li key={route.id}>
                <span>
                  <strong>{route.name}</strong>: {route.rooms.length} rooms
                </span>
                <button type="button" aria-label={`Follow ${route.name}`} onClick={() => onFollow(namedRouteDestination(route, mode))}>
                  Follow
                </button>
                <button type="button" aria-label={`Copy ${route.name} to my routes`} onClick={() => void copy(route)}>
                  Copy to mine
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className={form.actions}>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
};

export default NamedRoutesPanel;
