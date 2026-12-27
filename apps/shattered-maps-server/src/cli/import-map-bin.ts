import { runImportMap } from './import-map.js';

// The process entry for `pnpm import-map` and the container command; the logic and its tests are in import-map.ts.
void runImportMap(process.argv.slice(2), process.env, { out: (l) => console.log(l), err: (l) => console.error(l) }).then((code) => {
  process.exitCode = code;
});
