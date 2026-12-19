// The game window's legend lists only what is on the shown floor (E1, E2, E11, E12, E13 as seen in a real browser).
//   node game-window-legend.mjs <incremental folder> --dist [--app https://game-client.shatteredarchive.dev/] [--area-text road] [--showcase <folder>]
// Drives the game client the owner already runs; --dist answers its files from apps/game-client/dist (build it first), so nothing is started or rebuilt in a
// container. No game connection and no character: a room search opens an area, one room is announced with the room tracker's own window event, "I am here"
// places the player, and a route is set from the route window. Areas and rooms are reported as placeholders (AREA-n, ROOM-A/B).
import { withPage } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import { saveShowcase } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/showcase.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
};
const OUT = process.argv[2];
const APP = arg('app', 'https://game-client.shatteredarchive.dev/');
const TEXT = arg('area-text', 'road');
const SHOW = arg('showcase', '');
fs.mkdirSync(OUT, { recursive: true });
if (SHOW) fs.mkdirSync(SHOW, { recursive: true });
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../apps/game-client/dist');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.wasm': 'application/wasm' };
const MAP_KEY = 'shatteredarchive:worldmap:window:v1';
const ROUTE_KEY = 'shatteredarchive:routewindow:v1';

const checks = [];
const check = (name, ok, detail = '') => (checks.push(ok), console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` - ${detail}` : ''}`));

// the legend row of each renderer mark and of each overlay (the words of MapLegend.tsx)
const MARK_ROW = {
  walked: 'Walked both ways',
  candidate: 'On the map, not confirmed',
  conflict: 'Seen to lead two places',
  twist: 'Does not lead straight on',
  teleport: 'Lands far away',
  gap: 'Nobody has followed it',
  offpage: 'Leaves the area (the arrow points the way)',
  stairs: 'Stairs up and down',
  door: 'Door',
  locked: 'Locked door',
};
const ROUTE_ROWS = ['The way to your destination', 'Your destination, ringed', 'A room off the route is dimmed while a route is shown'];

const clickMenuLabel = (page, label) =>
  page.evaluate((text) => {
    const hit = [...document.querySelectorAll('div,button,span,a')].find((el) => el.childNodes[0] && el.childNodes[0].nodeType === 3 && el.childNodes[0].textContent.trim() === text);
    if (!hit) throw new Error(`menu label not found: ${text}`);
    hit.click();
  }, label);

await withPage(
  APP,
  async (page) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
    await page.context().grantPermissions(['local-network-access'], { origin: new URL(APP).origin });
    await page.route('https://shatteredarchive.com/**', (route) => {
      check('no request to the production site', false, new URL(route.request().url()).pathname);
      return route.abort();
    });
    await page.route(`${APP}**`, async (route) => {
      const { pathname } = new URL(route.request().url());
      const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
      const file = path.join(DIST, rel);
      if (!file.startsWith(DIST) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.continue();
      await route.fulfill({ body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] ?? 'application/octet-stream' });
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(
      ({ mapKey, routeKey }) => {
        localStorage.clear();
        localStorage.setItem(mapKey, JSON.stringify({ x: 40, y: 60, width: 560, height: 560 }));
        localStorage.setItem(routeKey, JSON.stringify({ x: 640, y: 80, width: 320, height: 200 }));
      },
      { mapKey: MAP_KEY, routeKey: ROUTE_KEY },
    );
    await page.reload();
    await page.waitForTimeout(2500);

    await clickMenuLabel(page, 'Game');
    await page.waitForTimeout(300);
    await clickMenuLabel(page, 'Map…');
    const map = page.getByRole('dialog', { name: 'Map' });
    await map.waitFor({ timeout: 10000 });
    const picture = map.getByTestId('world-map-picture');

    /** What the window shows now: the marks the picture names and the legend's rows. */
    const state = async () => ({
      marks: await picture.evaluate((el) => (el.querySelector('svg')?.getAttribute('data-marks') ?? '').split(',').filter(Boolean)),
      sectors: await picture.evaluate((el) => (el.querySelector('svg')?.getAttribute('data-sectors') ?? '').split(',').filter(Boolean)),
      rows: await map.getByRole('group', { name: 'Map legend' }).getByRole('definition').allTextContents(),
    });
    const markRowsOk = ({ marks, rows }) =>
      Object.entries(MARK_ROW).every(([id, text]) => marks.includes(id) === rows.includes(text));

    // an area with more than one floor, found from a search (the first few results are tried)
    await map.getByRole('button', { name: 'Find a room' }).click();
    await map.getByRole('searchbox', { name: 'Find a room by name' }).fill(TEXT);
    await map.locator('button[class*="foundArea"]').first().waitFor({ timeout: 15000 });
    const count = await map.locator('button[class*="foundArea"]').count();
    let chosen = -1;
    for (let i = 0; i < Math.min(count, 8); i++) {
      if (i > 0) {
        await map.getByRole('button', { name: 'Find a room' }).click();
        await map.getByRole('searchbox', { name: 'Find a room by name' }).fill(TEXT);
        await map.locator('button[class*="foundArea"]').first().waitFor({ timeout: 15000 });
      }
      await map.locator('button[class*="foundArea"]').nth(i).click();
      await page.waitForTimeout(800);
      if ((await map.getByRole('group', { name: 'Floors' }).count()) > 0) {
        chosen = i;
        break;
      }
    }
    check('an area with more than one floor was found (AREA-1)', chosen >= 0, `result ${chosen + 1} of ${count}`);
    const ids = await picture.locator('[data-room]').evaluateAll((els) => els.map((e) => e.getAttribute('data-room')));
    check('the area opened with rooms to choose from', ids.length >= 2, `${ids.length} rooms`);

    await map.getByRole('button', { name: 'Legend' }).click();
    const legend = map.getByRole('group', { name: 'Map legend' });
    await legend.waitFor({ timeout: 5000 });

    // floor A: the legend follows the picture
    const a = await state();
    check('floor A: every renderer mark with a key is listed, and no key is listed for a mark that is not there', markRowsOk(a), `marks ${a.marks.join(',') || 'none'}`);
    check('floor A: the keys of the terrains drawn are listed, and only those', a.rows.filter((r) => !Object.values(MARK_ROW).includes(r) && !ROUTE_ROWS.includes(r) && !/^(Where you are|Your room)/.test(r)).length === a.sectors.length, `${a.sectors.length} terrain(s)`);
    await page.screenshot({ path: path.join(OUT, 'phase-05_legend-floor-a.png') });

    // another floor: the keys change and the panel stays open
    const floorButtons = map.getByRole('group', { name: 'Floors' }).locator('button');
    const floors = await floorButtons.count();
    let differs = false;
    let startFloor = 0;
    for (let i = 0; i < floors; i++) if ((await floorButtons.nth(i).getAttribute('aria-pressed')) === 'true') startFloor = i;
    for (let i = 0; i < floors; i++) {
      await floorButtons.nth(i).click();
      await page.waitForTimeout(400);
      const b = await state();
      check(`floor ${i + 1} of ${floors}: the legend follows its marks`, markRowsOk(b), `marks ${b.marks.join(',') || 'none'}`);
      check(`floor ${i + 1}: the panel is still open`, (await legend.count()) === 1);
      if (b.marks.join() !== a.marks.join() && !differs) {
        differs = true;
        await page.screenshot({ path: path.join(OUT, 'phase-05_legend-floor-b.png') });
      }
    }
    console.log(`INFO  floors with different marks: ${differs ? 'yes' : 'no (every floor had the same marks)'}`);
    await floorButtons.nth(startFloor).click(); // back to the floor the rooms above were listed on
    await page.waitForTimeout(400);
    check('back on floor A, the legend is the one it was', JSON.stringify((await state()).rows) === JSON.stringify(a.rows));

    // a route: its three keys appear while it is on the picture, and go with it
    const click = async (id) => picture.locator(`[data-room="${id}"]`).dispatchEvent('click');
    await click(ids[0]);
    const roomTitle = (((await map.getByRole('status').first().textContent()) ?? '').split(' · ')[0] ?? '').trim();
    await page.evaluate(
      (title) => window.dispatchEvent(new CustomEvent('shatteredarchive:room-arrival', { detail: { room: { room: title, exits: ['n'] }, move: null, changed: true } })),
      roomTitle,
    );
    await page.waitForTimeout(1500);
    await map.getByRole('button', { name: 'I am here' }).click();
    await page.waitForTimeout(800);
    check('with no route, no route key is listed', !(await state()).rows.some((r) => ROUTE_ROWS.includes(r)));
    check('the player is on the picture, so its key is listed', (await state()).rows.includes('Where you are (smaller is surer)'));

    await map.getByRole('button', { name: 'Route', exact: true }).click();
    const win = page.getByRole('dialog', { name: 'Route' });
    await win.waitFor({ timeout: 5000 });
    const routePress = win.getByRole('button', { name: 'Route', exact: true });
    let routed = false;
    for (const id of ids.slice(1).reverse().slice(0, 12)) {
      await click(id);
      await routePress.click();
      const headline = win.getByTestId('route-headline');
      await headline.waitFor({ timeout: 15000 });
      await page.waitForFunction(() => !/Finding the way/.test(document.querySelector('[data-testid="route-headline"]')?.textContent ?? ''), null, { timeout: 30000 });
      if (/^Next:/.test((await headline.textContent()) ?? '')) {
        routed = true;
        break;
      }
      await win.getByRole('button', { name: 'Clear' }).click();
    }
    check('a way was found between two rooms of the area (ROOM-A to ROOM-B)', routed);
    if (routed) {
      await page.waitForTimeout(500);
      const c = await state();
      check('with a route, its three keys are listed', ROUTE_ROWS.every((r) => c.rows.includes(r)), c.rows.filter((r) => ROUTE_ROWS.includes(r)).length + ' of 3');
      check('the rest of the legend still follows the picture', markRowsOk(c));
      await page.screenshot({ path: path.join(OUT, 'phase-05_legend-with-route.png') });
      if (SHOW) {
        const saved = await saveShowcase(page, 'map-legend', '03-game-window-legend', { description: 'The game window legend with a route shown: only the keys of the marks on this floor, and the route keys while a route is on it.' });
        fs.copyFileSync(saved, path.join(SHOW, 'showcase_03_game-window-legend.png'));
        console.log('showcase: showcase_03_game-window-legend.png');
      }
      await win.getByRole('button', { name: 'Clear' }).click();
      await page.waitForTimeout(500);
      check('the route keys go when the route is cleared', !(await state()).rows.some((r) => ROUTE_ROWS.includes(r)));
    }
    check('no page errors', errors.length === 0, errors.join(' | '));
  },
  { headless: true },
);
console.log(`${checks.filter(Boolean).length}/${checks.length} checks passed`);
process.exit(checks.every(Boolean) ? 0 : 1);
