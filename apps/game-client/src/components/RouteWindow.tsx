// apps/game-client/src/components/RouteWindow.tsx
//
// The route window: the way to the destination in a window of its own, independent of the map window (it stays open when the map closes) and placed
// anywhere in the client: dragged by its header, resized from its corner, kept inside the page and remembered. It shows the next step, the rest folded
// (MapRoutePanel), and at the bottom the room or area selected on the map with the Route button, and Walk (Stop while walking) for the route shown.
// Selecting a room only offers it (features/worldmap/route/candidate.ts); pressing Route is what sets the destination.
// Fog of war applies here as in the map: a step names a room only when the account has visited it (C2).

import React from 'react';
import { useFloatingPanel } from '../hooks/useFloatingPanel';
import { useWindowLayer } from '../hooks/useWindowLayer';
import type { WorldMapApi } from '../features/worldmap/api';
import { useVisited } from '../features/worldmap/fog/useVisited';
import type { VisitStore } from '../features/worldmap/fog/visits';
import { sharedSettings, type SettingsStore } from '../features/worldmap/settings';
import {
  sharedGateStore,
  sharedRouteWalker,
  sharedTaleGuide,
  sharedWorldMapApi,
  useRoute,
  type WorldMapRoute,
} from '../features/worldmap/useWorldMap';
import type { TaleGuide } from '../features/worldmap/route/taleGuide';
import { currentScope } from '../features/worldmap/fog/identity';
import type { GateRecord, GateStore } from '../features/worldmap/route/gateRecords';
import { useActiveMapWorld, type MapWorld } from '../features/worldmap/world';
import { sharedCandidate, useCandidate, type CandidateStore } from '../features/worldmap/route/candidate';
import { sharedRouteWindow, useRouteWindowOpen, type RouteWindowStore } from '../features/worldmap/route/routeWindow';
import type { RouteWalker } from '../features/worldmap/route/routeWalker';
import { allowPatch } from '../features/worldmap/route/routeSettings';
import route from '../styles/MapRoutePanel.module.scss';
import styles from '../styles/RouteWindow.module.scss';
import MapRoutePanel from './MapRoutePanel';
import MapRouteSettings from './MapRouteSettings';

export interface RouteWindowProps {
  /** Tests give their own; the page uses the shared ones. */
  route?: WorldMapRoute;
  candidate?: CandidateStore;
  store?: RouteWindowStore;
  api?: WorldMapApi;
  settings?: SettingsStore;
  visits?: VisitStore;
  walker?: RouteWalker;
  /** The tale being followed; the page's one by default. */
  tales?: TaleGuide;
  /** The recorded gates; this browser's by default. */
  gates?: GateStore;
}

/** The smallest the window goes: the header, one line of the next step and the bottom row still fit. */
const LIMITS = { minWidth: 220, minHeight: 100 } as const;
const INITIAL = { width: 320, height: 200 } as const;
const STORAGE_KEY = 'shatteredarchive:routewindow:v1';
/** Below this height the walk line would push the bottom row, and Stop with it, out of the window. */
const SHORT_HEIGHT = 150;

// Keyed by the world, like the map window: a window opened on one world's route never carries it into another's.
const RouteWindow: React.FC<RouteWindowProps> = (props) => {
  const world = useActiveMapWorld();
  const open = useRouteWindowOpen(props.store);
  return open ? <OpenRouteWindow key={world.id} {...props} world={world} /> : null;
};

const OpenRouteWindow: React.FC<RouteWindowProps & { world: MapWorld }> = ({
  route: injectedRoute,
  candidate: injectedCandidate,
  store: injectedStore,
  api: injectedApi,
  settings: injectedSettings,
  visits,
  walker: injectedWalker,
  tales: injectedTales,
  gates: injectedGates,
  world,
}) => {
  const store = injectedStore ?? sharedRouteWindow();
  const sharedRoute = useRoute();
  const guide = injectedRoute ?? sharedRoute;
  const candidate = useCandidate(injectedCandidate ?? sharedCandidate());
  const api = React.useMemo(() => injectedApi ?? sharedWorldMapApi(world), [injectedApi, world]);
  const settingsStore = injectedSettings ?? sharedSettings();
  const prefs = React.useSyncExternalStore(settingsStore.subscribe, settingsStore.get);
  const visited = useVisited(prefs.fog, world.id, visits);
  // a step ahead names a room only when fog lets the player see it: the rooms the account has visited
  const visible = React.useMemo(() => (visited ? new Set(visited.keys()) : null), [visited]);

  const panel = useFloatingPanel({ storageKey: STORAGE_KEY, initial: INITIAL, limits: LIMITS });
  const { x, y, width, height } = panel.geometry;
  const [options, setOptions] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const destination = 'destination' in guide.state ? guide.state.destination : null;

  // bound while the window is open: closing it ends a walk, so the character never moves with no Stop button on screen
  const walker = injectedWalker ?? sharedRouteWalker(world);
  React.useEffect(() => walker.bind(), [walker]);
  const walk = React.useSyncExternalStore(walker.subscribe, walker.get);
  // a short window has room for one thing only: how a walk ended. The Stop button says a walk is on, and Walk's tooltip why it is greyed out
  const short = height < SHORT_HEIGHT;
  const walkLine = short
    ? walk.notice
    : walk.walking
      ? 'Walking… Stop or the emergency stop ends it.'
      : (walk.notice ?? (guide.state.phase === 'route' ? walk.blocked : null));

  const taleGuide = injectedTales ?? sharedTaleGuide();
  const tale = React.useSyncExternalStore(taleGuide.subscribe, taleGuide.get);
  const follow = (taleId: string): void => {
    if (taleGuide.start(taleId)) setOptions(false);
  };

  // read while the options are shown, for the character playing then
  const gateStore = injectedGates ?? sharedGateStore();
  const [gates, setGates] = React.useState<readonly GateRecord[]>([]);
  React.useEffect(() => {
    if (!options) return undefined;
    let open = true;
    const load = (): void => {
      void gateStore.list(currentScope(world.id)).then((records) => {
        if (open) setGates(records);
      });
    };
    load();
    const off = gateStore.subscribe(load);
    return () => {
      open = false;
      off();
    };
  }, [options, gateStore, world.id]);
  const forget = (record: GateRecord): void => void gateStore.forget(currentScope(world.id), record);

  const close = (): void => store.close();
  const escape = (): void => (options ? setOptions(false) : close());
  const layer = useWindowLayer({ open: true, onEscape: escape });

  const press = (): void => {
    if (candidate === null) return;
    const built = candidate.build();
    if (built === null) return setNotice('That area has no room to go to.');
    setNotice(null);
    guide.setDestination(built);
  };

  return (
    <div
      className={styles.window}
      role="dialog"
      aria-label="Route"
      data-ui
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        escape();
      }}
      onPointerDownCapture={layer.bringToFront}
      style={{ position: 'fixed', left: x, top: y, width, height, zIndex: layer.zIndex }}
    >
      <div className={styles.header} onPointerDown={panel.onHeaderPointerDown}>
        <span className={styles.title}>{options ? 'Route options' : 'Route'}</span>
        <span className={styles.buttons}>
          {options ? (
            <button
              type="button"
              className={styles.iconButton}
              aria-label="Back to the route"
              title="Back to the route"
              onClick={() => setOptions(false)}
            >
              ‹
            </button>
          ) : (
            <button
              type="button"
              className={styles.iconButton}
              aria-label="Route options"
              title="Route options"
              onClick={() => setOptions(true)}
            >
              ⚙
            </button>
          )}
          <button type="button" className={styles.iconButton} aria-label="Close the route window" onClick={close}>
            ×
          </button>
        </span>
      </div>

      <div className={styles.body}>
        {options ? (
          <MapRouteSettings
            api={api}
            settings={guide.settings}
            onChange={guide.setSettings}
            onReset={guide.resetSettings}
            tales={{ list: taleGuide.tales, followed: tale.phase === 'following' ? tale.taleId : null, follow }}
            gates={{ records: gates, forget }}
          />
        ) : (
          <MapRoutePanel
            state={guide.state}
            settings={guide.settings}
            visible={visible}
            tale={{ state: tale, next: taleGuide.next, stop: taleGuide.stop }}
            onAllow={(lifted) => guide.setSettings(allowPatch(lifted))}
          />
        )}
      </div>

      {!options && walkLine && (
        <div
          className={short ? `${styles.walkLine} ${styles.oneLine}` : styles.walkLine}
          data-testid="walk-line"
          role="note"
          title={walkLine}
        >
          {walkLine}
        </div>
      )}

      {!options && (
        <div className={styles.footer}>
          <span className={styles.selected} role="status" aria-live="polite">
            {notice ??
              (candidate ? (
                <>
                  Selected: <strong>{candidate.label}</strong>
                </>
              ) : (
                'Select a room on the map.'
              ))}
          </span>
          {destination && (
            <button type="button" className={route.action} onClick={guide.clearDestination}>
              Clear
            </button>
          )}
          <button
            type="button"
            className={`${route.action} ${styles.primary}`}
            disabled={candidate === null}
            onClick={press}
          >
            Route
          </button>
          {walk.walking ? (
            <button type="button" className={`${route.action} ${styles.stop}`} onClick={walker.stop}>
              Stop
            </button>
          ) : (
            destination && (
              <button
                type="button"
                className={route.action}
                disabled={walk.blocked !== null}
                title={walk.blocked ?? 'Walk the route, one move at a time'}
                onClick={walker.start}
              >
                Walk
              </button>
            )
          )}
        </div>
      )}
      <div
        className={styles.resize}
        onPointerDown={panel.onResizePointerDown}
        aria-hidden="true"
        title="Drag to resize"
      />
    </div>
  );
};

export default RouteWindow;
