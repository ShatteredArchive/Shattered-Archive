import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { draw } from './common.mjs';
import { FPS, WAN14_FILES, WAN_FILES, checkGraph, frames, missingStills, motionPrompt, pickOutput, runClips, wan14Graph, wanGraph } from './video.mjs';

const graph = () => wanGraph({ image: 'still.png', prompt: 'p', seed: 7 });

/** An /object_info that accepts exactly what the graph uses. */
const infoFor = (g) =>
  Object.fromEntries(
    Object.values(g).map((n) => [n.class_type, { input: { required: Object.fromEntries(Object.keys(n.inputs).map((k) => [k, []])) }, output: ['A', 'B'] }]),
  );

test('the graph links only to nodes it has, names the installed files and starts from the still', () => {
  const g = graph();
  for (const n of Object.values(g)) for (const v of Object.values(n.inputs)) if (Array.isArray(v)) assert.ok(g[v[0]], `missing node ${v[0]}`);
  assert.deepEqual([g[1].inputs.unet_name, g[2].inputs.clip_name, g[3].inputs.vae_name], [WAN_FILES.unet, WAN_FILES.clip, WAN_FILES.vae]);
  assert.equal(g[6].inputs.image, 'still.png');
  assert.deepEqual(g[8].inputs.start_image, ['7', 0]);
  assert.equal(g[8].inputs.length, 121);
  assert.equal(g[10].inputs.seed, 7);
});

test('the frame count is four times something plus one, and a size Wan cannot take is refused', () => {
  assert.equal(frames(5), 121);
  assert.equal(frames(2), 49);
  assert.equal(frames(0), 5);
  assert.equal((frames(3.3) - 1) % 4, 0);
  assert.equal(frames(1), FPS + 1);
  assert.throws(() => wanGraph({ image: 'a', prompt: 'p', seed: 1, width: 620 }), /multiples of 32/);
  assert.throws(() => wanGraph({ image: 'a', prompt: 'p', seed: 1, height: 360 }), /multiples of 32/);
});

test('the motion prompt keeps the camera still and carries the room text', () => {
  const prompt = motionPrompt({ title: 'Market Square', description: 'A statue stands here.' });
  assert.match(prompt, /still camera/);
  assert.match(prompt, /Market Square\. A statue stands here\./);
});

test('a graph ComfyUI knows has no problems', () => {
  assert.deepEqual(checkGraph(graph(), infoFor(graph())), []);
});

test('a missing node, missing input, unknown input and bad links are each reported', () => {
  const info = infoFor(graph());
  delete info.SaveWEBM;
  info.LoadImage.input.required.upload = [];
  delete info.KSampler.input.required.denoise;
  const g = graph();
  g[11].inputs.samples = ['99', 0];
  g[9].inputs.model = ['1', 5];
  const problems = checkGraph(g, info).join('\n');
  assert.match(problems, /ComfyUI has no SaveWEBM/);
  assert.match(problems, /\(LoadImage\): missing input upload/);
  assert.match(problems, /\(KSampler\): unknown input denoise/);
  assert.match(problems, /samples comes from a missing node/);
  assert.match(problems, /model comes from a missing output/);
});

test('an optional input is accepted', () => {
  const info = infoFor(graph());
  delete info.Wan22ImageToVideoLatent.input.required.start_image;
  info.Wan22ImageToVideoLatent.input.optional = { start_image: [] };
  assert.deepEqual(checkGraph(graph(), info), []);
});

test('the saved file is found under images or any other key, and none is an error naming the node', () => {
  const file = { filename: 'a.webm', type: 'output', subfolder: '' };
  assert.equal(pickOutput({ outputs: { 12: { images: [file], animated: [true] } } }, graph()), file);
  assert.equal(pickOutput({ outputs: { 12: { animated: [true], video: [file] } } }, graph()), file);
  assert.throws(() => pickOutput({ outputs: { 12: { animated: [true] } } }, graph()), /saved no file \(SaveWEBM\)/);
  assert.throws(() => pickOutput({}, {}), /no save node/);
});

test('rooms without a still are listed', () => {
  assert.deepEqual(missingStills([{ id: 'a' }, { id: 'b' }], (r) => `${r.id}.png`, (f) => f === 'a.png'), ['b']);
});

test('a finished clip is skipped, a failure is recorded and the next clip still runs', async () => {
  const job = (name) => ({ name, room: { id: name }, seed: 1, width: 640, height: 352 });
  const made = [];
  const saved = [];
  const records = await runClips([job('have'), job('bad'), job('good')], {
    records: [{ name: 'have', seconds: 3 }, { name: 'bad', error: 'old' }],
    done: (j) => j.name === 'have',
    make: async (j) => {
      made.push(j.name);
      if (j.name === 'bad') throw new Error('out of memory');
      return { seconds: 9, bytes: 100 };
    },
    save: (r) => saved.push(r.length),
  });
  assert.deepEqual(made, ['bad', 'good']);
  assert.deepEqual(records.map((r) => [r.name, r.error, r.seconds]), [['have', undefined, 3], ['bad', 'out of memory', undefined], ['good', undefined, 9]]);
  assert.deepEqual(saved, [2, 3]);
});

/** Answers ComfyUI's routes; `history` is what /history/{id} returns. */
function fakeComfy(t, history) {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const route = new URL(url).pathname;
    if (route === '/api/prompt') return Response.json({ prompt_id: 'x' });
    if (route === '/api/history/x') return Response.json(history);
    return new Response('clip-bytes');
  });
}

test('a clip is written from the history entry', async (t) => {
  fakeComfy(t, { x: { status: { status_str: 'success' }, outputs: { 12: { images: [{ filename: 'a.webm', type: 'output', subfolder: '' }] } } } });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'video-')), 'clip.webm');
  let clock = 0;
  assert.equal(await draw(graph(), file, { wait: async () => {}, now: () => (clock += 4000) }), 4);
  assert.equal(fs.readFileSync(file, 'utf8'), 'clip-bytes');
});

test('a job that outlives its time limit leaves no file, and a longer limit keeps waiting', async (t) => {
  const file = path.join(os.tmpdir(), `never-${process.pid}.webm`);
  fakeComfy(t, {});
  let clock = 0;
  let waits = 0;
  const options = { wait: async () => (waits += 1), now: () => (clock += 300_000) };
  await assert.rejects(draw(graph(), file, options), /timed out/);
  const short = waits;
  waits = 0;
  await assert.rejects(draw(graph(), file, { ...options, timeoutMs: 3_600_000 }), /timed out/);
  assert.ok(waits > short);
  assert.equal(fs.existsSync(file), false);
});

test('the 14B graph runs the high half then the low half from the still, with nothing missing between them', () => {
  const g = wan14Graph({ image: 'still.png', prompt: 'p', seed: 3 });
  for (const n of Object.values(g)) for (const v of Object.values(n.inputs)) if (Array.isArray(v)) assert.ok(g[v[0]], `missing node ${v[0]}`);
  assert.deepEqual([g[1].inputs.unet_name, g[13].inputs.unet_name, g[3].inputs.vae_name], [WAN14_FILES.high, WAN14_FILES.low, WAN14_FILES.vae]);
  assert.equal(g[8].inputs.length, 81);
  assert.deepEqual(g[8].inputs.start_image, ['7', 0]);
  const [first, second] = [g[10].inputs, g[15].inputs];
  assert.deepEqual([first.start_at_step, first.end_at_step, second.start_at_step, second.end_at_step], [0, 10, 10, 20]);
  assert.deepEqual([first.add_noise, first.return_with_leftover_noise, second.add_noise, second.return_with_leftover_noise], ['enable', 'enable', 'disable', 'disable']);
  assert.deepEqual(second.latent_image, ['10', 0]);
  assert.throws(() => wan14Graph({ image: 'a', prompt: 'p', seed: 1, width: 830 }), /multiples of 16/);
  assert.throws(() => wan14Graph({ image: 'a', prompt: 'p', seed: 1, height: 470 }), /multiples of 16/);
});

test('a run record names the model and method of its job', async () => {
  const [record] = await runClips([{ name: 'n', room: { id: 'r' }, model: 'm', method: 'text-to-video' }], { done: () => false, make: async () => ({}), save: () => {} });
  assert.deepEqual([record.model, record.method], ['m', 'text-to-video']);
});
