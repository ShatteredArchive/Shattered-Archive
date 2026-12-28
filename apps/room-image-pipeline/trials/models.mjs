// Trial 2.2: both models over six connected rooms of each city with one shared style paragraph.
//   bash apps/room-image-pipeline/trials/run.sh models.mjs
import fs from 'node:fs';
import path from 'node:path';
import { CITIES, OUT, STYLE, clean, draw, kleinGraph, pickRooms, sheet, zimageGraph } from './common.mjs';

const rooms = CITIES.flatMap((city) => pickRooms(city, 6));
const prompt = (room) => `${STYLE} The place is ${clean(room.title)}. ${clean(room.description)}`;
fs.mkdirSync(path.join(OUT, 'models'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'rooms.json'), JSON.stringify(rooms, null, 2));

const rows = rooms.map((r) => ({ heading: `${r.area}: ${clean(r.title)}`, text: clean(r.description), images: [] }));
for (const [model, graph] of [
  ['zimage', zimageGraph],
  ['klein', kleinGraph],
]) {
  for (const [i, room] of rooms.entries()) {
    const src = `models/${model}-${room.id}.png`;
    const seconds = await draw(graph(prompt(room), 1000 + i), path.join(OUT, src));
    rows[i].images.push({ src, label: `${model}, ${seconds} s` });
    console.log(model, i + 1, '/', rooms.length, seconds, 's');
  }
}
sheet(path.join(OUT, 'models.html'), 'Trial 2.2: Z-Image Turbo (left) and FLUX.2 klein (right)', rows);
console.log('wrote', path.join(OUT, 'models.html'));
