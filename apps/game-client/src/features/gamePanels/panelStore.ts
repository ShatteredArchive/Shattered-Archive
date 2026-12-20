// apps/game-client/src/features/gamePanels/panelStore.ts
//
// The player's panels, per character, in this browser. `savePanels` is the only write path.
import { PANEL_DEFAULTS, isKnownPanelType } from './panelTypes';
import type { PanelDefinition, PanelSettings, PanelType } from './panelTypes';

export const PANELS_STORAGE_KEY = 'shatteredArchive.panels.v1';

export const panelGeometryKey = (panelId: string): string => `shatteredArchive.panels.geometry.${panelId}`;
/** Where the panel's own window was. */
export const panelPopoutKey = (panelId: string): string => `${panelGeometryKey(panelId)}.popout`;

const NONE: PanelDefinition[] = [];
const cache = new Map<string, PanelDefinition[]>();
const listeners = new Set<() => void>();
let warned = false;

function emit(): void {
  for (const listener of [...listeners]) listener();
}

function warnOnce(): void {
  if (warned) return;
  warned = true;
  console.warn('[panels] could not save panels in this browser');
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Strict and structural: no coercion, arrays by order, objects by key whatever their order. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, i) => sameValue(item, b[i]));
  if (isRecord(a) && isRecord(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => k in b && sameValue(a[k], b[k]));
  }
  return false;
}

export function effectiveSettings(panel: PanelDefinition): PanelSettings {
  return { ...PANEL_DEFAULTS[panel.type], ...panel.settings };
}

/** A panel of a type this build does not know is kept, so a newer build finds it again. */
function withoutDefaults(panel: PanelDefinition): PanelDefinition {
  const defaults = isKnownPanelType(panel.type) ? PANEL_DEFAULTS[panel.type] : {};
  const settings = Object.fromEntries(
    Object.entries(panel.settings).filter(([key, value]) => !(key in defaults && sameValue(value, defaults[key]))),
  );
  return { ...panel, settings };
}

function readAll(): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(PANELS_STORAGE_KEY) ?? 'null');
    return isRecord(parsed) && isRecord(parsed.characters) ? parsed.characters : {};
  } catch {
    return {};
  }
}

function parsePanels(value: unknown): PanelDefinition[] {
  if (!Array.isArray(value)) return NONE;

  return value.filter(isRecord).flatMap((row) => {
    if (typeof row.id !== 'string' || typeof row.type !== 'string') return [];
    return [
      {
        ...row,
        title: typeof row.title === 'string' ? row.title : '',
        enabled: row.enabled !== false,
        settings: isRecord(row.settings) ? row.settings : {},
      } as PanelDefinition,
    ];
  });
}

/** The same array until something changes, as `useSyncExternalStore` needs. */
export function getPanels(characterKey: string | null): PanelDefinition[] {
  if (!characterKey) return NONE;

  let panels = cache.get(characterKey);
  if (!panels) {
    panels = parsePanels(readAll()[characterKey]);
    cache.set(characterKey, panels);
  }
  return panels;
}

export function savePanels(characterKey: string, panels: PanelDefinition[]): void {
  const next = panels.map(withoutDefaults);
  cache.set(characterKey, next);

  try {
    // Read again before writing: another tab may hold a different character.
    const characters = { ...readAll(), [characterKey]: next };
    window.localStorage.setItem(PANELS_STORAGE_KEY, JSON.stringify({ characters }));
  } catch {
    warnOnce();
  }
  emit();
}

function newId(): string {
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function addPanel(characterKey: string, type: PanelType, title = ''): PanelDefinition {
  const panel: PanelDefinition = { id: newId(), type, title, enabled: true, settings: {} };
  savePanels(characterKey, [...getPanels(characterKey), panel]);
  return panel;
}

export function updatePanel(characterKey: string, id: string, patch: Partial<Omit<PanelDefinition, 'id'>>): void {
  savePanels(
    characterKey,
    getPanels(characterKey).map((panel) => (panel.id === id ? { ...panel, ...patch } : panel)),
  );
}

export function updatePanelSettings(characterKey: string, id: string, patch: PanelSettings): void {
  const panel = getPanels(characterKey).find((p) => p.id === id);
  if (panel) updatePanel(characterKey, id, { settings: { ...panel.settings, ...patch } });
}

export function removePanel(characterKey: string, id: string): void {
  savePanels(
    characterKey,
    getPanels(characterKey).filter((panel) => panel.id !== id),
  );
  try {
    window.localStorage.removeItem(panelGeometryKey(id));
    window.localStorage.removeItem(panelPopoutKey(id));
  } catch {
    warnOnce();
  }
}

function onStorage(event: StorageEvent): void {
  if (event.key !== null && event.key !== PANELS_STORAGE_KEY) return;
  cache.clear();
  emit();
}

export function subscribePanels(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener('storage', onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('storage', onStorage);
  };
}

/** Test-only: forget what was read, as a reload would. */
export function __resetForTests(): void {
  cache.clear();
  warned = false;
}
