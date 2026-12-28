// The 53 themed rooms of the third trial round drawn with FLUX.3 klein, same words and seeds. Resumable.
//   bash apps/room-image-pipeline/trials/run.sh flux3-rooms.mjs
import fs from 'node:fs';
import path from 'node:path';
import { OUT, clean, draw } from './common.mjs';

const dir = path.join(OUT, 'flux3', 'rooms');
const STYLE =
  'Dark fantasy oil painting from a 1990s role-playing game, visible brushwork, seen at eye level by someone standing in the place. ' +
  'Gritty and weathered, deep shadows, muted colour.';
const lane = (s) => clean(s).replace(/\bstreet\b/gi, 'lane').replace(/\bavenue\b/gi, 'way');
const node = (class_type, inputs) => ({ class_type, inputs });
const rooms = JSON.parse(fs.readFileSync(path.join(OUT, 'round3', 'rooms.json'), 'utf8'));

for (const [i, room] of rooms.entries()) {
  const file = path.join(dir, `${room.id}.png`);
  if (fs.existsSync(file)) continue;
  const seconds = await draw(
    {
      1: node('UNETLoader', { unet_name: 'flux3-image-klein-int8-convrot.safetensors', weight_dtype: 'default' }),
      2: node('CLIPLoader', { clip_name: 'qwen3vl_4b_int8_convrot.safetensors', type: 'flux3' }),
      3: node('VAELoader', { vae_name: 'flux2-vae.safetensors' }),
      4: node('CLIPTextEncode', { text: `${STYLE} ${room.theme} ${lane(room.description)} This is ${lane(room.title).toLowerCase()}.`, clip: ['2', 0] }),
      5: node('ConditioningZeroOut', { conditioning: ['4', 0] }),
      6: node('EmptyFlux2LatentImage', { width: 1344, height: 768, batch_size: 1 }),
      7: node('KSampler', { seed: 1000 + i, steps: 16, cfg: 1, sampler_name: 'euler', scheduler: 'simple', denoise: 1, model: ['1', 0], positive: ['4', 0], negative: ['5', 0], latent_image: ['6', 0] }),
      8: node('VAEDecode', { samples: ['7', 0], vae: ['3', 0] }),
      9: node('SaveImage', { images: ['8', 0], filename_prefix: 'trial' }),
    },
    `${file}.part`,
  );
  fs.renameSync(`${file}.part`, file);
  console.log(i + 1, '/', rooms.length, seconds, 's');
}
console.log('done');
