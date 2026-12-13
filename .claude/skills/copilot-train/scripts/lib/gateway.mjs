/* global structuredClone */
// The gateway between the training world and the mirror (plan A67 Phase 55, A70).
//
// The Arkane mirror is a continent of its own: nothing joins it to Fire Field, where every trainee starts, and a mortal has no `goto`.
// A first try used a ferryman whose script `transfer`red the speaker, but the engine's `transfer` takes a literal name (`$n` is expanded only by
// say, emote and echo), so it moved nobody; the engine stays as it is. The gateway is a plain ONE-WAY exit: Emberwatch Tower, up, to the
// Room of Holy Ceremony (the way back is `recall`). The patch is idempotent, and removes the ferryman a first run may have left.
import { exit } from './areaKit.mjs';

export const FERRYMAN = 20090;
export const TOWER_NAME = 'Emberwatch Tower';
const UP = 4;
const TEXT = 'A shimmering stair of grey ash climbs toward a far-off hall.';

const plain = (text) => String(text).replace(/\{./g, '').trim();

/**
 * Gives the tower room of `firefield.are` an exit up to `ceremonyVnum`. Returns a copy of the sections and whether anything changed.
 * `towerVnum` is looked up by the caller from the room called TOWER_NAME; `ceremonyVnum` is the Simulacrum number of the Room of Holy Ceremony.
 */
export function addGateway(sections, { towerVnum, ceremonyVnum }) {
  const copy = structuredClone(sections);
  const rooms = copy.find((s) => s.kind === 'rooms');
  if (!rooms) throw new Error('firefield.are lacks a rooms section');
  const tower = rooms.rooms.find((r) => r.vnum === towerVnum);
  if (!tower || plain(tower.name) !== TOWER_NAME) throw new Error(`room ${towerVnum} is not ${TOWER_NAME}`);
  if (!Number.isInteger(ceremonyVnum) || ceremonyVnum < 1) throw new Error('the Room of Holy Ceremony has no Simulacrum number');
  let changed = false;

  const up = tower.exits.find((e) => e.door === UP);
  if (!up) { tower.exits.push(exit('u', ceremonyVnum, { text: TEXT })); tower.exits.sort((a, b) => a.door - b.door); changed = true; }
  else if (up.toVnum !== ceremonyVnum) { up.toVnum = ceremonyVnum; changed = true; }

  // the ferryman of the first try
  const mobiles = copy.find((s) => s.kind === 'mobiles');
  const resets = copy.find((s) => s.kind === 'resets');
  const scripts = copy.find((s) => s.kind === 'scripts');
  if (mobiles?.mobiles.some((m) => m.vnum === FERRYMAN)) {
    mobiles.mobiles = mobiles.mobiles.filter((m) => m.vnum !== FERRYMAN);
    if (resets) resets.resets = resets.resets.filter((r) => !(r.command === 'M' && r.arg1 === FERRYMAN));
    if (scripts) scripts.scripts = scripts.scripts.filter((s) => s.mobVnum !== FERRYMAN);
    changed = true;
  }
  return { sections: copy, changed };
}
