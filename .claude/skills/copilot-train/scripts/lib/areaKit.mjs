// A small kit for describing a training area as DATA in the shape the MUD Builder's own API takes
// (`GET/PUT /api/areas/:file`: sections of mobiles, objects, rooms, resets, shops, specials, scripts).
// Nothing here touches a file: `lib/builder.mjs` sends the result through the builder, which validates
// it (references, scripts, special functions) and writes it with its audit trail.

/** merc.h flag letters: A = 1, B = 2, ... Z = 2^25, then a = 2^26 (the header calls it aa), b = 2^27 (bb) ... one letter per flag, never two. */
export function flag(letters) {
  let total = 0;
  for (const letter of letters.match(/[A-Za-z]/g) ?? []) {
    const index = letter === letter.toUpperCase() ? letter.charCodeAt(0) - 65 : 26 + letter.charCodeAt(0) - 97;
    total += 2 ** index;
  }
  return total;
}

export const DIRECTIONS = { n: 0, e: 1, s: 2, w: 3, u: 4, d: 5, ne: 6, nw: 7, se: 8, sw: 9 };
const OPPOSITE = { 0: 2, 1: 3, 2: 0, 3: 1, 4: 5, 5: 4, 6: 9, 7: 8, 8: 7, 9: 6 };
export const opposite = (door) => OPPOSITE[door];

/** act flags (merc.h): IS_NPC A, SENTINEL B, SCAVENGER C, AGGRESSIVE F, STAY_AREA G, WIMPY H, TRAIN J, PRACTICE K, IS_HEALER aa */
export const ACT = {
  npc: flag('A'), sentinel: flag('B'), scavenger: flag('C'), aggressive: flag('F'), stayArea: flag('G'),
  wimpy: flag('H'), train: flag('J'), practice: flag('K'), healer: flag('a'),
};
export const ROOM = { dark: flag('A'), noMob: flag('C'), indoors: flag('D'), safe: flag('K'), noRecall: flag('N') };
export const WEAR = {
  take: flag('A'), finger: flag('B'), neck: flag('C'), body: flag('D'), head: flag('E'), legs: flag('F'), feet: flag('G'),
  hands: flag('H'), arms: flag('I'), shield: flag('J'), about: flag('K'), waist: flag('L'), wrist: flag('M'), wield: flag('N'), hold: flag('O'),
};
/** sector types */
export const SECTOR = { inside: 0, city: 1, field: 2, forest: 3, hills: 4, mountain: 5 };
/** reset door states */
export const DOOR = { open: 0, closed: 1, locked: 2 };
/** equipment slot numbers used by an `E` reset (merc.h WEAR_*) */
export const SLOT = { light: 0, finger: 1, neck: 3, body: 5, head: 6, legs: 7, feet: 8, hands: 9, arms: 10, shield: 11, about: 12, waist: 13, wield: 16, hold: 17 };

const dice = (number, type, bonus) => ({ number, type, bonus });

/** A mobile: level drives `consider`, so hit points and damage follow the level in a simple, readable way. */
export function mob({ vnum, name, short, long, description, level, act = [], race = 'human', alignment = 0, wealth = 0, sex = 'neutral', size = 'medium', damType = 'punch' }) {
  return {
    vnum, name, shortDescr: short, longDescr: long, description: description ?? `${short[0].toUpperCase()}${short.slice(1)} is here.`,
    race, act: act.reduce((sum, a) => sum + a, ACT.npc), affectedBy: 0, alignment, group: 0, level,
    hitroll: Math.max(0, level), hit: dice(Math.max(1, level), 8, level * 6), mana: dice(0, 0, 0),
    damage: dice(1, 4 + Math.floor(level / 2), level), damType, ac: [level * -2, level * -2, level * -2, level * -2],
    offFlags: 0, immFlags: 0, resFlags: 0, vulnFlags: 0, startPos: 'stand', defaultPos: 'stand', sex, wealth,
    form: 0, parts: 0, size, material: '0', flagRemovals: [],
  };
}

/** An object: `values` follow the item type (food hours, drink capacity, spell level and names, weapon dice ...). */
export function obj({ vnum, name, short, description, type, values = [0, 0, 0, 0, 0], wear = [WEAR.take], level = 1, weight = 5, cost = 0, material = 'generic', extraDescrs = [] }) {
  return {
    vnum, name, shortDescr: short, description, material, itemType: type, extraFlags: 0,
    wearFlags: wear.reduce((sum, w) => sum + w, 0), values, level, weight, cost, condition: 'P', affects: [], flagAffects: [], extraDescrs,
  };
}

export function exit(door, toVnum, { text = '', keyword = '', locks = 0, key = -1 } = {}) {
  return { door: DIRECTIONS[door] ?? door, description: text ? `${text}\n` : '', keyword, locks, key, toVnum };
}

export function room({ vnum, name, description, flags = [], sector = SECTOR.inside, exits = [], extraDescrs = [] }) {
  return {
    vnum, name, description: description.endsWith('\n') ? description : `${description}\n`, areaNumber: 0,
    roomFlags: flags.reduce((sum, f) => sum + f, 0), sectorType: sector, exits, extraDescrs,
  };
}

export const reset = {
  mob: (vnum, room, { limit = 1, perRoom = 1, note = '' } = {}) => ({ command: 'M', ifFlag: 0, arg1: vnum, arg2: limit, arg3: room, arg4: perRoom, comment: note ? `* ${note}` : '' }),
  object: (vnum, room, note = '') => ({ command: 'O', ifFlag: 0, arg1: vnum, arg2: -1, arg3: room, arg4: 0, comment: note ? `* ${note}` : '' }),
  give: (vnum, note = '') => ({ command: 'G', ifFlag: 1, arg1: vnum, arg2: -1, arg3: 0, arg4: 0, comment: note ? `* ${note}` : '' }),
  equip: (vnum, slot, note = '') => ({ command: 'E', ifFlag: 1, arg1: vnum, arg2: -1, arg3: slot, arg4: 0, comment: note ? `* ${note}` : '' }),
  put: (vnum, container, note = '') => ({ command: 'P', ifFlag: 1, arg1: vnum, arg2: 1, arg3: container, arg4: 1, comment: note ? `* ${note}` : '' }),
  door: (room, door, state, note = '') => ({ command: 'D', ifFlag: 0, arg1: room, arg2: DIRECTIONS[door] ?? door, arg3: state, arg4: 0, comment: note ? `* ${note}` : '' }),
};

export const shop = (keeper, buyTypes, { profitBuy = 120, profitSell = 40, openHour = 0, closeHour = 23, note = '' } = {}) => ({
  keeper, buyTypes: [...buyTypes, 0, 0, 0, 0, 0].slice(0, 5), profitBuy, profitSell, openHour, closeHour, comment: note ? `* ${note}` : '',
});
export const special = (mobVnum, specFun, note = '') => ({ command: 'M', mobVnum, specFun, comment: note ? `* ${note}` : '' });
export const script = (mobVnum, trigger, phrase, bodyLines) => ({ mobVnum, trigger, phrase, body: `${bodyLines.join('\n')}\n` });

/** Item type numbers a shop's `buyTypes` use (merc.h ITEM_*). */
export const ITEM_TYPE = { light: 1, scroll: 2, wand: 3, staff: 4, weapon: 5, treasure: 8, armor: 9, potion: 10, container: 15, drink_con: 17, key: 18, food: 19, fountain: 25, pill: 26 };

/**
 * Put the parts together in the builder's section order. `base` is the area section the builder already
 * holds for the file (its name, credits and vnum range), so a re-run never rewrites the header.
 */
export function assemble(base, parts) {
  return [
    base,
    { kind: 'mobiles', mobiles: parts.mobiles ?? [] },
    { kind: 'objects', objects: parts.objects ?? [] },
    { kind: 'rooms', rooms: parts.rooms ?? [] },
    { kind: 'resets', resets: parts.resets ?? [] },
    { kind: 'shops', shops: parts.shops ?? [] },
    { kind: 'specials', specials: parts.specials ?? [] },
    { kind: 'scripts', scripts: parts.scripts ?? [] },
  ];
}

/**
 * Check a recipe the way the builder will, before anything is sent: every vnum in range and used once, every exit
 * lands in a room (inside the area, or in the allowed outside rooms), exits come back, resets and scripts name things
 * that exist. Returns a list of problems (empty = fine).
 */
export function checkParts(range, parts, { outside = [], oneWay = false } = {}) {
  const problems = [];
  const outsideSet = new Set(outside);
  const mobs = new Set((parts.mobiles ?? []).map((m) => m.vnum));
  const objs = new Set((parts.objects ?? []).map((o) => o.vnum));
  const rooms = new Map((parts.rooms ?? []).map((r) => [r.vnum, r]));
  const all = [...(parts.mobiles ?? []), ...(parts.objects ?? []), ...(parts.rooms ?? [])].map((e) => e.vnum);
  const seen = new Set();
  for (const vnum of all) {
    if (vnum < range.min || vnum > range.max) problems.push(`vnum ${vnum} is outside ${range.min}-${range.max}`);
    if (seen.has(vnum)) problems.push(`vnum ${vnum} is used twice (mobs, objects and rooms share one namespace)`);
    seen.add(vnum);
  }
  for (const r of rooms.values()) {
    const doors = new Set();
    for (const e of r.exits) {
      if (doors.has(e.door)) problems.push(`room ${r.vnum} has two exits on door ${e.door}`);
      doors.add(e.door);
      const target = rooms.get(e.toVnum);
      if (!target) {
        if (!outsideSet.has(e.toVnum)) problems.push(`room ${r.vnum} exit ${e.door} leads to ${e.toVnum}, which is not in the area`);
      } else if (!oneWay && !target.exits.some((back) => back.door === opposite(e.door) && back.toVnum === r.vnum)) {
        problems.push(`room ${r.vnum} exit ${e.door} to ${e.toVnum} has no way back`);
      }
      if (e.locks && e.key >= 0 && !objs.has(e.key)) problems.push(`room ${r.vnum} door ${e.door} wants key ${e.key}, which is not an object of the area`);
    }
  }
  for (const rs of parts.resets ?? []) {
    if (rs.command === 'M' && (!mobs.has(rs.arg1) || !rooms.has(rs.arg3))) problems.push(`reset M ${rs.arg1} into ${rs.arg3}: mob or room missing`);
    if (rs.command === 'O' && (!objs.has(rs.arg1) || !rooms.has(rs.arg3))) problems.push(`reset O ${rs.arg1} into ${rs.arg3}: object or room missing`);
    if (['G', 'E', 'P'].includes(rs.command) && !objs.has(rs.arg1)) problems.push(`reset ${rs.command} names object ${rs.arg1}, which is missing`);
    if (rs.command === 'P' && !objs.has(rs.arg3)) problems.push(`reset P puts into container ${rs.arg3}, which is missing`);
    if (rs.command === 'D' && !rooms.has(rs.arg1)) problems.push(`reset D names room ${rs.arg1}, which is missing`);
  }
  for (const s of parts.shops ?? []) if (!mobs.has(s.keeper)) problems.push(`shop keeper ${s.keeper} is not a mob of the area`);
  for (const s of parts.specials ?? []) if (!mobs.has(s.mobVnum)) problems.push(`special on mob ${s.mobVnum}, which is missing`);
  for (const s of parts.scripts ?? []) if (!mobs.has(s.mobVnum)) problems.push(`script on mob ${s.mobVnum}, which is missing`);
  return problems;
}

const DIR_NAMES = ['n', 'e', 's', 'w', 'u', 'd', 'ne', 'nw', 'se', 'sw'];
/** The recipe's rooms in the shape `lib/firefield.mjs` reads from an .are file ({ vnum, name, exits: { dir: { to, door } } }), so a course can be checked before the area is built. */
export function roomsOf(parts) {
  const strip = (text) => text.replace(/\{./g, '').trim();
  return (parts.rooms ?? []).map((r) => ({ vnum: r.vnum, name: strip(r.name), exits: Object.fromEntries(r.exits.map((e) => [DIR_NAMES[e.door], { to: e.toVnum, door: e.locks !== 0 }])) }));
}
