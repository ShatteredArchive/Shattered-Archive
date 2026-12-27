// The quest bot's routes as editable defaults (see ../routeOverrides.ts for the storage rules): route ids, applying the user's
// overrides on top of the built-in hall paths and quest areas, and the catalog the config editor and `pq route` list.
import type { PluginRouteEntry, PluginRouteGroup } from '@shatteredarchive/types-client';
import type { RouteOverrides } from '../routeOverrides';

const HALL_ROUTE_LABELS: Record<string, string> = {
  quest_master: 'Recall to the task master',
  to_quest_master: 'Resting room to the task master',
  to_resting_room: 'Recall to the resting room',
  rest_command: 'Resting commands',
  justice_bind: 'Task master to Arkania (Justice bind)',
  icewall_port: 'Task master to Icewall',
  alth_port: 'Task master to Althainia port',
  alth_arena: 'Task master to the Althainia gaming arena',
  tropica_port: 'Task master to Tropica',
  succubus: 'Succubus gate',
  gem_merchant: 'Task master to the gem store (ends with the buy command)',
  vault: 'Recall to the vault room',
};

// ── ids ───────────────────────────────────────────────────────────────────────

export const hallRouteId = (home: string, key: string): string => `${home}:${key}`;
export const areaStartRouteId = (area: string): string => `area:${area}:start`;
export const areaRoomRouteId = (area: string, room: string): string => `area:${area}:room:${room}`;

export type ParsedRouteId =
  | { kind: 'hall'; home: string; key: string }
  | { kind: 'area-start'; area: string }
  | { kind: 'area-room'; area: string; room: string };

export function parseRouteId(id: string): ParsedRouteId | null {
  if (id.startsWith('area:')) {
    const rest = id.slice('area:'.length);
    const roomAt = rest.indexOf(':room:');
    if (roomAt > 0) {
      const room = rest.slice(roomAt + ':room:'.length);
      return room ? { kind: 'area-room', area: rest.slice(0, roomAt), room } : null;
    }
    if (rest.endsWith(':start') && rest.length > ':start'.length) {
      return { kind: 'area-start', area: rest.slice(0, -':start'.length) };
    }
    return null;
  }
  const colon = id.indexOf(':');
  if (colon <= 0 || colon === id.length - 1) return null;
  return { kind: 'hall', home: id.slice(0, colon), key: id.slice(colon + 1) };
}

// ── applying ──────────────────────────────────────────────────────────────────

/** A hall's paths with every overridden route replaced. Overrides for routes the hall does not have are ignored. */
export function applyHallOverrides<P extends Record<string, string[]>>(
  home: string,
  paths: P,
  overrides: RouteOverrides,
): P {
  let out = paths;
  for (const key of Object.keys(paths)) {
    const o = overrides[hallRouteId(home, key)];
    if (o) out = { ...out, [key]: [...o] };
  }
  return out;
}

type AreaShape = { start_to_area: string[]; walk_paths: Record<string, string[]> };

/** The areas with every overridden start walk and room path replaced. Areas and rooms that do not exist are ignored. */
export function applyAreaOverrides<A extends AreaShape>(
  areas: Record<string, A>,
  overrides: RouteOverrides,
): Record<string, A> {
  const ids = Object.keys(overrides);
  if (!ids.length) return areas;
  const out: Record<string, A> = { ...areas };
  for (const id of ids) {
    const p = parseRouteId(id);
    if (!p || p.kind === 'hall') continue;
    const area = out[p.area];
    if (!area) continue;
    if (p.kind === 'area-start') out[p.area] = { ...area, start_to_area: [...overrides[id]] };
    else if (Object.hasOwn(area.walk_paths, p.room))
      out[p.area] = { ...area, walk_paths: { ...area.walk_paths, [p.room]: [...overrides[id]] } };
  }
  return out;
}

// ── catalog (what the editor and `pq route list` show) ────────────────────────

export type RouteCatalog = { groups: PluginRouteGroup[]; routes: PluginRouteEntry[] };

const title = (s: string): string => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

export function buildRouteCatalog(
  homes: Record<string, { label: string; paths: Record<string, string[]> }>,
  areas: Record<string, AreaShape>,
): RouteCatalog {
  const groups: PluginRouteGroup[] = [];
  const routes: PluginRouteEntry[] = [];
  for (const [home, h] of Object.entries(homes)) {
    groups.push({ id: home, label: `Hall: ${h.label}` });
    for (const [key, commands] of Object.entries(h.paths)) {
      routes.push({
        id: hallRouteId(home, key),
        group: home,
        label: HALL_ROUTE_LABELS[key] ?? key,
        default: [...commands],
      });
    }
  }
  for (const name of Object.keys(areas).sort()) {
    const area = areas[name];
    const group = `area:${name}`;
    groups.push({ id: group, label: `Area: ${title(name)}` });
    routes.push({ id: areaStartRouteId(name), group, label: 'Port to the area', default: [...area.start_to_area] });
    for (const room of Object.keys(area.walk_paths).sort()) {
      routes.push({
        id: areaRoomRouteId(name, room),
        group,
        label: `Comb: ${room}`,
        default: [...area.walk_paths[room]],
      });
    }
  }
  return { groups, routes };
}
