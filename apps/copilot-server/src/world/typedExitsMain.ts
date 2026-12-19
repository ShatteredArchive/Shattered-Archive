import { runTypedExitsCli } from './typedExitsCli.js';

// Thin entry for `pnpm audit:typed-exits`; the logic and its tests are in typedExitsCli.ts and typedExits.ts.
runTypedExitsCli(process.argv.slice(2), {
  out: (line) => console.log(line),
  err: (line) => console.error(line),
}).then((code) => process.exit(code));
