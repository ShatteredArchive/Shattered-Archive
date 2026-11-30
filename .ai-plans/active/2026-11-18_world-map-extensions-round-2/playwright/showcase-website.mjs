// Showcase shots of the website's world map and its Directions link (finished state), on the local site. Public map data only; no sign-in.
//
//   node showcase-website.mjs
/* global document */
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
const PAGE = `${SITE}/maps/world-v2`;
const FEATURE = '2026-11-18_world-map-extensions-round-2';
console.log(`origin: ${SITE}`);
assertAllowedUrl(PAGE);

const index = await (await fetch(`${SITE}/api/world-map/index`)).json();
console.log('map version', index.versionId);
const althainia = index.areas.find((a) => a.name === 'Althainia');
const maze = index.areas.find((a) => /spirit world/i.test(a.name));
const hash = (a) => `#c=${encodeURIComponent(a.continentId)}&a=${encodeURIComponent(a.id)}`;

const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  const shot = async (nn, name, description, locator) => {
    await page.waitForTimeout(900);
    const file = await saveShowcase(page, FEATURE, `${nn}-${name}`, { description, ...(locator ? { locator } : {}) });
    fs.copyFileSync(file, path.join(copies, `showcase_${nn}_${name}.png`));
    console.log(nn, name, 'saved');
  };
  const open = async (a) => {
    await page.goto(`${PAGE}${hash(a)}`);
    await page.reload();
    await page.waitForSelector('#wm2-surface svg polygon[data-room]');
    await page.waitForTimeout(800);
  };

  await open(althainia);
  await shot('06', 'website-map', 'The website map: dark, opening at a readable zoom with the floors above and below faint', page.locator('#wm2'));

  await page.getByRole('button', { name: 'Find an area…' }).click();
  await page.getByRole('searchbox', { name: 'Find an area' }).fill('tower');
  await shot('07', 'website-area-search', 'The website area search', page.locator('#wm2-picker'));
  await page.keyboard.press('Escape');

  await open(althainia);
  const rooms = await page.evaluate(() => [...document.querySelectorAll('#wm2-surface polygon[data-room]')].map((p) => p.getAttribute('data-room')));
  let coloured = null;
  for (const id of rooms) {
    const look = await (await fetch(`${SITE}/api/world-map/room/${id}/look`)).json();
    if (look.source === 'observed' && (look.rawDescription?.length ?? 0) > 400) {
      coloured = id;
      break;
    }
  }
  if (coloured) {
    await page.locator(`#wm2-surface polygon[data-room="${coloured}"]`).dispatchEvent('click');
    await page.locator('#wm2-room').getByRole('button', { name: 'Description' }).click();
    await page.getByText('Loading the description…').waitFor({ state: 'detached' });
    await shot('08', 'website-description', 'A room description in the game colours, with the room selected on the map behind it');
    await page.keyboard.press('Escape');
  } else console.log('no coloured room found');

  await page.goto(`${SITE}/directions/althainia`);
  await page.waitForLoadState('networkidle');
  const row = page.locator('tr').filter({ has: page.locator('#area-map a[href^="/maps/world-v2#"]') }).first();
  await row.scrollIntoViewIfNeeded();
  await shot('09', 'directions-map-link', 'A Directions row whose map icon opens the new world map', row);

  await page.setViewportSize({ width: 390, height: 800 });
  await open(maze);
  await shot('10', 'website-phone-width', 'The website map at phone width');
  console.log('page errors:', errors.length ? errors : 'none');
} finally {
  await browser.close();
}
