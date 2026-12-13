// Phase 59 (A67): a small area drawn with the real shared renderer, where the last three rooms are Copilot's "maybe" rooms (diagonal amber stripes,
// dashed outline) beside confirmed ones. Light and dark are photographed. The window is visible (the owner supervises browser work); it loads no site,
// it only holds the rendered picture.
//   node maybe-room.mjs <out folder>
import { withPage } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import * as core from 'file:///C:/Projects/ShatteredArchive/services/shattered-maps-core/dist/index.js';
import fs from 'node:fs';
import path from 'node:path';

const OUT = process.argv[2];
fs.mkdirSync(OUT, { recursive: true });

const mk = (id, title, x, y, kind, sector = 'desert') => ({ id, title, sector, exits: {}, coords: { x, y, z: 0 }, sources: [{ kind }] });
const links = [];
const rooms = [
  mk('r1', 'Low Mountain Paths', 0, 0, 'azah', 'mountain'),
  mk('r2', 'A Wide Roadway', 1, 0, 'azah', 'field'),
  mk('r3', 'Skirting the Devastation', 2, 0, 'copilot', 'mountain'),
  mk('r4', 'Approaching the Devastation', 3, 0, 'copilot'),
  mk('r5', 'Amidst the Ruin', 4, 0, 'copilot'),
  mk('r6', 'In the Shadow of the Moonshard', 4, 1, 'copilot'),
];
const byId = new Map(rooms.map((r) => [r.id, r]));
function connect(a, d1, b, d2, state, confidence, source) {
  for (const [from, dir, to] of [[a, d1, b], [b, d2, a]]) {
    const id = `l-${from}-${dir}`.toLowerCase();
    links.push({ id, from, dir, to, state, confidence, offPage: false, traversals: 1, reverse: true, sources: [{ kind: source }] });
    byId.get(from).exits[dir] = id;
  }
}
connect('r1', 'E', 'r2', 'W', 'confirmed', 0.95, 'azah');
connect('r2', 'E', 'r3', 'W', 'candidate', 0.3, 'copilot');
connect('r3', 'E', 'r4', 'W', 'candidate', 0.3, 'copilot');
connect('r4', 'E', 'r5', 'W', 'candidate', 0.3, 'copilot');
connect('r5', 'S', 'r6', 'N', 'candidate', 0.3, 'copilot');

const map = {
  version: 1,
  generatedAt: '2026-12-10',
  continents: [{ id: 'c', name: 'Arkane', areas: [{ id: 'a', name: 'Where the map ends', placement: null, subzones: [{ id: 's', name: 'Road and wastes', kind: 'consistent', rooms }] }] }],
  links,
};
const valid = core.validateMapFile(map);
if (!valid.ok) throw new Error('map invalid: ' + JSON.stringify(valid.errors));
const slice = core.sliceMap(map, 'area', 'a');

await withPage('http://localhost:5000/maps/world-v2', async (page) => {
  await page.setViewportSize({ width: 980, height: 360 });
  for (const dark of [false, true]) {
    const svg = core.renderSvg(slice, { layout: 'grid', z: 0, ...(dark ? { theme: 'dark' } : {}) });
    const maybe = (svg.match(/data-maybe="true"/g) ?? []).length;
    console.log(`[maybe-room] ${dark ? 'dark' : 'light'}: ${maybe} maybe tiles, pattern ${svg.includes('<pattern') ? 'present' : 'MISSING'}`);
    await page.setContent(
      `<!doctype html><body style="margin:0;background:${dark ? '#17191d' : '#f4f5f7'};font:14px sans-serif;color:${dark ? '#e8eaee' : '#222'}"><div style="padding:8px 12px">Confirmed rooms (plain) and Copilot's maybe rooms (striped, dashed)</div><div style="width:940px;padding:0 12px">${svg.replace(/width="[^"]*" height="[^"]*"/, 'width="940"')}</div></body>`,
    );
    await page.screenshot({ path: path.join(OUT, `phase-59_maybe-room-${dark ? 'dark' : 'light'}.png`), fullPage: false });
  }
}, { headless: false });
