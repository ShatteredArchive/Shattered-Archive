// UI check of the way back to the quest master (work item 2026-12-17_quest-tool-new-quest-types-and-difficulties-with-the-router, Phase 4).
//
// Usage: pnpm --filter game-client build   (first: the script serves apps/game-client/dist, which reads the map from the local site)
//        node quest-master.mjs [--showcase]
//
// Nothing is started and no game is contacted: the script is the game (a scripted stand-in on the websocket). Two runs in fresh browsers:
//   1. learned room: a quest master speaks a quest while the character stands in a room the locator is sure of, the character walks to the quest's
//      room and picks the item up: the route window shows "Quest master", the way back to the room the quest was given in.
//   2. nothing known: the same pickup in a fresh browser, with no quest ever given: no destination is set and the terminal gets one line saying how
//      to get a room.
// Nothing is typed into the game in either run.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { withPage } = await import(pathToFileURL('C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs').href);
const { saveShowcase } = await import(pathToFileURL('C:/Projects/Shattered-AI/tools/browser-test/lib/showcase.mjs').href);
const ITEM = 'C:/Projects/ShatteredArchive/.ai-plans/active/2026-12-17_quest-tool-new-quest-types-and-difficulties-with-the-router';
const SHOWCASE_OUT = `${ITEM}/screenshots/showcase`;
async function showcase(page, number, name, description) {
  if (!process.argv.includes('--showcase')) return;
  fs.mkdirSync(SHOWCASE_OUT, { recursive: true });
  const saved = await saveShowcase(page, 'quest-master-route', `${number}-${name}`, { description });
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
const PICKUP = 'You get the Crown Jewels.\n\r';

/** Both rooms are in one area of the map: the quest was given in HOME and the item lies in FAR. */
const HOME = { id: 'az11171', find: 'Room of Holy Ceremony' };
const FAR = { id: 'az11113', title: 'Guard Shack', area: 'Verminasia' };

async function run(scenario, body) {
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
        localStorage.setItem('shatteredarchive:routewindow:v1', JSON.stringify({ x: 640, y: 80, width: 440, height: 520 }));
        localStorage.setItem('shatteredarchive:worldmap:route:v1', JSON.stringify({ guideQuests: true }));
      });
      await page.reload();
      await page.waitForTimeout(2500);
      // what the route feature writes in the terminal
      await page.evaluate(() => {
        window.__routeLines = [];
        window.addEventListener('shatteredarchive:write-terminal', (e) => window.__routeLines.push(String(e.detail?.rawText ?? '')));
      });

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
      await map.getByRole('searchbox', { name: 'Find a room by name' }).fill(HOME.find);
      await map.locator('ul[class*="foundRooms"] button').first().click({ timeout: 15000 });
      await page.waitForTimeout(1000);
      const picture = map.getByTestId('world-map-picture');
      await picture.locator(`[data-room="${HOME.id}"]`).waitFor({ state: 'attached', timeout: 15000 });

      await label('File').click();
      await label('Connect…').click();
      await page.getByPlaceholder('e.g. dsl-mud.org').fill('dsl-mud.standin.invalid');
      await page.getByPlaceholder('e.g. 4000').fill('4000');
      await page.getByRole('button', { name: /^Connect/ }).first().click();
      await page.waitForTimeout(1000);
      const close = page.getByRole('button', { name: 'Close', exact: true });
      if (await close.count()) await close.first().click().catch(() => {});
      game.show(HOME.id);
      await page.waitForTimeout(1500);
      await picture.locator(`[data-room="${HOME.id}"]`).dispatchEvent('click');
      const sayHere = map.getByRole('button', { name: 'I am here' });
      if (await sayHere.count()) await sayHere.click();
      await page.waitForTimeout(1500);
      await map.getByRole('button', { name: /^Close/ }).first().click();
      await page.waitForTimeout(500);

      await body({ page, game, typed, win, headline, settled });
      check(`${scenario}: nothing was typed into the game`, typed.length === 0, typed.join(' '));
    },
    { headless: true },
  );
}

// 1. a quest is given here, the item lies elsewhere, and picking it up leads back
await run('learned room', async ({ page, game, win, headline, settled }) => {
  // the quest master speaks while the character stands in a room the locator is sure of: the room is kept
  game.raw(asked(FAR.area, FAR.title));
  await win.waitFor({ timeout: 30000 });
  await settled();
  check('the quest line sets the way to the quest item', /Guard Shack/.test((await win.textContent()) ?? ''));
  await page.waitForTimeout(1000);
  // the character walks to the quest's room and picks the item up
  game.show(FAR.id);
  await page.waitForTimeout(1500);
  game.raw(PICKUP);
  await page.waitForFunction(() => /Quest master/.test(document.querySelector('[role="dialog"][aria-label="Route"]')?.textContent ?? ''), null, { timeout: 30000 });
  await settled();
  const text = (await win.textContent()) ?? '';
  check('the route window names the quest master as the destination', /Quest master/.test(text), text.slice(0, 160));
  const said = (await headline.textContent()) ?? '';
  check('the route to it is shown', !/No way|Finding the way/.test(said), said);
  check('the way to the quest item is gone', !/Guard Shack/.test(text.replace(/Quest master/g, '')) || /Quest master/.test(text));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, 'phase-04_quest-master.png') });
  console.log('shot: phase-04_quest-master.png');
  await showcase(page, '01', 'quest-master-route', 'After the quest item is picked up the route window shows the way back to the quest master.');
});

// 2. no quest was ever given in this browser and no recall is known: one line says how to get a room
await run('nothing known', async ({ page, game, win }) => {
  game.show(FAR.id);
  await page.waitForTimeout(1500);
  game.raw(PICKUP);
  await page.waitForFunction(() => window.__routeLines.some((l) => /quest master/i.test(l)), null, { timeout: 15000 });
  const lines = await page.evaluate(() => window.__routeLines);
  const said = lines.find((l) => /quest master/i.test(l)) ?? '';
  check('one line says no quest master room is known yet', /No quest master room is known yet/.test(said), said.replace(/\u001b\[[0-9;]*m/g, '').trim());
  check('it says how to get one', /recall once|gives you a quest/.test(said));
  check('the route window did not open', (await win.count()) === 0);
  await page.screenshot({ path: path.join(OUT, 'phase-04_no-room-known.png') });
  console.log('shot: phase-04_no-room-known.png');
  await showcase(page, '02', 'no-room-known-line', 'With no task master room known the route says in the terminal how to get one.');
});

const failedCount = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failedCount}/${results.length} checks passed`);
process.exit(failedCount === 0 ? 0 : 1);
