// UI check of gate shortcuts (work item 2026-12-05_goal-route-navigation-on-the-map, Phase 8).
//
// Usage: pnpm --filter @shatteredarchive/game-client build   (first: the script serves apps/game-client/dist)
//        node route-guide-shortcut.mjs
//
// As route-guide-walk.mjs: nothing is started, no game is contacted, the script is the game. The character is made up; the gatepost is learned the way a
// player's would be, by a typed cast that the stand-in answers by moving the character.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { withPage } = await import(pathToFileURL('C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs').href);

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

const CAST = 'cast gate marauder';
const LANDING = 'az12272';
const LANDING_AREA = 'az-a211';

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
      if (cmd === CAST) {
        game.sent.push(cmd);
        if (!game.fail) setTimeout(() => game.show(LANDING), game.delay);
        return;
      }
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
      localStorage.setItem('shatteredarchive:routewindow:v1', JSON.stringify({ x: 640, y: 80, width: 380, height: 300 }));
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
    game.learn(await (await page.request.get(`http://localhost:5000/api/world-map/area/${LANDING_AREA}?limit=300`)).json());
    game.gmcp('login_data', { name: 'Testchar', level: 40 });
    game.show(start);
    await page.waitForTimeout(1500);
    await picture.locator(`[data-room="${start}"]`).dispatchEvent('click');
    const sayHere = map.getByRole('button', { name: 'I am here' });
    if (await sayHere.count()) await sayHere.click();
    await page.waitForTimeout(1500);

    const input = page.getByPlaceholder('Type commands…');
    const routeText = () => win.textContent();
    const waitHeadline = (pattern, timeout = 30000) =>
      page.waitForFunction(
        (source) => new RegExp(source).test(document.querySelector('[data-testid="route-headline"]')?.textContent ?? ''),
        pattern.source,
        { timeout },
      );
    const openRoute = async () => {
      if ((await win.count()) === 0) await map.getByRole('button', { name: 'Route', exact: true }).click();
      await win.waitFor();
    };

    // 1: the player casts, and the game moves them
    await input.fill(CAST);
    await input.press('Enter');
    await page.waitForTimeout(5000);
    await openRoute();
    await win.getByRole('button', { name: 'Route options' }).click();
    const used = win.getByRole('list', { name: 'Gateposts I have used' });
    await used.waitFor({ timeout: 15000 });
    await page.waitForTimeout(1000);
    const listed = (await used.textContent()) ?? '';
    check('the cast that worked is listed with where it landed', listed.includes('gate marauder guard') && listed.includes('Bastille'), listed);
    await used.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, 'phase-08_gateposts.png') });
    await win.getByRole('button', { name: 'Back to the route' }).click();

    // 2: back at the start, route to where it landed
    game.show(start);
    await page.waitForTimeout(3000);
    const search = map.getByRole('searchbox', { name: 'Find a room by name' });
    if ((await search.count()) === 0) await map.getByRole('button', { name: 'Find a room' }).click();
    await search.fill('Before the Bastille');
    await map.locator('ul[class*="foundRooms"] button').first().click({ timeout: 15000 });
    await picture.locator(`[data-room="${LANDING}"]`).waitFor({ state: 'attached', timeout: 15000 });
    await picture.locator(`[data-room="${LANDING}"]`).dispatchEvent('click');
    await win.getByRole('button', { name: 'Route', exact: true }).click();
    await waitHeadline(/^Next:/);
    await page.waitForTimeout(1500);
    const shortcut = (await headline.textContent()) ?? '';
    check('the first step is the cast, said to have been used', shortcut === `Next: ${CAST} (you have used this) · 1 step left`, shortcut);
    await page.screenshot({ path: path.join(OUT, 'phase-08_shortcut.png') });
    await showcase(page, '04', 'shortcut', 'A remembered gate offered as the first step of the route');

    // 3: shortcuts off gives the way on foot
    await win.getByRole('button', { name: 'Route options' }).click();
    await win.getByRole('checkbox', { name: 'Use them as shortcuts' }).uncheck();
    await win.getByRole('button', { name: 'Back to the route' }).click();
    await waitHeadline(/steps left/);
    const foot = (await headline.textContent()) ?? '';
    check('with shortcuts off the way is on foot', /^Next: (north|south|east|west|southeast|southwest|northeast|northwest|up|down)/.test(foot), foot);
    await page.screenshot({ path: path.join(OUT, 'phase-08_shortcuts-off.png') });
    await win.getByRole('button', { name: 'Route options' }).click();
    await win.getByRole('checkbox', { name: 'Use them as shortcuts' }).check();
    await win.getByRole('button', { name: 'Back to the route' }).click();
    await waitHeadline(/you have used this/);

    // 4: a cast that moves nobody: the walk gives up and the route goes on foot
    typed.length = 0;
    game.fail = true;
    await win.getByRole('button', { name: 'Walk' }).click();
    await page.waitForFunction(() => /did not take you anywhere/.test(document.querySelector('[data-testid="walk-line"]')?.textContent ?? ''), null, { timeout: 30000 });
    await waitHeadline(/^Next: (north|south|east|west|southeast|southwest|northeast|northwest|up|down)/);
    check('a failed cast is sent once, then left out of this route', typed.length === 1 && typed[0] === CAST, typed.join(' | '));
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, 'phase-08_failed.png') });

    // 5: Walk through the shortcut: one line, and the arrival ends it
    game.fail = false;
    await win.getByRole('button', { name: 'Clear' }).click();
    await picture.locator(`[data-room="${LANDING}"]`).dispatchEvent('click');
    await win.getByRole('button', { name: 'Route', exact: true }).click();
    await waitHeadline(/you have used this/);
    typed.length = 0;
    await win.getByRole('button', { name: 'Walk' }).click();
    await page.waitForFunction(() => /Arrived at/.test(document.querySelector('[role="dialog"][aria-label="Route"]')?.textContent ?? ''), null, { timeout: 30000 });
    check('Walk sends the cast alone and says it arrived', typed.length === 1 && typed[0] === CAST, typed.join(' | '));
    console.log((await routeText())?.slice(0, 160));
  },
  { headless: true },
);

const failedCount = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failedCount}/${results.length} checks passed`);
process.exit(failedCount === 0 ? 0 : 1);
