/** The shapes of the opponent card service (apps/opponent-card-server); docs/game/opponent-card.md. */
export interface FlaggedFight {
  lo: number;
  hi: number | null;
  reason: 'low' | 'high';
}

type Position = 'low' | 'mid' | 'high';

/** How a player compares, from the player export (apps/opponent-card-server/src/assess). */
export interface Assessment {
  /** Against the theoretical max; null: there is none to compare with. */
  flag: 'red' | 'unusual' | 'none' | null;
  why: string | null;
  /** A perfect-roll character of their race and class in the crafted set they likely wear, with no other gear. */
  theoretical: { hp: number; set: number } | null;
  levelPosition: Position | null;
  /** Others of the same level, race and class. */
  peers: number;
  peerPosition: Position | null;
  /** The export's reading count, which may be older than the card's. */
  readings: number;
}

/** Gear and damage the logs have shown, from the player export (apps/opponent-card-server/src/kit). */
export interface Kit {
  skins: { color: string; slots: string[] }[];
  types: { group: string; words: string[] }[];
  /** Skills and spells. */
  others: string[];
  risks: string[];
  weapons: { name: string; damage: string[]; risks: string[] }[];
}

export interface PlayerInfo {
  level?: number;
  race?: string;
  class?: string;
  org?: string;
  sex?: string;
  craft?: string;
  craftRank?: string;
  status?: string;
  team?: string;
  /** When the People plugin last saw them, in milliseconds. */
  lastSeen?: number;
  /** As the roster prints it. */
  lastLogin?: string;
  /** "roster": not in the People export. */
  source?: string;
  onRoster?: boolean;
}

export interface OpponentCard {
  player?: PlayerInfo | null;
  name: string;
  /** null: never seen defeated; `base` is then present. */
  low: number | null;
  /** null: no fight says where the life ends. */
  high: number | null;
  fights: number;
  used: number;
  flagged: FlaggedFight[];
  fewFights: boolean;
  /** From the condition bands; null when none was seen. */
  base: { low: number; likely: number; high: number; readings: number; decoys?: number } | null;
  /** Damage taken, healing included; `typical` is from defeats only. */
  absorbed: { typical: number | null; most: number };
  updatedAt: string;
  /** Absent or null without a player export. */
  assessment?: Assessment | null;
  kit?: Kit | null;
}

export interface ScanStatus {
  state: 'idle' | 'running' | 'done' | 'failed';
  done: number;
  total: number;
}
