// UI check of "Guide me for quests" (work item 2026-12-05_goal-route-navigation-on-the-map, Phase 6).
//
// Usage: pnpm --filter @shatteredarchive/game-client build   (first: the script serves apps/game-client/dist)
//        node route-guide-quest.mjs
//
// As route-guide-walk.mjs: nothing is started, no game is contacted, the script is the game. The quest lines are the shapes found in the local game logs.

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

const ESC = String.fromCharCode(27);
const asked = (area, room) =>
  `The Royal Taskmaster of Verminasia says '${ESC}[1;33mLook in the general vicinity of ${area} for ${room}!${ESC}[0m'\n\r`;

const asked1 = asked('Algoron Threadworks', 'A Hallway within Algoron Threadworks');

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
    game.show(start);
    await page.waitForTimeout(1500);
    await picture.locator(`[data-room="${start}"]`).dispatchEvent('click');
    const sayHere = map.getByRole('button', { name: 'I am here' });
    if (await sayHere.count()) await sayHere.click();
    await page.waitForTimeout(1500);

    // turn the option on in the route window, then close it and the map
    await map.getByRole('button', { name: 'Route', exact: true }).click();
    await win.waitFor();
    await win.getByRole('button', { name: 'Route options' }).click();
    const option = win.getByRole('checkbox', { name: 'Guide me for quests' });
    check('the option is off to begin with', !(await option.isChecked()));
    await win.getByRole('button', { name: 'Close the route window' }).click();

    game.raw(asked('Gahboom Hill', 'Philosophy Guild'));
    await page.waitForTimeout(2500);
    check('with the option off a quest line does nothing', (await win.count()) === 0);

    await map.getByRole('button', { name: 'Route', exact: true }).click();
    await win.getByRole('button', { name: 'Route options' }).click();
    await option.check();
    await page.screenshot({ path: path.join(OUT, 'phase-06_setting.png') });
    await win.getByRole('button', { name: 'Close the route window' }).click();
    await map.getByRole('button', { name: /^Close/ }).first().click();
    await page.waitForTimeout(500);

    // 1: the quest master's line, in two pieces, with neither window open
    typed.length = 0;
    const whole = asked('Gahboom Hill', 'Philosophy Guild');
    game.raw(whole.slice(0, 60));
    await page.waitForTimeout(300);
    game.raw(whole.slice(60));
    await win.waitFor({ timeout: 30000 });
    await settled();
    const text1 = (await win.textContent()) ?? '';
    check('the route window opens by itself with the quest place', text1.includes('Philosophy Guild (Gahboom Hill)'));
    check('a route is shown from the other area', /^Next:/.test((await headline.textContent()) ?? ''), (await headline.textContent()) ?? '');
    await page.waitForTimeout(2000);
    check('nothing was sent to the game', typed.length === 0 && (await win.getByRole('button', { name: 'Stop', exact: true }).count()) === 0, typed.join(' '));
    await openMap();
    await page.waitForTimeout(2000);
    await page.screenshot({ path: path.join(OUT, 'phase-06_quest-destination.png') });
    await showcase(page, '03', 'quest-guidance', 'A quest master names a place and the route window opens with the way there; nothing walks');
    console.log('shot: phase-06_quest-destination.png');

    // 2: pq info, and an area the map writes with its article at the end
    await win.getByRole('button', { name: 'Clear' }).click();
    game.raw('You are on a quest to recover the fabled bright green emerald! \n\rLook in the general vicinity of Verminasia Bastille for Magical Remedial!\n\r');
    await page.waitForFunction(() => /Magical Remedial \(Verminasia Bastille\)/.test(document.querySelector('[role="dialog"][aria-label="Route"]')?.textContent ?? ''), null, { timeout: 30000 });
    await settled();
    check('the words pq info prints set it again', true, (await headline.textContent()) ?? '');

    // 3: an area the map does not have
    await win.getByRole('button', { name: 'Clear' }).click();
    game.raw(asked('The Western Trail', 'A field near a farmhouse at the cliffs of Clifton'));
    await page.waitForTimeout(3000);
    const said = (await terminal()).replace(/\u00a0/g, ' ');
    check('an unknown area is said in the terminal and no route is set', said.includes('is not on the map') && ((await headline.textContent()) ?? '').startsWith('No destination'));
    check('still nothing was sent to the game', typed.length === 0, typed.join(' '));
    await map.getByRole('button', { name: /^Close/ }).first().click();
    await page.screenshot({ path: path.join(OUT, 'phase-06_unknown-area.png') });

    // 4 (Phase 6b): a place far past the old search limit, loading only the areas on the way
    const areaReads = new Set();
    const questions = [];
    page.on('request', (req) => {
      const url = new URL(req.url());
      const area = url.pathname.match(/\/api\/world-map\/area\/([^/]+)$/);
      if (area) areaReads.add(area[1]);
      if (url.pathname.endsWith('/api/world-map/route-areas')) questions.push(url.search);
    });
    game.raw(asked1);
    await page.waitForFunction(() => /Algoron Threadworks\)/.test(document.querySelector('[role="dialog"][aria-label="Route"]')?.textContent ?? ''), null, { timeout: 30000 });
    await settled();
    const far = (await headline.textContent()) ?? '';
    check('a route is found to a place the search could not reach before', /^Next:.*82 steps left/.test(far), far);
    check('the site was asked which areas, and only the areas on the way were read', questions.length === 1 && areaReads.size <= 12, `${questions.length} question, ${areaReads.size} areas read`);
    check('still nothing was sent to the game (far route)', typed.length === 0, typed.join(' '));
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT, 'phase-06b_long-route.png') });
  },
  { headless: true },
);

const failedCount = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failedCount}/${results.length} checks passed`);
process.exit(failedCount === 0 ? 0 : 1);
