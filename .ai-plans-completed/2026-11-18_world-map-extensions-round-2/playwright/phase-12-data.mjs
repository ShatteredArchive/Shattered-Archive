// Phase 12 check on the local site: the new area (every floor), doors and locks, and where the area sits on its continent.
//
//   node phase-12-data.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertAllowedUrl } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import { chromium } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/node_modules/playwright/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const shots = path.resolve(here, '../screenshots/incremental');
fs.mkdirSync(shots, { recursive: true });
const PAGE = 'http://localhost:5000/maps/world-v2';
console.log(`origin: ${PAGE}`);
assertAllowedUrl(PAGE);

const index = await (await fetch('http://localhost:5000/api/world-map/index')).json();
const byId = (id) => index.areas.find((a) => a.id === id);
const hash = (a) => `#c=${a.continentId}&a=${a.id}`;
const umbrus = byId('umbrus-caelum');
const keep = byId('az-a276');

const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] });
try {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  const surface = page.locator('#wm2-surface');
  const open = async (a) => {
    await page.goto(`${PAGE}${hash(a)}`);
    await page.reload();
    await page.waitForSelector('#wm2-surface svg polygon[data-room]');
    await page.waitForTimeout(800);
    const tip = page.locator('#wm2-tip-done');
    if (await tip.isVisible()) await tip.click();
  };
  const shot = async (label) => {
    await page.waitForTimeout(600);
    await surface.screenshot({ path: path.join(shots, `phase-12_${label}.png`) });
    console.log(label, 'taken', await page.locator('#wm2-floor').textContent(), 'doors', await surface.locator('[data-door]').count());
  };

  await open(umbrus);
  console.log(await page.locator('#wm2-status').textContent());
  // from the top floor down
  const up = page.locator('#wm2-floor-up');
  while (await up.isEnabled()) await up.click();
  const down = page.locator('#wm2-floor-down');
  for (let floor = 1; floor <= 12; floor += 1) {
    await page.locator('#wm2-zoom-fit').click();
    await shot(`umbrus-floor-${String(floor).padStart(2, '0')}`);
    if (!(await down.isEnabled())) break;
    await down.click();
  }

  await open(keep);
  const room = surface.locator('polygon[data-room="az17898"]');
  const floors = page.locator('#wm2-floor-down');
  while (await page.locator('#wm2-floor-up').isEnabled()) await page.locator('#wm2-floor-up').click();
  while (!(await room.count()) && (await floors.isEnabled())) await floors.click();
  await room.dispatchEvent('click');
  await shot('storm-keep-common-room');

  // doors and locks, in the area that has the most locked ones, on the floor the page opens on
  await open(byId('az-a299'));
  await surface.locator('[data-door="locked"]').first().scrollIntoViewIfNeeded();
  await shot('locked-doors');

  await open(byId('az-a18'));
  await surface.locator('[data-door]').first().scrollIntoViewIfNeeded();
  await shot('althainia-doors');

  await page.goto(`${PAGE}#c=${umbrus.continentId}`);
  await page.reload();
  await page.waitForSelector('#wm2-surface svg rect[data-area]');
  await page.waitForTimeout(800);
  await page.locator('#wm2-zoom-in').click();
  await page.locator('#wm2-zoom-in').click();
  await surface.locator('rect[data-area="umbrus-caelum"]').scrollIntoViewIfNeeded();
  await surface.screenshot({ path: path.join(shots, 'phase-12_continent.png') });
  console.log('continent taken');
  console.log('page errors:', errors.length ? errors : 'none');
} finally {
  await browser.close();
}
