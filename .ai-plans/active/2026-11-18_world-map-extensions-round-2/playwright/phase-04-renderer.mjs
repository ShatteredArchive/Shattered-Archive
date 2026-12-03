// Phase 4: a synthetic area drawn by the built renderer in both themes, with doors, a self loop, fainter rooms and rooms past the edge.
// Fixture data only. The page is any local one (robots.txt of the local site); its content is replaced.
//
//   pnpm --filter @shatteredarchive/shattered-maps-core build && node phase-04-renderer.mjs
/* global document */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withPage } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import { renderSvg, sliceMap } from 'file:///C:/Projects/ShatteredArchive/services/shattered-maps-core/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const shots = path.resolve(here, '../screenshots/incremental');
fs.mkdirSync(shots, { recursive: true });

const links = [];
const link = (from, dir, to, extra = {}) => {
  const id = `l-${from}-${dir}`;
  links.push({ id, from, dir, to, state: to === null ? 'unknown-target' : 'confirmed', confidence: to === null ? 0 : 0.95, offPage: false, traversals: 2, reverse: false, ...extra });
};
link('hall', 'E', 'study', { door: 'door' });
link('study', 'W', 'hall', { door: 'door' });
link('hall', 'S', 'vault', { door: 'locked' });
link('vault', 'N', 'hall', { door: 'locked' });
link('study', 'E', 'maze');
link('maze', 'W', 'study');
link('maze', 'N', 'maze');
link('maze', 'S', 'cellar', { state: 'candidate' });
link('hall', 'U', null);
link('hall', 'N', 'north1', { offPage: true });
link('hall', 'W', 'west1', { offPage: true });
link('cellar', 'SE', 'se1', { offPage: true, door: 'door' });
link('vault', 'SW', 'sw1', { offPage: true });

const room = (id, title, x, y, extra = {}) => ({
  id,
  title,
  coords: { x, y, z: 0 },
  exits: Object.fromEntries(links.filter((l) => l.from === id).map((l) => [l.dir, l.id])),
  sources: [],
  ...extra,
});
const map = {
  version: 1,
  continents: [
    {
      id: 'c',
      name: 'Fixture Land',
      areas: [
        {
          id: 'a',
          name: 'Fixture Keep',
          placement: null,
          subzones: [
            {
              id: 's',
              name: 'Main',
              kind: 'consistent',
              rooms: [
                room('hall', 'The Great Hall', 0, 0, { sector: 'inside' }),
                room('study', 'A Quiet Study', 1, 0),
                room('maze', 'Twisting Passage', 2, 0),
                room('vault', 'The Vault', 0, 1),
                room('cellar', 'A Cellar', 2, 1),
              ],
            },
          ],
        },
      ],
    },
  ],
  links,
};
const beyond = [
  { id: 'north1', title: 'Mossy Path', areaName: 'Deep Forest', next: [{ dir: 'N', title: 'Old Oak' }, { dir: 'E', title: 'Stream' }] },
  { id: 'west1', title: 'Dusty Road', areaName: 'The Long Road', next: [{ dir: 'W', title: 'Milestone' }] },
  { id: 'se1', title: 'Black Shore', areaName: 'Coast of Teeth', continentName: 'Another Continent' },
  { id: 'sw1', title: 'Sunken Stair', areaName: 'Undercity' },
];

const slice = sliceMap(map, 'area', 'a');
const draw = (theme) => renderSvg(slice, { layout: 'grid', theme, beyond, trace: 'maze', certainty: new Map([['vault', 0.7], ['cellar', 0.25]]) });

await withPage('http://localhost:5000/robots.txt', async (page) => {
  await page.setViewportSize({ width: 900, height: 800 });
  for (const theme of ['light', 'dark']) {
    const surface = theme === 'dark' ? '#17191d' : '#f4f5f7';
    await page.evaluate(
      ([svg, background]) => {
        document.documentElement.innerHTML = `<body style="margin:0;background:${background}"><div id="map" style="display:inline-block">${svg}</div></body>`;
      },
      [draw(theme), surface],
    );
    await page.locator('#map').screenshot({ path: path.join(shots, `phase-04_${theme}.png`) });
  }
});
