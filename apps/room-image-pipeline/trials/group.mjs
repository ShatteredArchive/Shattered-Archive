// Trial: how many reference pictures can FLUX.2 klein keep apart in one scene? Draws a group portrait from the pictures
// in output/group/refs (put there by hand, one per character; output/ is git-ignored).
//   bash apps/room-image-pipeline/trials/run.sh group.mjs
import path from 'node:path';
import { OUT, draw, kleinGraph, upload } from './common.mjs';

// Reference order matters: the prompt names the pictures by number.
const PEOPLE = [
  ['melchaleve', 'a tall long-haired knight in dark plate armour with a glowing violet sigil on the breastplate, holding a spear'],
  ['symantha', 'a regal woman with long curled brown hair, a circlet and a deep violet velvet gown'],
  ['telthian', 'a dark-haired man in black and crimson lordly clothes, a ball of fire in his hand'],
  ['ithelim', 'a silver-haired bearded gentleman in a cream fur-collared coat over a green waistcoat'],
  ['daizi', 'a man with long straight black hair in white robes with a purple sash, carrying a staff'],
  ['ostrim', 'a bearded tattooed warrior in furs and steel with a great axe on his shoulder'],
  ['zayk', 'a long black haired knight in black armour with a ragged purple cloak and a longsword'],
  ['aothien', 'a small blue dragon with grey horns and spread wings'],
];

const prompt =
  'A group portrait of exactly eight members of a secretive order, standing together in a dark gothic hall with tall arches, ' +
  'violet banners and candlelight. Dark fantasy oil painting. Everyone is shown full length, side by side, each clearly apart. ' +
  PEOPLE.map(([, look], i) => `Figure ${i + 1} is the one from image ${i + 1}: ${look}.`).join(' ') +
  ' Keep the face, hair and clothing of each reference picture. The small blue dragon sits at the front.';

const names = [];
for (const [name] of PEOPLE) names.push(await upload(path.join(OUT, 'group', 'refs', `${name}.png`), `group-${name}.png`));
for (const seed of [11, 22, 33, 44]) {
  const graph = kleinGraph(prompt, seed, 1792, 1024, names);
  // eight references at the usual 1 megapixel each would not fit comfortably beside the model
  for (let i = 0; i < names.length; i += 1) graph[101 + i * 10].inputs.megapixels = 0.5;
  const seconds = await draw(graph, path.join(OUT, 'group', `shadow-${seed}.png`));
  console.log(seed, seconds, 's');
}
