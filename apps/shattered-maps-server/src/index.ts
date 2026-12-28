import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();
const envFile = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envFile)) dotenv.config({ path: envFile, override: true });

import { createApp } from './app.js';
import { AuditLog } from './audit-log.js';
import { loadConfig } from './config.js';
import { RoleStore } from './role-store.js';
import { PublishState } from './publish-state.js';
import { startSeeding } from './seed.js';
import { createAccountResolver } from './session-account.js';
import { createSources } from './sources/index.js';
import { signInMissing } from './sso.js';
import { WorldRegistry } from './world-registry.js';

const config = loadConfig();
try {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.accessSync(config.dataDir, fs.constants.W_OK);
} catch (e) {
  console.error(`[maps-server] the data folder ${config.dataDir} is not writable (${(e as Error).message})`);
  process.exit(1);
}
const missing = signInMissing(config);
if (missing) console.warn(`[maps-server] sign-in is off: missing ${missing}. Reading still works.`);

const roles = new RoleStore(config.dataDir);
const registry = new WorldRegistry(config.dataDir);
const audit = new AuditLog(config.dataDir);
const sources = createSources(config);
const server = http.createServer(createApp({ config, roles, accounts: createAccountResolver(config), registry, sources, audit }));
let stopSeeding = () => {};
server.listen(config.port, () => {
  console.log(`[maps-server] listening on ${config.port}`);
  // a world with a source and no map is filled from it, now and again until it works (docs/shattered-maps/map-editor-server.md)
  stopSeeding = startSeeding({ config, registry, sources, audit, publishState: new PublishState(config.dataDir), now: () => new Date(), log: (line) => console.log(line) });
});

const stop = () => {
  stopSeeding();
  server.close(() => process.exit(0));
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
