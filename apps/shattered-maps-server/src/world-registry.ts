import fs from 'node:fs';
import path from 'node:path';

import { notFound } from './errors.js';
import { FLAGS_FILE, FlagStore } from './flag-store.js';
import { MapStore, WORKING_COPY_FILE } from './map-store.js';
import { isWorldId, WORLDS, worldDir, type WorldDef } from './worlds.js';

/** One world's stores. */
export interface World {
  def: WorldDef;
  store: MapStore;
  flags: FlagStore;
}

/**
 * Both worlds' stores, built at start, each in its own folder under `worlds/`. `get` answers `undefined` for anything that is not a
 * known world id, so a route can refuse before it touches a path or a source.
 *
 * A single-world server kept `working-copy.json` and `flags.json` directly in the data folder. They belong to no world, so they are
 * never read, moved or deleted: one warning at start tells the host to import them with `import-map --world` (E11).
 */
export class WorldRegistry {
  private readonly worlds = new Map<string, World>();

  constructor(
    dataDir: string,
    warn: (message: string) => void = (m) => console.warn(m),
  ) {
    for (const def of WORLDS) {
      const dir = worldDir(dataDir, def.id);
      this.worlds.set(def.id, { def, store: new MapStore(dir), flags: new FlagStore(dir) });
    }
    const legacy = [WORKING_COPY_FILE, FLAGS_FILE].filter((name) => fs.existsSync(path.join(dataDir, name)));
    if (legacy.length > 0) {
      warn(`[maps-server] ${legacy.join(' and ')} from the single-world server sit in the data folder. They are not used and were not touched; load a world from its source, or import one with import-map --world.`);
    }
  }

  get(id: string): World | undefined {
    return isWorldId(id) ? this.worlds.get(id) : undefined;
  }

  list(): World[] {
    return WORLDS.map((def) => this.worlds.get(def.id) as World);
  }
}

/** The world a route names, or a 404 `no-such-world` before anything else about the request is looked at (E1). */
export function requireWorld(registry: WorldRegistry, id: unknown): World {
  const world = typeof id === 'string' ? registry.get(id) : undefined;
  if (!world) throw notFound('no-such-world', 'There is no such world.');
  return world;
}
