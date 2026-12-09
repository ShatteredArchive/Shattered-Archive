// UI check of following a mapped tale (work item 2026-12-05_goal-route-navigation-on-the-map, Phase 7).
//
// Usage: pnpm --filter @shatteredarchive/game-client build   (first: the script serves apps/game-client/dist)
//        node route-guide-tales.mjs
//
// As route-guide-walk.mjs: nothing is started, no game is contacted, the script is the game. The shipped list maps no tale yet, so the script rewrites one
// entry of the served bundle with a made-up tale; the build itself is not changed.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { withPage } = await import(pathToFileURL('C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs').href);

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
};
const here = path.dirname(fileURLToPath(import.meta.url));
const APP = 'https://game-client.shatteredarchive.dev/';
const DIST = path.resolve(here, '../../../../apps/game-client/dist');
const OUT = path.resolve(here, '../screenshots/incremental');
const THEME_KEY = 'shatteredArchive.hudTheme.id.v1';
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
  const links = new Map();
  const game = {
    socket: null,
    at: null,
    sent: [],
    delay: 700,
    fail: false,
    learn(body) {
      for (const subzone of body.area?.subzones ?? []) for (const room of subzone.rooms) rooms.set(room.id, room);
      for (const link of body.links ?? []) links.set(`${link.from} ${link.dir.toLowerCase()}`, link.to);
    },
    gmcp: (name, value) => game.socket.send(JSON.stringify({ type: 'gmcp', data: `${name} ${JSON.stringify(value)}` })),
    raw: (text) => game.socket.send(JSON.stringify({ type: 'raw', data: text })),
    show(id) {
      const room = rooms.get(id);
      game.at = id;
      const exits = Object.keys(room.exits ?? {}).map((d) => LONG[d.toLowerCase()]);
      game.raw(`${room.title}\n\r${room.description ?? ''}\n\r[Exits: ${exits.join(' ')}]\n\r`);
      game.gmcp('char_data', { is_fighting: false });
      game.gmcp('room_data', { room: room.title, sector: room.sector ?? 'city', exits });
    },
    command(line) {
      const cmd = line.trim().toLowerCase();
      if (!(cmd in LONG)) return;
      game.sent.push(cmd);
      const to = links.get(`${game.at} ${cmd}`);
      setTimeout(() => {
        if (game.fail || !rooms.has(to)) game.raw('You are too exhausted.\n\r');
        else game.show(to);
      }, game.delay);
    },
  };
  return game;
}

const SHIPPED = 'status:`not-mapped`,steps:[]},{id:`honest-name`';
const FIXTURE =
  'status:`mapped`,steps:[{label:`Stand under the blade`,areaName:`Verminasia`,roomTitle:`Guillotine Square`},{label:`Buy supplies`,areaName:`Verminasia`,roomTitle:`The General Store`},{label:`Sail to the lost city`,areaName:`Atlantis`}]},{id:`honest-name`';
let injected = false;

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
        if (msg.type !== 'data') return;
        typed.push(msg.data.trim());
        game.command(msg.data);
      });
    });
    await page.route(`${APP}**`, async (route) => {
      const { pathname } = new URL(route.request().url());
      const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
      const file = path.join(DIST, rel);
      if (!file.startsWith(DIST) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.continue();
      let body = fs.readFileSync(file);
      if (path.extname(file) === '.js' && body.includes(SHIPPED)) {
        body = body.toString('utf8').replace(SHIPPED, () => FIXTURE);
        injected = true;
      }
      await route.fulfill({ body, contentType: TYPES[path.extname(file)] ?? 'application/octet-stream' });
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
      localStorage.setItem('shatteredarchive:routewindow:v1', JSON.stringify({ x: 640, y: 80, width: 400, height: 380 }));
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
    const terminal = () => page.evaluate(() => document.querySelector('.xterm-rows')?.textContent ?? document.body.innerText);
    const openMap = async () => {
      await label('Game').click();
      await label('Map…').click();
      await map.waitFor({ timeout: 10000 });
    };

    // the start area, read from the site as usual
    await openMap();
    await map.getByRole('button', { name: 'Find a room' }).click();
    await map.getByRole('searchbox', { name: 'Find a room by name' }).fill('Room of Holy Ceremony');
    await map.locator('ul[class*="foundRooms"] button').first().click({ timeout: 15000 });
    await page.waitForTimeout(1000);
    const picture = map.getByTestId('world-map-picture');
    // the Room of Holy Ceremony, where the Verminasia quest master stands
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

    check('the made-up tale is in the served bundle', injected);
    await map.getByRole('button', { name: 'Route', exact: true }).click();
    await win.waitFor();
    await win.getByRole('button', { name: 'Route options' }).click();
    const list = win.getByRole('list', { name: 'Mapped tales' });
    check('the mapped tale is listed with its steps', ((await list.textContent()) ?? '').includes('3 steps'), (await list.textContent()) ?? '');
    check('the others are counted as not mapped', ((await win.textContent()) ?? '').includes('13 tales are not mapped yet.'));
    const auto = win.getByRole('checkbox', { name: 'Go on to the next tale step when I arrive' });
    check('going on by itself is off to begin with', !(await auto.isChecked()));
    await auto.check();
    await win.getByRole('checkbox', { name: 'Go on to the next tale step when I arrive' }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, 'phase-07_tales.png') });

    typed.length = 0;
    await win.getByRole('button', { name: /^Follow Brash/ }).click();
    const tale = win.getByTestId('route-tale');
    await tale.waitFor();
    await page.waitForFunction(() => /Guillotine Square \(Verminasia\)/.test(document.querySelector('[role="dialog"][aria-label="Route"]')?.textContent ?? ''), null, { timeout: 30000 });
    await settled();
    check('step 1 is the destination', ((await tale.textContent()) ?? '').includes('step 1 of 3: Stand under the blade'), (await headline.textContent()) ?? '');
    check('following sends nothing', typed.length === 0, typed.join(' '));
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT, 'phase-07_step-1.png') });

    // walk there: arriving goes on to step 2, and nothing walks it by itself
    game.delay = 400;
    await win.getByRole('button', { name: 'Walk' }).click();
    await page.waitForFunction(() => /step 2 of 3/.test(document.querySelector('[data-testid="route-tale"]')?.textContent ?? ''), null, { timeout: 60000 });
    await page.waitForFunction(() => /The General Store \(Verminasia\)/.test(document.querySelector('[role="dialog"][aria-label="Route"]')?.textContent ?? ''), null, { timeout: 30000 });
    await settled();
    const walked = typed.length;
    await page.waitForTimeout(2500);
    check('arriving goes on to step 2', ((await tale.textContent()) ?? '').includes('Buy supplies'), (await headline.textContent()) ?? '');
    check('the walk ended at step 1 and did not start again by itself', typed.length === walked && (await win.getByRole('button', { name: 'Stop', exact: true }).count()) === 0, `${walked} moves`);
    await page.screenshot({ path: path.join(OUT, 'phase-07_advanced.png') });

    // by hand: the last step's area is not on the map
    await win.getByRole('button', { name: 'Next step' }).click();
    await page.waitForFunction(() => /no more steps/.test(document.querySelector('[data-testid="route-tale"]')?.textContent ?? ''), null, { timeout: 30000 });
    const ended = (await tale.textContent()) ?? '';
    check('a step the map does not have is said, and the tale ends', ended.includes('"Atlantis" is not on the map'), ended);
    check('its destination is gone', ((await headline.textContent()) ?? '').startsWith('No destination'));
    await page.screenshot({ path: path.join(OUT, 'phase-07_ended.png') });
  },
  { headless: true },
);

const failedCount = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failedCount}/${results.length} checks passed`);
process.exit(failedCount === 0 ? 0 : 1);
