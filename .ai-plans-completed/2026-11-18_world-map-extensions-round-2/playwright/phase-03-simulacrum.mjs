// Phase 3 live check on the Simulacrum (local dev stack only): a VISIBLE browser signs in, plays the throwaway walker character, opens the map and
// walks. Only the map window is photographed. Credentials are read from the git-ignored files of the Copilot plan folder and never printed.
//
//   node phase-03-simulacrum.mjs
/* global window */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withPage } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import { pilotLaunchOptions } from 'file:///C:/Projects/ShatteredArchive/.claude/skills/copilot-train/scripts/lib/headed.mjs';
import { enterSimulacrum, loadCharacter, SIM_SITE, GAME_CLIENT, SIM_HOST, screenText, tailLines } from 'file:///C:/Projects/ShatteredArchive/.claude/skills/copilot-train/scripts/lib/simulacrum.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const copilot = path.resolve(here, '../../2026-11-05_copilot-ai-training-sibling-to-autopilot');
const shots = path.resolve(here, '../screenshots/incremental');
fs.mkdirSync(shots, { recursive: true });
const account = JSON.parse(fs.readFileSync(path.join(copilot, 'test-account.local.json'), 'utf8'));
const character = loadCharacter(path.join(copilot, 'simulacrum-walker.local.json'));
console.log(`origins: ${SIM_SITE} ${GAME_CLIENT} game relay ${SIM_HOST}`);

await withPage(
  SIM_SITE,
  async (page) => {
    const { game, send } = await enterSimulacrum(page, { account, character, log: (t) => console.log(t) });
    await page.close();
    const errors = [];
    game.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));

    const step = async (command) => {
      await send(command);
      await game.waitForTimeout(1600);
    };
    // the throwaway character keeps its tiredness between runs: sleep until its movement points are back
    await step('recall');
    await step('sleep');
    for (let waited = 0; waited < 360; waited += 20) {
      await game.waitForTimeout(20000);
      await step('score');
      const moves = /(\d+)\/(\d+)mv/i.exec((tailLines(await screenText(game), 40).filter((l) => /\d+mv/i.test(l)).pop() ?? ''));
      if (moves && Number(moves[1]) >= Number(moves[2]) * 0.8) break;
    }
    await step('wake');
    await step('stand');
    await step('recall');

    await game.locator('[class*="menuItem"]').filter({ hasText: /^Game/ }).first().click();
    await game.getByText('Map…', { exact: true }).click();
    const map = game.getByRole('dialog', { name: 'Map' });
    await map.waitFor();
    await game.waitForTimeout(2500);

    const state = async (label) => {
      const info = await map.evaluate((el) => {
        const dots = [...el.querySelectorAll('[data-you-are-here]')];
        const labels = el.querySelector('g[data-layer="labels"]');
        return {
          status: el.querySelector('[role="status"]')?.textContent ?? '',
          floor: el.querySelector('svg')?.getAttribute('data-floor'),
          dots: dots.length,
          radius: dots.slice(0, 3).map((d) => Number(d.getAttribute('r')).toFixed(1)),
          opacity: dots.slice(0, 3).map((d) => Number(d.getAttribute('opacity')).toFixed(2)),
          underLabels: dots.every((d) => Boolean(labels && d.compareDocumentPosition(labels) & 4)),
          stairs: el.querySelectorAll('g[data-stairs]').length,
        };
      });
      console.log(label, JSON.stringify(info));
      console.log('   game:', tailLines(await screenText(game), 6).filter((l) => !/hp .*mv/.test(l)).slice(-5).join(' | ').slice(-220));
      await map.screenshot({ path: path.join(shots, `phase-03_${label}.png`) });
      return info;
    };

    await state('01-temple');
    // the inn (south, east) has stairs to a room of the same area: floor 0 to floor 1
    await step('s');
    await step('e');
    await step('u');
    await state('02-followed-upstairs');
    await step('d');
    // pick the other floor by hand while downstairs, then go up: the view must follow the player (centred, with the dot)
    await map.getByRole('button', { name: 'Up 1', exact: true }).click();
    await game.waitForTimeout(600);
    await state('03-picked-another-floor');
    await step('u');
    await state('04-followed-after-pick');
    await step('d');
    for (const c of ['w', 's', 'w']) await step(c);
    await state('05-walked-to-main-street');
    await step('w');
    await state('06-further-along');

    // states a short walk does not reach, given to the real position service as arrivals (the same event the movement tracker sends)
    const arrive = async (room, exits) => {
      await game.evaluate(
        ([r, x]) => window.dispatchEvent(new CustomEvent('shatteredarchive:room-arrival', { detail: { room: { room: r, exits: x }, move: null, changed: true } })),
        [room, exits],
      );
      await game.waitForTimeout(2500);
    };
    await arrive('The Temple Of Mota', ['north']);
    await state('07-probably');
    await arrive('Main Street', ['east', 'west']);
    const many = await state('08-several');
    if (many.dots > 1) {
      const id = await map.locator('[data-you-are-here]').first().getAttribute('data-you-are-here');
      const tile = map.locator(`polygon[data-room="${id}"]`);
      const box = await tile.boundingBox();
      await game.mouse.click(box.x + box.width * 0.15, box.y + box.height / 2); // inside the octagon, beside the dot
      await game.waitForTimeout(500);
      await state('09-selected');
      await map.getByRole('button', { name: 'I am here' }).click();
      await game.waitForTimeout(1000);
      await state('10-i-am-here');
    }
    console.log('page errors:', errors.length ? errors : 'none');
    await step('recall');
    await step('quit');
  },
  pilotLaunchOptions([], process.env),
);
