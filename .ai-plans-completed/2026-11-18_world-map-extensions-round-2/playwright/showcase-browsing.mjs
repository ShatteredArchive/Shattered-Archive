// Showcase shots of items 24-26 (finished state): the website's room search and Map view, and the game client's room search, continent picture
// and peek. Local stack only; public map data; no game connection and no sign-in.
//
//   node showcase-browsing.mjs
/* global window, document */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertAllowedUrl } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import { saveShowcase } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/showcase.mjs';
import { chromium } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/node_modules/playwright/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const copies = path.resolve(here, '../screenshots/showcase');
fs.mkdirSync(copies, { recursive: true });
const SITE = 'http://localhost:5000';
const APP = 'https://game-client.shatteredarchive.dev/';
const FEATURE = '2026-11-18_world-map-extensions-round-2';
console.log(`origins: ${APP} and ${SITE}`);
assertAllowedUrl(APP);
assertAllowedUrl(SITE);

const index = await (await fetch(`${SITE}/api/world-map/index`)).json();
const althainia = index.areas.find((a) => a.name === 'Althainia');
const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] });
try {
  const shoot = async (page, nn, name, description, locator) => {
    await page.waitForTimeout(1200);
    const file = await saveShowcase(page, FEATURE, `${nn}-${name}`, { description, ...(locator ? { locator } : {}) });
    fs.copyFileSync(file, path.join(copies, `showcase_${nn}_${name}.png`));
    console.log(nn, name, 'saved');
  };
  const errors = [];

  const site = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  site.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  await site.goto(`${SITE}/maps/world-v2#c=${althainia.continentId}&a=${althainia.id}`);
  await site.waitForSelector('#wm2-surface svg polygon[data-room]');
  await site.getByRole('button', { name: 'Find a room…' }).click();
  await site.getByRole('searchbox', { name: 'Find a room by name' }).fill('road');
  await site.locator('.wm2-found-area').first().waitFor();
  await shoot(site, '15', 'website-room-search', 'The website’s room search: matches by continent and area', site.locator('#wm2-rooms'));
  await site.locator('.wm2-found-area').filter({ hasText: 'Ganth' }).first().click();
  await site.waitForFunction(() => document.querySelector('[data-match-ring]'));
  await shoot(site, '16', 'website-matches', 'The website with every match ringed, and Back to start', site.locator('#wm2'));
  await site.getByRole('button', { name: 'Find an area…' }).click();
  await site.locator('#wm2-picker').getByRole('button', { name: 'Map', exact: true }).click();
  await site.waitForSelector('.wm2-panel-picture svg [data-area]');
  await shoot(site, '17', 'website-map-view', 'The website’s List / Map switch on its continent picture', site.locator('#wm2-picker'));

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    window.localStorage.setItem('shatteredarchive:worldmap:window:v1', JSON.stringify({ x: 120, y: 60, width: 760, height: 620 }));
    window.localStorage.setItem('shatteredarchive:worldmap:settings:v1', JSON.stringify({ tutorialSeen: true }));
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  await page.goto(APP);
  await page.waitForLoadState('networkidle');
  await page.locator('[class*="menuItem"]').filter({ hasText: /^Game/ }).first().click();
  await page.getByText('Map…', { exact: true }).click();
  const map = page.getByRole('dialog', { name: 'Map' });
  await map.waitFor();
  await map.getByRole('button', { name: 'Find a room', exact: true }).click();
  await map.getByRole('searchbox', { name: 'Find a room by name' }).fill('temple');
  await map.getByRole('group', { name: 'Rooms' }).locator('section').first().waitFor();
  await shoot(page, '18', 'client-room-search', 'The game client’s room search', map);
  await map.getByRole('group', { name: 'Rooms' }).locator('ul[class*="foundRooms"] button').first().click();
  await map.locator('polygon[data-selected]').waitFor();
  await shoot(page, '19', 'client-found-room', 'A found room: selected, with the other matches filled', map);
  await map.getByRole('button', { name: 'Browse areas' }).click();
  await map.getByRole('button', { name: 'Map', exact: true }).click();
  await map.getByTestId('continent-picture').locator('rect[data-area]').first().waitFor();
  await shoot(page, '20', 'client-continent-picture', 'The game client’s continent picture', map);
  await map.getByRole('button', { name: 'List', exact: true }).click();
  await map.getByRole('button', { name: 'Close the area list' }).click();
  await map.getByRole('button', { name: 'Map settings' }).click();
  await map.getByRole('radio', { name: 'Rooms my account has visited' }).check();
  await map.getByRole('button', { name: 'Map settings' }).click();
  await map.getByRole('button', { name: 'Peek through the fog' }).click();
  await map.locator('polygon[data-unvisited]').first().waitFor();
  await map.getByRole('button', { name: 'Up 1', exact: true }).click();
  for (let i = 0; i < 3; i += 1) await map.getByRole('button', { name: 'Zoom in' }).click();
  await shoot(page, '21', 'client-peek', 'Peeking through the fog: unvisited rooms faded with a broken outline, nothing recorded', map);
  console.log('page errors:', errors.length ? errors : 'none');
} finally {
  await browser.close();
}
