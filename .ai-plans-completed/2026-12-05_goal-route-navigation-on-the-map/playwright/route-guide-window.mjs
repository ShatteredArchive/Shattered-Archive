// UI check of the route guide: the map window (the line, the colours, the dimming, the edges) and the route window of its own
// (work item 2026-12-05_goal-route-navigation-on-the-map, Phases 4, 4a and 4b).
//
// Usage: node route-guide-window.mjs [--app https://game-client.shatteredarchive.dev/] [--out <folder>] [--area-text road] [--dist]
// --dist answers the client's files from apps/game-client/dist (build it first), so no container has to be rebuilt.
//
// Drives the game client the owner already runs (it starts nothing; the loopback / *.shatteredarchive.dev allowlist of the browser-test lib applies). The client
// must be a build of the CURRENT source: the route buttons do not exist in an older one, and the script says so and stops.
//
// No game connection and no character is needed: a room search opens an area, one room is chosen, its name is announced with the window event the game's
// own room tracker sends (shatteredarchive:room-arrival), "I am here" places the player there, another room is chosen on the map, and the route window's
// Route button sets it as the destination. Nothing is printed that names a character or an account; rooms and areas are reported as the placeholders
// ROOM-A / ROOM-B / AREA-1.
//
// Proves: the map's Route button opens a route window of its own; the status line has no Go here; one Route press sets the destination and the next step shows;
// the route line is drawn (no pointer events), the route rooms are coloured and the rest of the picture dimmed, the picture did not move; the route window
// moves by its header, resizes from its corner, stays inside the page, folds the steps, scrolls inside itself, and stays open when the map is closed; the options
// open inside it and write a choice.
// Shots (default theme, slate-amber, and the smallest route window): phase-04a_route-window[-<theme>][-small].png, phase-04b_route-dimmed[-<theme>].png,
// phase-04a_route-options[-<theme>].png, and phase-04b_route-edge.png (a route that leaves its area, zoomed to where it leaves).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const lib = pathToFileURL('C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs').href;
const { withPage } = await import(lib);

// --showcase: also save the finished-state shot with saveShowcase and copy it to <item>/screenshots/showcase/showcase_NN_<name>.png
const { saveShowcase } = await import(pathToFileURL('C:/Projects/Shattered-AI/tools/browser-test/lib/showcase.mjs').href);
const SHOWCASE_OUT = 'C:/Projects/ShatteredArchive/.ai-plans/active/2026-12-05_goal-route-navigation-on-the-map/screenshots/showcase';
async function showcase(page, number, name, description) {
  if (!process.argv.includes('--showcase')) return;
  fs.mkdirSync(SHOWCASE_OUT, { recursive: true });
  const saved = await saveShowcase(page, 'goal-route-navigation', `${number}-${name}`, { description });
  fs.copyFileSync(saved, `${SHOWCASE_OUT}/showcase_${number}_${name}.png`);
  console.log('showcase:', `showcase_${number}_${name}.png`);
}

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
};
const APP = arg('app', 'https://game-client.shatteredarchive.dev/');
const OUT = arg('out', 'C:/Projects/ShatteredArchive/.ai-plans/active/2026-12-05_goal-route-navigation-on-the-map/screenshots/incremental');
const TEXT = arg('area-text', 'road');
const THEME_KEY = 'shatteredArchive.hudTheme.id.v1';
const MAP_KEY = 'shatteredarchive:worldmap:window:v1';
const ROUTE_KEY = 'shatteredarchive:routewindow:v1';
fs.mkdirSync(OUT, { recursive: true });
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../apps/game-client/dist');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.wasm': 'application/wasm' };

async function serveBuild(page) {
  if (!process.argv.includes('--dist')) return;
  // files answered by the script make the page's address "unknown" to the browser, which then refuses it the local site without this
  await page.context().grantPermissions(['local-network-access'], { origin: new URL(APP).origin });
  // a build with a wrong site address must never reach production from a test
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
}

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` - ${detail}` : ''}`);
};

const clickMenuLabel = (page, label) =>
  page.evaluate((text) => {
    const hit = [...document.querySelectorAll('div,button,span,a')].find((el) => el.childNodes[0] && el.childNodes[0].nodeType === 3 && el.childNodes[0].textContent.trim() === text);
    if (!hit) throw new Error(`menu label not found: ${text}`);
    hit.click();
  }, label);

const box = async (locator) => locator.evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
});

async function run({ theme, small }) {
  const suffix = `${theme ? `-${theme}` : ''}${small ? '-small' : ''}`;
  await withPage(
    APP,
    async (page) => {
      page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 160)));
      await serveBuild(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.evaluate(
        ({ themeKey, mapKey, routeKey, theme, small }) => {
          localStorage.clear();
          if (theme) localStorage.setItem(themeKey, theme);
          localStorage.setItem(mapKey, JSON.stringify({ x: 40, y: 60, width: 560, height: 520 }));
          // the route window starts beside the map; the smallest run starts it at its smallest size
          localStorage.setItem(routeKey, JSON.stringify(small ? { x: 640, y: 80, width: 220, height: 100 } : { x: 640, y: 80, width: 320, height: 200 }));
        },
        { themeKey: THEME_KEY, mapKey: MAP_KEY, routeKey: ROUTE_KEY, theme, small },
      );
      await page.reload();
      await page.waitForTimeout(2500);

      await clickMenuLabel(page, 'Game');
      await page.waitForTimeout(300);
      await clickMenuLabel(page, 'Map…');
      const map = page.getByRole('dialog', { name: 'Map' });
      await map.waitFor({ timeout: 10000 });
      const routeButton = map.getByRole('button', { name: 'Route', exact: true });
      if ((await routeButton.count()) === 0) {
        check('the client is a build of the current source (the Route button exists)', false, 'rebuild the game client and run this again');
        return;
      }
      check('the Route button is in the map toolbar', true);

      // open an area from a search, and place the player by hand in one of its rooms
      await map.getByRole('button', { name: 'Find a room' }).click();
      await map.getByRole('searchbox', { name: 'Find a room by name' }).fill(TEXT);
      const firstArea = map.locator('button[class*="foundArea"]').first();
      await firstArea.waitFor({ timeout: 15000 });
      await firstArea.click();
      await page.waitForTimeout(800);
      const picture = map.getByTestId('world-map-picture');
      const ids = await picture.locator('[data-room]').evaluateAll((els) => els.map((e) => e.getAttribute('data-room')));
      check('an area opened with rooms to choose from', ids.length >= 2, `${ids.length} rooms (AREA-1)`);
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

      // the route window opens from the map's own button, and is a window of its own
      await routeButton.click();
      const win = page.getByRole('dialog', { name: 'Route' });
      await win.waitFor({ timeout: 5000 });
      check('the Route button opens a route window of its own', (await win.count()) === 1);
      check('the map has no Go here any more', (await map.getByRole('button', { name: 'Go here' }).count()) === 0);
      const routePress = win.getByRole('button', { name: 'Route', exact: true });
      check('Route cannot be pressed while nothing is selected', await routePress.isDisabled());

      // choose destinations until one has a way (an area can have rooms nothing leads to): select on the map, press Route in the route window
      const stage = picture.locator('xpath=..');
      let routed = false;
      let before = '';
      for (const id of ids.slice(1).reverse().slice(0, 12)) {
        await click(id);
        before = (await stage.getAttribute('style')) ?? '';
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
      if (!routed) return;

      check('the window names the next step, with the steps folded', /Next: .+ step/.test((await win.getByTestId('route-headline').textContent()) ?? '') && (await win.getByRole('list', { name: 'Steps' }).count()) === 0);
      const lineCount = await picture.locator('polyline[data-route-line]').count();
      check('one line is drawn through the route on the picture', lineCount >= 1, `${lineCount} line(s)`);
      check('the line takes no pointer events (C20)', (await picture.locator('polyline[data-route-line]').first().getAttribute('pointer-events')) === 'none');
      check('the rooms ahead are marked and the goal is ringed', (await picture.locator('[data-room][data-route]').count()) >= 2 && (await picture.locator('[data-room][data-destination]').count()) === 1);
      check('the picture did not move when the route appeared', ((await stage.getAttribute('style')) ?? '') === before);

      // 4b: the route stands out, the rest is dimmed
      check('the picture says a route is on it', (await picture.locator('svg[data-route-active]').count()) === 1);
      const dimmed = await picture.evaluate((el) => {
        const off = el.querySelector('[data-layer="tiles"] [data-room]:not([data-route])');
        const on = el.querySelector('[data-layer="tiles"] [data-room][data-route]');
        const name = el.querySelector('[data-name-of]:not([data-route-name])');
        return {
          off: off ? Number(getComputedStyle(off).opacity) : null,
          on: on ? Number(getComputedStyle(on).opacity) : null,
          name: name ? Number(getComputedStyle(name).opacity) : null,
        };
      });
      check('rooms off the route are dimmed, the route’s are not, and names stay readable', dimmed.on === 1 && (dimmed.off === null || dimmed.off < 0.6) && (dimmed.name === null || dimmed.name >= 0.5), JSON.stringify(dimmed));

      // the route window is the player's: moved by its header, resized from its corner, kept inside the page
      const header = win.locator('> div').first();
      const start = await box(win);
      const h = await box(header);
      await page.mouse.move(h.x + 40, h.y + h.h / 2);
      await page.mouse.down();
      await page.mouse.move(h.x + 40 - 120, h.y + h.h / 2 + 90, { steps: 6 });
      await page.mouse.up();
      const moved = await box(win);
      check('the route window moves by its header', moved.x === start.x - 120 && moved.y === start.y + 90, JSON.stringify({ from: [start.x, start.y], to: [moved.x, moved.y] }));
      if (!small) {
        const grip = win.locator('[title="Drag to resize"]');
        const g = await box(grip);
        await page.mouse.move(g.x + 8, g.y + 8);
        await page.mouse.down();
        await page.mouse.move(g.x + 8 + 80, g.y + 8 + 90, { steps: 6 });
        await page.mouse.up();
        const grown = await box(win);
        check('the route window resizes from its corner', grown.w === moved.w + 80 && grown.h === moved.h + 90, JSON.stringify({ from: [moved.w, moved.h], to: [grown.w, grown.h] }));
      }
      await page.mouse.move(2, 2);
      const inside = await box(win);
      check('the route window stays inside the page', inside.x >= 0 && inside.y >= 0 && inside.x + inside.w <= 1440 && inside.y + inside.h <= 900);

      // the body scrolls inside itself, whatever the window's size, and the bottom row stays
      await win.getByRole('button', { name: /Steps \(\d+\)/ }).click();
      const fits = await win.evaluate((el) => {
        const body = el.querySelector('[class*="body"]');
        const footer = el.querySelector('[class*="footer"]');
        const w = el.getBoundingClientRect();
        const f = footer.getBoundingClientRect();
        return { footerInside: f.top >= w.top && f.bottom <= w.bottom + 1, scrolls: getComputedStyle(body).overflowY };
      });
      check('the steps fold out, the body scrolls inside the window and the bottom row stays (C22)', fits.footerInside && (fits.scrolls === 'auto' || fits.scrolls === 'scroll'), JSON.stringify(fits));
      await page.screenshot({ path: path.join(OUT, `phase-04a_route-window${suffix}.png`) });
      console.log('shot:', `phase-04a_route-window${suffix}.png`);

      if (!small) {
        await page.screenshot({ path: path.join(OUT, `phase-04b_route-dimmed${suffix}.png`) });
        console.log('shot:', `phase-04b_route-dimmed${suffix}.png`);
        if (!theme) await showcase(page, '01', 'route-drawn', 'The route drawn in orange, the rest of the map dimmed, and the route window with the next step');

        // it stays when the map is closed, and the geometry is remembered
        await map.getByRole('button', { name: 'Close the map' }).click();
        await page.waitForTimeout(400);
        check('the route window stays open when the map is closed', (await win.count()) === 1);
        const remembered = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}'), ROUTE_KEY);
        check('its place and size are remembered in this browser', remembered.width > 0 && remembered.x >= 0, JSON.stringify(remembered));

        await win.getByRole('button', { name: 'Route options' }).click();
        const options = win.getByRole('group', { name: 'Route options' });
        await options.waitFor();
        await options.getByRole('checkbox', { name: 'Go round water' }).check();
        await page.waitForTimeout(1500);
        const stored = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('shatteredarchive:worldmap:route')).map(([, v]) => v));
        check('an option is written at once and kept as a difference from the defaults', stored.length === 1 && JSON.parse(stored[0]).avoidWater === true, stored[0]);
        await page.screenshot({ path: path.join(OUT, `phase-04a_route-options${suffix}.png`) });
        console.log('shot:', `phase-04a_route-options${suffix}.png`);
        if (!theme) await showcase(page, '02', 'route-settings', 'The route options: what to go round, locked doors, quests, tales and gateposts');
        await options.getByRole('button', { name: 'Use the defaults' }).click();
        await win.getByRole('button', { name: 'Close the route window' }).click();
        check('the route window closes', (await page.getByRole('dialog', { name: 'Route' }).count()) === 0);
      }
    },
    { headless: true },
  );
}

/** A route that leaves its area: the path is kept past the edge, in the route's colour, and no name past the edge sits under a tile. */
async function edge() {
  await withPage(
    APP,
    async (page) => {
      page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 160)));
      await serveBuild(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.evaluate(
        ({ mapKey, routeKey }) => {
          localStorage.clear();
          localStorage.setItem(mapKey, JSON.stringify({ x: 40, y: 60, width: 900, height: 780 }));
          localStorage.setItem(routeKey, JSON.stringify({ x: 980, y: 80, width: 340, height: 220 }));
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
      const search = async () => {
        const field = map.getByRole('searchbox', { name: 'Find a room by name' });
        if ((await field.count()) === 0) await map.getByRole('button', { name: 'Find a room' }).click();
        await field.fill(TEXT);
      };
      await search();
      await map.locator('button[class*="foundArea"]').first().click({ timeout: 15000 });
      await page.waitForTimeout(800);
      const picture = map.getByTestId('world-map-picture');
      const first = await picture.locator('[data-room]').first().getAttribute('data-room');
      await picture.locator(`[data-room="${first}"]`).dispatchEvent('click');
      const title = (((await map.getByRole('status').first().textContent()) ?? '').split(' · ')[0] ?? '').trim();
      await page.evaluate(
        (t) => window.dispatchEvent(new CustomEvent('shatteredarchive:room-arrival', { detail: { room: { room: t, exits: ['n'] }, move: null, changed: true } })),
        title,
      );
      await page.waitForTimeout(1500);
      await map.getByRole('button', { name: 'I am here' }).click();
      await page.waitForTimeout(800);

      // destinations from the search results until one's way leaves the area drawn
      let onRoute = 0;
      for (let i = 1; i < 12 && onRoute === 0; i += 1) {
        await search();
        const go = map.locator('button[aria-label^="Go to the"]');
        await go.first().waitFor({ timeout: 15000 });
        if (i >= (await go.count())) break;
        await go.nth(i).click();
        const win = page.getByRole('dialog', { name: 'Route' });
        await win.waitFor();
        await page.waitForFunction(() => !/Finding the way/.test(document.querySelector('[data-testid="route-headline"]')?.textContent ?? ''), null, { timeout: 30000 });
        await page.waitForTimeout(600);
        onRoute = await picture.locator('[data-beyond-route]').count();
      }
      check('a route that leaves the area keeps its path past the edge, in the route colour', onRoute > 0, `${onRoute} room(s) of the route past the edge`);

      await map.getByRole('button', { name: 'Fit the whole floor' }).click();
      await page.waitForTimeout(800);
      const covered = await picture.evaluate((el) => {
        const tiles = [...el.querySelectorAll('[data-layer="tiles"] [data-room], [data-layer="beyond"] rect, [data-layer="beyond"] polygon')].map((t) => ({ el: t, r: t.getBoundingClientRect() }));
        const names = [...el.querySelectorAll('[data-layer="beyond"] text')].filter((t) => (t.textContent ?? '').trim().length > 2);
        let hidden = 0;
        for (const name of names) {
          const r = name.getBoundingClientRect();
          const x = r.left + r.width / 2;
          const y = r.top + r.height / 2;
          if (tiles.some((t) => x > t.r.left && x < t.r.right && y > t.r.top && y < t.r.bottom && !t.el.parentElement.contains(name))) hidden += 1;
        }
        return { names: names.length, hidden, tiles: tiles.length };
      });
      check('no name past the edge has a room tile over its middle (C21)', covered.names > 0 && covered.hidden === 0, JSON.stringify(covered));
      // zoom to where the route leaves, so the names can be read in the picture
      const leaves = await picture.locator('[data-beyond-route]').first().evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      await page.mouse.move(leaves.x, leaves.y);
      for (let k = 0; k < 4; k += 1) {
        await page.mouse.wheel(0, -300);
        await page.waitForTimeout(150);
      }
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(OUT, 'phase-04b_route-edge.png') });
      console.log('shot:', 'phase-04b_route-edge.png');
    },
    { headless: true },
  );
}

await edge();
await run({ theme: null, small: false });
await run({ theme: 'slate-amber', small: false });
await run({ theme: 'high-contrast', small: false });
await run({ theme: null, small: true });

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed === 0 ? 0 : 1);
