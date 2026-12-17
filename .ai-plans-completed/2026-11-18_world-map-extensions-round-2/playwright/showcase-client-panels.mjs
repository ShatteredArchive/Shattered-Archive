// Showcase shots of the game client's map panels (finished state), on the local stack: the area list, the legend, the first-time tip and the room
// description popup. Public map data only; no game connection and no sign-in.
//
//   node showcase-client-panels.mjs
/* global window */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { assertAllowedUrl } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import { saveShowcase } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/showcase.mjs';
import { chromium } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/node_modules/playwright/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const copies = path.resolve(here, '../screenshots/showcase');
fs.mkdirSync(copies, { recursive: true });
const APP = 'https://game-client.shatteredarchive.dev/';
const FEATURE = '2026-11-18_world-map-extensions-round-2';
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
  await page.goto(APP);
  await page.waitForLoadState('networkidle');
  await page.locator('[class*="menuItem"]').filter({ hasText: /^Game/ }).first().click();
  await page.getByText('Map…', { exact: true }).click();
  const map = page.getByRole('dialog', { name: 'Map' });
  await map.waitFor();
  const shot = async (nn, name, description, locator) => {
    await page.waitForTimeout(900);
    const file = await saveShowcase(page, FEATURE, `${nn}-${name}`, { description, ...(locator ? { locator } : {}) });
    fs.copyFileSync(file, path.join(copies, `showcase_${nn}_${name}.png`));
    console.log(nn, name, 'saved');
  };
  const open = async (filter, area) => {
    await map.getByRole('button', { name: 'Browse areas' }).click();
    await map.getByRole('searchbox', { name: 'Find an area' }).fill(filter);
    await map.getByRole('button', { name: area, exact: true }).click();
    await page.waitForTimeout(2000);
  };

  await map.getByRole('button', { name: 'Browse areas' }).click();
  await map.getByRole('searchbox', { name: 'Find an area' }).fill('spirit');
  await shot('01', 'area-list', 'Game client map: find any area by name, grouped by continent in alphabetical order', map);
  await map.getByRole('button', { name: 'Spirit World, The', exact: true }).click();
  await page.waitForTimeout(2000);
  await shot('02', 'first-time-tip', 'Game client map: a dark picture and the first-time tip on a maze with tangled exits', map);
  await map.getByRole('button', { name: 'Got it' }).click();
  await map.getByRole('button', { name: 'Legend', exact: true }).click();
  await shot('03', 'legend', 'Game client map: the legend of lines, exit marks, doors and terrain', map);
  await map.getByRole('button', { name: 'Close the legend' }).click();

  await open('althainia', 'Althainia');
  await map.getByRole('button', { name: 'Fit the whole floor' }).click();
  await shot('04', 'past-the-edge', 'Game client map: the rooms past an exit out of the area, with the area they are in', map);
  await map.getByText('+1', { exact: true }).click();
  await page.waitForTimeout(1200);
  await map.locator('polygon[data-room="az991"]').dispatchEvent('click');
  await map.getByRole('button', { name: 'Description', exact: true }).click();
  const popup = page.getByRole('dialog', { name: 'Room description' });
  await popup.getByText('Loading the description…').waitFor({ state: 'detached' });
  await shot('05', 'room-description', 'Game client map: the room description popup in the game’s colours', popup);
  console.log('page errors:', errors.length ? errors : 'none');
} finally {
  await browser.close();
}
