/* global structuredClone */
// Food, drink and a few coins in Fire Field (plan A69 Phase 72, G1): the road-worn merchant sells bread and a water skin, and a small pile
// of silver lies at the trailhead. A character with the coins can buy; one that leaves them lying cannot, which is the "no money" case.
// The patch is idempotent. The shop itself is already there (the merchant's buy types include food and drink containers).
import { ACT, obj, reset } from './areaKit.mjs';

export const MERCHANT = 20056;
export const BLACKSMITH = 20055;
export const TRAILHEAD = 20000;
export const BREAD = 20066;
export const SKIN = 20067;
export const COINS = 20068;
/** Silver in the pile: several loaves and skins at the shop's mark-up. */
export const SILVER = 200;

export const PROVISIONS = [
  obj({ vnum: BREAD, name: 'bread loaf', short: 'a loaf of trail bread', description: 'A loaf of hard trail bread lies here.', type: 'food', values: [18, 12, 0, 0, 0], cost: 10, weight: 10 }),
  obj({ vnum: SKIN, name: 'skin water', short: 'a leather water skin', description: 'A leather water skin lies here.', type: 'drink', values: [64, 64, 'water', 0, 0], cost: 20, weight: 20 }),
  obj({ vnum: COINS, name: 'coins silver', short: 'a small pile of silver', description: 'A small pile of silver coins glints in the ash here.', type: 'money', values: [SILVER, 0, 0, 0, 0], weight: 1 }),
];

const sectionOf = (sections, kind) => {
  const section = sections.find((s) => s.kind === kind);
  if (!section) throw new Error(`firefield.are lacks a ${kind} section`);
  return section[kind];
};

/** Returns a copy of the sections with the provisions in, and whether anything changed. */
export function addProvisions(sections) {
  const copy = structuredClone(sections);
  const rooms = sectionOf(copy, 'rooms');
  const mobiles = sectionOf(copy, 'mobiles');
  const objects = sectionOf(copy, 'objects');
  const resets = sectionOf(copy, 'resets');
  const shops = sectionOf(copy, 'shops');
  if (!rooms.some((r) => r.vnum === TRAILHEAD)) throw new Error(`room ${TRAILHEAD} is missing`);
  if (!shops.some((s) => s.keeper === MERCHANT)) throw new Error(`mobile ${MERCHANT} keeps no shop`);
  let changed = false;

  // shopkeepers stay at their posts: the game serves whichever it finds first in a room, so a wandering one hides the other's wares
  for (const vnum of [BLACKSMITH, MERCHANT]) {
    const keeper = mobiles.find((m) => m.vnum === vnum);
    if (!keeper) throw new Error(`mobile ${vnum} is missing`);
    if (Math.floor(keeper.act / ACT.sentinel) % 2 === 0) { keeper.act += ACT.sentinel; changed = true; }
  }

  for (const item of PROVISIONS) {
    if (rooms.some((r) => r.vnum === item.vnum) || mobiles.some((m) => m.vnum === item.vnum)) throw new Error(`number ${item.vnum} is taken`);
    const held = objects.find((o) => o.vnum === item.vnum);
    if (!held) { objects.push(structuredClone(item)); changed = true; }
    else if (held.name !== item.name) throw new Error(`number ${item.vnum} is another object (${held.name})`);
  }

  // what the merchant carries: G resets directly after the reset that puts them in the camp
  const at = resets.findIndex((r) => r.command === 'M' && r.arg1 === MERCHANT);
  if (at < 0) throw new Error(`mobile ${MERCHANT} has no reset`);
  for (const [vnum, note] of [[SKIN, 'a leather water skin'], [BREAD, 'a loaf of trail bread']]) {
    if (resets.some((r) => r.command === 'G' && r.arg1 === vnum)) continue;
    resets.splice(at + 1, 0, reset.give(vnum, note));
    changed = true;
  }
  if (!resets.some((r) => r.command === 'O' && r.arg1 === COINS)) { resets.push(reset.object(COINS, TRAILHEAD, 'a small pile of silver')); changed = true; }
  return { sections: copy, changed };
}
