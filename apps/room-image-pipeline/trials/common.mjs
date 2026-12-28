// Shared by the Phase 2 trial scripts (throwaway: the product code is the room-image packages).
// Reads public map text from the published slices and draws through ComfyUI. ComfyUI publishes no port: run these
// with trials/run.sh, which starts them in a container on its private network.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { pickOutput } from './video.mjs';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const OUT = path.join(HERE, 'output');
const MAP_DIR = process.env.WORLD_MAP_DIR ?? path.resolve(HERE, '../../../../DSL/Server/Server.Web.Public/wwwroot/data/world-map');
const COMFY = process.env.COMFYUI_URL ?? 'http://comfyui:8188';
export const CITIES = ['Althainia', 'Arkane', 'Verminasia'];

export const STYLE =
  'Hand-painted oil painting in the manner of 1990s fantasy role-playing game art, visible brushwork, rich saturated colour, ' +
  'warm light against cool shadows, seen at eye level by someone standing in the place.';

export const clean = (s) => (s ?? '').replace(/\{./g, '').replace(/\s+/g, ' ').trim();

/** Every room and exit of the areas with the given names. */
export function loadAreas(names) {
  const rooms = new Map();
  const links = [];
  for (const file of fs.readdirSync(MAP_DIR).filter((f) => f.endsWith('.json.gz'))) {
    const slice = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(MAP_DIR, file))).toString('utf8'));
    for (const continent of slice.continents ?? []) {
      for (const area of continent.areas ?? []) {
        if (!names.includes(area.name)) continue;
        for (const sz of area.subzones) for (const r of sz.rooms) if (!r.aliasOf) rooms.set(r.id, { ...r, area: area.name });
        links.push(...(slice.links ?? []));
      }
    }
  }
  return { rooms, links: links.filter((l) => rooms.has(l.from)) };
}

/** `count` connected, described rooms of a city, breadth first from its best-connected square or gate. */
export function pickRooms(city, count) {
  const { rooms, links } = loadAreas([city]);
  const exits = (id) => links.filter((l) => l.from === id && l.to && rooms.has(l.to));
  const described = (r) => clean(r.description).length > 80;
  const anchors = [...rooms.values()].filter((r) => described(r) && /square|gate|plaza|main street|crossroad/i.test(r.title));
  anchors.sort((a, b) => exits(b.id).length - exits(a.id).length || a.id.localeCompare(b.id));
  const queue = [anchors[0] ?? [...rooms.values()].find(described)];
  const seen = new Set([queue[0].id]);
  const picked = [];
  while (queue.length > 0 && picked.length < count) {
    const room = queue.shift();
    picked.push({ ...room, exitsTo: exits(room.id).map((l) => ({ dir: l.dir, id: l.to, title: clean(rooms.get(l.to).title) })) });
    for (const l of exits(room.id).sort((a, b) => a.dir.localeCompare(b.dir))) {
      if (!seen.has(l.to) && described(rooms.get(l.to))) {
        seen.add(l.to);
        queue.push(rooms.get(l.to));
      }
    }
  }
  return picked;
}

const node = (class_type, inputs) => ({ class_type, inputs });

export function zimageGraph(prompt, seed, width = 1344, height = 768) {
  return {
    1: node('UNETLoader', { unet_name: 'z_image_turbo_bf16.safetensors', weight_dtype: 'default' }),
    2: node('CLIPLoader', { clip_name: 'qwen_3_4b.safetensors', type: 'lumina2' }),
    3: node('VAELoader', { vae_name: 'ae.safetensors' }),
    4: node('CLIPTextEncode', { text: prompt, clip: ['2', 0] }),
    5: node('ConditioningZeroOut', { conditioning: ['4', 0] }),
    6: node('EmptySD3LatentImage', { width, height, batch_size: 1 }),
    7: node('ModelSamplingAuraFlow', { model: ['1', 0], shift: 3.0 }),
    8: node('KSampler', { seed, steps: 8, cfg: 1.0, sampler_name: 'res_multistep', scheduler: 'simple', denoise: 1.0, model: ['7', 0], positive: ['4', 0], negative: ['5', 0], latent_image: ['6', 0] }),
    9: node('VAEDecode', { samples: ['8', 0], vae: ['3', 0] }),
    10: node('SaveImage', { images: ['9', 0], filename_prefix: 'trial' }),
  };
}

/** `references`: names of pictures already uploaded to ComfyUI that klein should draw from. */
export function kleinGraph(prompt, seed, width = 1344, height = 768, references = []) {
  const graph = {
    1: node('UNETLoader', { unet_name: 'flux-2-klein-4b-fp8.safetensors', weight_dtype: 'default' }),
    2: node('CLIPLoader', { clip_name: 'qwen_3_4b.safetensors', type: 'flux2' }),
    3: node('VAELoader', { vae_name: 'flux2-vae.safetensors' }),
    4: node('CLIPTextEncode', { text: prompt, clip: ['2', 0] }),
    5: node('ConditioningZeroOut', { conditioning: ['4', 0] }),
  };
  let positive = ['4', 0];
  let negative = ['5', 0];
  references.forEach((name, i) => {
    const n = 100 + i * 10;
    graph[n] = node('LoadImage', { image: name });
    graph[n + 1] = node('ImageScaleToTotalPixels', { image: [`${n}`, 0], upscale_method: 'lanczos', megapixels: 1.0, resolution_steps: 16 });
    graph[n + 2] = node('VAEEncode', { pixels: [`${n + 1}`, 0], vae: ['3', 0] });
    graph[n + 3] = node('ReferenceLatent', { conditioning: positive, latent: [`${n + 2}`, 0] });
    graph[n + 4] = node('ReferenceLatent', { conditioning: negative, latent: [`${n + 2}`, 0] });
    positive = [`${n + 3}`, 0];
    negative = [`${n + 4}`, 0];
  });
  Object.assign(graph, {
    6: node('CFGGuider', { model: ['1', 0], positive, negative, cfg: 1.0 }),
    7: node('Flux2Scheduler', { steps: 4, width, height }),
    8: node('KSamplerSelect', { sampler_name: 'euler' }),
    9: node('RandomNoise', { noise_seed: seed }),
    10: node('EmptyFlux2LatentImage', { width, height, batch_size: 1 }),
    11: node('SamplerCustomAdvanced', { noise: ['9', 0], guider: ['6', 0], sampler: ['8', 0], sigmas: ['7', 0], latent_image: ['10', 0] }),
    12: node('VAEDecode', { samples: ['11', 0], vae: ['3', 0] }),
    13: node('SaveImage', { images: ['12', 0], filename_prefix: 'trial' }),
  });
  return graph;
}

async function call(route, init) {
  const res = await fetch(`${COMFY}/api${route}`, { ...init, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`ComfyUI ${route} answered ${res.status}: ${(await res.text()).slice(0, 600)}`);
  return res;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Draws a graph and writes the picture or clip to `file`; returns the seconds it took. `wait` and `now` are for tests. */
export async function draw(graph, file, { timeoutMs = 600_000, wait = sleep, now = Date.now } = {}) {
  const started = now();
  const { prompt_id: id } = await (await call('/prompt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: graph }) })).json();
  for (;;) {
    await wait(2000);
    const entry = (await (await call(`/history/${id}`)).json())[id];
    if (!entry) {
      if (now() - started > timeoutMs) throw new Error('timed out');
      continue;
    }
    if (entry.status.status_str !== 'success') throw new Error(JSON.stringify(entry.status.messages.at(-1)).slice(0, 600));
    const output = pickOutput(entry, graph);
    const query = new URLSearchParams({ filename: output.filename, type: output.type, subfolder: output.subfolder });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(await (await call(`/view?${query}`)).arrayBuffer()));
    return Math.round((now() - started) / 1000);
  }
}

/** Puts a local picture where LoadImage can read it. */
export async function upload(file, name) {
  const form = new FormData();
  form.append('image', new Blob([fs.readFileSync(file)], { type: 'image/png' }), name);
  form.append('overwrite', 'true');
  return (await (await call('/upload/image', { method: 'POST', body: form })).json()).name;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** A page to look at the pictures side by side. `rows`: { heading, text, images: [{ src, label }] }. */
export function sheet(file, title, rows) {
  const body = rows
    .map((r) => `<h2>${esc(r.heading)}</h2><p>${esc(r.text)}</p><div>${r.images.map((i) => `<figure><a href="${esc(i.src)}"><img src="${esc(i.src)}"></a><figcaption>${esc(i.label)}</figcaption></figure>`).join('')}</div>`)
    .join('\n');
  fs.writeFileSync(
    file,
    `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><style>body{background:#14110f;color:#e8e0d0;font:15px system-ui;margin:24px}` +
      `div{display:flex;gap:12px;flex-wrap:wrap}figure{margin:0;width:min(640px,100%)}img{width:100%}p{max-width:90ch}</style><h1>${esc(title)}</h1>\n${body}\n`,
  );
}
