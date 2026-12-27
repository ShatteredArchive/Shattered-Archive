// Assesses an exported Player-Data folder (build the package first).
//
//   node assess-players.mjs <Player-Data folder> <folder for Race-Data and Class-Data> [<calculator address>]
//
// Race-Data and Class-Data are deleted and made again. Only counts are printed, never a name.

import { httpCalculator, run } from '../dist/assess/run.js';

const [playerDir, outDir, calculator = 'http://localhost:5000'] = process.argv.slice(2);
if (!playerDir || !outDir) {
  console.error('usage: node assess-players.mjs <Player-Data folder> <output folder> [<calculator address>]');
  process.exit(2);
}
console.log(await run(playerDir, outDir, httpCalculator(calculator)));
