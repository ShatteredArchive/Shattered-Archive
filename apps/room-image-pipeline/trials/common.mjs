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
