// apps/game-client/src/features/worldmap/route/shortcuts.ts
//
// Which of the character's recorded gates a route may use now. Pure. The rules are the spells' own: a Gate cannot reach a creature more than three levels
// above the caster and cannot cross an ocean to another continent; Portal and Nexus say neither, so a record is all they need.

import type { RouteShortcut } from '@shatteredarchive/shattered-maps-core';
import type { GateRecord } from './gateRecords';

/** The price of a cast, in moves. The site's search uses the same number (WorldMapApi.ShortcutCost): change both. */
export const SHORTCUT_COST = 8;
/** The most landing rooms one question to the site may name (WorldMapApi.MaxRouteVias). */
export const MAX_SHORTCUT_LANDINGS = 50;
const GATE_LEVELS_ABOVE = 3;

export interface Shortcut {
  /** The landing room. */
  to: string;
  areaId: string;
  cost: number;
  shortcut: RouteShortcut;
}

export interface ShortcutContext {
  /** The character's level; null while the game has not said. */
  level: number | null;
  /** The continent the route starts on. */
  continent: string;
  continentOf: (areaId: string) => string | undefined;
  /** Casts that did not work for this destination: command to when it failed. A later success clears it. */
  failed: ReadonlyMap<string, number>;
  /** Which spells the player lets a route use; a spell not named here is used. */
  allow?: Partial<Record<'gate' | 'portal' | 'nexus', boolean>>;
}

export function usableShortcuts(records: readonly GateRecord[], context: ShortcutContext): Shortcut[] {
  const { level, continent, continentOf, failed, allow = {} } = context;
  const out: Shortcut[] = [];
  const landings = new Set<string>();
  // the newest first: where two land in one room, the later success is the better one
  for (const record of [...records].sort((a, b) => b.at - a.at)) {
    const broke = failed.get(record.command);
    if (broke !== undefined && record.at <= broke) continue;
    if (allow[record.spell] === false) continue;
    if (record.spell === 'gate') {
      const { recommendedLevel } = record;
      if (recommendedLevel !== undefined && (level === null || recommendedLevel > level + GATE_LEVELS_ABOVE)) continue;
      if (continentOf(record.areaId) !== continent) continue;
    }
    const to = record.landingRoomIds[0];
    if (landings.has(to)) continue;
    landings.add(to);
    out.push({
      to,
      areaId: record.areaId,
      cost: SHORTCUT_COST,
      shortcut: {
        spell: record.spell,
        command: record.command,
        label: record.enter === undefined ? record.command : `${record.command}, then ${record.enter}`,
        ...(record.enter === undefined ? {} : { then: record.enter }),
      },
    });
    if (out.length === MAX_SHORTCUT_LANDINGS) break;
  }
  return out;
}
