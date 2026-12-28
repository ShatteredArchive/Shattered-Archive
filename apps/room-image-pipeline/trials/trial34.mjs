// Trials 2.3 (continuity) and 2.4 (2.5D, 360) on connected rooms of one city. Resumable: a picture that already exists
// is not drawn again, so the run can be stopped at any moment and started again.
//   bash apps/room-image-pipeline/trials/run.sh trial34.mjs
import fs from 'node:fs';
import path from 'node:path';
import { OUT, clean, draw, kleinGraph, loadAreas, upload } from './common.mjs';

const dir = path.join(OUT, 'trial34');
const STYLE = 'Dark fantasy oil painting, visible brushwork, seen at eye level by someone standing in the place. Gritty, deep shadows, muted colour.';
const THEME = 'Pale dressed stone and tall timbered guild houses of a rich human trading city, blue and gold cloth.';
const DIRS = { N: 'north', E: 'east', S: 'south', W: 'west' };

const { rooms, links } = loadAreas(['Althainia']);
const lane = (s) => clean(s).replace(/\bstreet\b/gi, 'lane');
const describe = (r) => `${lane(r.description)} This is ${lane(r.title).toLowerCase()}.`;
const exits = (id) => links.filter((l) => l.from === id && DIRS[l.dir] && rooms.has(l.to));
const CENTRE = 'az1003'; // the market square
const chosen = [CENTRE, ...exits(CENTRE).map((l) => l.to)];

let drawn = 0;
/** Draws `graph()` into `name` unless it is there already. */
async function picture(name, graph) {
  const file = path.join(dir, `${name}.png`);
  if (fs.existsSync(file)) return file;
  const seconds = await draw(await graph(), `${file}.part`);
  fs.renameSync(`${file}.part`, file); // a half-written picture never counts as drawn
  drawn += 1;
  console.log(name, seconds, 's');
  return file;
}
const ref = (file) => upload(file, `trial34-${path.basename(file)}`);

const manifest = [];
let seed = 3000;
for (const id of chosen) {
  const room = rooms.get(id);
  const base = await picture(`room-${id}`, () => kleinGraph(`${STYLE} ${THEME} ${describe(room)}`, (seed += 1)));
  const entry = { id, title: clean(room.title), peeks: [] };
  for (const link of exits(id)) {
    const next = rooms.get(link.to);
    const nextBase = await picture(`room-${link.to}`, () => kleinGraph(`${STYLE} ${THEME} ${describe(next)}`, 4000 + Number(link.to.slice(2))));
    const way = DIRS[link.dir];
    const name = `peek-${id}-${link.dir}`;
    // A: words only. B: the room's own picture as well. C: the room's picture and the neighbour's.
    await picture(`${name}-a`, () => kleinGraph(`${STYLE} ${THEME} Looking ${way} out of ${lane(room.title).toLowerCase()} toward what lies ahead. ${describe(next)}`, 100));
    await picture(`${name}-b`, async () =>
      kleinGraph(`The viewer of image 1 has turned to face ${way}. Same place, same paint, same light, same buildings and paving. Ahead the way leads on to this: ${describe(next)}`, 100, 1344, 768, [await ref(base)]),
    );
    await picture(`${name}-c`, async () =>
      kleinGraph(
        `Standing in the place of image 1, facing ${way}. The way ahead leads to the place in image 2, seen in the distance and recognisable. Same paint, light and paving as image 1.`,
        100, 1344, 768, [await ref(base), await ref(nextBase)],
      ),
    );
    entry.peeks.push({ dir: link.dir, to: link.to, title: clean(next.title) });
  }
  manifest.push(entry);
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
}

// 360: one wide picture asked for as a full turn
const centre = rooms.get(CENTRE);
for (const n of [1, 2]) {
  await picture(`pano-${n}`, () =>
    kleinGraph(`360 degree equirectangular panorama, a full turn seen from one spot, level horizon, the left edge continues the right edge. ${STYLE} ${THEME} ${describe(centre)}`, n, 2048, 1024),
  );
}

// 2.5D: depth of the room picture and of one panorama
const node = (class_type, inputs) => ({ class_type, inputs });
const depth = (name, source, panorama) =>
  picture(name, async () => ({
    1: node('LoadImage', { image: await ref(source) }),
    2: node('LoadMoGeModel', { model_name: 'moge_2_vitl_normal_fp16.safetensors' }),
    3: panorama
      ? node('MoGePanoramaInference', { moge_model: ['2', 0], image: ['1', 0], resolution_level: 7, split_resolution: 512, merge_resolution: 2048, batch_size: 4, refine_steps: 3 })
      : node('MoGeInference', { moge_model: ['2', 0], image: ['1', 0], resolution_level: 9, fov_x_degrees: 0, batch_size: 1, force_projection: true, apply_mask: false, refine_steps: 3 }),
    4: node('MoGeRender', { moge_geometry: ['3', 0], output: 'depth' }),
    5: node('SaveImage', { images: ['4', 0], filename_prefix: 'trial' }),
  }));
for (const id of chosen) await depth(`depth-${id}`, path.join(dir, `room-${id}.png`), false);
await depth('depth-pano-1', path.join(dir, 'pano-1.png'), true);
console.log('done;', drawn, 'drawn this run;', chosen.length, 'rooms');
