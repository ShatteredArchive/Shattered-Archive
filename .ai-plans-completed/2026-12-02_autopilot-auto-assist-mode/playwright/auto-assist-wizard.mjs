// UI check of Auto assist on the wizard's Start step and the Review step, against the local dev stack. No sign-in, no game
// connection. Fails if the page asks any production host for anything (TESTENV-01).
//
// Usage: node auto-assist-wizard.mjs <output folder> [--showcase]
import fs from 'node:fs';
import path from 'node:path';
import { withPage, saveShowcase } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';

const APP = 'https://game-client.shatteredarchive.dev/';
const SLUG = '2026-12-02_autopilot-auto-assist-mode';
const [out, flag] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const showcase = flag === '--showcase';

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

    // the run-as buttons are on the last step (Start), after Review
    for (let i = 0; i < 8 && !(await d.getByRole('group', { name: 'Run mode' }).count()); i++) {
      const next = page.getByRole('button', { name: /Next ▶/ });
      if (!(await next.count()) || (await next.isDisabled())) break;
      await next.click();
      await wait(600);
    }
    const auto = d.getByRole('group', { name: 'Run mode' }).getByRole('button', { name: 'Auto assist' });
    check('button', (await auto.count()) > 0, 'the Start step lists an Auto assist button');
    const noteBefore = await d.getByText(/Turn on the game.s autoassist/).count();
    check('note-hidden', noteBefore === 0, 'the explanation is hidden while Auto assist is not chosen');
    await auto.click();
    await wait(600);
    const noteAfter = await d.getByText(/Turn on the game.s autoassist/).count();
    check('note-shown', noteAfter === 1, 'the explanation shows once Auto assist is chosen');
    await auto.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await wait(300);
    await d.screenshot({ path: path.join(out, showcase ? 'showcase_01_start-auto-assist.png' : 'phase-05_start-auto-assist.png') });
    if (showcase) await saveShowcase(page, SLUG, '01-start-auto-assist', { description: 'Auto assist chosen on the Start step, with its explanation' });

    for (let i = 0; i < 8 && !(await d.getByText(/runs until stopped/).count()); i++) {
      const back = page.getByRole('button', { name: /◀ Back/ });
      if (!(await back.count()) || (await back.isDisabled())) break;
      await back.click();
      await wait(600);
    }
    await d.getByText(/runs until stopped/).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await wait(400);
    const review = await d.innerText();
    check('review-label', review.includes('Auto assist — keep buffs up and fight with the group, no walking'), 'Review words the mode');
    check('review-until-stopped', review.includes('runs until stopped'), 'Review says it runs until stopped');
    await d.screenshot({ path: path.join(out, showcase ? 'showcase_02_review-auto-assist.png' : 'phase-05_review-auto-assist.png') });
    if (showcase) await saveShowcase(page, SLUG, '02-review-auto-assist', { description: 'Review step worded for Auto assist' });
    check('local-only', production.length === 0, `production requests: ${production.length}`);
  },
  { viewport: { width: 1280, height: 800 } },
);
process.exit(failed ? 1 : 0);
