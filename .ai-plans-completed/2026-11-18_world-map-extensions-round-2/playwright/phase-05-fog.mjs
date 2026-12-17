// Phase 5 live check on the Simulacrum (local dev stack only): fog of war with less sure visits, and the backup endpoint with them.
// A VISIBLE browser, the Copilot plan's test account and walker character. No credential or token is printed. Only the map window is shot.
//
//   node phase-05-fog.mjs
/* global window */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withPage } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import { clickMenuLabel } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/sa-login.mjs';
import { pilotLaunchOptions } from 'file:///C:/Projects/ShatteredArchive/.claude/skills/copilot-train/scripts/lib/headed.mjs';
import { enterSimulacrum, loadCharacter, SIM_SITE, GAME_CLIENT, SIM_HOST } from 'file:///C:/Projects/ShatteredArchive/.claude/skills/copilot-train/scripts/lib/simulacrum.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const copilot = path.resolve(here, '../../2026-11-05_copilot-ai-training-sibling-to-autopilot');
const shots = path.resolve(here, '../screenshots/incremental');
fs.mkdirSync(shots, { recursive: true });
const account = JSON.parse(fs.readFileSync(path.join(copilot, 'test-account.local.json'), 'utf8'));
const character = loadCharacter(path.join(copilot, 'simulacrum-walker.local.json'));
const SITE = 'http://localhost:5000';
console.log(`origins: ${SIM_SITE} ${GAME_CLIENT} ${SITE} game relay ${SIM_HOST}`);

/** Signs the game client in through the real popup; the sign-in page may already know the account from the Simulacrum site. */
async function signInClient(game) {
  await clickMenuLabel(game, 'File');
  await game.waitForTimeout(300);
  await clickMenuLabel(game, 'Account…');
  await game.waitForTimeout(1200);
  const dialog = game.getByRole('dialog').filter({ hasText: /Log in with|Log out|Sign out/ }).first();
  const login = dialog.getByRole('button', { name: /Log in with/ });
  if (await login.count()) {
    const [popup] = await Promise.all([game.waitForEvent('popup'), login.click()]);
    await popup.waitForLoadState('domcontentloaded').catch(() => {});
    const consent = popup.getByRole('button', { name: /^Continue as / });
    const name = popup.locator('input:not([type=password])').first();
    await consent.or(name).first().waitFor({ timeout: 15000 });
    if (await name.isVisible().catch(() => false)) {
      await name.fill(account.username);
      await popup.locator('input[type=password]').fill(account.password);
      await popup.getByRole('button', { name: 'Log in', exact: true }).click();
    }
    await consent.click({ timeout: 15000 });
    await popup.waitForEvent('close', { timeout: 20000 }).catch(() => {});
    await game.waitForTimeout(2000);
  }
  await game.keyboard.press('Escape');
}

await withPage(
  SIM_SITE,
  async (page) => {
    const { game, send } = await enterSimulacrum(page, { account, character, log: (t) => console.log(t) });
    await page.close();
    const errors = [];
    game.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
    await signInClient(game);
    const signedIn = await game.evaluate(() => Boolean(window.localStorage.getItem('shatteredArchive.auth.token')));
    console.log('signed in to the game client:', signedIn);

    // ── 5.6: the endpoint, with the page's own token, which never leaves the page ──
    const post = (world) =>
      game.evaluate(
        async ({ site, body }) => {
          const { token } = JSON.parse(window.localStorage.getItem('shatteredArchive.auth.token'));
          const r = await fetch(`${site}/api/user-content/map-visits/sync`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify(body),
          });
          const answer = await r.json().catch(() => null);
          const w = answer?.worlds?.sandbox;
          return {
            status: r.status,
            error: answer?.error,
            worldKeys: w && Object.keys(w),
            probe: w && { sure: w.visited?.['Phase5-Check'], tentative: w.tentative?.['Phase5-Check'] },
          };
        },
        { site: SITE, body: { version: 1, worlds: { sandbox: world } } },
      );
    console.log('POST with tentative ->', JSON.stringify(await post({ visited: { 'Phase5-Check': ['mr3001'] }, added: [], tentative: { 'Phase5-Check': { mr3005: 0.4, mr3001: 0.5 } } })));
    console.log('POST lower figure again ->', JSON.stringify(await post({ visited: {}, added: [], tentative: { 'Phase5-Check': { mr3005: 0.2 } } })));
    console.log('POST with a bad figure ->', JSON.stringify(await post({ visited: {}, added: [], tentative: { 'Phase5-Check': { mr3005: 2 } } })));

    // ── 5.7: fog on, after a walk that leaves the map unsure ──
    await game.evaluate(() => window.localStorage.setItem('shatteredarchive:worldmap:settings:v1', JSON.stringify({ floors: 'near', labels: true, fog: 'user', here: true })));
    const step = async (command) => {
      await send(command);
      await game.waitForTimeout(1600);
    };
    await step('stand');
    await step('recall');
    await game.locator('[class*="menuItem"]').filter({ hasText: /^Game/ }).first().click();
    await game.getByText('Map…', { exact: true }).click();
    const map = game.getByRole('dialog', { name: 'Map' });
    await map.waitFor();
    await game.waitForTimeout(2500);
    for (const c of ['s', 's', 'w', 'w']) await step(c);
    // a look-alike seen with no walk behind it: every room of that name is recorded as less sure
    await game.evaluate(() =>
      window.dispatchEvent(new CustomEvent('shatteredarchive:room-arrival', { detail: { room: { room: 'Wall Road', exits: ['north', 'south'] }, move: null, changed: true } })),
    );
    await game.waitForTimeout(2500);
    await map.getByRole('button', { name: /Fit/ }).first().click().catch(() => {});
    await game.waitForTimeout(800);
    const drawn = await map.evaluate((el) => {
      const tiles = [...el.querySelectorAll('polygon[data-room]')];
      const faint = tiles.filter((t) => t.hasAttribute('data-certainty'));
      return { rooms: tiles.length, faint: faint.length, opacities: [...new Set(faint.map((t) => t.getAttribute('opacity')))].slice(0, 8), status: el.querySelector('[role="status"]')?.textContent?.split('Map data')[0] };
    });
    console.log('fog:', JSON.stringify(drawn));
    await map.screenshot({ path: path.join(shots, 'phase-05_fog.png') });
    const keys = await game.evaluate(
      () =>
        new Promise((resolve) => {
          const o = window.indexedDB.open('shatteredarchive-worldmap-mine');
          o.onsuccess = () => {
            const t = o.result.transaction('kv').objectStore('kv').getAllKeys();
            t.onsuccess = () => resolve({ sure: t.result.filter((k) => String(k).startsWith('visit|')).length, less: t.result.filter((k) => String(k).startsWith('visitc|')).length });
          };
          o.onerror = () => resolve(null);
        }),
    );
    console.log('records in the browser:', JSON.stringify(keys));
    console.log('page errors:', errors.length ? errors : 'none');
    await game.evaluate(() => window.localStorage.removeItem('shatteredarchive:worldmap:settings:v1'));
    await step('recall');
    await step('quit');
  },
  pilotLaunchOptions([], process.env),
);
