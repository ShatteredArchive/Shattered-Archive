// The legend of the C# world-map page lists only the marks on the drawn floor or continent (E2, E3, E13, E16 as seen in a real browser).
//   node legend-page.mjs <incremental folder> [<showcase folder>]
// Opens the Icewall continent and a sample of its areas on http://localhost:5000, and for each picture compares the legend rows that are shown with the marks the
// picture names in data-marks. It also changes floor and checks the rows follow. Read-only: no sign-in, no write.
import { withPage } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import { saveShowcase } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/showcase.mjs';
import fs from 'node:fs';
import path from 'node:path';

const [OUT, SHOW] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
if (SHOW) fs.mkdirSync(SHOW, { recursive: true });
const BASE = 'http://localhost:5000';
const log = (t) => console.log(`[legend] ${t}`);
const checks = [];
const check = (name, ok, detail = '') => (checks.push(ok), log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` \u2014 ${detail}` : ''}`));

const index = await (await fetch(`${BASE}/api/world-map/index`)).json();
const icewall = index.continents.find((c) => c.name === 'Icewall');
const areas = index.areas.filter((a) => a.continentId === icewall.id && a.rooms >= 20).slice(0, 40);
const citadel = index.areas.find((a) => /citadel/i.test(a.name) && a.continentId === icewall.id);

await withPage(`${BASE}/maps/world-v2`, async (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await page.setViewportSize({ width: 1440, height: 900 });
  const open = async (continent, area) => {
    await page.goto(`${BASE}/maps/world-v2#c=${continent}${area ? `&a=${area}` : ''}`);
    await page.reload();
    await page.waitForFunction(() => /(rooms|areas)/.test(document.getElementById('wm2-status')?.textContent ?? ''), null, { timeout: 30000 });
    await page.waitForTimeout(400);
  };
  /** What the page shows now: the marks the picture names, and the ids of the legend rows that are visible. */
  const state = () =>
    page.evaluate(() => {
      const svg = document.querySelector('#wm2 svg');
      const marks = (svg?.getAttribute('data-marks') ?? '').split(',').filter(Boolean);
      const rows = [...document.querySelectorAll('.wm2-legend li[data-mark]')];
      const shown = rows.filter((r) => !r.hidden && r.offsetParent !== null).map((r) => r.getAttribute('data-mark'));
      const expected = rows.filter((r) => r.getAttribute('data-mark').split(/\s+/).some((id) => marks.includes(id))).map((r) => r.getAttribute('data-mark'));
      return { marks, shown, expected, hasAttr: svg ? svg.hasAttribute('data-marks') : false, summary: !!document.querySelector('.wm2-legend summary')?.offsetParent };
    });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  await open(icewall.id, '');
  const continent = await state();
  check('Icewall continent: only the area-link row is listed', same(continent.shown, ['arealink']) && same(continent.marks, ['arealink']), `marks=${continent.marks} shown=${continent.shown}`);
  await page.screenshot({ path: path.join(OUT, 'phase-03_icewall-legend.png'), fullPage: true });
  if (SHOW) {
    const saved = await saveShowcase(page, 'map-legend', '02-icewall-legend', { description: 'The world map page on the Icewall continent: the legend lists only the key for the arrows between areas.', fullPage: true });
    const file = typeof saved === 'string' ? saved : saved?.path;
    if (file && fs.existsSync(file)) fs.copyFileSync(file, path.join(SHOW, 'showcase_02_icewall-legend.png'));
  }

  const seen = new Map();
  let best = { area: null, count: -1 };
  for (const a of areas) {
    await open(icewall.id, a.id);
    const s = await state();
    seen.set(s.marks.join(','), a.name);
    if (s.marks.length > best.count) best = { area: a, count: s.marks.length };
    if (!same(s.shown, s.expected) || !s.hasAttr) check(`${a.name}: the legend rows are exactly the marks on the picture`, false, `marks=${s.marks} shown=${s.shown} expected=${s.expected}`);
  }
  check(`${areas.length} Icewall areas: every legend lists exactly the rows of its picture's marks`, checks.every(Boolean), `${seen.size} different mark sets seen`);
  check('the areas differ in what they hold, so the legend is not one fixed list', seen.size >= 3, [...seen.keys()].map((k) => k || '(none)').join(' | '));

  // the Citadel, and a floor change on the area that holds the most kinds of mark
  await open(icewall.id, citadel.id);
  const cit = await state();
  const total = await page.locator('.wm2-legend li[data-mark]').count();
  check('the Citadel lists fewer rows than the 16 fixed ones', cit.shown.length < total, `${cit.shown.length} of ${total}: ${cit.shown.join(', ')}`);
  await page.screenshot({ path: path.join(OUT, 'phase-03_citadel-legend.png'), fullPage: true });
  if (SHOW) {
    const saved = await saveShowcase(page, 'map-legend', '01-citadel-legend', { description: 'The world map page on an Icewall area: the legend lists only the keys for the marks on this floor.', fullPage: true });
    const file = typeof saved === 'string' ? saved : saved?.path;
    if (file && fs.existsSync(file)) fs.copyFileSync(file, path.join(SHOW, 'showcase_01_citadel-legend.png'));
  }

  await open(icewall.id, best.area.id);
  let before = await state();
  let changed = false;
  for (let i = 0; i < 6 && !changed; i += 1) {
    const up = page.locator('#wm2-floor-up');
    const down = page.locator('#wm2-floor-down');
    const button = (await up.isEnabled()) ? up : (await down.isEnabled()) ? down : null;
    if (!button) break;
    await button.click();
    await page.waitForTimeout(300);
    const after = await state();
    check(`${best.area.name}: after a floor change the rows are exactly the marks of the new floor`, same(after.shown, after.expected), `marks=${after.marks}`);
    if (!same(before.marks, after.marks)) changed = true;
    before = after;
  }
  check('a floor change that changes the marks changes the legend', changed || !(await page.locator('#wm2-floor-up').isEnabled() || await page.locator('#wm2-floor-down').isEnabled()), changed ? 'the rows changed with the floor' : 'this area has one floor');
  await page.screenshot({ path: path.join(OUT, 'phase-03_floor-change.png'), fullPage: true });

  // a continent again after an area: the area rows go away
  await open(icewall.id, '');
  const again = await state();
  check('back on the continent the area rows are gone again', same(again.shown, ['arealink']), again.shown.join(','));
  check('the legend heading stays visible whatever is listed', again.summary);
  check('no page errors', errors.length === 0, errors.slice(0, 2).join(' '));
}, { headless: true });

log(`${checks.filter(Boolean).length}/${checks.length} checks pass`);
process.exit(checks.every(Boolean) ? 0 : 1);
