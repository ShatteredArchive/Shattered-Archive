// apps/game-client/src/features/equipment/equipment-store.ts
import { canonicalConnectionId } from '../connection/connectionId';
import type {
  EquipmentPreferences,
  EquipmentSlot,
  EquipmentSlotState,
  EquipmentState,
  EquipmentSnapshot,
  EquipmentProfile,
  HotbarDockMode,
  EqSlot,
} from './equipment-types';
import { patchWorn, withoutItem, wornItems } from './worn';

const LS_KEY_STATE = 'shatteredArchive.equipment.state.v1';
const LS_KEY_PREFS = 'shatteredArchive.equipment.prefs.v1';
const LS_KEY_PROFILE = 'shatteredArchive.equipment.profile.v1';

/** `<prefix>:<connectionId>` is set once a character has taken over that server's record. */
const LS_KEY_ADOPTED = 'shatteredArchive.equipment.adopted.v1';

const DB_NAME = 'shatteredArchive.equipment';
const DB_VERSION = 2;

const STORE_STATE = 'equipment_state';
const STORE_PREFS = 'equipment_prefs';
const STORE_PROFILES = 'profiles';

function now(): number {
  return Date.now();
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function safeJsonParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function emptySlots(): EquipmentState['slots'] {
  return {
    wielded: null,
    secondary: null,
    shield: null,
    sheathed: null,
  };
}

/* ---------------- LocalStorage ---------------- */

function readAllStateFromLS(): Record<string, EquipmentState> {
  const parsed = safeJsonParse<Record<string, EquipmentState>>(window.localStorage.getItem(LS_KEY_STATE));
  return parsed && isRecord(parsed) ? (parsed as Record<string, EquipmentState>) : {};
}

function writeAllStateToLS(all: Record<string, EquipmentState>): boolean {
  try {
    window.localStorage.setItem(LS_KEY_STATE, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

function readAllPrefsFromLS(): Record<string, EquipmentPreferences> {
  const parsed = safeJsonParse<Record<string, EquipmentPreferences>>(window.localStorage.getItem(LS_KEY_PREFS));
  return parsed && isRecord(parsed) ? (parsed as Record<string, EquipmentPreferences>) : {};
}

function writeAllPrefsToLS(all: Record<string, EquipmentPreferences>): boolean {
  try {
    window.localStorage.setItem(LS_KEY_PREFS, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

function readAllProfilesFromLS(): Record<string, EquipmentProfile> {
  const parsed = safeJsonParse<Record<string, EquipmentProfile>>(window.localStorage.getItem(LS_KEY_PROFILE));
  return parsed && isRecord(parsed) ? (parsed as Record<string, EquipmentProfile>) : {};
}

function writeAllProfilesToLS(all: Record<string, EquipmentProfile>): boolean {
  try {
    window.localStorage.setItem(LS_KEY_PROFILE, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

/* ---------------- IndexedDB ---------------- */

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;

      if (!db.objectStoreNames.contains(STORE_STATE)) {
        db.createObjectStore(STORE_STATE, { keyPath: 'connectionId' });
      }
      if (!db.objectStoreNames.contains(STORE_PREFS)) {
        db.createObjectStore(STORE_PREFS, { keyPath: 'connectionId' });
      }
      if (!db.objectStoreNames.contains(STORE_PROFILES)) {
        const s = db.createObjectStore(STORE_PROFILES, { keyPath: 'connectionId' });
        s.createIndex('by_connection', 'connectionId', { unique: true });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readonly');
  const store = tx.objectStore(storeName);

  const req = store.get(key);
  const row = await new Promise<T | null>((resolve, reject) => {
    req.onsuccess = () => resolve((req.result ?? null) as T | null);
    req.onerror = () => reject(req.error);
  });

  await txDone(tx);
  return row;
}

async function idbPut<T>(storeName: string, row: T): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(row as unknown as Record<string, unknown>);
  await txDone(tx);
}

/* ---------------- In-memory + subscriptions ---------------- */

type Listener = () => void;

const mem = {
  stateByConn: typeof window !== 'undefined' ? readAllStateFromLS() : ({} as Record<string, EquipmentState>),
  prefsByConn: typeof window !== 'undefined' ? readAllPrefsFromLS() : ({} as Record<string, EquipmentPreferences>),
  profileByConn: typeof window !== 'undefined' ? readAllProfilesFromLS() : ({} as Record<string, EquipmentProfile>),
  listeners: new Set<Listener>(),
};

function emit() {
  for (const fn of mem.listeners) fn();
}

export function subscribeEquipment(fn: Listener): () => void {
  mem.listeners.add(fn);
  return () => mem.listeners.delete(fn);
}

/* ---------------- Getters ---------------- */

export function getEquipmentState(connectionId: string): EquipmentState {
  const existing = mem.stateByConn[connectionId];
  if (existing) return existing;

  const fresh: EquipmentState = {
    connectionId,
    slots: emptySlots(),
  };
  mem.stateByConn[connectionId] = fresh;
  writeAllStateToLS(mem.stateByConn);
  return fresh;
}

export function getEquipmentPrefs(connectionId: string): EquipmentPreferences {
  const existing = mem.prefsByConn[connectionId];
  if (existing) return existing;

  const fresh: EquipmentPreferences = {
    connectionId,
    hotbarDockMode: 'docked',
  };
  mem.prefsByConn[connectionId] = fresh;
  writeAllPrefsToLS(mem.prefsByConn);
  return fresh;
}

export function getEquipmentProfile(connectionId: string): EquipmentProfile {
  const existing = mem.profileByConn[connectionId];
  if (existing) return existing;

  const fresh: EquipmentProfile = {
    connectionId,
    aliases: {},
    sets: [],
    snapshot: undefined,
    activeSetId: undefined,
  };
  mem.profileByConn[connectionId] = fresh;
  writeAllProfilesToLS(mem.profileByConn);
  return fresh;
}

/* ---------------- Hydration ---------------- */

export async function hydrateEquipment(connectionId: string): Promise<void> {
  try {
    const row = await idbGet<EquipmentState>(STORE_STATE, connectionId);
    if (row) {
      mem.stateByConn[connectionId] = normalizeState(row);
      writeAllStateToLS(mem.stateByConn);
      emit();
    }
  } catch {
    // ignore
  }

  try {
    const row = await idbGet<EquipmentPreferences>(STORE_PREFS, connectionId);
    if (row) {
      mem.prefsByConn[connectionId] = normalizePrefs(row);
      writeAllPrefsToLS(mem.prefsByConn);
      emit();
    }
  } catch {
    // ignore
  }

  try {
    const row = await idbGet<EquipmentProfile>(STORE_PROFILES, connectionId);
    if (row) {
      mem.profileByConn[connectionId] = normalizeProfile(row);
      writeAllProfilesToLS(mem.profileByConn);
      emit();
    }
  } catch {
    // ignore
  }
}

/* ---------------- Adoption of the per-server record ---------------- */

const adopting = new Set<string>();

async function saveRow(storeName: string, row: object): Promise<void> {
  try {
    await idbPut(storeName, row);
  } catch {
    // ignore
  }
}

/**
 * Equipment used to be kept per server. The first character to log in on a server takes a COPY of that record; the old
 * record stays, so an earlier build still reads it. Anything the character already has is left alone.
 */
export async function adoptEquipmentRecord(connectionId: string, characterKey: string): Promise<void> {
  const marker = `${LS_KEY_ADOPTED}:${connectionId}`;
  if (adopting.has(connectionId)) return;
  try {
    if (window.localStorage.getItem(marker) !== null) return;
  } catch {
    return; // without the marker "once" cannot be promised
  }

  adopting.add(connectionId);
  try {
    await hydrateEquipment(connectionId);
    await hydrateEquipment(characterKey);

    const copy = <T extends object>(row: T): T => ({
      ...(JSON.parse(JSON.stringify(row)) as T),
      connectionId: characterKey,
    });
    const writes: Array<Promise<void>> = [];
    let stored = true;

    // A getter may already have created an empty record for the character; only real content is kept.
    const state = mem.stateByConn[connectionId];
    const ownState = mem.stateByConn[characterKey];
    if (state && !(ownState && (ownState.lastEqAt !== undefined || Object.values(ownState.slots).some(Boolean)))) {
      const next = copy(state);
      mem.stateByConn[characterKey] = next;
      stored = writeAllStateToLS(mem.stateByConn) && stored;
      writes.push(saveRow(STORE_STATE, next));
    }

    const profile = mem.profileByConn[connectionId];
    const own = mem.profileByConn[characterKey];
    if (profile && !(own && (own.snapshot || own.sets.length > 0 || Object.keys(own.aliases).length > 0))) {
      const next = copy(profile);
      mem.profileByConn[characterKey] = next;
      stored = writeAllProfilesToLS(mem.profileByConn) && stored;
      writes.push(saveRow(STORE_PROFILES, next));
    }

    const prefs = mem.prefsByConn[connectionId];
    if (prefs && mem.prefsByConn[characterKey]?.hotbarDockMode !== 'floating') {
      const next = copy(prefs);
      mem.prefsByConn[characterKey] = next;
      stored = writeAllPrefsToLS(mem.prefsByConn) && stored;
      writes.push(saveRow(STORE_PREFS, next));
    }

    emit();
    await Promise.all(writes);

    if (stored) {
      try {
        window.localStorage.setItem(marker, characterKey);
      } catch {
        console.warn('[equipment-store] could not record the adoption');
      }
    }
  } finally {
    adopting.delete(connectionId);
  }
}

function normalizeState(input: EquipmentState): EquipmentState {
  const slots = input?.slots ?? ({} as unknown as Record<string, unknown>);

  const normSlot = (slot: EquipmentSlot): EquipmentSlotState | null => {
    const s = (slots as unknown as Record<string, unknown>)[slot] as unknown;
    if (!isRecord(s) || typeof s.text !== 'string') return null;

    return {
      slot,
      text: s.text,
      updatedAt: Number.isFinite(s.updatedAt) ? Number(s.updatedAt) : now(),
      dirty: !!s.dirty,
    };
  };

  return {
    connectionId: canonicalConnectionId(String(input.connectionId ?? '')),
    lastEqAt: Number.isFinite(input.lastEqAt) ? Number(input.lastEqAt) : undefined,
    slots: {
      wielded: normSlot('wielded'),
      secondary: normSlot('secondary'),
      shield: normSlot('shield'),
      sheathed: normSlot('sheathed'),
    },
  };
}

function normalizePrefs(input: EquipmentPreferences): EquipmentPreferences {
  const mode = input?.hotbarDockMode;
  const hotbarDockMode: HotbarDockMode = mode === 'floating' ? 'floating' : 'docked';

  return {
    connectionId: canonicalConnectionId(String(input.connectionId ?? '')),
    hotbarDockMode,
  };
}

function normalizeProfile(input: EquipmentProfile): EquipmentProfile {
  return {
    connectionId: canonicalConnectionId(String(input.connectionId ?? '')),
    aliases: isRecord(input.aliases) ? (input.aliases as Record<string, string>) : {},
    sets: Array.isArray(input.sets) ? input.sets : [],
    snapshot: isRecord(input.snapshot) ? (input.snapshot as unknown as EquipmentSnapshot) : undefined,
    activeSetId: typeof input.activeSetId === 'string' ? input.activeSetId : undefined,
  };
}

/* ---------------- Mutations ---------------- */

function applySlotPatch(
  prevSlots: EquipmentState['slots'],
  patch: Partial<Record<EquipmentSlot, string>>,
  ts: number,
  dirty: boolean,
): EquipmentState['slots'] {
  const nextSlots: EquipmentState['slots'] = { ...prevSlots };

  const applyIfProvided = (slot: EquipmentSlot) => {
    if (!(slot in patch)) return;

    const raw = patch[slot];
    const text = String(raw ?? '').trim();

    if (!text) {
      nextSlots[slot] = null;
      return;
    }

    nextSlots[slot] = {
      slot,
      text,
      updatedAt: ts,
      dirty,
    };
  };

  applyIfProvided('wielded');
  applyIfProvided('secondary');
  applyIfProvided('shield');
  applyIfProvided('sheathed');

  return nextSlots;
}

/**
 * Authoritative hotbar update (from eq capture).
 * - dirty: false
 * - updates lastEqAt
 */
export async function setEquipmentFromEq(
  connectionId: string,
  slots: Partial<Record<EquipmentSlot, string>>,
): Promise<void> {
  const prev = getEquipmentState(connectionId);
  const ts = now();

  const next: EquipmentState = {
    connectionId,
    slots: applySlotPatch(prev.slots, slots, ts, false),
    lastEqAt: ts,
  };

  mem.stateByConn[connectionId] = next;
  writeAllStateToLS(mem.stateByConn);
  emit();

  try {
    await idbPut(STORE_STATE, next);
  } catch {
    // ignore
  }
}

/**
 * Advisory hotbar update (from live deltas).
 * - dirty: true
 * - does NOT touch lastEqAt
 */
export async function setEquipmentFromDelta(
  connectionId: string,
  slots: Partial<Record<EquipmentSlot, string>>,
): Promise<void> {
  const prev = getEquipmentState(connectionId);
  const ts = now();

  const next: EquipmentState = {
    ...prev,
    connectionId,
    slots: applySlotPatch(prev.slots, slots, ts, true),
    // keep lastEqAt as-is
  };

  mem.stateByConn[connectionId] = next;
  writeAllStateToLS(mem.stateByConn);
  emit();

  try {
    await idbPut(STORE_STATE, next);
  } catch {
    // ignore
  }
}

export async function setEqSnapshot(connectionId: string, snapshot: EquipmentSnapshot): Promise<void> {
  console.debug('[equipment-store] setEqSnapshot', {
    connectionId,
    updatedAt: snapshot?.updatedAt,
    slotsCount: snapshot?.slots ? Object.keys(snapshot.slots).length : 0,
    allLinesCount: snapshot?.allLines?.length ?? 0,
    sampleLines: (snapshot?.allLines ?? []).slice(0, 3),
  });

  const prev = getEquipmentProfile(connectionId);

  const next: EquipmentProfile = {
    ...prev,
    connectionId,
    snapshot,
  };

  mem.profileByConn[connectionId] = next;
  writeAllProfilesToLS(mem.profileByConn);
  emit();

  try {
    await idbPut(STORE_PROFILES, next);
  } catch {
    // ignore
  }
}

/**
 * Deltas may optimistically patch the snapshot between eq captures.
 * eq remains the most authoritative refresh.
 */
export async function patchEqSnapshot(
  connectionId: string,
  patch: Partial<Record<EqSlot, string | null>>,
): Promise<void> {
  const prev = getEquipmentProfile(connectionId);
  const ts = now();

  const existing = prev.snapshot;
  const nextSnapshot: EquipmentSnapshot = existing
    ? {
        ...existing,
        updatedAt: ts,
        slots: { ...existing.slots },
        allLines: existing.allLines ?? [],
      }
    : {
        updatedAt: ts,
        slots: {} as EquipmentSnapshot['slots'],
        allLines: [],
      };

  for (const [slot, value] of Object.entries(patch) as Array<[EqSlot, string | null]>) {
    if (value == null) {
      delete (nextSnapshot.slots as unknown as Record<string, unknown>)[slot];
      continue;
    }

    (nextSnapshot.slots as unknown as Record<string, unknown>)[slot] = {
      slot,
      rawLine: String(value),
      updatedAt: ts,
    };
  }

  const rebuiltLines: string[] = [];
  const entries = Object.values(nextSnapshot.slots) as unknown[];
  for (const it of entries) {
    if (!isRecord(it)) continue;
    const slot = it.slot;
    const rawLine = it.rawLine;
    if (typeof slot === 'string' && typeof rawLine === 'string') {
      rebuiltLines.push(`<${slot}> ${rawLine}`);
    }
  }
  nextSnapshot.allLines = rebuiltLines;

  nextSnapshot.worn = patchWorn(existing ? wornItems(existing) : [], patch, ts);

  await saveProfile({ ...prev, connectionId, snapshot: nextSnapshot });
}

/** A "You stop using" message names the item, which is the only way to tell two rings apart. */
export async function removeWornItem(connectionId: string, item: string): Promise<void> {
  const prev = getEquipmentProfile(connectionId);
  if (!prev.snapshot) return;

  const worn = wornItems(prev.snapshot);
  const next = withoutItem(worn, item);
  if (next !== worn) await saveProfile({ ...prev, connectionId, snapshot: { ...prev.snapshot, updatedAt: now(), worn: next } });
}

async function saveProfile(nextProfile: EquipmentProfile): Promise<void> {
  mem.profileByConn[nextProfile.connectionId] = nextProfile;
  writeAllProfilesToLS(mem.profileByConn);
  emit();

  try {
    await idbPut(STORE_PROFILES, nextProfile);
  } catch {
    // ignore
  }
}

export async function setHotbarDockMode(connectionId: string, mode: HotbarDockMode): Promise<void> {
  const prev = getEquipmentPrefs(connectionId);
  const next: EquipmentPreferences = { ...prev, hotbarDockMode: mode };

  mem.prefsByConn[connectionId] = next;
  writeAllPrefsToLS(mem.prefsByConn);
  emit();

  try {
    await idbPut(STORE_PREFS, next);
  } catch {
    // ignore
  }
}
