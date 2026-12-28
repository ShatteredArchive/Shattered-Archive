// Continents, areas and parts of areas as destinations (Phase 6.7): the area list and the search at the default and smallest map window, the default and a
// light theme, and a route to a part of an area and to a continent. Read-only: no sign-in, no game connection.
//   node places-web.mjs <incremental folder> [--app https://game-client.shatteredarchive.dev/]
// Drives the game client the owner already runs; the files come from apps/game-client/dist (build it first), so nothing is started or rebuilt.
// The player is placed by the room tracker's own window event and "I am here".
import { withPage } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
};
const OUT = process.argv[2];
const SHOWCASE = process.argv.includes('--showcase'); // also save the shipped shots
const APP = arg('app', 'https://game-client.shatteredarchive.dev/');
fs.mkdirSync(OUT, { recursive: true });
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../apps/game-client/dist');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.wasm': 'application/wasm' };
const MAP_KEY = 'shatteredarchive:worldmap:window:v1';
const ROUTE_KEY = 'shatteredarchive:routewindow:v1';
const THEME_KEY = 'shatteredArchive.hudTheme.id.v1';
const BOX = { default: { x: 40, y: 60, width: 640, height: 600 }, small: { x: 40, y: 60, width: 300, height: 240 } };
const checks = [];
const check = (name, ok, detail = '') => (checks.push(ok), console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` - ${detail}` : ''}`));

const clickMenuLabel = (page, label) =>
  page.evaluate((text) => {
    const hit = [...document.querySelectorAll('div,button,span,a')].find((el) => el.childNodes[0] && el.childNodes[0].nodeType === 3 && el.childNodes[0].textContent.trim() === text);
    if (!hit) throw new Error(`menu label not found: ${text}`);
    hit.click();
  }, label);

console.log('app origin:', new URL(APP).origin);

await withPage(
  APP,
  async (page) => {
    const errors = [];
    const origins = new Set();
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
    page.on('request', (r) => origins.add(new URL(r.url()).origin));
    await page.context().grantPermissions(['local-network-access'], { origin: new URL(APP).origin });
    await page.route(/^https?:\/\/([^/]*\.)?shatteredarchive\.com\//, (route) => route.abort());
    await page.route(`${APP}**`, async (route) => {
      const { pathname } = new URL(route.request().url());
      const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
      const file = path.join(DIST, rel);
      if (!file.startsWith(DIST) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.continue();
      await route.fulfill({ body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] ?? 'application/octet-stream' });
    });
    await page.setViewportSize({ width: 1440, height: 900 });

    const map = page.getByRole('dialog', { name: 'Map' });
    const picture = map.getByTestId('world-map-picture');
    const openMap = async (box, theme = 'default') => {
      await page.evaluate(
        ({ mapKey, routeKey, themeKey, mapBox, theme }) => {
          localStorage.clear();
          localStorage.setItem(mapKey, JSON.stringify(mapBox));
          localStorage.setItem(routeKey, JSON.stringify({ x: 700, y: 60, width: 420, height: 640 }));
          localStorage.setItem(themeKey, theme);
        },
        { mapKey: MAP_KEY, routeKey: ROUTE_KEY, themeKey: THEME_KEY, mapBox: box, theme },
      );
      await page.reload();
      await page.waitForTimeout(2500);
      await clickMenuLabel(page, 'Game');
      await page.waitForTimeout(300);
      await clickMenuLabel(page, 'Map…');
      await map.waitFor({ timeout: 10000 });
    };
    const openList = async (filter) => {
      await map.getByRole('button', { name: 'Browse areas' }).click();
      const list = map.getByRole('group', { name: 'Areas', exact: true });
      await list.getByRole('button', { name: /^Go to / }).first().waitFor({ timeout: 15000 });
      if (filter) await list.getByRole('searchbox', { name: 'Find an area' }).fill(filter);
      await page.waitForTimeout(400);
      return list;
    };
    const openSearch = async (text) => {
      await map.getByRole('button', { name: 'Find a room', exact: true }).click();
      const search = map.getByRole('group', { name: 'Rooms', exact: true });
      await search.getByRole('searchbox', { name: 'Find a room, area or continent' }).fill(text);
      await page.waitForTimeout(1800);
      return search;
    };
    const shot = (name) => page.screenshot({ path: path.join(OUT, name) });
    const mapShot = (name) => map.screenshot({ path: path.join(OUT, name) });
    const show = async (name, description) => {
      if (!SHOWCASE) return;
      const { saveShowcase } = await import('file:///C:/Projects/Shattered-AI/tools/browser-test/lib/showcase.mjs');
      await saveShowcase(page, 'route-to-continents-areas-and-subzones', name, { description });
    };

    // 1. stand in the town of Gahboom Hill
    await openMap(BOX.default);
    let search = await openSearch('A Misty Short Path');
    await search.locator('button[class*="foundArea"]').first().click({ timeout: 15000 });
    await page.waitForTimeout(1000);
    await picture.locator('[data-room="az13219"]').dispatchEvent('click');
    await page.evaluate(() =>
      window.dispatchEvent(new CustomEvent('shatteredarchive:room-arrival', { detail: { room: { room: 'A Misty Short Path', exits: ['n', 'se'] }, move: null, changed: true } })),
    );
    await page.waitForTimeout(1500);
    await map.getByRole('button', { name: 'I am here' }).click();
    await page.waitForTimeout(800);

    // 2. the area list: parts under their area, Go on each and on each continent
    let list = await openList('gahboom');
    const parts = list.getByRole('list', { name: 'Parts of Gahboom Hill' });
    check('Gahboom Hill lists its two parts', (await parts.getByRole('listitem').count()) === 2, (await parts.textContent()) ?? '');
    check('the continent heading has Go', (await list.getByRole('button', { name: 'Go to Arkane' }).count()) === 1);
    await mapShot('phase-06_area-list-parts.png');
    await show('01_places_list', 'Area list: Go on each continent, area and part of an area');

    // 3. route to a part of an area
    const win = page.getByRole('dialog', { name: 'Route' });
    const headline = win.getByTestId('route-headline');
    const settled = async () => {
      await headline.waitFor({ timeout: 20000 });
      await page.waitForFunction(() => !/Finding the way/.test(document.querySelector('[data-testid="route-headline"]')?.textContent ?? ''), null, { timeout: 60000 });
      await page.waitForTimeout(800);
    };
    await list.getByRole('button', { name: 'Go to Gahboom Factory (Gahboom Hill)' }).click();
    await settled();
    const toPart = ((await win.textContent()) ?? '').replace(/\s+/g, ' ');
    console.log('INFO  factory:', toPart.slice(0, 260));
    check('a way to the factory is given', /^Next:/.test((await headline.textContent()) ?? ''));
    check('the destination is named with its area', toPart.includes('Gahboom Factory (Gahboom Hill)'));
    // the goal is on another floor than the player: go to the floor that has the ring
    let floor = null;
    for (const label of ['+2', '+3', '+4', '+5', '+6', 'G', '+1']) {
      await map.locator('button', { hasText: new RegExp(`^${label.replace('+', '\\+')}$`) }).first().click();
      await page.waitForTimeout(500);
      if ((await picture.locator('[data-destination]').count()) === 1) {
        floor = label;
        break;
      }
    }
    check('the goal room is ringed on its floor', floor !== null, `floor ${floor}`);
    await map.getByRole('button', { name: 'Fit the whole floor' }).click();
    await page.waitForTimeout(600);
    await shot('phase-06_route-sub-area.png');
    await show('03_route_to_sub_area', 'A route to a part of an area, its rooms ringed');
    await win.getByRole('button', { name: 'Clear' }).click();

    // 4. the search: places above the rooms
    search = await openSearch('gahboom');
    const places = search.getByRole('region', { name: 'Places' });
    check('the search lists places', (await places.getByRole('listitem').count()) >= 3, ((await places.textContent()) ?? '').slice(0, 200));
    await mapShot('phase-06_search-places.png');
    await show('02_search_places', 'Search: matching places above the rooms');

    // 5. route to a continent
    await search.getByRole('searchbox', { name: 'Find a room, area or continent' }).fill('icewall');
    await places.getByRole('button', { name: 'Go to Icewall', exact: true }).click({ timeout: 10000 });
    await settled();
    const toContinent = ((await win.textContent()) ?? '').replace(/\s+/g, ' ');
    console.log('INFO  continent:', toContinent.slice(0, 260));
    check('a way to the continent is given', /^Next:/.test((await headline.textContent()) ?? ''));
    await shot('phase-06_route-continent.png');
    await win.getByRole('button', { name: 'Clear' }).click();

    // 6. the smallest window: the last row of each panel can be reached (E13)
    const lastRowReachable = async (panel) => {
      const button = panel.getByRole('button', { name: /^Go to / }).last();
      await button.scrollIntoViewIfNeeded();
      const [b, m] = [await button.boundingBox(), await map.boundingBox()];
      return b !== null && m !== null && b.x >= m.x && b.x + b.width <= m.x + m.width && b.y >= m.y && b.y + b.height <= m.y + m.height;
    };
    await openMap(BOX.small);
    list = await openList('gahboom');
    check('smallest window: the last row of the list is inside the window', await lastRowReachable(list));
    await mapShot('phase-06_small-list.png');
    await list.getByRole('button', { name: 'Close the area list' }).click();
    search = await openSearch('gahboom');
    check('smallest window: the last place is inside the window', await lastRowReachable(search.getByRole('region', { name: 'Places' })));
    await mapShot('phase-06_small-search.png');

    // 7. a light theme: the map stays its dark island, Go included (E11)
    await openMap(BOX.default, 'powder-punch');
    list = await openList('');
    await shot('phase-06_light-theme-list.png');
    await list.getByRole('button', { name: 'Go to Algoron' }).or(list.getByRole('button', { name: 'Go to Arkane' })).first().focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await mapShot('phase-06_light-theme-focus.png');

    check('no request to the production site', ![...origins].some((o) => /shatteredarchive\.com$/.test(o)), [...origins].join(' '));
    check('no page errors', errors.length === 0, errors.join(' | '));
  },
  { headless: true },
);
console.log(checks.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
