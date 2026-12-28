// Trial: a group portrait that keeps likenesses. Each character is drawn alone from one reference, in matching dress and
// the same hall, so no features can cross over; the panels are then stitched (by hand) and blended by group2-blend.mjs.
//   bash apps/room-image-pipeline/trials/run.sh group2.mjs      (references in output/group2/refs)
import path from 'node:path';
import { OUT, draw, kleinGraph, upload } from './common.mjs';

const dir = path.join(OUT, 'group2');
const HALL =
  'a dim gothic stone hall with one tall pointed arch behind, a violet banner, candle stands and a dark flagstone floor, ' +
  'soft warm candlelight from the front';
const DRESS = 'The clothing belongs to one dark order: black and deep violet with aged silver trim.';
const PEOPLE = [
  ['melchaleve', 'Keep the long hair, face, build and the long ornate coat over armour.'],
  ['symantha', 'Keep the curled brown hair, circlet, face, figure and violet gown.'],
  ['telthian', 'Keep the face, the swept hair grey at the temples, the build, the black armour and cloak.'],
  ['ithelim', 'Keep the short silver hair, trimmed silver beard, face, build, black tabard and cloak.'],
  ['daizi', 'Keep the face, long straight black hair, slim build, staff and the cut of the layered robes, but make the robes black and deep violet.'],
  ['ostrim', 'Keep the face, short undercut, full black beard, muscular build, tattoos, great axe, steel and fur, with a dark violet cloak and darkened fur.'],
  ['zayk', 'Keep the long dark hair, goatee, face, build, dark armour and long coat. No animal.'],
  ['aothien', null],
];

for (const [i, [name, keep]] of PEOPLE.entries()) {
  const ref = await upload(path.join(dir, 'refs', `${name}.png`), `group2-${name}.png`);
  const prompt = keep
    ? `Dark fantasy oil painting. The one character from image 1 standing alone, facing the viewer, full length from head to boots, centred, in ${HALL}. ${keep} ${DRESS}`
    : `Dark fantasy oil painting. The small blue dragon from image 1 sitting alone on the floor, facing the viewer, low in the frame and small, in ${HALL}. No pogo stick.`;
  const seconds = await draw(kleinGraph(prompt, 500 + i, 512, 1152, [ref]), path.join(dir, 'panels', `${name}.png`));
  console.log(name, seconds, 's');
}
