// apps/game-client/src/features/autoleveling/autoleveling-buff-catalog.ts

/**
 * Verified buff catalog — command ↔ GMCP affect-name pairs, checked against
 * 276 game-server logs (2026-09). The affect name is what GMCP `affect_data` /
 * `add_affect` reports (lowercase) — NOT the cast abbreviation:
 *   sanc → sanctuary · stone → stone skin · pass → pass door · fren → frenzy ·
 *   'detect inv' → detect invis
 *
 * `berserk` has no `affect` — it never registers one; gate it with "every N
 * ticks" instead.
 */

import type { AutoLevelCombatState, AutoLevelVitalsGate } from './autoleveling-types';

export interface BuffCatalogEntry {
  label: string;
  cmd: string;
  /** GMCP affect name, or '' for buffs the game never reports (berserk). */
  affect: string;
  /**
   * Seed for the row's in-combat action — a COMPLETE command only. No catalog entry uses it today: sanctuary et al. cannot be
   * recast in combat, only quaffed/brandished, but which item the player carries is theirs to say, and a seeded `quaff <potion>`
   * was sent to the game literally 23 times on 2026-11-14 (CMDTPL-01). The in-combat box shows a hint instead.
   */
  suggestInCombat?: string;
  /** Pre-check "let fall near level-up" — haste suppresses mana regen. */
  suggestHoldNearLevel?: boolean;
  /** The ability can only be used out of (`out`) or in (`in`) combat; seeds the row's combat state. */
  combatState?: AutoLevelCombatState;
  /** A vitals threshold the row starts with (a heal that is only worth casting when hurt); the player edits it. */
  suggestVitalsGate?: AutoLevelVitalsGate;
  /**
   * A heal or other condition-gated cast: no affect to wait for and no tick gate; it is sent whenever its conditions hold
   * (checked at the top of a round and after every fight). Without this an affect-less entry gets the tick gate (berserk).
   */
  conditionGated?: boolean;
  /** The game's own success line (lowercase, no final dot) for an ability with no GMCP affect to confirm it. */
  successLine?: string;
  /**
   * Starting delay in seconds: how long the game stays busy after this cast, so a command sent behind it is answered that much later. Measured
   * from the game-server logs (see LAG_NOTE); a buff row's own `lagSec` replaces it. Absent = not measured (the engine assumes 1 s).
   */
  lagSec?: number;
}

// `lagSec` below: measured 2026-12-04 from 416 Docker game-server logs (21,685 buff casts). A cast sent on an idle queue is answered in about 0.2 s
// whatever the buff, so a cast's lag does not delay its OWN answer: it delays the next command. Casts sent together queue, so for two different
// buffs A then B sent within 2 s, with B answered more than 0.3 s after the send gap, `answer(B) - answer(A)` is the lag of A plus about 0.2 s for B.
// Medians (pairs): shield 4,760 ms (467), stone skin 4,757 (362), frenzy 6,280 (147), imbue 6,261 (58), every other measured buff 3,250 to 3,335
// (11 to 787). The game lags in whole pulses, so the numbers cluster at 3, 4.5 and 6 s; each value is the median minus 0.2 s.
export const BUFF_CATALOG: BuffCatalogEntry[] = [
  { label: 'Sanctuary', cmd: "cast 'sanctuary'", affect: 'sanctuary', lagSec: 3.1 },
  { label: 'Haste', cmd: "cast 'haste'", affect: 'haste', suggestHoldNearLevel: true, lagSec: 3.1 },
  { label: 'Frenzy', cmd: "cast 'frenzy'", affect: 'frenzy', lagSec: 6.1 },
  { label: 'Bless', cmd: "cast 'bless'", affect: 'bless', lagSec: 3.1 },
  { label: 'Armor', cmd: "cast 'armor'", affect: 'armor', lagSec: 3.1 },
  { label: 'Shield', cmd: "cast 'shield'", affect: 'shield', lagSec: 4.6 },
  { label: 'Stone Skin', cmd: "cast 'stone skin'", affect: 'stone skin', lagSec: 4.6 },
  { label: 'Pass Door', cmd: "cast 'pass door'", affect: 'pass door', lagSec: 3.1 },
  { label: 'Fly', cmd: "cast 'fly'", affect: 'fly' },
  { label: 'Detect Invis', cmd: "cast 'detect invis'", affect: 'detect invis', lagSec: 3.1 },
  { label: 'Detect Hidden', cmd: "cast 'detect hidden'", affect: 'detect hidden', lagSec: 3.1 },
  { label: 'Detect Good', cmd: "cast 'detect good'", affect: 'detect good', lagSec: 3.1 },
  { label: 'Detect Evil', cmd: "cast 'detect evil'", affect: 'detect evil', lagSec: 3.1 },
  { label: 'Detect Magic', cmd: "cast 'detect magic'", affect: 'detect magic', lagSec: 3.1 },
  { label: 'Blessing of Peace', cmd: "cast 'blessing of peace'", affect: 'blessing of peace' },
  { label: 'Ancestral Honor', cmd: "cast 'ancestral honor'", affect: 'ancestral honor' },
  { label: 'Imbue', cmd: "cast 'imbue' self", affect: 'imbue', lagSec: 6.1 },
  { label: 'Inspire', cmd: "cast 'inspire'", affect: 'inspire' },
  { label: 'Giant Strength', cmd: "cast 'giant strength'", affect: 'giant strength', lagSec: 3.1 },
  { label: 'Water Breathing', cmd: "cast 'water breathing'", affect: 'water breathing' },
  { label: 'Protection Good', cmd: "cast 'protection good'", affect: 'protection good' },
  { label: 'Protection Evil', cmd: "cast 'protection evil'", affect: 'protection evil' },
  { label: 'Protection Neutral', cmd: "cast 'protection neutral'", affect: 'protection neutral' },
  { label: 'Berserk', cmd: 'berserk', affect: '' },
  // A heal, not an affect. Out of combat only (owner, 2026-11-14, decision D3: the engine enforces it whatever the game answers);
  // the success line is in the game-server logs of 2026-11-14 and 2026-11-18. Catalog only: never pre-filled.
  {
    label: 'Dark Heal',
    cmd: "cast 'dark heal'",
    affect: '',
    combatState: 'out',
    suggestVitalsGate: { stat: 'hp', op: 'below', pct: 70 },
    conditionGated: true,
    successLine: 'a dark healing fills your body',
  },
  // Added 2026-12-04 from the game-server logs (Docker jsonl 2026-01..2026-12-04): each name below is the exact `add_affect` name the game sent after
  // that command (landing counts in the comments). Catalog only: never pre-filled.
  // Umbral Ward: 282 landings, 24 ticks, -1 saves. The in-game help (log of 2026-11-13) says it covers the caster and each group member "who isn't
  // fighting", and "replaces any protection spell already worn and can't be layered with one": do not run it beside a Protection row (the help
  // says so; no log shows the two meeting). Out of combat only, like the help: 0 of 282 landed during a fight.
  { label: 'Umbral Ward', cmd: "cast 'umbral ward'", affect: 'umbral ward', combatState: 'out', lagSec: 3.1 },
  // 349 landings, 10 ticks. Recasting it while up answers "That person is already immune to the dark powers." (see autoleveling-cast-outcome.ts).
  { label: 'Dark Immunity', cmd: "cast 'dark immunity'", affect: 'dark immunity', lagSec: 3.1 },
  // 2056 landings, 20 ticks since the 2026-10-28 reform (5 before it).
  { label: 'Dark Essence', cmd: "cast 'dark essence'", affect: 'dark essence', lagSec: 3.1 },
  // 324 landings, 15 ticks applied.
  { label: 'Self Projection', cmd: "cast 'self projection'", affect: 'self projection', lagSec: 3.1 },
  // 203 landings; the player's own form is `c invis self` (self given, like Imbue).
  { label: 'Invisibility', cmd: "cast 'invisibility' self", affect: 'invisibility', lagSec: 3.1 },
  // A SKILL, not a spell (`cast` answers "You don't know any spells of that name."): the bare command, 344 landings, about 90-100 ticks.
  { label: 'Unholy Rapture', cmd: 'unholy rapture', affect: 'unholy rapture' },
  // 54 and 28 landings, 4 ticks.
  { label: 'Protection Cold', cmd: "cast 'protection cold'", affect: 'protection cold' },
  { label: 'Protection Fire', cmd: "cast 'protection fire'", affect: 'protection fire' },
];

const catalogKey = (cmd: string) => String(cmd ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * True while a saved row is still a guess: it carries `unverified` (set when it was added from a class ability with no catalog entry) AND no catalog
 * entry has its command. A row saved before its ability joined the catalog stops showing the tag once the catalog knows its command.
 */
export function isStillUnverified(row: { cmd: string; unverified?: boolean }): boolean {
  if (!row.unverified) return false;
  const key = catalogKey(row.cmd);
  return !BUFF_CATALOG.some((c) => catalogKey(c.cmd) === key);
}
