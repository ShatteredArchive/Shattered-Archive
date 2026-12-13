import { runAuditActionsCli } from './auditActionsCli.js';

// Thin entry for `pnpm audit:actions`; the logic and its tests are in auditActionsCli.ts and actionRecorder.ts.
runAuditActionsCli(process.argv.slice(2), {
  out: (line) => console.log(line),
  err: (line) => console.error(line),
}).then((code) => process.exit(code));
