// UI check of Walk (work item 2026-12-05_goal-route-navigation-on-the-map, Phase 5).
//
// Usage: pnpm --filter @shatteredarchive/game-client build   (first: the script serves apps/game-client/dist)
//        node route-guide-walk.mjs [--area-text road]
//
// Nothing is started and no game is contacted. The browser asks the local client address for its files and the script answers them from the build of the
// current source; it also answers the game websocket itself: a scripted "game" that, for each direction the client sends, sends back the room that the
// published map says that exit leads to. The map itself is read from the local site as usual. No account or character is used.
//
// Proves: Walk is greyed out with the reason while not connected; one press walks the route one move per arrival to the destination; Stop ends a walk and
// nothing more is sent; the typed emergency stop ends a walk; a failed move ends it with the game's own line; closing the route window ends it.
// Shots: phase-05_walk-blocked.png, phase-05_walking[-<theme>].png, phase-05_stopped.png, phase-05_walking-small.png.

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
const TEXT = arg('area-text', 'road');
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

async function run({ theme, small }) {
  const suffix = `${theme ? `-${theme}` : ''}${small ? '-small' : ''}`;
  await withPage(
    APP,
    async (page) => {
      const game = standIn();
      page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 160)));
      page.on('response', async (res) => {
        if (!/\/api\/world-map\/area\//.test(res.url()) || !res.ok()) return;
        game.learn(await res.json().catch(() => ({})));
      });
      await page.routeWebSocket('**/ws/game', (ws) => {
        game.socket = ws;
        ws.onMessage((message) => {
          const msg = JSON.parse(String(message));
          if (msg.type === 'data') game.command(msg.data);
        });
      });
      await page.route(`${APP}**`, async (route) => {
        const { pathname } = new URL(route.request().url());
        const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
        const file = path.join(DIST, rel);
        if (!file.startsWith(DIST) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.continue();
        await route.fulfill({ body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] ?? 'application/octet-stream' });
      });
      // files answered by the script make the page's address "unknown" to the browser, which then refuses it the local site without this
      await page.context().grantPermissions(['local-network-access'], { origin: new URL(APP).origin });
      // a build with a wrong site address must never reach production from a test
      await page.route('https://shatteredarchive.com/**', (route) => {
        check('no request to the production site', false, new URL(route.request().url()).pathname);
        return route.abort();
      });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.evaluate(
        ({ themeKey, theme, small }) => {
          localStorage.clear();
          if (theme) localStorage.setItem(themeKey, theme);
          localStorage.setItem('shatteredarchive:worldmap:window:v1', JSON.stringify({ x: 40, y: 60, width: 560, height: 520 }));
          localStorage.setItem('shatteredarchive:routewindow:v1', JSON.stringify(small ? { x: 640, y: 80, width: 220, height: 100 } : { x: 640, y: 80, width: 340, height: 230 }));
        },
        { themeKey: THEME_KEY, theme, small },
      );
      await page.reload();
      await page.waitForTimeout(2500);

      const label = (text) => page.locator(`xpath=//div[normalize-space(text())="${text}"]`).first();
      await label('Game').click();
      await label('Map…').click();
      const map = page.getByRole('dialog', { name: 'Map' });
      await map.waitFor({ timeout: 10000 });
      await map.getByRole('button', { name: 'Find a room' }).click();
      await map.getByRole('searchbox', { name: 'Find a room by name' }).fill(TEXT);
      await map.locator('button[class*="foundArea"]').first().click({ timeout: 15000 });
      await page.waitForTimeout(1000);
      const picture = map.getByTestId('world-map-picture');
      const ids = await picture.locator('[data-room]').evaluateAll((els) => els.map((e) => e.getAttribute('data-room')));
      const click = (id) => picture.locator(`[data-room="${id}"]`).dispatchEvent('click');
      const start = ids[0];

      // place the player: the room tracker's own window event, then "I am here"
      const placeByHand = async (id) => {
        await click(id);
        const title = (((await map.getByRole('status').first().textContent()) ?? '').split(' · ')[0] ?? '').trim();
        await page.evaluate(
          (t) => window.dispatchEvent(new CustomEvent('shatteredarchive:room-arrival', { detail: { room: { room: t, exits: ['n'] }, move: null, changed: true } })),
          title,
        );
        await page.waitForTimeout(1200);
        await map.getByRole('button', { name: 'I am here' }).click();
        await page.waitForTimeout(800);
      };
      await placeByHand(start);

      await map.getByRole('button', { name: 'Route', exact: true }).click();
      const win = page.getByRole('dialog', { name: 'Route' });
      await win.waitFor();
      const headline = win.getByTestId('route-headline');
      const walkButton = win.getByRole('button', { name: 'Walk', exact: true });
      const stopButton = win.getByRole('button', { name: 'Stop', exact: true });
      const walkLine = win.getByTestId('walk-line');
      const stepsLeft = async () => Number((((await headline.textContent()) ?? '').match(/(\d+) steps? left/) ?? [])[1] ?? 0);

      // a destination at least four moves away
      let goal = null;
      for (const id of ids.slice(1).reverse().slice(0, 25)) {
        await click(id);
        await win.getByRole('button', { name: 'Route', exact: true }).click();
        await headline.waitFor({ timeout: 15000 });
        await page.waitForFunction(() => !/Finding the way/.test(document.querySelector('[data-testid="route-headline"]')?.textContent ?? ''), null, { timeout: 30000 });
        if (/^Next:/.test((await headline.textContent()) ?? '') && (await stepsLeft()) >= 4) {
          goal = id;
          break;
        }
        await win.getByRole('button', { name: 'Clear' }).click();
      }
      check('a route of four moves or more was found', goal !== null);
      if (goal === null) return;
      const total = await stepsLeft();

      check('Walk is greyed out while not connected', await walkButton.isDisabled());
      const why = small ? await walkButton.getAttribute('title') : await walkLine.textContent();
      check('the window says why', (why ?? '').includes('Connect and enter the game to walk.'));
      if (!theme && !small) await page.screenshot({ path: path.join(OUT, 'phase-05_walk-blocked.png') });

      // connect to the scripted game, which shows the room the player was placed in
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
      // connecting starts the map's position afresh: say where we are if it is not certain
      if (await walkButton.isDisabled()) {
        await click(start);
        const sayHere = map.getByRole('button', { name: 'I am here' });
        if (await sayHere.count()) await sayHere.click();
        await page.waitForTimeout(1500);
      }
      check('Walk is offered once connected', await walkButton.isEnabled(), ((await walkLine.count()) ? await walkLine.textContent() : '') ?? '');

      // 1: walk all the way
      game.sent.length = 0;
      await walkButton.click();
      await page.waitForTimeout(250);
      check('one move is sent and no more until the character arrives', game.sent.length === 1, game.sent.join(' '));
      if (small) check('the smallest window shows Stop and keeps its room for the next step', (await stopButton.count()) === 1 && (await walkLine.count()) === 0);
      else check('the window says it is walking, with Stop', (await stopButton.count()) === 1 && ((await walkLine.textContent()) ?? '').startsWith('Walking'));
      const stays = await stopButton.evaluate((el) => {
        const b = el.getBoundingClientRect();
        const w = el.closest('[role="dialog"]').getBoundingClientRect();
        return { button: Math.round(b.bottom), window: Math.round(w.bottom) };
      });
      check('the whole Stop button is inside the window (C22)', stays.button <= stays.window, JSON.stringify(stays));
      const seen = await headline.evaluate((el) => {
        const h = el.getBoundingClientRect();
        const body = el.closest('[class*="_body_"]')?.parentElement ?? el.parentElement;
        const footer = el.closest('[role="dialog"]').querySelector('[class*="footer"]').getBoundingClientRect();
        return { top: Math.round(h.top), line: Math.round(h.top + parseFloat(getComputedStyle(el).lineHeight || '16')), footer: Math.round(footer.top), body: !!body };
      });
      check('the first line of the next step is visible', seen.line <= seen.footer, JSON.stringify(seen));
      await page.screenshot({ path: path.join(OUT, `phase-05_walking${suffix}.png`) });
      console.log('shot:', `phase-05_walking${suffix}.png`);
      if (!theme && !small) await showcase(page, '05', 'walking', 'Walk is moving the character along the route one room at a time, with Stop in reach');
      await page.waitForFunction(() => /^(Arrived|Walk stopped)/.test(document.querySelector('[data-testid="walk-line"]')?.textContent ?? ''), null, { timeout: 60000 });
      if (small) await page.screenshot({ path: path.join(OUT, 'phase-05_arrived-small.png') });
      const ended = (await walkLine.textContent()) ?? '';
      check('the walk reaches the destination, one move per room', /^Arrived at /.test(ended) && game.at === goal && game.sent.length === total, `${game.sent.length} moves of ${total}, ${ended.startsWith('Arrived') ? 'arrived' : ended}`);

      // walking back and forth: each further check starts again from the first room
      const again = async () => {
        game.delay = 700;
        game.fail = false;
        game.show(start);
        await page.waitForTimeout(1500);
        if ((await win.getByRole('button', { name: 'Clear' }).count()) > 0) await win.getByRole('button', { name: 'Clear' }).click();
        // a click on the room already selected deselects it, so click again when Route has nothing to go to
        const routeButton = win.getByRole('button', { name: 'Route', exact: true });
        await click(goal);
        await page.waitForTimeout(300);
        if (await routeButton.isDisabled()) await click(goal);
        await routeButton.click();
        await page.waitForFunction(() => /^Next:/.test(document.querySelector('[data-testid="route-headline"]')?.textContent ?? ''), null, { timeout: 30000 });
        await page.waitForFunction(() => ![...document.querySelectorAll('[role="dialog"][aria-label="Route"] button')].find((b) => b.textContent === 'Walk')?.disabled, null, { timeout: 15000 });
        game.sent.length = 0;
        await walkButton.click();
        await page.waitForTimeout(200);
      };

      // 2: Stop
      await again();
      await stopButton.click();
      const atStop = game.sent.length;
      await page.waitForTimeout(3000);
      check('Stop ends the walk and nothing more is sent', game.sent.length === atStop && ((await walkLine.textContent()) ?? '') === 'Walk stopped.', `${atStop} sent`);
      if (!theme && !small) await page.screenshot({ path: path.join(OUT, 'phase-05_stopped.png') });

      if (!theme && !small) {
        // 3: the typed emergency stop
        await again();
        const input = page.locator('textarea, input[type="text"]').last();
        await input.click();
        await input.fill('~~');
        await input.press('Enter');
        const atEmergency = game.sent.length;
        await page.waitForTimeout(3000);
        check('the typed emergency stop ends the walk', game.sent.length === atEmergency && (await stopButton.count()) === 0, `${atEmergency} sent`);

        // 4: a failed move
        await again();
        game.fail = true;
        await page.waitForFunction(() => /^Walk stopped/.test(document.querySelector('[data-testid="walk-line"]')?.textContent ?? ''), null, { timeout: 30000 });
        const failed = (await walkLine.textContent()) ?? '';
        check('a failed move ends the walk with the game’s own line', failed.includes('You are too exhausted.'), failed);

        // 5: closing the route window
        await again();
        await win.getByRole('button', { name: 'Close the route window' }).click();
        const atClose = game.sent.length;
        await page.waitForTimeout(3000);
        check('closing the route window ends the walk', game.sent.length === atClose, `${atClose} sent`);
      }
    },
    { headless: true },
  );
}

await run({ theme: null, small: false });
await run({ theme: 'slate-amber', small: false });
await run({ theme: null, small: true });

const failedCount = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failedCount}/${results.length} checks passed`);
process.exit(failedCount === 0 ? 0 : 1);
