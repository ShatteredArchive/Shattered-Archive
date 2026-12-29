// apps/game-client/src/features/worldmap/route/routeSettings.ts
//
// How a route is searched: what it must go round, and what it may use. One record per world in localStorage, every field checked on the way
// in (a missing or damaged one falls back to its default), and only the DIFFERENCES from the defaults are written, so a default that changes
// later reaches everyone who never touched it. Keys this build does not know are kept when the record is written back (a later build adds
// fields: an older tab must not strip them).

import type { SubzoneKind } from '@shatteredarchive/shattered-maps-core';
import type { AvoidOption } from './routeService';

export interface RouteSettings {
  /** Do not cross swimming water, water that needs a boat or a flight, or underwater rooms. */
  avoidWater: boolean;
  /** Do not cross the open ocean. */
  avoidOceans: boolean;
  /** Do not cross air rooms (a route on foot has no wings). */
  avoidAir: boolean;
  /** Do not cross the areas the site marks as dangerous. */
  avoidDangerous: boolean;
  /** Do not cross mazes. */
  avoidMazes: boolean;
  /** Map area ids of the kingdoms the route must go round. */
  avoidKingdoms: string[];
  /** Plan through a locked door as if it could be opened. */
  allowLocked: boolean;
  /** Use a gate, portal or nexus the player has used before. */
  shortcuts: boolean;
  /** Which of them: a gate works within one continent; a portal or a nexus can cross continents but burns a glittering stone. */
  useGate: boolean;
  usePortal: boolean;
  useNexus: boolean;
  /** Where the glittering stones are kept ("pouch", "pit"); a portal or nexus cast takes one out and holds it first. Blank: the player holds one. */
  stoneContainer: string;
  /** When a quest master names where a quest item is, show the way there. Nothing walks. */
  guideQuests: boolean;
  /** While a tale is followed, arriving at a step goes on to the next one by itself. Nothing walks. */
  guideTales: boolean;
  /** Load the rest of the map in the background so a route over any part of it needs no wait (routeSkeleton.ts). */
  warmMap: boolean;
  /** The same on a metered connection (data saver on, or a mobile network); off unless the player allows it. */
  warmMapMetered: boolean;
  /** Tell the site, once each, about an exit the game refused or a shut door the map lacks (worldmap/report). Only a local build offers it; off by default. */
  shareMapExits: boolean;
  /** Tell the site, once each, about a room the map does not know (its title, its exits, where it was entered from; never its description). Same rules. */
  shareUnknownRooms: boolean;
  /** Following a named route: every one of its steps, or any way through its marked rooms. */
  namedRouteMode: NamedRouteMode;
}

export type NamedRouteMode = 'exact' | 'waypoints';

export const DEFAULT_ROUTE_SETTINGS: Readonly<RouteSettings> = Object.freeze({
  avoidWater: false,
  avoidOceans: false,
  avoidAir: false,
  avoidDangerous: false,
  avoidMazes: true,
  avoidKingdoms: [],
  allowLocked: false,
  shortcuts: true,
  useGate: true,
  usePortal: true,
  useNexus: true,
  stoneContainer: '',
  guideQuests: false,
  guideTales: false,
  warmMap: true,
  warmMapMetered: false,
  shareMapExits: false,
  shareUnknownRooms: false,
  namedRouteMode: 'exact',
});

/** The terrain words each option stands for (docs/shattered-maps/terrain.md). */
export const WATER_SECTORS: readonly string[] = ['swim', 'noswim', 'underwater'];
export const OCEAN_SECTORS: readonly string[] = ['ocean'];
export const AIR_SECTORS: readonly string[] = ['air'];

export const BOOLEAN_KEYS = [
  'avoidWater',
  'avoidOceans',
  'avoidAir',
  'avoidDangerous',
  'avoidMazes',
  'allowLocked',
  'shortcuts',
  'useGate',
  'usePortal',
  'useNexus',
  'guideQuests',
  'guideTales',
  'warmMap',
  'warmMapMetered',
  'shareMapExits',
  'shareUnknownRooms',
] as const;

const AREA_ID = /^[a-z0-9][a-z0-9._:-]{0,63}$/;
const MAX_KINGDOMS = 64;
const MAX_CONTAINER = 60;

const KEY_PREFIX = 'shatteredarchive:worldmap:route:v1';

/** The DSL's record keeps the plain key; another world has its own, so one world's choices never reach another. */
export function routeSettingsKey(worldId: string): string {
  return worldId === 'dsl' ? KEY_PREFIX : `${KEY_PREFIX}:${worldId}`;
}

/** The terrain words a route with these settings must not cross. */
export function avoidedSectors(settings: RouteSettings): string[] {
  return [
    ...(settings.avoidWater ? WATER_SECTORS : []),
    ...(settings.avoidOceans ? OCEAN_SECTORS : []),
    ...(settings.avoidAir ? AIR_SECTORS : []),
  ];
}

/** The settings that lift these avoid options, and no others (SETTINGS-04: a patch names only what it changes). */
export function allowPatch(options: readonly AvoidOption[]): Partial<RouteSettings> {
  const patch: Partial<RouteSettings> = {};
  for (const option of options) {
    switch (option) {
      case 'dangerous':
        patch.avoidDangerous = false;
        break;
      case 'kingdoms':
        patch.avoidKingdoms = [];
        break;
      case 'water':
        patch.avoidWater = false;
        break;
      case 'oceans':
        patch.avoidOceans = false;
        break;
      case 'air':
        patch.avoidAir = false;
        break;
      case 'mazes':
        patch.avoidMazes = false;
        break;
      case 'locked':
        patch.allowLocked = true;
        break;
    }
  }
  return patch;
}

export function avoidedSubzoneKinds(settings: RouteSettings): SubzoneKind[] {
  return settings.avoidMazes ? ['maze'] : [];
}

function kingdomIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids: string[] = [];
  for (const v of value) {
    if (typeof v === 'string' && AREA_ID.test(v) && !ids.includes(v)) ids.push(v);
    if (ids.length >= MAX_KINGDOMS) break;
  }
  return ids;
}

/** The one normaliser: every value that gets in, from storage or from a caller, goes through here. */
export function normalizeRouteSettings(raw: unknown): RouteSettings {
  const v = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const settings: RouteSettings = { ...DEFAULT_ROUTE_SETTINGS, avoidKingdoms: kingdomIds(v.avoidKingdoms) };
  for (const key of BOOLEAN_KEYS) if (typeof v[key] === 'boolean') settings[key] = v[key];
  if (v.namedRouteMode === 'waypoints') settings.namedRouteMode = 'waypoints';
  if (typeof v.stoneContainer === 'string') settings.stoneContainer = v.stoneContainer.slice(0, MAX_CONTAINER);
  return settings;
}

/** Only what differs from the defaults, field by field. */
export function routeSettingsDifferences(settings: RouteSettings): Partial<RouteSettings> {
  const out: Partial<RouteSettings> = {};
  for (const key of BOOLEAN_KEYS) if (settings[key] !== DEFAULT_ROUTE_SETTINGS[key]) out[key] = settings[key];
  // the default list is empty: a list differs when it names anything
  if (settings.avoidKingdoms.length > 0) out.avoidKingdoms = settings.avoidKingdoms;
  if (settings.stoneContainer !== DEFAULT_ROUTE_SETTINGS.stoneContainer) out.stoneContainer = settings.stoneContainer;
  if (settings.namedRouteMode !== DEFAULT_ROUTE_SETTINGS.namedRouteMode) out.namedRouteMode = settings.namedRouteMode;
  return out;
}

export interface RouteSettingsStore {
  get(): RouteSettings;
  set(patch: Partial<RouteSettings>): void;
  /** Back to the defaults (unknown keys of a later build stay). */
  reset(): void;
  subscribe(listener: () => void): () => void;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

/** `storage`: omitted means the browser's localStorage, null means none (the choices then last until the page closes). */
export function createRouteSettingsStore(worldId: string, storage?: StorageLike | null): RouteSettingsStore {
  const key = routeSettingsKey(worldId);
  let backing: StorageLike | null = null;
  let text: string | null = null;
  try {
    // reading localStorage itself can throw in a browser that blocks it; so can getItem
    backing = storage === undefined ? window.localStorage : storage;
    text = backing?.getItem(key) ?? null;
  } catch {
    text = null;
  }

  let extras: Record<string, unknown> = {};
  let parsed: unknown = null;
  if (text !== null) {
    try {
      parsed = JSON.parse(text);
    } catch {
      // a damaged record is reported once, without its contents, and the defaults apply
      console.warn('The map route options could not be read; the defaults are used.');
    }
  }
  if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
    const known = new Set<string>([...BOOLEAN_KEYS, 'avoidKingdoms', 'stoneContainer', 'namedRouteMode']);
    extras = Object.fromEntries(Object.entries(parsed).filter(([k]) => !known.has(k)));
  }
  let current = normalizeRouteSettings(parsed);
  const listeners = new Set<() => void>();

  function commit(next: RouteSettings): void {
    current = next;
    try {
      backing?.setItem(key, JSON.stringify({ ...extras, ...routeSettingsDifferences(current) }));
    } catch {
      // storage refused: the choice lasts until the page closes
    }
    listeners.forEach((listener) => listener());
  }

  return {
    get: () => current,
    set: (patch) => commit(normalizeRouteSettings({ ...current, ...patch })),
    reset: () => commit({ ...DEFAULT_ROUTE_SETTINGS, avoidKingdoms: [] }),
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

const shared = new Map<string, RouteSettingsStore>();

/** The page's one store of a world, so every window and the route service read the same choices. */
export function sharedRouteSettings(worldId: string): RouteSettingsStore {
  let store = shared.get(worldId);
  if (store === undefined) {
    store = createRouteSettingsStore(worldId);
    shared.set(worldId, store);
  }
  return store;
}

/** Test-only: forget the shared stores. */
export function __resetSharedRouteSettingsForTests(): void {
  shared.clear();
}
