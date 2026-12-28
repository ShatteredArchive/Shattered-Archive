// Pure parts of the video trial (no network, no disk): the Wan 2.2 graph, a check of a graph against ComfyUI's
// /object_info, finding the output file in a history entry, and the run over a list of clips.

export const WAN_FILES = {
  unet: 'wan2.2_ti2v_5B_fp16.safetensors',
  clip: 'umt5_xxl_fp8_e4m3fn_scaled.safetensors',
  vae: 'wan2.2_vae.safetensors',
};
export const WAN14_FILES = {
  high: 'wan2.2_i2v_high_noise_14B_fp8_scaled.safetensors',
  low: 'wan2.2_i2v_low_noise_14B_fp8_scaled.safetensors',
  clip: WAN_FILES.clip,
  vae: 'wan_2.1_vae.safetensors',
};
export const FPS = 24;
export const WAN14_FPS = 16;
const NEGATIVE = 'camera movement, zoom, scene change, text, lettering, watermark, blurry, distorted, flickering';

const node = (class_type, inputs) => ({ class_type, inputs });

/** The length Wan accepts that is nearest to `seconds`: a multiple of 4 frames, plus one. */
export const frames = (seconds, fps = FPS) => Math.max(1, Math.round((seconds * fps) / 4)) * 4 + 1;

/** The motion asked for: the camera holds still and only what the room text names moves. */
export const motionPrompt = (room) =>
  `A still camera holds on one view. Gentle, natural movement of the things already there: people, cloth, flame, smoke, water, leaves. ` +
  `The buildings and the framing do not change. ${room.title}. ${room.description}`;

/** Image to video from the picture `image` (a name ComfyUI already holds). */
export function wanGraph({ image, prompt, seed, width = 640, height = 352, seconds = 5, steps = 20 }) {
  if (width % 32 !== 0 || height % 32 !== 0) throw new Error(`size ${width}x${height}: Wan needs multiples of 32`);
  return {
    1: node('UNETLoader', { unet_name: WAN_FILES.unet, weight_dtype: 'default' }),
    2: node('CLIPLoader', { clip_name: WAN_FILES.clip, type: 'wan' }),
    3: node('VAELoader', { vae_name: WAN_FILES.vae }),
    4: node('CLIPTextEncode', { text: prompt, clip: ['2', 0] }),
    5: node('CLIPTextEncode', { text: NEGATIVE, clip: ['2', 0] }),
    6: node('LoadImage', { image }),
    7: node('ImageScale', { image: ['6', 0], upscale_method: 'lanczos', width, height, crop: 'center' }),
    8: node('Wan22ImageToVideoLatent', { vae: ['3', 0], width, height, length: frames(seconds), batch_size: 1, start_image: ['7', 0] }),
    9: node('ModelSamplingSD3', { model: ['1', 0], shift: 8 }),
    10: node('KSampler', { model: ['9', 0], seed, steps, cfg: 5, sampler_name: 'uni_pc', scheduler: 'simple', positive: ['4', 0], negative: ['5', 0], latent_image: ['8', 0], denoise: 1 }),
    11: node('VAEDecode', { samples: ['10', 0], vae: ['3', 0] }),
    12: node('SaveWEBM', { images: ['11', 0], filename_prefix: 'trial', codec: 'vp9', fps: FPS, crf: 20 }),
  };
}

/** Image to video with the 14B model: its high-noise half draws the first steps, its low-noise half the rest. */
export function wan14Graph({ image, prompt, seed, width = 832, height = 480, seconds = 5, steps = 20 }) {
  if (width % 16 !== 0 || height % 16 !== 0) throw new Error(`size ${width}x${height}: Wan 14B needs multiples of 16`);
  const half = Math.floor(steps / 2);
  const sample = (model, latent, first) =>
    node('KSamplerAdvanced', {
      model, add_noise: first ? 'enable' : 'disable', noise_seed: seed, steps, cfg: 3.5, sampler_name: 'euler', scheduler: 'simple',
      positive: ['8', 0], negative: ['8', 1], latent_image: latent,
      start_at_step: first ? 0 : half, end_at_step: first ? half : steps, return_with_leftover_noise: first ? 'enable' : 'disable',
    });
  return {
    1: node('UNETLoader', { unet_name: WAN14_FILES.high, weight_dtype: 'default' }),
    13: node('UNETLoader', { unet_name: WAN14_FILES.low, weight_dtype: 'default' }),
    2: node('CLIPLoader', { clip_name: WAN14_FILES.clip, type: 'wan' }),
    3: node('VAELoader', { vae_name: WAN14_FILES.vae }),
    4: node('CLIPTextEncode', { text: prompt, clip: ['2', 0] }),
    5: node('CLIPTextEncode', { text: NEGATIVE, clip: ['2', 0] }),
    6: node('LoadImage', { image }),
    7: node('ImageScale', { image: ['6', 0], upscale_method: 'lanczos', width, height, crop: 'center' }),
    8: node('WanImageToVideo', { positive: ['4', 0], negative: ['5', 0], vae: ['3', 0], width, height, length: frames(seconds, WAN14_FPS), batch_size: 1, start_image: ['7', 0] }),
    9: node('ModelSamplingSD3', { model: ['1', 0], shift: 8 }),
    14: node('ModelSamplingSD3', { model: ['13', 0], shift: 8 }),
    10: sample(['9', 0], ['8', 2], true),
    15: sample(['14', 0], ['10', 0], false),
    11: node('VAEDecode', { samples: ['15', 0], vae: ['3', 0] }),
    12: node('SaveWEBM', { images: ['11', 0], filename_prefix: 'trial', codec: 'vp9', fps: WAN14_FPS, crf: 20 }),
  };
}

/** What in `graph` ComfyUI would refuse, as sentences; empty when it looks right. */
export function checkGraph(graph, objectInfo) {
  const problems = [];
  for (const [id, { class_type: type, inputs }] of Object.entries(graph)) {
    const info = objectInfo[type];
    if (!info) {
      problems.push(`node ${id}: ComfyUI has no ${type}`);
      continue;
    }
    const required = info.input.required ?? {};
    const known = { ...required, ...(info.input.optional ?? {}) };
    for (const name of Object.keys(required)) if (!(name in inputs)) problems.push(`node ${id} (${type}): missing input ${name}`);
    for (const [name, value] of Object.entries(inputs)) {
      if (!(name in known)) problems.push(`node ${id} (${type}): unknown input ${name}`);
      else if (Array.isArray(value)) {
        const from = graph[value[0]];
        const outputs = from && objectInfo[from.class_type]?.output;
        if (!from) problems.push(`node ${id} (${type}): ${name} comes from a missing node`);
        else if (outputs && value[1] >= outputs.length) problems.push(`node ${id} (${type}): ${name} comes from a missing output`);
      }
    }
  }
  return problems;
}

/** The first file a finished job saved, whatever key ComfyUI lists it under. */
export function pickOutput(entry, graph) {
  for (const output of Object.values(entry.outputs ?? {})) {
    for (const list of Object.values(output)) {
      const file = Array.isArray(list) && list.find((item) => item && typeof item.filename === 'string');
      if (file) return file;
    }
  }
  const saving = Object.values(graph).filter((n) => n.class_type.startsWith('Save')).map((n) => n.class_type);
  throw new Error(`the job saved no file (${saving.join(', ') || 'no save node'})`);
}

/** Rooms whose still is not there. */
export const missingStills = (rooms, stillOf, exists) => rooms.filter((r) => !exists(stillOf(r))).map((r) => r.id);

/**
 * Makes each clip that is not on disk yet. A failed clip is recorded and the next one is still tried.
 * `records` is what an earlier run wrote; `make(job)` returns { seconds, bytes }; `save(records)` stores them.
 */
export async function runClips(jobs, { records = [], done, make, save, log = () => {} }) {
  const byName = new Map(records.map((r) => [r.name, r]));
  for (const job of jobs) {
    if (done(job)) continue;
    const { name, room, seed, width, height } = job;
    const { model = WAN_FILES.unet, method = 'image-to-video' } = job;
    const record = { name, room: room.id, model, method, seed, width, height };
    try {
      Object.assign(record, await make(job));
      log(`${name} ${record.seconds} s`);
    } catch (error) {
      record.error = String(error.message ?? error);
      log(`${name} failed: ${record.error}`);
    }
    byName.set(name, record);
    save([...byName.values()]);
  }
  return [...byName.values()];
}
