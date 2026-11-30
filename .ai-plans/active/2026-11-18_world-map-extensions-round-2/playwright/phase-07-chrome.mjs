// Phase 7 UI check: the game client's map chrome on the local stack. No game connection: the page is given a room as the movement tracker would
// read it, and the DSL map comes from the local site. Only the map window is photographed.
//
//   node phase-07-chrome.mjs
/* global window */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertAllowedUrl } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import { chromium } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/node_modules/playwright/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const shots = path.resolve(here, '../screenshots/incremental');
fs.mkdirSync(shots, { recursive: true });
const APP = 'https://game-client.shatteredarchive.dev/';
console.log(`origins: ${APP} and the local site on :5000`);

// a published area with tangled exits, so the tip card has something to be about
const index = await (await fetch('http://localhost:5000/api/world-map/index', { headers: { Origin: new URL(APP).origin } })).json();
const spirit = index.areas.find((a) => /spirit world/i.test(a.name));

// headless Chromium hides scrollbars unless told otherwise, and their colours are part of what is checked here
async function withScrollbars(url, fn) {
  assertAllowedUrl(url);
  const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] });
  try {
    const page = await (await browser.newContext()).newPage();
    await page.goto(url);
    await fn(page);
  } finally {
    await browser.close();
  }
}

await withScrollbars(APP, async (page) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  await page.waitForLoadState('networkidle');
  await page.locator('[class*="menuItem"]').filter({ hasText: /^Game/ }).first().click();
  await page.getByText('Map…', { exact: true }).click();
  const map = page.getByRole('dialog', { name: 'Map' });
  await map.waitFor();
  const shot = async (label) => {
    await page.waitForTimeout(700);
    await map.screenshot({ path: path.join(shots, `phase-07_${label}.png`) });
    console.log(label, 'taken');
  };
  const arrive = async (room, exits) => {
    await page.evaluate(
      ([r, x]) => window.dispatchEvent(new CustomEvent('game:room-data', { detail: { room: r, sector: 'city', exits: x } })),
      [room, exits],
    );
    await page.waitForTimeout(2500);
  };
  await arrive('The Temple of Zandreya', ['north', 'south']);

  await map.getByRole('button', { name: 'Browse areas' }).click();
  await page.waitForTimeout(1200);
  await shot('01-areas');
  await map.getByRole('searchbox', { name: 'Find an area' }).fill('zzz nothing');
  await shot('02-areas-no-match');
  await map.getByRole('searchbox', { name: 'Find an area' }).fill('spirit');
  await map.getByRole('searchbox', { name: 'Find an area' }).selectText();
  await map.getByRole('button', { name: spirit.name, exact: true }).hover();
  await shot('03-areas-filtered-hover');
  await map.getByRole('button', { name: spirit.name, exact: true }).click();
  await page.waitForTimeout(2000);
  await shot('04-maze-with-tip');

  const tile = map.locator('polygon[data-room]').first();
  const tangled = await map.evaluate((el) => el.querySelector('[data-tangled-from]')?.getAttribute('data-tangled-from'));
  const target = tangled ? map.locator(`polygon[data-room="${tangled}"]`) : tile;
  await target.dispatchEvent('click');
  await shot('05-selected-and-traced');
  console.log('tip still shown after the click:', await map.getByRole('note').count());

  await map.getByRole('button', { name: 'Legend', exact: true }).click();
  await shot('06-legend');
  // reached by keyboard, so the focus ring is drawn
  await map.getByRole('button', { name: 'Legend', exact: true }).focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await map.getByText('Forest', { exact: true }).scrollIntoViewIfNeeded();
  await shot('07-legend-bottom-focus');
  await map.getByRole('button', { name: 'Close the legend' }).click();

  await map.getByRole('button', { name: 'Map settings' }).click();
  await shot('08-settings-menu');
  const menu = map.getByRole('group', { name: 'Map settings' });
  await menu.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await shot('09-settings-menu-bottom');
  console.log('menu scrolls:', await menu.evaluate((el) => el.scrollHeight > el.clientHeight));
  await map.getByRole('button', { name: 'Map settings' }).click();
  console.log('page errors:', errors.length ? errors : 'none');
});
