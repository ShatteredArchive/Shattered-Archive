// The Academy: a training area for Copilot, described as data and built ONLY through the MUD Builder's API
// (`scripts/build-area.mjs`), never by editing an .are file. It stages what the real-play logs of
// 2026-12-06 to 2026-12-10 show people doing: eat and drink, heal, shop, kit up, practice, fight a graded
// ladder of monsters, flee and rest, work a quest by script, and explore a wing nobody has mapped.
//
// Layout (door letters are the game's own: n e s w u d):
//   Fire Field 20009 Cracked Flats --s--> 20100 Academy Gate --s--> 20101 Mess Hall
//   Mess Hall:   e 20102 Infirmary (healer)   w 20103 Armory (shop)   s 20104 Training Yard
//   Yard:        e 20109 Quartermaster (quest)  s 20105 Drill Field --s--> 20106 Gravel Path --s--> 20107 Old Quarry
//   Gravel Path: w 20108 Damp Cellar (spider)        Quarry: d 20111 Quarry Pit (troll)   e 20110 Foreman's Hut (key) --n--> 20114 Unmapped Passage --n--> 20115 Strange Chamber
//   Quartermaster: e 20113 Storeroom (locked door, the lantern)
import { ACT, ITEM_TYPE, ROOM, SECTOR, WEAR, DOOR, assemble, exit, mob, obj, reset, room, script, shop, special } from '../../scripts/lib/areaKit.mjs';

export const FILE = 'academy.are';
export const RANGE = { min: 20100, max: 20199 };
/** Rooms of other areas the Academy links to: Fire Field's Cracked Flats. */
export const OUTSIDE = [20009];

const V = {
  // rooms
  gate: 20100, mess: 20101, infirmary: 20102, armory: 20103, yard: 20104, drill: 20105, gravel: 20106, quarry: 20107,
  cellar: 20108, quartermaster: 20109, hut: 20110, pit: 20111, storeroom: 20113, passage: 20114, chamber: 20115,
  // mobiles
  cook: 20120, healer: 20121, armorer: 20122, master: 20123, dummy: 20124, rat: 20125, hound: 20126, goblin: 20127, spider: 20128,
  brute: 20129, troll: 20130, qm: 20131, stranger: 20132, ogre: 20133,
  // objects
  fountain: 20150, loaf: 20151, waterskin: 20152, sword: 20153, vest: 20154, buckler: 20155, key: 20156, lantern: 20157, crate: 20158,
  medal: 20159, ring: 20160, vial: 20161, parchment: 20162, healpot: 20163, armorpot: 20164,
};
export { V as VNUMS };

const rooms = [
  room({ vnum: V.gate, name: 'Academy Gate', flags: [ROOM.safe, ROOM.indoors], description: 'A squat gatehouse of fitted grey stone marks the Academy, where new arrivals learn the ways of the world before it tests them. A painted board over the arch reads: EAT, DRINK, MEND, ARM, PRACTISE, THEN FIGHT.', exits: [exit('n', 20009, { text: 'The ash of the Cracked Flats stretches away to the north.' }), exit('s', V.mess, { text: 'The mess hall lies south.' })] }),
  room({ vnum: V.mess, name: 'The Mess Hall', flags: [ROOM.safe, ROOM.indoors], description: 'Long scarred tables run the length of the hall. A cook ladles something steaming behind a counter, and a stone fountain gurgles in the centre of the floor. Doors lead east to the infirmary and west to the armory, and the training yard opens to the south.', exits: [exit('n', V.gate), exit('e', V.infirmary, { text: 'The infirmary, smelling of herbs.' }), exit('w', V.armory, { text: 'The armory, clinking with steel.' }), exit('s', V.yard, { text: 'Open sky and trampled sand.' })] }),
  room({ vnum: V.infirmary, name: 'The Infirmary', flags: [ROOM.safe, ROOM.indoors], description: 'Rows of narrow cots stand under a ceiling hung with drying herbs. A healer in a grey robe tends the beds and will mend anyone who can pay.', exits: [exit('w', V.mess)] }),
  room({ vnum: V.armory, name: 'The Armory', flags: [ROOM.safe, ROOM.indoors], description: 'Racks of blunted practice weapons and boiled-leather armour line the walls. The armorer will sell you something sturdier, and buy what you have outgrown.', exits: [exit('e', V.mess)] }),
  room({ vnum: V.yard, name: 'The Training Yard', flags: [ROOM.safe], sector: SECTOR.city, description: 'Trampled sand, a rack of wooden swords and a weathered guildmaster who will teach you what you have the practice and the training for. Paths lead south to the drill field and east to the quartermaster.', exits: [exit('n', V.mess), exit('s', V.drill), exit('e', V.quartermaster)] }),
  room({ vnum: V.drill, name: 'The Drill Field', sector: SECTOR.field, description: 'A flat field scored with the marks of a hundred drills. A straw training dummy leans on a post in the middle. Beyond it a gravel path leads on south.', exits: [exit('n', V.yard), exit('s', V.gravel)] }),
  room({ vnum: V.gravel, name: 'The Gravel Path', sector: SECTOR.field, description: 'A loose gravel path, wide enough for two to walk abreast. Small things rustle in the verges. A low doorway to the west leads down into a cellar.', exits: [exit('n', V.drill), exit('s', V.quarry), exit('w', V.cellar, { text: 'Stone steps lead into a damp cellar.' })] }),
  room({ vnum: V.cellar, name: 'The Damp Cellar', flags: [ROOM.dark, ROOM.indoors], description: 'Water beads on the stone and the air tastes of mould. Something with too many legs has spun a great web across the corner.', exits: [exit('e', V.gravel)] }),
  room({ vnum: V.quartermaster, name: "The Quartermaster's Office", flags: [ROOM.safe, ROOM.indoors], description: 'A cramped office stacked with ledgers and tagged crates. A heavy oak door in the east wall leads to the storeroom; it is shut and has a lock.', exits: [exit('w', V.yard), exit('e', V.storeroom, { text: 'A heavy oak door, shut.', keyword: 'door', locks: 1, key: V.key })] }),
  room({ vnum: V.quarry, name: 'The Old Quarry', sector: SECTOR.hills, description: 'A worked-out quarry of pale stone, the floor strewn with spoil. A foreman\'s hut stands to the east, and a sheer drop to the pit lies below. A brute of a man patrols the rim.', exits: [exit('n', V.gravel), exit('e', V.hut), exit('d', V.pit, { text: 'A steep path winds down into the pit.' })] }),
  room({ vnum: V.hut, name: "The Foreman's Hut", flags: [ROOM.indoors], description: 'A one-room hut with a table, a stool and a rack of tools. A narrow, unswept passage leads north from the back wall.', exits: [exit('w', V.quarry), exit('n', V.passage, { text: 'A passage nobody has bothered to name.' })] }),
  room({ vnum: V.pit, name: 'The Quarry Pit', flags: [ROOM.dark], sector: SECTOR.hills, description: 'The deepest, coldest part of the quarry. Bones are scattered across the floor. Whatever lives here does not welcome visitors.', exits: [exit('u', V.quarry)] }),
  room({ vnum: V.storeroom, name: 'The Storeroom', flags: [ROOM.safe, ROOM.indoors], description: 'Shelves of tagged tins and coiled rope. A supply crate sits on the floor.', exits: [exit('w', V.quartermaster, { text: 'The oak door back to the office.', keyword: 'door', locks: 1, key: V.key })] }),
  room({ vnum: V.passage, name: 'An Unmapped Passage', flags: [ROOM.indoors], description: 'The walls here are older than the quarry. Faded marks on the stone might once have been directions.', exits: [exit('s', V.hut), exit('n', V.chamber)] }),
  room({ vnum: V.chamber, name: 'A Strange Chamber', flags: [ROOM.indoors], description: 'A round chamber with a low domed ceiling. A hooded figure sits quietly by the far wall. A stone plaque is set into the wall, and several curious things lie about on a slab.', exits: [exit('s', V.passage)], extraDescrs: [{ keyword: 'plaque', description: 'The plaque reads: "What you do not know, read. What you cannot read, ask. What you cannot ask, try with care."\n' }] }),
];

const mobiles = [
  mob({ vnum: V.cook, name: 'cook mess', short: 'the mess cook', long: 'The mess cook stands behind the counter, ladle in hand.', level: 5, act: [ACT.sentinel], race: 'human' }),
  mob({ vnum: V.healer, name: 'healer infirmary', short: 'the infirmary healer', long: 'A healer in a grey robe moves quietly among the cots.', level: 20, act: [ACT.sentinel, ACT.healer], race: 'human' }),
  mob({ vnum: V.armorer, name: 'armorer', short: 'the armorer', long: 'The armorer leans on a counter stacked with leather and steel.', level: 10, act: [ACT.sentinel], race: 'human' }),
  mob({ vnum: V.master, name: 'guildmaster master', short: 'the guildmaster', long: 'The guildmaster leans on a wooden sword, watching the yard.', level: 30, act: [ACT.sentinel, ACT.train, ACT.practice], race: 'human' }),
  mob({ vnum: V.dummy, name: 'dummy straw training', short: 'a straw training dummy', long: 'A straw training dummy leans on its post.', level: 1, act: [ACT.sentinel], race: 'construct' }),
  mob({ vnum: V.rat, name: 'rat quarry', short: 'a quarry rat', long: 'A quarry rat bares its yellow teeth at you.', level: 3, act: [ACT.aggressive, ACT.sentinel], race: 'rodent', size: 'tiny', damType: 'bite' }),
  mob({ vnum: V.hound, name: 'hound stray dog', short: 'a stray hound', long: 'A lean stray hound watches you from the verge.', level: 6, act: [ACT.sentinel], race: 'dog', size: 'small', damType: 'bite' }),
  mob({ vnum: V.goblin, name: 'goblin nervous', short: 'a nervous goblin', long: 'A nervous goblin fidgets by the path, ready to bolt.', level: 5, act: [ACT.wimpy, ACT.sentinel], race: 'goblin', size: 'small' }),
  mob({ vnum: V.spider, name: 'spider cellar venomous', short: 'a cellar spider', long: 'A pale cellar spider hangs in its web, mandibles working.', level: 7, act: [ACT.aggressive, ACT.sentinel], race: 'spider', size: 'small', damType: 'bite' }),
  mob({ vnum: V.brute, name: 'brute quarry', short: 'a quarry brute', long: 'A quarry brute with arms like tree trunks patrols the rim.', level: 11, act: [ACT.sentinel], race: 'human', size: 'large' }),
  mob({ vnum: V.ogre, name: 'ogre', short: 'a gaunt ogre', long: 'A gaunt ogre squats in the shadow of the hut, gnawing a bone.', level: 15, act: [ACT.sentinel], race: 'giant', size: 'large' }),
  mob({ vnum: V.troll, name: 'troll pit', short: 'a pit troll', long: 'A hulking pit troll crouches over its kill, ignoring you for now.', level: 18, act: [ACT.sentinel], race: 'giant', size: 'huge' }),
  mob({ vnum: V.qm, name: 'quartermaster', short: 'the quartermaster', long: 'The quartermaster peers anxiously over a ledger.', level: 12, act: [ACT.sentinel], race: 'human' }),
  mob({ vnum: V.stranger, name: 'stranger hooded figure', short: 'a hooded stranger', long: 'A hooded stranger sits quietly by the wall, watching.', level: 2, act: [ACT.sentinel], race: 'human' }),
];

const objects = [
  obj({ vnum: V.fountain, name: 'fountain stone', short: 'a stone fountain', description: 'A stone fountain gurgles in the centre of the hall.', type: 'fountain', values: [0, 0, 'water', 0, 0], wear: [], weight: 0 }),
  obj({ vnum: V.loaf, name: 'loaf bread', short: 'a loaf of bread', description: 'A crusty loaf of bread lies here.', type: 'food', values: [12, 12, 0, 0, 0], weight: 5, cost: 15 }),
  obj({ vnum: V.waterskin, name: 'waterskin skin', short: 'a waterskin', description: 'A leather waterskin lies here.', type: 'drink_con', values: [20, 20, 0, 0, 0], weight: 10, cost: 25 }),
  obj({ vnum: V.sword, name: 'sword short iron', short: 'a short iron sword', description: 'A plain short sword lies here.', type: 'weapon', values: ['sword', 2, 5, 'slash', 0], wear: [WEAR.take, WEAR.wield], level: 3, weight: 40, cost: 90, material: 'iron' }),
  obj({ vnum: V.vest, name: 'vest leather', short: 'a leather vest', description: 'A boiled-leather vest lies here.', type: 'armor', values: [3, 3, 3, 0, 1], wear: [WEAR.take, WEAR.body], level: 3, weight: 80, cost: 120, material: 'leather' }),
  obj({ vnum: V.buckler, name: 'buckler small shield', short: 'a wooden buckler', description: 'A small wooden buckler lies here.', type: 'armor', values: [2, 2, 2, 0, 1], wear: [WEAR.take, WEAR.shield], level: 3, weight: 60, cost: 80, material: 'wood' }),
  obj({ vnum: V.key, name: 'key brass storeroom', short: 'a brass storeroom key', description: 'A small brass key lies here.', type: 'key', values: [0, 0, 0, 0, 0], weight: 1 }),
  obj({ vnum: V.lantern, name: 'lantern brass', short: "the quartermaster's brass lantern", description: 'A dented brass lantern sits here.', type: 'light', values: [0, 0, 100, 0, 0], weight: 10, cost: 5, material: 'brass' }),
  obj({ vnum: V.crate, name: 'crate supply', short: 'a supply crate', description: 'A supply crate sits here.', type: 'container', values: [100, 0, 0, 100, 100], wear: [], weight: 30 }),
  obj({ vnum: V.medal, name: 'medal bronze heavy', short: 'a heavy bronze medal', description: 'A heavy bronze medal glints here.', type: 'treasure', values: [0, 0, 0, 0, 0], weight: 2, cost: 150, material: 'bronze' }),
  obj({ vnum: V.ring, name: 'ring tarnished brass', short: 'a tarnished brass ring', description: 'A tarnished brass ring lies on the slab.', type: 'treasure', values: [0, 0, 0, 0, 0], wear: [WEAR.take, WEAR.finger], weight: 1, cost: 40, material: 'brass', extraDescrs: [{ keyword: 'ring', description: 'Worn smooth by many hands. Faint letters circle the band: "ONLY THE PATIENT PROSPER".\n' }] }),
  obj({ vnum: V.vial, name: 'vial unlabelled clear', short: 'an unlabelled vial', description: 'An unlabelled vial of clear liquid lies on the slab.', type: 'potion', values: [8, 'refresh', '', '', ''], weight: 3, cost: 60, material: 'glass' }),
  obj({ vnum: V.parchment, name: 'parchment curled scroll', short: 'a curled parchment', description: 'A curled parchment lies on the slab.', type: 'scroll', values: [8, 'armor', '', '', ''], weight: 2, cost: 70, material: 'paper' }),
  obj({ vnum: V.healpot, name: 'potion red healing', short: 'a red potion', description: 'A red potion sits here.', type: 'potion', values: [10, 'cure light', '', '', ''], weight: 3, cost: 80, material: 'glass' }),
  obj({ vnum: V.armorpot, name: 'potion blue strength', short: 'a blue potion', description: 'A blue potion sits here.', type: 'potion', values: [10, 'giant strength', '', '', ''], weight: 3, cost: 90, material: 'glass' }),
];

const resets = [
  reset.mob(V.cook, V.mess, { note: 'the mess cook' }), reset.give(V.loaf, 'loaf for sale'), reset.give(V.waterskin, 'waterskin for sale'),
  reset.object(V.fountain, V.mess, 'the fountain'),
  reset.mob(V.healer, V.infirmary, { note: 'the healer' }),
  reset.mob(V.armorer, V.armory, { note: 'the armorer' }), reset.give(V.sword, 'sword for sale'), reset.give(V.vest, 'vest for sale'), reset.give(V.buckler, 'buckler for sale'),
  reset.mob(V.master, V.yard, { note: 'the guildmaster' }),
  reset.mob(V.dummy, V.drill, { note: 'training dummy, level 1' }),
  reset.mob(V.rat, V.gravel, { limit: 2, perRoom: 2, note: 'quarry rats, level 3, aggressive' }),
  reset.mob(V.hound, V.gravel, { note: 'stray hound, level 6' }),
  reset.mob(V.goblin, V.drill, { note: 'nervous goblin, level 5, wimpy' }),
  reset.mob(V.spider, V.cellar, { note: 'cellar spider, level 7, poisonous' }),
  reset.mob(V.brute, V.quarry, { note: 'quarry brute, level 11' }),
  reset.mob(V.ogre, V.hut, { note: 'gaunt ogre, level 15' }),
  reset.mob(V.troll, V.pit, { note: 'pit troll, level 18' }),
  reset.mob(V.qm, V.quartermaster, { note: 'the quartermaster (quest giver)' }),
  reset.mob(V.stranger, V.chamber, { note: 'the hooded stranger' }),
  reset.object(V.key, V.hut, 'the storeroom key'),
  reset.door(V.quartermaster, 'e', DOOR.locked, 'storeroom door, locked'), reset.door(V.storeroom, 'w', DOOR.locked, 'storeroom door, locked'),
  reset.object(V.lantern, V.storeroom, 'the quest lantern'),
  reset.object(V.crate, V.storeroom, 'supply crate'), reset.put(V.healpot, V.crate, 'in the crate'), reset.put(V.armorpot, V.crate, 'in the crate'),
  reset.object(V.ring, V.chamber, 'unknown ring'), reset.object(V.vial, V.chamber, 'unknown vial'), reset.object(V.parchment, V.chamber, 'unknown scroll'),
];

const shops = [
  shop(V.cook, [ITEM_TYPE.food, ITEM_TYPE.drink_con], { note: 'the cook sells food and drink' }),
  shop(V.armorer, [ITEM_TYPE.weapon, ITEM_TYPE.armor], { note: 'the armorer buys and sells arms' }),
];
const specials = [special(V.spider, 'spec_poison', 'a poisonous bite')];

const scripts = [
  script(V.qm, 'greet', '100', ['say Ah, $n! Do you have a moment? I could use a hand.']),
  script(V.qm, 'speech', 'hand', ['say My brass lantern is in the storeroom, but the door is locked and I lost the key out at the foreman\'s hut.', 'say Bring me the lantern and I will pay you well.']),
  script(V.qm, 'speech', 'quest', ['say My brass lantern is in the storeroom, but the door is locked and I lost the key out at the foreman\'s hut.', 'say Bring me the lantern and I will pay you well.']),
  script(V.qm, 'give', 'lantern', ['say My lantern! Splendid, $n. Here is your reward.', 'oload ' + V.medal]),
  script(V.stranger, 'greet', '100', ['emote lifts a finger toward the plaque on the wall.', 'say Read before you touch, $n.']),
];

export const parts = { mobiles, objects, rooms, resets, shops, specials, scripts };

/** What the recipe adds to Fire Field: a way south from Cracked Flats to the Academy gate. Idempotent. */
export const attach = [{
  file: 'firefield.are',
  describe: 'Cracked Flats (20009) gets a south exit to the Academy Gate',
  patch(area) {
    const roomsSection = area.sections.find((s) => s.kind === 'rooms');
    const flats = roomsSection.rooms.find((r) => r.vnum === 20009);
    if (!flats) throw new Error('Fire Field has no room 20009');
    if (flats.exits.some((e) => e.door === 2)) return false;
    flats.exits.push(exit('s', V.gate, { text: 'A squat grey gatehouse stands to the south.' }));
    return true;
  },
}];

export const recipe = {
  file: FILE, name: 'The Academy', credits: '{ 1 18} Claude Training Academy', ...RANGE, outside: OUTSIDE, parts, attach,
  build: (base) => assemble(base, parts),
};
