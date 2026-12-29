// apps/game-client/src/features/questing/questConfig.ts
//
// The quest tool's settings, in three layers (SETTINGS-10): the built-in defaults, then the USER's own defaults, then one
// CHARACTER's overrides. Each stored layer holds only what differs from the layer below it, so a default that changes later
// reaches everyone who never set that field (SETTINGS-01/02). Reading is `resolveConfig(characterKey)`; writing is
// `saveConfigPatch(layer, patch)` and `clearConfigField(layer, key)`; every route into storage goes through `normalizeConfig`.
//
// Storage: localStorage `questing-user-v1` and `questing-char-v1:<characterKey>` (JSON objects of overrides). The retired
// quest bot plugin's saved record is read once by `migratePluginRecord` and left exactly as it was.

/** Every setting. The string keys keep the strings the plugin stored (a number in a text field is a string). */
export type QuestConfig = {
  homeLocation: string;
  questDifficulty: string;
  startAlias: string;
  beeContainer: string;
  gemPouch: string;
  gemGoldThreshold: string;
  gemBluePrice: string;
  gemMaxPerVisit: string;
  autoRestart: boolean;
  debug: boolean;
  routeOverrides: string;
  refreshCommand: string;
  eggQpThreshold: string;
  eggContainer: string;
  moveRefreshBelow: string;
  buffRetries: string;
  requestDelaySeconds: string;
  avoidAreas: string;
  waitOutBackoff: boolean;
  travelBuffs: string;
  afterPickupRules: string;
  stepRooms: string;
  returnByRecall: boolean;
  returnToStart: boolean;
  restAtQuestMaster: boolean;
  afterQuestCommands: string;
  /** With Return by recall on, still walk by the map when that way to the task master is shorter than the recall and the home path. */
  walkWhenShorter: boolean;
  useShortcuts: boolean;
  normalByMap: boolean;
};

export type QuestConfigKey = keyof QuestConfig;

export const QUEST_DEFAULTS: Readonly<QuestConfig> = Object.freeze({
  // 'auto' = no choice of its own: the home comes from the character's clan or kingdom (questHome.ts); any home key is a choice
  homeLocation: 'auto',
  // Elite: the quest the owner plays (the request is `pq request find elite`, the route walks it); a Normal quest in an area the tables do not
  // know left the bot standing, so Normal is a choice, no longer the default
  questDifficulty: 'elite',
  startAlias: '',
  beeContainer: '',
  gemPouch: 'gem pouch',
  // the gold needed to stop at the gem merchant to buy (a blue gem is 550 gold); an old saved '600' differs from this, so it stays the player's own value
  gemGoldThreshold: '550',
  gemBluePrice: '550',
  gemMaxPerVisit: '10',
  autoRestart: true,
  debug: false,
  routeOverrides: '{}',
  refreshCommand: 'cast refresh',
  eggQpThreshold: '0',
  eggContainer: '',
  // movement at or below this percent of the maximum is refreshed before a walk (was a fixed third); casts that fail are retried this many times
  moveRefreshBelow: '33',
  buffRetries: '3',
  // seconds between clearing a quest and asking for the next (the game's own backoff, tracked in clearLedger.ts, can make it longer)
  requestDelaySeconds: '1',
  // areas an Elite quest is cleared at once for (as the game prints them: "Ivory Waste"); empty: none are avoided
  avoidAreas: '',
  // with no free clear left, clear an avoided quest anyway and wait the game's time (off: take the quest); on, since the player asked for the area to be avoided
  waitOutBackoff: true,
  // spells cast before a walk when the game has not said they are on, as the commands to send, comma separated (empty: none). Fly, pass door and
  // invisibility are known by their lines; any other command is cast once per quest
  travelBuffs: 'c fly, c pass, c invis self',
  // what to do once the item is in hand, per area (afterPickup.ts): JSON text, a list; none is built in
  afterPickupRules: '[]',
  // the room each step must be done in, by step name (stepRooms.ts): JSON text, an object; empty: no step is checked
  stepRooms: '{}',
  // after a pickup of any difficulty, recall and walk the home's path to the quest master (what the player does) instead of walking the whole way by the map
  returnByRecall: true,
  returnToStart: false,
  restAtQuestMaster: false,
  afterQuestCommands: '',
  // ... but when the map's way from where the bot stands is shorter than the home path from the recall room, walk it and skip the recall
  walkWhenShorter: true,
  // from the hall, cast the home's gate (when it has one) and let the map walk the rest; a failed cast or walk falls back to the usual path
  useShortcuts: true,
  // a Normal quest is walked by the map (nearest room first, the game's "I see no ..." marks a room empty); the path tables are the fallback
  normalByMap: true,
});

export const USER_LAYER_KEY = 'questing-user-v1';
export const CHARACTER_LAYER_PREFIX = 'questing-char-v1:';
export const MIGRATION_MARKER_KEY = 'questing-migrated-v1';
/** The key the plugin list is stored under (hooks/usePlugins.ts PLUGINS_STORAGE_KEY); the migration reads it and never writes it. */
const PLUGINS_KEY = 'shatteredArchive.plugins.installed';
const PLUGIN_ID = 'questbot';

/** Where a setting is written: the user's own defaults, or one character's overrides. */
export type QuestLayer = { kind: 'user' } | { kind: 'character'; characterKey: string };

const KEYS = Object.keys(QUEST_DEFAULTS) as QuestConfigKey[];

/**
 * The one function every stored or incoming config goes through: only known keys, only values of the key's type.
 * A number given for a text setting becomes its text ("600" and 600 are one setting); anything else of the wrong type is dropped.
 */
export function normalizeConfig(raw: unknown): Partial<QuestConfig> {
  const out: Record<string, string | boolean> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out as Partial<QuestConfig>;
  const source = raw as Record<string, unknown>;
  for (const key of KEYS) {
    if (!(key in source)) continue;
    const value = source[key];
    if (typeof QUEST_DEFAULTS[key] === 'boolean') {
      if (typeof value === 'boolean') out[key] = value;
    } else if (typeof value === 'string') {
      out[key] = value;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      out[key] = String(value);
    }
  }
  return out as Partial<QuestConfig>;
}

// ── storage ───────────────────────────────────────────────────────────────────

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readLayer(storageKey: string): Partial<QuestConfig> {
  try {
    const raw = storage()?.getItem(storageKey);
    if (!raw) return {};
    return normalizeConfig(JSON.parse(raw));
  } catch {
    return {};
  }
}

/** Returns false when the write did not happen (storage full, blocked or missing). */
function writeLayer(storageKey: string, layer: Partial<QuestConfig>): boolean {
  try {
    const store = storage();
    if (!store) return false;
    if (Object.keys(layer).length === 0) store.removeItem(storageKey);
    else store.setItem(storageKey, JSON.stringify(layer));
    return true;
  } catch {
    return false;
  }
}

const storageKeyOf = (layer: QuestLayer): string =>
  layer.kind === 'user' ? USER_LAYER_KEY : `${CHARACTER_LAYER_PREFIX}${layer.characterKey}`;

// ── resolving ─────────────────────────────────────────────────────────────────

const listeners = new Set<() => void>();
let cache = new Map<string, QuestConfig>();

function changed(): void {
  cache = new Map();
  for (const listener of Array.from(listeners)) {
    try {
      listener();
    } catch {
      console.warn('Quest settings: a listener failed.');
    }
  }
}

/** Called after any write to a layer, so a window or the running engine re-reads. */
export function subscribeConfig(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Defaults, then the user's, then (with a character) that character's. A fresh object each time the layers change; do not edit it. */
export function resolveConfig(characterKey: string | null = null): QuestConfig {
  const id = characterKey ?? '';
  const hit = cache.get(id);
  if (hit) return hit;
  const resolved: QuestConfig = {
    ...QUEST_DEFAULTS,
    ...readLayer(USER_LAYER_KEY),
    ...(characterKey ? readLayer(`${CHARACTER_LAYER_PREFIX}${characterKey}`) : {}),
  };
  cache.set(id, resolved);
  return resolved;
}

/** The layer a field's value comes from, for a label next to it in the window. */
export function sourceOf(key: QuestConfigKey, characterKey: string | null): 'character' | 'user' | 'default' {
  if (characterKey && key in readLayer(`${CHARACTER_LAYER_PREFIX}${characterKey}`)) return 'character';
  if (key in readLayer(USER_LAYER_KEY)) return 'user';
  return 'default';
}

/** What a field reads when the given layer has no value of its own. */
function belowLayer(layer: QuestLayer): QuestConfig {
  return layer.kind === 'user' ? { ...QUEST_DEFAULTS } : { ...QUEST_DEFAULTS, ...readLayer(USER_LAYER_KEY) };
}

/**
 * Saves a patch into one layer, keeping only what differs from the layer below (strict equality). A value equal to the layer below
 * removes the field from this layer, so it follows that layer again. Returns false when storage refused the write.
 */
export function saveConfigPatch(layer: QuestLayer, patch: Record<string, unknown>): boolean {
  const below = belowLayer(layer);
  const next: Partial<QuestConfig> = { ...readLayer(storageKeyOf(layer)) };
  const incoming = normalizeConfig(patch);
  for (const key of Object.keys(incoming) as QuestConfigKey[]) {
    const value = incoming[key] as never;
    if (value === below[key]) delete next[key];
    else (next as Record<string, unknown>)[key] = value;
  }
  const ok = writeLayer(storageKeyOf(layer), next);
  changed();
  return ok;
}

/** Removes one field from a layer, so it reads the layer below again. */
export function clearConfigField(layer: QuestLayer, key: QuestConfigKey): boolean {
  const next: Partial<QuestConfig> = { ...readLayer(storageKeyOf(layer)) };
  delete next[key];
  const ok = writeLayer(storageKeyOf(layer), next);
  changed();
  return ok;
}

/** Test and reset support: forget what was read. */
export function resetConfigCacheForTests(): void {
  cache = new Map();
  listeners.clear();
}

// ── migration from the retired plugin ─────────────────────────────────────────

/**
 * Carries the quest bot plugin's saved settings into the user layer, once. The plugin's record in the plugin list is read and
 * never written, whether or not the plugin was enabled; with no record nothing is written and nothing is marked, so a record
 * that arrives later (a cloud sync) is still picked up. A field the user layer already has is not overwritten.
 * Returns true when it migrated something.
 */
export function migratePluginRecord(): boolean {
  try {
    const store = storage();
    if (!store) return false;
    if (store.getItem(MIGRATION_MARKER_KEY)) return false;
    const raw = store.getItem(PLUGINS_KEY);
    if (!raw) return false;
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return false;
    const record = list.find((r) => r && typeof r === 'object' && (r as { id?: unknown }).id === PLUGIN_ID) as
      | { userConfig?: unknown }
      | undefined;
    if (!record) return false;

    const carried = normalizeConfig(record.userConfig);
    const existing = readLayer(USER_LAYER_KEY);
    const merged: Partial<QuestConfig> = { ...existing };
    for (const key of Object.keys(carried) as QuestConfigKey[]) {
      if (key in existing) continue;
      if (carried[key] === QUEST_DEFAULTS[key]) continue;
      (merged as Record<string, unknown>)[key] = carried[key];
    }
    if (!writeLayer(USER_LAYER_KEY, merged)) return false;
    store.setItem(MIGRATION_MARKER_KEY, '1');
    changed();
    return true;
  } catch {
    return false;
  }
}
