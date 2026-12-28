// Phase 1 trial, step 1.5: a bed from a room's own text, for three forest rooms of different areas, to compare with the one
// generic forest bed. Map text is DSL data, so the prompts go to the git-ignored output folder, never into this repo.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAP = process.env.WORLD_MAP_DIR ?? path.resolve(HERE, '../../../../../DSL/Server/Server.Web.Public/wwwroot/data/world-map');
const OUT = path.join(HERE, '..', 'output', 'audio', 'room-prompts.json');
const clean = (s) => (s ?? '').replace(/\{./g, '').replace(/\s+/g, ' ').trim();

const picked = [];
for (const file of fs.readdirSync(MAP).filter((f) => f.endsWith('.json.gz')).sort()) {
  const slice = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(MAP, file))).toString('utf8'));
  for (const area of (slice.continents ?? []).flatMap((c) => c.areas)) {
    const room = area.subzones
      .flatMap((s) => s.rooms)
      .find((r) => !r.aliasOf && r.sector === 'forest' && clean(r.description).length > 200);
    if (room && picked.length < 3 && !picked.some((p) => p.area === area.name)) picked.push({ area: area.name, room });
  }
  if (picked.length === 3) break;
}

const sounds = picked.map(({ room }, i) => ({
  id: `room-forest-${i + 1}`,
  category: 'bed',
  seconds: 30,
  prompt: `Ambient sound of this place, no music, no voices: ${clean(room.title)}. ${clean(room.description).slice(0, 400)}`,
}));
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ sounds }, null, 1));
console.log(sounds.length, 'room prompts written');
