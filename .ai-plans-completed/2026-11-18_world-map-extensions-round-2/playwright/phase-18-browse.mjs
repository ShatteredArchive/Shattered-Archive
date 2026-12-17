// Phase 18 UI check: the continent picture (a box press after a drag and after a plain press, wheel zoom), the remembered switch, and peek through
// the fog, in the game client on the local stack. Public map data only; no game connection and no sign-in.
//
//   node phase-18-browse.mjs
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

const SETTINGS = 'shatteredarchive:worldmap:settings:v1';
const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ['--hide-scrollbars'] });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(
    ([key]) => {
      if (!window.localStorage.getItem('shatteredarchive:worldmap:window:v1'))
        window.localStorage.setItem('shatteredarchive:worldmap:window:v1', JSON.stringify({ x: 120, y: 60, width: 760, height: 620 }));
      if (!window.localStorage.getItem(key)) window.localStorage.setItem(key, JSON.stringify({ fog: 'user', tutorialSeen: true }));
    },
    [SETTINGS],
  );
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  const openMap = async () => {
    await page.goto(APP);
    await page.waitForLoadState('networkidle');
    await page.locator('[class*="menuItem"]').filter({ hasText: /^Game/ }).first().click();
    await page.getByText('Map…', { exact: true }).click();
    await map.waitFor();
  };
  const map = page.getByRole('dialog', { name: 'Map' });
  const shot = async (name) => {
    await page.waitForTimeout(900);
    await map.screenshot({ path: path.join(out, `phase-18_${name}.png`) });
    console.log(name, 'saved');
  };
  const stored = () => page.evaluate((key) => JSON.parse(window.localStorage.getItem(key)), SETTINGS);
  const continent = map.getByTestId('continent-picture');
  const stagePose = () => continent.evaluate((n) => n.firstElementChild.style.transform);
  // a box in the middle part of the picture, so a press on it lands inside the viewport
  const visibleBox = async () => {
    const frame = await continent.boundingBox();
    for (const box of await continent.locator('rect[data-area]').all()) {
      const b = await box.boundingBox();
      if (!b || b.width < 8) continue;
      const cx = b.x + b.width / 2;
      const cy = b.y + b.height / 2;
      if (cx > frame.x + frame.width * 0.25 && cx < frame.x + frame.width * 0.75 && cy > frame.y + frame.height * 0.25 && cy < frame.y + frame.height * 0.75)
        return { id: await box.getAttribute('data-area'), x: cx, y: cy };
    }
    throw new Error('no box in the middle of the picture');
  };

  await openMap();
  await map.getByRole('button', { name: 'Browse areas' }).click();
  assert.equal((await stored()).browse, undefined, 'the default view is not stored');
  await shot('list');
  await map.getByRole('button', { name: 'Map', exact: true }).click();
  await continent.locator('rect[data-area]').first().waitFor();
  assert.equal((await stored()).browse, 'map');
  await shot('continent');

  const before = await stagePose();
  let box = await visibleBox();
  await page.mouse.move(box.x, box.y);
  await page.mouse.wheel(0, -500);
  await page.waitForTimeout(300);
  assert.notEqual(await stagePose(), before, 'the wheel zooms');
  await shot('continent-zoomed');

  // a drag that starts on a box moves the picture and chooses nothing
  box = await visibleBox();
  const posed = await stagePose();
  await page.mouse.move(box.x, box.y);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 40, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  assert.notEqual(await stagePose(), posed, 'a drag pans');
  assert.equal(await continent.isVisible(), true, 'and opens nothing');
  // then a plain press on a box opens it
  box = await visibleBox();
  await page.mouse.click(box.x, box.y);
  await map.getByRole('button', { name: /Looking at .* · Reset view/ }).waitFor();
  console.log('opened', await map.getByRole('button', { name: /Looking at/ }).textContent());

  // fog is on and nothing was visited: the area is blank until peeked
  assert.equal(await map.locator('polygon[data-room]').count(), 0);
  await shot('fogged');
  await map.getByRole('button', { name: 'Peek through the fog' }).click();
  await map.locator('polygon[data-unvisited]').first().waitFor();
  assert.equal(await map.locator('polygon[data-room]').count(), await map.locator('polygon[data-unvisited]').count());
  await map.getByRole('button', { name: 'Fit the whole floor' }).click();
  assert.equal(await map.getByRole('note').textContent(), 'Peeking: not recorded');
  // a busier ground floor for the picture; peeking stays on when another area is picked
  await map.getByRole('button', { name: 'Browse areas' }).click();
  await map.getByRole('button', { name: 'List', exact: true }).click();
  await map.getByRole('button', { name: 'Althainia', exact: true }).click();
  await map.getByRole('button', { name: /Looking at Althainia/ }).waitFor();
  await page.waitForTimeout(1500);
  await map.getByRole('button', { name: 'Browse areas' }).click();
  await map.getByRole('button', { name: 'Map', exact: true }).click();
  await map.getByRole('button', { name: 'Close the area list' }).click();
  await map.getByRole('button', { name: 'Up 1', exact: true }).click();
  await map.getByRole('button', { name: 'Zoom in' }).click();
  await map.getByRole('button', { name: 'Zoom in' }).click();
  await map.getByRole('button', { name: 'Zoom in' }).click();
  await shot('peeking');
  await map.locator('polygon[data-room]').first().dispatchEvent('click');
  assert.equal(await map.getByRole('button', { name: 'I am here' }).count(), 0);
  assert.equal(await map.getByRole('button', { name: 'Description' }).count(), 1);
  await shot('peeked-room');

  await map.getByRole('button', { name: 'Find a room', exact: true }).click();
  await map.getByRole('searchbox', { name: 'Find a room by name' }).fill('road');
  await page.waitForTimeout(1500);
  const found = await map.getByRole('group', { name: 'Rooms' }).getByRole('status').textContent();
  console.log('search under fog while peeking:', found);
  assert.equal(found, 'No room you have visited has that in its name.');

  // no known position: Reset view says so and ends the peek
  await map.getByRole('button', { name: /Looking at .* · Reset view/ }).click();
  assert.equal(await map.getByRole('note').count(), 0);
  assert.equal(await map.getByRole('group', { name: 'Rooms' }).count(), 0);
  assert.match(await map.getByRole('status').last().textContent(), /Your position is not known yet\./);

  // the smallest window: the panel scrolls and the switch stays reachable
  await page.evaluate(() => window.localStorage.setItem('shatteredarchive:worldmap:window:v1', JSON.stringify({ x: 40, y: 60, width: 300, height: 240 })));
  await openMap();
  await map.getByRole('button', { name: 'Browse areas' }).click();
  await continent.locator('rect[data-area]').first().waitFor(); // the picture was remembered
  const small = await map.boundingBox();
  assert.ok(small.width <= 310 && small.height <= 250, `the window is small (${small.width}x${small.height})`);
  await shot('smallest-continent');
  await map.getByRole('button', { name: 'List', exact: true }).click();
  await shot('smallest-list');

  assert.deepEqual(errors, []);
  console.log('all checks passed');
} finally {
  await browser.close();
}
