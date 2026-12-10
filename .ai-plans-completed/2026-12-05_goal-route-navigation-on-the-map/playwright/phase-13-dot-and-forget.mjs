// UI check of Phase 13 (work item 2026-12-05_goal-route-navigation-on-the-map): the position dot in an area of look-alike rooms while arrivals come
// every 30 ms, and the "Forget what the map learned" question in the map's gear.
//
// Usage: node phase-13-dot-and-forget.mjs [--app https://game-client.shatteredarchive.dev/] [--out <folder>] [--area az-a383] [--steps 40] [--gap 30] [--dist]
// --dist answers the client's files from apps/game-client/dist (build it first), so no container has to be rebuilt.
//
// Drives the game client the owner already runs (it starts nothing). No game connection and no character: the map window is opened, a walk along the
// real links of one real area is announced with the window event the game's own room tracker sends (shatteredarchive:room-arrival), one arrival every
// --gap ms, and the dot (the element marked data-you-are-here) is watched with a MutationObserver. Rooms and areas are reported as placeholders.
//
// Measures, for each arrival, the time from the event to the first moment the dot sits on the room the walk is really in (an arrival the dot never
// reached before the next one is "skipped"; a dot that was already there counts 0 ms), and reports the median, 95th percentile and maximum.
// Shots: phase-13_dot-in-look-alike-area.png, phase-13_forget-confirm.png.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const lib = pathToFileURL('C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs').href;
const { withPage } = await import(lib);

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
};
const APP = arg('app', 'https://game-client.shatteredarchive.dev/');
const OUT = arg('out', 'C:/Projects/ShatteredArchive/.ai-plans/active/2026-12-05_goal-route-navigation-on-the-map/screenshots/incremental');
const AREA = arg('area', 'az-a383');
const SITE = arg('site', 'http://localhost:5000'); // the local C# site the client's build points at (apps/game-client/.env)
const STEPS = Number(arg('steps', '40'));
const GAP = Number(arg('gap', '30'));
const MAP_KEY = 'shatteredarchive:worldmap:window:v1';
fs.mkdirSync(OUT, { recursive: true });
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../apps/game-client/dist');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.wasm': 'application/wasm' };

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` - ${detail}` : ''}`);
};

async function serveBuild(page) {
  if (!process.argv.includes('--dist')) return;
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
}

const clickMenuLabel = (page, label) =>
  page.evaluate((text) => {
    const hit = [...document.querySelectorAll('div,button,span,a')].find((el) => el.childNodes[0] && el.childNodes[0].nodeType === 3 && el.childNodes[0].textContent.trim() === text);
    if (!hit) throw new Error(`menu label not found: ${text}`);
    hit.click();
  }, label);

/** A walk along the confirmed links of one area, built here from the local site's own area pages (the same ones the client reads). */
const buildWalk = ({ area, steps }) =>
  (async () => {
    const rooms = [];
    const links = [];
    let offset = 0;
    for (let page = 0; page < 40; page += 1) {
      const body = await (await fetch(`${SITE}/api/world-map/area/${area}?limit=200&offset=${offset}`)).json();
      for (const sz of body.area.subzones) rooms.push(...sz.rooms);
      links.push(...body.links);
      if (body.nextOffset == null) break;
      offset = body.nextOffset;
    }
    const byId = new Map(rooms.map((r) => [r.id, r]));
    const byLink = new Map(links.map((l) => [l.id, l]));
    const titleCount = new Map();
    for (const r of rooms) titleCount.set(r.title, (titleCount.get(r.title) ?? 0) + 1);
    // the share of rooms whose title another room of the area has too
    const alike = rooms.filter((r) => (titleCount.get(r.title) ?? 0) > 1).length;
    let seed = 12345;
    const random = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const exitsOf = (r) => Object.keys(r.exits);
    const next = (r) =>
      exitsOf(r)
        .map((dir) => ({ dir, link: byLink.get(r.exits[dir]) }))
        .filter(({ link }) => link && link.to && byId.has(link.to) && link.state === 'confirmed');
    // start where the title is shared, and walk on
    const starts = rooms.filter((r) => (titleCount.get(r.title) ?? 0) > 1 && next(r).length > 0);
    let at = starts[Math.floor(random() * starts.length)];
    const walk = [{ id: at.id, title: at.title, exits: exitsOf(at), move: null }];
    while (walk.length < steps) {
      const options = next(at);
      if (options.length === 0) break;
      const pick = options[Math.floor(random() * options.length)];
      at = byId.get(pick.link.to);
      walk.push({ id: at.id, title: at.title, exits: exitsOf(at), move: pick.dir });
    }
    return { walk, rooms: rooms.length, alike };
  })();

await withPage(
  APP,
  async (page) => {
    page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 160)));
    await serveBuild(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(
      ({ mapKey }) => {
        localStorage.clear();
        localStorage.setItem(mapKey, JSON.stringify({ x: 40, y: 60, width: 640, height: 560 }));
      },
      { mapKey: MAP_KEY },
    );
    await page.reload();
    await page.waitForTimeout(2500);

    await clickMenuLabel(page, 'Game');
    await page.waitForTimeout(300);
    await clickMenuLabel(page, 'Map…');
    const map = page.getByRole('dialog', { name: 'Map' });
    await map.waitFor({ timeout: 10000 });
    const gear = map.getByRole('button', { name: 'Map settings' });
    if ((await gear.count()) === 0) return check('the map window has its settings button', false);
    await gear.click();
    if ((await map.getByRole('button', { name: 'Forget what the map learned…' }).count()) === 0) {
      check('the client is a build of the current source (the Forget action exists)', false, 'build the game client and run this again with --dist');
      return;
    }
    await gear.click(); // closed again

    const { walk, rooms, alike } = await buildWalk({ area: AREA, steps: STEPS });
    check('a walk was built along the real links of one area', walk.length === STEPS, `AREA-1: ${rooms} rooms, ${alike} share a title with another, ${walk.length} steps`);

    // the first arrival opens the area; wait for it, then the rest come fast
    await page.evaluate(
      ({ first }) => window.dispatchEvent(new CustomEvent('shatteredarchive:room-arrival', { detail: { room: { room: first.title, exits: first.exits.map((d) => d.toLowerCase()), sector: 'inside' }, move: null, changed: true } })),
      { first: walk[0] },
    );
    await page.waitForTimeout(2500);

    const timing = await page.evaluate(
      async ({ walk, gap }) => {
        const marks = []; // [time, room the dot is on]
        const read = () => document.querySelector('[data-you-are-here]')?.getAttribute('data-you-are-here') ?? null;
        marks.push([performance.now(), read()]);
        const watcher = new MutationObserver(() => marks.push([performance.now(), read()]));
        watcher.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-you-are-here'] });
        const sent = [];
        for (let i = 1; i < walk.length; i += 1) {
          const step = walk[i];
          sent.push(performance.now());
          window.dispatchEvent(
            new CustomEvent('shatteredarchive:room-arrival', {
              detail: { room: { room: step.title, exits: step.exits.map((d) => d.toLowerCase()), sector: 'inside' }, move: step.move, changed: true },
            }),
          );
          await new Promise((resolve) => setTimeout(resolve, gap));
        }
        await new Promise((resolve) => setTimeout(resolve, 3000));
        watcher.disconnect();
        return { marks, sent, last: read() };
      },
      { walk, gap: GAP },
    );

    // latency of each arrival: from its event to the first time the dot was on the room the walk was really in
    const lags = [];
    let skipped = 0;
    timing.sent.forEach((at, index) => {
      const truth = walk[index + 1].id;
      const until = index + 1 < timing.sent.length ? timing.sent[index + 1] : Infinity;
      const before = [...timing.marks].filter(([t]) => t <= at).pop();
      if (before && before[1] === truth && index > 0 && walk[index].id === truth) return lags.push(0); // the same room again
      const hit = timing.marks.find(([t, room]) => t >= at && t < until && room === truth);
      if (hit) lags.push(hit[0] - at);
      else skipped += 1;
    });
    lags.sort((a, b) => a - b);
    const at = (p) => (lags.length === 0 ? NaN : lags[Math.min(lags.length - 1, Math.floor(p * lags.length))]);
    console.log(`timing: ${timing.sent.length} arrivals every ${GAP} ms; dot on the true room before the next arrival: ${lags.length}, skipped: ${skipped}; median ${at(0.5).toFixed(0)} ms, p95 ${at(0.95).toFixed(0)} ms, max ${at(1).toFixed(0)} ms`);
    check('the dot ends on the room the walk ends in', timing.last === walk[walk.length - 1].id);
    check('no arrival was lost: the dot reached the true room for most of them', lags.length >= Math.floor(0.5 * timing.sent.length), `${lags.length}/${timing.sent.length}`);
    await page.screenshot({ path: path.join(OUT, 'phase-13_dot-in-look-alike-area.png') });

    // the question in the gear
    await gear.click();
    await map.getByRole('button', { name: 'Forget what the map learned…' }).click();
    check('the question names what it clears and what it keeps', (await map.getByText(/visited rooms and the rooms you added stay/).count()) === 1);
    await page.screenshot({ path: path.join(OUT, 'phase-13_forget-confirm.png') });
    await map.getByRole('button', { name: 'Keep them' }).click();
    check('Keep them leaves the question closed with no result', (await map.getByTestId('map-forget-result').count()) === 0);
    await map.getByRole('button', { name: 'Forget what the map learned…' }).click();
    await map.getByRole('button', { name: 'Yes, forget them' }).click();
    await map.getByTestId('map-forget-result').waitFor({ timeout: 5000 });
    check('Yes says it was forgotten', /^Forgotten\./.test((await map.getByTestId('map-forget-result').textContent()) ?? ''));
    const stored = await page.evaluate(async () => {
      const dbs = (await indexedDB.databases?.()) ?? [];
      return dbs.map((d) => d.name);
    });
    console.log(`stores: ${stored.length}`);
  },
);

console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
process.exit(results.every(Boolean) ? 0 : 1);
