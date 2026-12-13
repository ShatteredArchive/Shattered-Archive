// Phase 31: final showcase shots of the Copilot window (review cards, a correction, the focus row in both states, settings), through the
// Shattered-AI showcase helper. Dev stack only; NOT connected to any game. The Copilot server is the live one for GET /state only:
// /suggestions, /tickets, /decisions, /control and /bucket stats are answered here, so the owner's ledger gets nothing and the server's
// learning switch is never touched. Leaves Copilot OFF and the focus on Training in this browser profile.
//   node copilot-showcase-31.mjs
import { withPage } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import { saveShowcase } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/showcase.mjs';

const FEATURE = 'copilot-window';
const API = 'https://copilot.shatteredarchive.dev';
const CORS = {
  'access-control-allow-origin': 'https://game-client.shatteredarchive.dev',
  'access-control-allow-headers': 'content-type',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'content-type': 'application/json',
};
const make = (n, command, kind, sphere, confidence, source = 'model') => ({
  id: `s${n}`,
  character: 'Agate-U',
  createdAt: 1000 + n,
  mode: 'exploration',
  sphere,
  kind,
  command,
  rationale: `Fixture ${n}: ${command} fits this room.`,
  confidence,
  confidenceSource: source,
  situationKey: `exploration:fixture-room-${n}`,
});
const suggestions = [make(1, 'look', 'info', 'world', 0.92), make(2, 'north', 'move', 'world', 0.55, 'map-evidence'), make(3, 'kill rat', 'fight-start-unknown', 'fighting', 0.4)];
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` - ${detail}` : ''}`);
};
const posted = [];
let controlCalls = 0;

await withPage(
  'https://game-client.shatteredarchive.dev/',
  async (page) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route(`${API}/**`, async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      if (url.pathname === '/suggestions') return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify({ suggestions }) });
      if (url.pathname === '/tickets') return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify({ tickets: [] }) });
      if (url.pathname === '/control') {
        controlCalls += 1;
        return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify({ ok: true, learning: false }) });
      }
      if (url.pathname === '/decisions' && req.method() === 'POST') {
        posted.push(JSON.parse(req.postData() ?? '{}'));
        return route.fulfill({ status: 201, headers: CORS, body: JSON.stringify({ ok: true, written: true }) });
      }
      return route.continue(); // /state and the rest: the live Copilot server, read only
    });
    await page.goto('https://game-client.shatteredarchive.dev/');
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => {
      localStorage.setItem('copilot.enabled.v1', 'true');
      localStorage.removeItem('copilot.focus.v1');
      sessionStorage.removeItem('copilot.focus.confirmed.v1');
    });
    await page.reload();
    await page.waitForLoadState('networkidle');

    await page.locator('[class*="menuItem"]').filter({ hasText: /^Game/ }).first().click();
    await page.getByText(/^Copilot…/).first().click();
    const dialog = page.getByRole('dialog', { name: 'Copilot' });
    await dialog.waitFor({ state: 'visible' });
    const training = dialog.getByRole('radio', { name: 'Training' });
    const agent = dialog.getByRole('radio', { name: 'AI agent' });
    await training.waitFor({ state: 'visible', timeout: 15000 });
    await dialog.getByRole('list', { name: 'Suggestions' }).waitFor({ state: 'visible', timeout: 15000 });
    check('the focus row is there and Training is chosen by default', (await training.getAttribute('aria-checked')) === 'true' && (await agent.getAttribute('aria-checked')) === 'false');
    check('three suggestion cards are listed', (await dialog.locator('ul[aria-label="Suggestions"] > li').count()) === 3);
    await saveShowcase(page, FEATURE, '01-review-cards-training-focus', { locator: dialog, description: 'The Copilot window in Training focus: the focus row, then three suggestion cards with sphere, kind, confidence, rationale and Approve, Correct and Reject.' });

    const card = dialog.locator('li[aria-label="Suggestion north"]');
    await card.getByRole('button', { name: 'Correct' }).click();
    await card.getByLabel('Command to send instead').fill('look');
    await card.getByLabel(/^Why/).fill('act_info.c do_look: look before an exit you have never walked');
    await card.getByRole('button', { name: 'Send correction' }).scrollIntoViewIfNeeded();
    await saveShowcase(page, FEATURE, '02-correction-with-why', { locator: dialog, description: 'Correcting a suggestion: the command to send instead and the required why.' });
    await card.getByRole('button', { name: 'Cancel' }).click().catch(() => undefined);

    await agent.click();
    const ask = dialog.getByRole('alertdialog', { name: 'Let Copilot drive?' });
    await ask.waitFor({ state: 'visible', timeout: 5000 });
    check('choosing AI agent asks first', (await training.getAttribute('aria-checked')) === 'true');
    await saveShowcase(page, FEATURE, '03-focus-confirm-ai-agent', { locator: dialog, description: 'Choosing AI agent asks "Let Copilot run commands by itself?" once per browser session; Training stays chosen until yes.' });
    await ask.getByRole('button').first().click();
    await page.waitForFunction(() => document.querySelector('[role="radio"][aria-checked="true"]')?.textContent?.includes('AI agent'));
    check('after yes the AI agent focus is chosen', (await agent.getAttribute('aria-checked')) === 'true');
    await saveShowcase(page, FEATURE, '04-focus-ai-agent', { locator: dialog, description: 'AI agent focus: the hint says Copilot runs what the trust rules allow and asks when unsure.' });

    await dialog.getByRole('button', { name: 'Settings' }).click();
    await dialog.getByRole('region', { name: 'Copilot settings' }).waitFor({ state: 'visible', timeout: 10000 });
    await saveShowcase(page, FEATURE, '05-settings', { locator: dialog, description: 'The settings tab: automatic approval rules with their thresholds and earned confidence, and the list of what always asks.' });
    await dialog.getByRole('button', { name: 'Suggestions' }).click();

    await training.click(); // back to Training: never asks
    check('Training again, without a question', (await training.getAttribute('aria-checked')) === 'true' && (await ask.count()) === 0);
    check('nothing was written to the owner ledger and the server was not told to learn', posted.length === 0);

    // leave this browser profile as found: Copilot off, Training focus
    await page.evaluate(() => {
      localStorage.removeItem('copilot.enabled.v1');
      localStorage.removeItem('copilot.focus.v1');
      sessionStorage.removeItem('copilot.focus.confirmed.v1');
    });
  },
  { headless: true },
);
console.log(`control calls (mocked): ${controlCalls}`);
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
process.exit(results.every(Boolean) ? 0 : 1);
