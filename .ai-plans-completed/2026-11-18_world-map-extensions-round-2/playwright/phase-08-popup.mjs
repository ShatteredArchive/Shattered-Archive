// Phase 8 UI check: rooms drawn past an area's edge, and the room description popup, on the local stack. No game connection: the area is opened
// from the area list and its text comes from the local site. Only the map window and the popup are photographed.
//
//   node phase-08-popup.mjs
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

// which rooms of the area have recorded colours, and which only the map's text
const site = async (p) => (await fetch(`http://localhost:5000/api/world-map${p}`, { headers: { Origin: new URL(APP).origin } })).json();
const index = await site('/index');
const area = index.areas.find((a) => a.name === 'Althainia');
const page1 = await site(`/area/${area.id}?limit=200`);
const rooms = page1.area.subzones.flatMap((s) => s.rooms).filter((r) => (r.coords?.z ?? 0) === 1); // the city streets of this area are one floor up
let coloured = null;
let plain = null;
for (const room of rooms) {
  const look = await site(`/room/${room.id}/look`);
  if (!coloured && look.source === 'observed' && (look.rawDescription?.length ?? 0) > 400) coloured = room.id;
  if (!plain && look.source === 'map' && look.rawDescription) plain = room.id;
  if (coloured && plain) break;
}
console.log('area', area.name, 'coloured room', coloured, 'plain room', plain, 'beyond', page1.beyond.length);

// headless Chromium hides scrollbars unless told otherwise
assertAllowedUrl(APP);
const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    window.localStorage.setItem('shatteredarchive:worldmap:window:v1', JSON.stringify({ x: 80, y: 60, width: 900, height: 700 }));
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
  const shot = async (label, target = map) => {
    await page.waitForTimeout(700);
    await target.screenshot({ path: path.join(shots, `phase-08_${label}.png`) });
    console.log(label, 'taken');
  };

  await map.getByRole('button', { name: 'Browse areas' }).click();
  await map.getByRole('searchbox', { name: 'Find an area' }).fill('althainia');
  await map.getByRole('button', { name: area.name, exact: true }).click();
  await page.waitForTimeout(2000);
  const got = map.getByRole('button', { name: 'Got it' });
  if (await got.count()) await got.click();
  console.log('rooms drawn past the edge:', await map.locator('[data-beyond]').count());
  await map.getByRole('button', { name: 'Fit the whole floor' }).click();
  await shot('01-fit-with-beyond');

  // closer, around one of the rooms past the edge
  const box = await map.locator('[data-beyond]').first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  for (let i = 0; i < 6; i += 1) await page.mouse.wheel(0, -200);
  await shot('02-beyond-close');

  const select = async (roomId) => {
    await map.locator(`polygon[data-room="${roomId}"]`).dispatchEvent('click');
    await map.getByRole('button', { name: 'Description', exact: true }).click();
    const popup = page.getByRole('dialog', { name: 'Room description' });
    await popup.getByText('Loading the description…').waitFor({ state: 'detached' });
    return popup;
  };
  const close = async () => {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  };

  await map.getByText('+1', { exact: true }).click();
  await page.waitForTimeout(1000);
  let popup = await select(coloured);
  await shot('03-popup-coloured', page);
  console.log('focus on the close button:', await popup.getByRole('button', { name: 'Close the description' }).evaluate((el) => el === el.ownerDocument.activeElement));
  await popup.getByRole('button', { name: 'Close the description' }).hover();
  await popup.evaluate((el) => {
    const text = el.querySelector('div[class*="terminal"]');
    const range = el.ownerDocument.createRange();
    range.selectNodeContents(text.children[1]);
    el.ownerDocument.getSelection().removeAllRanges(); // addRange is ignored while a caret is already there
    el.ownerDocument.getSelection().addRange(range);
  });
  console.log('selected characters:', await page.evaluate(() => window.getSelection().toString().length));
  await shot('04-popup-selection-hover', popup);
  await close();
  console.log('popup closed by Escape, map still open:', (await popup.count()) === 0 && (await map.count()) === 1);

  popup = await select(plain);
  await shot('05-popup-plain', popup);
  await close();

  // a small browser window: the text scrolls, the header stays
  await page.setViewportSize({ width: 700, height: 360 });
  popup = await select(coloured);
  await shot('06-popup-small-top', page);
  const terminal = popup.locator('div[class*="terminal"]').first();
  console.log('text scrolls:', await terminal.evaluate((el) => el.scrollHeight > el.clientHeight));
  await terminal.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await shot('07-popup-small-bottom', page);
  console.log('page errors:', errors.length ? errors : 'none');
} finally {
  await browser.close();
}
