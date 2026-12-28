// Adds each exported player's gear and damage, as the logs show them (build the package first).
//
//   node kit-players.mjs <Player-Data folder> [<text logs> <server logs> <arena logs>] [<item list address>]
//
// Only counts are printed, never a name.

import { run, weaponItems } from '../dist/kit/run.js';

const [
  playerDir,
  text = 'C:/Projects/DSL/GameLogs',
  jsonl = 'C:/Projects/DSL/GameLogs/ShatteredArchive/Docker/game-server',
  arena = 'C:/Projects/DSL/AGL/docker',
  itemList = 'http://localhost:5000/data/items.json',
] = process.argv.slice(2);
if (!playerDir) {
  console.error('usage: node kit-players.mjs <Player-Data folder> [<text logs> <server logs> <arena logs>] [<item list address>]');
  process.exit(2);
}
const response = await fetch(itemList);
if (!response.ok) throw new Error(`the item list answered ${response.status}`);
const body = Object.values(await response.json());
console.log(await run(playerDir, { text, jsonl, arena }, weaponItems(body.length < 5 ? body[0] : body)));
