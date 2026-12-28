// Video trial (item 2026-12-27_room-short-video): a clip per room with Wan 2.2 5B (from its still) or, with --model 1.3b, Wan 2.1 (from text). Resumable: a clip on
// disk is not drawn again, so it can be stopped at any moment. Uses the GPU.
//   bash apps/room-image-pipeline/trials/run.sh video-trial.mjs [--model 1.3b] [--limit 1] [--width 1280] [--height 704]
import fs from 'node:fs';
import path from 'node:path';
import { OUT, clean, draw, upload } from './common.mjs';
import { WAN21_FILES, checkGraph, missingStills, motionPrompt, runClips, scenePrompt, wan21Graph, wanGraph } from './video.mjs';

const option = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? Number(process.argv[at + 1]) : fallback;
};
const fromText = process.argv.includes('1.3b');
const width = option('width', fromText ? 832 : 1280);
const height = option('height', fromText ? 480 : 704);
const limit = option('limit', Infinity);
const COMFY = process.env.COMFYUI_URL ?? 'http://comfyui:8188';

const stills = path.join(OUT, 'flux3');
const dir = path.join(OUT, 'video');
const runs = path.join(dir, 'runs.json');
const stillOf = (room) => path.join(stills, `room-${room.id}.png`);

const listFile = path.join(stills, 'rooms.json');
if (!fs.existsSync(listFile)) throw new Error('no room stills: run flux3.mjs first');
const rooms = JSON.parse(fs.readFileSync(listFile, 'utf8')).slice(0, limit);
const missing = fromText ? [] : missingStills(rooms, stillOf, fs.existsSync);
if (missing.length > 0) throw new Error(`no still for ${missing.join(', ')}: run flux3.mjs first`);

const kind = fromText ? { model: WAN21_FILES.unet, method: 'text-to-video' } : {};
const jobs = rooms.map((room, i) => ({ name: `clip-${room.id}-${width}x${height}${fromText ? '-wan21' : ''}`, room, seed: 500 + i, width, height, ...kind }));
const clip = (job) => path.join(dir, `${job.name}.webm`);
const graphOf = (job, image) => {
  const room = { title: clean(job.room.title), description: clean(job.room.description), theme: job.room.theme };
  const common = { seed: job.seed, width, height };
  return fromText ? wan21Graph({ prompt: scenePrompt(room), ...common }) : wanGraph({ image, prompt: motionPrompt(room), ...common });
};

const objectInfo = await (await fetch(`${COMFY}/api/object_info`, { signal: AbortSignal.timeout(60_000) })).json();
const problems = jobs.length > 0 ? checkGraph(graphOf(jobs[0], 'check.png'), objectInfo) : [];
if (problems.length > 0) throw new Error(problems.join('\n'));

fs.mkdirSync(dir, { recursive: true });
await runClips(jobs, {
  records: fs.existsSync(runs) ? JSON.parse(fs.readFileSync(runs, 'utf8')) : [],
  done: (job) => fs.existsSync(clip(job)),
  make: async (job) => {
    const image = fromText ? undefined : await upload(stillOf(job.room), `video-${job.room.id}.png`);
    const part = `${clip(job)}.part`;
    const seconds = await draw(graphOf(job, image), part, { timeoutMs: 3_600_000 });
    fs.renameSync(part, clip(job)); // a half-written clip never counts as done
    return { seconds, bytes: fs.statSync(clip(job)).size };
  },
  save: (records) => fs.writeFileSync(runs, JSON.stringify(records, null, 2)),
  log: console.log,
});
console.log('done;', jobs.length, 'clips asked for');
