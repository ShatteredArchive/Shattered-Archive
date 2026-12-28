// FLUX.3 klein (distilled) against the FLUX.2 klein pictures already drawn: same prompts, seeds and references.
// Graph after ComfyUI's official template image_flux3_klein_distilled_image_edit. Resumable.
//   bash apps/room-image-pipeline/trials/run.sh flux3.mjs
import fs from 'node:fs';
import path from 'node:path';
import { OUT, clean, draw, loadAreas, upload } from './common.mjs';

const dir = path.join(OUT, 'flux3');
const node = (class_type, inputs) => ({ class_type, inputs });

function graph(prompt, seed, { width = 1344, height = 768, refs = [], megapixels = 1, rewrite = false } = {}) {
  const g = {
    1: node('UNETLoader', { unet_name: 'flux3-image-klein-int8-convrot.safetensors', weight_dtype: 'default' }),
    2: node('CLIPLoader', { clip_name: 'qwen3vl_4b_int8_convrot.safetensors', type: 'flux3' }),
    3: node('VAELoader', { vae_name: 'flux2-vae.safetensors' }),
    4: node('CLIPTextEncode', { text: prompt, clip: ['2', 0] }),
    5: node('ConditioningZeroOut', { conditioning: ['4', 0] }),
    6: node('EmptyFlux2LatentImage', { width, height, batch_size: 1 }),
    7: node('KSampler', { seed, steps: 16, cfg: 1, sampler_name: 'euler', scheduler: 'simple', denoise: 1, model: ['1', 0], positive: ['4', 0], negative: ['5', 0], latent_image: ['6', 0] }),
    8: node('VAEDecode', { samples: ['7', 0], vae: ['3', 0] }),
    9: node('SaveImage', { images: ['8', 0], filename_prefix: 'trial' }),
  };
  if (refs.length > 0) {
    const inputs = { positive: ['4', 0], negative: ['5', 0], vae: ['3', 0], resolution: 'resize', 'resolution.megapixels': megapixels };
    refs.forEach((name, i) => {
      g[100 + i] = node('LoadImage', { image: name });
      inputs[`images.image${i}`] = [`${100 + i}`, 0];
    });
    g[20] = node('ReferenceMultiLatent', inputs);
    Object.assign(g[7].inputs, { positive: ['20', 0], negative: ['20', 1] });
  }
  if (rewrite) {
    const system =
      'You are the prompt upsampler of an image model. Expand the request into one detailed description of a single picture. ' +
      'Add no building, person, creature or weather that the request does not name. No signs or lettering. Output only the description.';
    g[30] = node('CLIPLoader', { clip_name: 'qwen3.5_9b_flux3_prompt_upsampler_w4a8.safetensors', type: 'flux3' });
    g[31] = node('TextGenerateV2', { clip: ['30', 0], prompt, system_prompt: system, max_length: 1024, sampling_mode: 'off', thinking: false, use_default_template: true });
    g[4].inputs.text = ['31', 0];
  }
  return g;
}

let drawn = 0;
async function picture(name, make) {
  const file = path.join(dir, `${name}.png`);
  if (fs.existsSync(file)) return;
  try {
    const seconds = await draw(await make(), `${file}.part`);
    fs.renameSync(`${file}.part`, file);
    drawn += 1;
    console.log(name, seconds, 's');
  } catch (err) {
    console.log('FAILED', name, err.message);
    process.exitCode = 1;
  }
}

// 1. rooms from round 3, including the ones that went wrong there
const ROUND3_STYLE =
  'Dark fantasy oil painting from a 1990s role-playing game, visible brushwork, seen at eye level by someone standing in the place. ' +
  'Gritty and weathered, deep shadows, muted colour.';
const lane = (s) => clean(s).replace(/\bstreet\b/gi, 'lane').replace(/\bavenue\b/gi, 'way');
const all = JSON.parse(fs.readFileSync(path.join(OUT, 'round3', 'rooms.json'), 'utf8'));
const WANTED = [['Althainia', 0], ['Verminasia', 1], ['Ganth', 1], ['Darkonin', 1], ['Dragon Tower', 1], ['Enchantress Tower', 2], ['Shalonesti', 0], ['Verdant Woods', 0]];
const picks = WANTED.map(([place, n]) => all.filter((r) => r.place === place)[n]);
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'rooms.json'), JSON.stringify(picks));
for (const room of picks) {
  const seed = 1000 + all.findIndex((r) => r.id === room.id);
  const prompt = `${ROUND3_STYLE} ${room.theme} ${lane(room.description)} This is ${lane(room.title).toLowerCase()}.`;
  await picture(`room-${room.id}`, () => graph(prompt, seed));
}
for (const room of picks.slice(0, 1).concat(picks.slice(4, 6))) {
  const prompt = `${ROUND3_STYLE} ${room.theme} ${lane(room.description)} This is ${lane(room.title).toLowerCase()}.`;
  await picture(`rewrite-${room.id}`, () => graph(prompt, 1000 + all.findIndex((r) => r.id === room.id), { rewrite: true }));
}

// 2. exit peeks, against the FLUX.2 rooms of trial34
const { rooms, links } = loadAreas(['Althainia']);
const DIRS = { N: 'north', E: 'east', S: 'south', W: 'west' };
const oneLane = (s) => clean(s).replace(/\bstreet\b/gi, 'lane');
const describe = (r) => `${oneLane(r.description)} This is ${oneLane(r.title).toLowerCase()}.`;
const ref = (file) => upload(file, `flux3-${path.basename(file)}`);
const room34 = (id) => path.join(OUT, 'trial34', `room-${id}.png`);
for (const id of ['az1003', 'az1007']) {
  for (const link of links.filter((l) => l.from === id && DIRS[l.dir] && rooms.has(l.to))) {
    const next = rooms.get(link.to);
    const way = DIRS[link.dir];
    await picture(`peek-${id}-${link.dir}-b`, async () =>
      graph(`The viewer of <ref_image_0> has turned to face ${way}. Same place, same paint, same light, same buildings and paving. Ahead the way leads on to this: ${describe(next)}`, 100, { refs: [await ref(room34(id))] }),
    );
    await picture(`peek-${id}-${link.dir}-c`, async () =>
      graph(`Standing in the place of <ref_image_0>, facing ${way}. The way ahead leads to the place in <ref_image_1>, seen in the distance and recognisable. Same paint, light and paving as <ref_image_0>.`, 100, { refs: [await ref(room34(id)), await ref(room34(link.to))] }),
    );
  }
}

// 3. the group of eight, all references at once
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
const group =
  'A group portrait of exactly eight members of a secretive order, standing together in a dark gothic hall with tall arches, ' +
  'violet banners and candlelight. Dark fantasy oil painting. Everyone is shown full length, side by side, each clearly apart. ' +
  PEOPLE.map(([, look], i) => `Figure ${i + 1} is the one from <ref_image_${i}>: ${look}.`).join(' ') +
  ' Keep the face, hair and clothing of each reference picture. The small blue dragon sits at the front.';
for (const seed of [11, 22]) {
  await picture(`group-${seed}`, async () => {
    const refs = [];
    for (const [name] of PEOPLE) refs.push(await upload(path.join(OUT, 'group', 'refs', `${name}.png`), `group-${name}.png`));
    return graph(group, seed, { width: 1792, height: 1024, refs, megapixels: 0.5 });
  });
}
// 4. the 360 takes and the 2.5D rooms of trial34, same words
const STYLE34 = 'Dark fantasy oil painting, visible brushwork, seen at eye level by someone standing in the place. Gritty, deep shadows, muted colour.';
const THEME34 = 'Pale dressed stone and tall timbered guild houses of a rich human trading city, blue and gold cloth.';
for (const n of [1, 2]) {
  await picture(`pano-${n}`, () =>
    graph(`360 degree equirectangular panorama, a full turn seen from one spot, level horizon, the left edge continues the right edge. ${STYLE34} ${THEME34} ${describe(rooms.get('az1003'))}`, n, { width: 2048, height: 1024 }),
  );
}
const views = JSON.parse(fs.readFileSync(path.join(OUT, 'trial34', 'manifest.json'), 'utf8')).map((r) => r.id);
for (const id of views) await picture(`view-${id}`, () => graph(`${STYLE34} ${THEME34} ${describe(rooms.get(id))}`, id === 'az1003' ? 3001 : 4000 + Number(id.slice(2))));
const depth = (name, source, panorama) =>
  picture(name, async () => ({
    1: node('LoadImage', { image: await ref(path.join(dir, `${source}.png`)) }),
    2: node('LoadMoGeModel', { model_name: 'moge_2_vitl_normal_fp16.safetensors' }),
    3: panorama
      ? node('MoGePanoramaInference', { moge_model: ['2', 0], image: ['1', 0], resolution_level: 7, split_resolution: 512, merge_resolution: 2048, batch_size: 4, refine_steps: 3 })
      : node('MoGeInference', { moge_model: ['2', 0], image: ['1', 0], resolution_level: 9, fov_x_degrees: 0, batch_size: 1, force_projection: true, apply_mask: false, refine_steps: 3 }),
    4: node('MoGeRender', { moge_geometry: ['3', 0], output: 'depth' }),
    5: node('SaveImage', { images: ['4', 0], filename_prefix: 'trial' }),
  }));
for (const id of views) await depth(`depth-${id}`, `view-${id}`, false);
console.log('done;', drawn, 'drawn this run');
