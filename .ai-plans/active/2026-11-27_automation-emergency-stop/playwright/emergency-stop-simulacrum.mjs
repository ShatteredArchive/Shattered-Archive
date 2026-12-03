// Live check of the web emergency stop against the Simulacrum (never the production game), in a VISIBLE browser.
//
// Signs in like a player with the local test account and a throwaway character (the copilot-train pilot's own steps), then records
// every line the game client sends over its socket AFTER the login (nothing before: the password travels on the same socket).
//
// Usage: node emergency-stop-simulacrum.mjs <report.json> <scratch shots folder>
/* global document, window, getComputedStyle */
import fs from 'node:fs';
import path from 'node:path';
import { withPage, saveShowcase } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import {
  enterSimulacrum,
  loadCharacter,
  screenText,
  SIM_HOST,
  SIM_PORT,
  SIM_SITE,
} from 'file:///C:/Projects/ShatteredArchive/.claude/skills/copilot-train/scripts/lib/simulacrum.mjs';

const ITEM = 'C:/Projects/ShatteredArchive/.ai-plans/active/2026-11-27_automation-emergency-stop';
const PLAN = 'C:/Projects/ShatteredArchive/.ai-plans/active/2026-11-05_copilot-ai-training-sibling-to-autopilot';
const [reportFile, shotsDir] = process.argv.slice(2);
fs.mkdirSync(shotsDir, { recursive: true });

const account = JSON.parse(fs.readFileSync(`${PLAN}/test-account.local.json`, 'utf8'));
const character = loadCharacter(`${PLAN}/simulacrum-walker.local.json`);
const CONNECTION_ID = `${SIM_HOST}:${SIM_PORT}`;

const results = [];
const check = (id, ok, detail) => {
  results.push({ id, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`);
};
const save = () => fs.writeFileSync(reportFile, JSON.stringify(results, null, 2));

const sent = []; // { t, data } after login only
let recording = false;

await withPage(
  SIM_SITE,
  async (page) => {
    const context = page.context();
    // A one-step harmless route (`look`) for Autopilot, and the Gourd Helper plugin on, for this connection only.
    await context.addInitScript(
      ({ id }) => {
        if (window.location.hostname !== 'game-client.shatteredarchive.dev') return;
        const config = {
          version: 3,
          mode: 'auto_level',
          loopRounds: true,
          roundLoopTimeMs: 3000,
          init: { trainingPath: 'look;look', targets: [] },
        };
        // The hook reads its config once, at page load, before any connection: that is the default id.
        for (const key of [`autoleveling-config-v3:dsl-mud`, `autoleveling-config-v3:${id}`]) {
          if (!window.localStorage.getItem(key)) window.localStorage.setItem(key, JSON.stringify(config));
        }
        const plugins = 'shatteredArchive.plugins.installed';
        if (!window.localStorage.getItem(plugins)) {
          window.localStorage.setItem(plugins, JSON.stringify([{ id: 'gourd', enabled: true, installedAt: 1, userConfig: {} }]));
        }
      },
      { id: CONNECTION_ID },
    );
    context.on('page', (p) =>
      p.on('websocket', (ws) =>
        ws.on('framesent', ({ payload }) => {
          if (!recording) return;
          try {
            const message = JSON.parse(String(payload));
            if (message.type === 'data') sent.push({ t: Date.now(), data: String(message.data) });
          } catch {
            /* not a game message */
          }
        }),
      ),
    );

    const { game, send } = await enterSimulacrum(page, { account, character, log: (t) => console.log(`  ${t}`) });
    await page.close();
    await game.bringToFront();
    await game.setViewportSize({ width: 1280, height: 800 });
    const wait = (ms) => game.waitForTimeout(ms);
    const input = game.locator('#game-command-input');
    const resume = game.getByRole('button', { name: 'Resume automation' });
    const bar = game.getByText('Automation stopped. Triggers and timers still run.');
    const text = async () => screenText(game);

    // push the login lines (which echo what was typed) off the visible screen before anything is recorded or photographed
    for (let i = 0; i < 12; i += 1) {
      await send('look');
      await wait(250);
    }
    await wait(1500);
    recording = true;

    const mark = () => sent.length;
    const since = (from) => sent.slice(from).map((s) => s.data.replace(/\r?\n$/, ''));
    const safeToShoot = async () => {
      const visible = await text();
      return ![character.password, account.password, account.username].some((secret) => secret && visible.includes(secret));
    };
    const shot = async (name, options = {}) => {
      if (!(await safeToShoot())) throw new Error(`refusing to capture ${name}: the screen shows a credential or the account name`);
      const file = path.join(shotsDir, `${name}.png`);
      await (options.locator ?? game).screenshot({ path: file });
      return file;
    };

    // ── 1. idle: only a clear of the stack ──
    let from = mark();
    await send('~~look');
    await wait(2500);
    check('idle-sends', JSON.stringify(since(from)) === JSON.stringify(['~', 'look']), `sent ${JSON.stringify(since(from))}`);
    check('idle-no-bar', (await bar.count()) === 0, `bar count ${await bar.count()}`);
    check('idle-no-notice', !(await text()).includes('[Emergency stop]'), 'no notice on screen');

    // ── 2. a pending doAfter is cancelled even with nothing running ──
    from = mark();
    await send('doAfter(5000, world, say delayed-marker)');
    await wait(800);
    await send('~~');
    await wait(8000);
    check('doAfter-cancelled', !since(from).some((d) => d.includes('delayed-marker')), `sent ${JSON.stringify(since(from))}`);

    // ── 3. Autopilot running ──
    from = mark();
    await game.getByRole('button', { name: 'Auto leveling controls' }).click();
    await game.getByRole('button', { name: '▶ Start' }).click();
    await game.waitForTimeout(12000);
    const running = since(from);
    check('autopilot-running', running.filter((d) => d === 'look').length >= 2, `Autopilot sent ${JSON.stringify(running.slice(-6))}`);

    from = mark();
    await send('~~exits'); // a short reply keeps the notice on screen; Autopilot itself only sends look
    await wait(1500);
    const atStop = since(from);
    const stoppedAt = Date.now();
    await wait(15000);
    const after = since(from);
    check('autopilot-clear-then-rest', atStop[0] === '~' && atStop[1] === 'exits', `sent ${JSON.stringify(atStop)}`);
    check('autopilot-nothing-after', after.length === 2, `in ${Math.round((Date.now() - stoppedAt) / 1000)} s after: ${JSON.stringify(after.slice(2))}`);
    check('autopilot-bar', await bar.isVisible(), 'bar visible');
    check('autopilot-notice', (await text()).includes('Stopped: Autopilot'), 'notice names Autopilot');
    const inputBox = await input.boundingBox();
    const barBox = await bar.boundingBox();
    check('bar-above-input', barBox.y + barBox.height <= inputBox.y + 1, `bar bottom ${Math.round(barBox.y + barBox.height)}, input top ${Math.round(inputBox.y)}`);
    await shot('phase-03_stopped-bar');
    await saveShowcase(game, 'emergency-stop', '01-web-stopped', {
      description: 'The web client after ~~ ended a running Autopilot on the Simulacrum: the notice in the terminal and the stopped bar above the input.',
    });

    // ── 4. while held: a script may not start a job; the player may ──
    from = mark();
    await send('doAfter(500, alias, scan gourds)');
    await wait(3000);
    check('held-script-start-refused', !since(from).some((d) => d.startsWith('lore')), `sent ${JSON.stringify(since(from))}`);
    check('held-script-start-says', (await text()).includes('Not started: automation is stopped'), 'one refusal line on screen');

    from = mark();
    await send('scan gourds');
    await wait(3000);
    check('held-typed-start-runs', since(from).includes('lore 1.gourd'), `sent ${JSON.stringify(since(from))}`);
    check('held-bar-stays', await bar.isVisible(), 'the stop stays on for the rest');

    from = mark();
    await send('~~');
    await wait(8000);
    check('plugin-job-stopped', JSON.stringify(since(from)) === JSON.stringify(['~']), `sent ${JSON.stringify(since(from))}`);
    check('plugin-job-notice', /Stopped: Gourd Helper/.test((await text()).replace(/\n/g, '')), 'notice names Gourd Helper');

    // ── 5. Resume restarts nothing ──
    await input.click();
    from = mark();
    await resume.click();
    const focused = await game.evaluate(() => document.activeElement?.id);
    await wait(10000);
    check('resume-bar-gone', (await bar.count()) === 0, 'bar gone');
    check('resume-restarts-nothing', since(from).length === 0, `sent ${JSON.stringify(since(from))}`);
    check('resume-keeps-input-focus', focused === 'game-command-input', `focused element: ${focused}`);

    // ── 6. the plain clear-stack key behaves as before ──
    from = mark();
    await send('~look');
    await wait(2500);
    check('plain-tilde', JSON.stringify(since(from)) === JSON.stringify(['~', 'look']) && (await bar.count()) === 0, `sent ${JSON.stringify(since(from))}`);

    // ── 7. the bar's states, widths, themes and high contrast (a gourd scan gives it something to stop) ──
    const raiseBar = async () => {
      if (await bar.count()) return;
      await send('scan gourds');
      await wait(1500);
      await send('~~');
      await bar.waitFor({ state: 'visible', timeout: 5000 });
      await wait(800);
    };
    await raiseBar();
    const strip = resume.locator('xpath=..');
    const style = () => resume.evaluate((el) => {
      const s = getComputedStyle(el);
      return `${s.backgroundColor}|${s.borderColor}|${s.outlineStyle} ${s.outlineColor}`;
    });
    await game.mouse.move(5, 5);
    await input.click();
    const rest = await style();
    await shot('phase-03_resume-states_rest', { locator: strip });
    await resume.hover();
    await wait(200);
    const hover = await style();
    await shot('phase-03_resume-states_hover', { locator: strip });
    await game.mouse.move(5, 5);
    await input.click();
    await game.keyboard.press('Shift+Tab');
    for (let i = 0; i < 4 && !(await resume.evaluate((el) => el === document.activeElement)); i += 1) await game.keyboard.press('Shift+Tab');
    const focus = await style();
    await shot('phase-03_resume-states_focus', { locator: strip });
    await input.click();
    await resume.hover();
    await game.mouse.down();
    await wait(200);
    const active = await style();
    await shot('phase-03_resume-states_active', { locator: strip });
    await game.mouse.move(5, 5); // release away from the button, so the stop is not lifted
    await game.mouse.up();
    check('resume-states-differ', new Set([rest, hover, focus, active]).size === 4, JSON.stringify({ rest, hover, focus, active }));
    check('resume-states-held', await bar.isVisible(), 'still held after the captures');

    for (const [name, width, height] of [['900', 900, 800], ['500', 500, 800]]) {
      await game.setViewportSize({ width, height });
      await wait(1500);
      const box = await resume.boundingBox();
      check(`width-${name}`, !!box && box.x >= 0 && box.x + box.width <= width && box.y + box.height <= height, `Resume at ${box ? `${Math.round(box.x)},${Math.round(box.y)}` : 'nowhere'}`);
      await shot(`phase-03_stopped-bar_${name}`);
    }
    await game.setViewportSize({ width: 1280, height: 800 });

    const setTheme = async (id) => {
      await game.evaluate((themeId) => {
        window.localStorage.setItem('shatteredArchive.hudTheme.id.v1', themeId);
        window.dispatchEvent(new CustomEvent('shatteredarchive:hud-theme-changed', { detail: { id: themeId } }));
      }, id);
      await wait(2000);
    };
    await setTheme('slate-amber');
    const slate = await game.evaluate(() => document.documentElement.getAttribute('data-hud-theme') === 'slate-amber');
    check('theme-slate-amber', slate && (await bar.isVisible()), `theme applied: ${slate}, bar visible: ${await bar.isVisible()}`);
    await shot('phase-03_stopped-bar_slate-amber');
    await setTheme('default');

    const openAccessibility = async () => {
      await game.locator('[class*="menuItem"]').filter({ hasText: /^Game/ }).first().click();
      await game.locator('[class*="subMenuItemHasSubmenu"]').filter({ hasText: /^\s*Settings/ }).first().click();
      await game.getByText('Accessibility…', { exact: true }).click();
      return game.getByRole('dialog', { name: 'Accessibility Settings' });
    };
    const barColor = () => bar.evaluate((el) => getComputedStyle(el).color);
    const colorBefore = await barColor();
    let dialog = await openAccessibility();
    await dialog.getByLabel('Prefer high contrast UI').check();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await wait(1500);
    const colorAfter = await barColor();
    check('high-contrast-live', colorBefore !== colorAfter, `bar text ${colorBefore} -> ${colorAfter}, no reload`);
    await shot('phase-03_high-contrast');
    dialog = await openAccessibility();
    await dialog.getByLabel('Prefer high contrast UI').uncheck();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await wait(1000);
    await resume.click();

    // ── 8. the setting: the field, the warning, and a changed binding applying at once ──
    dialog = await openAccessibility();
    await dialog.getByRole('button', { name: 'Command input' }).click();
    const field = dialog.getByLabel(/Emergency stop/);
    await field.click();
    check('setting-default', (await field.inputValue()) === '~~', `field shows ${await field.inputValue()}`);
    await shot('phase-03_settings-field');
    await saveShowcase(game, 'emergency-stop', '02-web-settings', {
      description: 'Accessibility, Command input: the Emergency stop (typed) binding beside the other typed keys.',
    });
    await field.fill('~');
    const warning = await dialog.getByRole('alert').textContent().catch(() => '');
    check('setting-warning', /clear-stack key/.test(warning ?? ''), `warning: ${warning}`);
    await shot('phase-03_settings-warning');
    await field.fill('!!');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await wait(800);
    from = mark();
    await send('!!say rebound');
    await wait(2500);
    check('rebound-applies-at-once', JSON.stringify(since(from)) === JSON.stringify(['~', 'say rebound']), `sent ${JSON.stringify(since(from))}`);
    dialog = await openAccessibility();
    await dialog.getByRole('button', { name: 'Command input' }).click();
    await dialog.getByLabel(/Emergency stop/).fill('~~');
    await dialog.getByRole('button', { name: 'Save' }).click();

    // ── 9. leave the game as a player would ──
    recording = false;
    await send('quit');
    await wait(2000);
    save();
  },
  { headless: false, contextOptions: { viewport: { width: 1280, height: 800 } } },
).catch((error) => {
  results.push({ id: 'script', ok: false, detail: String(error?.message ?? error).split('\n')[0] });
  console.log(`FAIL script: ${String(error?.message ?? error).split('\n').slice(0, 6).join(' | ')}`);
});
save();
console.log(`${results.filter((r) => r.ok).length}/${results.length} checks passed; ${ITEM.split('/').pop()}`);
