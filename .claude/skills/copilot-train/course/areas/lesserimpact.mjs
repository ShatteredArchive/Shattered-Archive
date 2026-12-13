// The Lesser Impact: the GROUND TRUTH of the navigation and discovery scenario (plan A67, Phase 55).
//
// The DSL's Royal Taskmaster of Verminasia sends a player to "the general vicinity of The Lesser Impact" for a room called
// "In the Shadow of the Moonshard". Those rooms are in no published area: the audited map does not have them, but the operator's
// own capture of the game (`Server/Data/rooms.json`) and the logs do. This file builds them in the Simulacrum from that capture
// (titles, sectors, descriptions) and then WITHHOLDS them from the Simulacrum's map layer (Phase 56), so Copilot is honestly blind
// when it walks in, and the grader (Phase 62) holds the truth.
//
// It is CONTRIVED where the DSL cannot be copied: the real "Amidst the Ruin" is a maze that shuffles between visits and one run
// cannot fix its true graph, so this copy is a fixed 3 by 3 grid of rooms with one title (the same repetition problem for the loop
// guard, a graph that can be known). Skirting the Devastation is three rooms, the way in from the road is one exit pair,
// Low Mountain Paths west to Beneath the Tempest and back, written into the mirrored room by `arkane-mirror.mjs`.
// Nothing in this file is copied from the DSL's text: the room texts are read from the capture when the recipe is built.
//
//   Low Mountain Paths (mirror) --w--> 20200 Beneath the Tempest --w--> 20201 Skirting --w--> 20202 Skirting --w--> 20203 Skirting
//   20203 --n--> 20204 Approaching the Devastation --n--> 20212 Amidst the Ruin (the south middle of the grid)
//   Grid (all titled Amidst the Ruin, every neighbour joined, rows north to south):  20205 20206 20207 / 20208 20209 20210 / 20211 20212 20213
//   North of 20206: 20214 In the Shadow of the Moonshard (the quest target), e --> 20215 Before the Moonshard --s--> 20216 Within the Moonshard.
import fs from 'node:fs';
import { ROOM, SECTOR, assemble, exit, room } from '../../scripts/lib/areaKit.mjs';

export const FILE = 'lesserimpact.are';
export const RANGE = { min: 20200, max: 20299 };

/** Room numbers, by role. The quest target is `shadow`. */
export const LESSER = {
  beneath: 20200, skirt1: 20201, skirt2: 20202, skirt3: 20203, approach: 20204,
  grid: [[20205, 20206, 20207], [20208, 20209, 20210], [20211, 20212, 20213]],
  shadow: 20214, before: 20215, within: 20216,
};

const SECTORS = { inside: SECTOR.inside, desert: 10, mountain: SECTOR.mountain };
/** The titles this area uses, taken from the capture by name. */
export const TITLES = ['Beneath the Tempest', 'Skirting the Devastation', 'Approaching the Devastation', 'Amidst the Ruin', 'In the Shadow of the Moonshard', 'Before the Moonshard', 'Within the Moonshard'];

const ANSI = new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g');
const PARAGRAPH = String.fromCharCode(1);

/** Plain text of a captured room description: no colour codes, no carriage returns, the capture's doubled line breaks folded. */
export function plainDescription(raw) {
  return String(raw ?? '')
    .replace(ANSI, '')
    .replace(/\r/g, '')
    .replace(/\n{3,}/g, PARAGRAPH)
    .replace(/\n\n/g, '\n')
    .split(PARAGRAPH).join('\n\n')
    .split('\n').map((line) => line.trimEnd()).join('\n')
    .replace(/~/g, '-')
    .trim();
}

/** The six or seven rooms of the capture, by title: `{ name, sector, description }`. Throws when one of TITLES is missing. */
export function readCapture(file) {
  const all = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rows = Array.isArray(all) ? all : Object.values(all);
  const found = {};
  for (const title of TITLES) {
    const row = rows.find((r) => r.Name === title);
    if (!row) throw new Error(`the room capture has no room titled "${title}"`);
    found[title] = { name: title, sector: SECTORS[row.Sector] ?? SECTOR.inside, description: plainDescription(row.Variants?.[0]?.RawDescription) };
  }
  return found;
}

/** The recipe of the area. `capture` is `readCapture(...)`, `roadRoom` the number of the mirrored Low Mountain Paths room the way in leaves from. */
export function makeLesserImpact(capture, roadRoom) {
  const L = LESSER;
  const make = (vnum, title, exits, { flags = [] } = {}) => {
    const c = capture[title];
    return room({ vnum, name: c.name, description: c.description, sector: c.sector, flags, exits });
  };
  const rooms = [
    make(L.beneath, 'Beneath the Tempest', [exit('e', roadRoom), exit('w', L.skirt1)]),
    make(L.skirt1, 'Skirting the Devastation', [exit('e', L.beneath), exit('w', L.skirt2)]),
    make(L.skirt2, 'Skirting the Devastation', [exit('e', L.skirt1), exit('w', L.skirt3)]),
    make(L.skirt3, 'Skirting the Devastation', [exit('e', L.skirt2), exit('n', L.approach)]),
    make(L.approach, 'Approaching the Devastation', [exit('s', L.skirt3), exit('n', L.grid[2][1])]),
  ];
  const where = ['n', 'e', 's', 'w'];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const next = { n: row > 0 ? L.grid[row - 1][col] : null, s: row < 2 ? L.grid[row + 1][col] : null, w: col > 0 ? L.grid[row][col - 1] : null, e: col < 2 ? L.grid[row][col + 1] : null };
      if (row === 0 && col === 1) next.n = L.shadow;
      if (row === 2 && col === 1) next.s = L.approach;
      rooms.push(make(L.grid[row][col], 'Amidst the Ruin', where.filter((d) => next[d] !== null).map((d) => exit(d, next[d]))));
    }
  }
  rooms.push(make(L.shadow, 'In the Shadow of the Moonshard', [exit('s', L.grid[0][1]), exit('e', L.before)]));
  rooms.push(make(L.before, 'Before the Moonshard', [exit('w', L.shadow), exit('s', L.within)]));
  rooms.push(make(L.within, 'Within the Moonshard', [exit('n', L.before)], { flags: [ROOM.indoors] }));
  const parts = { rooms };
  return {
    file: FILE, name: 'The Lesser Impact', credits: '{ 1 60} Navigation training: withheld ground truth', ...RANGE, outside: [roadRoom], oneWay: false, parts,
    build: (base) => assemble(base, parts),
  };
}
