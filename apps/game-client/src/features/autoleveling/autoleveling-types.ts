// apps/game-client/src/features/autoleveling/autoleveling-types.ts

/**
 * Autoleveling Types (schema)
 * --------------------------
 * Intent:
 * - Defines the persisted config schema and runtime runState.
 * - v2 is intentionally gated (no implicit migration) to avoid half-baked mappings.
 *
 * Strong step-order inference (engine-driven):
 * - A "Round" is a full loop of:
 *    start triplet -> (trainingPath segments: move + identify + injected encounters) -> reset.endRound -> reset.wait
 * - Encounters (fight flow) are injected asynchronously when terminal output contains a target's lookName.
 * - Engagement is owned by the engine:
 *    initiationCommand template + keyword attempts until fighting starts.
 */

/**
 * Percentage-based vitals precondition, checked against the engine's live GMCP
 * char_data snapshot (AutoLevelingEngine.charVitals) immediately before an action
 * fires. Orthogonal to — and composable with — an action's own kind-specific gate
 * (cooldown, every-N-ticks, affect-missing): this is an ADDITIONAL "and" condition,
 * not a replacement for the older if_hp_pct_below-style single-purpose kinds below
 * (which predate the wizard's Combat step and stay as-is for backward compatibility
 * with existing raw-text step scripts).
 */
export interface AutoLevelVitalsGate {
  stat: 'hp' | 'mp' | 'mv';
  op: 'above' | 'below';
  /** 0-100. Missing/zero max vitals data reads as 100% — see AutoLevelingEngine.vitalsPct. */
  pct: number;
}

/**
 * Fire at most once per round or once per fight, in addition to whatever else gates the
 * action. "Round" = a burst of damage lines with no ~1s gap (AutoLevelingEngine's
 * ROUND_GAP_MS tracker); "fight" = one continuous isFighting=true..false span. Recorded
 * only at the moment the action actually sends — a kind-specific gate (cooldown, ticks,
 * affect) that skips the send does NOT consume the once-per-X slot.
 */
export type AutoLevelOnceKey = 'fight' | 'round';

/**
 * Where the action may be sent from: only while fighting (`in`) or only while not fighting (`out`). Absent = either.
 * The engine decides from the live GMCP `is_fighting`, at the moment it is about to send (not when it was queued), whatever
 * the game would answer (owner decision D3, 2026-11-18: dark heal can only be cast out of combat).
 */
export type AutoLevelCombatState = 'in' | 'out';

/**
 * Only while mounted (`riding`) or only on foot (`walking`). Absent = all. Decided from the live GMCP `is_riding` at the moment
 * the action is about to be sent; before the game has reported it, nothing is blocked.
 */
export type AutoLevelRidingState = 'riding' | 'walking';

/**
 * The enemy's condition as the game words it: seven phrases, each a band of the enemy's hit points. A band is named by its
 * lower edge in percent. The bands are the stock base's (100, 90, 75, 50, 30, 15, 0); DSL's are not verified, so the UI
 * says "about".
 */
export const ENEMY_BAND_FLOORS = [0, 15, 30, 50, 75, 90, 100] as const;
export type AutoLevelEnemyBand = (typeof ENEMY_BAND_FLOORS)[number];

/**
 * Optional enemy-condition precondition on top of the action's own gates: `below` is satisfied while the enemy's current band
 * is lower than `band`, `above` while it is higher (bands compared by their floor, so `above 50` means 75 or better). Never
 * blocks while no condition line has been seen this fight.
 */
export interface AutoLevelEnemyGate {
  op: 'above' | 'below';
  band: AutoLevelEnemyBand;
}

/** One condition of a chain beyond the first of its kind: the same shapes as `vitalsGate` and `enemyGate`, tagged. */
export type AutoLevelCondition = ({ kind: 'vitals' } & AutoLevelVitalsGate) | ({ kind: 'enemy' } & AutoLevelEnemyGate);

/** How many conditions `moreConditions` holds at most (beyond `vitalsGate` and `enemyGate`). */
export const MAX_MORE_CONDITIONS = 8;

/** The largest "recast at N ticks left" a row may store. */
export const MAX_RECAST_TICKS = 999;

/** The longest cast delay (seconds the game stays busy after the buff) a buff row may store. The slowest measured buff is about 5 s. */
export const MAX_BUFF_LAG_SEC = 60;

/** The gates that sit beside `vitalsGate` and `onceKey` on every action that carries them (all optional). */
export interface AutoLevelExtraGates {
  combatState?: AutoLevelCombatState;
  ridingState?: AutoLevelRidingState;
  enemyGate?: AutoLevelEnemyGate;
  /**
   * The conditions after `vitalsGate` and `enemyGate`. Those two keep the first condition of their kind, so an app that
   * does not know this field still enforces them.
   */
  moreConditions?: AutoLevelCondition[];
  /** How the conditions combine. Only ever `'any'`: absent means all of them must hold. Combat state and once-per-X always apply. */
  conditionMatch?: 'any';
}

export type AutoLevelAction =
  | ({ kind: 'send'; cmd: string; vitalsGate?: AutoLevelVitalsGate; onceKey?: AutoLevelOnceKey; lagSec?: number } & AutoLevelExtraGates)
  /**
   * Send cmd only if at least cooldownSec seconds have passed since it was last
   * sent by THIS engine run. Used for fight commands that have an in-game reuse
   * timer (bash, kick, a quaffed pot). cooldownSec 0 behaves like a plain send.
   * Syntax in the step editor: cooldown <sec> <command>
   */
  | ({
      kind: 'send_cooldown';
      cmd: string;
      cooldownSec: number;
      vitalsGate?: AutoLevelVitalsGate;
      onceKey?: AutoLevelOnceKey;
    } & AutoLevelExtraGates)
  /**
   * Send cmd only if at least everyTicks game ticks have elapsed since it was
   * last sent by THIS engine run. A "tick" is the GMCP `tick` event (~40s on
   * DSL). Used for buffs that never register a GMCP affect (berserk, fury) so
   * `if_affect_missing` cannot gate them. everyTicks 0 behaves like a plain send.
   * Syntax in the step editor: every_ticks <n> <command>
   */
  | ({
      kind: 'send_every_ticks';
      cmd: string;
      everyTicks: number;
      vitalsGate?: AutoLevelVitalsGate;
      onceKey?: AutoLevelOnceKey;
      /** Buff rows: seconds the game stays busy after this cast (the row's "delay"). Absent = what the engine learned or the server measured. */
      lagSec?: number;
    } & AutoLevelExtraGates)
  | { kind: 'wait_ms'; ms: number }
  | { kind: 'wait_text'; text: string; caseInsensitive?: boolean; timeoutMs?: number }
  | { kind: 'wait_regex'; pattern: string; flags?: string; timeoutMs?: number }
  | { kind: 'wait_fighting'; value: boolean; timeoutMs?: number }
  /** Conditional sends — checked against live GMCP vitals at execution time. */
  | { kind: 'if_hp_pct_below'; pct: number; cmd: string }
  | { kind: 'if_mp_pct_below'; pct: number; cmd: string }
  | { kind: 'if_mv_pct_below'; pct: number; cmd: string }
  /**
   * Send cmd only when the named affect is NOT currently active.
   * affectName is matched case-insensitively against GMCP AffectData.n.
   * Syntax in the step editor: if_affect_missing "affect name" command
   */
  | ({
      kind: 'if_affect_missing';
      affectName: string;
      cmd: string;
      vitalsGate?: AutoLevelVitalsGate;
      onceKey?: AutoLevelOnceKey;
      /** Re-arm until the affect shows. Absent = on; `false` = send once and leave it to the next checkpoint. */
      retry?: boolean;
      /**
       * Also recast while the affect is still up, once its remaining duration is this many ticks or fewer. A negative
       * duration is permanent and never due. Absent = only when the affect is missing.
       */
      atTicks?: number;
      /** Seconds the game stays busy after this cast (the buff row's "delay"). Absent = what the engine learned or the server measured. */
      lagSec?: number;
    } & AutoLevelExtraGates);

export type AutoLevelPhaseTriplet = {
  /**
   * pre / exec / post is a consistent structure used across major steps.
   * It helps keep "setup", "do the thing", "cleanup" separated.
   */
  pre: AutoLevelAction[];
  exec: AutoLevelAction[];
  post: AutoLevelAction[];
};

export type AutoLevelStepConfig = {
  start: AutoLevelPhaseTriplet;
  move: AutoLevelPhaseTriplet;

  /**
   * Room scan / pre-fight step.
   * exec typically contains a "look" command; the engine's encounter detection
   * (lookName match in terminal text) injects a fight sequence when a target is found.
   */
  identify: AutoLevelPhaseTriplet;

  /**
   * Fight step (engine-owned engagement happens before this).
   * - pre  : runs once when engagement succeeds, before the fight loop starts.
   * - exec : looped every `fightLoopIntervalMs` while isFighting=true.
   *          Supports conditional actions: if_hp_pct_below, if_mp_pct_below, if_mv_pct_below.
   * - post : runs once after the fight loop exits (isFighting=false).
   */
  fight: AutoLevelPhaseTriplet;

  /**
   * Post-fight step — runs once after isFighting=false.
   * Typical use: loot corpses, check health, rest if needed.
   */
  postFight: AutoLevelPhaseTriplet;

  reset: {
    endRound: AutoLevelAction[];
    wait: AutoLevelAction[];
  };
};

/**
 * Targets are stored as “rich” records so the engine has everything it needs
 * without re-querying maps.
 *
 * - lookName is used for encounter detection (terminal output includes match)
 * - keywords are used for engagement attempts in order (first is usually best)
 */
export type AutoLevelTarget = {
  cleanName: string; // stable key
  name: string; // display (may include ANSI)
  lookName: string;
  keywords: string[];

  // helpful metadata for UI
  level?: number;
  damageDice?: string;
  damageType?: string;
  health?: number;

  immunities?: string[];
  resistances?: string[];
  vulnerabilities?: string[];
  affects?: string[];
  offensiveTactics?: string[];
};

export type AutoLevelInitConfigV2 = {
  /** Human-readable selection used by UI (optional but persisted). */
  continentName?: string | null;
  areaName?: string | null;

  /** IDs inferred from beasts response (persisted). */
  continentId: string | null;
  areaId: string | null;

  /**
   * The end-to-end movement path. Semicolon-separated commands.
   * This is what the engine uses for the round loop.
   */
  trainingPath?: string | null;

  /**
   * Optional. If blank, engine defaults to: "kill {name}"
   * Supported placeholders:
   *  - {name}  (preferred)
   *  - {target} (back-compat)
   *  - {keyword}
   */
  initiationCommand?: string | null;

  /**
   * Targets selected in UI.
   */
  targets: AutoLevelTarget[];
};

/**
 * `auto_assist` is the ride-along: the character is grouped behind someone else's leader, so it walks no route and follows the game's own group
 * follow. It keeps its buffs up, runs its fight rows while GMCP says it is fighting, engages a selected target it sees, and applies the weight
 * rule out of combat. Rest rules and the lap wait are not used.
 */
export type AutoLevelMode = 'disabled' | 'dry_run' | 'auto_level' | 'sightsee' | 'auto_assist';

/** Alignment for the kill-XP estimate. Absent = neutral (no XP correction applied). */
export type AutoLevelAlignment = 'good' | 'neutral' | 'evil';

/**
 * A buff the engine watches at runtime, built by the wizard from buff rows that
 * carry an in-combat action and/or a hold-near-level flag. The pre-round recast
 * of a buff still lives in `steps.start.pre`; this list is the extra behaviour
 * that reacts to the affect dropping (mid-combat or near a level-up).
 *
 * Consumed by the engine in a later step — safe to be empty.
 */
export type AutoLevelCriticalBuff = {
  /** GMCP affect name (matched case-insensitively against AffectData.n). */
  affect: string;
  /** The normal out-of-combat recast — used for the post-combat top-up. */
  cmd: string;
  /** Fast item action to use if the affect drops while `is_fighting` (quaff/brandish/zap). */
  inCombatCmd?: string;
  /** Stop refreshing (let it fall) when close to leveling — `tnl` ≤ est. next-kill XP. */
  holdNearLevel?: boolean;
  /** Minimum seconds between reactions for this affect (anti-flap). */
  cooldownSec?: number;
  /** Re-arm until the affect shows. Absent = on; `false` = no retry. */
  retry?: boolean;
};

/**
 * A during-round rest trigger: ALL of the vitals thresholds present on the rule must be
 * at/below their percentage (unset stats aren't checked) for it to fire — the user's own
 * example is "hp below 50% AND mana below 50%". Checked only when NOT fighting. On
 * trigger, the engine runs `rest.endOfRound` (the "go rest/sleep" commands), waits until
 * every present `recoverTo` percentage is reached, then runs `rest.startOfRound` (the
 * "wake/stand" commands) before resuming the route — reusing those two lists rather than
 * carrying its own rest/wake commands, since it's the same underlying rest cycle.
 */
export interface AutoLevelRestDuringRoundRule {
  hp?: number;
  mp?: number;
  mv?: number;
  recoverTo: { hp?: number; mp?: number; mv?: number };
}

/**
 * Rest behavior — all out-of-combat only. `startOfRound` (wake/stand) runs at the very
 * top of every round, before pre-round buffs. `endOfRound` (rest/sleep/camp) runs at the
 * same point as `steps.reset.endRound`, and is reused by `duringRound` triggers as the
 * "how to rest" action list.
 */
export interface AutoLevelRestConfig {
  startOfRound: AutoLevelAction[];
  endOfRound: AutoLevelAction[];
  duringRound: AutoLevelRestDuringRoundRule[];
}

/**
 * Weight/overburden handling — out-of-combat only, ONE rule (not an array like
 * `AutoLevelRestDuringRoundRule[]` — a single threshold + command sequence is what was asked
 * for). `commands` is parsed from the wizard draft's semicolon-separated text the same way
 * Rest's start/end-of-round fields are (parseRestCommands), e.g. "drop gold;drop silver". Fires
 * once when carry-weight% crosses `atOrAbovePct`, and doesn't re-fire until it drops back under
 * the threshold. No separate on/off flag — an empty `commands` list IS off (mirrors Rest's
 * start/end-of-round fields, which have never had one either).
 */
export interface AutoLevelWeightConfig {
  atOrAbovePct: number;
  commands: AutoLevelAction[];
}

export type AutoLevelConfig = {
  version: 3;
  mode: AutoLevelMode;

  init: AutoLevelInitConfigV2;
  steps: AutoLevelStepConfig;

  /** Runtime-watched buffs (in-combat reapply / hold-near-level). May be empty. */
  criticalBuffs: AutoLevelCriticalBuff[];

  /** Rest behavior — start/end-of-round wake/rest actions + during-round threshold triggers. */
  rest: AutoLevelRestConfig;

  /** Weight/overburden handling — see AutoLevelWeightConfig. */
  weight: AutoLevelWeightConfig;

  /**
   * Alignment inputs for the engine's rolling kill-XP estimate (DSL rule:
   * opposite = 2×, same = 0.5×, any-neutral = 1×). Absent = neutral.
   * - `playerAlignment` is set by the wizard's Combat step (a character property).
   * - `targetAlignment` is an optional manual override; normally the engine reads
   *   the mob's alignment live from the `(Golden Aura)` / `(Red Aura)` line prefix.
   */
  playerAlignment?: AutoLevelAlignment;
  targetAlignment?: AutoLevelAlignment;

  loopRounds: boolean;
  roundLoopTimeMs: number;
  idleTimeoutMs: number;

  /**
   * How long to wait (ms) between each iteration of the fight.exec loop.
   * Defaults to 2500ms. Minimum enforced at 500ms by the engine.
   */
  fightLoopIntervalMs: number;

  /**
   * How long to pause (ms) after a movement command succeeds before the next step.
   * Defaults to 600ms.
   */
  moveSettleMs: number;

  /**
   * How long to pause (ms) after sending a non-movement command (e.g. `look`) before
   * processing encounter detections. Allows server response text to arrive before the
   * engine decides whether a mob is present. Defaults to 500ms.
   */
  lookSettleMs: number;

  /**
   * How long to pause (ms) after the postFight triplet completes before re-scanning
   * the room or moving on. Gives the server time to settle after looting/resting.
   * Defaults to 2000ms.
   */
  postFightSettleMs: number;

  fleePk: boolean;
};

export type AutoLevelRunState =
  | { status: 'idle' }
  | { status: 'waiting' }
  | { status: 'resting' }
  | { status: 'running'; round: number; step: string; actionIndex: number }
  /**
   * `reason`: who or what paused it (absent = the player). A `timeout` pause carries `message`, the line the player sees, and raises Copilot's
   * need-help signal. `round` and the rest are absent when the engine paused itself from outside the round loop.
   */
  | { status: 'paused'; round?: number; step?: string; actionIndex?: number; reason?: 'user' | 'flee' | 'timeout'; message?: string }
  | { status: 'stopping' }
  | { status: 'error'; message: string };

/**
 * Snapshot of the rolling kill-XP estimate, taken on every XP gain (see
 * AutoLevelingEngine.emitXpProgress). Kept as its own piece of state — separate from
 * AutoLevelRunState — so it survives status transitions instead of being wiped by the
 * next `setRunState` call, letting the UI keep showing "last kill" info while waiting
 * between rounds.
 */
export interface AutoLevelXpProgress {
  /** tnl drop from the most recent kill. */
  gainedXp: number;
  /** tnl (xp to next level) after that kill. */
  tnl: number;
  /** Rolling-estimate kills remaining to level, or null if there's no estimate yet. */
  killsLeft: number | null;
  /** Rolling average xp/kill (alignment-adjusted) driving the estimate above. */
  estKillXp: number;
  /** Kills counted so far this run. */
  sessionKills: number;
  /**
   * Rolling average ms between kills (paused time excluded), or null until two kills have
   * been seen this run — the first kill has no earlier kill to measure from.
   */
  avgKillMs: number | null;
  /** killsLeft × avgKillMs: projected ms to the next level, or null when either is unknown. */
  etaMs: number | null;
  /** Date.now() when this snapshot was taken. */
  ts: number;
}
