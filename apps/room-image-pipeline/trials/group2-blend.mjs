// Second half of group2.mjs: turns the stitched line-up into one picture, with that line-up as the only reference.
//   bash apps/room-image-pipeline/trials/run.sh group2-blend.mjs
import path from 'node:path';
import { OUT, draw, kleinGraph, upload } from './common.mjs';

const dir = path.join(OUT, 'group2');
const lineup = await upload(path.join(dir, 'lineup.png'), 'group2-lineup.png');
const prompt =
  'Turn image 1 into one seamless group portrait in a single wide gothic hall: remove the dividing edges between the panels, ' +
  'with one continuous wall, floor and candlelight. Keep all seven people and the small blue dragon, in the same left to right ' +
  'order, each with exactly the same face, hair, beard, clothing, weapons and size.';
for (const seed of [7, 8, 9]) {
  const graph = kleinGraph(prompt, seed, 2560, 832, [lineup]);
  graph[101].inputs.megapixels = 2.2; // the line-up is wide: at 1 megapixel the faces are lost
  const seconds = await draw(graph, path.join(dir, `shadow-group-${seed}.png`));
  console.log(seed, seconds, 's');
}
