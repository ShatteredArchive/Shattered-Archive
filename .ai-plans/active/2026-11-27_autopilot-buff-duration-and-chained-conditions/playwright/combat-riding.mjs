// UI check of the "mount" choice on the Combat step's attack rows against the local dev stack. No sign-in, no game connection,
// invented rows only. Fails if the page asks any production host for anything (TESTENV-01).
//
// Usage: node combat-riding.mjs <output folder> [--showcase]
import fs from 'node:fs';
import path from 'node:path';
import { withPage, saveShowcase } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';

const APP = 'https://game-client.shatteredarchive.dev/';
const SLUG = '2026-11-27_autopilot-buff-duration-and-chained-conditions';
const [out, flag] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });

let failed = 0;
const check = (id, ok, detail) => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`);
};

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
    const d = page.getByRole('dialog', { name: /Auto-leveling wizard/ });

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
    await d.getByLabel('Class', { exact: true }).selectOption('Warrior');
    await wait(1500);

    // the rows the owner named: charge needs a mount, kick is for fighting on foot
    const commands = d.getByPlaceholder('command — e.g. bash');
    await commands.nth(0).fill('charge');
    await commands.nth(1).fill('kick');
    const group = (n) => d.getByRole('group', { name: `Riding state for fight command ${n}` });
    await group(1).getByRole('button', { name: 'only riding' }).click();
    await group(2).getByRole('button', { name: 'only walking' }).click();
    await wait(600);

    const pressed = async (n, name) => (await group(n).getByRole('button', { name }).getAttribute('aria-pressed')) === 'true';
    check('riding', await pressed(1, 'only riding'), 'row 1 shows only riding pressed');
    check('walking', await pressed(2, 'only walking'), 'row 2 shows only walking pressed');
    check('buffs', (await d.getByRole('group', { name: /Riding state for buff/ }).count()) === 0, 'no mount choice on buffs');

    await commands.nth(0).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await wait(300);
    const name = flag === '--showcase' ? 'showcase_04_web-riding.png' : 'phase-08_web-riding.png';
    await d.screenshot({ path: path.join(out, name) });
    if (flag === '--showcase') await saveShowcase(page, SLUG, '04-web-riding', { description: 'Mount choice on autopilot attack rows' });

    await page.getByRole('button', { name: /Next ▶/ }).click();
    await wait(500);
    for (let i = 0; i < 4 && !(await d.getByText('Fight commands', { exact: true }).count()); i++) {
      await page.getByRole('button', { name: /Next ▶/ }).click();
      await wait(500);
    }
    const review = (await d.innerText()).toLowerCase();
    check('review', review.includes('only riding') && review.includes('only walking'), 'Review words both choices');
    check('local-only', production.length === 0, `production requests: ${production.length}`);
  },
  { viewport: { width: 1440, height: 1000 } },
);
process.exit(failed ? 1 : 0);
