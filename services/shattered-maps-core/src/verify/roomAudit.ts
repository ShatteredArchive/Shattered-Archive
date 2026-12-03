/**
 * What the game-server logs say each published room looks like now, and what it looked like before.
 *
 * The logs are played back as the locator replay plays them (src/locate/replay.ts), and only a room the locator is SURE of is believed, from a
 * view whose title and exits line were both read. The locator is not sure of a room whose exits changed, so a title only one room carries is
 * also accepted while its description is still exactly the published one (only exits can then be new). A room the game has renamed can never
 * be located by its new title: it is accepted when its whole description is exactly that of one published room. The locator's "sure" is
 * wrong now and then, so a view whose long description is exactly another room's published text is not believed: it was probably there. For each room the newest title, description and exits are kept, and every
 * distinct description seen, with the first and last day it was seen.
 *
 * Pure: the caller reads the files and the map. The state can be saved after a day and given back to continue.
 */

import { buildIndex } from '../hierarchy.js';
import { createLocatorReplay, type ReplayView } from '../locate/replay.js';
import type { Direction, MapFile } from '../schema.js';

export interface SeenDescription {
  text: string;
  /** `YYYY-MM-DD` */
  first: string;
  last: string;
}

export interface AuditedRoom {
  /** The newest title and the exits shown with it, and the day. */
  title: string;
  exits: Direction[];
  day: string;
  /** Distinct descriptions (spacing apart), oldest first seen first. */
  descriptions: SeenDescription[];
}

export interface RoomAuditState {
  rooms: Record<string, AuditedRoom>;
  /** Views counted: read from a room the locator was sure of, or matched as a renamed room. */
  sure: number;
  renamed: number;
  /** Views ignored because their text is another room's. */
  elsewhere: number;
}

export function emptyAuditState(): RoomAuditState {
  return { rooms: {}, sure: 0, renamed: 0, elsewhere: 0 };
}

/** The same words, whatever the line breaks and spaces. */
export const sameText = (text: string): string => text.toLowerCase().replace(/\s+/g, ' ').trim();

/** A description at least this long names a room by itself. */
const LONG = 100;

export interface RoomAudit {
  /** One record of a jsonl file, oldest first. */
  line(raw: string): void;
  state(): RoomAuditState;
}

export function createRoomAudit(map: MapFile, options: { targets: readonly string[]; state?: RoomAuditState }): RoomAudit {
  const state = options.state ?? emptyAuditState();
  const byDescription = new Map<string, string[]>();
  const published = new Map<string, string>();
  for (const { room } of buildIndex(map).rooms.values()) {
    if (room.aliasOf !== undefined || room.description === undefined) continue;
    const key = sameText(room.description);
    published.set(room.id, key);
    if (key.length < LONG) continue;
    byDescription.set(key, [...(byDescription.get(key) ?? []), room.id]);
  }

  function believe(roomId: string, view: ReplayView, description: string): void {
    const held = state.rooms[roomId];
    const room: AuditedRoom = held ?? { title: view.title, exits: [], day: view.day, descriptions: [] };
    if (view.day >= room.day) {
      room.title = view.title;
      room.exits = [...view.exits];
      room.day = view.day;
    }
    const key = sameText(description);
    const seen = room.descriptions.find((d) => sameText(d.text) === key);
    if (seen) {
      if (view.day < seen.first) seen.first = view.day;
      if (view.day >= seen.last) {
        seen.last = view.day;
        seen.text = description;
      }
    } else room.descriptions.push({ text: description, first: view.day, last: view.day });
    state.rooms[roomId] = room;
  }

  const replay = createLocatorReplay(map, {
    targets: options.targets,
    onView(view) {
      if (view.description === undefined) return; // a brief, dark or partly printed view says nothing
      if (view.sureRoomId !== null) {
        const there = byDescription.get(sameText(view.description));
        if (there && !there.includes(view.sureRoomId)) {
          state.elsewhere += 1;
          return;
        }
        state.sure += 1;
        believe(view.sureRoomId, view, view.description);
        return;
      }
      if (view.titled.length > 0) {
        const only = view.titled.length === 1 ? view.titled[0] : undefined;
        if (only !== undefined && published.get(only) === sameText(view.description)) {
          state.sure += 1;
          believe(only, view, view.description);
        }
        return;
      }
      const named = byDescription.get(sameText(view.description));
      if (named?.length !== 1) return;
      state.renamed += 1;
      believe(named[0], view, view.description);
    },
  });

  return { line: (raw) => replay.line(raw), state: () => state };
}

/** The newest description of an audited room: the one last seen. */
export function newestDescription(room: AuditedRoom): SeenDescription {
  return room.descriptions.reduce((best, d) => (d.last >= best.last ? d : best));
}
