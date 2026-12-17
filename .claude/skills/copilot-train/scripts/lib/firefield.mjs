/**
 * Fire Field as the game's own area file describes it (`merc-mud/2.4/area/firefield.are`, the source of truth): the rooms, their exits and the
 * mobiles' levels. The course walks the character from room to room, so it needs the graph, and it reads the screen to know which room it is in
 * (a stage step that went wrong must show, not be assumed).
 */
import fs from 'node:fs';

export const AREA_DIR = 'C:/Projects/merc-mud/2.4/area';
export const FIREFIELD_FILE = `${AREA_DIR}/firefield.are`;
const DIRS = ['n', 'e', 's', 'w', 'u', 'd', 'ne', 'nw', 'se', 'sw']; // ROM 2.4 as customised: doors 0-9

const stripColour = (text) => text.replace(/\{./g, '').trim();

/** Rooms of an area file: { vnum, name, exits: { dir: vnum } }. Exits that leave the area are kept (the stable) but are not walkable in the graph. */
export function parseRooms(text) {
  const body = text.replace(/\r/g, '').split('#ROOMS')[1]?.split('#RESETS')[0] ?? '';
  const rooms = [];
  for (const block of body.split(/\n(?=#\d+\n)/)) {
    const head = /^\s*#(\d+)\n([^~]*)~/.exec(block);
    if (!head) continue;
    const exits = {};
    const re = /\nD(\d)\n[^~]*~\n[^~]*~\n(-?\d+) (-?\d+) (-?\d+)/g;
    for (let m = re.exec(block); m; m = re.exec(block)) exits[DIRS[Number(m[1])]] = { to: Number(m[4]), door: m[2] !== '0' };
    rooms.push({ vnum: Number(head[1]), name: stripColour(head[2]), exits });
  }
  return rooms;
}

/** Mobiles of an area file: { vnum, name (short), level }. The level is the first number of the line after the flags. */
export function parseMobiles(text) {
  const body = text.replace(/\r/g, '').split('#MOBILES')[1]?.split('#OBJECTS')[0] ?? '';
  const mobs = [];
  for (const block of body.split(/\n(?=#\d+\n)/)) {
    const head = /^\s*#(\d+)\n[^~]*~\n([^~]*)~/.exec(block);
    const stats = /~\n[A-Za-z]* -?\d+ -?\d+ -?\d+\n(\d+) /.exec(block);
    if (head && stats) mobs.push({ vnum: Number(head[1]), name: head[2].trim(), level: Number(stats[1]) });
  }
  return mobs;
}

export function loadArea(file = FIREFIELD_FILE) {
  const text = fs.readFileSync(file, 'latin1');
  return { rooms: parseRooms(text), mobiles: parseMobiles(text) };
}

/** Several area files read together (a course may span areas that are linked by exits): rooms and mobiles of all of them. */
export function loadAreas(names) {
  const all = names.map((name) => loadArea(`${AREA_DIR}/${name}`));
  return { rooms: all.flatMap((a) => a.rooms), mobiles: all.flatMap((a) => a.mobiles) };
}

/**
 * The directions to walk from one room to another over the area's own rooms (breadth first, doors not allowed), or undefined when there is no way.
 * `avoid` lists rooms to walk around (an aggressive mobile's room), unless the destination is one of them.
 */
export function route(rooms, from, to, avoid = []) {
  if (from === to) return [];
  const byVnum = new Map(rooms.map((r) => [r.vnum, r]));
  const seen = new Set([from]);
  const queue = [[from, []]];
  while (queue.length) {
    const [here, path] = queue.shift();
    for (const [dir, exit] of Object.entries(byVnum.get(here)?.exits ?? {})) {
      if (exit.door || seen.has(exit.to) || !byVnum.has(exit.to)) continue;
      if (exit.to !== to && avoid.includes(exit.to)) continue;
      if (exit.to === to) return [...path, dir];
      seen.add(exit.to);
      queue.push([exit.to, [...path, dir]]);
    }
  }
  return undefined;
}

/** The room the screen says the character is in: the last line (of the tail) that is exactly a room's name. Undefined when none is shown. */
export function locate(rooms, lines) {
  const names = new Map(rooms.map((r) => [r.name, r.vnum]));
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = stripColour(lines[i]).replace(/\s*\[[^\]]*\]\s*$/, '');
    if (names.has(line)) return names.get(line);
  }
  return undefined;
}
