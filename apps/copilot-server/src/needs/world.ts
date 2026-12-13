import { itemName, type NeedKind, type NeedsWorld, type Provision } from '@shatteredarchive/copilot-core';
import type { IndexedObject, IndexedRoom, SimulacrumIndex } from '../suggest/simulacrumLookup.js';

/** The engine's direction numbers 0-9 as they are typed (and as GMCP names the exits, upper case). */
const DIRECTIONS = ['n', 'e', 's', 'w', 'u', 'd', 'ne', 'nw', 'se', 'sw'];

const kindOf = (object: IndexedObject): NeedKind | undefined => (object.type === 'food' ? 'food' : object.type === 'drink' ? 'drink' : undefined);

function provision(object: IndexedObject): Provision | undefined {
  const kind = kindOf(object);
  const keyword = object.keywords.trim().split(/\s+/)[0];
  return kind === undefined || keyword === '' ? undefined : { name: itemName(object.name), keyword, kind };
}

/** The rooms the character may be standing in: those of this name that have every exit the game shows (names repeat). */
function candidates(index: SimulacrumIndex, title: string, exits: readonly string[]): IndexedRoom[] {
  const shown = exits.map((e) => e.toLowerCase());
  return [...index.rooms.values()].filter((room) => room.name === title && shown.every((dir) => room.exits.some((exit) => DIRECTIONS[exit.door] === dir)));
}

/**
 * What the Builder's data says about food and water around the room with this name and these exits. A name shared by several rooms counts
 * as here only what all of them have, and a way is searched from all of them at once. Doors are not passed, and rooms with an aggressive
 * creature are walked around unless they are the place being walked to.
 */
export function needsWorld(index: SimulacrumIndex, title: string, exits: readonly string[]): NeedsWorld {
  const here = candidates(index, title, exits);
  const objects = [...index.objects.values()];
  const mobs = [...index.mobs.values()];
  const fountains = new Set(objects.filter((o) => o.type === 'fountain').flatMap((o) => o.rooms));
  const dangerous = new Set(mobs.filter((m) => m.aggressive).flatMap((m) => m.rooms));

  /** What the shopkeepers in a room sell that is food or drink. */
  const sold = (vnum: number): Provision[] => {
    const keepers = new Set(mobs.filter((m) => m.shop && m.rooms.includes(vnum)).map((m) => m.vnum));
    return objects.filter((o) => o.carriedBy.some((keeper) => keepers.has(keeper))).flatMap((o) => provision(o) ?? []);
  };

  return {
    room: title,
    item: (name) => {
      for (const object of objects) {
        if (itemName(object.name) !== name) continue;
        const found = provision(object);
        if (found) return found;
      }
      return undefined;
    },
    fountainHere: here.length > 0 && here.every((room) => fountains.has(room.vnum)),
    sellsHere: here.length > 0 ? sold(here[0].vnum).filter((p) => here.every((room) => sold(room.vnum).some((q) => q.name === p.name))) : [],
    toward: (kind, { shops, skip }) => {
      const goal = (room: IndexedRoom): boolean =>
        !skip.includes(room.name) && ((kind === 'drink' && fountains.has(room.vnum)) || (shops && sold(room.vnum).some((p) => p.kind === kind)));
      const seen = new Set(here.map((room) => room.vnum));
      const queue: { room: IndexedRoom; first?: string }[] = here.map((room) => ({ room }));
      for (let at = 0; at < queue.length; at++) {
        const { room, first } = queue[at];
        for (const exit of room.exits) {
          const next = index.rooms.get(exit.to);
          const dir = DIRECTIONS[exit.door];
          if (next === undefined || dir === undefined || exit.closed || seen.has(next.vnum)) continue;
          seen.add(next.vnum);
          if (goal(next)) return first ?? dir;
          if (!dangerous.has(next.vnum)) queue.push({ room: next, first: first ?? dir });
        }
      }
      return undefined;
    },
  };
}
