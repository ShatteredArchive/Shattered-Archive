// UI check of the Quest window (work item 2026-12-23_quest-tool-window-and-shadow-route-fixes, Phases 5 and 6).
//
// Usage: node quest-window.mjs [--showcase]
//
// Runs against the game client the owner's stack serves (nothing is started or stopped). The script is the game: a scripted stand-in on the
// websocket tells the client that an invented character "Testchar" is in the game. Nothing is typed into the game unless a step presses Start,
// and that run is listed in the output.
//
// Checks: the menu item Game > Quest… opens the window; the header names the character and the home; the Run tab; the scope switch
// (My defaults / the character) on a settings tab; one edit per scope reaches the right layer; a small window still shows the tabs and the buttons.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { withPage } = await import(pathToFileURL('C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs').href);
const { saveShowcase } = await import(pathToFileURL('C:/Projects/Shattered-AI/tools/browser-test/lib/showcase.mjs').href);

const here = path.dirname(fileURLToPath(import.meta.url));
const ITEM = path.resolve(here, '..');
const APP = 'https://game-client.shatteredarchive.dev/';
const OUT = path.join(ITEM, 'screenshots/incremental');
const SHOWCASE_OUT = path.join(ITEM, 'screenshots/showcase');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` - ${detail}` : ''}`);
};
async function showcase(page, number, name, description) {
  if (!process.argv.includes('--showcase')) return;
  fs.mkdirSync(SHOWCASE_OUT, { recursive: true });
  const saved = await saveShowcase(page, 'quest-tool-window', `${number}-${name}`, { description });
  fs.copyFileSync(saved, path.join(SHOWCASE_OUT, `showcase_${number}_${name}.png`));
  console.log('showcase:', `showcase_${number}_${name}.png`);
}

await withPage(
  APP,
  async (page) => {
    const typed = [];
    let socket = null;
    page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 160)));
    await page.route('https://shatteredarchive.com/**', (route) => {
      check('no request to the production site', false, new URL(route.request().url()).pathname);
      return route.abort();
    });
    await page.routeWebSocket('**/ws/game', (ws) => {
      socket = ws;
      ws.onMessage((message) => {
        const msg = JSON.parse(String(message));
        if (msg.type === 'data') typed.push(msg.data.trim());
      });
    });
    await page.context().grantPermissions(['local-network-access'], { origin: new URL(APP).origin });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      localStorage.clear();
      // a default home for the user, so the header can name one; nothing else is set
      localStorage.setItem('questing-user-v1', JSON.stringify({ homeLocation: 'shadow' }));
    });
    await page.reload();
    await page.waitForTimeout(2500);

    const label = (text) => page.locator(`xpath=//div[normalize-space(text())="${text}"]`).first();
    await label('File').click();
    await label('Connect…').click();
    await page.getByPlaceholder('e.g. dsl-mud.org').fill('dsl-mud.standin.invalid');
    await page.getByPlaceholder('e.g. 4000').fill('4000');
    await page.getByRole('button', { name: /^Connect/ }).first().click();
    await page.waitForTimeout(1000);
    const closeConnect = page.getByRole('button', { name: 'Close', exact: true });
    if (await closeConnect.count()) await closeConnect.first().click().catch(() => {});

    const win = page.getByRole('dialog', { name: 'Quest' });
    const openWindow = async () => {
      await label('Game').click();
      await label('Quest…').click();
      await win.waitFor({ timeout: 10000 });
    };

    // 1. no character in the game yet: the window opens, says so, and Start is off
    await openWindow();
    check('the Quest… item opens the window', await win.isVisible());
    check('no character: Start is disabled with its reason', (await win.getByRole('button', { name: 'Start' }).isDisabled()) && /Log a character in/.test((await win.textContent()) ?? ''));
    await page.screenshot({ path: path.join(OUT, 'phase-05_no-character.png') });
    await win.getByRole('button', { name: 'Close' }).click();

    // 2. a character logs in
    socket?.send(JSON.stringify({ type: 'gmcp', data: `login_data ${JSON.stringify({ name: 'Testchar', level: 50 })}` }));
    await page.waitForTimeout(1200);
    await openWindow();
    const text = async () => (await win.textContent()) ?? '';
    check('the header names the character', /Character:\s*Testchar/.test(await text()), (await text()).slice(0, 120));
    check('the header says what was seen of the character: its level', /Seen:\s*level 50/.test(await text()), (await text()).slice(0, 160));
    check('the header names the home and where it came from', /Shadow \(your default home\)/.test(await text()));
    check('Start is enabled with a character and a home', await win.getByRole('button', { name: 'Start' }).isEnabled());
    check('the Run tab is open and selected', (await win.getByRole('tab', { name: 'Run' }).getAttribute('aria-selected')) === 'true');
    check('the Run tab shows the next quest as unknown', /Next quest\s*unknown/.test(await text()));
    await page.screenshot({ path: path.join(OUT, 'phase-05_run-tab.png') });
    await showcase(page, '01', 'run-tab', 'The Quest window opened from the Game menu: the header with the character, the home and its source, Start and Stop, and the Run tab.');

    // 3. the settings tabs and the scope switch
    for (const [tab, field] of [['Quests', 'Quest difficulty'], ['Routes', 'Home location'], ['Shopping', 'Gem pouch'], ['Safety', 'Refresh command']]) {
      await win.getByRole('tab', { name: tab }).click();
      check(`the ${tab} tab shows its settings`, (await win.getByLabel(field, { exact: true }).count()) > 0);
      await page.screenshot({ path: path.join(OUT, `phase-06_${tab.toLowerCase()}.png`) });
    }
    await win.getByRole('tab', { name: 'Quests' }).click();
    check('the Quests tab offers walking quests by the map', (await win.getByLabel('Walk quests by the map', { exact: true }).count()) > 0);
    await win.getByRole('tab', { name: 'Routes' }).click();
    check('the Routes tab has the route check', /Check|check/.test(await text()));
    check('the Routes tab has the room for each step', (await win.getByLabel('The room for each step', { exact: true }).count()) > 0);
    await showcase(page, '04', 'routes-tab', 'The Routes tab: the home, the shortcut and return settings, and the check that walks the home\'s routes over the map.');
    await win.getByRole('tab', { name: 'Shopping' }).click();
    check('the Shopping tab says the way to the gem store is known', /Gem store for Shadow/.test(await text()));
    const scope = win.getByLabel('Editing scope', { exact: true });
    check('the scope switch starts on the character', (await scope.inputValue()) === 'character');
    await win.getByLabel('Gem pouch', { exact: true }).fill('red pouch');
    const stored = await page.evaluate(() => ({
      user: localStorage.getItem('questing-user-v1'),
      chars: Object.keys(localStorage).filter((k) => k.startsWith('questing-char-v1:')),
    }));
    check('an edit under the character is stored for the character only', stored.chars.length === 1 && !/gemPouch/.test(stored.user ?? ''));
    check('the field says it is this character\'s own', /this character/.test(await text()));
    await page.screenshot({ path: path.join(OUT, 'phase-06_scope-switch.png') });
    await showcase(page, '02', 'shopping-tab', 'The Shopping tab editing one character: each field says where its value comes from and can give it back.');
    await scope.selectOption('user');
    await win.getByLabel('Gem pouch', { exact: true }).fill('shared pouch');
    check('under My defaults the edit reaches the user layer', /shared pouch/.test((await page.evaluate(() => localStorage.getItem('questing-user-v1'))) ?? ''));
    check('and says the character keeps its own value', /Testchar keeps its own value/.test(await text()));
    await showcase(page, '03', 'scope-switch', 'My defaults edited while the character keeps its own value for the same setting.');

    // 3b. Phase 13: owner feedback after the first test
    // the window is not modal: nothing covers the page beside it, and the game input stays reachable
    const beside = await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"][aria-label="Quest"]');
      const box = dialog?.getBoundingClientRect();
      const el = document.elementFromPoint(6, Math.round(window.innerHeight / 2));
      const rect = el?.getBoundingClientRect();
      return {
        small: !!box && box.width < window.innerWidth - 40,
        outsideDialog: !!el && !dialog?.contains(el),
        notFullScreen: !!rect && rect.width < window.innerWidth - 20,
      };
    });
    check('the Quest window is a floating window: it does not cover the page', beside.small && beside.outsideDialog && beside.notFullScreen, JSON.stringify(beside));
    // short descriptions, the (i) opens the longer help
    await win.getByRole('tab', { name: 'Quests' }).click();
    const helpButtons = win.getByRole('button', { name: /^Help: / });
    check('each setting has an (i) help button', (await helpButtons.count()) >= 4, String(await helpButtons.count()));
    await helpButtons.first().click();
    check('the (i) shows the help note', (await win.getByRole('note').count()) === 1);
    check('Wait out the backoff is on by default', await win.getByLabel('Wait out the backoff', { exact: true }).isChecked());
    check('the avoid-areas list is out of sight until pulled down', (await win.getByLabel('Filter areas', { exact: true }).count()) === 0);
    await win.getByRole('button', { name: /^Pick areas/ }).click();
    check('the avoid-areas pull-down holds a filter and the list', (await win.getByLabel('Filter areas', { exact: true }).count()) === 1);
    await win.getByRole('region', { name: /picker$/ }).evaluate((el) => el.scrollIntoView({ block: 'end' }));
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, 'phase-13_areas-pulled-down.png') });
    await showcase(page, '07', 'areas-pulled-down', 'The areas to avoid pulled down from its button: a filter box and the map\'s continents, areas and subzones to tick.');
    await win.getByRole('button', { name: /^Pick areas/ }).click();
    await page.screenshot({ path: path.join(OUT, 'phase-13_quests-tab.png') });
    await showcase(page, '05', 'quests-tab', 'The Quests tab: short descriptions with an (i) for the help, the areas to avoid as a filterable list by continent and area, and the backoff wait on by default.');
    await win.getByRole('tab', { name: 'Safety' }).click();
    check('the travel spells are a list with an Add a command box', (await win.getByLabel('Add a command', { exact: true }).count()) === 1 && (await win.getByLabel('Filter abilities', { exact: true }).count()) === 0);
    await win.getByRole('button', { name: /^Pick abilities/ }).click();
    check('the ability pull-down holds a filter and the class abilities', (await win.getByLabel('Filter abilities', { exact: true }).count()) === 1);
    await win.getByRole('region', { name: /picker$/ }).evaluate((el) => el.scrollIntoView({ block: 'end' }));
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, 'phase-13_abilities-pulled-down.png') });
    await showcase(page, '08', 'abilities-pulled-down', 'The travel spells: abilities of the race and class pulled down from a button, the commands in use listed below it.');
    await win.getByRole('button', { name: /^Pick abilities/ }).click();
    check('the default travel commands are listed as commands', (await win.getByLabel('Command 1', { exact: true }).inputValue()) === 'c fly', await win.getByLabel('Command 1', { exact: true }).inputValue());
    await page.screenshot({ path: path.join(OUT, 'phase-13_safety-tab.png') });
    await showcase(page, '06', 'safety-tab', 'The Safety tab: travel spells as the commands sent, a checklist of the abilities of the character\'s race and class, and a box to add or edit a command.');
    await win.getByRole('tab', { name: 'Routes' }).click();
    check('the Routes tab names the task master to the gem store route', /Task master to the gem store/.test(await text()));

    // 4. a small window
    await page.setViewportSize({ width: 560, height: 520 });
    await page.waitForTimeout(500);
    check('at a small size the tabs and Start stay on screen', (await win.getByRole('tab', { name: 'Stats' }).isVisible()) && (await win.getByRole('button', { name: 'Start' }).isVisible()));
    await page.screenshot({ path: path.join(OUT, 'phase-05_small-window.png') });
    await page.setViewportSize({ width: 1440, height: 900 });

    // 5. Stats tab (nothing saved on a fresh browser) and Escape closes
    await win.getByRole('tab', { name: 'Stats' }).click();
    await page.waitForTimeout(500);
    check('the Stats tab says nothing is saved yet', /No quests are saved yet/.test(await text()));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    check('Escape closes the window', (await win.count()) === 0);
    check('nothing was typed into the game by opening and editing', typed.length === 0, typed.join(' | '));
  },
  { headless: true },
);

const failed = results.filter((ok) => !ok).length;
console.log(`${results.length - failed}/${results.length} checks passed`);
process.exit(failed === 0 ? 0 : 1);
