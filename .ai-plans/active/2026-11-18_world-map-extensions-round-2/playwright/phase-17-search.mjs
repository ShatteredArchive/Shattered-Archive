// Phase 17 UI check: room search in the game client's map window, on the local stack. Public map data only; no game connection and no sign-in.
//
//   node phase-17-search.mjs
/* global window */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { assertAllowedUrl } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import { chromium } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/node_modules/playwright/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, '../screenshots/incremental');
fs.mkdirSync(out, { recursive: true });
const APP = 'https://game-client.shatteredarchive.dev/';
console.log(`origins: ${APP} and the local site on :5000`);
assertAllowedUrl(APP);

const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    window.localStorage.setItem('shatteredarchive:worldmap:window:v1', JSON.stringify({ x: 120, y: 60, width: 760, height: 620 }));
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  const searches = [];
  const foreign = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.pathname.endsWith('/api/world-map/search')) searches.push(url.search);
    if (url.hostname.endsWith('shatteredarchive.com')) foreign.push(url.host);
  });
  await page.goto(APP);
  await page.waitForLoadState('networkidle');
  await page.locator('[class*="menuItem"]').filter({ hasText: /^Game/ }).first().click();
  await page.getByText('Map…', { exact: true }).click();
  const map = page.getByRole('dialog', { name: 'Map' });
  await map.waitFor();
  const shot = async (name) => {
    await page.waitForTimeout(900);
    await map.screenshot({ path: path.join(out, `phase-17_${name}.png`) });
    console.log(name, 'saved');
  };

  await map.getByRole('button', { name: 'Find a room', exact: true }).click();
  const box = map.getByRole('searchbox', { name: 'Find a room by name' });
  await box.fill('r');
  await page.waitForTimeout(700);
  assert.equal(searches.length, 0, 'one letter asks nothing');
  await box.fill('road');
  const panel = map.getByRole('group', { name: 'Rooms' });
  await panel.locator('section').first().waitFor();
  console.log('requests', searches.join(' '));
  console.log('found:', await panel.getByRole('status').textContent());
  await shot('results');

  const areas = panel.locator('section ul > li > button[class*="foundArea"]');
  const texts = await areas.allTextContents();
  const counts = texts.map((t) => Number(/\((\d+)\)$/.exec(t)[1]));
  const best = counts.indexOf(Math.max(...counts));
  console.log('opening', texts[best]);
  await areas.nth(best).click();
  await map.locator('polygon[data-match]').first().waitFor();
  const rings = await map.locator('polygon[data-match]').count();
  const note = await map.getByRole('status').last().textContent();
  console.log('rings', rings, '·', note);
  assert.ok(rings >= 1 && rings <= counts[best]);
  assert.match(note, new RegExp(`Marked: ${rings} on this floor`));
  await map.getByRole('button', { name: 'Fit the whole floor' }).click();
  await shot('matches');

  await map.getByRole('button', { name: 'Find a room', exact: true }).click();
  await map.getByRole('searchbox', { name: 'Find a room by name' }).fill('temple');
  await panel.locator('section').first().waitFor();
  const list = panel.locator('[class*="panelList"]');
  await list.evaluate((n) => (n.scrollTop = n.scrollHeight));
  await shot('results-end');
  await list.evaluate((n) => (n.scrollTop = 0));
  await panel.locator('ul[class*="foundRooms"] button').first().click();
  await map.locator('polygon[data-selected]').waitFor();
  assert.equal(await map.locator('polygon[data-selected]').count(), 1);
  await shot('one-room');

  await page.keyboard.press('Escape');
  assert.equal(await map.locator('polygon[data-match]').count(), 0, 'Escape clears the rings');
  assert.equal(await map.isVisible(), true, 'and leaves the window open');

  assert.deepEqual(foreign, [], 'nothing asked of the public site');
  assert.deepEqual(errors, []);
  console.log('all checks passed');
} finally {
  await browser.close();
}
