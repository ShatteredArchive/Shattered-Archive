// Phase 13 check, local only: a room's earlier descriptions on the website popup and the game client popup.
//
//   node phase-13-history.mjs
/* global window */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertAllowedUrl } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import { chromium } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/node_modules/playwright/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const shots = path.resolve(here, '../screenshots/incremental');
fs.mkdirSync(shots, { recursive: true });
const SITE = 'http://localhost:5000/maps/world-v2';
const APP = 'https://game-client.shatteredarchive.dev/';
console.log(`origins: ${SITE} and ${APP}`);
assertAllowedUrl(SITE);
assertAllowedUrl(APP);

const AREA = 'az-a107';
const ROOM = 'az5272';
const index = await (await fetch('http://localhost:5000/api/world-map/index')).json();
const area = index.areas.find((a) => a.id === AREA);
console.log('area', area.name, 'room', ROOM);

const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    window.localStorage.setItem('shatteredarchive:worldmap:window:v1', JSON.stringify({ x: 120, y: 60, width: 760, height: 620 }));
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  page.on('console', (m) => m.type() === 'error' && console.log('browser:', m.text().slice(0, 220)));
  page.on('requestfailed', (r) => console.log('failed request:', r.url(), r.failure()?.errorText));

  // the website
  await page.goto(`${SITE}#c=${area.continentId}&a=${AREA}`);
  await page.waitForSelector('#wm2-surface svg polygon[data-room]');
  await page.waitForTimeout(800);
  const surface = page.locator('#wm2-surface');
  const room = surface.locator(`polygon[data-room="${ROOM}"]`);
  const up = page.locator('#wm2-floor-up');
  const down = page.locator('#wm2-floor-down');
  while (await up.isEnabled()) await up.click();
  while (!(await room.count()) && (await down.isEnabled())) await down.click();
  await room.dispatchEvent('click');
  await page.locator('#wm2-room').getByRole('button', { name: 'Description' }).click();
  await page.getByRole('button', { name: 'Earlier descriptions' }).click();
  await page.getByText('From the map before the logs').waitFor();
  await page.waitForTimeout(500);
  await page.locator('.wm2-popup').screenshot({ path: path.join(shots, 'phase-13_site-history.png') });
  console.log('site history shown');
  await page.keyboard.press('Escape');

  // the game client
  await page.goto(APP);
  await page.waitForLoadState('networkidle');
  await page.locator('[class*="menuItem"]').filter({ hasText: /^Game/ }).first().click();
  await page.getByText('Map…', { exact: true }).click();
  const map = page.getByRole('dialog', { name: 'Map' });
  await map.getByRole('button', { name: 'Browse areas' }).click();
  await map.getByRole('searchbox', { name: 'Find an area' }).fill(area.name);
  await page.waitForTimeout(3000);
  const choice = map.getByRole('button', { name: area.name, exact: true });
  if (!(await choice.count())) console.log('picker shows:', (await map.getByRole('group', { name: 'Areas' }).innerText()).slice(0, 200));
  await choice.click();
  await page.waitForTimeout(2000);
  const tile = map.locator(`polygon[data-room="${ROOM}"]`);
  const floors = await map.locator('[class*="floors"] button').all();
  for (let i = 0; !(await tile.count()) && i < floors.length; i += 1) {
    await floors[i].click();
    await page.waitForTimeout(500);
  }
  await tile.dispatchEvent('click');
  await map.getByRole('button', { name: 'Description', exact: true }).click();
  const popup = page.getByRole('dialog', { name: 'Room description' });
  await popup.getByRole('tab', { name: 'History' }).click();
  await popup.getByText('From the map before the logs').waitFor();
  await page.waitForTimeout(500);
  await popup.screenshot({ path: path.join(shots, 'phase-13_client-history.png') });
  console.log('client history shown');
  console.log('page errors:', errors.length ? errors : 'none');
} finally {
  await browser.close();
}
