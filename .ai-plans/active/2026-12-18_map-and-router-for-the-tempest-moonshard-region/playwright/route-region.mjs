// The route window over the Tempest region (Phase 7.3): a way to the Heart of the Shard (a typed step), the Eye of the Storm blocked by mazes with the
// option named, and the way once mazes are allowed (the step `enter tempest`). Read-only: no sign-in, no game connection.
//   node route-region.mjs <incremental folder> [--app https://game-client.shatteredarchive.dev/]
// Drives the game client the owner already runs; the files come from apps/game-client/dist (build it first), so nothing is started or rebuilt.
// A room is announced with the room tracker's own window event; "I am here" places the player; the destination is picked with Find a room > Go.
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
const SHOW = arg('showcase', '');
if (SHOW) fs.mkdirSync(SHOW, { recursive: true });
const APP = arg('app', 'https://game-client.shatteredarchive.dev/');
fs.mkdirSync(OUT, { recursive: true });
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../apps/game-client/dist');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.wasm': 'application/wasm' };
const MAP_KEY = 'shatteredarchive:worldmap:window:v1';
const ROUTE_KEY = 'shatteredarchive:routewindow:v1';
const checks = [];
const check = (name, ok, detail = '') => (checks.push(ok), console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` - ${detail}` : ''}`));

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
        localStorage.setItem(mapKey, JSON.stringify({ x: 40, y: 60, width: 640, height: 600 }));
        localStorage.setItem(routeKey, JSON.stringify({ x: 700, y: 60, width: 420, height: 640 }));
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

    const find = async (text) => {
      await map.getByRole('button', { name: 'Find a room' }).click();
      await map.getByRole('searchbox', { name: 'Find a room by name' }).fill(text);
      await page.waitForTimeout(1500);
    };

    // 1. stand in a Southern Foothills room: open its area, pick the room, announce it, "I am here"
    await find('Southern Foothills');
    await map.locator('button[class*="foundArea"]').first().waitFor({ timeout: 15000 });
    await map.locator('button[class*="foundArea"]').first().click();
    await page.waitForTimeout(1000);
    const ids = await picture.locator('[data-room]').evaluateAll((els) => els.map((e) => e.getAttribute('data-room')));
    check('the Southlands area opened with rooms', ids.length > 0, `${ids.length} rooms`);
    const start = ids.includes('az11765') ? 'az11765' : ids[0];
    await picture.locator(`[data-room="${start}"]`).dispatchEvent('click');
    const title = (((await map.getByRole('status').first().textContent()) ?? '').split(' · ')[0] ?? '').trim();
    await page.evaluate(
      (t) => window.dispatchEvent(new CustomEvent('shatteredarchive:room-arrival', { detail: { room: { room: t, exits: ['n'] }, move: null, changed: true } })),
      title,
    );
    await page.waitForTimeout(1500);
    await map.getByRole('button', { name: 'I am here' }).click();
    await page.waitForTimeout(800);

    await map.getByRole('button', { name: 'Route', exact: true }).click();
    const win = page.getByRole('dialog', { name: 'Route' });
    await win.waitFor({ timeout: 5000 });
    const headline = win.getByTestId('route-headline');

    const settled = async () => {
      await headline.waitFor({ timeout: 20000 });
      await page.waitForFunction(() => !/Finding the way/.test(document.querySelector('[data-testid="route-headline"]')?.textContent ?? ''), null, { timeout: 40000 });
      await page.waitForTimeout(500);
    };
    const goTo = async (text) => {
      await find(text);
      await map.getByRole('button', { name: /^Go/ }).first().click();
      await settled();
    };
    const steps = async () => {
      const unfold = win.getByRole('button', { name: /Steps/ });
      if ((await win.getByRole('list', { name: 'Steps' }).count()) === 0 && (await unfold.count()) > 0) await unfold.first().click();
      return win.getByRole('list', { name: 'Steps' }).getByRole('listitem').allTextContents();
    };

    // 2. the Heart of the Shard: a way with a typed step
    await goTo('The Heart of the Shard');
    const h1 = (await headline.textContent()) ?? '';
    console.log('INFO  heart headline:', h1);
    const heartSteps = await steps();
    check('a way to the Heart of the Shard is given', /^Next:/.test(h1));
    check('its steps include the typed step, worded as not confirmed', heartSteps.some((s) => /^enter crack/.test(s) && /has worked before, not confirmed/.test(s)), heartSteps.filter((s) => /enter/.test(s)).join(' | '));
    await page.screenshot({ path: path.join(OUT, 'phase-07_route-region.png') });
    await win.getByRole('button', { name: 'Clear' }).click();

    // 3. the Eye of the Storm with mazes avoided (the default): the answer names mazes
    await goTo('The Eye of the Storm');
    const h2 = ((await win.textContent()) ?? '').replace(/\s+/g, ' ');
    console.log('INFO  eye answer:', h2.slice(0, 400));
    check('with mazes avoided the answer names mazes as what is in the way', /maze/i.test(h2));
    await page.screenshot({ path: path.join(OUT, 'phase-07_route-eye-blocked.png') });

    // 4. allow mazes: a way with `enter tempest`
    const allow = win.getByRole('button', { name: /Allow/ });
    check('an Allow button is offered', (await allow.count()) > 0);
    if ((await allow.count()) > 0) {
      await allow.first().click();
      await settled();
      const h3 = (await headline.textContent()) ?? '';
      console.log('INFO  eye headline after Allow:', h3);
      const eyeSteps = await steps();
      check('a way to the Eye of the Storm is given once mazes are allowed', /^Next:/.test(h3));
      check('its steps include `enter tempest` worded as not confirmed', eyeSteps.some((s) => /^enter tempest/.test(s) && /not confirmed/.test(s)), eyeSteps.filter((s) => /enter/.test(s)).join(' | '));
      await page.screenshot({ path: path.join(OUT, 'phase-07_route-tempest.png') });
      if (SHOW) {
        const saved = await saveShowcase(page, 'tempest-region', '02-route-into-tempest', {
          description: 'The route window with mazes allowed: the way from the Southern Foothills into the Tempest, the typed step enter tempest worded as not yet confirmed, and the altar chain up to the Eye of the Storm.',
        });
        fs.copyFileSync(typeof saved === 'string' ? saved : saved.path, path.join(SHOW, 'showcase_02_route-into-tempest.png'));
      }
    }
    check('no page errors', errors.length === 0, errors.join(' | '));
  },
  { headless: true },
);
console.log(checks.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
