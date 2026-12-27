// Phase 4 UI check (read only): the world map page on the local site, area Storm Keep (az-a276), where the renamed tower rooms are.
// Loopback, no sign-in, nothing is written to the site. Run from the browser-test folder:
//   node C:/Projects/ShatteredArchive/.ai-plans/active/<this item>/playwright/phase-04-tower-area.mjs <screenshot folder>
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { withPage } = await import(pathToFileURL('C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs').href);

const BASE = 'http://localhost:5000';
const out = process.argv[2];
if (!out) {
  console.error('usage: node phase-04-tower-area.mjs <screenshot folder>');
  process.exit(2);
}
fs.mkdirSync(out, { recursive: true });
console.log('origin:', BASE);

await withPage(`${BASE}/maps/world-v2#c=az-c409&a=az-a276`, async (page) => {
  await page.waitForSelector('polygon[data-room]', { timeout: 60000 });
  await page.waitForTimeout(1500);
  const titles = await page.$$eval('polygon[data-room]', (n) => n.length);
  console.log('room polygons drawn:', titles);
  await page.screenshot({ path: path.join(out, 'phase-04_tower-area.png') });
  // The floor above, where the renamed common room ("Eclipse Tower") sits: Up, then Fit.
  await page.locator('button', { hasText: '▲ Up' }).first().click();
  await page.locator('button', { hasText: /^Fit$/ }).first().click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(out, 'phase-04_tower-floor-up.png') });
});
