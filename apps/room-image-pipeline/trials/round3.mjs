// Trial 2.2, third wording (owner: klein preferred; each kingdom and environment should have its own theme).
// The shared style keeps only mood and paint, the theme adds the place's look, the room's description decides the scene.
//   bash apps/room-image-pipeline/trials/run.sh round3.mjs
import fs from 'node:fs';
import path from 'node:path';
import { OUT, clean, draw, kleinGraph, loadAreas, pickRooms, zimageGraph } from './common.mjs';

export const STYLE =
  'Dark fantasy oil painting from a 1990s role-playing game, visible brushwork, seen at eye level by someone standing in the place. ' +
  'Gritty and weathered, deep shadows, muted colour.';

// [sheet, place, areas, rooms to draw, theme]
export const PLACES = [
  ['althainia-continent', 'Althainia', ['Althainia'], 3, 'A rich, proud and virtuous human trading capital: pale dressed stone, tall timbered guild houses, blue and gold banners, orderly and prosperous, clear cool daylight.'],
  ['althainia-continent', 'New Thalos', ['New Thalos'], 2, 'An Arabian desert sultanate: sandstone and whitewash, domes, minarets, pointed arches, patterned tile, awnings, palms, people in flowing robes and turbans, hot golden light.'],
  ['althainia-continent', 'Shalonesti', ['Shalonesti'], 2, 'An ancient elven kingdom: slender white and green marble, leaf-shaped arches, living trees grown into the architecture, silver lamps, tall elves with pointed ears, soft green-gold forest light.'],
  ['althainia-continent', 'Thaxanos', ['Thaxanos'], 2, 'A dwarven city carved inside a mountain: massive square pillars, angular runes, iron and bronze, forge fire, no sky, stout bearded dwarves.'],
  ['althainia-continent', 'Abaddon', ['Abaddon'], 2, 'An ancient undead city ruled by vampire queens: broken gothic ruins swallowed by marsh, black stone, hanging moss, pale fog, cold moonlight with touches of crimson.'],
  ['arkania-continent', 'Arkane', ['Arkane'], 3, 'A mystical neutral kingdom of mages: weathered blue-grey stone, crooked towers, arcane sigils, glowing crystals and drifting violet and teal light at dusk.'],
  ['arkania-continent', 'Verminasia', ['Verminasia'], 3, 'The capital of an evil kingdom: looming black basalt, iron spikes, chains, gargoyles, blood-red banners, choking smoke, sullen red light.'],
  ['arkania-continent', 'Marauders', ['Marauder Stronghold', 'Marauders Housing District'], 3, 'The home of a warlike conquering people: a mountain fortress of rough grey stone, iron, hides, tattered war standards, armed veterans, hard windy light.'],
  ['icewall-continent', 'Ganth', ['Ganth'], 3, 'A minotaur kingdom: oversized monumental stone, horned carvings, bronze, red clay, its people are tall bull-headed minotaurs in armour.'],
  ['icewall-continent', 'Nordmaar', ['Nordmaar'], 2, 'A northern Celtic kingdom: pale green granite, timber longhouses with thatch, knotwork carvings, standing stones, wool cloaks and tartan, grey mist.'],
  ['icewall-continent', 'Darkonin', ['Darkonin'], 2, 'A goblin and ogre kingdom built into a split mountain peak: crude heavy stone, scrap iron, bone trophies, smoky fires, blowing snow, its people are green goblins and hulking ogres.'],
  ['forests', 'The Great Tree', ['Great Tree, The'], 3, 'The inside and branches of one colossal ancient tree, where everything is far larger than life: bark like cliffs, huge leaves, dappled light and great height.'],
  ['forests', 'Verdant Woods', ['Verdant Woods'], 3, 'A deep untouched forest with no buildings: thick canopy, ferns, mossy roots, shafts of green light.'],
  ['towers', 'Enchantress Tower', ['Enchantress Tower'], 3, 'A steaming tropical jungle around a sorceress and her tower: saturated deep greens, vines, giant insects, humid haze, hints of rose-violet enchantment.'],
  ['towers', 'Dragon Tower', ['Dragon Tower'], 3, 'A tall forbidding tower sacred to dragons, in a thunderstorm: dark stone, scaled carvings, lightning, rain, guttering braziers.'],
  ['ice-and-sea', 'Ice Goblins', ['Ice Goblins'], 3, 'A savage goblin settlement in a frozen waste: blue ice, snow, crude shrines, runes, white-furred ice goblins, bitter blue light.'],
  ['ice-and-sea', 'Glonnoil Fjord', ['Glonnoil Fjord'], 2, 'A frozen northern fjord with no buildings: black rock, sheets of ice, heavy cold sea, spray, pale low sun.'],
  ['ice-and-sea', 'White Moon Isle', ['White Moon Isle'], 3, 'A warm stormy goblin sea and island: thick mist, heaving salt water, a large pale moon.'],
  ['tropica', 'The Rainforest', ['Rainforest, The'], 2, 'A primeval tropical rainforest with no buildings: giant trunks, hanging vines, mist rising from wet ground, green gloom.'],
  ['tropica', 'Crystal Bay', ['Crystal Bay'], 2, 'A tropical mountain bay: clear turquoise water, pale pebbles, steep rock, bright hazy sun.'],
  ['tropica', 'Magma Pits', ['Magma Pits'], 2, 'Volcanic caves deep underground: ribbed black rock, rivers of molten lava, steam, fierce orange glow.'],
];

// Cities start where earlier rounds did; elsewhere spread the picks across the area, one per title.
function choose(areas, count) {
  const connected = areas.length === 1 ? pickRooms(areas[0], 200) : [];
  if (['Althainia', 'Arkane', 'Verminasia'].includes(areas[0])) return connected.slice(0, count);
  const all = [...loadAreas(areas).rooms.values()].filter((r) => clean(r.description).length > 80);
  const seen = new Set();
  const unique = all.filter((r) => {
    const key = clean(r.title).toLowerCase();
    return !seen.has(key) && seen.add(key);
  });
  const pool = unique.length >= count ? unique : all;
  const n = Math.min(count, pool.length);
  return Array.from({ length: n }, (_, i) => pool[Math.floor((i * pool.length) / n)]);
}

const lane = (s) => clean(s).replace(/\bstreet\b/gi, 'lane').replace(/\bavenue\b/gi, 'way');
const prompt = (room, theme) => `${STYLE} ${theme} ${lane(room.description)} This is ${lane(room.title).toLowerCase()}.`;

const rooms = PLACES.flatMap(([group, place, areas, count, theme]) =>
  choose(areas, count).map((r) => ({ id: r.id, title: clean(r.title), description: clean(r.description), group, place, theme })),
);
const dir = path.join(OUT, 'round3');
fs.mkdirSync(path.join(dir, 'models'), { recursive: true });
fs.writeFileSync(path.join(dir, 'rooms.json'), JSON.stringify(rooms, null, 2));
console.log(rooms.length, 'rooms');
// klein first: it is the preferred model, so its pictures are there soonest
for (const [model, graph] of [
  ['klein', kleinGraph],
  ['zimage', zimageGraph],
]) {
  for (const [i, room] of rooms.entries()) {
    const file = path.join(dir, 'models', `${model}-${room.id}.png`);
    try {
      const seconds = await draw(graph(prompt(room, room.theme), 1000 + i), file);
      console.log(model, i + 1, '/', rooms.length, seconds, 's');
    } catch (err) {
      console.log('FAILED', model, room.id, err.message);
      process.exitCode = 1;
    }
  }
}
