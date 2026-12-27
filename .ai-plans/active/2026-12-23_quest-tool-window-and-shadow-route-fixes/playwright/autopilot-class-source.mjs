// UI check of Phase 4B (work item 2026-12-23_quest-tool-window-and-shadow-route-fixes): the Autopilot wizard's Combat step names where the class
// comes from, and says so when the game shows another class than the one the character chose.
//
// Usage: node autopilot-class-source.mjs
//
// Runs against the game client the owner's stack serves (nothing is started or stopped). The script is the game: a scripted stand-in on the
// websocket tells the client that an invented character "Testchar" is in the game. The character's profile (what the client last learned of
// them) is written into the page's storage between two page loads, the way the score sheet would have filled it. Nothing is typed into the game.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { withPage } = await import(pathToFileURL('C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs').href);

const here = path.dirname(fileURLToPath(import.meta.url));
const ITEM = path.resolve(here, '..');
const APP = 'https://game-client.shatteredarchive.dev/';
const OUT = path.join(ITEM, 'screenshots/incremental');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` - ${detail}` : ''}`);
};

await withPage(
  APP,
  async (page) => {
    const typed = [];
    let socket = null;
    page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 160)));
    await page.routeWebSocket('**/ws/game', (ws) => {
      socket = ws;
      ws.onMessage((message) => {
        const msg = JSON.parse(String(message));
        if (msg.type === 'data') typed.push(msg.data.trim());
      });
    });
    await page.context().grantPermissions(['local-network-access'], { origin: new URL(APP).origin });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForTimeout(2500);

    const label = (text) => page.locator(`xpath=//div[normalize-space(text())="${text}"]`).first();
    const connectAndLogin = async () => {
      await label('File').click();
      await label('Connect…').click();
      await page.getByPlaceholder('e.g. dsl-mud.org').fill('dsl-mud.standin.invalid');
      await page.getByPlaceholder('e.g. 4000').fill('4000');
      await page.getByRole('button', { name: /^Connect/ }).first().click();
      await page.waitForTimeout(1000);
      const closeConnect = page.getByRole('button', { name: 'Close', exact: true });
      if (await closeConnect.count()) await closeConnect.first().click().catch(() => {});
      socket?.send(JSON.stringify({ type: 'gmcp', data: `login_data ${JSON.stringify({ name: 'Testchar', level: 50 })}` }));
      await page.waitForTimeout(1200);
    };

    // pass 1: the character logs in, and the client keeps the level; that gives the key the profile is stored under
    await connectAndLogin();
    const key = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('character-profile-v1') ?? '{"characters":{}}').characters)[0] ?? null);
    check('the login level was kept under the character', key !== null && key.endsWith('::testchar'));

    // pass 2: the profile says Cleric was last known, and the character chose Mage for itself
    await page.evaluate((k) => {
      localStorage.setItem(
        'character-profile-v1',
        JSON.stringify({ characters: { [k]: { level: 50, className: 'Cleric', raceName: 'Dwarf', seenAt: 1, classSeenAt: 1 } } }),
      );
    }, key);
    await page.reload();
    await page.waitForTimeout(2500);
    await connectAndLogin();

    const wizard = page.getByRole('dialog', { name: 'Auto-leveling wizard' });
    const openCombat = async () => {
      await label('Game').click();
      await page.getByText('Autopilot…').first().click();
      await wizard.waitFor({ timeout: 10000 });
      // the first area offered, then on to the Combat step
      await page.waitForTimeout(2500);
      await wizard.getByRole('button', { name: /Ancient Forest/ }).first().click();
      await page.waitForTimeout(1500);
      for (let i = 0; i < 2; i++) {
        await wizard.getByRole('button', { name: /Next ▶/ }).click();
        await page.waitForTimeout(1500);
      }
      await wizard.getByLabel('Class').waitFor({ timeout: 10000 });
    };
    await openCombat();
    const text = async () => (await wizard.textContent()) ?? '';
    check('the class is the last known one', (await wizard.getByLabel('Class').inputValue()) === 'Cleric');
    check('the source is named next to the class', /Class from: last known\./.test(await text()), (await text()).slice(0, 200));
    await page.screenshot({ path: path.join(OUT, 'phase-4B_class-source.png') });

    // the character chooses another class: it is saved for the character and the game's class is named
    await wizard.getByLabel('Class').selectOption('Warrior');
    await page.waitForTimeout(1200);
    check('the pick is the character\'s choice', /Class from: your choice\./.test(await text()));
    check('the line says the game shows another class and the choice is kept', /The game shows you as a Cleric; your choice of Warrior is kept\./.test(await text()));
    await page.screenshot({ path: path.join(OUT, 'phase-4B_class-differs.png') });
    check('nothing was typed into the game', typed.length === 0, typed.join(' | '));
  },
  { headless: true },
);

console.log(`${results.filter(Boolean).length}/${results.length} checks passed`);
process.exitCode = results.every(Boolean) ? 0 : 1;
