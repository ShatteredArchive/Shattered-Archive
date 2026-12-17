// Phase 10 check: the map links on the local site's Directions page, a linked and an unlinked area, and where a link lands.
//
//   node phase-10-links.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertAllowedUrl } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import { chromium } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/node_modules/playwright/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const shots = path.resolve(here, '../screenshots/incremental');
fs.mkdirSync(shots, { recursive: true });
const PAGE = 'http://localhost:5000/directions/althainia';
console.log(`origin: ${PAGE}`);
assertAllowedUrl(PAGE);

const links = await (await fetch('http://localhost:5000/api/world-map/area-links')).json();
console.log('links', links.links.length, 'for Althainia', links.links.filter((l) => l.continent === 'Althainia').length);

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  await page.goto(PAGE);
  await page.waitForLoadState('networkidle');
  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('tr[data-area-id]')].map((tr) => ({
      id: tr.getAttribute('data-area-id'),
      map: tr.querySelector('#area-map a')?.getAttribute('href') ?? null,
    })),
  );
  const onNew = rows.filter((r) => r.map?.startsWith('/maps/world-v2#'));
  const other = rows.filter((r) => r.map && !r.map.startsWith('/maps/world-v2#'));
  console.log('rows', rows.length, 'new map', onNew.length, 'old map link', other.length, 'no icon', rows.filter((r) => !r.map).length);

  const linked = onNew.find((r) => r.id === 'Abaddon') ?? onNew[0];
  const unlinked = rows.find((r) => !r.map?.startsWith('/maps/world-v2#'));
  for (const [label, row] of [['01-linked-row', linked], ['02-unlinked-row', unlinked]]) {
    const tr = page.locator(`tr[data-area-id="${row.id}"]`).first();
    await tr.scrollIntoViewIfNeeded();
    await tr.screenshot({ path: path.join(shots, `phase-10_${label}.png`) });
    console.log(label, row.id, row.map);
  }

  const [opened] = await Promise.all([context.waitForEvent('page'), page.locator(`tr[data-area-id="${linked.id}"] #area-map a`).first().click()]);
  await opened.waitForSelector('#wm2-surface svg polygon[data-room]');
  await opened.waitForTimeout(800);
  console.log('opened area:', await opened.locator('#wm2-area').evaluate((s) => s.options[s.selectedIndex].textContent), '|', await opened.locator('#wm2-status').textContent());
  await opened.screenshot({ path: path.join(shots, 'phase-10_03-map-from-link.png') });
  console.log('page errors:', errors.length ? errors : 'none');
} finally {
  await browser.close();
}
