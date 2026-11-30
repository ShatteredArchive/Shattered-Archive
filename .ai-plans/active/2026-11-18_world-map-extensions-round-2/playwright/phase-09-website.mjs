// Phase 9 UI check: the website's world map on the local site.
//
//   node phase-09-website.mjs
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
const area = (name) => index.areas.find((a) => a.name === name);
const hash = (a) => `#c=${encodeURIComponent(a.continentId)}&a=${encodeURIComponent(a.id)}`;
const althainia = area('Althainia');
const maze = index.areas.find((a) => /spirit world/i.test(a.name));

// headless Chromium hides scrollbars unless told otherwise
const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  const shot = async (label, locator) => {
    await page.waitForTimeout(600);
    const file = path.join(shots, `phase-09_${label}.png`);
    if (locator) await locator.screenshot({ path: file });
    else await page.screenshot({ path: file });
    console.log(label, 'taken');
  };
  const open = async (a) => {
    await page.goto(`${PAGE}${hash(a)}`);
    await page.reload();
    await page.waitForSelector('#wm2-surface svg polygon[data-room]');
    await page.waitForTimeout(800);
  };
  const main = page.locator('#wm2');
  const surface = page.locator('#wm2-surface');

  await open(althainia);
  console.log('zoom', await page.evaluate(() => {
    const svg = document.querySelector('#wm2-surface svg');
    return (parseFloat(svg.style.width) / Number(svg.getAttribute('width'))).toFixed(2);
  }));
  console.log('floor', await page.locator('#wm2-floor').textContent(), 'ghost rooms', await surface.locator('[data-ghost-room]').count(), 'beyond', await surface.locator('[data-beyond]').count());
  console.log('continents sorted', await page.evaluate(() => {
    const names = [...document.querySelectorAll('#wm2-continent option')].map((o) => o.textContent);
    return names.join('|') === [...names].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })).join('|');
  }));
  await shot('01-opening', main);
  if (await surface.locator('[data-beyond]').count()) {
    await surface.locator('[data-beyond]').first().scrollIntoViewIfNeeded();
    await shot('02-beyond', surface);
  }

  await page.getByRole('button', { name: 'Help with the map' }).click();
  await shot('03-help', main);
  await page.keyboard.press('Escape');
  console.log('help closed by Escape', await page.locator('#wm2-help').isHidden());

  await page.getByRole('button', { name: 'Find an area…' }).click();
  await shot('04-picker', page.locator('#wm2-picker'));
  await page.getByRole('searchbox', { name: 'Find an area' }).fill('spirit');
  await page.locator('#wm2-picker').getByRole('button', { name: maze.name, exact: true }).hover();
  await page.getByRole('searchbox', { name: 'Find an area' }).selectText();
  await shot('05-picker-filtered', page.locator('#wm2-picker'));
  await page.locator('#wm2-picker').getByRole('button', { name: maze.name, exact: true }).click();
  await page.waitForSelector('#wm2-surface svg polygon[data-room]');
  await page.waitForTimeout(1200);
  console.log('tip shown', await page.locator('#wm2-tip').isVisible());
  await shot('06-maze-tip', page.locator('.wm2-main'));

  const tangled = await page.evaluate(() => document.querySelector('#wm2-surface [data-tangled-from]')?.getAttribute('data-tangled-from') ?? document.querySelector('#wm2-surface polygon[data-room]').getAttribute('data-room'));
  const tile = surface.locator(`polygon[data-room="${tangled}"]`);
  await tile.dispatchEvent('click');
  console.log('tip gone after click', await page.locator('#wm2-tip').isHidden(), 'ringed', await surface.locator('[data-selected-ring]').count());
  await shot('07-selected', page.locator('.wm2-main'));
  await surface.locator(`polygon[data-room="${tangled}"]`).dispatchEvent('click');
  console.log('second click lets go: ring', await surface.locator('[data-selected-ring]').count(), 'panel hidden', await page.locator('#wm2-room').isHidden());
  await page.getByRole('button', { name: 'Help with the map' }).click();
  await page.getByRole('button', { name: 'Show the tips again' }).click();
  console.log('tip back after reset', await page.locator('#wm2-tip').isVisible());
  await page.getByRole('button', { name: 'Close the help' }).click();

  // the description: a recorded room and a plain one, floor by floor of the city
  await open(althainia);
  const rooms = await page.evaluate(() => [...document.querySelectorAll('#wm2-surface polygon[data-room]')].map((p) => p.getAttribute('data-room')));
  let coloured = null;
  let plain = null;
  for (const id of rooms) {
    const look = await (await fetch(`http://localhost:5000/api/world-map/room/${id}/look`)).json();
    if (!coloured && look.source === 'observed' && (look.rawDescription?.length ?? 0) > 400) coloured = id;
    if (!plain && look.source === 'map' && look.rawDescription) plain = id;
    if (coloured && plain) break;
  }
  console.log('coloured', coloured, 'plain', plain);
  const describe = async (id, label) => {
    await surface.locator(`polygon[data-room="${id}"]`).dispatchEvent('click');
    await page.locator('#wm2-room').getByRole('button', { name: 'Description' }).click();
    await page.getByText('Loading the description…').waitFor({ state: 'detached' });
    await shot(label);
  };
  if (coloured) {
    await describe(coloured, '08-popup-coloured');
    console.log('coloured spans', await page.locator('.wm2-terminal span[style*="color"]').count(), 'focus on close', await page.getByRole('button', { name: 'Close the description' }).evaluate((el) => el === document.activeElement));
    await page.keyboard.press('Escape');
    console.log('popup closed, room still selected', (await page.locator('.wm2-popup').count()) === 0 && (await surface.locator('[data-selected-ring]').count()) === 1);
  }
  if (plain) {
    await describe(plain, '09-popup-plain');
    await page.getByRole('button', { name: 'Close the description' }).click();
  }

  await shot('10-room-panel', page.locator('.wm2-main'));
  await page.setViewportSize({ width: 390, height: 800 });
  await open(maze);
  await shot('11-narrow');
  await page.getByRole('button', { name: 'Find an area…' }).click();
  await shot('12-narrow-picker');
  console.log('page errors:', errors.length ? errors : 'none');
} finally {
  await browser.close();
}
