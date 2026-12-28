// Puts the server together and starts it.

import type { AddressInfo } from 'node:net';
import { loadAssessment, loadPlayer } from './assess/load.js';
import { loadKit } from './kit/load.js';
import { createApp, type RequestLogEntry } from './app.js';
import { loadConfig } from './config.js';
import { ScanJob } from './scan-job.js';
import { CardStore } from './store.js';
import { suggestNames } from './suggest.js';

export interface Running {
  port: number;
  close(): Promise<void>;
}

export async function startServer(
  env: Record<string, string | undefined>,
  log: (entry: RequestLogEntry) => void = (entry) => console.log(JSON.stringify(entry)),
): Promise<Running> {
  const config = loadConfig(env);
  const store = await CardStore.open(config.dataDir);
  const scan = new ScanJob((onProgress) => store.scan(config.roots, onProgress));
  const app = createApp({
    allowedOrigins: config.allowedOrigins,
    lookup: (name) => store.lookup(name),
    names: (prefix) => suggestNames(prefix, store.names(), config.playerDir),
    scan,
    log,
    assess: (name) => loadAssessment(config.playerDir, name),
    kit: (name) => loadKit(config.playerDir, name),
    player: (name) => loadPlayer(config.playerDir, name),
  });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve, reject) => {
    const listening = app.listen(config.port, config.listenHost, (error?: Error) =>
      error ? reject(error) : resolve(listening),
    );
  });
  return {
    port: (server.address() as AddressInfo).port,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
