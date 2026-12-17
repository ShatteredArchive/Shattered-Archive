// UI check of the Combat step's condition list and "recast at N ticks left" against the local dev stack. No sign-in, no game
// connection, invented rows only. Fails if the page asks any production host for anything (TESTENV-01).
//
// Usage: node combat-conditions.mjs <output folder> [--showcase]
import fs from 'node:fs';
import path from 'node:path';
import { withPage, saveShowcase } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';

const APP = 'https://game-client.shatteredarchive.dev/';
const SLUG = '2026-11-27_autopilot-buff-duration-and-chained-conditions';
const [out, flag] = process.argv.slice(2);
const showcase = flag === '--showcase';
fs.mkdirSync(out, { recursive: true });

const results = [];
const check = (id, ok, detail) => {
  results.push({ id, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`);
};

const A11Y = 'shatteredarchive.accessibility.settings.v1';
const SIZE = 'shatteredarchive:modal-size:AutoLevelingWizard:v1';

await withPage(
  APP,
  async (page) => {
    const production = [];
    page.on('request', (r) => {
      if (/shatteredarchive\.com/i.test(new URL(r.url()).hostname)) production.push(new URL(r.url()).hostname);
    });

    const wait = (ms) => page.waitForTimeout(ms);
    const clickText = (text) =>
      page.evaluate((t) => {
        const el = [...document.querySelectorAll('div,button,span,a')].find(
          (e) => e.childNodes[0] && e.childNodes[0].nodeType === 3 && e.childNodes[0].textContent.trim() === t,
        );
        if (!el) throw new Error(`not found: ${t}`);
        el.click();
      }, text);
    const dialog = () => page.getByRole('dialog', { name: /Auto-leveling wizard/ });

    async function toCombat() {
      await wait(2500);
      await clickText('Game');
      await wait(300);
      await clickText('Autopilot…');
      await wait(2500);
      await page.getByRole('button', { name: /show all/ }).click().catch(() => {});
      await page.getByRole('button', { name: /Centaur Village/ }).first().click();
      await wait(1800);
      await page.getByRole('button', { name: /Next ▶/ }).click();
      await wait(400);
      await page.getByRole('button', { name: /Next ▶/ }).click();
      await wait(1000);
      await dialog().getByLabel('Class', { exact: true }).selectOption('Cleric');
      await wait(1500);
    }

    /** Three conditions, "any of" and an early recast on the first buff; two conditions on the first fight command. */
    async function fill() {
      const d = dialog();
      const add = d.getByRole('button', { name: 'Add condition for buff 1', exact: true });
      await add.click();
      await add.click();
      await add.click();
      await d.getByLabel('Condition 2 subject for buff 1').selectOption('mp');
      await d.getByRole('group', { name: 'Condition 2 direction for buff 1' }).getByRole('button', { name: 'above' }).click();
      await d.getByLabel('Condition 2 percentage for buff 1').fill('30');
      await d.getByLabel('Condition 3 subject for buff 1').selectOption('enemy');
      await d.getByRole('group', { name: 'Condition match for buff 1' }).getByRole('button', { name: 'any of' }).click();
      await d.getByLabel('Recast at ticks left for buff 1').fill('1');
      const fight = d.getByRole('button', { name: 'Add condition for fight command 1', exact: true });
      await fight.click();
      await fight.click();
      await d.getByLabel('Condition 2 subject for fight command 1').selectOption('mp');
      await wait(600);
    }

    const card = () => dialog().locator('[data-buff-card]').first();
    const shot = async (target, name) => {
      const file = path.join(out, `${name}.png`);
      await target.screenshot({ path: file });
      console.log(`  shot ${file}`);
    };

    await page.evaluate(() => {
      localStorage.setItem('autoleveling.wizard', '1');
      indexedDB.deleteDatabase('shatteredarchive-autoleveling');
    });
    await page.reload();
    await toCombat();
    await fill();

    const joiners = await card().locator('[data-condition] > span:first-child').allTextContents();
    check('chain', JSON.stringify(joiners) === JSON.stringify(['only when', 'or', 'or']), `joiners ${JSON.stringify(joiners)}`);
    const order = await card()
      .locator('[data-condition] > select:first-of-type')
      .evaluateAll((els) => els.map((e) => e.value));
    check('order-as-built', JSON.stringify(order) === JSON.stringify(['hp', 'mp', 'enemy']), `rows ${JSON.stringify(order)}`);

    if (showcase) {
      await card().scrollIntoViewIfNeeded();
      await saveShowcase(page, SLUG, '01-web-conditions', {
        locator: card(),
        description: 'A buff with three conditions, any of, and a recast with one tick left',
      });
      await saveShowcase(page, SLUG, '02-web-duration', {
        description: 'The Combat step: recast at N ticks left, and the condition list on buff and fight rows',
      });
    } else {
      await card().scrollIntoViewIfNeeded();
      await shot(card(), 'phase-04_conditions');
      // states: keyboard focus on a segmented choice, hover on the add link, an empty focused box with its placeholder
      await dialog().getByRole('group', { name: 'Condition match for buff 1' }).getByRole('button', { name: 'all of' }).focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await dialog().getByRole('button', { name: 'Add condition for buff 1', exact: true }).hover();
      await shot(card(), 'phase-04_states-focus-hover');
      await dialog().getByLabel('Recast at ticks left for buff 1').fill('');
      await dialog().getByLabel('Recast at ticks left for buff 1').focus();
      await shot(card(), 'phase-04_duration-empty');
      await dialog().getByLabel('Recast at ticks left for buff 1').fill('1');
      await shot(page, 'phase-04_duration');
    }

    // the choices survive leaving the step and are named in the Review step
    for (let i = 0; i < 3; i += 1) {
      await page.getByRole('button', { name: /Next ▶/ }).click();
      await wait(500);
    }
    const text = await dialog().innerText();
    // the Review step reads storage order: the first of each kind, then the rest
    check('review-chain', /only when HP is below 50% or the enemy is below "[^"]+" or MP is above 30%/.test(text), 'buff chain worded');
    check('review-early', text.includes('recast at 1 tick left'), 'early recast worded');
    if (!showcase) await shot(page, 'phase-04_review');

    if (!showcase) {
      // smallest size the window can be dragged to, then a phone-sized viewport
      for (const [name, viewport, size] of [
        ['phase-04_smallest-size', { width: 1280, height: 800 }, { width: 480, height: 360 }],
        ['phase-04_narrow-viewport', { width: 390, height: 640 }, null],
      ]) {
        await page.setViewportSize(viewport);
        await page.evaluate(
          ({ key, value }) => (value ? localStorage.setItem(key, JSON.stringify(value)) : localStorage.removeItem(key)),
          { key: SIZE, value: size },
        );
        await page.reload();
        await toCombat();
        const last = dialog().getByRole('group', { name: /Fire limit for fight command/ }).last();
        await last.scrollIntoViewIfNeeded();
        const box = await last.boundingBox();
        const inside = box && box.y >= 0 && box.y + box.height <= viewport.height && box.x >= 0;
        check(`${name}:last-control`, inside, `last control at y=${box && Math.round(box.y)} of ${viewport.height}`);
        await shot(page, name);
      }

      await page.setViewportSize({ width: 1280, height: 800 });
      await page.evaluate(
        ({ a11y, size }) => {
          localStorage.removeItem(size);
          localStorage.setItem(a11y, JSON.stringify({ preferHighContrast: true }));
        },
        { a11y: A11Y, size: SIZE },
      );
      await page.reload();
      await toCombat();
      await card().scrollIntoViewIfNeeded();
      await shot(page, 'phase-04_high-contrast');
      await page.evaluate((a11y) => localStorage.removeItem(a11y), A11Y);
    }

    check('dev-origins-only', production.length === 0, `${production.length} request(s) to a production host`);
  },
  { contextOptions: { ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } } },
);

if (results.some((r) => !r.ok)) process.exit(1);
