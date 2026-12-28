// Trial: repair one figure at a time in a group portrait drawn by group.mjs, giving klein only the picture so far and that
// one character's reference.
//   bash apps/room-image-pipeline/trials/run.sh group-fix.mjs
import path from 'node:path';
import { OUT, draw, kleinGraph, upload } from './common.mjs';

const dir = path.join(OUT, 'group');
const keep = 'Keep every other figure, the dragon, the hall, the lighting and the painting style exactly as they are.';
const STEPS = [
  ['ithelim', 'the fourth person from the left, the one in the tan coat', 'short swept-back silver hair, a trimmed silver beard, a cream fur-collared coat, a dark green waistcoat and black trousers'],
  ['ostrim', 'the second person from the right, the one in furs', 'a short black undercut hairstyle, a full black beard, tattoos, steel pauldrons, a fur mantle and a great axe on his shoulder'],
  ['telthian', 'the third person from the left, the one holding fire', 'short swept-back dark hair with grey at the temples, a clean stubbled jaw and black lordly clothes with a crimson lining, holding a ball of fire'],
];

let current = path.join(dir, 'shadow-11.png');
for (const [i, [name, who, look]] of STEPS.entries()) {
  const scene = await upload(current, 'group-scene.png');
  const ref = await upload(path.join(dir, 'refs', `${name}.png`), `group-${name}.png`);
  const prompt = `In image 1, replace ${who} with the character from image 2: the same face, ${look}. ${keep}`;
  current = path.join(dir, `shadow-fix-${i + 1}-${name}.png`);
  const seconds = await draw(kleinGraph(prompt, 100 + i, 1792, 1024, [scene, ref]), current);
  console.log(name, seconds, 's');
}
