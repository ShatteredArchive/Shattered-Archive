import fs from 'node:fs';

import { AuditLog } from '../audit-log.js';
import { loadConfig } from '../config.js';
import { MapStore } from '../map-store.js';
import { isWorldId, worldDir, type WorldId } from '../worlds.js';
import { ApiError } from '../errors.js';
import { emptyLog, emptySnapshot, readArranged, readLog, readMap } from '../validators.js';

/**
 * The host command that puts the first working copy in place (or replaces it):
 *   import-map --world <dsl|sandbox> <audited-map.json> [--log <review-log.json>] [--arranged <seed-record.json>] [--replace]
 * The copy goes into that world's folder. The map is checked with the same strict reader a save goes through. Without --replace it refuses to touch a copy that already
 * has a saved revision. The new copy takes the next revision, so editors that loaded the old one are told theirs is stale.
 */
export interface Io {
  out: (line: string) => void;
  err: (line: string) => void;
}

const USAGE = 'usage: import-map --world <dsl|sandbox> <audited-map.json> [--log <review-log.json>] [--arranged <seed-record.json>] [--replace]';

function readJsonFile(file: string): unknown {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
}

export async function runImportMap(argv: string[], env: NodeJS.ProcessEnv, io: Io, now: Date = new Date()): Promise<number> {
  let mapFile: string | undefined;
  let logFile: string | undefined;
  let arrangedFile: string | undefined;
  let replace = false;
  let world: WorldId | undefined;
  let badWorld = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--replace') replace = true;
    else if (arg === '--world' && argv[i + 1] !== undefined) {
      const id = argv[++i];
      if (isWorldId(id)) world = id;
      else badWorld = true;
    } else if (arg === '--log' && argv[i + 1] !== undefined) logFile = argv[++i];
    else if (arg === '--arranged' && argv[i + 1] !== undefined) arrangedFile = argv[++i];
    else if (!arg.startsWith('--') && mapFile === undefined) mapFile = arg;
    else {
      io.err(USAGE);
      return 2;
    }
  }
  if (mapFile === undefined || world === undefined || badWorld) {
    io.err(USAGE);
    return 2;
  }

  try {
    const config = loadConfig(env);
    const store = new MapStore(worldDir(config.dataDir, world));
    const audit = new AuditLog(config.dataDir);
    const map = readMap(readJsonFile(mapFile));
    const log = logFile ? readLog(readJsonFile(logFile)) : emptyLog();
    const arranged = arrangedFile ? readArranged(readJsonFile(arrangedFile)) : emptySnapshot();
    const revision = await store.withLock(() => {
      const current = store.read();
      if (current.revision > 0 && !replace) {
        throw new Error(`the working copy is at revision ${current.revision}; add --replace to replace it (the old copy is kept as working-copy.prev.json)`);
      }
      const copy = store.commit({ map, log, arranged }, 'host-cli', now);
      audit.append({ at: copy.savedAt as string, action: 'import', world, accountId: 'host-cli', username: 'host-cli', revision: copy.revision });
      return copy.revision;
    });
    io.out(`imported ${map.continents.length} continents into ${world} as revision ${revision}`);
    return 0;
  } catch (e) {
    io.err(e instanceof ApiError ? `${e.message}${Array.isArray(e.extra.errors) ? ` ${(e.extra.errors as string[]).join(' ')}` : ''}` : (e as Error).message);
    return 1;
  }
}
