// Where do the yellow specks come from? 360 take 1 redrawn with the same seed, one change each. Resumable.
//   bash apps/room-image-pipeline/trials/run.sh flux3-specks.mjs
import fs from 'node:fs';
import path from 'node:path';
import { OUT, clean, draw, loadAreas } from './common.mjs';

const dir = path.join(OUT, 'flux3', 'specks');
const node = (class_type, inputs) => ({ class_type, inputs });
const room = loadAreas(['Althainia']).rooms.get('az1003');
const oneLane = (s) => clean(s).replace(/\bstreet\b/gi, 'lane');
const words = `${oneLane(room.description)} This is ${oneLane(room.title).toLowerCase()}.`;

const PANO = '360 degree equirectangular panorama, a full turn seen from one spot, level horizon, the left edge continues the right edge. ';
const STYLE = 'Dark fantasy oil painting, visible brushwork, seen at eye level by someone standing in the place. Gritty, deep shadows, muted colour. ';
const THEME = 'Pale dressed stone and tall timbered guild houses of a rich human trading city, blue and gold cloth. ';

const variants = {
  'no-gold': { prompt: PANO + STYLE + THEME.replace('blue and gold cloth', 'blue cloth') + words, steps: 16 },
  'no-brushwork': { prompt: PANO + STYLE.replace('visible brushwork, ', '').replace('Gritty, ', '') + THEME + words, steps: 16 },
  'smooth': { prompt: PANO + 'Dark fantasy digital matte painting with smooth, clean, even surfaces, seen at eye level by someone standing in the place. Deep shadows, muted colour. ' + THEME + words, steps: 16 },
  'smooth-oil': { prompt: PANO + 'Dark fantasy oil painting with smooth blended glazes and clean even surfaces, seen at eye level by someone standing in the place. Deep shadows, muted colour. ' + THEME + words, steps: 16 },
  'steps-32': { prompt: PANO + STYLE + THEME + words, steps: 32 },
};

fs.mkdirSync(dir, { recursive: true });
for (const [name, { prompt, steps }] of Object.entries(variants)) {
  const file = path.join(dir, `${name}.png`);
  if (fs.existsSync(file)) continue;
  const graph = {
    1: node('UNETLoader', { unet_name: 'flux3-image-klein-int8-convrot.safetensors', weight_dtype: 'default' }),
    2: node('CLIPLoader', { clip_name: 'qwen3vl_4b_int8_convrot.safetensors', type: 'flux3' }),
    3: node('VAELoader', { vae_name: 'flux2-vae.safetensors' }),
    4: node('CLIPTextEncode', { text: prompt, clip: ['2', 0] }),
    5: node('ConditioningZeroOut', { conditioning: ['4', 0] }),
    6: node('EmptyFlux2LatentImage', { width: 2048, height: 1024, batch_size: 1 }),
    7: node('KSampler', { seed: 1, steps, cfg: 1, sampler_name: 'euler', scheduler: 'simple', denoise: 1, model: ['1', 0], positive: ['4', 0], negative: ['5', 0], latent_image: ['6', 0] }),
    8: node('VAEDecode', { samples: ['7', 0], vae: ['3', 0] }),
    9: node('SaveImage', { images: ['8', 0], filename_prefix: 'trial' }),
  };
  const seconds = await draw(graph, `${file}.part`);
  fs.renameSync(`${file}.part`, file);
  console.log(name, seconds, 's');
}
