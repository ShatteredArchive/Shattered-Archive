// apps/game-client/src/components/WorldMapWindow.tsx
//
// The map window: a floating, movable, resizable window (no backdrop; the game behind it stays usable) showing the published map of the area the
// player is in, with their room marked. PRODUCTION feature, not flag-gated: it reads only the audited layer from the C# site.
//
// What it does, in the order a player meets it:
//   - Opens beside the terminal (in the black space left of the right sidebar) and remembers where it was put and how big.
//   - Follows the player: the picture centres on their room and on their floor as they walk. Panning (drag), choosing a floor or looking at
//     another area stops the following; the Me button (or Reset view) brings it back.
//   - Pan by dragging, zoom with the wheel (around the pointer) or the + - buttons, Fit shows the whole floor. Arrow keys, + -, PageUp/PageDown
//     and Home do the same from the keyboard.
//   - Floors: a slim strip at the left edge lists the floors of the area; the floors above and below the chosen one are drawn behind it, offset
//     and more transparent the further away (the renderer's ghost floors); a ghost room can be clicked to go to its floor. The gear sets how
//     many other floors show (none, nearby, all), and labels.
//   - Browse areas (☰) as a list or a continent picture. With fog on, Peek shows what fog hides, dimmed, and records nothing.
//   - Find a room (the magnifier) searches by part of a name (MapRoomSearch); the area chosen opens with its matches ringed.
//   - An exit that leaves the area is an arrow you can click: the neighbouring area opens at that room, and Reset view comes back. The room it
//     lands in is drawn faintly past the edge with its name and area, and clicks the same way.
//   - A selected room has a Description button, which opens its text in a popup (MapRoomModal).
//   - Route: the fastest way to a destination is drawn over the picture (a line and a ring). It is written in the route window (RouteWindow), a window
//     of its own that the toolbar button opens and shuts; this window only offers the selected room or area to it (route/candidate.ts), and Go on a
//     search match or an area row sets the destination at once. The route comes from the route service (features/worldmap/route).
//
// The picture is the shared renderer's SVG put in with dangerouslySetInnerHTML ON PURPOSE: renderSvg escapes every string it writes (titles come
// from game text), writes no script, style sheet or external reference. Nothing else from the map is written as markup. See docs/shattered-maps/surfaces.md.

import React from 'react';
import { applyFog, buildIndex, marksOfSvg, renderSvg, sectorsOfSvg, sliceMap } from '@shatteredarchive/shattered-maps-core';
import styles from '../styles/WorldMapWindow.module.scss';
import { useFloatingPanel } from '../hooks/useFloatingPanel';
import { useWindowLayer } from '../hooks/useWindowLayer';
import type { ApiResult, LoadedArea, WorldMapApi } from '../features/worldmap/api';
import {
  FLOORS_LABELS,
  FOG_LABELS,
  GHOSTS_BY_MODE,
  sharedSettings,
  type FloorsMode,
  type FogMode,
  type MapSettings,
  type SettingsStore,
} from '../features/worldmap/settings';
import type { Location, WorldMapSession } from '../features/worldmap/session';
import type { Observed } from '../features/worldmap/mine/draft';
import type { LayerStore } from '../features/worldmap/mine/layerStore';
import { sharedLayerStore, sharedPortalStore } from '../features/worldmap/mine/shared';
import { useVisited } from '../features/worldmap/fog/useVisited';
import type { VisitStore } from '../features/worldmap/fog/visits';
import type { BackupApi } from '../features/worldmap/sync/backup';
import MapBackupSection from './MapBackupSection';
import MapForgetSection from './MapForgetSection';
import MapWorldPicker from './MapWorldPicker';
import { getRoomData } from '../features/room/roomDataStore';
import AddRoomPanel from './AddRoomPanel';
import MapFixtureModal, { type FixtureRoom } from './MapFixtureModal';
import MapPortalsPanel from './MapPortalsPanel';
import NamedRoutesPanel from './NamedRoutesPanel';
import SubmitPanel, { type SubmissionCloud } from './SubmitPanel';
import { sharedRouteRecorder } from '../features/worldmap/route/namedRouteRecorder';
import { sharedNamedRoutes, type NamedRouteStore } from '../features/worldmap/route/namedRoutes';
import { sharedPositionService } from '../features/worldmap/useWorldMap';
import type { PortalStore } from '../features/worldmap/mine/portalStore';
import HelpInfoButton from './HelpInfoButton';
import MapAreaPicker from './MapAreaPicker';
import MapHelp from './MapHelp';
import MapLegend, { type Overlay } from './MapLegend';
import MapRoomModal from './MapRoomModal';
import MapRoomSearch, { type PickedMatches } from './MapRoomSearch';
import MapTutorialCard from './MapTutorialCard';
import {
  sharedWorldMapApi,
  useRoute,
  useWorldMapPosition,
  type WorldMapRoute,
  type WorldMapView,
} from '../features/worldmap/useWorldMap';
import { sharedCandidate, type CandidateStore } from '../features/worldmap/route/candidate';
import { withRouteBeyond } from '../features/worldmap/route/routeBeyond';
import type { Destination } from '../features/worldmap/route/destination';
import { areaDestination, continentDestination, roomDestination, subzoneDestination } from '../features/worldmap/route/destinations';
import { sharedRouteWindow, useRouteWindowOpen, type RouteWindowStore } from '../features/worldmap/route/routeWindow';
import { busiestMatch, marksNote, matchFloors } from '../features/worldmap/search';
import { useActiveMapWorld, type MapWorld } from '../features/worldmap/world';
import {
  IDENTITY,
  OPENING,
  MAX_SCALE,
  centerOn,
  MIN_SCALE,
  fit,
  panBy,
  placeView,
  zoomAt,
  type PicturePoint as Point,
  type PictureRect as Rect,
  type Size,
  type View,
} from '@shatteredarchive/shattered-maps-core';
import {
  floorLabel,
  floorName,
  polygonCenter,
  polygonDot,
  MAX_DOTS,
  MIN_DOT_CONFIDENCE,
  type Dot,
} from '../features/worldmap/roomDots';

type Located = Extract<Location, { status: 'located' }>;

const LIMITS = { minWidth: 300, minHeight: 240 } as const;
const SIZE = { width: 460, height: 380 } as const;
const FALLBACK_BOX: Size = { width: SIZE.width, height: SIZE.height - 70 };
const ZOOM_STEP = 1.25;
const KEY_PAN = 48;
/** A press that moves less than this is a click, not the start of a drag. */
const DRAG_SLOP = 4;

/** Beside the terminal: just left of the right sidebar, near the top (the black space of the terminal). */
function defaultGeometry(): { width: number; height: number; x: number; y: number } {
  let right = window.innerWidth;
  try {
    const pane = document.querySelector('[class*="rightPane"]');
    const left = pane?.getBoundingClientRect().left;
    if (typeof left === 'number' && left > 0) right = left;
  } catch {
    // no layout to measure: use the viewport's edge
  }
  return { ...SIZE, x: Math.max(8, right - SIZE.width - 24), y: 56 };
}

function floorsOf(area: LoadedArea): number[] {
  const set = new Set<number>();
  for (const c of area.map.continents as { areas: { subzones: { rooms: { coords?: { z?: number } }[] }[] }[] }[]) {
    for (const a of c.areas)
      for (const s of a.subzones) for (const r of s.rooms) if (r.coords) set.add(r.coords.z ?? 0);
  }
  return [...set].sort((a, b) => b - a);
}

function roomFloor(area: LoadedArea, roomId: string): number | null {
  for (const c of area.map.continents as {
    areas: { subzones: { rooms: { id: string; coords?: { z?: number } }[] }[] }[];
  }[]) {
    for (const a of c.areas)
      for (const s of a.subzones)
        for (const r of s.rooms) if (r.id === roomId) return r.coords ? (r.coords.z ?? 0) : null;
  }
  return null;
}

/** The rooms of the area with a stair up or down: their tiles carry arrows in the middle. */
function roomsWithStairs(area: LoadedArea): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const continent of area.map.continents)
    for (const part of continent.areas)
      for (const subzone of part.subzones)
        for (const room of subzone.rooms)
          if (room.exits?.U !== undefined || room.exits?.D !== undefined) ids.add(room.id);
  return ids;
}

function roomOf(area: LoadedArea, roomId: string): { title: string; exits: string[] } | null {
  for (const c of area.map.continents as {
    areas: { subzones: { rooms: { id: string; title?: string; exits: Record<string, string> }[] }[] }[];
  }[]) {
    for (const a of c.areas) {
      for (const s of a.subzones)
        for (const r of s.rooms)
          if (r.id === roomId) return { title: r.title || '(no title)', exits: Object.keys(r.exits) };
    }
  }
  return null;
}

function statusText(
  view: WorldMapView,
  located: Located | null,
  viewing: { area: LoadedArea } | null,
  z: number | null,
): string {
  const floor = z === null ? '' : ` · ${floorName(z)}`;
  if (viewing) return `Looking at ${viewing.area.name}${floor}`;
  if (view.phase === 'idle') return 'Walk into a room to see where you are.';
  if (view.phase === 'loading') return located ? `${located.area.name}${floor} · looking…` : 'Looking…';
  const l = view.location;
  switch (l.status) {
    case 'located':
      return `${
        l.sure
          ? 'You are here'
          : l.roomIds.length > 1
            ? `One of ${l.roomIds.length} rooms (the biggest chance is the tightest dot)`
            : 'You are probably here'
      }${floor}`;
    case 'unmapped':
      return located
        ? `Not on the map yet · last seen in ${located.area.name}`
        : `"${view.title}" is not on the map yet.`;
    case 'ambiguous':
      return `Several places are called "${view.title}": ${l.areas.map((a) => a.name).join(', ')}.`;
    default:
      return l.reason === 'not-published'
        ? 'No map has been published yet.'
        : l.reason === 'offline'
          ? 'The map is offline.'
          : l.message;
  }
}

export interface WorldMapWindowProps {
  isOpen: boolean;
  onClose: () => void;
  /** Tests give their own; the page uses the shared ones. */
  session?: WorldMapSession;
  api?: WorldMapApi;
  settings?: SettingsStore;
  /** The player's own rooms (tests give their own; the page uses the shared one). */
  layers?: LayerStore;
  /** The player's own portals (tests give their own; the page uses the shared one). */
  portals?: PortalStore;
  /** The rooms visited, for fog of war (tests give their own; the page uses the shared one). */
  visits?: VisitStore;
  /** The cloud backup's calls (tests give fakes; the page uses the site's). */
  backup?: BackupApi;
  /** The route and its options (tests give their own; the page uses the shared service). */
  route?: WorldMapRoute;
  /** Where the selected room is offered to the route window, and the route window's open state (tests give their own). */
  candidate?: CandidateStore;
  routeWindow?: RouteWindowStore;
  /** The player's named routes (tests give their own; the page uses the shared store). */
  namedRoutes?: NamedRouteStore;
  /** Where submissions go (a test's fake). */
  submissionCloud?: SubmissionCloud;
}

// Keyed by the world: when the client moves to another game (a local-only build can) the window starts over on that world's map, never
// carrying an area, a floor or a placement of one world into another. A production build has one world, so the key never changes.
const WorldMapWindow: React.FC<WorldMapWindowProps> = (props) => {
  const world = useActiveMapWorld();
  return props.isOpen ? <OpenWindow key={world.id} {...props} world={world} /> : null;
};

const OpenWindow: React.FC<WorldMapWindowProps & { world: MapWorld }> = ({
  onClose,
  session,
  api: injectedApi,
  settings: injectedSettings,
  layers: injectedLayers,
  portals: injectedPortals,
  visits: injectedVisits,
  backup: injectedBackup,
  route: injectedRoute,
  candidate: injectedCandidate,
  routeWindow: injectedRouteWindow,
  namedRoutes: injectedRoutes,
  submissionCloud,
  world,
}) => {
  const api = React.useMemo(() => injectedApi ?? sharedWorldMapApi(world), [injectedApi, world]);
  const layers = React.useMemo(() => injectedLayers ?? sharedLayerStore(), [injectedLayers]);
  const portalStore = React.useMemo(() => injectedPortals ?? sharedPortalStore(), [injectedPortals]);
  const routeStore = React.useMemo(() => injectedRoutes ?? sharedNamedRoutes(), [injectedRoutes]);
  const routeRecorder = React.useMemo(() => sharedRouteRecorder(sharedPositionService()), []);
  const store = React.useMemo(() => injectedSettings ?? sharedSettings(), [injectedSettings]);
  const prefs: MapSettings = React.useSyncExternalStore(store.subscribe, store.get);
  const { view, setHere } = useWorldMapPosition(session);
  const sharedRoute = useRoute();
  const route = injectedRoute ?? sharedRoute;
  const candidates = React.useMemo(() => injectedCandidate ?? sharedCandidate(), [injectedCandidate]);
  const routeWindow = injectedRouteWindow ?? sharedRouteWindow();
  const routeWindowOpen = useRouteWindowOpen(routeWindow);
  const initial = React.useMemo(() => defaultGeometry(), []);
  const panel = useFloatingPanel({ storageKey: 'shatteredarchive:worldmap:window:v1', initial, limits: LIMITS });
  const { x, y, width, height } = panel.geometry;

  // ---- where the player is, and what is shown ----
  const here: Located | null = view.phase === 'done' && view.location.status === 'located' ? view.location : null;
  const [lastHere, setLastHere] = React.useState<Located | null>(null);
  const [seen, setSeen] = React.useState<WorldMapView>(view);
  if (view !== seen) {
    setSeen(view);
    if (here) setLastHere(here); // the last place the player was found stays shown while they are somewhere unmapped
  }
  const player = here ?? lastHere;

  const [viewing, setViewing] = React.useState<{ area: LoadedArea; roomId: string } | null>(null);
  const [floorPick, setFloorPick] = React.useState<number | null>(null);
  const [following, setFollowing] = React.useState(true);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [picked, setPicked] = React.useState<{ id: string; title: string; exits: string[] } | null>(null);
  const [menuOpen, setMenuOpen] = React.useState(false);
  // the room whose description is open; it stays open whatever the map moves on to
  const [reading, setReading] = React.useState<{ id: string; title: string } | null>(null);
  // the add-a-room panel: opened for the room the player stands in (filled from their history) or empty, to type a room in by hand
  const [adding, setAdding] = React.useState<{ observed: Observed | null } | null>(null);
  // "My portals" (the list), and the fixtures popup of one room, as that room was when it was opened
  const [portalsOpen, setPortalsOpen] = React.useState(false);
  const [routesOpen, setRoutesOpen] = React.useState(false);
  const [sendOpen, setSendOpen] = React.useState(false);
  const [fixtures, setFixtures] = React.useState<{ room: FixtureRoom; editId?: string } | null>(null);
  const [helpOpen, setHelpOpen] = React.useState(false);
  // the legend, the area list, the room search and the route lie over the picture; one at a time
  const [panelOpen, setPanelOpen] = React.useState<'legend' | 'areas' | 'rooms' | null>(null);
  // the rooms a search found in the area it opened, ringed while that area is shown
  const [marks, setMarks] = React.useState<{ areaId: string; ids: ReadonlySet<string>; q: string } | null>(null);
  // peeking through the fog: never stored, so closing the map, another world (the window is keyed by it) or Reset view ends it
  const [peekAsked, setPeek] = React.useState(false);
  const peeking = peekAsked && prefs.fog !== 'off';
  const openAdd = (forThisRoom: boolean): void => {
    const room = getRoomData();
    const title = String(room?.room ?? '').trim();
    setMenuOpen(false);
    setAdding({
      observed: forThisRoom && title !== '' ? { title, exits: room?.exits ?? [], sector: room?.sector } : null,
    });
  };

  const openPortals = (): void => {
    setMenuOpen(false);
    setRoutesOpen(false);
    setSendOpen(false);
    setPortalsOpen(true);
  };

  const openRoutes = (): void => {
    setMenuOpen(false);
    setPortalsOpen(false);
    setSendOpen(false);
    setRoutesOpen(true);
  };

  const openSend = (): void => {
    setMenuOpen(false);
    setPortalsOpen(false);
    setRoutesOpen(false);
    setSendOpen(true);
  };

  // the player walked into another area: stop looking at the one that was clicked, and follow again
  const [playerArea, setPlayerArea] = React.useState<string | null>(null);
  const nowArea = here?.area.id ?? null;
  if (nowArea !== null && nowArea !== playerArea) {
    setPlayerArea(nowArea);
    if (playerArea !== null) {
      setViewing(null);
      setFloorPick(null);
      setFollowing(true);
      setMarks(null);
    }
  }

  // the player changed floor: show it, whatever floor had been picked to look at
  const [playerFloor, setPlayerFloor] = React.useState<number | null>(null);
  const nowFloor = here?.z ?? null;
  if (nowFloor !== null && nowFloor !== playerFloor) {
    setPlayerFloor(nowFloor);
    if (playerFloor !== null && viewing === null) {
      setFloorPick(null);
      setFollowing(true);
    }
  }

  const playerRoomIds = React.useMemo(() => (viewing ? [] : (player?.roomIds ?? [])), [viewing, player]);
  // Fog of war: with it on, only the rooms the account (or the character) has visited are drawn, and the player's own room always is; every
  // other room, its name and where an exit leads are left out (applyFog). Off changes nothing at all.
  const visited = useVisited(prefs.fog, world.id, injectedVisits);
  const rawArea = viewing?.area ?? player?.area ?? null;
  const area = React.useMemo(() => {
    if (!rawArea || !visited || peeking) return rawArea;
    const known = new Set([...visited.keys(), ...playerRoomIds]);
    // past the edge too: only a visited room is named, and nothing further on (the site gives those no id to check)
    const beyond = rawArea.beyond
      ?.filter((room) => known.has(room.id))
      .map(({ id, title, areaName, continentName }) => ({ id, title, areaName, continentName }));
    return { ...rawArea, map: applyFog(rawArea.map, known), beyond };
  }, [rawArea, visited, playerRoomIds, peeking]);
  const floors = React.useMemo(() => (area ? floorsOf(area) : []), [area]);
  const viewingFloor = viewing ? roomFloor(viewing.area, viewing.roomId) : null;
  // The floor shown: the one picked, else the clicked room's floor, else the player's own; the lowest one when none of those is known.
  const preferred = floorPick ?? viewingFloor ?? (viewing || player === null ? null : player.z);
  const z: number | null = area === null ? null : (preferred ?? floors[floors.length - 1] ?? null);
  const shownMarks = marks !== null && area !== null && marks.areaId === area.id ? marks : null;
  const markedFloors = React.useMemo(
    () => (shownMarks && area ? matchFloors(area, shownMarks.ids) : null),
    [shownMarks, area],
  );
  // what a search may list under fog of war: what is drawn, which includes the room the player is in
  const searchable = React.useMemo(
    () => (visited ? new Set([...visited.keys(), ...(player?.roomIds ?? [])]) : null),
    [visited, player],
  );

  // the route as the picture needs it: the rooms past the area's edge carry its path on (routeBeyond.ts)
  const routeSummary = route.state.phase === 'route' || route.state.phase === 'tentative' ? route.state.route : null;
  const routeAt = route.state.phase === 'route' ? route.state.at : 0;

  const html = React.useMemo(() => {
    if (area === null || z === null) return null;
    const slice = sliceMap(area.map, 'area', area.id);
    if (!slice) return null;
    const svg = renderSvg(slice, {
      layout: 'grid', // a room is an octagon: the game has eight compass directions (the hexagon layout was removed)
      z,
      labels: prefs.labels,
      align: 'slice',
      ghosts: GHOSTS_BY_MODE[prefs.floors],
      theme: 'dark',
      // the rooms past the edge reach as far as the renderer draws; the route's own path is put on them (the site lists two or four)
      beyond: withRouteBeyond(
        area.beyond ?? [],
        routeSummary,
        routeAt,
        new Set(slice.rooms.map((r) => r.id)),
        searchable,
      ),
      beyondDepth: 6,
      ...(picked ? { trace: picked.id } : {}), // the selected room's tangled exits are drawn out
      ...(visited ? { certainty: visited } : {}), // a less sure visit is drawn fainter
    });
    return { __html: svg };
  }, [area, z, prefs.labels, prefs.floors, visited, picked, routeSummary, routeAt, searchable]);

  // What the legend explains: the marks and terrains the drawn floor has (the renderer lists them on the picture's root), and, below, the marks
  // this window puts on top of it.
  const legendMarks = React.useMemo(() => marksOfSvg(html?.__html ?? ''), [html]);
  const legendSectors = React.useMemo(() => sectorsOfSvg(html?.__html ?? ''), [html]);

  // ---- pan and zoom ----
  const viewportRef = React.useRef<HTMLDivElement>(null);
  const stageRef = React.useRef<HTMLDivElement>(null);
  const [pose, setPose] = React.useState<View>(IDENTITY);
  // The latest pose for the handlers that must not be rebuilt on every move. Declared before the placing effect below, so it is current there.
  const poseRef = React.useRef<View>(IDENTITY);
  React.useLayoutEffect(() => {
    poseRef.current = pose;
  }, [pose]);
  const boxSize = (): Size => {
    const el = viewportRef.current;
    return el && el.clientWidth > 0 && el.clientHeight > 0
      ? { width: el.clientWidth, height: el.clientHeight }
      : FALLBACK_BOX;
  };
  /** What "the whole floor" is: the rooms of the drawn floor (the renderer's data-bounds), else the whole picture, else nothing. */
  const contentRect = (): Rect => {
    const svg = stageRef.current?.querySelector('svg');
    const parts = (svg?.getAttribute('data-bounds') ?? '').split(' ').map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite))
      return { x: parts[0], y: parts[1], width: parts[2], height: parts[3] };
    return {
      x: 0,
      y: 0,
      width: Number(svg?.getAttribute('width')) || 0,
      height: Number(svg?.getAttribute('height')) || 0,
    };
  };
  const roomPoint = (roomId: string): Point | null => {
    const stage = stageRef.current;
    if (!stage) return null;
    for (const el of Array.from(stage.querySelectorAll('[data-room]'))) {
      if (el.getAttribute('data-room') === roomId) return polygonCenter(el.getAttribute('points'));
    }
    return null;
  };

  const pendingFocus = React.useRef<string | null>(null);
  const lastFrame = React.useRef('');
  // where each room of the picture on screen is: fog and peek change which rooms it holds, and so where its origin is
  const lastPoints = React.useRef<ReadonlyMap<string, Point>>(new Map());
  const frame = `${area?.id ?? ''}|${prefs.labels}`;
  const targetKey = `${playerRoomIds.join(',')}|${following}|${viewing?.roomId ?? ''}`;

  // After the picture is drawn: mark the player's room(s), then place the view (centre on the player or the clicked room, or fit a new area).
  React.useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || html === null) return;
    const wanted = new Set(playerRoomIds);
    for (const el of Array.from(stage.querySelectorAll('[data-room]'))) {
      if (wanted.has(String(el.getAttribute('data-room')))) el.setAttribute('data-current', 'true');
      else el.removeAttribute('data-current');
    }
    const focusId = pendingFocus.current ?? (following ? (playerRoomIds[0] ?? null) : null);
    const target = focusId ? roomPoint(focusId) : null;
    const points = new Map<string, Point>();
    for (const el of Array.from(stage.querySelectorAll('[data-room]'))) {
      const centre = polygonCenter(el.getAttribute('points'));
      if (centre) points.set(String(el.getAttribute('data-room')), centre);
    }
    const before = lastPoints.current;
    lastPoints.current = points;
    // a picture that had no room (all of it fogged) is placed like a new one
    const areaChanged = lastFrame.current !== frame || before.size === 0;
    lastFrame.current = frame;
    // the same room stays at the same spot of the window when the picture's origin moves
    let current = poseRef.current;
    const common = areaChanged ? undefined : [...points].find(([id]) => before.has(id));
    if (common) {
      const was = before.get(common[0]) as Point;
      const [dx, dy] = [(was.x - common[1].x) * current.scale, (was.y - common[1].y) * current.scale];
      if (dx !== 0 || dy !== 0) current = panBy(current, dx, dy);
    }
    const next = placeView({
      areaChanged,
      current,
      content: contentRect(),
      box: boxSize(),
      target,
      centerOnTarget: pendingFocus.current !== null || following,
    });
    pendingFocus.current = null;
    if (next !== poseRef.current) setPose(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the pose is read through its ref; what changes the placing is the picture and who is followed
  }, [html, frame, targetKey]);

  // "You are here": a red dot on each room the player could be in, tighter and more solid the likelier it is, drawn after the picture is, like the
  // room mark above. It goes under the labels layer so a tile's stair arrows stay on top. It follows the toggle button; it is not drawn while
  // another area is being looked at (the player's rooms are none then).
  React.useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || html === null) return;
    stage.querySelectorAll('[data-you-are-here]').forEach((el) => el.remove());
    const svg = stage.querySelector('svg');
    if (!svg || !prefs.here || !player || playerRoomIds.length === 0) return;
    const chances = new Map(
      player.rooms
        .filter((r) => r.confidence >= MIN_DOT_CONFIDENCE)
        .slice(0, MAX_DOTS)
        .map((r) => [r.id, r.confidence]),
    );
    const stairs = player.sure ? roomsWithStairs(player.area) : null;
    const labels = svg.querySelector('g[data-layer="labels"]');
    for (const el of Array.from(stage.querySelectorAll('[data-room]'))) {
      const roomId = String(el.getAttribute('data-room'));
      const chance = chances.get(roomId);
      if (chance === undefined) continue;
      // the renderer always writes a tile's points
      const dot = polygonDot(el.getAttribute('points'), chance, stairs?.has(roomId) ?? false) as Dot;
      const mark = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      mark.setAttribute('cx', String(dot.x));
      mark.setAttribute('cy', String(dot.y));
      mark.setAttribute('r', String(dot.r));
      mark.setAttribute('fill', '#e5252a');
      mark.setAttribute('stroke', '#ffffff');
      mark.setAttribute('stroke-width', '2');
      mark.setAttribute('opacity', String(dot.opacity));
      mark.setAttribute('pointer-events', 'none');
      mark.setAttribute('data-you-are-here', roomId);
      svg.insertBefore(mark, labels);
    }
  }, [html, playerRoomIds, player, prefs.here]);

  // The selected room carries a ring, put on after the picture is drawn like the marks above.
  React.useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || html === null) return;
    for (const el of Array.from(stage.querySelectorAll('[data-room]'))) {
      if (picked && el.getAttribute('data-room') === picked.id) el.setAttribute('data-selected', 'true');
      else el.removeAttribute('data-selected');
    }
  }, [html, picked]);

  // The rooms a search found carry a ring too.
  React.useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || html === null) return;
    for (const el of Array.from(stage.querySelectorAll('[data-room]'))) {
      if (shownMarks?.ids.has(String(el.getAttribute('data-room')))) el.setAttribute('data-match', 'true');
      else el.removeAttribute('data-match');
    }
  }, [html, shownMarks]);

  // The route: the rooms still ahead carry data-route, the goal is ringed (data-destination), and a line runs through the centres of rooms that are
  // drawn side by side. Only the drawn floor has rooms to mark, so a route that leaves it is drawn in pieces. The line takes no pointer events, a
  // tile under it still gets its click; nothing here moves the view.
  const routeState = route.state;
  const ahead = React.useMemo(
    () =>
      routeState.phase === 'route'
        ? routeState.route.rooms.slice(routeState.at)
        : routeState.phase === 'tentative'
          ? routeState.route.rooms
          : [],
    [routeState],
  );
  const ringed = React.useMemo(() => {
    if (routeState.phase === 'route' || routeState.phase === 'tentative') return [routeState.route.goal];
    // a whole area as the goal is not ringed room by room
    return 'destination' in routeState && routeState.destination.roomIds.length <= 20
      ? routeState.destination.roomIds
      : [];
  }, [routeState]);
  const unsure = routeState.phase === 'tentative';
  React.useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || html === null) return;
    stage.querySelectorAll('[data-route-line]').forEach((el) => el.remove());
    const onRoute = new Set(ahead);
    const goals = new Set(ringed);
    const centres = new Map<string, Point>();
    const svg = stage.querySelector('svg');
    // the names of the rooms on the route stay bright while the rest of the picture is dimmed (the dimming itself is in the stylesheet)
    for (const el of Array.from(stage.querySelectorAll('[data-name-of]'))) {
      if (onRoute.has(String(el.getAttribute('data-name-of')))) el.setAttribute('data-route-name', 'true');
      else el.removeAttribute('data-route-name');
    }
    for (const el of Array.from(stage.querySelectorAll('[data-room]'))) {
      const id = String(el.getAttribute('data-room'));
      if (onRoute.has(id)) {
        el.setAttribute('data-route', 'true');
        // the renderer always writes a tile's points
        centres.set(id, polygonCenter(el.getAttribute('points')) as Point);
      } else el.removeAttribute('data-route');
      if (goals.has(id)) el.setAttribute('data-destination', 'true');
      else el.removeAttribute('data-destination');
    }
    // with a room of the route on the picture the rest is dimmed to cut the noise; with none there is nothing to stand out, so nothing is dimmed
    svg?.toggleAttribute('data-route-active', centres.size > 0);
    if (!svg || centres.size < 2) return;
    const labels = svg.querySelector('g[data-layer="labels"]');
    const draw = (run: Point[]): void => {
      if (run.length < 2) return;
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      line.setAttribute('points', run.map((p) => `${p.x},${p.y}`).join(' '));
      line.setAttribute('fill', 'none');
      line.setAttribute('stroke', '#ff9f1c');
      line.setAttribute('stroke-width', '5');
      line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('stroke-linejoin', 'round');
      if (unsure) line.setAttribute('stroke-dasharray', '2 9');
      line.setAttribute('opacity', '0.9');
      line.setAttribute('pointer-events', 'none');
      line.setAttribute('data-route-line', 'true');
      svg.insertBefore(line, labels);
    };
    let run: Point[] = [];
    for (const id of ahead) {
      const centre = centres.get(id);
      if (centre) run.push(centre);
      else {
        draw(run);
        run = [];
      }
    }
    draw(run);
  }, [html, ahead, ringed, unsure]);

  // The marks drawn above, read back off the stage for the legend, so its keys are those of what is on the screen. Set only when the list differs.
  const [overlays, setOverlays] = React.useState<readonly Overlay[]>([]);
  React.useLayoutEffect(() => {
    const stage = stageRef.current;
    const found: Overlay[] = [];
    if (stage && html !== null) {
      const svg = stage.querySelector('svg');
      if (stage.querySelector('[data-route-line]')) found.push('route');
      if (stage.querySelector('[data-destination]')) found.push('goal');
      if (svg?.hasAttribute('data-route-active')) found.push('dim');
      if (stage.querySelector('[data-you-are-here]')) found.push('you');
      if (stage.querySelector('[data-selected]')) found.push('selected');
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads what the layout effects above drew into the DOM; the updater returns the old list when nothing differs, so no second render follows
    setOverlays((before) => (before.join() === found.join() ? before : found));
  }, [html, ahead, ringed, unsure, playerRoomIds, player, prefs.here, picked]);

  // Peeking: the rooms fog would hide are marked, so they are drawn dimmed and can be told from the visited ones.
  const unvisited = React.useCallback(
    (roomId: string): boolean =>
      peeking && visited !== null && !visited.has(roomId) && !player?.roomIds.includes(roomId),
    [peeking, visited, player],
  );
  React.useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || html === null) return;
    for (const el of Array.from(stage.querySelectorAll('[data-room]'))) {
      if (unvisited(String(el.getAttribute('data-room')))) el.setAttribute('data-unvisited', 'true');
      else el.removeAttribute('data-unvisited');
    }
  }, [html, unvisited]);

  /** True when the picture on screen has an exit that does not lead straight on. */
  const tangledHere = html !== null && html.__html.includes('data-tangles=');
  const showTutorial = tangledHere && !prefs.tutorialSeen && panelOpen === null && !menuOpen && !helpOpen && !adding;

  // The wheel zooms around the pointer. It needs a non-passive listener (React's onWheel is passive and cannot stop the page scrolling).
  React.useEffect(() => {
    const el = viewportRef.current as HTMLDivElement; // the viewport is always mounted with the window
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      setPose(
        zoomAt(poseRef.current, Math.exp(-event.deltaY * 0.0015), event.clientX - rect.left, event.clientY - rect.top),
      );
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const drag = React.useRef<{
    id: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = React.useRef(false);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== undefined && event.button !== 0) return;
    // A new press starts clean: the click that ends a drag is swallowed once, but a drag that ends without one (the pointer was released
    // elsewhere) must not swallow the next real click.
    suppressClick.current = false;
    drag.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      moved: false,
    };
    // The pointer is NOT captured yet: with it captured, the click that ends a plain press is retargeted to the viewport, and a click on a room,
    // an exit or a ghost floor would never find its element. It is captured once the press turns into a drag (below).
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    if (!d.moved && Math.hypot(event.clientX - d.startX, event.clientY - d.startY) < DRAG_SLOP) return;
    if (!d.moved) event.currentTarget.setPointerCapture?.(event.pointerId); // a drag keeps following the pointer outside the picture
    d.moved = true;
    // the distance is taken now: the updater below runs later, after lastX and lastY have moved on
    const dx = event.clientX - d.lastX;
    const dy = event.clientY - d.lastY;
    d.lastX = event.clientX;
    d.lastY = event.clientY;
    setPose((p) => panBy(p, dx, dy));
    setFollowing(false);
  };
  const onPointerEnd = (event: React.PointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    suppressClick.current = d.moved;
    drag.current = null;
    if (d.moved) event.currentTarget.releasePointerCapture?.(event.pointerId); // only a drag captured it
  };

  // ---- actions ----
  const requests = React.useRef<AbortController | null>(null);
  React.useEffect(() => () => requests.current?.abort(), []);

  const zoomBy = (factor: number): void => {
    const box = boxSize();
    setPose((p) => zoomAt(p, factor, box.width / 2, box.height / 2));
  };
  const fitAll = (): void => {
    setFollowing(false);
    setPose(fit(contentRect(), boxSize()));
  };
  /** Back to the player: their area, their floor, following again, life-size on their room (or the whole floor when they are not on the map). */
  const resetView = (): void => {
    setPicked(null);
    setMarks(null);
    setPanelOpen(null);
    setPeek(false);
    // with no known position there is nowhere to go back to: say so and leave the picture where it is
    if (!player) return setNotice('Your position is not known yet.');
    setViewing(null);
    setFloorPick(null);
    setNotice(null);
    setFollowing(true);
    const target = playerRoomIds[0] ? roomPoint(playerRoomIds[0]) : null;
    setPose(target ? centerOn(OPENING, target, boxSize()) : fit(contentRect(), boxSize()));
  };
  /** Like Reset view, but keeps the zoom when the player's own area and floor are already shown. */
  const centerMe = (): void => {
    const target = !viewing && floorPick === null && playerRoomIds[0] ? roomPoint(playerRoomIds[0]) : null;
    if (!target) return resetView();
    setFollowing(true);
    setPose((p) => centerOn(p, target, boxSize()));
  };
  const chooseFloor = (floor: number): void => {
    setFloorPick(floor);
    setFollowing(false);
  };
  const stepFloor = (direction: 1 | -1): void => {
    const at = floors.indexOf(z as number); // -1 when no floor is shown or it is not one of the area's
    if (at < 0) return;
    const next = floors[at - direction];
    if (next !== undefined) chooseFloor(next);
  };

  async function openNeighbour(roomId: string): Promise<void> {
    requests.current?.abort();
    const mine = new AbortController();
    requests.current = mine;
    setNotice('Looking at the neighbouring area…');
    const fail = (r: Extract<ApiResult<unknown>, { ok: false }>): void => {
      if (r.error.kind === 'aborted') return;
      setNotice(
        r.error.kind === 'offline'
          ? 'The map is offline.'
          : r.error.kind === 'http' && r.error.status === 404
            ? 'That exit leads to a place that is not on the map yet.'
            : r.error.kind === 'http'
              ? r.error.message
              : 'The map answer was not understood.',
      );
    };
    await api.checkFresh(mine.signal);
    if (mine.signal.aborted) return;
    const where = await api.getRoomArea(roomId, mine.signal);
    if (mine.signal.aborted) return;
    if (!where.ok) return fail(where);
    const loaded = await api.getArea(where.value.areaId, mine.signal);
    if (mine.signal.aborted) return;
    if (!loaded.ok) return fail(loaded);
    setNotice(null);
    setPicked(null);
    setFloorPick(null);
    setFollowing(false);
    // An exit whose room is in the area already shown is a link of this map, not an exit out of it (the renderer marks those only when the
    // target is outside the area): there is nothing to open.
    if (area !== null && loaded.value.id === area.id) return;
    setMarks(null);
    pendingFocus.current = roomId;
    setViewing({ area: loaded.value, roomId });
  }

  const onClick = (event: React.MouseEvent<HTMLDivElement>): void => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    const target = event.target as Element;
    const exit = target.closest?.('[data-offpage-to]');
    if (exit) return void openNeighbour(String(exit.getAttribute('data-offpage-to')));
    const ghost = target.closest?.('[data-ghost-floor]');
    if (ghost) return chooseFloor(Number(ghost.getAttribute('data-ghost-floor')));
    // A tile's stair arrow: go to the room it leads to, on its floor when that is in this area, else the neighbouring area.
    const stairs = target.closest?.('[data-stairs-to]');
    if (stairs) {
      const to = String(stairs.getAttribute('data-stairs-to'));
      const floor = area ? roomFloor(area, to) : null;
      if (floor === null) return void openNeighbour(to);
      pendingFocus.current = to;
      return chooseFloor(floor);
    }
    const roomEl = target.closest?.('[data-room]');
    setNotice(null);
    if (roomEl && area) {
      const id = String(roomEl.getAttribute('data-room'));
      const room = roomOf(area, id);
      // a second click on the selected room lets it go
      setPicked(picked?.id === id ? null : room && { id, ...room });
      if (showTutorial) store.set({ tutorialSeen: true }); // the player has done what the tip says
    } else setPicked(null);
  };

  /** The player says the selected room is the one they are in. The area given is the whole one, never the fogged copy. */
  const sayHere = async (roomId: string): Promise<void> => {
    if (!rawArea) return;
    const answer = await setHere(rawArea, roomId);
    if (!answer.ok) return setNotice(answer.message);
    setNotice(null);
    setPicked(null);
    setViewing(null);
    setFloorPick(null);
    setFollowing(true);
  };

  /** An area opened from the room search: looked at like any other, with its matches ringed and, when one room was chosen, that room selected. */
  const showMatches = ({ area: loaded, ids, roomId, q }: PickedMatches): void => {
    const wanted = new Set(ids);
    const target = roomId || (busiestMatch(matchFloors(loaded, wanted)) ?? '');
    const room = roomId ? roomOf(loaded, roomId) : null;
    setPanelOpen(null);
    setPicked(room && { id: roomId, ...room });
    setNotice(null);
    setFloorPick(null);
    setFollowing(false);
    setMarks({ areaId: loaded.id, ids: wanted, q });
    pendingFocus.current = target || null;
    setViewing({ area: loaded, roomId: target });
  };

  // The selected room (or, looking at an area with no room selected, that area) is what the route window's Route button would go to.
  React.useEffect(() => {
    if (picked && area) {
      candidates.set({
        key: `room:${picked.id}`,
        label: picked.title,
        kind: 'room',
        build: () => roomDestination(picked, area.id),
      });
    } else if (viewing) {
      candidates.set({
        key: `area:${viewing.area.id}`,
        label: viewing.area.name,
        kind: 'area',
        build: () => areaDestination(viewing.area),
      });
    } else candidates.set(null);
  }, [picked, area, viewing, candidates]);
  React.useEffect(() => () => candidates.set(null), [candidates]);

  /** Set the destination and open the route window. The service says it when the destination is refused (it never is for these builders). */
  const goTo = (destination: Destination | null): void => {
    if (destination === null) return setNotice('That area has no room to go to.');
    route.setDestination(destination);
    setPanelOpen(null); // the search or the list gives way, so the line over the picture is what is seen
    routeWindow.open();
  };

  // Escape closes the innermost thing first (help, the add-room flow, the menu), then the window; the same from the window stack
  // (the focus anywhere on the page) as from inside the window
  const escape = (): void => {
    if (reading !== null) setReading(null);
    else if (panelOpen !== null) setPanelOpen(null);
    else if (helpOpen) setHelpOpen(false);
    else if (adding) setAdding(null);
    else if (portalsOpen) setPortalsOpen(false);
    else if (routesOpen) setRoutesOpen(false);
    else if (sendOpen) setSendOpen(false);
    else if (menuOpen) setMenuOpen(false);
    else if (shownMarks) setMarks(null);
    else onClose();
  };
  const layer = useWindowLayer({ open: true, onEscape: escape });
  const onKeyDown = (event: React.KeyboardEvent<HTMLElement>): void => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      escape();
      return;
    }
    if ((event.target as Element).closest?.('select,input,textarea')) return;
    if (panelOpen !== null) return; // the arrows scroll the list, they do not move the map behind it
    const move = (dx: number, dy: number): void => {
      event.preventDefault();
      setFollowing(false);
      setPose((p) => panBy(p, dx, dy));
    };
    switch (event.key) {
      case 'ArrowLeft':
        return move(KEY_PAN, 0);
      case 'ArrowRight':
        return move(-KEY_PAN, 0);
      case 'ArrowUp':
        return move(0, KEY_PAN);
      case 'ArrowDown':
        return move(0, -KEY_PAN);
      case '+':
      case '=':
        event.preventDefault();
        return zoomBy(ZOOM_STEP);
      case '-':
        event.preventDefault();
        return zoomBy(1 / ZOOM_STEP);
      case 'PageUp':
        event.preventDefault();
        return stepFloor(1);
      case 'PageDown':
        event.preventDefault();
        return stepFloor(-1);
      case 'Home':
        event.preventDefault();
        return resetView();
      default:
    }
  };

  const away =
    viewing !== null || (!following && player !== null) || floorPick !== null || peeking || shownMarks !== null;
  const showFloors = floors.length > 1 && html !== null;

  // the room "Add fixture…" is offered for: the clicked one (not one only peeked at), else the one stood in when the map is sure
  const standing = React.useMemo((): FixtureRoom | null => {
    if (!here?.sure) return null;
    const title = buildIndex(here.area.map).rooms.get(here.roomIds[0])?.room.title;
    return title === undefined ? null : { roomId: here.roomIds[0], title, areaId: here.area.id };
  }, [here]);
  const shownArea = viewing?.area ?? player?.area;
  const fixtureRoom: FixtureRoom | null = picked
    ? shownArea && !unvisited(picked.id)
      ? { roomId: picked.id, title: picked.title, areaId: shownArea.id }
      : null
    : standing;

  const mapWindow = (
    <div
      className={styles.window}
      role="dialog"
      aria-label="Map"
      onKeyDown={onKeyDown}
      onPointerDownCapture={layer.bringToFront}
      style={{ position: 'fixed', left: x, top: y, width, height, zIndex: layer.zIndex }}
    >
      <div className={styles.header} onPointerDown={panel.onHeaderPointerDown}>
        <span className={styles.title}>{world.label === '' ? 'Map' : `Map · ${world.label}`}</span>
        <span className={styles.areaName}>{area ? area.name : ''}</span>
        <button
          type="button"
          className={styles.iconButton}
          aria-label="Browse areas"
          title="Browse areas"
          aria-expanded={panelOpen === 'areas'}
          onClick={() => setPanelOpen((open) => (open === 'areas' ? null : 'areas'))}
        >
          ☰
        </button>
        <button
          type="button"
          className={styles.iconButton}
          aria-label="Find a room"
          title="Find a room, area or continent"
          aria-expanded={panelOpen === 'rooms'}
          onClick={() => setPanelOpen((open) => (open === 'rooms' ? null : 'rooms'))}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="10" cy="10" r="7" />
            <path d="M15.5 15.5 21 21" />
          </svg>
        </button>
        <HelpInfoButton topic="the map" open={helpOpen} onToggle={() => setHelpOpen((o) => !o)} />
        {prefs.fog !== 'off' && (
          <button
            type="button"
            className={styles.iconButton}
            aria-label={`Fog of war is on: ${FOG_LABELS[prefs.fog]}. Click to change`}
            title={`Fog of war: ${FOG_LABELS[prefs.fog]}`}
            onClick={() => setMenuOpen(true)}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </button>
        )}
        {prefs.fog !== 'off' && (
          <button
            type="button"
            className={`${styles.iconButton} ${styles.peekButton}`}
            aria-label="Peek through the fog"
            title="Look at what fog of war hides. Nothing is recorded."
            aria-pressed={peeking}
            onClick={() => {
              setPicked(null);
              setPeek(!peeking);
            }}
          >
            Peek
          </button>
        )}
        <button
          type="button"
          className={styles.iconButton}
          aria-label="Map settings"
          aria-expanded={menuOpen}
          aria-haspopup="true"
          onClick={() => setMenuOpen((o) => !o)}
        >
          ⚙
        </button>
        <button type="button" className={styles.iconButton} aria-label="Close the map" onClick={onClose}>
          ×
        </button>
      </div>

      <div className={styles.body}>
        <div
          ref={viewportRef}
          className={styles.viewport}
          tabIndex={0}
          aria-label="Map picture. Drag to move, scroll to zoom."
          data-testid="world-map-viewport"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onClick={onClick}
        >
          {html !== null && (
            <div
              ref={stageRef}
              className={styles.stage}
              style={{ transform: `translate(${pose.x}px, ${pose.y}px) scale(${pose.scale})` }}
            >
              <div dangerouslySetInnerHTML={html} data-testid="world-map-picture" />
            </div>
          )}
          {html === null && <p className={styles.empty}>{statusText(view, player, viewing, z)}</p>}
        </div>

        {showFloors && (
          <div className={styles.floors} data-ui role="group" aria-label="Floors">
            {floors.map((f) => (
              <button
                key={f}
                type="button"
                className={styles.floor}
                aria-pressed={f === z}
                aria-label={floorName(f)}
                title={floorName(f)}
                onClick={() => chooseFloor(f)}
              >
                {floorLabel(f)}
              </button>
            ))}
          </div>
        )}

        {away && html !== null && (
          <button type="button" className={styles.back} data-ui onClick={resetView} title="Back to where you are">
            {viewing ? `Looking at ${viewing.area.name} · Reset view` : 'Reset view'}
          </button>
        )}

        <div className={styles.controls} data-ui role="group" aria-label="Zoom">
          <button
            type="button"
            className={styles.control}
            aria-label="Zoom in"
            title="Zoom in"
            disabled={html === null || pose.scale >= MAX_SCALE}
            onClick={() => zoomBy(ZOOM_STEP)}
          >
            +
          </button>
          <button
            type="button"
            className={styles.control}
            aria-label="Zoom out"
            title="Zoom out"
            disabled={html === null || pose.scale <= MIN_SCALE}
            onClick={() => zoomBy(1 / ZOOM_STEP)}
          >
            −
          </button>
          <button
            type="button"
            className={styles.control}
            aria-label="Fit the whole floor"
            title="Fit the whole floor"
            disabled={html === null}
            onClick={fitAll}
          >
            ⤢
          </button>
          <button
            type="button"
            className={styles.control}
            aria-label="Centre on me"
            title="Centre on me"
            disabled={html === null || playerRoomIds.length === 0}
            onClick={centerMe}
          >
            ⌖
          </button>
          <button
            type="button"
            className={styles.control}
            aria-label="Show where I am"
            title="Show where I am (a red dot)"
            aria-pressed={prefs.here}
            disabled={html === null}
            onClick={() => store.set({ here: !prefs.here })}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
              <circle cx="12" cy="12" r="5" fill="#e5252a" />
            </svg>
          </button>
          <button
            type="button"
            className={styles.control}
            aria-label="Route"
            title="The way to your destination"
            aria-expanded={routeWindowOpen}
            data-active={route.state.phase !== 'idle'}
            onClick={routeWindow.toggle}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="6" cy="18" r="2.5" fill="currentColor" />
              <circle cx="18" cy="6" r="2.5" />
              <path d="M6 15.5C6 8 18 14 18 8.5" />
            </svg>
          </button>
          <button
            type="button"
            className={styles.control}
            aria-label="Legend"
            title="What the marks mean"
            aria-expanded={panelOpen === 'legend'}
            onClick={() => setPanelOpen((open) => (open === 'legend' ? null : 'legend'))}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M3 6h3M10 6h11M3 12h3M10 12h11M3 18h3M10 18h11"
                stroke="currentColor"
                strokeWidth="2.5"
                fill="none"
              />
            </svg>
          </button>
        </div>

        {panelOpen === 'legend' && <MapLegend onClose={() => setPanelOpen(null)} marks={legendMarks} sectors={legendSectors} overlays={overlays} />}
        {panelOpen === 'areas' && (
          <MapAreaPicker
            api={api}
            currentId={area?.id ?? null}
            view={prefs.browse}
            onView={(browse) => store.set({ browse })}
            onClose={() => setPanelOpen(null)}
            onGo={(loaded) => goTo(areaDestination(loaded))}
            onGoContinent={(continent) => goTo(continentDestination(continent))}
            onGoSubArea={(loaded, subzoneId) => goTo(subzoneDestination(loaded, subzoneId))}
            onPick={(loaded) => {
              // looked at like an area reached through an exit: Reset view comes back to the player
              setPanelOpen(null);
              setPicked(null);
              setNotice(null);
              setFloorPick(floorsOf(loaded).includes(0) ? 0 : null);
              setFollowing(false);
              setMarks(null);
              setViewing({ area: loaded, roomId: '' });
            }}
          />
        )}
        {panelOpen === 'rooms' && (
          <MapRoomSearch
            api={api}
            visible={searchable}
            onPick={showMatches}
            onGo={goTo}
            onClose={() => setPanelOpen(null)}
          />
        )}
        {showTutorial && <MapTutorialCard onDone={() => store.set({ tutorialSeen: true })} />}

        {menuOpen && (
          <div className={styles.menu} data-ui role="group" aria-label="Map settings">
            <MapWorldPicker />
            <fieldset>
              <legend>Other floors</legend>
              {(Object.keys(FLOORS_LABELS) as FloorsMode[]).map((mode) => (
                <label key={mode}>
                  <input
                    type="radio"
                    name="worldmap-floors"
                    checked={prefs.floors === mode}
                    onChange={() => store.set({ floors: mode })}
                  />
                  {FLOORS_LABELS[mode]}
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend>Fog of war</legend>
              {(Object.keys(FOG_LABELS) as FogMode[]).map((mode) => (
                <label key={mode}>
                  <input
                    type="radio"
                    name="worldmap-fog"
                    checked={prefs.fog === mode}
                    onChange={() => {
                      setPeek(false);
                      store.set({ fog: mode });
                    }}
                  />
                  {FOG_LABELS[mode]}
                </label>
              ))}
            </fieldset>
            <label className={styles.check}>
              <input type="checkbox" checked={prefs.labels} onChange={(e) => store.set({ labels: e.target.checked })} />
              Room names
            </label>
            <button
              type="button"
              className={styles.menuAction}
              disabled={!prefs.tutorialSeen}
              onClick={() => store.set({ tutorialSeen: false })}
            >
              Show the tips again
            </button>
            <button type="button" className={styles.menuAction} onClick={() => openAdd(false)}>
              Add a room by hand…
            </button>
            <button type="button" className={styles.menuAction} onClick={openPortals}>
              My portals…
            </button>
            <button type="button" className={styles.menuAction} onClick={openRoutes}>
              My routes…
            </button>
            <button type="button" className={styles.menuAction} onClick={openSend}>
              Send for review…
            </button>
            <MapForgetSection session={session} />
            <MapBackupSection world={world.id} visits={injectedVisits} layers={injectedLayers} api={injectedBackup} />
          </div>
        )}

        {helpOpen && (
          <div className={styles.helpOverlay}>
            <MapHelp onBack={() => setHelpOpen(false)} />
          </div>
        )}

        {adding && (
          <AddRoomPanel
            api={api}
            store={layers}
            world={world}
            observed={adding.observed}
            here={player ? { areaId: player.area.id, continentId: player.area.continentId } : null}
            portals={portalStore}
            onClose={() => setAdding(null)}
          />
        )}

        {routesOpen && (
          <NamedRoutesPanel
            api={api}
            store={routeStore}
            recorder={routeRecorder}
            world={world}
            shown={route.state.phase === 'route' || route.state.phase === 'tentative' ? route.state.route : null}
            mode={route.settings.namedRouteMode}
            onMode={(namedRouteMode) => route.setSettings({ namedRouteMode })}
            onFollow={(destination) => {
              setRoutesOpen(false);
              goTo(destination);
            }}
            onClose={() => setRoutesOpen(false)}
          />
        )}

        {sendOpen && (
          <SubmitPanel
            layers={layers}
            portals={portalStore}
            routes={routeStore}
            world={world}
            cloud={submissionCloud}
            onClose={() => setSendOpen(false)}
          />
        )}

        {portalsOpen && (
          <MapPortalsPanel
            api={api}
            store={portalStore}
            world={world}
            onEdit={(p) => setFixtures({ room: { roomId: p.from, title: p.fromTitle, areaId: p.fromAreaId }, editId: p.id })}
            onClose={() => setPortalsOpen(false)}
          />
        )}
      </div>

      <div className={styles.status} role="status" aria-live="polite">
        <span className={styles.statusText}>
          {notice ??
            (picked
              ? `${picked.title}${picked.exits.length ? ` · exits ${picked.exits.join(', ')}` : ''}`
              : shownMarks && markedFloors
                ? marksNote(markedFloors, shownMarks.ids.size, z, shownMarks.q)
                : statusText(view, player, viewing, z))}
        </span>
        {picked && (
          <button
            type="button"
            className={styles.addButton}
            onClick={() => setReading({ id: picked.id, title: picked.title })}
          >
            Description
          </button>
        )}
        {peeking && (
          <span className={styles.peekNote} role="note">
            Peeking: not recorded
          </span>
        )}
        {/* a room only peeked at is not offered: saying so would record it */}
        {picked && !unvisited(picked.id) && (
          <button type="button" className={styles.addButton} onClick={() => void sayHere(picked.id)}>
            I am here
          </button>
        )}
        {!adding && fixtureRoom && (
          <button type="button" className={styles.addButton} onClick={() => setFixtures({ room: fixtureRoom })}>
            Add fixture…
          </button>
        )}
        {!adding && view.phase === 'done' && view.location.status === 'unmapped' && viewing === null && (
          <button type="button" className={styles.addButton} onClick={() => openAdd(true)}>
            Add this room…
          </button>
        )}
        {area && area.credits.length > 0 && (
          <span className={styles.credit}>Map data by {area.credits.join(', ')}</span>
        )}
      </div>
      <div
        className={styles.resize}
        onPointerDown={panel.onResizePointerDown}
        aria-hidden="true"
        title="Drag to resize"
      />
    </div>
  );
  return (
    <>
      {mapWindow}
      {fixtures && (
        <MapFixtureModal
          api={api}
          store={portalStore}
          world={world}
          room={fixtures.room}
          editId={fixtures.editId}
          onClose={() => setFixtures(null)}
          onAddRoom={() => {
            setFixtures(null);
            setPortalsOpen(false);
            openAdd(false);
          }}
        />
      )}
      {reading && (
        <MapRoomModal
          api={api}
          roomId={reading.id}
          title={reading.title}
          history={world.id === 'dsl'}
          onClose={() => setReading(null)}
        />
      )}
    </>
  );
};

export default WorldMapWindow;
