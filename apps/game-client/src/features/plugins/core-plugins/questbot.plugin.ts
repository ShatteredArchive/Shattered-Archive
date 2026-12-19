// apps/game-client/src/features/plugins/core-plugins/questbot.plugin.ts
//
// Automates the full DSL quest cycle:
//   pq start  → walk to quest master → request quest → parse assignment
//             → navigate to area → comb for item → turn in → rest
//
// Adapted from QuestBot.lua (DSL community).
//
// Aliases:
//   pq start        — enable and begin questing
//   pq stop         — disable, reset state
//   pq status       — print current state
//   pq debug        — toggle debug logging
//   pq stats        — print session / all-time / per-area stats
//   pq stats reset  — wipe all stored stats
//   pq route list [filter] | show <id> | set <id> <cmd;cmd;…> | reset <id|all>
//                   — edit the built-in routes; an edit overrides one route, reset goes back to the default

import type { IPluginModule, PluginRuntimeApi } from '@shatteredarchive/types-client';
import {
  type AreaRecord,
  type AllTimeRecord,
  type SessionRecord,
  finalizeSession,
  incrementSessionCount,
  loadAllAreaStats,
  loadAllTime,
  recordQuestCompletion,
  resetStats,
} from './questbot-stats-idb';
import { mayStartAutomation } from '../../emergencyStop/emergencyStop';
import { directionsOf, setQuestMasterPathProvider } from '../../questMasterPath';
import { questWalk, type QuestWalk } from '../../questWalk';
import {
  createColourLines,
  isQuestCleared,
  isQuestItemPickup,
  isQuestStep,
  parseQuestHint,
  parseQuestKind,
  parseStolenItem,
  parseUncovered,
  type QuestKind,
} from '../../worldmap/route/questLine';
import { automationHoldLabels, hasAutomationHolds, whenAutomationClear } from '../../automationWait/automationWait';
import { persistPluginConfigPatch } from '../pluginConfigPersist';
import { applyAreaOverrides, applyHallOverrides, buildRouteCatalog } from './questbot-routes';
import {
  isRouteCustomized,
  parseRouteOverrides,
  stringifyRouteOverrides,
  validateCommands,
  withRoute,
  withoutRoute,
  type RouteOverrides,
} from '../routeOverrides';

// ── Helpers ──────────────────────────────────────────────────────────────────

/** The last word of a name: the keyword `get all.<keyword>` takes. */
function lastWord(name: string): string {
  return name.slice(name.lastIndexOf(' ') + 1);
}

function stripAnsi(s: string): string {
  if (!s || !s.includes('\x1b')) return s;
  return s.replace(/\[[0-9;]*m/g, '');
}

// ── Stats display helpers ─────────────────────────────────────────────────────

function quoteArg(s: string): string {
  return s.includes(' ') ? `'${s}'` : s;
}

function fmtN(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function fmtMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}h ${m % 60}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

function fmtTime(ts: number): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function fmtDate(ts: number): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleDateString('en-CA');
}

function qph(totalQp: number, totalMs: number): string {
  if (totalMs < 1000) return '—';
  return fmtN((totalQp / totalMs) * 3_600_000);
}

function buildStatsLines(session: SessionRecord | null, at: AllTimeRecord, areas: AreaRecord[]): string[] {
  const lines: string[] = [];

  if (session) {
    const wallMs = (session.endedAt || Date.now()) - session.startedAt;
    lines.push(`{C[QuestBot] ── Session ───────────────────────────────────{x`);
    lines.push(
      `  Started {w${fmtTime(session.startedAt)}{x   Duration {W${fmtMs(wallMs)}{x   Quests {W${fmtN(session.questCount)}{x`,
    );
    if (session.questCount > 0) {
      const avgQp = Math.round(session.totalQp / session.questCount);
      const avgGold = Math.round(session.totalGold / session.questCount);
      const avgMs = Math.round(session.totalQuestMs / session.questCount);
      lines.push(`  Earned  {W${fmtN(session.totalQp)}{x QP   {W${fmtN(session.totalGold)}{x gold`);
      lines.push(`  /quest  {W${fmtN(avgQp)}{x QP   {W${fmtN(avgGold)}{x gold   {W${fmtMs(avgMs)}{x avg`);
      lines.push(`  Rate    {W${qph(session.totalQp, wallMs)}{x QP/hr`);
    } else {
      lines.push(`  {w(no quests completed yet){x`);
    }
  } else {
    lines.push(`{C[QuestBot] No active session{x`);
  }

  if (at.questCount > 0) {
    const avgQp = Math.round(at.totalQp / at.questCount);
    const avgGold = Math.round(at.totalGold / at.questCount);
    const avgMs = Math.round(at.totalQuestMs / at.questCount);
    lines.push(`{C[QuestBot] ── All Time ──────────────────────────────────{x`);
    lines.push(
      `  {W${fmtN(at.sessionCount)}{x sessions   {W${fmtN(at.questCount)}{x quests   since {w${fmtDate(at.firstQuestAt)}{x`,
    );
    lines.push(`  Earned  {W${fmtN(at.totalQp)}{x QP   {W${fmtN(at.totalGold)}{x gold`);
    lines.push(`  /quest  {W${fmtN(avgQp)}{x QP   {W${fmtN(avgGold)}{x gold   {W${fmtMs(avgMs)}{x avg`);
  }

  if (areas.length > 0) {
    lines.push(`{C[QuestBot] ── Areas (by quests) ───────────────────────{x`);
    for (const a of areas.slice(0, 15)) {
      const avgQp = a.questCount > 0 ? Math.round(a.totalQp / a.questCount) : 0;
      const avgMs = a.questCount > 0 ? Math.round(a.totalQuestMs / a.questCount) : 0;
      const name = a.name.length > 20 ? a.name.slice(0, 19) + '…' : a.name.padEnd(20);
      lines.push(
        `  {W${name}{x  ${String(a.questCount).padStart(4)} q   ${fmtN(a.totalQp).padStart(8)} QP   ${fmtN(avgQp).padStart(5)}/q   ${fmtMs(avgMs)} avg`,
      );
    }
  }

  return lines;
}

// ── Item map ──────────────────────────────────────────────────────────────────
// Maps the full item name from the quest dialogue to the in-game keyword.

const ITEM_KEYWORDS: Record<string, string> = {
  'a valuable painting': 'painting',
  'a bright green emerald': 'emerald',
  'the crown jewels': 'crown',
  "the king's sceptre": 'sceptre',
  'a blue diamond shard': 'shard',
};

// Strings that signal successful pickup of any quest item.
const PICKUP_PATTERNS = [
  'You get a valuable painting.',
  'You get the Crown Jewels.',
  "You get the King's sceptre.",
  'You get a bright green emerald.',
  'You get a Blue diamond shard.',
];

// ── Character home paths ──────────────────────────────────────────────────────

type HomeKey = 'wargar' | 'thaxanos' | 'shadow' | 'darkonin' | 'verm';

const HOME_LABELS: Record<HomeKey, string> = {
  wargar: 'Wargar',
  thaxanos: 'Thaxanos',
  shadow: 'Shadow (New Thalos)',
  darkonin: 'Darkonin',
  verm: 'Verminasia',
};

type CharacterPaths = {
  quest_master: string[];
  to_quest_master: string[];
  to_resting_room: string[];
  rest_command: string[];
  justice_bind: string[];
  icewall_port: string[];
  alth_port: string[];
  alth_arena: string[];
  tropica_port: string[];
  succubus: string[];
  // Navigation from pq complete to gem merchant, including the buy command.
  // Leave empty to skip the gem step entirely.
  gem_merchant: string[];
};

const shadowHallFromRecall = ['s', 'e', 'e', 'e', 's', 's', 's', 's', 's', 's'];
// Eclipse Tower, west of the trail: the MIRROR leads to Chamber of Repose (the orb leads to the other hall, Chamber of Rest).
const eclipseTowerEntranceToResting = ['open west', 'w', 'u', 'enter mirror'];
// Chamber of Repose -> mirror -> Eclipse Tower -> down -> Gateway -> back out along the recall trail.
const shadowHallExitToRecall = [
  'enter mirror',
  'd',
  'open east',
  'e',
  'n',
  'n',
  'n',
  'n',
  'n',
  'n',
  'w',
  'w',
  'w',
  'n',
];
// Recall (A Dusty Trail near a Stone Wall) -> Room of Holy Ceremony: one step south to Dusty Trail Leading to Northern Gates (the old
// recall room), through Northern Gates to King's Way, then the LONG way: west along King's Way, south round the moat, east, and in
// by Palace Gates to the temple. Do NOT go south at King's Way: that is the drawbridge, and it leads into the palace (Palace Gates
// there is a different room, whose west door is the stable hands' quarters). Walked 33 times in the logs (2026-04 .. 2026-12-06) with
// no door on it but the gate south of the trail's end, which is sometimes shut; `open` on an open one does no harm.
const shadowQuestMasterFromRecall = [
  ...['s', 'open south', 's', 's'], // recall -> trail's end -> (gate) -> Northern Gates -> King's Way
  ...['w', 'w', 'w', 's', 's', 's', 's', 's', 's'], // west along King's Way, south round the moat
  ...['e', 'e', 'e', 's', 's', 'w', 's'], // east, then to Palace Gates and in
  ...['e', 'e', 'n', 'n', 'n', 'w'], // Temple Courtyard -> Temple of Darkness -> Room of Holy Ceremony
];
// Quest master -> The Umbral Gateway, the portal room (its only walking exit is south): out through the city and the east gate to the
// Eclipse Tower (walked ~200 times), then up and through the mirror, as from the recall room.
const shadowQuestMasterToPortalRoom = [
  ...['se', 's', 's', 's', 's', 'e', 'e', 'e', 'e', 'e', 's'],
  ...eclipseTowerEntranceToResting,
  'n',
];
const gemMerchantFromVermTaskMaster = ['e', 's', 's', 's', 's', 's', 'w', 'n'];
const HOME_PATHS: Record<HomeKey, CharacterPaths> = {
  wargar: {
    quest_master: [
      'd',
      'n',
      'ne',
      'nw',
      'nw',
      'nw',
      'w',
      'n',
      'n',
      'e',
      'e',
      'n',
      'n',
      'n',
      'n',
      'n',
      'n',
      'w',
      'w',
      's',
    ],
    to_quest_master: [
      'stand',
      'c fly',
      'c sanc',
      'c pass',
      'e',
      'd',
      's',
      'u',
      'n',
      'ne',
      'nw',
      'nw',
      'nw',
      'w',
      'n',
      'n',
      'e',
      'e',
      'n',
      'n',
      'n',
      'n',
      'n',
      'n',
      'w',
      'w',
      's',
      'pq request find',
    ],
    to_resting_room: [
      'n',
      'e',
      'e',
      's',
      's',
      's',
      's',
      's',
      's',
      'w',
      'w',
      's',
      's',
      'e',
      'se',
      'se',
      'se',
      'sw',
      's',
      'd',
      'n',
      'u',
      'w',
    ],
    rest_command: ['land', 'wear helm', 'rest pew'],
    justice_bind: [
      'n',
      'e',
      'e',
      's',
      's',
      's',
      's',
      's',
      's',
      'w',
      'w',
      's',
      's',
      'e',
      'se',
      'se',
      'se',
      'sw',
      's',
      'd',
      'n',
      'u',
      'w',
      'stand',
      'w',
      'enter ark',
      'e',
      'e',
      'e',
      'e',
      'e',
    ],
    icewall_port: [
      'n',
      'e',
      'e',
      's',
      's',
      's',
      's',
      's',
      's',
      'w',
      'w',
      's',
      's',
      'e',
      'se',
      'se',
      'se',
      'sw',
      's',
      'd',
      'n',
      'u',
      'w',
      'stand',
      'w',
      'enter ice',
    ],
    alth_port: [
      'n',
      'e',
      'e',
      's',
      's',
      's',
      's',
      's',
      's',
      'w',
      'w',
      's',
      's',
      'e',
      'se',
      'se',
      'se',
      'sw',
      's',
      'd',
      'n',
      'u',
      'w',
      'stand',
      'w',
      'enter new',
    ],
    alth_arena: [
      'n',
      'e',
      'e',
      's',
      's',
      's',
      's',
      's',
      's',
      'w',
      'w',
      's',
      's',
      'e',
      'se',
      'se',
      'se',
      'sw',
      's',
      'd',
      'n',
      'u',
      'w',
      'stand',
      'w',
      'enter gaming',
      'enter portal',
    ],
    tropica_port: [
      'n',
      'e',
      'e',
      's',
      's',
      's',
      's',
      's',
      's',
      'w',
      'w',
      's',
      's',
      'e',
      'se',
      'se',
      'se',
      'sw',
      's',
      'd',
      'n',
      'u',
      'w',
      'stand',
      'w',
      'enter tropica',
    ],
    succubus: ['c gate bloody nose'],
    gem_merchant: [],
  },
  thaxanos: {
    quest_master: ['n', 'n', 'n', 'n', 'e', 's'],
    to_quest_master: ['stand', 'c fly', 'c sanc', 'c pass', 's', 's', 'pq request find'],
    to_resting_room: ['n', 'n'],
    rest_command: ['wear helm', 'rest slab'],
    justice_bind: [
      'n',
      'w',
      'w',
      'w',
      'w',
      's',
      's',
      's',
      's',
      'e',
      'e',
      'n',
      'd',
      'e',
      'e',
      'enter ark',
      'e',
      'e',
      'e',
      'e',
      'e',
    ],
    icewall_port: ['n', 'w', 'w', 'w', 'w', 's', 's', 's', 's', 'e', 'e', 'n', 'd', 'e', 'e', 'enter ice'],
    alth_port: ['n', 'w', 'w', 'w', 'w', 's', 's', 's', 's', 'e', 'e', 'n', 'd', 'e', 'e', 'enter new'],
    alth_arena: [
      'n',
      'w',
      'w',
      'w',
      'w',
      's',
      's',
      's',
      's',
      'e',
      'e',
      'n',
      'd',
      'e',
      'e',
      'enter gaming',
      'enter portal',
    ],
    tropica_port: ['n', 'w', 'w', 'w', 'w', 's', 's', 's', 's', 'e', 'e', 'n', 'd', 'e', 'e', 'enter tropica'],
    succubus: ['c gate bloody nose'],
    gem_merchant: [],
  },
  shadow: {
    quest_master: shadowQuestMasterFromRecall,
    to_quest_master: [
      'stand',
      'c fly',
      'c pass',
      ...shadowHallExitToRecall,
      ...shadowQuestMasterFromRecall,
      'pq request find',
    ],
    to_resting_room: [...shadowHallFromRecall, ...eclipseTowerEntranceToResting],
    rest_command: ['wear helm', 'land', 'rest blanket'],
    justice_bind: [...shadowQuestMasterToPortalRoom, 'enter ark', 'e', 'e', 'e', 'e', 'e'],
    icewall_port: [...shadowQuestMasterToPortalRoom, 'enter ice'],
    alth_port: [...shadowQuestMasterToPortalRoom, 'enter alth'],
    alth_arena: [...shadowQuestMasterToPortalRoom, 'enter gaming', 'enter portal'],
    tropica_port: [...shadowQuestMasterToPortalRoom, 'enter tropica'],
    succubus: ['c gate bloody nose'],
    gem_merchant: [...gemMerchantFromVermTaskMaster, 'buy blue'],
  },
  darkonin: {
    quest_master: ['e', 'e'],
    to_quest_master: ['stand', 'c fly', 'c pass', 'c sanc', 's', 'e', 'pq request find'],
    to_resting_room: ['w', 'n'],
    rest_command: ['stand'],
    justice_bind: ['w', 's', 's', 's', 'w', 'n', 'n', 'w', 'n', 'enter ark', 'e', 'e', 'e', 'e', 'e'],
    icewall_port: ['w', 's', 's', 's', 'w', 'n', 'n', 'w', 'n', 'enter ice'],
    alth_port: ['w', 's', 's', 's', 'w', 'n', 'n', 'w', 'n', 'enter alth'],
    alth_arena: ['w', 's', 's', 's', 'w', 'n', 'n', 'w', 'n', 'enter gaming', 'enter portal'],
    tropica_port: ['w', 's', 's', 's', 'w', 'n', 'n', 'w', 'n', 'enter tropica'],
    succubus: ['c gate bloody nose'],
    gem_merchant: [],
  },
  verm: {
    quest_master: ['n', 'nw'],
    to_quest_master: ['stand', 'c fly', 'c pass', 'c sanc', 's', 'e', 'pq request find'],
    to_resting_room: ['se', 's', 's', 'w', 'w', 'n', 'e', 'n', 'n', 'w', 'w', 'w', 'n', 'n', 'n', 'n', 'n', 'w', 'w'],
    rest_command: ['land', 'wear helm', 'rest cot'],
    justice_bind: [
      'se',
      's',
      's',
      'w',
      'w',
      'n',
      'e',
      'n',
      'n',
      'w',
      'w',
      'w',
      'n',
      'n',
      'n',
      'n',
      'n',
      'w',
      'w',
      'w',
      'd',
      'enter ark',
      'e',
      'e',
      'e',
      'e',
      'e',
    ],
    icewall_port: [
      'se',
      's',
      's',
      'w',
      'w',
      'n',
      'e',
      'n',
      'n',
      'w',
      'w',
      'w',
      'n',
      'n',
      'n',
      'n',
      'n',
      'w',
      'w',
      'w',
      'd',
      'enter ice',
    ],
    alth_port: [
      'se',
      's',
      's',
      'w',
      'w',
      'n',
      'e',
      'n',
      'n',
      'w',
      'w',
      'w',
      'n',
      'n',
      'n',
      'n',
      'n',
      'w',
      'w',
      'w',
      'd',
      'enter alth',
    ],
    alth_arena: [
      'se',
      's',
      's',
      'w',
      'w',
      'n',
      'e',
      'n',
      'n',
      'w',
      'w',
      'w',
      'n',
      'n',
      'n',
      'n',
      'n',
      'w',
      'w',
      'w',
      'd',
      'enter gaming',
      'enter portal',
    ],
    tropica_port: [
      'se',
      's',
      's',
      'w',
      'w',
      'n',
      'e',
      'n',
      'n',
      'w',
      'w',
      'w',
      'n',
      'n',
      'n',
      'n',
      'n',
      'w',
      'w',
      'w',
      'd',
      'enter tropica',
    ],
    succubus: ['c gate bloody nose'],
    gem_merchant: [],
  },
};

// ── Quest area database ───────────────────────────────────────────────────────

type QuestArea = {
  start_point: keyof CharacterPaths;
  start_to_area: string[];
  walk_paths: Record<string, string[]>;
};

const QUEST_AREAS: Record<string, QuestArea> = {
  'gahboom hill': {
    start_point: 'justice_bind',
    start_to_area: [
      'wear bees',
      's',
      's',
      's',
      'e',
      's',
      's',
      'w',
      'w',
      's',
      's',
      's',
      's',
      'e',
      's',
      'e',
      'open n',
      'n',
      'n',
      'n',
      'n',
      'w',
      'w',
      'w',
      's',
      'se',
      'e',
      'se',
      'se',
      'n',
      'ne',
      'nw',
      'sw',
      's',
      'e',
      'open n',
      'n',
      'open n',
      'n',
      'open n',
      'n',
      'open n',
      'n',
      'open n',
      'n',
      'open n',
      'n',
      'd',
    ],
    walk_paths: {
      'philosophy guild': ['open e', 'e', 'e', 'e', 'e', 'e', 'e', 'n', 'w', 'w', 'w', 'w', 'w', 's'],
      'an uneven, hot corridor': [
        'd',
        'open n',
        'n',
        'n',
        'se',
        'se',
        'e',
        'nw',
        'nw',
        'e',
        'e',
        'open s',
        's',
        'open s',
        's',
        'e',
      ],
      'a stone slab platform in fling-fall cavern': ['d'],
      'a room of mirrors': [
        'open w',
        'w',
        'open w',
        'w',
        'open w',
        'w',
        'nw',
        'open s',
        's',
        'nw',
        'open e',
        'e',
        'sw',
        'ne',
        'open n',
        'n',
      ],
      'a long bare hallway': ['open e', 'e', 'e', 'e', 'e', 'e'],
    },
  },
  'elemental planes': {
    start_point: 'succubus',
    start_to_area: ['d', 'd', 'w', 'w', 'w', 'w', 'd', 'd', 'd', 'd', 'd'],
    walk_paths: {
      'on the elemental plane of fire': [
        'ne',
        'ne',
        'e',
        'e',
        'e',
        'n',
        'w',
        'w',
        'w',
        'n',
        'e',
        'e',
        'n',
        's',
        'w',
        'w',
        'w',
      ],
      'on the elemental plane of air': [
        'nw',
        'nw',
        'w',
        'w',
        'w',
        'n',
        'e',
        'e',
        'e',
        'n',
        'w',
        'w',
        'w',
        'n',
        'e',
        'e',
        'e',
      ],
      'on the elemental plane of earth': [
        'se',
        'se',
        'e',
        'e',
        'e',
        's',
        'w',
        'w',
        'w',
        's',
        'e',
        'e',
        'e',
        's',
        'w',
        'w',
        'w',
      ],
      'on the elemental plane of water': [
        'sw',
        'sw',
        'w',
        'w',
        'w',
        's',
        'e',
        'e',
        'e',
        's',
        'w',
        'w',
        'w',
        's',
        'e',
        'e',
        'e',
      ],
    },
  },
  hell: {
    start_point: 'succubus',
    start_to_area: [],
    walk_paths: {
      'the storage room': ['s', 's', 'w', 's', 's'],
      "lawyer's office": ['w', 'w', 's', 'w', 'w', 'w', 'w', 'w', 's', 'w'],
      'office of the high priest': ['w', 'w', 's', 'w', 'w', 'n', 'e'],
      'near the hearth of hell': ['s', 's', 'w', 's', 'w'],
      'a large hallway': ['s', 's', 'w'],
      'the end of a large hallway': ['s', 's', 'w', 's'],
    },
  },
  'silversand garrison': {
    start_point: 'alth_port',
    start_to_area: ['w', 's', 's', 'w', 'w', 'w', 'w', 'sw', 's', 's', 's', 'w', 'sw', 's', 's', 's', 'w', 's', 'sw'],
    walk_paths: {
      'silversand garrison': ['e'],
    },
  },
  'ghost lake': {
    start_point: 'alth_arena',
    start_to_area: [
      'e',
      'e',
      'e',
      's',
      's',
      'w',
      'n',
      'w',
      'n',
      'n',
      'n',
      'nw',
      'w',
      'w',
      'w',
      'w',
      'w',
      'w',
      'w',
      'w',
      's',
      's',
      'sw',
      'nw',
      'd',
      'n',
    ],
    walk_paths: {
      'a deep crevice': ['d', 'n', 'n', 'n', 'n', 'd', 'd', 'se'],
      'deep in a mist filled lake': ['n', 'n', 'n', 'n', 'd', 'n', 'n', 'w', 'e', 'n', 'e', 'n', 's', 's', 'w'],
    },
  },
  'a lost catacomb': {
    start_point: 'tropica_port',
    start_to_area: [
      'sw',
      'w',
      'nw',
      'w',
      'nw',
      'w',
      's',
      's',
      'se',
      'se',
      'se',
      'se',
      'sw',
      'se',
      'se',
      'se',
      'w',
      'nw',
      'w',
      's',
      'w',
      'w',
      'w',
      'w',
      's',
      'w',
      's',
      's',
      'w',
    ],
    walk_paths: {
      'main bedroom': [
        'enter mau',
        'e',
        'e',
        'e',
        'e',
        's',
        's',
        's',
        's',
        'd',
        'e',
        'e',
        's',
        's',
        'w',
        'w',
        'n',
        'd',
        's',
        's',
        's',
        's',
        'e',
        'e',
        'e',
      ],
    },
  },
  'forbidden forest': {
    start_point: 'icewall_port',
    start_to_area: ['ne', 'e', 'ne', 'n', 'n', 'ne', 'n', 'n', 'n', 'n', 'n'],
    walk_paths: {
      'a snow covered field': ['w'],
    },
  },
  'a blazing aurora': {
    start_point: 'justice_bind',
    start_to_area: [
      'e',
      'ne',
      'n',
      'ne',
      'e',
      'e',
      'ne',
      'n',
      'n',
      'n',
      'n',
      'n',
      'n',
      'n',
      'op e',
      'e',
      'n',
      'u',
      'enter aurora',
    ],
    walk_paths: {
      'the silver ascent': ['nw', 'nw', 'n', 'n', 'n', 'e', 'e', 'u', 'nw', 'u'],
    },
  },
  jovar: {
    start_point: 'icewall_port',
    start_to_area: ['nw', 'nw', 'w', 'w', 'nw', 'n', 'nw', 'e', 'n', 'u', 'u', 'w', 'u', 'u', 'n', 'n', 'n'],
    walk_paths: {
      'throne room': ['n', 'n', 'n', 'n', 'n'],
      residence: ['w', 'e', 'e'],
      'before the palace gates': ['n', 'n'],
      'beyond the gates': ['n', 'n', 'n'],
      'guest quarters': ['n', 'n', 'n', 'n', 'w', 'w', 'w', 'e', 'e', 'e', 'e', 'e', 'e'],
      stable: ['n', 'n', 'n', 'n', 'e', 'e', 'n', 'n'],
      armory: ['n', 'n', 'e', 'e', 's'],
      'weapon shop': ['n', 'n', 'e', 'e', 'e'],
      smithy: ['n', 'n', 'e', 'e', 'n'],
      'the planning room': ['n', 'n', 'e', 'e', 'n', 'w'],
    },
  },
};

// ── Custom area parsing ───────────────────────────────────────────────────────
// Users define additional areas as a JSON array in the config textarea.
// Each entry shape (friendly names mirror the internal QuestArea type):
//   {
//     "name":        "area name as the quest master speaks it",
//     "startPoint":  "icewall_port",           — one of the CharacterPaths keys
//     "startToArea": ["n","n","e"],             — commands from the port to the area entrance
//     "rooms": {
//       "room name as quest master speaks it": ["n","e","s"]
//     }
//   }

type _CustomAreaDef = {
  name: string;
  startPoint: string;
  startToArea: string[];
  rooms: Record<string, string[]>;
};

function parseCustomAreas(raw: unknown): Record<string, QuestArea> {
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return {};
    const out: Record<string, QuestArea> = {};
    for (const entry of parsed) {
      const name = String(entry?.name ?? '')
        .trim()
        .toLowerCase();
      const startPoint = String(entry?.startPoint ?? '').trim() as keyof CharacterPaths;
      if (!name || !startPoint) continue;
      out[name] = {
        start_point: startPoint,
        start_to_area: Array.isArray(entry.startToArea) ? entry.startToArea.map(String) : [],
        walk_paths: {},
      };
      if (entry.rooms && typeof entry.rooms === 'object') {
        for (const [room, path] of Object.entries(entry.rooms)) {
          if (Array.isArray(path)) {
            out[name].walk_paths[room.toLowerCase()] = path.map(String);
          }
        }
      }
    }
    return out;
  } catch {
    return {};
  }
}

function getRouteOverrides(api: PluginRuntimeApi): RouteOverrides {
  return parseRouteOverrides(api.getConfig().routeOverrides);
}

function getAreas(api: PluginRuntimeApi): Record<string, QuestArea> {
  const custom = parseCustomAreas(api.getConfig().customAreas);
  // Edited built-in routes replace the defaults; custom entries override built-ins with the same name
  return { ...applyAreaOverrides(QUEST_AREAS, getRouteOverrides(api)), ...custom };
}

/** Every built-in route with its default commands: what the config editor lists and `pq route` addresses. */
const ROUTE_CATALOG = buildRouteCatalog(
  Object.fromEntries(
    (Object.keys(HOME_PATHS) as HomeKey[]).map((home) => [home, { label: HOME_LABELS[home], paths: HOME_PATHS[home] }]),
  ),
  QUEST_AREAS,
);

// ── State ─────────────────────────────────────────────────────────────────────

type BotState = 'idle' | 'buffing' | 'requesting' | 'capturing' | 'navigating' | 'combing' | 'turning-in' | 'elite';

/** After arriving at an Elite step's room: how long to wait for the hint (the bot looks once to have the game print it again) before trying another room of the step. */
const HINT_WAIT_MS = 6_000;
/** After sending a step's command, or uncovering the item: how long to wait for the game to go on before stopping. The command is never sent again. */
const STEP_WAIT_MS = 20_000;

// ── Plugin factory ─────────────────────────────────────────────────────────────

export function createQuestBotPlugin(): IPluginModule {
  let running = false;
  let state: BotState = 'idle';
  let item: string | null = null;
  let itemKeyword: string | null = null;
  let latestGold = 0;
  let lastIsFighting = false;
  let combatBreakPending = false;
  let fleedDuringCombat = false;
  let combatResumeTimerId: ReturnType<typeof setTimeout> | null = null;
  let preCombatState: BotState = 'idle';
  let navRetryTimerId: ReturnType<typeof setTimeout> | null = null;
  // Set while the start alias holds the automation (buffs being cast): calling it drops the wait so a late release cannot restart the bot.
  let buffWaitDrop: (() => void) | null = null;
  let questArea: string | null = null;
  let questRoom: string | null = null;
  let questAttemptCount = 0;
  // IDs of Knockdown-group triggers that were enabled when pq start ran (and thus disabled by us).
  let disabledKnockdownIds: string[] = [];
  let latestQp = 0;
  let pendingEggBuy = false;
  let latestMove = 0;
  let latestMaxMove = 0;
  let combStepsRemaining: string[] = [];
  let currentSession: SessionRecord | null = null;
  let questStartTime = 0;
  // Elite Find quests: each step's room is walked through the route (the guide sets the destination), and the yellow hint's command is sent at the spot.
  let questKind: QuestKind | null = null;
  const eliteLines = createColourLines();
  let eliteStep: string | null = null;
  let eliteSent = false;
  let eliteLastHint: string | null = null;
  let eliteWalked = false;
  let eliteStarted = false;
  /** The item is picked up and the bot is walking to the task master through the route (the old recall and fixed path is the way back when that fails). */
  let eliteBack = false;
  const eliteVisited = new Set<string>();
  let eliteTimer: ReturnType<typeof setTimeout> | null = null;
  let eliteUnwatch: (() => void) | null = null;

  function walk(api: PluginRuntimeApi, cmds: string[]): void {
    for (const cmd of cmds) api.sendCommand(cmd);
  }

  function dropBuffWait(): void {
    if (buffWaitDrop) {
      buffWaitDrop();
      buffWaitDrop = null;
    }
  }

  function disableKnockdownTriggers(api: PluginRuntimeApi): void {
    const rt = (window as any).__SA_RUNTIME__?.runtime;
    if (!rt) return;
    const scripts: any[] = rt.getAllScripts();
    disabledKnockdownIds = [];
    for (const script of scripts) {
      if (script.group === 'Knockdown' && script.enabled) {
        disabledKnockdownIds.push(script.id);
        rt.upsertScript({ ...script, enabled: false });
      }
    }
    if (disabledKnockdownIds.length > 0) {
      debug(api, `Disabled ${disabledKnockdownIds.length} Knockdown trigger(s)`);
    }
  }

  function restoreKnockdownTriggers(api: PluginRuntimeApi): void {
    if (disabledKnockdownIds.length === 0) return;
    const rt = (window as any).__SA_RUNTIME__?.runtime;
    if (!rt) return;
    const scripts: any[] = rt.getAllScripts();
    for (const script of scripts) {
      if (disabledKnockdownIds.includes(script.id)) {
        rt.upsertScript({ ...script, enabled: true });
      }
    }
    debug(api, `Re-enabled ${disabledKnockdownIds.length} Knockdown trigger(s)`);
    disabledKnockdownIds = [];
  }

  function refreshMovement(api: PluginRuntimeApi): void {
    if (latestMaxMove > 0 && latestMove > latestMaxMove / 3) return;
    const cmd = String(api.getConfig().refreshCommand ?? 'cast refresh').trim() || 'cast refresh';
    api.sendCommand(cmd);
    api.sendCommand(cmd);
  }

  function checkEggBuyThreshold(api: PluginRuntimeApi): void {
    const threshold = Number(api.getConfig().eggQpThreshold ?? '0');
    if (threshold <= 0 || latestQp < threshold || pendingEggBuy) return;
    pendingEggBuy = true;
    debug(api, `QP ${latestQp} ≥ ${threshold} — egg buy queued for next cycle`);
  }

  // Execute a named alias through the full alias pipeline (same as typing it in the input bar).
  // Falls back to sendCommand if the runtime isn't available.
  function runAlias(api: PluginRuntimeApi, aliasName: string): void {
    const runtime = (window as any).__SA_RUNTIME__?.runtime;
    if (runtime && typeof runtime.executeAlias === 'function') {
      runtime.executeAlias(aliasName);
    } else {
      api.sendCommand(aliasName);
    }
  }

  function saveRouteOverrides(api: PluginRuntimeApi, next: RouteOverrides): void {
    const patch = { routeOverrides: stringifyRouteOverrides(next) };
    api.updateConfig?.(patch);
    persistPluginConfigPatch('questbot', patch);
  }

  /** `pq route list [filter] | show <id> | set <id> <cmd;cmd;…|none> | reset <id|all>` */
  function handleRouteCommand(api: PluginRuntimeApi, args: string): void {
    const say = (text: string) => api.writeTerminal?.(`{C[QuestBot] ${text}{x\n`);
    const fail = (text: string) => api.writeTerminal?.(`{R[QuestBot] ${text}{x\n`);
    const overrides = getRouteOverrides(api);
    const [verb = '', ...restWords] = args.split(/\s+/).filter(Boolean);
    const rest = args.slice(verb.length).trim();
    const find = (id: string) => ROUTE_CATALOG.routes.find((r) => r.id.toLowerCase() === id.trim().toLowerCase());
    const home = String(api.getConfig().homeLocation || 'wargar');
    const shown = (commands: string[]) => (commands.length ? commands.join('; ') : '(no commands)');

    if (verb === 'list') {
      const filter = rest.toLowerCase();
      const rows = ROUTE_CATALOG.routes.filter((r) =>
        filter ? r.id.toLowerCase().includes(filter) : r.group === home,
      );
      if (!rows.length)
        return fail(`No route matches "${rest}". Type pq route list with no filter for your hall's routes.`);
      const limit = 60;
      for (const r of rows.slice(0, limit)) {
        const mark = isRouteCustomized(overrides, r.id) ? '{Y*{C' : ' ';
        api.writeTerminal?.(`{C${mark} ${r.id}  ({W${r.label}{C){x\n`);
      }
      if (rows.length > limit) say(`… ${rows.length - limit} more: add a filter, e.g. pq route list shadow`);
      return say(
        filter
          ? `${rows.length} route(s); * = edited`
          : `Your hall's routes; * = edited. Filter to see others, e.g. pq route list area:`,
      );
    }

    if (verb === 'show' || verb === 'set' || verb === 'reset') {
      if (verb === 'reset' && rest.toLowerCase() === 'all') {
        const n = Object.keys(overrides).length;
        saveRouteOverrides(api, {});
        return say(n ? `Reset ${n} edited route(s) to their defaults` : 'No routes were edited');
      }
      // an area id holds spaces ("area:gahboom hill:start"), so `set` takes the longest route id the text starts with
      const lowered = rest.toLowerCase();
      const route =
        verb === 'set'
          ? ROUTE_CATALOG.routes
              .filter((r) => lowered === r.id.toLowerCase() || lowered.startsWith(`${r.id.toLowerCase()} `))
              .sort((a, b) => b.id.length - a.id.length)[0]
          : rest
            ? find(rest)
            : undefined;
      if (!route)
        return fail(
          `Unknown route "${verb === 'set' ? (restWords[0] ?? '') : rest}". Type pq route list to see route ids.`,
        );

      if (verb === 'show') {
        const edited = overrides[route.id];
        say(`${route.id}: ${shown(edited ?? route.default)}`);
        if (edited) say(`default: ${shown(route.default)}`);
        return;
      }
      if (verb === 'reset') {
        if (!isRouteCustomized(overrides, route.id)) return say(`${route.id} already follows the default`);
        saveRouteOverrides(api, withoutRoute(overrides, route.id));
        return say(`${route.id} reset to the default: ${shown(route.default)}`);
      }
      // set
      const text = rest.slice(route.id.length).trim();
      if (!text) return fail('Usage: pq route set <id> <command; command; …>   (use "none" for an empty route)');
      const commands =
        text.toLowerCase() === 'none'
          ? []
          : text
              .split(';')
              .map((c) => c.trim())
              .filter(Boolean);
      const checked = validateCommands(commands);
      if (!checked.ok) return fail(`Not saved: ${checked.reason}`);
      saveRouteOverrides(api, withRoute(overrides, route.id, checked.commands, route.default));
      return say(`${route.id} set: ${shown(checked.commands)}`);
    }

    say('pq route list [filter] | show <id> | set <id> <cmd; cmd; …|none> | reset <id|all>');
  }

  /**
   * Lets the route feature read the walk from the recall room to the task master (home and route edits applied) without owning the bot's data.
   * Registered on the first event, once: the provider reads the config each time it is asked.
   */
  let questMasterPathShared = false;
  function shareQuestMasterPath(api: PluginRuntimeApi): void {
    if (questMasterPathShared) return;
    questMasterPathShared = true;
    setQuestMasterPathProvider(() => {
      const paths = getPaths(api);
      const directions = paths ? directionsOf(paths.quest_master) : null;
      if (directions === null) return null;
      const home = ((api.getConfig().homeLocation as HomeKey) || 'wargar') as HomeKey;
      return { home: HOME_LABELS[home] ?? home, directions };
    });
  }

  function getPaths(api: PluginRuntimeApi): CharacterPaths | null {
    const loc = (api.getConfig().homeLocation as HomeKey) || 'wargar';
    const defaults = HOME_PATHS[loc];
    return defaults ? applyHallOverrides(loc, defaults, getRouteOverrides(api)) : null;
  }

  function debug(api: PluginRuntimeApi, msg: string): void {
    if (api.getConfig().debug) api.writeTerminal?.(`{D[QuestBot] ${msg}{x\n`);
  }

  function sendAllCombSteps(api: PluginRuntimeApi): void {
    if (!itemKeyword) return;
    const steps = combStepsRemaining.splice(0);
    debug(api, `Comb: sending all ${steps.length} step(s) synchronously`);
    for (const dir of steps) {
      api.sendCommand(`get all.${itemKeyword}`);
      api.sendCommand(dir);
    }
    api.sendCommand(`get all.${itemKeyword}`);
  }

  function resetQuest(): void {
    questKind = null;
    endElite();
    item = null;
    itemKeyword = null;
    questArea = null;
    questRoom = null;
    combStepsRemaining = [];
    questStartTime = 0;
  }

  function returnToRest(api: PluginRuntimeApi): void {
    const paths = getPaths(api);
    if (!paths) return;
    api.sendCommand('recall');
    refreshMovement(api);
    walk(api, paths.to_resting_room);
    walk(api, paths.rest_command);
    state = 'idle';
  }

  function eliteChosen(api: PluginRuntimeApi): boolean {
    return api.getConfig().questDifficulty === 'elite';
  }

  function requestCommand(api: PluginRuntimeApi): string {
    return eliteChosen(api) ? 'pq request find elite' : 'pq request find';
  }

  function clearEliteTimer(): void {
    if (eliteTimer !== null) clearTimeout(eliteTimer);
    eliteTimer = null;
  }

  /** Lets go of the walk the bot started for the step, and of its listener. */
  function dropStepWalk(): void {
    eliteUnwatch?.();
    eliteUnwatch = null;
    if (eliteStarted) questWalk()?.stop();
    eliteStarted = false;
  }

  /** The steps are over, or the bot stopped: no timer, listener or walk of the Elite run is left. The quest kind is kept (a fight can interrupt the run). */
  function endElite(): void {
    clearEliteTimer();
    dropStepWalk();
    eliteStep = null;
    eliteBack = false;
    eliteSent = false;
    eliteLastHint = null;
    eliteWalked = false;
    eliteVisited.clear();
    eliteLines.clear();
  }

  function stopElite(api: PluginRuntimeApi, why: string): void {
    stopBot(api);
    api.writeTerminal?.(`{Y[QuestBot] ${why}{x\n`);
  }

  /** A step line: the guide has set (or is setting) the destination for it; walk there once it has. A step printed again (pq info) is the same step. */
  function onEliteStep(api: PluginRuntimeApi, key: string): void {
    if (key === eliteStep) return;
    clearEliteTimer();
    dropStepWalk();
    eliteStep = key;
    eliteSent = false;
    eliteWalked = false;
    eliteVisited.clear();
    state = 'elite';
    afterGuide(
      () => running && state === 'elite' && eliteStep === key,
      (route) => beginStepWalk(api, route),
      (why) => stopElite(api, `${why}, so the Elite quest was not walked.`),
    );
  }

  /** The guide reads the same line the bot does, and reads the map before it sets the destination: once it is done, `then` runs with the route (as long as `still` holds). */
  function afterGuide(still: () => boolean, then: (route: QuestWalk) => void, failed: (why: string) => void): void {
    clearEliteTimer();
    eliteTimer = setTimeout(() => {
      eliteTimer = null;
      const route = questWalk();
      if (route === null) return failed('The route is not available');
      route.settled().then(
        () => {
          if (still()) then(route);
        },
        () => {
          if (still()) failed('The quest guide could not read the line');
        },
      );
    }, 0);
  }

  /** The way back failed: the old way (recall, the home's path to the quest master, pq complete) is the fallback, so the quest is still handed in. */
  function fallBack(api: PluginRuntimeApi, why: string): void {
    endElite();
    api.writeTerminal?.(
      `{Y[QuestBot] The route cannot take the bot to the task master (${why}): using the home path.{x\n`,
    );
    turnIn(api);
  }

  /** The item is in hand: walk to the task master the route shows (the room the game named, else the nearest known one). */
  function returnToMaster(api: PluginRuntimeApi): void {
    eliteBack = true;
    state = 'elite';
    afterGuide(
      () => running && eliteBack,
      (route) => {
        const goal = route.destination();
        if (goal === null || goal.source !== 'quest-master') return fallBack(api, 'no task master is known');
        const here = route.here();
        if (here !== null && goal.roomIds.includes(here)) return handIn(api);
        if (!route.start()) return fallBack(api, route.state().blocked ?? 'there is no route from here');
        eliteStarted = true;
        eliteUnwatch = route.subscribe(() => onBackChange(api, route));
        onBackChange(api, route); // a walk that ended while it started
      },
      (why) => fallBack(api, why),
    );
  }

  function onBackChange(api: PluginRuntimeApi, route: QuestWalk): void {
    const walkState = route.state();
    if (walkState.walking || !running || !eliteBack) return;
    eliteUnwatch?.();
    eliteUnwatch = null;
    eliteStarted = false;
    if (walkState.arrived) return handIn(api);
    fallBack(api, `the walk ended: ${walkState.notice ?? 'it did not arrive'}`);
  }

  /** At the task master: hand the quest in. When nobody takes it, the old way is tried once. */
  function handIn(api: PluginRuntimeApi): void {
    eliteBack = false;
    state = 'turning-in';
    api.sendCommand('pq complete');
    api.sendCommand('worth');
    clearEliteTimer();
    eliteTimer = setTimeout(() => {
      eliteTimer = null;
      fallBack(api, 'nobody took the quest');
    }, STEP_WAIT_MS);
  }

  function beginStepWalk(api: PluginRuntimeApi, route: QuestWalk): void {
    const goal = route.destination();
    if (goal === null || goal.source !== 'quest') {
      return stopElite(api, 'The route has no room for this step (is Guide me for quests on?), so the bot stopped.');
    }
    const here = route.here();
    if (here !== null && goal.roomIds.includes(here)) return arrivedAtStep(api, route);
    startStepWalk(api, route);
  }

  function startStepWalk(api: PluginRuntimeApi, route: QuestWalk): void {
    if (!route.start()) {
      return stopElite(api, `The route could not start: ${route.state().blocked ?? 'there is no route from here'}.`);
    }
    eliteStarted = true;
    eliteWalked = true;
    eliteUnwatch?.();
    eliteUnwatch = route.subscribe(() => onWalkChange(api, route));
    onWalkChange(api, route); // a walk that ended while it started
  }

  function onWalkChange(api: PluginRuntimeApi, route: QuestWalk): void {
    const walkState = route.state();
    if (walkState.walking || eliteSent || !running || state !== 'elite') return;
    eliteUnwatch?.();
    eliteUnwatch = null;
    eliteStarted = false;
    if (walkState.arrived) return arrivedAtStep(api, route);
    stopElite(api, `The walk to the quest step ended: ${walkState.notice ?? 'it did not arrive'}.`);
  }

  /** At a room of the step: the hint is printed at every look, so one look makes it show again if it came before the walk was done. */
  function arrivedAtStep(api: PluginRuntimeApi, route: QuestWalk): void {
    const here = route.here();
    if (here !== null) eliteVisited.add(here);
    api.sendCommand('look');
    clearEliteTimer();
    eliteTimer = setTimeout(() => {
      eliteTimer = null; // a hint, a stop or a fight clears this timer, so the run is still waiting for the hint here
      const goal = route.destination();
      const remaining = goal === null ? [] : goal.roomIds.filter((id) => !eliteVisited.has(id));
      if (eliteVisited.size === 0 || remaining.length === 0 || !route.narrow(remaining)) {
        return stopElite(api, 'No hint showed in the rooms of this step, so the bot stopped.');
      }
      startStepWalk(api, route);
    }, HINT_WAIT_MS);
  }

  /** The yellow hint: its command is sent once per step (it is printed again at every look). */
  function onEliteHint(api: PluginRuntimeApi, command: string): void {
    if (!running || state !== 'elite' || eliteStep === null || eliteSent) return;
    if (command === eliteLastHint && !eliteWalked) return; // the last step's hint, printed again before the new step's walk
    eliteSent = true;
    eliteLastHint = command;
    clearEliteTimer();
    dropStepWalk();
    api.sendCommand(command);
    eliteTimer = setTimeout(() => {
      eliteTimer = null;
      stopElite(api, `The quest did not go on after "${command}", so the bot stopped.`);
    }, STEP_WAIT_MS);
  }

  /** What the Elite run reads in the game's text, line by line with the colour kept. Only a running bot reads it. */
  function handleQuestLines(api: PluginRuntimeApi, chunk: string): void {
    if (!running) return eliteLines.clear();
    for (const raw of eliteLines.push(chunk)) {
      const plain = stripAnsi(raw).trim();
      const open = state === 'requesting' || state === 'capturing';
      if (open) {
        const stolen = parseStolenItem(plain);
        if (stolen !== null) {
          item = stolen;
          itemKeyword = ITEM_KEYWORDS[stolen] ?? lastWord(stolen);
        }
        const kind = parseQuestKind(plain);
        if (kind !== null) {
          questKind = kind;
          const played = kind.type === 'find' && (kind.difficulty === 'normal' || kind.difficulty === 'elite');
          if (!played) {
            return stopElite(
              api,
              `The bot plays Normal and Elite Find quests only; this one is ${kind.difficulty} ${kind.type}. Clear it or play it yourself.`,
            );
          }
        }
      }
      const eliteFind = questKind?.type === 'find' && questKind.difficulty === 'elite';
      if (!eliteFind) continue;
      if ((open || state === 'elite') && isQuestStep(plain)) {
        if (open) questStartTime = Date.now();
        onEliteStep(api, plain);
        continue;
      }
      if (state !== 'elite') continue;
      if (isQuestCleared(plain)) return stopElite(api, 'The quest was cleared during its steps, so the bot stopped.');
      const hint = parseQuestHint(raw);
      if (hint !== null) {
        onEliteHint(api, hint);
        continue;
      }
      const uncovered = parseUncovered(plain);
      if (uncovered !== null) {
        clearEliteTimer();
        dropStepWalk();
        item ??= uncovered;
        const keyword = itemKeyword ?? lastWord(uncovered);
        api.sendCommand(`get all.${keyword}`);
        eliteTimer = setTimeout(() => {
          eliteTimer = null;
          stopElite(api, 'The item was not picked up, so the bot stopped.');
        }, STEP_WAIT_MS);
        continue;
      }
      if (isQuestItemPickup(plain, item)) {
        debug(api, `Picked up: ${item}`);
        endElite();
        returnToMaster(api);
        return;
      }
    }
  }

  function requestQuest(api: PluginRuntimeApi, fromRecall = false): void {
    const paths = getPaths(api);
    if (!paths) {
      api.writeTerminal?.(`{R[QuestBot] No paths for home location "${api.getConfig().homeLocation}"{x\n`);
      running = false;
      return;
    }

    if (questAttemptCount >= 3) {
      api.writeTerminal?.(`{R[QuestBot] 3 failed quest attempts — stopping. Type pq start to retry.{x\n`);
      running = false;
      questAttemptCount = 0;
      api.sendCommand('recall');
      refreshMovement(api);
      walk(api, paths.to_resting_room);
      walk(api, paths.rest_command);
      return;
    }

    questAttemptCount++;
    debug(api, `Quest attempt ${questAttemptCount} of 3`);

    dropBuffWait(); // a new cycle replaces a wait still pending from the last one

    const startAlias = String(api.getConfig().startAlias ?? '').trim();
    if (startAlias) {
      debug(api, `Running start alias: ${startAlias}`);
      runAlias(api, startAlias);
    }

    // A start alias that casts over time (the buff script) holds the automation for as long as it works; the walk starts when it is done.
    if (hasAutomationHolds()) {
      state = 'buffing';
      api.writeTerminal?.(
        `{C[QuestBot] Waiting for ${automationHoldLabels().join(', ')} to finish before the quest...{x\n`,
      );
      buffWaitDrop = whenAutomationClear((outcome) => {
        buffWaitDrop = null;
        if (!running) return;
        if (outcome.cancelled) {
          stopBot(api);
          api.writeTerminal?.(
            `{Y[QuestBot] The buffs were cancelled, so the quest was not started. Type pq start to go again.{x\n`,
          );
          return;
        }
        if (outcome.timedOut) {
          api.writeTerminal?.(`{Y[QuestBot] The buffs did not report done in time. Carrying on with the quest.{x\n`);
        }
        beginQuestWalk(api, fromRecall);
      });
      return;
    }

    beginQuestWalk(api, fromRecall);
  }

  /** The walk to the quest master and the request, once the start alias (and anything it held the automation for) is done. */
  function beginQuestWalk(api: PluginRuntimeApi, fromRecall: boolean): void {
    const paths = getPaths(api);
    if (!paths) {
      api.writeTerminal?.(`{R[QuestBot] No paths for home location "${api.getConfig().homeLocation}"{x\n`);
      running = false;
      state = 'idle';
      return;
    }

    state = 'requesting';
    debug(api, 'Walking to quest master');

    if (fromRecall) {
      // recall + quest_master is pure movement (no spell dependencies).
      // to_quest_master starts with c fly/c pass which can leave the character
      // at the wrong position if a spell fails mid-path.
      api.sendCommand('recall');
      refreshMovement(api);
      walk(api, paths.quest_master);
    } else {
      const beeContainer = String(api.getConfig().beeContainer ?? '').trim();
      if (beeContainer) {
        debug(api, `Getting bees from ${beeContainer}`);
        api.sendCommand(`get bees ${beeContainer}`);
      }
      const qmCmds = [...paths.to_quest_master];
      qmCmds.pop(); // remove trailing 'pq request find', sent explicitly below
      walk(api, qmCmds);
    }

    if (pendingEggBuy && Number(api.getConfig().eggQpThreshold ?? '0') > 0) {
      const eggContainer =
        String(api.getConfig().eggContainer ?? '').trim() || String(api.getConfig().gemPouch ?? '').trim();
      debug(api, 'Buying egg');
      api.sendCommand('pq buy egg');
      if (eggContainer) api.sendCommand(`put egg ${quoteArg(eggContainer)}`);
      pendingEggBuy = false;
    }

    api.sendCommand(requestCommand(api));
    state = 'capturing';
  }

  function retryWithNewQuest(api: PluginRuntimeApi, reason: string): void {
    api.writeTerminal?.(`{Y[QuestBot] ${reason}{x\n`);

    if (questAttemptCount >= 3) {
      api.writeTerminal?.(`{R[QuestBot] 3 consecutive bad quests — returning to rest{x\n`);
      returnToRest(api);
      return;
    }

    // Fetch fresh QP — response arrives during the 45s wait and updates pendingEggBuy
    api.sendCommand('worth');

    // Honour a pending egg buy before clearing so we don't miss the breakpoint
    if (pendingEggBuy && Number(api.getConfig().eggQpThreshold ?? '0') > 0) {
      const eggContainer =
        String(api.getConfig().eggContainer ?? '').trim() || String(api.getConfig().gemPouch ?? '').trim();
      debug(api, 'Buying egg before clearing quest');
      api.sendCommand('pq buy egg');
      if (eggContainer) api.sendCommand(`put egg ${quoteArg(eggContainer)}`);
      pendingEggBuy = false;
    }

    api.writeTerminal?.(`{Y[QuestBot] Clearing quest — will retry in 45s (attempt ${questAttemptCount}/3){x\n`);
    api.sendCommand('pq clear');
    state = 'requesting';

    if (navRetryTimerId !== null) {
      clearTimeout(navRetryTimerId);
    }
    navRetryTimerId = setTimeout(() => {
      navRetryTimerId = null;
      if (!running) return;
      questAttemptCount++;
      debug(api, `Quest re-request attempt ${questAttemptCount} of 3`);
      resetQuest();

      // worth response has arrived by now — buy egg if threshold was crossed during the wait
      if (pendingEggBuy && Number(api.getConfig().eggQpThreshold ?? '0') > 0) {
        const eggContainer =
          String(api.getConfig().eggContainer ?? '').trim() || String(api.getConfig().gemPouch ?? '').trim();
        debug(api, 'Buying egg before retry request');
        api.sendCommand('pq buy egg');
        if (eggContainer) api.sendCommand(`put egg ${quoteArg(eggContainer)}`);
        pendingEggBuy = false;
      }

      api.sendCommand(requestCommand(api));
      state = 'capturing';
    }, 45_000);
  }

  function navigateToArea(api: PluginRuntimeApi): void {
    if (!questArea || !questRoom) {
      retryWithNewQuest(api, 'Area or room not captured — retrying');
      return;
    }
    const areas = getAreas(api);
    const areaData = areas[questArea];
    if (!areaData) {
      retryWithNewQuest(api, `Unknown area: "${questArea}" — add it via Custom Areas config`);
      return;
    }
    if (!areaData.walk_paths[questRoom]) {
      retryWithNewQuest(api, `Unknown room "${questRoom}" in "${questArea}" — add it via Custom Areas config`);
      return;
    }

    state = 'navigating';
    const paths = getPaths(api);
    if (!paths) return;

    debug(api, `Navigating: start_point=${areaData.start_point}`);
    const startPath = paths[areaData.start_point];
    if (startPath?.length) walk(api, startPath);
    walk(api, areaData.start_to_area);

    state = 'combing';
    debug(api, `Combing room: ${questRoom}`);
    combStepsRemaining = [...areaData.walk_paths[questRoom]];
    debug(api, `Comb setup: ${combStepsRemaining.length} step(s)`);
    sendAllCombSteps(api);
  }

  function completeQuestAndRest(api: PluginRuntimeApi): void {
    const paths = getPaths(api);
    if (!paths) return;

    const gemPath = paths.gem_merchant;
    const gemThreshold = Math.max(0, Number(api.getConfig().gemGoldThreshold ?? '600') || 600);
    const tookGemStep = gemPath.length > 0 && latestGold >= gemThreshold;

    if (tookGemStep) {
      debug(api, `Gold: ${latestGold} ≥ ${gemThreshold} — walking to gem merchant`);
      walk(api, gemPath);
      const gemPouch = String(api.getConfig().gemPouch ?? '').trim();
      if (gemPouch) {
        const quotedPouch = gemPouch.includes(' ') ? `'${gemPouch}'` : gemPouch;
        api.sendCommand(`put blue ${quotedPouch}`);
      }
    } else if (gemPath.length > 0) {
      debug(api, `Gold: ${latestGold} < ${gemThreshold} — skipping gem merchant`);
    }

    api.sendCommand('recall');
    refreshMovement(api);
    walk(api, paths.to_resting_room);
    walk(api, paths.rest_command);

    const beeContainer = String(api.getConfig().beeContainer ?? '').trim();
    if (beeContainer) {
      debug(api, `Returning bees to ${beeContainer}`);
      api.sendCommand(`put bees ${beeContainer}`);
    }
  }

  function turnIn(api: PluginRuntimeApi): void {
    state = 'turning-in';
    const paths = getPaths(api);
    if (!paths) return;
    api.sendCommand('~');
    api.sendCommand('recall');
    refreshMovement(api);
    walk(api, paths.quest_master);
    api.sendCommand('pq complete');
    api.sendCommand('worth');
  }

  function stopBot(api: PluginRuntimeApi): void {
    running = false;
    state = 'idle';
    dropBuffWait();
    combatBreakPending = false;
    if (combatResumeTimerId !== null) {
      clearTimeout(combatResumeTimerId);
      combatResumeTimerId = null;
    }
    if (navRetryTimerId !== null) {
      clearTimeout(navRetryTimerId);
      navRetryTimerId = null;
    }
    if (currentSession && currentSession.questCount > 0) {
      currentSession.endedAt = Date.now();
      finalizeSession({ ...currentSession }).catch(() => {});
    }
    currentSession = null;
    resetQuest();
    questAttemptCount = 0;
    pendingEggBuy = false;
    restoreKnockdownTriggers(api);
  }

  /** Running, or waiting to carry on by itself after a fight or a failed request. */
  function isActive(): boolean {
    return (
      running || combatBreakPending || navRetryTimerId !== null || combatResumeTimerId !== null || buffWaitDrop !== null
    );
  }

  function onEmergencyStop(api: PluginRuntimeApi): boolean {
    if (!isActive()) {
      // A PK interrupt stops the bot without giving the knockdown triggers back; the player is likely under attack now.
      restoreKnockdownTriggers(api);
      return false;
    }
    stopBot(api);
    return true;
  }

  /** The bot cannot know where the character is after a reconnect, so a dropped connection stops it. */
  function onConnectionClosed(api: PluginRuntimeApi): void {
    const active = isActive();
    lastIsFighting = false;
    if (!active) return;
    stopBot(api);
    api.writeTerminal?.(`{Y[QuestBot] Connection lost — stopped{x\n`);
  }

  function handleLine(api: PluginRuntimeApi, raw: string): void {
    const line = stripAnsi(raw);

    // PK interrupt — always fires, stops everything
    if (/Help!\s+I am being attacked by/.test(line)) {
      if (running) {
        running = false;
        state = 'idle';
        dropBuffWait();
        if (navRetryTimerId !== null) {
          clearTimeout(navRetryTimerId);
          navRetryTimerId = null;
        }
        resetQuest();
        api.writeTerminal?.(`{R[QuestBot] PK interrupt — stopped{x\n`);
      }
      return;
    }

    // Track QP from worth output regardless of running state
    const qpMatch = line.match(/Quest Points\s*:\s*(\d+)/);
    if (qpMatch) {
      latestQp = Number(qpMatch[1]);
      checkEggBuyThreshold(api);
      return;
    }

    if (!running) return;

    // Cooldown expired → request next quest
    if (line.includes('You can now quest again.')) {
      if (api.getConfig().autoRestart) {
        debug(api, 'Cooldown expired → requesting next quest');
        resetQuest();
        requestQuest(api);
      }
      return;
    }

    // Quest request confirmed
    if (/You ask .+ for a quest\./.test(line)) {
      debug(api, 'Request acknowledged');
      // the whole answer can arrive in one piece, and its Elite step has already been read
      if (state !== 'elite') state = 'capturing';
      return;
    }

    // Item capture
    if (state === 'capturing') {
      const itemM = line.match(/says 'Vile thieves have stolen (.+) from the royal treasury!'/i);
      if (itemM) {
        const raw = itemM[1].trim().toLowerCase();
        item = raw;
        itemKeyword = ITEM_KEYWORDS[raw] ?? raw.split(' ').at(-1) ?? raw;
        debug(api, `Item: ${item} → keyword: ${itemKeyword}`);
        return;
      }

      const areaM = line.match(/says 'Look in the general vicinity of (.+) for (.+)!'/i);
      if (areaM) {
        questArea = areaM[1].trim().toLowerCase();
        questRoom = areaM[2].trim().toLowerCase();
        debug(api, `Area: ${questArea}, room: ${questRoom}`);
        return;
      }

      if (line.includes('May the gods go with you!')) {
        // an Elite quest is walked by its steps, and a type or difficulty the bot does not play has already stopped it
        if (questKind !== null && !(questKind.type === 'find' && questKind.difficulty === 'normal')) return;
        debug(api, 'Quest accepted → navigating');
        questStartTime = Date.now();
        navigateToArea(api);
        return;
      }
    }

    // Quest item handed to taskmaster (deafness-safe) → gem merchant + rest
    if (state === 'turning-in' && /^You hand .+ to .+\.\s*$/m.test(line)) {
      debug(api, 'Quest item handed to taskmaster — heading home');
      clearEliteTimer();
      state = 'idle';
      completeQuestAndRest(api);
      return;
    }

    // Fallback: taskmaster speech line (filtered when deafened)
    if (state === 'turning-in' && line.includes('Congratulations on completing the quest!')) {
      debug(api, 'Quest complete (speech) — heading home');
      clearEliteTimer();
      state = 'idle';
      completeQuestAndRest(api);
      return;
    }

    // Item picked up → turn in
    if (state === 'combing') {
      for (const pattern of PICKUP_PATTERNS) {
        if (line.includes(pattern)) {
          debug(api, `Picked up: ${pattern}`);
          turnIn(api);
          return;
        }
      }
    }

    // Reward line
    const rewardM = line.match(/granting you (\d+) quest points, and (\d+) gold/i);
    if (rewardM) {
      const earnedQp = Number(rewardM[1]);
      const earnedGold = Number(rewardM[2]);
      latestQp += earnedQp;
      api.writeTerminal?.(`{G[QuestBot] Reward: {W${rewardM[1]}{G QP, {W${rewardM[2]}{G gold{x\n`);
      checkEggBuyThreshold(api);

      const durationMs = questStartTime > 0 ? Date.now() - questStartTime : 0;
      if (currentSession) {
        currentSession.questCount += 1;
        currentSession.totalQp += earnedQp;
        currentSession.totalGold += earnedGold;
        currentSession.totalQuestMs += durationMs;
        recordQuestCompletion({
          session: { ...currentSession },
          qp: earnedQp,
          gold: earnedGold,
          durationMs,
          areaName: questArea,
        }).catch(() => {});
      }

      questAttemptCount = 0;
      state = 'idle';
      resetQuest();
      return;
    }
  }

  return {
    manifest: {
      id: 'questbot',
      name: 'Quest Bot',
      version: '0.1.0',
      description:
        'Automates the full quest cycle: request → navigate to area → collect item → turn in. Adapted from QuestBot.lua.',
      tags: ['automation', 'questing'],
    },

    configSchema: {
      defaults: {
        homeLocation: 'wargar',
        questDifficulty: 'normal',
        startAlias: '',
        beeContainer: '',
        gemPouch: 'gem pouch',
        gemGoldThreshold: '600',
        autoRestart: true,
        debug: false,
        customAreas: '[]',
        routeOverrides: '{}',
        refreshCommand: 'cast refresh',
        eggQpThreshold: '0',
        eggContainer: '',
      },
      fields: [
        {
          key: 'homeLocation',
          type: 'select',
          label: 'Home location',
          description: 'Your clan hall. Determines which navigation paths are used to reach the quest master.',
          options: Object.entries(HOME_LABELS).map(([value, label]) => ({ value, label })),
        },
        {
          key: 'questDifficulty',
          type: 'select',
          label: 'Quest difficulty',
          description:
            'Normal asks for a Normal Find quest and walks the area paths. Elite asks for an Elite Find quest and walks its steps through the route (needs "Guide me for quests" on in the route window): at each step the bot sends the yellow hint command. Other quest types are not played.',
          options: [
            { value: 'normal', label: 'Normal' },
            { value: 'elite', label: 'Elite (walks the steps through the route)' },
          ],
        },
        {
          key: 'beeContainer',
          type: 'string',
          label: 'Beeswax earplugs container',
          description:
            'Container name that holds your beeswax earplugs (e.g. "shelf" or "pit"). If set, the bot retrieves the earplugs before each quest cycle and returns them after resting.',
          placeholder: 'shelf',
        },
        {
          key: 'gemPouch',
          type: 'string',
          label: 'Gem pouch',
          description:
            'Name of the gem pouch to put blue gems into after buying (e.g. "gem pouch"). Leave blank to skip the put command.',
          placeholder: 'gem pouch',
        },
        {
          key: 'gemGoldThreshold',
          type: 'string',
          label: 'Gem buy gold threshold',
          description:
            'Minimum gold required to trigger the gem merchant step after turning in a quest. Set to 0 to always visit the gem merchant (when the path is configured). Defaults to 600.',
          placeholder: '600',
        },
        {
          key: 'startAlias',
          type: 'string',
          label: 'Start alias',
          description:
            'Name of an alias to execute before each quest cycle begins (e.g. "buff" or "questprep"). Leave blank to skip.',
          placeholder: 'buff',
        },
        {
          key: 'autoRestart',
          type: 'boolean',
          label: 'Auto-restart',
          description: 'Automatically request the next quest when the cooldown expires ("You can now quest again.").',
        },
        {
          key: 'debug',
          type: 'boolean',
          label: 'Debug logging',
          description: 'Print each navigation step and state transition to the terminal.',
        },
        {
          key: 'refreshCommand',
          type: 'string',
          label: 'Refresh command',
          description:
            'Command used to restore movement after recalling. Sent twice when movement is at or below one third of maximum. Defaults to "cast refresh".',
          placeholder: 'cast refresh',
        },
        {
          key: 'eggQpThreshold',
          type: 'string',
          label: 'Egg buy QP threshold',
          description:
            'Auto-run pq buy egg at the quest master when quest points reach this value. Set to 0 or leave blank to disable.',
          placeholder: '2500',
        },
        {
          key: 'eggContainer',
          type: 'string',
          label: 'Egg container',
          description:
            'Container to put the egg into after buying (e.g. "shelf" or "pit"). Defaults to the gem pouch if left blank.',
          placeholder: 'shelf',
        },
        {
          key: 'routeOverrides',
          type: 'routes',
          label: 'Routes',
          description:
            'The built-in routes are defaults. Edit one (one command per line) to correct it for your character; Reset puts the default back. Edits are saved per route, so routes you leave alone keep following updates. Also: pq route list / show / set / reset.',
          groups: ROUTE_CATALOG.groups,
          routes: ROUTE_CATALOG.routes,
          focusGroupFrom: 'homeLocation',
        },
        {
          key: 'customAreas',
          type: 'textarea',
          label: 'Custom areas (JSON)',
          description:
            'JSON array of additional quest areas. Each entry needs name, startPoint, startToArea, and rooms. Custom entries override built-ins with the same name. Type "pq areas" to see all known areas.',
          placeholder: JSON.stringify(
            [
              {
                name: 'example area',
                startPoint: 'icewall_port',
                startToArea: ['n', 'n', 'e'],
                rooms: {
                  'a dark cave': ['w', 'w', 's'],
                },
              },
            ],
            null,
            2,
          ),
        },
      ],
    },

    onEnable: (api: PluginRuntimeApi) => api.onEvent('game:remote-server:close', () => onConnectionClosed(api)),

    onEmergencyStop,

    onEvent: (api: PluginRuntimeApi, evt) => {
      shareQuestMasterPath(api);
      if (evt?.name === 'game:char-data') {
        const p = evt.payload as any;
        if (typeof p?.gold === 'number') latestGold = p.gold;
        if (typeof p?.move === 'number') latestMove = p.move;
        if (typeof p?.max_move === 'number') latestMaxMove = p.max_move;

        const isFighting = p?.is_fighting === true;

        if (isFighting && !lastIsFighting && running) {
          running = false;
          preCombatState = eliteBack ? 'turning-in' : state; // on the way back, the old way finishes the hand-in
          state = 'idle';
          endElite();
          dropBuffWait(); // the cycle restarts (and runs the start alias again) when the fight is over
          combatBreakPending = true;
          fleedDuringCombat = false;
          if (combatResumeTimerId !== null) {
            clearTimeout(combatResumeTimerId);
            combatResumeTimerId = null;
          }
          if (navRetryTimerId !== null) {
            clearTimeout(navRetryTimerId);
            navRetryTimerId = null;
          }
          (window as any).__SA_RUNTIME__?.runtime?.cancelDoAfterTimers();
          api.writeTerminal?.(`{R[QuestBot] Combat detected — stopped.{x\n`);
        }

        if (!isFighting && lastIsFighting && combatBreakPending) {
          api.writeTerminal?.(`{Y[QuestBot] Combat ended — resuming in 30s.{x\n`);
          combatResumeTimerId = setTimeout(() => {
            combatResumeTimerId = null;
            combatBreakPending = false;
            if (fleedDuringCombat) {
              resetQuest();
              api.writeTerminal?.(`{Y[QuestBot] Flee detected — not resuming{x\n`);
              return;
            }
            api.writeTerminal?.(`{G[QuestBot] Combat over — resuming{x\n`);
            running = true;
            if (preCombatState === 'turning-in') {
              debug(api, 'Resuming turn-in');
              turnIn(api);
            } else if (preCombatState === 'combing') {
              debug(api, `Resuming comb in ${questArea ?? '?'} (${combStepsRemaining.length} step(s) left)`);
              state = 'combing';
              sendAllCombSteps(api);
            } else if (preCombatState === 'elite') {
              debug(api, 'Resuming the Elite quest: asking for its step');
              state = 'elite';
              api.sendCommand('pq info');
            } else if (preCombatState === 'navigating') {
              debug(api, `Re-navigating to ${questArea ?? '?'}`);
              api.sendCommand('recall');
              refreshMovement(api);
              navigateToArea(api);
            } else {
              requestQuest(api, true);
            }
          }, 30_000);
        }

        lastIsFighting = isFighting;
        return;
      }

      if (evt?.name !== 'shatteredarchive:raw-data') return;
      const p = evt.payload as any;
      const raw = typeof p === 'string' ? p : String(p?.rawText ?? p?.text ?? '');
      if (raw) {
        handleQuestLines(api, raw);
        handleLine(api, raw);
      }
    },

    onAlias: (api: PluginRuntimeApi, input: string) => {
      const cmd = input.trim().toLowerCase();

      if (cmd === 'pq start') {
        if (running) {
          api.writeTerminal?.(`{Y[QuestBot] Already running{x\n`);
          return true;
        }
        if (!mayStartAutomation()) {
          api.writeTerminal?.(
            `{Y[QuestBot] Not started: automation is stopped. Type pq start yourself, or resume.{x\n`,
          );
          return true;
        }
        if (eliteChosen(api) && !questWalk()?.guideOn()) {
          api.writeTerminal?.(
            `{Y[QuestBot] Not started: Elite quests need "Guide me for quests" on in the route window.{x\n`,
          );
          return true;
        }
        running = true;
        resetQuest();
        currentSession = {
          startedAt: Date.now(),
          endedAt: 0,
          questCount: 0,
          totalQp: 0,
          totalGold: 0,
          totalQuestMs: 0,
        };
        incrementSessionCount().catch(() => {});
        disableKnockdownTriggers(api);
        api.writeTerminal?.(`{G[QuestBot] Starting quest automation...{x\n`);
        requestQuest(api, true);
        return true;
      }

      if (cmd === 'pq stop') {
        stopBot(api);
        api.writeTerminal?.(`{Y[QuestBot] Stopped{x\n`);
        return true;
      }

      if (cmd === 'flee' && combatBreakPending) {
        fleedDuringCombat = true;
        if (combatResumeTimerId !== null) {
          clearTimeout(combatResumeTimerId);
          combatResumeTimerId = null;
        }
        combatBreakPending = false;
        api.writeTerminal?.(`{Y[QuestBot] Flee detected — auto-resume cancelled{x\n`);
        return false; // pass 'flee' through to the game
      }

      if (cmd === 'pq status') {
        api.writeTerminal?.(
          `{C[QuestBot] running={W${running}{C state={W${state}{C item={W${item ?? '?'}{C area={W${questArea ?? '?'}{C room={W${questRoom ?? '?'}{x\n`,
        );
        return true;
      }

      if (cmd === 'pq route' || cmd.startsWith('pq route ')) {
        handleRouteCommand(api, input.trim().slice('pq route'.length).trim());
        return true;
      }

      if (cmd === 'pq debug') {
        const next = !api.getConfig().debug;
        api.updateConfig?.({ debug: next });
        api.writeTerminal?.(`{C[QuestBot] Debug ${next ? 'on' : 'off'}{x\n`);
        return true;
      }

      if (cmd === 'pq stats reset') {
        resetStats().catch(() => {});
        if (currentSession) {
          currentSession = {
            startedAt: Date.now(),
            endedAt: 0,
            questCount: 0,
            totalQp: 0,
            totalGold: 0,
            totalQuestMs: 0,
          };
        }
        api.writeTerminal?.(`{Y[QuestBot] Stats reset{x\n`);
        return true;
      }

      if (cmd === 'pq stats') {
        const snap = currentSession ? { ...currentSession } : null;
        Promise.all([loadAllTime(), loadAllAreaStats()])
          .then(([at, areas]) => {
            api.writeTerminal?.(buildStatsLines(snap, at, areas).join('\n') + '\n');
          })
          .catch(() => {
            if (snap)
              api.writeTerminal?.(
                buildStatsLines(
                  snap,
                  { questCount: 0, totalQp: 0, totalGold: 0, totalQuestMs: 0, sessionCount: 0, firstQuestAt: 0 },
                  [],
                ).join('\n') + '\n',
              );
          });
        return true;
      }

      if (cmd === 'pq areas') {
        const areas = getAreas(api);
        const custom = parseCustomAreas(api.getConfig().customAreas);
        const lines = Object.entries(areas).map(([name, data]) => {
          const tag = custom[name] ? '{Y(custom){x' : '{D(built-in){x';
          const rooms = Object.keys(data.walk_paths).join(', ') || 'none';
          return `  {W${name}{x ${tag} — start: ${data.start_point} — rooms: ${rooms}`;
        });
        api.writeTerminal?.(`{C[QuestBot] Known areas (${lines.length}):{x\n${lines.join('\n')}\n`);
        return true;
      }

      return false;
    },
  };
}
