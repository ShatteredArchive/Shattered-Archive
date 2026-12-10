// Phase 16 UI check on the local site: room search, the List / Map switch, Back to start, at desktop and phone width. Public map data only.
//
//   node phase-16-search.mjs
/* global document, window */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { assertAllowedUrl } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import { chromium } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/node_modules/playwright/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, '../screenshots/incremental');
fs.mkdirSync(out, { recursive: true });
const SITE = 'http://localhost:5000';
const PAGE = `${SITE}/maps/world-v2`;
console.log(`origin: ${SITE}`);
assertAllowedUrl(PAGE);

const index = await (await fetch(`${SITE}/api/world-map/index`)).json();
console.log('map version', index.versionId);
const althainia = index.areas.find((a) => a.name === 'Althainia');
const hash = (a) => `#c=${encodeURIComponent(a.continentId)}&a=${encodeURIComponent(a.id)}`;

const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  const searches = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/world-map/search')) searches.push(new URL(r.url()).search);
  });
  const shot = async (name, target) => {
    await page.waitForTimeout(700);
    await (target ?? page.locator('#wm2')).screenshot({ path: path.join(out, `phase-16_${name}.png`) });
    console.log(name, 'saved');
  };
  const status = () => page.locator('#wm2-status').textContent();
  const view = () =>
    page.evaluate(() => ({
      continent: document.getElementById('wm2-continent').value,
      area: document.getElementById('wm2-area').value,
      floor: document.getElementById('wm2-floor').textContent,
      zoom: document.querySelector('#wm2-surface svg').style.width,
      left: document.getElementById('wm2-surface').scrollLeft,
      top: document.getElementById('wm2-surface').scrollTop,
    }));
  const drawn = () => page.waitForSelector('#wm2-surface svg polygon[data-room]');

  await page.goto(`${PAGE}${hash(althainia)}`);
  await drawn();
  await page.waitForTimeout(900);
  const title = await page.title();
  const description = await page.locator('meta[name="description"]').getAttribute('content');
  assert.equal(await page.locator('#wm2-back').isHidden(), true, 'no Back to start before any step');
  // a start worth coming back to: another floor if there is one, zoomed and moved
  if (await page.locator('#wm2-floor-up').isEnabled()) await page.locator('#wm2-floor-up').click();
  await page.locator('#wm2-zoom-in').click();
  await page.evaluate(() => {
    const s = document.getElementById('wm2-surface');
    s.scrollLeft += 120;
    s.scrollTop += 80;
  });
  const start = await view();

  // the room search: too short, then a name with many matches
  await page.getByRole('button', { name: 'Find a room…' }).click();
  const box = page.getByRole('searchbox', { name: 'Find a room by name' });
  await box.fill('r');
  await page.waitForTimeout(700);
  assert.equal(searches.length, 0, 'one letter asks nothing');
  await box.fill('road');
  await page.locator('.wm2-found-area').first().waitFor();
  console.log('search requests', searches.join(' '));
  console.log('found:', await page.locator('.wm2-found').textContent());
  await shot('search-results', page.locator('#wm2-rooms'));
  // the last row of a long list is reachable
  const list = page.locator('#wm2-rooms .wm2-panel-list');
  await list.evaluate((n) => (n.scrollTop = n.scrollHeight));
  const last = page.locator('#wm2-rooms .wm2-panel-list button').last();
  const [listBox, lastBox] = [await list.boundingBox(), await last.boundingBox()];
  assert.ok(lastBox.y + lastBox.height <= listBox.y + listBox.height + 1, 'the last result can be scrolled into view');
  await shot('search-results-end', page.locator('#wm2-rooms'));

  // open the area holding the most matches: every one of them ringed
  const areaButtons = await page.locator('.wm2-found-area').allTextContents();
  const counts = areaButtons.map((t) => Number(/\((\d+)\)$/.exec(t)[1]));
  const best = counts.indexOf(Math.max(...counts));
  console.log('opening', areaButtons[best]);
  await list.evaluate((n) => (n.scrollTop = 0));
  await page.locator('.wm2-found-area').nth(best).click();
  await page.waitForFunction(() => document.querySelector('[data-match-ring]'));
  await page.waitForTimeout(900);
  const rings = await page.locator('[data-match-ring]').count();
  console.log('rings on the floor', rings, '·', await status());
  assert.ok(rings >= 1 && rings <= counts[best]);
  assert.match(await status(), new RegExp(`Marked: ${rings} on this floor`));
  assert.equal(await page.locator('#wm2-back').isVisible(), true);
  await shot('matches-marked');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('[data-match-ring]').count(), 0, 'Esc clears the marks');

  // one room: it is selected and centred
  await page.getByRole('button', { name: 'Find a room…' }).click();
  await page.locator('#wm2-rooms .wm2-found-rooms button').first().click();
  await page.waitForFunction(() => !document.getElementById('wm2-room').hidden);
  await page.waitForTimeout(900);
  assert.equal(await page.locator('[data-selected-ring]').count(), 1);
  await shot('one-room');

  // Back to start: the same area, floor, zoom and place as before the first step
  await page.locator('#wm2-back').click();
  await drawn();
  await page.waitForTimeout(900);
  const returned = await view();
  console.log('start', JSON.stringify(start), '\nback ', JSON.stringify(returned));
  assert.deepEqual(returned, start);
  assert.equal(await page.locator('#wm2-back').isHidden(), true);
  assert.equal(await page.locator('[data-match-ring]').count(), 0);
  await shot('back-to-start');

  // the List / Map switch
  await page.getByRole('button', { name: 'Find an area…' }).click();
  assert.equal(await page.evaluate(() => window.localStorage.getItem('wm2.browse')), null, 'the default is not stored');
  await shot('switch-list', page.locator('#wm2-picker'));
  await page.locator('#wm2-picker').getByRole('button', { name: 'Map', exact: true }).click();
  await page.waitForSelector('.wm2-panel-picture svg [data-area]');
  assert.equal(await page.evaluate(() => window.localStorage.getItem('wm2.browse')), 'map');
  assert.equal(await page.locator('.wm2-panel-picture [data-current]').count(), 1, 'the open area is marked');
  await shot('switch-map', page.locator('#wm2-picker'));
  const other = await page.evaluate(
    (id) => [...document.querySelectorAll('.wm2-panel-picture [data-area]')].map((n) => n.getAttribute('data-area')).find((a) => a !== id),
    althainia.id,
  );
  await page.locator(`.wm2-panel-picture [data-area="${other}"]`).first().click();
  await drawn();
  assert.equal((await view()).area, other, 'a box opens its area');
  assert.equal(await page.locator('#wm2-picker').isHidden(), true);
  assert.equal(await page.locator('#wm2-back').isVisible(), true);

  assert.equal(await page.title(), title, 'the page title does not change');
  assert.equal(await page.locator('meta[name="description"]').getAttribute('content'), description);

  // phone width: the tools wrap, both panels fit, nothing scrolls sideways
  await page.setViewportSize({ width: 390, height: 800 });
  await page.reload();
  await drawn();
  await page.getByRole('button', { name: 'Find an area…' }).click();
  await page.waitForSelector('.wm2-panel-picture svg [data-area]'); // the choice was remembered
  // the window as a reader sees it: a picture of a part taller than the window drops the scrollbar and reflows while it is taken
  const screen = async (name) => {
    await page.locator('#wm2-controls').evaluate((n) => n.scrollIntoView({ behavior: 'instant' }));
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(out, `phase-16_${name}.png`) });
    console.log(name, 'saved');
  };
  await screen('phone-switch-map');
  await page.getByRole('button', { name: 'Find a room…' }).click();
  assert.equal(await page.locator('#wm2-picker').isHidden(), true, 'one panel at a time');
  await page.getByRole('searchbox', { name: 'Find a room by name' }).fill('temple');
  await page.locator('.wm2-found-area').first().waitFor();
  await screen('phone-search');
  // the site's own header and footer rows reach 8px past a phone's width on every page; the map's parts must not reach past the screen
  const wide = await page.evaluate(() => {
    const limit = document.documentElement.clientWidth;
    return [...document.querySelectorAll('#wm2, #wm2-controls .btn, #wm2-rooms, #wm2-rooms input, #wm2-rooms .wm2-panel-close')]
      .filter((n) => n.getBoundingClientRect().right > limit + 0.5)
      .map((n) => n.id || n.className);
  });
  assert.deepEqual(wide, []);

  // offline: a clear line
  await context.setOffline(true);
  await page.getByRole('searchbox', { name: 'Find a room by name' }).fill('gate of the north');
  await page.waitForTimeout(900);
  assert.equal(await page.locator('.wm2-found').textContent(), 'The search could not run: check your connection and try again.');
  await context.setOffline(false);

  assert.deepEqual(errors, []);
  console.log('all checks passed');
} finally {
  await browser.close();
}
