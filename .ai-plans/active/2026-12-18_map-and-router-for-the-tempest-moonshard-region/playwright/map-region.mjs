// The world-map page around the new Tempest areas (Phases 6.4 and 8.4). Read-only: no sign-in, no write.
//   node map-region.mjs <incremental folder> [<showcase folder>]
import { withPage } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import { saveShowcase } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/showcase.mjs';
import fs from 'node:fs';
import path from 'node:path';

const [OUT, SHOW] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
if (SHOW) fs.mkdirSync(SHOW, { recursive: true });
const BASE = 'http://localhost:5000';
const index = await (await fetch(`${BASE}/api/world-map/index`)).json();
const find = (id) => index.areas.find((a) => a.id === id);
const targets = [
  ['phase-06_region.png', 'tempest-approach'],
  ['phase-06_tempest.png', 'tempest-interior'],
  ['phase-06_moonshard.png', 'moonshard-interior'],
];
await withPage(`${BASE}/maps/world-v2`, async (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [file, id] of targets) {
    const a = find(id);
    console.log(id, a ? `continent ${a.continentId} rooms ${a.rooms}` : 'NOT IN INDEX');
    if (!a) continue;
    await page.goto(`${BASE}/maps/world-v2#c=${a.continentId}&a=${a.id}`);
    await page.reload();
    await page.waitForFunction(() => /(rooms|areas)/.test(document.getElementById('wm2-status')?.textContent ?? ''), null, { timeout: 30000 });
    await page.waitForTimeout(800);
    const gotIt = page.getByRole('button', { name: 'Got it' });
    if (await gotIt.count()) await gotIt.first().click(); // the first-run tips card would hide the lower edge of the picture
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, file), fullPage: true });
    if (SHOW && id === 'tempest-approach') {
      const saved = await saveShowcase(page, 'tempest-region', '01-map-region', {
        description: 'The world map on the Arkane continent: The Tempest Approach, with the maze rooms of the ruin and its neighbours drawn faded at the edge.',
        fullPage: true,
      });
      fs.copyFileSync(typeof saved === 'string' ? saved : saved.path, path.join(SHOW, 'showcase_01_map-region.png'));
    }
  }
  console.log('page errors:', errors.length);
});
