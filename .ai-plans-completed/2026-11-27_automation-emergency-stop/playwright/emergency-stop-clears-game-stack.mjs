// End to end through the web client on the Simulacrum: a command queued in the GAME behind a cast's lag is dropped when the player
// types the emergency stop, because merc-mud now has the "~" command. Visible browser, throwaway test mage, nothing captured.
import fs from 'node:fs';
import { withPage } from 'file:///C:/Projects/Shattered-AI/tools/browser-test/lib/browser.mjs';
import {
  enterSimulacrum,
  screenText,
  SIM_SITE,
} from 'file:///C:/Projects/ShatteredArchive/.claude/skills/copilot-train/scripts/lib/simulacrum.mjs';

const PLAN = 'C:/Projects/ShatteredArchive/.ai-plans/active/2026-11-05_copilot-ai-training-sibling-to-autopilot';
const NAME = 'Zzapmagehi';
const account = JSON.parse(fs.readFileSync(`${PLAN}/test-account.local.json`, 'utf8'));
const saved = JSON.parse(fs.readFileSync('C:/Projects/merc-mud/scripts/private/simulacrum-test-characters.json', 'utf8'));
const entry = Array.isArray(saved) ? saved.find((c) => c.name === NAME) : saved[NAME];
const character = { name: NAME, password: typeof entry === 'string' ? entry : entry.password };

let failures = 0;
const check = (what, ok) => {
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`);
};

await withPage(
  SIM_SITE,
  async (page) => {
    const { game, send } = await enterSimulacrum(page, { account, character, log: () => {} });
    await page.close();
    await game.bringToFront();
    const wait = (ms) => game.waitForTimeout(ms);
    // the game's echo of a say; the client's own "> say x" echo does not match it
    const said = async (word) => (await screenText(game)).includes(`You say '${word}'`);
    await send('stand');
    await wait(1500);

    await send("cast 'armor'");
    await wait(600);
    await send('say control');
    await wait(4500);
    check('without the stop, a command queued behind the lag runs', await said('control'));

    await send("cast 'armor'");
    await wait(600);
    await send('say queued');
    await wait(300);
    await send('~~');
    await wait(5000);
    check('~~ drops the command queued in the game', !(await said('queued')));

    await send("cast 'armor'");
    await wait(600);
    await send('say doomed');
    await wait(300);
    await send('~~say escaped');
    await wait(5000);
    check('~~say drops the queue and runs the rest', (await said('escaped')) && !(await said('doomed')));
    check('no Huh? for the clear command', !(await screenText(game)).includes('Huh?'));

    await send('quit');
    await wait(1500);
  },
  { headless: false, contextOptions: { viewport: { width: 1280, height: 800 } } },
);
console.log(`${failures} failure(s)`);
process.exit(failures ? 1 : 0);
