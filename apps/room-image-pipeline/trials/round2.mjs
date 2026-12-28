// Trial 2.2, second wording (owner: darker and grittier, no lettering on signs; no modern streets). Same rooms and seeds as round 1.
//   bash apps/room-image-pipeline/trials/run.sh round2.mjs
import fs from 'node:fs';
import path from 'node:path';
import { CITIES, OUT, clean, draw, kleinGraph, pickRooms, sheet, zimageGraph } from './common.mjs';

export const STYLE =
  'Dark fantasy oil painting from a 1990s role-playing game, visible brushwork, seen at eye level by someone standing in the place. ' +
  'Grim and gritty: deep shadows, low overcast light broken by torches and lanterns, soot-stained and weathered stone, mud, rust and ' +
  'rotting timber, a muted palette of umber, slate and ember orange. A medieval world of rough cobbles, packed earth and hand carts. ' +
  'Every signboard is a bare weathered plank carved with a simple picture of the trade.';

// lowercase so a name reads as a kind of place, not as words to paint on a sign; "street" alone draws a modern road
const placeName = (title) => clean(title).toLowerCase().replace(/\bstreet\b/g, 'medieval lane').replace(/\bavenue\b/g, 'broad medieval way');
const prompt = (room) => `${STYLE} ${clean(room.description).replace(/\bstreet\b/gi, 'lane').replace(/\bavenue\b/gi, 'way')} This is ${placeName(room.title)}.`;

const rooms = CITIES.flatMap((city) => pickRooms(city, 6));
fs.mkdirSync(path.join(OUT, 'models'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'rooms.json'), JSON.stringify(rooms, null, 2));
const rows = rooms.map((r) => ({ heading: `${r.area}: ${clean(r.title)}`, text: clean(r.description), images: [] }));
for (const [model, graph] of [
  ['zimage', zimageGraph],
  ['klein', kleinGraph],
]) {
  for (const [i, room] of rooms.entries()) {
    const src = `round2/models/${model}-${room.id}.png`;
    const seconds = await draw(graph(prompt(room), 1000 + i), path.join(OUT, src));
    rows[i].images.push({ src: src, label: `${model}, ${seconds} s` });
    console.log(model, i + 1, '/', rooms.length, seconds, 's');
  }
}
fs.writeFileSync(path.join(OUT, 'round2', 'rooms.json'), JSON.stringify(rooms));
sheet(path.join(OUT, 'round2.html'), 'Trial 2.2 round 2 (darker, unlettered): Z-Image Turbo (left), FLUX.2 klein (right)', rows);
console.log('wrote', path.join(OUT, 'round2.html'));
