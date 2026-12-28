import { runGrantRole } from './grant-role.js';

// The process entry for `pnpm grant-role` and the container command; the logic and its tests are in grant-role.ts.
process.exitCode = runGrantRole(process.argv.slice(2), process.env, { out: (l) => console.log(l), err: (l) => console.error(l) });
