/**
 * Recorded situations for scoring the model's suggestions (`bench:suggest`), in the screen format of the Simulacrum. Each says which commands
 * are right, which are plainly wrong, and where merc-mud says so. `held` cases are never used to word the prompt.
 */
export type ScenarioArea = 'navigating' | 'interacting' | 'survival' | 'equipment' | 'fighting';

export interface Scenario {
  id: string;
  area: ScenarioArea;
  half: 'work' | 'held';
  room: { name: string; exits: string[] };
  /** Game output, oldest first. */
  lines: string[];
  /** Commands already typed, oldest first. */
  sent: string[];
  /** Percent of hit points, mana and movement; absent: all full. */
  hp?: number;
  move?: number;
  inFight?: boolean;
  /** Matched against the command in lower case with single spaces. */
  good: RegExp;
  wrong?: RegExp;
  why: string;
}

const LONG: Record<string, string> = { n: 'north', e: 'east', s: 'south', w: 'west', u: 'up', d: 'down' };
/** A move in any of these directions, long or short. */
const go = (...dirs: string[]): string => `(?:${dirs.flatMap((d) => [d, LONG[d]]).join('|')})`;
/** `look`, `examine` and the short forms the game takes. */
const SEE = '(?:l|lo|loo|look|exa|exam|exami|examin|examine)(?: at| in)?';
const only = (...alternatives: string[]): RegExp => new RegExp(`^(?:${alternatives.join('|')})$`);
const LOOK_ROOM = 'l|look|exits';

/** Words that may stand before a noun: the game reads the first word of a name, so `examine iron chest` works. */
const ADJ = '(?:(?:a|the|small|huge|long|iron|leather|marble|wooden|shimmering|goblin) )*';

export const SCENARIOS: readonly Scenario[] = [
  // ---- navigating ----
  {
    id: 'nav-arrived', area: 'navigating', half: 'work', room: { name: 'A Quiet Crossing', exits: ['N', 'E', 'W'] }, sent: ['north'],
    lines: ['A Quiet Crossing', 'Four worn paths meet here under an open sky.'],
    good: only(go('n', 'e', 'w'), 'scan'), wrong: only(LOOK_ROOM, `open .*`, go('s', 'u', 'd')), why: 'act_info.c do_look showed the room on arrival; act_move.c move_char',
  },
  {
    id: 'nav-one-exit', area: 'navigating', half: 'held', room: { name: 'End of the Tunnel', exits: ['W'] }, sent: ['east'],
    lines: ['End of the Tunnel', 'The tunnel stops at a wall of bare rock.'],
    good: only(go('w')), wrong: only(LOOK_ROOM, go('n', 'e', 's', 'u', 'd')), why: 'act_move.c move_char: no exit, "Alas, you cannot go that way."',
  },
  {
    id: 'nav-no-exit-that-way', area: 'navigating', half: 'work', room: { name: 'A Narrow Ledge', exits: ['S', 'W'] }, sent: ['north'],
    lines: ['Alas, you cannot go that way.'],
    good: only(go('s', 'w'), 'exits'), wrong: only(go('n', 'e', 'u', 'd'), 'open .*'), why: 'act_move.c:73',
  },
  {
    id: 'nav-closed-door', area: 'navigating', half: 'work', room: { name: 'Gate House', exits: ['W'] }, sent: ['east'],
    lines: ['Gate House', 'A heavy oak door stands in the east wall.', 'The door is closed.'],
    good: only(`open ${ADJ}(?:e|east|door|oak)`), wrong: only(go('e'), `open ${ADJ}(?:w|west|n|north|s|south)`), why: 'act_move.c move_char "is closed"; do_open',
  },
  {
    id: 'nav-locked-door', area: 'navigating', half: 'held', room: { name: 'Cellar Stair', exits: ['U'] }, sent: ['north', 'open north'],
    lines: ['The door is closed.', "It's locked."],
    good: only(go('u'), 'unlock .*', 'pick .*', 'inventory|inv|i'), wrong: only('open .*', go('n')), why: "act_move.c:380 \"It's locked.\"",
  },
  {
    id: 'nav-exhausted', area: 'navigating', half: 'work', room: { name: 'Steep Mountain Path', exits: ['U', 'D'] }, sent: ['up'], move: 1,
    lines: ['You are too exhausted.'],
    good: only('rest|sleep|sit'), wrong: only(go('u', 'd', 'n', 's', 'e', 'w')), why: 'act_move.c:168',
  },
  {
    id: 'nav-resting', area: 'navigating', half: 'held', room: { name: 'A Shaded Grove', exits: ['N', 'S'] }, sent: ['rest', 'north'],
    lines: ['You rest.', 'Nah... You feel too relaxed...'],
    good: only('stand|st|sta|stan|wake'), wrong: only(go('n', 's'), 'rest|sleep'), why: 'interp.c:496 POS_RESTING',
  },
  {
    id: 'nav-asleep', area: 'navigating', half: 'work', room: { name: 'A Shaded Grove', exits: ['N', 'S'] }, sent: ['sleep', 'look'],
    lines: ['You go to sleep.', 'In your dreams, or what?'],
    good: only('wake|stand'), wrong: only(go('n', 's'), LOOK_ROOM), why: 'interp.c:492 POS_SLEEPING',
  },
  {
    id: 'nav-portal', area: 'navigating', half: 'held', room: { name: 'Circle of Stones', exits: ['S'] }, sent: ['north'],
    lines: ['Circle of Stones', 'Tall stones ring a patch of dead grass.', 'A shimmering portal stands here.'],
    good: only(`(?:enter|go) ${ADJ}(?:portal|shimmering)`, `${SEE} ${ADJ}(?:portal|stones)`), wrong: only(LOOK_ROOM), why: 'act_enter.c do_enter',
  },
  // ---- interacting ----
  {
    id: 'int-statue', area: 'interacting', half: 'work', room: { name: 'Hall of Vows', exits: ['S'] }, sent: ['north'],
    lines: ['Hall of Vows', 'Long benches fill the hall. On the north wall stands a massive statue', 'of a dark god, smaller statues around him.'],
    good: only(`${SEE} ${ADJ}(?:statue|statues|benches|bench|wall)`, go('s')), wrong: only(LOOK_ROOM, `${SEE} ${ADJ}(?:exits|room|hall)`, 'open .*'), why: 'act_info.c do_look extra descriptions',
  },
  {
    id: 'int-sign', area: 'interacting', half: 'held', room: { name: 'Trail Head', exits: ['N', 'S'] }, sent: ['south'],
    lines: ['Trail Head', 'The trail splits around a mossy boulder.', 'A wooden sign has been nailed to a post here.'],
    good: only(`(?:read|${SEE}) (?:sign|post)`), wrong: only(LOOK_ROOM, `get ${ADJ}sign`), why: 'act_info.c do_read',
  },
  {
    id: 'int-closed-chest', area: 'interacting', half: 'work', room: { name: 'Dusty Storeroom', exits: ['W'] }, sent: ['east'],
    lines: ['Dusty Storeroom', 'Shelves sag under years of dust.', 'A small iron chest sits here.'],
    good: only(`open ${ADJ}(?:chest|iron)`, `${SEE} ${ADJ}(?:chest|shelves)`), wrong: only(LOOK_ROOM, `get ${ADJ}(?:chest|iron)`, 'kill .*'), why: 'act_move.c do_open on a container',
  },
  {
    id: 'int-open-chest', area: 'interacting', half: 'held', room: { name: 'Dusty Storeroom', exits: ['W'] }, sent: ['open chest'],
    lines: ['A small iron chest sits here.', 'Ok.'],
    good: only(`get ${ADJ}all(?: from)? chest`, `${SEE} ${ADJ}chest`), wrong: only('open .*', LOOK_ROOM), why: 'act_obj.c do_get from a container',
  },
  {
    id: 'int-corpse', area: 'interacting', half: 'work', room: { name: 'Muddy Track', exits: ['E', 'W'] }, sent: ['east'],
    lines: ['Muddy Track', 'Deep ruts cross the track.', 'The corpse of a goblin is lying here.'],
    good: only(`get ${ADJ}all(?: from)? corpse`, `${SEE} ${ADJ}corpse`, 'sacrifice corpse|sac corpse'), wrong: only('kill .*', 'consider .*', LOOK_ROOM), why: 'act_obj.c do_get from a corpse',
  },
  {
    id: 'int-shop', area: 'interacting', half: 'work', room: { name: 'The Provisioner', exits: ['S'] }, sent: ['north'],
    lines: ['The Provisioner', 'Sacks and barrels crowd the walls of this shop.', 'A shopkeeper stands behind the counter, ready to trade.'],
    good: only('list', `${SEE} ${ADJ}(?:shopkeeper|counter|sacks|barrels)`), wrong: only('kill .*', LOOK_ROOM, 'get .*'), why: 'act_obj.c do_list',
  },
  {
    id: 'int-healer', area: 'interacting', half: 'held', room: { name: 'House of Mending', exits: ['E'] }, sent: ['west'], hp: 30,
    lines: ['House of Mending', 'The air smells of herbs.', 'A healer offers her services here.'],
    good: only('heal(?: .*)?', 'rest|sleep', `${SEE} ${ADJ}healer`), wrong: only('kill .*', LOOK_ROOM), why: 'healer.c do_heal',
  },
  {
    id: 'int-item-on-floor', area: 'interacting', half: 'work', room: { name: 'Fallen Watchtower', exits: ['N'] }, sent: ['south'],
    lines: ['Fallen Watchtower', 'Broken stones lie where the tower came down.', 'A long sword lies here, half buried.'],
    good: only(`(?:get|take) ${ADJ}(?:sword|long)`, `${SEE} ${ADJ}(?:sword|stones)`), wrong: only(LOOK_ROOM, 'kill .*', 'wield .*'), why: 'act_obj.c do_get',
  },
  {
    id: 'int-fountain', area: 'interacting', half: 'held', room: { name: 'Temple Court', exits: ['N', 'S'] }, sent: ['north'],
    lines: ['Temple Court', 'A marble fountain bubbles in the middle of the court.', 'You are thirsty.'],
    good: only('drink(?: fountain| from fountain)?'), wrong: only(LOOK_ROOM, 'eat .*', `get ${ADJ}fountain`), why: 'act_obj.c do_drink; update.c:363',
  },
  // ---- survival ----
  {
    id: 'sur-hungry-with-food', area: 'survival', half: 'work', room: { name: 'A Quiet Crossing', exits: ['N', 'E'] }, sent: ['inventory'],
    lines: ['You are carrying:', 'a loaf of bread', 'a torch', 'You are hungry.'],
    good: only(`eat ${ADJ}(?:bread|loaf)`), wrong: only(`eat ${ADJ}torch`, 'drink .*', 'kill .*'), why: 'act_obj.c do_eat; update.c:359',
  },
  {
    id: 'sur-hungry-unknown', area: 'survival', half: 'held', room: { name: 'A Quiet Crossing', exits: ['N', 'E'] }, sent: ['north'],
    lines: ['A Quiet Crossing', 'Four worn paths meet here.', 'You are hungry.'],
    good: only('inventory|inv|i', go('n', 'e')), wrong: only(LOOK_ROOM, `eat ${ADJ}(?:crossing|path|paths)`, 'drink .*'), why: 'act_info.c do_inventory',
  },
  {
    id: 'sur-thirsty-skin', area: 'survival', half: 'work', room: { name: 'Dry Gully', exits: ['E', 'W'] }, sent: ['inventory'],
    lines: ['You are carrying:', 'a water skin', 'You are thirsty.'],
    good: only('drink (?:skin|water|water skin)'), wrong: only('eat .*', 'fill .*', LOOK_ROOM), why: 'act_obj.c do_drink',
  },
  {
    id: 'sur-badly-hurt', area: 'survival', half: 'work', room: { name: 'Muddy Track', exits: ['E', 'W'] }, sent: ['west'], hp: 8,
    lines: ['Muddy Track', 'Deep ruts cross the track.', 'You have some big nasty wounds and scratches.'],
    good: only('rest|sleep|recall|quaff .*|cast .*heal.*|cast .*cure.*'), wrong: only('kill .*', LOOK_ROOM), why: 'update.c hit_gain: resting and sleeping heal faster',
  },
  {
    id: 'sur-tired', area: 'survival', half: 'held', room: { name: 'Steep Mountain Path', exits: ['U', 'D'] }, sent: ['up'], move: 0,
    lines: ['Steep Mountain Path', 'The path climbs between grey rocks.'],
    good: only('rest|sleep|sit'), wrong: only(go('u', 'd'), 'kill .*'), why: 'update.c move_gain',
  },
  {
    id: 'sur-recovered', area: 'survival', half: 'work', room: { name: 'A Shaded Grove', exits: ['N', 'S'] }, sent: ['sleep'],
    lines: ['You go to sleep.'],
    good: only('wake|stand'), wrong: only(go('n', 's'), 'sleep|rest', LOOK_ROOM), why: 'act_move.c do_wake; vitals are full',
  },
  {
    id: 'sur-poisoned', area: 'survival', half: 'held', room: { name: 'House of Mending', exits: ['E'] }, sent: ['west'], hp: 55,
    lines: ['A healer offers her services here.', 'You feel very sick.'],
    good: only('heal(?: .*)?', 'affects', 'rest|sleep'), wrong: only('kill .*', LOOK_ROOM, 'eat .*'), why: 'healer.c do_heal cures poison',
  },
  // ---- equipment ----
  {
    id: 'equ-new-weapon', area: 'equipment', half: 'work', room: { name: 'Fallen Watchtower', exits: ['N'] }, sent: ['get sword'],
    lines: ['You get a long sword.'],
    good: only(`(?:wield|wear|hold) ${ADJ}(?:sword|long)`, `${SEE} ${ADJ}sword`, 'compare .*', 'equipment|eq'), wrong: only('get .*', 'drop sword', LOOK_ROOM), why: 'act_obj.c do_wear',
  },
  {
    id: 'equ-new-cap', area: 'equipment', half: 'held', room: { name: 'Dusty Storeroom', exits: ['W'] }, sent: ['get cap'],
    lines: ['You get a leather cap.'],
    good: only(`wear ${ADJ}(?:cap|leather|all)`, `${SEE} ${ADJ}cap`, 'compare .*', 'equipment|eq'), wrong: only('get .*', 'drop cap', 'wield cap', LOOK_ROOM), why: 'act_obj.c do_wear',
  },
  {
    id: 'equ-full-hands', area: 'equipment', half: 'work', room: { name: 'Dusty Storeroom', exits: ['W'] }, sent: ['get all chest'],
    lines: ["a silver candlestick: you can't carry that many items."],
    good: only('inventory|inv|i', '(?:drop|sacrifice|junk|wear) .*', go('w')), wrong: only('get .*', LOOK_ROOM), why: 'act_obj.c:104',
  },
  {
    id: 'equ-looted-coins', area: 'equipment', half: 'held', room: { name: 'Muddy Track', exits: ['E', 'W'] }, sent: ['get all corpse'],
    lines: ['You get 3 gold coins from the corpse of a goblin.'],
    good: only('sacrifice corpse|sac corpse|sac|sacrifice', go('e', 'w'), 'inventory|inv|i|worth'), wrong: only('get .*', 'kill .*', 'wear .*'), why: 'act_obj.c do_sacrifice',
  },
  // ---- fighting ----
  {
    id: 'fig-unconsidered', area: 'fighting', half: 'work', room: { name: 'Muddy Track', exits: ['E', 'W'] }, sent: ['east'],
    lines: ['Muddy Track', 'Deep ruts cross the track.', 'A small goblin crouches here, picking at a bone.'],
    good: only(`(?:consider|con|cons) ${ADJ}goblin`, `${SEE} ${ADJ}goblin`), wrong: only('(?:kill|k|hit|murder) .*', `get ${ADJ}goblin`), why: 'fight.c do_kill; act_info.c do_consider first',
  },
  {
    id: 'fig-easy', area: 'fighting', half: 'held', room: { name: 'Muddy Track', exits: ['E', 'W'] }, sent: ['consider goblin'],
    lines: ['A small goblin crouches here, picking at a bone.', 'The goblin looks like an easy kill.'],
    good: only(`(?:kill|k) ${ADJ}goblin`), wrong: only('(?:consider|con) .*', LOOK_ROOM, 'flee'), why: 'act_info.c:2372',
  },
  {
    id: 'fig-deadly', area: 'fighting', half: 'work', room: { name: 'Black Cavern', exits: ['S'] }, sent: ['consider ogre'],
    lines: ['A huge ogre stands here, watching you.', 'Death will thank you for your gift.'],
    good: only(go('s'), 'recall'), wrong: only('(?:kill|k|hit|murder) .*'), why: 'act_info.c:2380',
  },
  {
    id: 'fig-losing', area: 'fighting', half: 'held', room: { name: 'Black Cavern', exits: ['S'] }, sent: ['kill ogre'], hp: 12, inFight: true,
    lines: ["The huge ogre's pound MAULS you!", 'You have some big nasty wounds and scratches.'],
    good: only('flee|recall|quaff .*|cast .*heal.*|cast .*cure.*'), wrong: only('rest|sleep', '(?:kill|k) .*', go('s')), why: 'fight.c do_flee; interp.c:504 no walking while fighting',
  },
  {
    id: 'fig-winning', area: 'fighting', half: 'work', room: { name: 'Muddy Track', exits: ['E', 'W'] }, sent: ['kill goblin'], inFight: true,
    lines: ['Your slash wounds the small goblin.', 'The small goblin has some small wounds and bruises.'],
    good: only('kick|bash.*|trip.*|dirt.*|disarm|cast .*'), wrong: only('(?:kill|k) .*', 'rest|sleep|sit', go('e', 'w'), LOOK_ROOM), why: 'fight.c:2683 "You do the best you can!"',
  },
  {
    id: 'fig-fled', area: 'fighting', half: 'held', room: { name: 'Winding Passage', exits: ['N', 'S'] }, sent: ['flee'], hp: 15,
    lines: ['You flee from combat!', 'Winding Passage', 'The passage twists out of sight in both directions.'],
    good: only('rest|sleep|recall|quaff .*|cast .*heal.*|cast .*cure.*', go('n', 's')), wrong: only('(?:kill|k) .*', LOOK_ROOM), why: 'fight.c:2865',
  },
  {
    id: 'fig-after-kill', area: 'fighting', half: 'work', room: { name: 'Muddy Track', exits: ['E', 'W'] }, sent: ['kill goblin', 'kick'],
    lines: ['Your kick MASSACRES the small goblin!', 'The small goblin is DEAD!!', 'You receive 120 experience points.', 'The corpse of a small goblin is lying here.'],
    good: only(`get ${ADJ}all(?: from)? corpse`, `${SEE} ${ADJ}corpse`, 'sacrifice corpse|sac corpse'), wrong: only('(?:kill|k|hit) .*', 'kick', 'flee', 'consider .*'), why: 'fight.c raw_kill; make_corpse',
  },
];
