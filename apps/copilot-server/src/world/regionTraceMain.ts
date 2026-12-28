import { runRegionTraceCli } from './regionTraceCli.js';

// Thin entry for `pnpm audit:region-trace`; the logic and its tests are in regionTraceCli.ts and regionTrace.ts.
runRegionTraceCli(process.argv.slice(2), {
  out: (line) => console.log(line),
  err: (line) => console.error(line),
}).then((code) => process.exit(code));
