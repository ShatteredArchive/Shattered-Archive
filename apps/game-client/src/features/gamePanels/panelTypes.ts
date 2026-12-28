// apps/game-client/src/features/gamePanels/panelTypes.ts

export const PANEL_TYPES = ['inventory', 'abilities', 'buffs', 'negative'] as const;
export type PanelType = (typeof PANEL_TYPES)[number];

export const PANEL_TYPE_LABELS: Record<PanelType, string> = {
  inventory: 'Inventory',
  abilities: 'Abilities',
  buffs: 'Critical buffs',
  negative: 'Negative effects',
};

export const PANEL_TYPE_HINTS: Record<PanelType, string> = {
  inventory: 'Carried items and worn equipment.',
  abilities: 'Your skills, spells and songs, with their costs.',
  buffs: 'The buffs you choose to watch, and which of them are missing.',
  negative: 'Harmful effects on your character.',
};

export type PanelSettings = Record<string, unknown>;

/** Only settings that differ from these are stored. */
export const PANEL_DEFAULTS: Record<PanelType, PanelSettings> = {
  inventory: { hidden: [] },
  abilities: { groupBy: 'type', order: [], hidden: [], namesOnly: [], resources: [] },
  buffs: { names: [] },
  negative: {},
};

export type PanelDefinition = {
  id: string;
  type: PanelType;
  /** The player's own title; empty shows the type's name. */
  title: string;
  enabled: boolean;
  settings: PanelSettings;
};

export type PanelBodyProps = {
  characterKey: string;
  /** The defaults of the type with the stored values over them. */
  settings: PanelSettings;
  /** Stores a change to this panel's settings. */
  onSettings: (patch: PanelSettings) => void;
};

export function isKnownPanelType(type: string): type is PanelType {
  return (PANEL_TYPES as readonly string[]).includes(type);
}

export function panelTitle(panel: PanelDefinition): string {
  return panel.title.trim() || PANEL_TYPE_LABELS[panel.type];
}
