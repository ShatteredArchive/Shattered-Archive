// UI check of the blocked-by message and the Allow button (work item 2026-12-17_router-explains-blocked-routes-and-neighbouring-zone-gates, Phase 2).
//
// Usage: pnpm --filter game-client build   (first: the script serves apps/game-client/dist, which reads the map from the local site)
//        node no-route-allow.mjs [--showcase]
//
// Nothing is started and no game is contacted: the script is the game (a scripted stand-in on the websocket), as in the route guide scripts of
// 2026-12-05_goal-route-navigation-on-the-map. "Avoid oceans" is on, a quest master names a place that can only be reached across the ocean, the
// route window says so and what allowing it would use, and Allow turns the option off and the route appears.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { withPage } = await import(pathToFileURL('C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs').href);
const { saveShowcase } = await import(pathToFileURL('C:/Projects/Shattered-AI/tools/browser-test/lib/showcase.mjs').href);
const ITEM = 'C:/Projects/ShatteredArchive/.ai-plans/active/2026-12-17_router-explains-blocked-routes-and-neighbouring-zone-gates';
const SHOWCASE_OUT = `${ITEM}/screenshots/showcase`;
async function showcase(page, number, name, description) {
  if (!process.argv.includes('--showcase')) return;
  fs.mkdirSync(SHOWCASE_OUT, { recursive: true });
  const saved = await saveShowcase(page, 'router-blocked-routes', `${number}-${name}`, { description });
  fs.copyFileSync(saved, `${SHOWCASE_OUT}/showcase_${number}_${name}.png`);
  console.log('showcase:', `showcase_${number}_${name}.png`);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = 'https://game-client.shatteredarchive.dev/';
const DIST = path.resolve(here, '../../../../apps/game-client/dist');
const OUT = path.resolve(here, '../screenshots/incremental');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.wasm': 'application/wasm' };
const LONG = { n: 'north', ne: 'northeast', e: 'east', se: 'southeast', s: 'south', sw: 'southwest', w: 'west', nw: 'northwest', u: 'up', d: 'down' };
fs.mkdirSync(OUT, { recursive: true });
if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('build the game client first');

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` - ${detail}` : ''}`);
};

/** The scripted game: it knows the rooms the client has read from the site, and where the character is. */
function standIn() {
  const rooms = new Map();
  const game = {
    socket: null,
    gmcp: (name, value) => game.socket.send(JSON.stringify({ type: 'gmcp', data: `${name} ${JSON.stringify(value)}` })),
    raw: (text) => game.socket.send(JSON.stringify({ type: 'raw', data: text })),
    learn(body) {
      for (const subzone of body.area?.subzones ?? []) for (const room of subzone.rooms) rooms.set(room.id, room);
    },
    show(id) {
      const room = rooms.get(id);
      const exits = Object.keys(room.exits ?? {}).map((d) => LONG[d.toLowerCase()]);
      game.raw(`${room.title}\n\r${room.description ?? ''}\n\r[Exits: ${exits.join(' ')}]\n\r`);
      game.gmcp('char_data', { is_fighting: false });
      game.gmcp('room_data', { room: room.title, sector: room.sector ?? 'city', exits });
    },
  };
  return game;
}

const ESC = String.fromCharCode(27);
const asked = (area, room) =>
  `The Royal Taskmaster of Verminasia says '${ESC}[1;33mLook in the general vicinity of ${area} for ${room}!${ESC}[0m'\n\r`;

await withPage(
  APP,
  async (page) => {
    const game = standIn();
    const typed = [];
    page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 160)));
    page.on('response', async (res) => {
      if (!/\/api\/world-map\/area\//.test(res.url()) || !res.ok()) return;
      game.learn(await res.json().catch(() => ({})));
    });
    await page.routeWebSocket('**/ws/game', (ws) => {
      game.socket = ws;
      ws.onMessage((message) => {
        const msg = JSON.parse(String(message));
        if (msg.type === 'data') typed.push(msg.data.trim());
      });
    });
    await page.route(`${APP}**`, async (route) => {
      const { pathname } = new URL(route.request().url());
      const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
      const file = path.join(DIST, rel);
      if (!file.startsWith(DIST) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.continue();
      await route.fulfill({ body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] ?? 'application/octet-stream' });
    });
    await page.context().grantPermissions(['local-network-access'], { origin: new URL(APP).origin });
    await page.route('https://shatteredarchive.com/**', (route) => {
      check('no request to the production site', false, new URL(route.request().url()).pathname);
      return route.abort();
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('shatteredarchive:worldmap:window:v1', JSON.stringify({ x: 40, y: 60, width: 560, height: 520 }));
      localStorage.setItem('shatteredarchive:routewindow:v1', JSON.stringify({ x: 640, y: 80, width: 420, height: 520 }));
      // the oceans are avoided and a quest master's place becomes the destination
      localStorage.setItem('shatteredarchive:worldmap:route:v1', JSON.stringify({ avoidOceans: true, guideQuests: true }));
    });
    await page.reload();
    await page.waitForTimeout(2500);

    const label = (text) => page.locator(`xpath=//div[normalize-space(text())="${text}"]`).first();
    const map = page.getByRole('dialog', { name: 'Map' });
    const win = page.getByRole('dialog', { name: 'Route' });
    const headline = win.getByTestId('route-headline');
    const settled = () =>
      page.waitForFunction(
        () => {
          const t = document.querySelector('[data-testid="route-headline"]')?.textContent ?? '';
          return t !== '' && !/Finding the way/.test(t);
        },
        null,
        { timeout: 60000 },
      );

    // the start area, read from the site as usual
    await label('Game').click();
    await label('Map…').click();
    await map.waitFor({ timeout: 10000 });
    await map.getByRole('button', { name: 'Find a room' }).click();
    await map.getByRole('searchbox', { name: 'Find a room by name' }).fill('Room of Holy Ceremony');
    await map.locator('ul[class*="foundRooms"] button').first().click({ timeout: 15000 });
    await page.waitForTimeout(1000);
    const picture = map.getByTestId('world-map-picture');
    const start = 'az11171';
    await picture.locator(`[data-room="${start}"]`).waitFor({ state: 'attached', timeout: 15000 });

    await label('File').click();
    await label('Connect…').click();
    await page.getByPlaceholder('e.g. dsl-mud.org').fill('dsl-mud.standin.invalid');
    await page.getByPlaceholder('e.g. 4000').fill('4000');
    await page.getByRole('button', { name: /^Connect/ }).first().click();
    await page.waitForTimeout(1000);
    const close = page.getByRole('button', { name: 'Close', exact: true });
    if (await close.count()) await close.first().click().catch(() => {});
    game.show(start);
    await page.waitForTimeout(1500);
    await picture.locator(`[data-room="${start}"]`).dispatchEvent('click');
    const sayHere = map.getByRole('button', { name: 'I am here' });
    if (await sayHere.count()) await sayHere.click();
    await page.waitForTimeout(1500);
    await map.getByRole('button', { name: /^Close/ }).first().click();
    await page.waitForTimeout(500);

    // the quest master names a place on an island: only the ocean leads there
    game.raw(asked('The Crystal Spire', 'Large Foyer in the Crystal Spire'));
    await win.waitFor({ timeout: 30000 });
    await settled();
    const said = (await headline.textContent()) ?? '';
    check('the window names the option that blocks the way', /^No way was found while avoiding oceans\./.test(said), said);
    check('it says what allowing it would use', /Allowing it gives a way through /.test(said), said);
    const allow = win.getByTestId('route-allow');
    check('an Allow button is offered', (await allow.count()) === 1 && /Allow oceans/.test((await allow.textContent()) ?? ''));
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, 'phase-02_no-route-allow.png') });
    console.log('shot: phase-02_no-route-allow.png');
    await showcase(page, '01', 'blocked-by-allow', 'A route blocked only by the oceans option: the window says so, names the areas allowing it would use, offers Allow, and lists areas near the destination a way exists from');

    await allow.click();
    await settled();
    await page.waitForFunction(() => /^Next:/.test(document.querySelector('[data-testid="route-headline"]')?.textContent ?? ''), null, { timeout: 60000 });
    const after = (await headline.textContent()) ?? '';
    check('after Allow a route is shown', /^Next:/.test(after), after);
    check('the Allow button is gone', (await allow.count()) === 0);
    const stored = await page.evaluate(() => localStorage.getItem('shatteredarchive:worldmap:route:v1'));
    check('only the ocean option was changed', stored !== null && JSON.parse(stored).avoidOceans === undefined && JSON.parse(stored).guideQuests === true, stored ?? '');
    check('nothing was sent to the game', typed.length === 0, typed.join(' '));
    await page.screenshot({ path: path.join(OUT, 'phase-02_after-allow.png') });
    console.log('shot: phase-02_after-allow.png');
    await showcase(page, '02', 'after-allow', 'After Allow: only the oceans option is turned off and the route to the quest room is shown');
  },
  { headless: true },
);

const failedCount = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failedCount}/${results.length} checks passed`);
process.exit(failedCount === 0 ? 0 : 1);
