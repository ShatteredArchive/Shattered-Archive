// Pure parts of the video trial (no network, no disk): the Wan 2.2 graph, a check of a graph against ComfyUI's
// /object_info, finding the output file in a history entry, and the run over a list of clips.

export const WAN_FILES = {
  unet: 'wan2.2_ti2v_5B_fp16.safetensors',
  clip: 'umt5_xxl_fp8_e4m3fn_scaled.safetensors',
  vae: 'wan2.2_vae.safetensors',
};
export const WAN21_FILES = {
  unet: 'wan2.1_t2v_1.3B_fp16.safetensors',
  clip: WAN_FILES.clip,
  vae: 'wan_2.1_vae.safetensors',
};
export const FPS = 24;
export const WAN21_FPS = 16;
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

/** The whole scene in words, for a model that takes no picture. */
export const scenePrompt = (room) =>
  `Dark fantasy oil painting in motion, visible brushwork, muted earthy colour, deep shadows, gritty and weathered, seen at eye level. A still camera holds on one view. Townsfolk walk through, cloth stirs in the wind, clouds drift. ${room.theme ?? ''} ${room.title}. ${room.description}`;

/** Text to video with the small Wan 2.1 model: no start picture. */
export function wan21Graph({ prompt, seed, width = 832, height = 480, seconds = 5, steps = 30 }) {
  if (width % 16 !== 0 || height % 16 !== 0) throw new Error(`size ${width}x${height}: Wan 2.1 needs multiples of 16`);
  return {
    1: node('UNETLoader', { unet_name: WAN21_FILES.unet, weight_dtype: 'default' }),
    2: node('CLIPLoader', { clip_name: WAN21_FILES.clip, type: 'wan' }),
    3: node('VAELoader', { vae_name: WAN21_FILES.vae }),
    4: node('CLIPTextEncode', { text: prompt, clip: ['2', 0] }),
    5: node('CLIPTextEncode', { text: `${NEGATIVE}, cartoon, anime, cel shading, line art, flat colours, 3d render, bright saturated colour`, clip: ['2', 0] }),
    8: node('EmptyHunyuanLatentVideo', { width, height, length: frames(seconds, WAN21_FPS), batch_size: 1 }),
    9: node('ModelSamplingSD3', { model: ['1', 0], shift: 8 }),
    10: node('KSampler', { model: ['9', 0], seed, steps, cfg: 6, sampler_name: 'uni_pc', scheduler: 'simple', positive: ['4', 0], negative: ['5', 0], latent_image: ['8', 0], denoise: 1 }),
    11: node('VAEDecode', { samples: ['10', 0], vae: ['3', 0] }),
    12: node('SaveWEBM', { images: ['11', 0], filename_prefix: 'trial', codec: 'vp9', fps: WAN21_FPS, crf: 20 }),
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
