// apps/game-client/src/features/worldmap/mine/submit.ts
//
// What "Send for review" sends: only the rooms, portals and routes the player ticked, built into `map-submission/1` and held to its rules before anything
// leaves the browser. Pure: no storage, no network. The window shows this document as it is, so what is seen is what is sent.

import {
  SUBMISSION_FORMAT,
  SUBMISSION_LIMITS,
  buildIndex,
  readSubmission,
  type MapFile,
  type MapSubmission,
  type NamedRoute,
  type SubmittedRoom,
} from '@shatteredarchive/shattered-maps-core';
import type { OwnPortal } from './portalStore';

export interface MineContent {
  layer: MapFile;
  portals: readonly OwnPortal[];
  routes: readonly NamedRoute[];
}

export interface Picked {
  rooms: ReadonlySet<string>;
  portals: ReadonlySet<string>;
  routes: ReadonlySet<string>;
}

export type Built = { ok: true; submission: MapSubmission } | { ok: false; reason: string };

/** The player's own rooms as they would be sent: where each is filed and where its exits lead. */
export function ownSubmittedRooms(layer: MapFile): SubmittedRoom[] {
  const links = new Map(layer.links.map((l) => [l.id, l]));
  const rooms: SubmittedRoom[] = [];
  for (const continent of layer.continents)
    for (const area of continent.areas)
      for (const subzone of area.subzones)
        for (const room of subzone.rooms) {
          if (room.aliasOf !== undefined) continue;
          const exits: SubmittedRoom['exits'] = {};
          for (const [dir, linkId] of Object.entries(room.exits)) exits[dir as keyof SubmittedRoom['exits']] = links.get(linkId)?.to ?? null;
          rooms.push({
            id: room.id,
            title: room.title,
            ...(room.sector ? { sector: room.sector } : {}),
            ...(room.description ? { description: room.description } : {}),
            place: { continentId: continent.id, continent: continent.name, areaId: area.id, area: area.name, subzoneId: subzone.id, subzone: subzone.name },
            exits,
          });
        }
  return rooms;
}

/** The player's own rooms that a ticked portal or route uses and that are not ticked: a reviewer cannot accept it without them. */
export function missingRooms(mine: MineContent, picked: Picked): string[] {
  const own = new Set(buildIndex(mine.layer).rooms.keys());
  const used = [
    ...mine.portals.filter((p) => picked.portals.has(p.id)).flatMap((p) => [p.from, p.to]),
    ...mine.routes.filter((r) => picked.routes.has(r.id)).flatMap((r) => r.rooms),
  ];
  return [...new Set(used.filter((id) => own.has(id) && !picked.rooms.has(id)))];
}

export function buildSubmission(world: string, mine: MineContent, picked: Picked): Built {
  const read = readSubmission({
    format: SUBMISSION_FORMAT,
    world,
    rooms: ownSubmittedRooms(mine.layer).filter((r) => picked.rooms.has(r.id)),
    portals: mine.portals.filter((p) => picked.portals.has(p.id)).map(({ from, command, to }) => ({ from, command, to })),
    routes: mine.routes.filter((r) => picked.routes.has(r.id)),
  });
  if (!read.ok) return { ok: false, reason: read.reason };
  if (new Blob([JSON.stringify(read.value)]).size > SUBMISSION_LIMITS.bytes) {
    return { ok: false, reason: 'This is larger than one submission may be. Send it in parts.' };
  }
  return { ok: true, submission: read.value };
}
