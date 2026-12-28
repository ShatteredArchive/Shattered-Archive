// Phase 1 trial (throwaway): draws every sound in prompts.json with Stable Audio 3 small SFX through ComfyUI.
// Run with: bash ../run.sh audio/sa3.mjs  (a container on ComfyUI's private network; it publishes no port).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'output', 'audio', 'raw', 'sa3');
const COMFY = process.env.COMFYUI_URL ?? 'http://comfyui:8188';
const { seed, sounds } = JSON.parse(fs.readFileSync(path.join(HERE, 'prompts.json'), 'utf8'));
const ROOMS = path.join(HERE, '..', 'output', 'audio', 'room-prompts.json');
if (fs.existsSync(ROOMS)) sounds.push(...JSON.parse(fs.readFileSync(ROOMS, 'utf8')).sounds);

const node = (class_type, inputs) => ({ class_type, inputs });
const graph = (s) => ({
  1: node('CheckpointLoaderSimple', { ckpt_name: 'stable_audio_3_small_sfx.safetensors' }),
  2: node('CLIPLoader', { clip_name: 't5gemma_b_b_ul2.safetensors', type: 'stable_audio' }),
  3: node('CLIPTextEncode', { text: s.prompt, clip: ['2', 0] }),
  4: node('CLIPTextEncode', { text: '', clip: ['2', 0] }),
  5: node('EmptyLatentAudio', { seconds: s.seconds, batch_size: 1 }),
  6: node('KSampler', { seed, steps: 8, cfg: 1.0, sampler_name: 'lcm', scheduler: 'simple', denoise: 1.0, model: ['1', 0], positive: ['3', 0], negative: ['4', 0], latent_image: ['5', 0] }),
  7: node('VAEDecodeAudio', { samples: ['6', 0], vae: ['1', 2] }),
  8: node('SaveAudio', { audio: ['7', 0], filename_prefix: `sound-trial/${s.id}` }),
});

async function json(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json();
}

fs.mkdirSync(OUT, { recursive: true });
for (const s of sounds) {
  const started = Date.now();
  const { prompt_id } = await json(`${COMFY}/prompt`, { method: 'POST', body: JSON.stringify({ prompt: graph(s) }) });
  let entry;
  while (!(entry = (await json(`${COMFY}/history/${prompt_id}`))[prompt_id])?.status?.completed) {
    if (entry?.status?.status_str === 'error') throw new Error(`${s.id}: ${JSON.stringify(entry.status.messages).slice(0, 600)}`);
    if (Date.now() - started > 600_000) throw new Error(`${s.id}: no result after 10 minutes`);
    await new Promise((r) => setTimeout(r, 1000));
  }
  const file = entry.outputs['8'].audio[0];
  const res = await fetch(`${COMFY}/view?${new URLSearchParams(file)}`);
  if (!res.ok) throw new Error(`${s.id}: ${res.status} fetching the result`);
  fs.writeFileSync(path.join(OUT, `${s.id}.flac`), Buffer.from(await res.arrayBuffer()));
  console.log(s.id, `${((Date.now() - started) / 1000).toFixed(1)}s`);
}
