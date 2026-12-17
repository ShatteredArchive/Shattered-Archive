/* global URL, setTimeout, structuredClone */
// A client for the MUD Builder's own HTTP API, so training areas are made the way a human builder makes
// them: through the builder (validation, hash-conditional saves, backups, audit trail), never by editing
// an .are file or the engine's C code. The key is the test account's `mud-builder-server` key from a
// git-ignored file; it is never printed. Writes need the `builder` tier, which the owner grants.
import fs from 'node:fs';
import { checkParts } from './areaKit.mjs';

const DEV_HOST = /^(build\.shatteredarchive\.dev|localhost|127\.0\.0\.1)(:\d+)?$/;

/** The builder's address, refused unless it is the local dev stack (never the production site). */
export function devBase(url) {
  const parsed = new URL(url);
  if (!DEV_HOST.test(parsed.host)) throw new Error(`refusing a builder that is not the local dev stack: ${parsed.host}`);
  return parsed.origin;
}

export function loadBuilderConfig(file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!raw.token) throw new Error(`${file} has no token`);
  return { base: devBase(raw.builder ?? 'https://build.shatteredarchive.dev'), token: raw.token };
}

export class BuilderError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

/**
 * `gapMs` spaces the requests out (the edge allows the Builder's API 600 a minute, a burst of 60) and a 429 is retried after the
 * `Retry-After` it names, else a growing wait, up to `retries` times; `sleep` is replaceable for tests.
 */
export function createClient({ base, token, fetchImpl = globalThis.fetch, gapMs = 0, retries = 6, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
  const origin = devBase(base);
  async function call(method, path, body) {
    let res;
    for (let attempt = 0; ; attempt += 1) {
      if (gapMs > 0) await sleep(gapMs);
      res = await fetchImpl(`${origin}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (res.status !== 429 || attempt >= retries) break;
      const named = Number(res.headers?.get?.('retry-after'));
      await sleep(Number.isFinite(named) && named > 0 ? named * 1000 : 1000 * 2 ** attempt);
    }
    const text = await res.text();
    let parsed;
    try { parsed = text ? JSON.parse(text) : {}; } catch { parsed = { raw: text.slice(0, 200) }; }
    if (!res.ok) throw new BuilderError(`${method} ${path}: ${res.status} ${parsed.error ?? text.slice(0, 160)}`, res.status, parsed);
    return parsed;
  }
  return {
    me: () => call('GET', '/api/roles/me'),
    capabilities: () => call('GET', '/api/capabilities'),
    listAreas: async () => (await call('GET', '/api/areas')).areas,
    getArea: (file) => call('GET', `/api/areas/${file}`),
    createArea: (spec) => call('POST', '/api/areas', spec),
    preview: (file, area) => call('POST', `/api/areas/${file}/preview`, { area }),
    save: (file, area, baseHash) => call('PUT', `/api/areas/${file}`, { area, baseHash }),
    reload: (mode, file) => call('POST', '/api/reload', file ? { mode, file } : { mode }),
  };
}

/**
 * How many lines a preview says would change. The Builder answers with `{ identical, start, removed, added }` (apps/mud-builder-server
 * `diff.ts`); a list of marked lines is still read, for a fake. A shape nobody knows counts as "changed", never as "nothing to save".
 */
const lines = (diff) => {
  if (Array.isArray(diff)) return diff.filter((d) => d.type !== 'same' && d.kind !== 'same').length;
  if (diff && typeof diff === 'object' && typeof diff.identical === 'boolean') return diff.identical ? 0 : (diff.removed?.length ?? 0) + (diff.added?.length ?? 0) || 1;
  return 1;
};

/**
 * Build a recipe through the builder. Always checks the recipe locally, then asks the builder to PREVIEW (which
 * validates and never writes). Only with `write: true` does it save, and only the files whose text changes, each
 * with the hash it was read at, so a concurrent edit is a 409 and never a silent overwrite.
 * Returns what happened per file, and whether the running game needs a copyover to see a new file.
 */
export async function applyRecipe(client, recipe, { write = false } = {}) {
  const problems = checkParts({ min: recipe.min, max: recipe.max }, recipe.parts, { outside: recipe.outside, oneWay: recipe.oneWay === true });
  if (problems.length) throw new BuilderError(`the recipe is inconsistent: ${problems.join('; ')}`, 0, { problems });

  const report = { file: recipe.file, write, steps: [], needsCopyover: false, hotReload: [] };
  const known = (await client.listAreas()).find((a) => a.file === recipe.file);
  const saves = [];
  if (!known) {
    report.steps.push({ step: 'create-area', done: write, note: 'the file does not exist yet' });
    if (write) {
      await client.createArea({ file: recipe.file, name: recipe.name, credits: recipe.credits, minVnum: recipe.min, maxVnum: recipe.max });
      report.needsCopyover = true;
    } else {
      report.previewSkipped = 'a new file cannot be previewed before it exists';
    }
  }
  if (known || write) {
    const current = await client.getArea(recipe.file);
    const base = current.area.sections.find((s) => s.kind === 'area');
    const area = { sections: recipe.build(base) };
    const previewed = await client.preview(recipe.file, area);
    const changed = previewed.text !== undefined && previewed.diff ? lines(previewed.diff) : null;
    report.steps.push({ step: 'preview', file: recipe.file, changedLines: changed, warnings: previewed.refs?.warnings ?? [] });
    if (changed !== 0) saves.push({ file: recipe.file, area, baseHash: current.baseHash });
  }

  for (const link of recipe.attach ?? []) {
    const other = await client.getArea(link.file);
    const model = { sections: structuredClone(other.area.sections) };
    const touched = link.patch(model);
    if (!touched) { report.steps.push({ step: 'attach', file: link.file, note: 'already linked' }); continue; }
    const pv = await client.preview(link.file, model);
    report.steps.push({ step: 'attach-preview', file: link.file, describe: link.describe, changedLines: lines(pv.diff), warnings: pv.refs?.warnings ?? [] });
    saves.push({ file: link.file, area: model, baseHash: other.baseHash });
  }

  if (!write) return { ...report, pendingSaves: saves.map((s) => s.file) };
  for (const s of saves) {
    const result = await client.save(s.file, s.area, s.baseHash);
    report.steps.push({ step: 'save', file: s.file, hash: result.hash });
    if (!report.needsCopyover || s.file !== recipe.file) report.hotReload.push(s.file);
  }
  return report;
}
