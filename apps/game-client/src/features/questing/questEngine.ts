// apps/game-client/src/features/questing/questEngine.ts
//
// The quest state machine, moved out of the questbot plugin (work item 2026-12-23_quest-tool-window-and-shadow-route-fixes, Phase 2).
// It talks to the game and the terminal only through the QuestHost it is given, so the plugin adapter and the standalone Quest
// binding can both drive it. It must not import React or the plugin host.
//
//   pq start  → walk to quest master → request quest → parse assignment
//             → navigate to area → comb for item → turn in → rest
//
// Adapted from QuestBot.lua (DSL community).

import type { PluginEvent, PluginRuntimeApi } from '@shatteredarchive/types-client';
import {
  type SessionRecord,
  finalizeSession,
  incrementSessionCount,
  loadAllAreaStats,
  loadAllTime,
  recordQuestCompletion,
  resetStats,
} from '../plugins/core-plugins/questbot-stats-idb';
import { mayStartAutomation } from '../emergencyStop/emergencyStop';
import { directionsOf, setQuestMasterPathProvider } from '../questMasterPath';
import { questWalk, type QuestWalk } from '../questWalk';
import {
  createColourLines,
  isActiveQuestInfo,
  isMayRequestQuest,
  isNotOnQuest,
  isQuestAgain,
  isQuestCleared,
  isQuestItemPickup,
  isQuestStep,
  parseQuestCooldown,
  parseQuestHint,
  parseStepArea,
  parseQuestKind,
  parseRecoverItem,
  parseStolenItem,
  parseUncovered,
  type QuestKind,
} from '../worldmap/route/questLine';
import { automationHoldLabels, hasAutomationHolds, whenAutomationClear } from '../automationWait/automationWait';
import { applyAreaOverrides, applyHallOverrides, buildRouteCatalog } from '../plugins/core-plugins/questbot-routes';
import {
  isRouteCustomized,
  parseRouteOverrides,
  stringifyRouteOverrides,
  validateCommands,
  withRoute,
  withoutRoute,
  type RouteOverrides,
} from '../plugins/routeOverrides';
import {
  buildStatsLines,
  fmtMs,
  ITEM_KEYWORDS,
  lastWord,
  PICKUP_PATTERNS,
  projectedQph,
  quoteArg,
  stripAnsi,
} from './questText';
import { collectedLine, parsePickupRules, pickupRuleFor } from './afterPickup';
import { splitList } from './listText';
import { BARRIER_COMMAND, createDrainBarrier, sharedCommandLog, type CommandLog, type DrainBarrier, type DrainResult } from '../autoleveling/autoleveling-queue';
import { enabledBuffs, isKnownBuff, parseBuffLine, type TravelBuff } from './travelBuffs';
import { CLEAR_WINDOW_MS, createClearLedger, type ClearLedger } from './clearLedger';
import { HOME_LABELS, HOME_PATHS, HOME_SHORTCUTS, type CharacterPaths, type HomeKey } from './questHomes';
import { isHomeKey, type HomeResolution } from './questHome';
import { QUEST_AREAS, type QuestArea } from './questAreas';
import { PORT_ARRIVALS, type PortArrival } from './questPorts';
import { buyCommand, planGemStop, putCommand, wholeNumber } from './gemStop';
import { decideSale, shopQuantity } from './saleDecision';
import { parseStepRooms, sameRoom, type StepName } from './stepRooms';
import type { VaultRule } from './afterPickup';

/**
 * What the engine needs from whoever runs it: the settings it reads, the game it sends to, the terminal it writes to.
 * `updateConfig` must persist: a `pq route set` or `pq debug` reaches the host only through it.
 */
export type QuestHost = Pick<PluginRuntimeApi, 'getConfig' | 'sendCommand' | 'writeTerminal' | 'updateConfig'> & {
  /**
   * The home this character quests from and where that came from (their choice, clan or kingdom, a recall-room guess, the user's default).
   * A host without it (the engine tests) reads the `homeLocation` setting as a home key, as the plugin did.
   */
  resolveHome?: () => HomeResolution;
  /** The times (ms) this character cleared a quest, kept between page loads for the game's backoff (clearLedger.ts). A host without it keeps them for the run only. */
  loadClears?: () => number[];
  saveClears?: (times: number[]) => void;
  /** Commands that must reach the game in one burst: each is sent separately, in the same synchronous tick (E68). A host without it sends them one after another. */
  sendBatch?: (commands: string[]) => void;
  /** The title of the room the game last said the character is in (GMCP room_data), or null when none was said. A host without it never holds a step back for a room. */
  roomTitle?: () => string | null;
  /**
   * A key for the room the character stands in: its title, sector and exits, as the game last said them (GMCP room_data), or null when none was said.
   * Two different rooms can share a key (the same title and exits), so it can tell that a move happened, never that one did not. A host without it
   * takes the game's own word for where a gate spell landed.
   */
  roomKey?: () => string | null;
  /**
   * The character's active affects with the ticks each has left (the Autopilot's affects store, fed by the game's GMCP lists): what the travel
   * spells are checked against before the lines the game prints are. A negative duration is permanent. A host without it relies on the lines.
   */
  affects?: () => readonly { n: string; d: number }[];
  /** Calls the listener with each line sent to the game, whoever sent it (the start alias's own casts included); returns the release. A host without it does not wait for an alias to finish. */
  onCommandSent?: (listener: (text: string) => void) => () => void;
  /** Calls the listener with the name of each user timer script as it fires (it sends its commands right after); returns the release. A host without it cannot tell a timer's stall from another. */
  onUserTimer?: (listener: (name: string) => void) => () => void;
};

/** What the engine is doing, for a status line or a window. Gold and QP carry the time they were read (0 = never since the session began). */
export interface QuestSnapshot {
  running: boolean;
  /** Running, or waiting to carry on by itself after a fight or a failed request. */
  active: boolean;
  state: string;
  item: string | null;
  area: string | null;
  room: string | null;
  attempt: number;
  gold: number;
  goldAt: number;
  qp: number;
  qpAt: number;
  sessionQuests: number;
  sessionQp: number;
  sessionGold: number;
  sessionStartedAt: number;
  /** The session's quest points an hour, projected from its average at the last reward (not from the clock); null before the first reward. */
  sessionQpPerHour: number | null;
  /** When the game says the next quest may be asked for (from its "Next quest in ..." line); null when not known. */
  nextQuestAt: number | null;
}

/** The answer of a start request: why a start did not happen is a reason the caller can show. */
export type QuestStartResult = 'started' | 'already-running' | 'held' | 'guide-off' | 'no-home';

export interface QuestEngine {
  onEvent: (host: QuestHost, evt: PluginEvent) => void;
  onAlias: (host: QuestHost, input: string) => boolean | undefined;
  onEmergencyStop: (host: QuestHost) => boolean;
  onConnectionClosed: (host: QuestHost) => void;
  /** The same start as a typed `pq start`. Says why on the terminal when it does not start. */
  start: (host: QuestHost) => QuestStartResult;
  /**
   * The same as a typed `pq resume`: carries on with the quest the game says is active from WHERE THE PLAYER STANDS (no recall to the task master first),
   * for a run a fight, a player attack or a stop interrupted. Nothing is asked for when no quest is active. The same refusals as `start`.
   */
  resume: (host: QuestHost) => QuestStartResult;
  /** The same stop as a typed `pq stop`. */
  stop: (host: QuestHost) => void;
  snapshot: () => QuestSnapshot;
}

function getRouteOverrides(api: QuestHost): RouteOverrides {
  return parseRouteOverrides(api.getConfig().routeOverrides);
}

function getAreas(api: QuestHost): Record<string, QuestArea> {
  // Edited built-in routes replace the defaults
  return applyAreaOverrides(QUEST_AREAS, getRouteOverrides(api));
}

/** Every built-in route with its default commands: what the config editor lists and `pq route` addresses. */
export const ROUTE_CATALOG = buildRouteCatalog(
  Object.fromEntries(
    (Object.keys(HOME_PATHS) as HomeKey[]).map((home) => [home, { label: HOME_LABELS[home], paths: HOME_PATHS[home] }]),
  ),
  QUEST_AREAS,
);

// ── State ─────────────────────────────────────────────────────────────────────

type BotState =
  | 'idle'
  | 'asking'
  | 'checking'
  | 'buffing'
  | 'requesting'
  | 'capturing'
  | 'navigating'
  | 'combing'
  | 'turning-in'
  | 'elite';

/** After arriving at an Elite step's room: how long to wait for the hint (the bot looks once to have the game print it again) before trying another room of the step. */
const HINT_WAIT_MS = 6_000;
/** After sending a step's command, or uncovering the item: how long to wait for the game to go on before stopping. The command is never sent again. */
const STEP_WAIT_MS = 20_000;
/** After a start sent `pq info`: how long to wait for the game's answer before saying it could not be read. Nothing is asked of the game in the meantime. */
const INFO_WAIT_MS = 5_000;
/** Once the answer is seen to be about an active quest: how long to let its other lines (item, place) arrive before reading them. */
const INFO_SETTLE_MS = 1_200;
/** How long a refresh cast is given to be answered before it counts as failed, plus the lag the game still has queued (replyWaitMs). */
const MOVE_REPLY_MS = 4_000;
/** A travel buff's cast with no answer in this time is a spell that was already on (the game says nothing then), plus the queued lag (replyWaitMs). */
const BUFF_REPLY_MS = 2_500;
/** A travel spell with fewer ticks than this left is cast again before a walk: it would run out on the way. */
const TRAVEL_MIN_TICKS = 5;
/** How long a start alias must have sent nothing before the bot asks the game whether it has worked through everything (the drain barrier). */
const ALIAS_QUIET_MS = 2_500;
/** The longest the bot waits for a start alias that keeps sending lines. */
const ALIAS_MAX_MS = 120_000;
/** After the gate says it opened: how long to wait for the prompt that follows the arrival before the room is read anyway. */
const GATE_SETTLE_MS = 3_000;
/** After a stalled walk's look, the pause before it walks on: the room it shows places the bot first. */
const STALL_RESUME_SETTLE_MS = 800;
/** After the prompt that follows a gate, how long the room the host reads may still lag the prompt (the room data is read a moment after the prompt), and how often it is looked at. */
const ROOM_LAG_MS = 2_000;
const GATE_ROOM_POLL_MS = 100;
const REFRESH_OK = /^You feel (?:less tired|fully refreshed)/i;
const REFRESH_FAILED = /^You lost your concentration\./i;
const NO_MANA = /enough mana/i;

/** What `pq info` has said since a start asked: whether a quest is active, its item and place, the cooldown, and the lines no rule could read (shapes only, for the debug output). */
interface InfoRead {
  notOn: boolean;
  active: boolean;
  item: string | null;
  area: string | null;
  room: string | null;
  unread: string[];
}

// ── Plugin factory ─────────────────────────────────────────────────────────────

/** The part of the script runtime the engine uses: the Knockdown triggers it stands down, its alias runner and the timers a stop cancels. */
interface SaScript {
  id: string;
  group?: string;
  enabled?: boolean;
  [key: string]: unknown;
}
interface SaRuntime {
  getAllScripts(): SaScript[];
  upsertScript(script: SaScript): void;
  cancelDoAfterTimers(): void;
  executeAlias?: (name: string) => boolean | void;
}
function saRuntime(): SaRuntime | undefined {
  return (window as unknown as { __SA_RUNTIME__?: { runtime?: SaRuntime } }).__SA_RUNTIME__?.runtime;
}

export function createQuestEngine(): QuestEngine {
  let running = false;
  let state: BotState = 'idle';
  let item: string | null = null;
  let itemKeyword: string | null = null;
  let latestGold = 0;
  let goldAt = 0;
  let nextQuestAt: number | null = null;
  /** When the last reward came (the start of the run before the first): the run time of one quest, waits included, runs from it to the next reward. */
  let lastRewardAt = 0;
  /** The session's quest points an hour, worked once at each reward (see `projectedQph`). */
  let sessionQpPerHour: number | null = null;
  // the wait for the next quest was begun at a start, wherever the character stood, so the next request walks from recall first
  let awaitingFromStart = false;
  // where the last run home left the character: the next request walks from there, so changing the setting while waiting cannot mislead it
  let leftAt: 'rest' | 'master' | 'away' = 'rest';
  let infoRead: InfoRead | null = null;
  /** The inventory being read for the quest item (a resumed quest whose item may already be in hand). */
  let bagCheck: { name: string; found: boolean } | null = null;
  let qpAt = 0;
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
  /**
   * The game works through the character's commands in order, so a step is judged by what the game has answered, not by a clock or a count of
   * prompts: `barrier` sends a sentinel and closes on its answer, and every reply wait adds the lag still queued (autoleveling-queue.ts). The log
   * is the app's one command log, looked up at each use so a reset of it (a new session, a test) is seen.
   */
  const queueLog: Pick<CommandLog, 'allowanceMs' | 'markDrained' | 'reset' | 'record'> = {
    record: (text) => sharedCommandLog().record(text),
    allowanceMs: () => sharedCommandLog().allowanceMs(),
    markDrained: () => sharedCommandLog().markDrained(),
    reset: () => sharedCommandLog().reset(),
  };
  sharedCommandLog(); // bound at creation, so no command sent before the first quest is missed
  let barrierApi: QuestHost | null = null;
  const barrier: DrainBarrier = createDrainBarrier({ send: (command) => barrierApi?.sendCommand(command), log: queueLog });
  /** A reply wait: its base plus the lag the game still has queued. Read before the command is sent, so the command's own lag is not counted. */
  const replyWaitMs = (baseMs: number): number => baseMs + queueLog.allowanceMs();
  /** The start alias at work: lines it sent, and when one was last sent. */
  let aliasWork: { sent: number; last: number; started: number; stop: () => void } | null = null;
  /** The next prompt (`game:char-data`), waited for after the gate to read the room it landed in. */
  let promptWait: { run: () => void; timer: ReturnType<typeof setTimeout> } | null = null;
  let aliasNoticed = false;
  let latestMaxMove = 0;
  /** The clears of this character in the last hour, for the game's backoff (loaded from the host at a start). */
  let ledger: ClearLedger | null = null;
  /** The bot sent `pq clear` itself and recorded it: the game's "Quest cleared." that answers it is not a second clear. */
  let ownClearPending = false;
  /** The game said "You can clear this quest without a wait.": the next clear is free, whatever the ledger counted (it is only an estimate). */
  let freeClearSaid = false;
  /** The game's own word that the next clear carries no wait (printed with a quest assignment and by `pq info`). */
  const FREE_CLEAR_LINE = /^You can clear this quest without a wait\.?$/i;
  /** The area of the Elite step last read, for the after-pickup rule (the steps name it; a Normal quest has `questArea`). */
  let eliteArea: string | null = null;
  /** The gate cast the shortcut is waiting on, and a counter that retires a shortcut walk when the bot stops or a new one begins. */
  let gateWait: {
    timer: ReturnType<typeof setTimeout> | null;
    answer: (what: 'ok' | 'failed' | 'no-mana' | 'silent') => void;
  } | null = null;
  let shortcutToken = 0;
  /** Counts the after-pickup walks: a stop or a new cycle moves it on, and a walk that was waiting for the map finds it changed. */
  let pickupToken = 0;
  /** An after-pickup rule has cleared the game's command stack already (before its commands): the hand-in must not clear it again, which would cancel them. */
  let stackClearedForRule = false;
  /** The room the player stood in when the bot was started, when the map was sure of it (`returnToStart` walks back to it after a quest). */
  let startRoom: { roomId: string; title: string } | null = null;
  /** Moves on with each walk back to the start room and when the bot stops: an older walk finds it changed. */
  let returnToken = 0;
  /** A walk back to the start room is under way (a stop ends it). */
  let returning = false;
  /** A Normal quest walked by the map: the rooms of the quest already looked in, and whether the item has been asked for in this one. */
  let mapComb: {
    visited: Set<string>;
    probing: boolean;
    walked: boolean;
    timer: ReturnType<typeof setTimeout> | null;
    /** The game said the item is not in this room: go on to the next. */
    onEmpty: (() => void) | null;
  } | null = null;
  /** The fight that stopped the bot came during a map comb, so it resumes by the map. */
  let preMapComb = false;
  /** Commands of an after-pickup rule that are for the gem merchant (a sale), kept until the turn-in is done. */
  let pendingSales: string[] = [];
  /** The sale of the rule and the word of the item it sells: the sale is kept (pendingSales) only once the game says the item was collected. */
  let saleWanted: { commands: string[]; item: string } | null = null;
  /** The rule's vault, kept with its sales until the stop at the gem merchant decides (saleDecision.ts). */
  let pendingVault: VaultRule | null = null;
  /** Counts the starts of a run: a step waiting for a room does nothing once a newer run (or a stop) took over. */
  let runEpoch = 0;
  /** The shop list being read for a sale decision, or null. */
  let shopList: { item: string; lines: string[]; finish: () => void } | null = null;
  let roomProblemsShown = '';
  /** The travel buffs known to be on (from the game's own lines; empty after a reconnect). */
  const buffsOn = new Set<string>();
  /** The travel buffs being cast one at a time before a walk (see ensureTravelBuffs). */
  let castBuff: {
    queue: TravelBuff[];
    tries: number;
    timer: ReturnType<typeof setTimeout> | null;
    then: () => void;
  } | null = null;
  /** A walk waiting for a refresh to work (see refreshMovement); dropped by every stop. */
  let moveWait: { then: () => void; tries: number; ok: boolean; timer: ReturnType<typeof setTimeout> | null } | null =
    null;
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

  function walk(api: QuestHost, cmds: string[]): void {
    for (const cmd of cmds) api.sendCommand(cmd);
  }

  function dropBuffWait(): void {
    if (buffWaitDrop) {
      buffWaitDrop();
      buffWaitDrop = null;
    }
  }

  function disableKnockdownTriggers(api: QuestHost): void {
    const rt = saRuntime();
    if (!rt) return;
    const scripts = rt.getAllScripts();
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

  function restoreKnockdownTriggers(api: QuestHost): void {
    if (disabledKnockdownIds.length === 0) return;
    const rt = saRuntime();
    if (!rt) return;
    const scripts = rt.getAllScripts();
    for (const script of scripts) {
      if (disabledKnockdownIds.includes(script.id)) {
        rt.upsertScript({ ...script, enabled: true });
      }
    }
    debug(api, `Re-enabled ${disabledKnockdownIds.length} Knockdown trigger(s)`);
    disabledKnockdownIds = [];
  }

  // ── movement points: read from every prompt (game:char-data). A walk that follows a recall starts once a refresh has worked, or has
  // failed as often as allowed, so it never starts on empty legs because a cast fizzled (the game answers "You feel less tired." or
  // "You lost your concentration."; 29 and 16 of the week's 45 answers). ──
  function refreshCommandOf(api: QuestHost): string {
    return String(api.getConfig().refreshCommand ?? 'cast refresh').trim() || 'cast refresh';
  }

  /** null: no prompt has been read yet, so nothing is known. */
  function movementIsLow(api: QuestHost): boolean | null {
    if (latestMaxMove <= 0) return null;
    const percent = Math.min(99, Math.max(1, Number(api.getConfig().moveRefreshBelow ?? '33') || 33));
    return latestMove <= (latestMaxMove * percent) / 100;
  }

  function dropMoveWait(): void {
    if (moveWait?.timer) clearTimeout(moveWait.timer);
    moveWait = null;
  }

  /**
   * Run `then` (the walk) once movement is fine. Known and low: cast, wait for the game's answer and the prompt that follows, cast again when it
   * failed or did not raise it enough, up to `buffRetries` casts, then go on and say so. Unknown (no prompt yet): the old way, two casts and go on,
   * unless `knownOnly` (a leg of an Elite walk), which then goes on at once.
   */
  function refreshMovement(api: QuestHost, then: () => void, knownOnly = false): void {
    dropMoveWait();
    const low = movementIsLow(api);
    if (low === false || (low === null && knownOnly)) return then();
    if (low === null) {
      api.sendCommand(refreshCommandOf(api));
      api.sendCommand(refreshCommandOf(api));
      return then();
    }
    moveWait = { then, tries: 0, ok: false, timer: null };
    castRefresh(api);
  }

  function castRefresh(api: QuestHost): void {
    const wait = moveWait;
    if (!wait) return;
    wait.tries++;
    wait.ok = false;
    if (wait.timer) clearTimeout(wait.timer);
    const waitMs = replyWaitMs(MOVE_REPLY_MS);
    api.sendCommand(refreshCommandOf(api));
    wait.timer = setTimeout(() => {
      if (moveWait !== wait) return;
      wait.timer = null;
      // an answer without a prompt after it still counts; no answer at all is a failed cast
      if (wait.ok) afterRefresh(api);
      else castFailed(api, 'the game did not answer');
    }, waitMs);
  }

  function finishMove(api: QuestHost, note: string | null): void {
    const wait = moveWait;
    if (!wait) return;
    dropMoveWait();
    if (note) api.writeTerminal?.(`{Y[QuestBot] ${note}{x\n`);
    wait.then();
  }

  function castFailed(api: QuestHost, why: string): void {
    const wait = moveWait;
    if (!wait) return;
    if (wait.tries >= refreshTries(api)) {
      return finishMove(
        api,
        `Movement could not be refreshed (${why}, ${wait.tries} cast(s)): going on with ${latestMove}/${latestMaxMove}.`,
      );
    }
    castRefresh(api);
  }

  /** The game said the cast worked and the next prompt has the new points. */
  function afterRefresh(api: QuestHost): void {
    const wait = moveWait;
    if (!wait) return;
    if (movementIsLow(api) !== true) return finishMove(api, null);
    if (wait.tries >= refreshTries(api)) {
      return finishMove(
        api,
        `Movement is still low after ${wait.tries} cast(s): going on with ${latestMove}/${latestMaxMove}.`,
      );
    }
    castRefresh(api);
  }

  function refreshTries(api: QuestHost): number {
    return Math.max(1, Math.floor(Number(api.getConfig().buffRetries ?? '3')) || 3);
  }

  // ── travel buffs: fly, pass door and invisibility are on before a walk (a locked door or an aggressive mob stops one that lacks them). Each is
  // cast alone and its answer read; the game's own lines keep what is on, so a later walk casts only what wore off. ──
  function dropBuffCast(): void {
    if (castBuff?.timer) clearTimeout(castBuff.timer);
    castBuff = null;
  }

  /**
   * Whether a travel spell is cast before a walk. The game's own list of affects (when the host has it) decides for the three it names: on with
   * enough ticks left is skipped, on with few left is cast again. For anything else, or with no list, what the lines said is used.
   */
  function needsCast(api: QuestHost, buff: TravelBuff): boolean {
    if (isKnownBuff(buff.id)) {
      const mine = api.affects?.().find((a) => a.n.trim().toLowerCase() === buff.id);
      if (mine !== undefined) {
        if (mine.d >= 0 && mine.d < TRAVEL_MIN_TICKS) return true;
        buffsOn.add(buff.id);
        return false;
      }
    }
    return !buffsOn.has(buff.id);
  }

  function ensureTravelBuffs(api: QuestHost, then: () => void): void {
    dropBuffCast();
    const queue = enabledBuffs(api.getConfig().travelBuffs).filter((buff) => needsCast(api, buff));
    if (queue.length === 0) return then();
    castBuff = { queue, tries: 0, timer: null, then };
    castNextBuff(api);
  }

  function castNextBuff(api: QuestHost): void {
    const cast = castBuff;
    if (!cast) return;
    const buff = cast.queue[0];
    if (!buff) {
      dropBuffCast();
      return cast.then();
    }
    cast.tries++;
    // no answer is "already on", so a cast queued behind others (each holds the game about 3 s) is given that long before silence is believed
    const waitMs = replyWaitMs(BUFF_REPLY_MS);
    api.sendCommand(buff.command);
    cast.timer = setTimeout(() => {
      if (castBuff === cast) buffAnswered(api, 'silent');
    }, waitMs);
  }

  function buffAnswered(api: QuestHost, what: 'on' | 'silent' | 'failed' | 'no-mana'): void {
    const cast = castBuff;
    const buff = cast?.queue[0];
    if (!cast || !buff) return;
    if (cast.timer) clearTimeout(cast.timer);
    if (what === 'on' || what === 'silent') {
      buffsOn.add(buff.id);
    } else if (what === 'failed' && cast.tries < refreshTries(api)) {
      return castNextBuff(api);
    } else {
      api.writeTerminal?.(
        `{Y[QuestBot] ${buff.id} could not be cast (${what === 'failed' ? `${cast.tries} casts failed` : 'not enough mana'}): going on without it.{x\n`,
      );
    }
    cast.queue.shift();
    cast.tries = 0;
    castNextBuff(api);
  }

  /** The game's lines about the travel spells: what is on is kept, and the answer to the cast being waited for moves the cast on. */
  function noteBuffLine(api: QuestHost, plain: string): void {
    const said = parseBuffLine(plain);
    if (said) {
      if (said.on) buffsOn.add(said.id);
      else buffsOn.delete(said.id);
      if (said.on && castBuff?.queue[0]?.id === said.id) buffAnswered(api, 'on');
      return;
    }
    if (!castBuff) return;
    if (REFRESH_FAILED.test(plain)) buffAnswered(api, 'failed');
    else if (NO_MANA.test(plain)) buffAnswered(api, 'no-mana');
  }

  /** The game's answers to the refresh cast. */
  function noteMoveLine(api: QuestHost, plain: string): void {
    if (!moveWait) return;
    if (REFRESH_OK.test(plain)) moveWait.ok = true;
    else if (REFRESH_FAILED.test(plain)) castFailed(api, 'the cast failed');
    else if (NO_MANA.test(plain)) finishMove(api, 'Not enough mana to refresh movement: going on.');
  }

  function checkEggBuyThreshold(api: QuestHost): void {
    const threshold = Number(api.getConfig().eggQpThreshold ?? '0');
    if (threshold <= 0 || latestQp < threshold || pendingEggBuy) return;
    pendingEggBuy = true;
    debug(api, `QP ${latestQp} ≥ ${threshold} — egg buy queued for next cycle`);
  }

  // Execute a named alias through the full alias pipeline (same as typing it in the input bar).
  // Falls back to sendCommand if the runtime isn't available.
  /** False when the alias runtime answered that no alias matches the name (the caller says so: a silent skip looks like the buffs never ran). */
  function runAlias(api: QuestHost, aliasName: string): boolean {
    const runtime = saRuntime();
    if (runtime && typeof runtime.executeAlias === 'function') {
      return runtime.executeAlias(aliasName) !== false;
    }
    api.sendCommand(aliasName);
    return true;
  }

  function saveRouteOverrides(api: QuestHost, next: RouteOverrides): void {
    const patch = { routeOverrides: stringifyRouteOverrides(next) };
    api.updateConfig?.(patch);
  }

  /** `pq route list [filter] | show <id> | set <id> <cmd;cmd;…|none> | reset <id|all>` */
  function handleRouteCommand(api: QuestHost, args: string): void {
    const say = (text: string) => api.writeTerminal?.(`{C[QuestBot] ${text}{x\n`);
    const fail = (text: string) => api.writeTerminal?.(`{R[QuestBot] ${text}{x\n`);
    const overrides = getRouteOverrides(api);
    const [verb = '', ...restWords] = args.split(/\s+/).filter(Boolean);
    const rest = args.slice(verb.length).trim();
    const find = (id: string) => ROUTE_CATALOG.routes.find((r) => r.id.toLowerCase() === id.trim().toLowerCase());
    const home = homeNameOf(api);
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
  function shareQuestMasterPath(api: QuestHost): void {
    if (questMasterPathShared) return;
    questMasterPathShared = true;
    setQuestMasterPathProvider(() => {
      const paths = getPaths(api);
      const directions = paths ? directionsOf(paths.quest_master) : null;
      if (directions === null) return null;
      const home = homeKeyOf(api) as HomeKey;
      return { home: HOME_LABELS[home] ?? home, directions };
    });
  }

  /** The home this run walks from: the host's resolution when it has one, else the `homeLocation` setting when it names a home. */
  function homeKeyOf(api: QuestHost): HomeKey | null {
    const resolved = api.resolveHome?.();
    if (resolved) return resolved.home;
    const configured = String(api.getConfig().homeLocation || 'wargar');
    return isHomeKey(configured) ? configured : null;
  }

  /** The home as text for a line the player reads, with whatever the setting holds when it is not a home. */
  function homeNameOf(api: QuestHost): string {
    return homeKeyOf(api) ?? String(api.getConfig().homeLocation || 'wargar');
  }

  function getPaths(api: QuestHost): CharacterPaths | null {
    const loc = homeKeyOf(api);
    const defaults = loc ? HOME_PATHS[loc] : undefined;
    return loc && defaults ? applyHallOverrides(loc, defaults, getRouteOverrides(api)) : null;
  }

  function debug(api: QuestHost, msg: string): void {
    if (api.getConfig().debug) api.writeTerminal?.(`{D[QuestBot] ${msg}{x\n`);
  }

  function sendAllCombSteps(api: QuestHost): void {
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
    stallRetries = 0;
    timerStalls = 0;
    alignLooked = false;
    alignRecalled = false;
  }

  function returnToRest(api: QuestHost): void {
    const paths = getPaths(api);
    if (!paths) return;
    api.sendCommand('recall');
    state = 'idle';
    refreshMovement(api, () => {
      walk(api, restRoute(api, paths));
      walk(api, restCommands(api, paths));
    });
  }

  function eliteChosen(api: QuestHost): boolean {
    return api.getConfig().questDifficulty === 'elite';
  }

  function requestCommand(api: QuestHost): string {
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
    pickupToken++;
    if (mapComb?.timer) clearTimeout(mapComb.timer);
    mapComb = null;
    eliteArea = null;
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

  function stopElite(api: QuestHost, why: string): void {
    stopBot(api);
    api.writeTerminal?.(`{Y[QuestBot] ${why}{x\n`);
  }

  /** A step line: the guide has set (or is setting) the destination for it; walk there once it has. A step printed again (pq info) is the same step. */
  function onEliteStep(api: QuestHost, key: string): void {
    if (key === eliteStep) return;
    clearEliteTimer();
    dropStepWalk();
    questWalk()?.newStep?.(); // before the guide sets this step's destination: what the route arrived at so far is the steps before
    eliteStep = key;
    eliteArea = parseStepArea(key) ?? eliteArea;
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
  function fallBack(api: QuestHost, why: string): void {
    endElite();
    api.writeTerminal?.(
      `{Y[QuestBot] The route cannot take the bot to the task master (${why}): using the home path.{x\n`,
    );
    turnIn(api);
  }

  /** How many moves the home path takes from the recall room to the task master, or null when it is not plain movement (then it cannot be compared). */
  function recallMovesOf(api: QuestHost): number | null {
    const paths = getPaths(api);
    return paths ? (directionsOf(paths.quest_master)?.length ?? null) : null;
  }

  /**
   * The item is in hand: walk to the task master the route shows (the room the game named, else the nearest known one). `recallMoves` is given when the
   * recall is the usual way: the bot then recalls (no failure line, it is the plan) unless the map's way from here takes fewer moves than the home path.
   */
  function returnToMaster(api: QuestHost, recallMoves?: number): void {
    eliteBack = true;
    state = 'elite';
    const recallInstead = (): void => {
      endElite();
      turnIn(api);
    };
    afterGuide(
      () => running && eliteBack,
      (route) => {
        const goal = route.destination();
        if (goal === null || goal.source !== 'quest-master') {
          return recallMoves === undefined ? fallBack(api, 'no task master is known') : recallInstead();
        }
        const here = route.here();
        if (here !== null && goal.roomIds.includes(here)) return handIn(api);
        // a route over the open sea is no walk (the map links the coasts of the continents, and the bot walked on until the game said there was no
        // way on, 2026-12-26): the usual way home is taken at once
        if (route.routeAtSea?.() === true) {
          const why = 'the map\u2019s way crosses the open sea';
          if (recallMoves === undefined) return fallBack(api, why);
          api.writeTerminal?.(`{Y[QuestBot] The map's way to the task master crosses the open sea: recalling and walking the home path.{x\n`);
          return recallInstead();
        }
        if (recallMoves !== undefined) {
          const walkMoves = route.routeLength?.() ?? null;
          if (walkMoves === null || walkMoves >= recallMoves) return recallInstead();
          api.writeTerminal?.(
            `{Y[QuestBot] The map's way to the task master takes ${walkMoves} moves, the recall and home path ${recallMoves}: walking from here.{x\n`,
          );
        }
        refreshMovement(
          api,
          () => {
            if (!running || !eliteBack) return;
            if (!route.start()) return fallBack(api, route.state().blocked ?? 'there is no route from here');
            eliteStarted = true;
            eliteUnwatch = route.subscribe(() => onBackChange(api, route));
            onBackChange(api, route); // a walk that ended while it started
          },
          true,
        );
      },
      (why) => (recallMoves === undefined ? fallBack(api, why) : recallInstead()),
    );
  }

  function onBackChange(api: QuestHost, route: QuestWalk): void {
    const walkState = route.state();
    if (walkState.walking || !running || !eliteBack) return;
    eliteUnwatch?.();
    eliteUnwatch = null;
    eliteStarted = false;
    if (walkState.arrived) return handIn(api);
    fallBack(api, `the walk ended: ${walkState.notice ?? 'it did not arrive'}`);
  }

  /** At the task master: hand the quest in. When nobody takes it, the old way is tried once. */
  /** A `worth` that reads the quest points, not a sentinel: the barrier is told, so its answer is not taken for a sentinel's (see DrainBarrier.stray). */
  function sendWorth(api: QuestHost): void {
    api.sendCommand('worth');
    barrier.stray();
  }

  function handIn(api: QuestHost): void {
    eliteBack = false;
    state = 'turning-in';
    api.sendCommand('pq complete');
    sendWorth(api);
    clearEliteTimer();
    eliteTimer = setTimeout(() => {
      eliteTimer = null;
      fallBack(api, 'nobody took the quest');
    }, STEP_WAIT_MS);
  }

  function beginStepWalk(api: QuestHost, route: QuestWalk): void {
    // a step in the room the player already stands in is arrived at the moment it is set, which clears the destination
    const goal = route.goal?.() ?? route.destination();
    if (goal === null || goal.source !== 'quest') {
      return stopElite(api, 'The route has no room for this step (is Guide me for quests on?), so the bot stopped.');
    }
    const here = route.here();
    if (here !== null && goal.roomIds.includes(here)) return arrivedAtStep(api, route);
    startStepWalk(api, route);
  }

  function startStepWalk(api: QuestHost, route: QuestWalk): void {
    // a leg of the walk starts on movement worth walking on (known and low: refresh first)
    refreshMovement(
      api,
      () =>
        ensureTravelBuffs(api, () => {
          if (!running || state !== 'elite') return;
          const retry = (): void => startStepWalk(api, route);
          const placed = (): boolean => running && state === 'elite';
          if (realignAtSea(api, route, retry, placed)) return;
          if (!route.start()) {
            if (realign(api, route, route.state().blocked ?? 'there is no route from here', retry, placed)) return;
            return stopElite(
              api,
              `The route could not start: ${route.state().blocked ?? 'there is no route from here'}.`,
            );
          }
          eliteStarted = true;
          eliteWalked = true;
          eliteUnwatch?.();
          eliteUnwatch = route.subscribe(() => onWalkChange(api, route));
          onWalkChange(api, route); // a walk that ended while it started
        }),
      true,
    );
  }

  /**
   * The route walker's own words for a walk the MAP could not carry on: a step the game refused or that led nowhere, a room the map does not hold
   * ("This room is not on the map." when the game renamed one), a position it cannot tell, a way it can no longer find. Not a stop by the player, a
   * fight or a lost connection. Every one of these leaves the character where the bot cannot steer, so the quest is given up and the bot goes home
   * by the home's own path, never stopped for good (a run left standing in a hallway the map lacked, 2026-12-25).
   */
  const UNSURE_ARRIVAL = /cannot tell whether this room is the destination/i;
  const MOVE_REFUSED =
    /the move failed|the way is still shut|did not take you anywhere|not on the map|not sure which room|no other way was found|no route from here|move was not confirmed|too far to search|could not be read/i;

  /**
   * A walk that ended because the game never answered a step, not because it refused one (the movement tracker's "(timeout)", or the walker's "the move
   * was not confirmed"): a timer macro or a cast holds the game's input queue for seconds, and the move behind it is answered late (a food macro
   * stopped a quest walk and cost the quest, 2026-12-26). The bot waits until the game has answered everything sent (the drain barrier), looks to
   * place itself, and walks on, up to MAX_STALL_RETRIES times a quest. True when it did; false when the notice is another kind or the tries are used.
   */
  const STALLED_WALK = /\(timeout\)|move was not confirmed/i;
  const MAX_STALL_RETRIES = 2;
  /** A stall within this long of a user timer firing is the timer's doing: it is waited out without using up the tries (up to MAX_TIMER_STALL_RETRIES). */
  const TIMER_STALL_WINDOW_MS = 30_000;
  const MAX_TIMER_STALL_RETRIES = 6;
  let stallRetries = 0;
  let timerStalls = 0;
  /**
   * This run was started by Resume: the quest is carried on from wherever the player stands. A walk that cannot start from here (the map is unsure of
   * the room, no way from there, a way over the open sea) is first re-placed (one `look`), then from the recall room (one `recall`), see `realign`.
   */
  let resuming = false;
  let alignLooked = false;
  let alignRecalled = false;
  /** The last user timer to fire since the bot started: its name and when. Null until one does. */
  let lastTimer: { name: string; at: number } | null = null;
  let timerUnwatch: (() => void) | null = null;

  function watchTimers(api: QuestHost): void {
    timerUnwatch?.();
    timerUnwatch = api.onUserTimer?.((name) => {
      lastTimer = { name, at: Date.now() };
      debug(api, `Timer "${name}" fired: moves sent behind its commands can be answered late.`);
    }) ?? null;
  }

  function dropTimerWatch(): void {
    timerUnwatch?.();
    timerUnwatch = null;
    lastTimer = null;
  }

  function resumeStalledWalk(api: QuestHost, notice: string, resume: () => void, still: () => boolean): boolean {
    if (!STALLED_WALK.test(notice)) return false;
    const byTimer = lastTimer !== null && Date.now() - lastTimer.at <= TIMER_STALL_WINDOW_MS;
    if (byTimer) {
      if (timerStalls >= MAX_TIMER_STALL_RETRIES) return false;
      timerStalls += 1;
    } else {
      if (stallRetries >= MAX_STALL_RETRIES) return false;
      stallRetries += 1;
    }
    const why = byTimer && lastTimer !== null ? `the timer "${lastTimer.name}" fired just before` : 'the game answered late';
    debug(api, `The walk stalled (${notice}; ${why}): waiting for the game to catch up, then looking and walking on.`);
    drain(api, () => {
      // 'ceiling' too: a game that never answers the sentinel is not helped by waiting longer, and the look below says where the bot is
      if (!still()) return;
      api.sendCommand('look');
      setTimeout(() => {
        if (still()) resume();
      }, STALL_RESUME_SETTLE_MS);
    });
    return true;
  }

  /**
   * A resumed run's walk could not start from where the player stands (`why`): the map is unsure which room it is, there is no way from there, or the
   * way crosses the open sea. The route is worked out from the player's place, so it is the place that is put right: one `look` when the map does not
   * know the room (it places the player by what the game shows), then one `recall` (the recall room is always known, and the way is searched again from
   * it). `retry` runs once the game has answered and the route has been searched anew. False (nothing sent) for a run that is not a resume, or when both
   * have been tried.
   */
  function realign(api: QuestHost, route: QuestWalk, why: string, retry: () => void, still: () => boolean): boolean {
    if (!resuming) return false;
    const look = route.here() === null && !alignLooked;
    if (!look && alignRecalled) return false;
    if (look) {
      alignLooked = true;
      debug(api, `Resume: ${why}: looking to place the bot.`);
      api.sendCommand('look');
    } else {
      alignRecalled = true;
      api.writeTerminal?.(`{Y[QuestBot] Resume: ${why}. Recalling, then going on from the recall room.{x\n`);
      api.sendCommand('recall');
    }
    const go = (): void => {
      if (still()) retry();
    };
    // 'ceiling' too: the game's answer is not waited for longer than the drain allows, and the new place is read by the route anyway
    drain(api, () => {
      if (!still()) return;
      setTimeout(() => {
        if (still()) route.settled().then(go, go);
      }, STALL_RESUME_SETTLE_MS);
    });
    return true;
  }

  /** A resumed run starts a walk the map shows crossing the open sea (a character on foot cannot walk it): the way is put right first. */
  function realignAtSea(api: QuestHost, route: QuestWalk, retry: () => void, still: () => boolean): boolean {
    return resuming && route.routeAtSea?.() === true && realign(api, route, 'the map\u2019s way crosses the open sea', retry, still);
  }

  function onWalkChange(api: QuestHost, route: QuestWalk): void {
    const walkState = route.state();
    if (walkState.walking || eliteSent || !running || state !== 'elite') return;
    eliteUnwatch?.();
    eliteUnwatch = null;
    eliteStarted = false;
    if (walkState.arrived) return arrivedAtStep(api, route);
    // the guide moved the destination while the walk went (the quest names the next place to go, and the route follows it): the same step goes on
    // toward the one now shown; a destination the player chose (not the quest's) is no step, and beginStepWalk stops the bot on it
    if (/the destination changed/i.test(walkState.notice ?? '')) {
      const again = (): void => {
        if (running && state === 'elite' && !eliteSent) beginStepWalk(api, route);
      };
      return void route.settled().then(again, again);
    }
    const stillStepping = (): boolean => running && state === 'elite' && !eliteSent;
    if (resumeStalledWalk(api, walkState.notice ?? '', () => beginStepWalk(api, route), stillStepping)) return;
    // the walk reached a room of the step but the map cannot tell which of several look-alike rooms it is (2026-12-26: a cavern of rooms with one
    // title, during a bloodbath): one look shows the hint if this is the room; with none the bot goes home for another quest, it does not stand there
    if (UNSURE_ARRIVAL.test(walkState.notice ?? '')) return arrivedAtStep(api, route, walkState.notice ?? '');
    // a move the game refused (a wrong or shut exit on the map) cannot be walked past: the quest is cleared and asked for anew, like one the map cannot place
    if (MOVE_REFUSED.test(walkState.notice ?? '')) {
      return giveUpMapComb(api, walkState.notice ?? 'the move failed', 'The walk to the quest step');
    }
    stopElite(api, `The walk to the quest step ended: ${walkState.notice ?? 'it did not arrive'}.`);
  }

  /** At a room of the step: the hint is printed at every look, so one look makes it show again if it came before the walk was done. */
  function arrivedAtStep(api: QuestHost, route: QuestWalk, unsure?: string): void {
    const here = route.here();
    if (here !== null) eliteVisited.add(here);
    api.sendCommand('look');
    clearEliteTimer();
    const noHint = (): void => {
      eliteTimer = null; // a hint, a stop or a fight clears this timer, so the run is still waiting for the hint here
      // which room this is is unknown, so no room can be marked tried and none left to walk to: another quest
      if (unsure !== undefined) return giveUpMapComb(api, unsure.replace(/^Walk stopped: /i, ''), 'The walk to the quest step');
      const goal = route.goal?.() ?? route.destination();
      const remaining = goal === null ? [] : goal.roomIds.filter((id) => !eliteVisited.has(id));
      if (eliteVisited.size === 0 || remaining.length === 0 || !route.narrow(remaining)) {
        return stopElite(api, 'No hint showed in the rooms of this step, so the bot stopped.');
      }
      // the narrowed destination has a new route to find before the walk can start
      const walkOn = (): void => {
        if (running && state === 'elite') startStepWalk(api, route);
      };
      route.settled().then(walkOn, walkOn);
    };
    // the longest wait is the ceiling: the game's answer to the look takes about half a second, and the hint is printed with it
    const timer = setTimeout(noHint, replyWaitMs(HINT_WAIT_MS));
    eliteTimer = timer;
    // the game answers in order, so its answer to a sentinel sent behind the look comes after the room and its hint (a look that was
    // waited for 6 s in each of eight look-alike rooms, 2026-12-26). A hint, a stop or a fight clears the timer: this one is then no longer wanted.
    drain(api, (result) => {
      if (result !== 'drained' || eliteTimer !== timer || !running || state !== 'elite') return;
      clearEliteTimer();
      noHint();
    });
  }

  /** The yellow hint: its command is sent once per step (it is printed again at every look). */
  function onEliteHint(api: QuestHost, command: string): void {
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
  function handleQuestLines(api: QuestHost, chunk: string): void {
    const lines = eliteLines.push(chunk);
    if (!running) {
      // not running, the bot still counts the clears the player makes: the game's backoff runs whoever cleared
      for (const raw of lines) {
        if (FREE_CLEAR_LINE.test(stripAnsi(raw).trim())) freeClearSaid = true;
        if (isQuestCleared(raw)) noteCleared(api);
        noteBuffLine(api, stripAnsi(raw).trim());
        barrier.note(stripAnsi(raw).trim()); // the answer of a worth sent before the stop is counted off, so it is not met by a later sentinel
      }
      return eliteLines.clear();
    }
    for (const raw of lines) {
      const plain = stripAnsi(raw).trim();
      barrier.note(plain);
      if (bagCheck !== null && plain.replace(/^(\([^)]*\)\s*)+/, '').toLowerCase() === bagCheck.name) bagCheck.found = true;
      if (FREE_CLEAR_LINE.test(plain)) freeClearSaid = true;
      if (saleWanted !== null && collectedLine(plain, saleWanted.item)) {
        pendingSales = [...saleWanted.commands];
        saleWanted = null;
      }
      if (isQuestCleared(plain)) noteCleared(api);
      noteMoveLine(api, plain);
      noteBuffLine(api, plain);
      noteGateLine(plain);
      if (shopList) {
        shopList.lines.push(plain);
        if (shopQuantity([plain], shopList.item) !== null) shopList.finish();
      }
      if (mapComb?.probing && state === 'combing' && NO_ITEM_HERE.test(plain)) mapComb.onEmpty?.();
      if (state === 'asking') readInfoLine(api, plain);
      else noteCooldownLine(api, plain);
      const open = state === 'requesting' || state === 'capturing' || state === 'asking';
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
          // a quest just asked for whose place the bot cannot work out is cleared and asked for anew (once: the rest of the old quest's lines
          // follow the clear); one resumed from pq info is the player's, so the bot stops there
          if (!played && state === 'asking') {
            return stopElite(
              api,
              `The bot plays Normal and Elite Find quests only; this one is ${kind.difficulty} ${kind.type}. Clear it or play it yourself.`,
            );
          }
          if (!played && navRetryTimerId === null) {
            retryWithNewQuest(
              api,
              `This is a ${kind.difficulty} ${kind.type} quest: the bot cannot place it on the map, so it is cleared.`,
            );
            return;
          }
        }
      }
      const eliteFind = questKind?.type === 'find' && questKind.difficulty === 'elite';
      if (!eliteFind) continue;
      if ((open || state === 'elite') && isQuestStep(plain)) {
        // only a quest just asked for is cleared for its place; one resumed from pq info is the player's to clear
        if ((state === 'requesting' || state === 'capturing') && avoidStepArea(api, plain)) continue;
        if (open) questStartTime = Date.now();
        const carried = state === 'asking' ? (infoRead?.item ?? null) : null;
        if (carried !== null && questWalk()?.goToTaskMaster !== undefined) {
          checkHeld(api, carried, (held) => {
            if (!held) return onEliteStep(api, plain);
            item = carried;
            itemKeyword = ITEM_KEYWORDS[carried] ?? lastWord(carried);
            bringItemHome(api);
          });
          continue;
        }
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
        const area = eliteArea;
        endElite();
        afterPickup(api, area, (recalled) => {
          const config = api.getConfig();
          if (!config.returnByRecall) return returnToMaster(api);
          // the recall is the usual way, unless the map's way from here is shorter than the home path from the recall room
          const recallMoves = recalled || !config.walkWhenShorter ? null : recallMovesOf(api);
          if (recallMoves === null) return turnIn(api, recalled);
          returnToMaster(api, recallMoves);
        });
        return;
      }
    }
  }

  /**
   * The item is in hand. When a rule names this quest's area: walk to its room by the map (when it names one), send its commands in one
   * burst, keep its sales for the gem merchant, and carry on with the way back (`recalled`: the rule's own recall already went out).
   * No rule, or a rule that cannot be followed (no map, no such room, the walk did not arrive): carry on at once from where the bot is.
   */
  function afterPickup(api: QuestHost, areaName: string | null, next: (recalled: boolean) => void): void {
    const parsed = parsePickupRules(api.getConfig().afterPickupRules);
    for (const problem of parsed.problems) api.writeTerminal?.(`{Y[QuestBot] ${problem}{x\n`);
    const rule = pickupRuleFor(parsed.rules, areaName);
    if (!rule) return next(false);

    state = 'turning-in';
    // the stack is cleared here, before the rule's commands, of what a comb left queued: the hand-in clears it too, and that would
    // cancel the rule's own commands still held by the game (a `~` after "get all cabinet" cancelled the pick-up on 2026-12-26)
    api.sendCommand('~');
    stackClearedForRule = true;
    const token = ++pickupToken;
    const still = (): boolean => running && pickupToken === token;
    const skip = (why: string): void => {
      if (!still()) return;
      api.writeTerminal?.(
        `{Y[QuestBot] After-pickup rule for ${rule.area}: ${why}, so its commands were not sent.{x\n`,
      );
      next(false);
    };
    const burst = (): void => {
      if (!still()) return;
      // a sale of what the commands collect is made only if the game says they did (a cabinet can be empty)
      pendingSales = rule.item === null ? [...rule.sell] : [];
      saleWanted = rule.item !== null && rule.sell.length > 0 ? { commands: [...rule.sell], item: rule.item } : null;
      pendingVault = rule.vault;
      if (rule.commands.length > 0) {
        if (api.sendBatch) api.sendBatch(rule.commands);
        else for (const cmd of rule.commands) api.sendCommand(cmd);
      }
      next(rule.commands.some((cmd) => cmd.trim().toLowerCase() === 'recall'));
    };
    if (rule.room === null) return burst();
    walkToPlace(api, rule.area, rule.room, still, burst, skip);
  }

  /**
   * Walk to a room of an area by its title, by the map: the guide finds the room, the route walks (after a movement check). `arrived` runs
   * when the walk got there (at once when the bot already stands in it); `failed` runs with the reason when it cannot (no route, no such room,
   * the walk did not end there). Neither runs once `still` is false (the bot was stopped or a newer walk took over).
   */
  function walkToPlace(
    api: QuestHost,
    area: string,
    room: string,
    still: () => boolean,
    arrived: () => void,
    failed: (why: string) => void,
  ): void {
    const route = questWalk();
    if (route === null) return failed('the route is not available');
    walkTo(api, route, route.goToPlace(area, room), `the map has no room "${room}" there`, still, arrived, failed);
  }

  /** The walk of `walkToPlace` to whatever `shown` made the destination: the same checks, the same movement refresh, the same ending. */
  function walkTo(
    api: QuestHost,
    route: QuestWalk,
    shown: Promise<boolean>,
    missing: string,
    still: () => boolean,
    arrived: () => void,
    failed: (why: string) => void,
    started?: () => void,
  ): void {
    shown.then(
      (found) => {
        if (!still()) return;
        if (!found) return failed(missing);
        const goal = route.destination();
        const here = route.here();
        if (goal !== null && here !== null && goal.roomIds.includes(here)) return arrived();
        refreshMovement(
          api,
          () => {
            if (!still()) return;
            if (!route.start()) return failed(route.state().blocked ?? 'there is no route from here');
            started?.();
            eliteStarted = true;
            eliteUnwatch?.();
            eliteUnwatch = route.subscribe(() => {
              const walkState = route.state();
              if (walkState.walking || !still()) return;
              eliteUnwatch?.();
              eliteUnwatch = null;
              eliteStarted = false;
              if (walkState.arrived) return arrived();
              failed(`the walk ended: ${walkState.notice ?? 'it did not arrive'}`);
            });
          },
          true,
        );
      },
      () => failed('the map could not be read'),
    );
  }

  /**
   * Before a recall: where the player is, and the best way to the home's task master from there. Already with them, `arrived` runs with nothing
   * walked; a map walk shorter than the home's walk from the recall room is taken (`walkWhenShorter`); anything else, or anything the map cannot
   * say, is `byRecall`. A player the map cannot place is looked for first.
   */
  function approachMaster(
    api: QuestHost,
    paths: CharacterPaths,
    still: () => boolean,
    arrived: () => void,
    byRecall: () => void,
  ): void {
    const route = questWalk();
    if (route === null || route.goToTaskMaster === undefined) return byRecall();
    const say = (text: string): void => void api.writeTerminal?.(`{Y[QuestBot] ${text}{x\n`);
    const unreadable = (): void => {
      if (still()) byRecall();
    };
    const judge = (): void => {
      if (!still()) return;
      route.goToTaskMaster!().then((found) => {
        if (!still()) return;
        const goal = found ? route.destination() : null;
        const here = route.here();
        if (goal === null || here === null) return byRecall();
        if (goal.roomIds.includes(here)) {
          say('You are with the task master: no recall.');
          return arrived();
        }
        const walkMoves = route.routeLength?.() ?? null;
        const recallMoves = directionsOf(paths.quest_master)?.length ?? null;
        if (api.getConfig().walkWhenShorter === false || walkMoves === null || recallMoves === null) return byRecall();
        if (walkMoves >= recallMoves || route.routeAtSea?.() === true) return byRecall();
        say(`The task master is ${walkMoves} moves away, recall and the home path ${recallMoves}: walking from here.`);
        ensureTravelBuffs(api, () => {
          if (!still()) return;
          walkTo(api, route, Promise.resolve(true), '', still, arrived, (why) => {
            say(`The walk to the task master failed (${why}): recalling.`);
            byRecall();
          });
        });
      }, unreadable);
    };
    if (route.here() !== null) return judge();
    api.sendCommand('look');
    drain(api, () => {
      if (!still()) return;
      setTimeout(() => {
        if (still()) route.settled().then(judge, unreadable);
      }, STALL_RESUME_SETTLE_MS);
    });
  }

  /** The quest item is in hand: to the task master by the best way from here, and hand it in. */
  function bringItemHome(api: QuestHost): void {
    const paths = getPaths(api);
    if (!paths) return;
    state = 'turning-in';
    const epoch = runEpoch;
    approachMaster(
      api,
      paths,
      () => running && runEpoch === epoch && state === 'turning-in',
      () => handIn(api),
      () => turnIn(api),
    );
  }

  /**
   * Whether the quest item `name` is already carried (`pq info` does not say): the inventory is read, up to the sentinel behind it. Without a map
   * that can find the task master nothing is asked and the quest is walked as before.
   */
  function checkHeld(api: QuestHost, name: string | null, then: (held: boolean) => void): void {
    if (name === null || questWalk()?.goToTaskMaster === undefined) return then(false);
    state = 'checking';
    const epoch = runEpoch;
    const check = { name, found: false };
    bagCheck = check;
    barrier.cancel();
    api.sendCommand('inventory');
    drain(api, () => {
      if (bagCheck === check) bagCheck = null;
      if (running && runEpoch === epoch && state === 'checking') then(check.found);
    });
  }

  /** The way to the quest's area for a quest already in hand: by the map from where the player stands, else by the tables from the recall room. */
  function goOnToArea(api: QuestHost): void {
    const byTables = (): void => {
      api.sendCommand('recall');
      refreshMovement(api, () => navigateByTables(api));
    };
    state = 'navigating';
    if (normalByMap(api)) return beginMapComb(api, byTables);
    byTables();
  }

  // ── the shortcut: from the clan hall a gate spell lands near the quest master's town, and the map walks the rest. The gate is cast into an
  // empty queue (the game works through commands in order, and a failure line of an earlier cast must not be taken for the gate's), and what
  // it did is judged by the room the bot stands in after it. A cast that fails, a gate that did not take the bot, or a walk that cannot be
  // made falls back to walking the home's own path, so the bot is never stuck for want of a spell. ──
  const GATE_REPLY_MS = 4000;
  const GATE_OK = /^You step through a gate and vanish\./i;
  const GATE_FAILED = /^You failed\.|^You lost your concentration\./i;
  function dropGateWait(): void {
    if (gateWait?.timer) clearTimeout(gateWait.timer);
    gateWait = null;
    dropPromptWait();
    barrier.cancel();
    shortcutToken++;
  }

  function dropPromptWait(): void {
    if (promptWait) clearTimeout(promptWait.timer);
    promptWait = null;
  }

  /** Runs `run` once, at the next prompt, or after GATE_SETTLE_MS when none comes (the room the bot arrived in is known by then). */
  function afterNextPrompt(run: () => void): void {
    dropPromptWait();
    const wait = {
      run: (): void => {
        if (promptWait !== wait) return;
        dropPromptWait();
        run();
      },
      timer: setTimeout(() => wait.run(), GATE_SETTLE_MS),
    };
    promptWait = wait;
  }

  /** Asks the game to say when it has worked through everything sent so far. */
  function drain(api: QuestHost, done: (result: DrainResult) => void): void {
    barrierApi = api;
    barrier.drain(done);
  }

  /** `drain`, unless the log says nothing that carries lag was sent since the game last answered (then the queue is empty and no sentinel is sent). */
  function drainIfBusy(api: QuestHost, done: (result: DrainResult) => void): void {
    if (queueLog.allowanceMs() <= 0) return done('drained');
    drain(api, done);
  }

  /** The game's answer to the gate cast being waited for. */
  function noteGateLine(plain: string): void {
    if (!gateWait) return;
    if (GATE_OK.test(plain)) gateWait.answer('ok');
    else if (NO_MANA.test(plain)) gateWait.answer('no-mana');
    else if (GATE_FAILED.test(plain)) gateWait.answer('failed');
  }

  /**
   * Cast the home's gate and walk the rest by the map. `request` is the next step at the quest master; `walkHome` the usual way (used
   * from the hall when the cast does not work, from the recall room when the cast worked but the map could not take the bot on).
   */
  function tryShortcut(
    api: QuestHost,
    gate: string,
    place: { area: string; room: string },
    paths: CharacterPaths,
    request: () => void,
    walkHome: () => void,
  ): void {
    dropGateWait();
    const token = shortcutToken;
    const still = (): boolean => running && shortcutToken === token;
    const say = (text: string): void => void api.writeTerminal?.(`{Y[QuestBot] ${text}{x\n`);
    const fromRecall = (why: string): void => {
      if (!still()) return;
      say(`The shortcut walk failed (${why}): recalling and walking the usual way.`);
      api.sendCommand('recall');
      walk(api, paths.quest_master);
      request();
    };
    let tries = 0;
    let roomBefore: string | null = null;
    /** The room as the host reads it now; null when it cannot be read. */
    const roomNow = (): string | null => api.roomKey?.() ?? null;
    const roomUnchanged = (): boolean => roomBefore !== null && roomBefore === roomNow();
    const roomChanged = (): boolean => {
      const now = roomNow();
      return roomBefore !== null && now !== null && roomBefore !== now;
    };
    /** The gate took the bot: the travel spells, then the map for the rest. */
    const landed = (): void => {
      if (!still()) return;
      ensureTravelBuffs(api, () => {
        if (!still()) return;
        // the gate's lag is not over when it opens: the game's answer to the first move comes 2-3 s late (the bot recalled 1.2 s after that move,
        // 2026-12-26). The log counts the gate's lag from now, so the walk starts only once the game has answered a sentinel behind it.
        queueLog.record(gate);
        drainIfBusy(api, (result) => {
          if (!still()) return;
          if (result === 'ceiling') return fallback('The game did not answer in time after the gate');
          walkToPlace(api, place.area, place.room, still, request, fromRecall);
        });
      });
    };
    /** The usual way: one visible line saying why, then the walk (the queue is empty or the game is not answering at all, so nothing is out of step). */
    const fallback = (why: string): void => {
      if (!still()) return;
      say(`${why}: walking the usual way.`);
      walkHome();
    };
    const cast = (): void => {
      tries++;
      const waitMs = replyWaitMs(GATE_REPLY_MS);
      const castAt = Date.now();
      roomBefore = roomNow();
      api.sendCommand(gate);
      const wait = {
        timer: setTimeout(() => wait.answer('silent'), waitMs) as ReturnType<typeof setTimeout> | null,
        answer: (what: 'ok' | 'failed' | 'no-mana' | 'silent'): void => {
          if (gateWait !== wait) return;
          if (wait.timer) clearTimeout(wait.timer);
          wait.timer = null;
          if (what === 'silent') {
            // the answer may only be late, or missed: the game is asked to say when it is through its queue, then the room says what the gate did.
            // The gate stays armed meanwhile, so a late line of the game still answers it (and ends the drain).
            return drain(api, (result) => {
              if (gateWait !== wait || !still()) return;
              gateWait = null;
              if (result === 'drained' && roomChanged()) return landed();
              const secs = Math.round((Date.now() - castAt) / 1000);
              fallback(
                `The gate did not open (no answer after ${secs} s${result === 'ceiling' ? ', and the game did not answer in time either' : ' and the room is the same'})`,
              );
            });
          }
          gateWait = null;
          barrier.cancel(); // a late answer to a gate whose drain was still out
          if (what === 'ok') {
            // a host that cannot read the room takes the game's word; otherwise the room after the arrival decides (the line and the room data come in either order)
            if (!api.roomKey) return landed();
            // the prompt can come before the host has read the new room (the room data of the arrival is read a moment later: the gate to the slum
            // lord went to the usual way 9 ms after the prompt, 2026-12-26), so an unchanged room is looked at again for a while before it counts
            return afterNextPrompt(() => {
              const until = Date.now() + ROOM_LAG_MS;
              const look = (): void => {
                if (!still()) return;
                if (!roomUnchanged()) return landed();
                if (Date.now() >= until) return fallback('The gate said it opened but the room did not change');
                setTimeout(look, GATE_ROOM_POLL_MS);
              };
              look();
            });
          }
          if (what === 'failed' && tries < refreshTries(api)) return cast();
          fallback(
            what === 'no-mana'
              ? 'Not enough mana for the gate'
              : `The gate did not open (${what === 'failed' ? `${tries} casts failed` : 'no answer'})`,
          );
        },
      };
      gateWait = wait;
    };
    state = 'requesting';
    api.sendCommand('stand');
    // the travel spells first: they stay on through the gate, and the walk after it needs them. The gate goes into an empty queue.
    ensureTravelBuffs(api, () => {
      if (!still()) return;
      drainIfBusy(api, (result) => {
        if (!still()) return;
        if (result === 'ceiling') return fallback('The game did not answer in time, so the gate was not cast');
        cast();
      });
    });
  }

  function requestQuest(api: QuestHost, fromRecall = false): void {
    // a spell the game says nothing about wearing off is cast again for each quest
    for (const id of Array.from(buffsOn)) if (!isKnownBuff(id)) buffsOn.delete(id);
    const paths = getPaths(api);
    if (!paths) {
      api.writeTerminal?.(`{R[QuestBot] No paths for home location "${homeNameOf(api)}"{x\n`);
      running = false;
      return;
    }

    if (questAttemptCount >= 3) {
      api.writeTerminal?.(`{R[QuestBot] 3 failed quest attempts — stopping. Type pq start to retry.{x\n`);
      running = false;
      questAttemptCount = 0;
      api.sendCommand('recall');
      refreshMovement(api, () => {
        walk(api, restRoute(api, paths));
        walk(api, restCommands(api, paths));
      });
      return;
    }

    questAttemptCount++;
    debug(api, `Quest attempt ${questAttemptCount} of 3`);

    dropBuffWait(); // a new cycle replaces a wait still pending from the last one
    dropMoveWait();
    dropBuffCast();
    dropGateWait();
    dropWalkBack();

    runStartAlias(api, () => beginQuestWalk(api, fromRecall));
  }

  /**
   * The start alias (the player's buff script), then `then`. An alias that casts over time holds the automation for as long as it works,
   * and `then` runs when it is done, so nothing walks or gates before the buffs are on.
   */
  function runStartAlias(api: QuestHost, then: () => void): void {
    const startAlias = String(api.getConfig().startAlias ?? '').trim();
    let working = false;
    if (startAlias) {
      debug(api, `Running start alias: ${startAlias}`);
      // listening starts before the alias runs, so none of the lines it sends is missed
      working = watchAliasWork(api);
      if (!runAlias(api, startAlias)) {
        dropAliasWork();
        working = false;
        api.writeTerminal?.(
          `{Y[QuestBot] The start alias "${startAlias}" matches no alias, so nothing was run before the quest. Check its name in the Safety tab.{x\n`,
        );
      } else {
        api.writeTerminal?.(`{C[QuestBot] Start alias: ${startAlias}{x\n`);
      }
    } else if (!aliasNoticed) {
      aliasNoticed = true;
      api.writeTerminal?.(
        '{Y[QuestBot] No start alias is set for this character or in your defaults, so no buffs script runs before the quest (Safety tab).{x\n',
      );
    }

    if (working && !hasAutomationHolds()) {
      state = 'buffing';
      api.writeTerminal?.('{C[QuestBot] Waiting for the start alias to finish...{x\n');
      buffWaitDrop = awaitAliasWork(api, () => {
        buffWaitDrop = null;
        if (running) then();
      });
      return;
    }
    dropAliasWork();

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
        then();
      });
      return;
    }

    then();
  }

  /** Starts counting the lines the start alias sends. False when the host cannot see sent lines (then nothing is waited for). */
  function watchAliasWork(api: QuestHost): boolean {
    dropAliasWork();
    if (api.onCommandSent === undefined) return false;
    const now = Date.now();
    const work = { sent: 0, last: now, started: now, stop: (): void => undefined };
    work.stop = api.onCommandSent((text) => {
      if (barrier.pending() && text.trim().toLowerCase() === BARRIER_COMMAND) return; // the sentinel is the bot's own line, not the alias's
      work.sent += 1;
      work.last = Date.now();
    });
    aliasWork = work;
    return true;
  }

  function dropAliasWork(): void {
    aliasWork?.stop();
    aliasWork = null;
  }

  /**
   * Calls `done` once the game has worked through everything the start alias sent. The alias has to have sent nothing for ALIAS_QUIET_MS (a script
   * sends its lines in bursts and waits for answers between them); then the game is asked to say when it has dealt with them, by the sentinel (the
   * drain barrier: the game answers in order, so its answer can only come after the last cast). Prompts, ticks and other lines say nothing about
   * that (RUNLOOP-16). A line the alias sends behind the sentinel is asked for again. An alias that sent nothing needs no sentinel. After
   * ALIAS_MAX_MS of sending, or when the sentinel is not answered in time, it says so and goes on. Returns a function that drops the wait.
   */
  function awaitAliasWork(api: QuestHost, done: () => void): () => void {
    const giveUp = (): void => {
      dropAliasWork();
      api.writeTerminal?.('{Y[QuestBot] The start alias did not go quiet in time. Carrying on with the quest.{x\n');
      done();
    };
    const settle = (work: NonNullable<typeof aliasWork>): void => {
      const sentBefore = work.sent;
      drain(api, (result) => {
        if (result === 'ceiling') return giveUp();
        if (work.sent > sentBefore) return settle(work); // the alias sent more behind the sentinel
        dropAliasWork();
        done();
      });
    };
    const timer = setInterval(() => {
      const work = aliasWork;
      if (work === null) {
        clearInterval(timer);
        return;
      }
      const now = Date.now();
      const capped = now - work.started >= ALIAS_MAX_MS;
      const quiet = now - work.last >= ALIAS_QUIET_MS;
      if (!capped && !quiet) return;
      clearInterval(timer);
      if (capped) return giveUp();
      if (work.sent === 0) {
        dropAliasWork();
        return done();
      }
      settle(work);
    }, 500);
    return () => {
      clearInterval(timer);
      dropAliasWork();
      barrier.cancel();
    };
  }

  /** The walk to the quest master and the request, once the start alias (and anything it held the automation for) is done. */
  function beginQuestWalk(api: QuestHost, fromRecall: boolean): void {
    const paths = getPaths(api);
    if (!paths) {
      api.writeTerminal?.(`{R[QuestBot] No paths for home location "${homeNameOf(api)}"{x\n`);
      running = false;
      state = 'idle';
      return;
    }

    state = 'requesting';
    debug(api, 'Walking to quest master');

    const sendRequest = (): void => {
      api.sendCommand(requestCommand(api));
      state = 'capturing';
    };
    /** At the quest master: the egg (in its room, when one is set), then the request. */
    const request = (): void => {
      if (pendingEggBuy && Number(api.getConfig().eggQpThreshold ?? '0') > 0) {
        guard(
          api,
          'egg',
          () => {
            const eggContainer =
              String(api.getConfig().eggContainer ?? '').trim() || String(api.getConfig().gemPouch ?? '').trim();
            debug(api, 'Buying egg');
            api.sendCommand('pq buy egg');
            if (eggContainer) api.sendCommand(`put egg ${quoteArg(eggContainer)}`);
            pendingEggBuy = false;
            sendRequest();
          },
          sendRequest,
        );
        return;
      }
      sendRequest();
    };

    // the shortcut: a gate from wherever the bot is (a spell does not need the hall), the map for the rest; the usual walk is the fallback
    const home = homeKeyOf(api);
    const shortcut = home ? HOME_SHORTCUTS[home] : undefined;
    const useShortcut = Boolean(api.getConfig().useShortcuts && shortcut && questWalk() !== null);

    const recallWalk = (): void => {
      api.sendCommand('recall');
      refreshMovement(api, () =>
        ensureTravelBuffs(api, () => {
          walk(api, paths.quest_master);
          request();
        }),
      );
    };

    // recall + quest_master is pure movement (no spell dependencies).
    // to_quest_master starts with c fly/c pass which can leave the character
    // at the wrong position if a spell fails mid-path.
    const byRecall = (): void => {
      if (useShortcut && shortcut) tryShortcut(api, shortcut.gate, shortcut.place, paths, request, recallWalk);
      else recallWalk();
    };
    /** From a place the bot does not know by heart: no recall when the task master is here or nearer on foot. */
    const fromHere = (): void => {
      const epoch = runEpoch;
      approachMaster(
        api,
        paths,
        () => running && runEpoch === epoch && state === 'requesting',
        () => ensureTravelBuffs(api, request),
        byRecall,
      );
    };

    if (fromRecall) return fromHere();

    const beeContainer = String(api.getConfig().beeContainer ?? '').trim();
    if (beeContainer) {
      guard(api, 'bees', () => {
        debug(api, `Getting bees from ${beeContainer}`);
        api.sendCommand(`get bees ${beeContainer}`);
      });
    }
    const qmCmds = [...paths.to_quest_master];
    qmCmds.pop(); // remove trailing 'pq request find', sent explicitly below
    // the home's walk starts in the resting room: from anywhere else only its 'stand' and casts are kept
    const casts = qmCmds.filter((cmd) => cmd === 'stand' || cmd.startsWith('c '));
    if (leftAt === 'away') {
      walk(api, casts);
      return fromHere();
    }
    const walkHome = (): void => {
      walk(api, leftAt === 'rest' ? qmCmds : casts);
      request();
    };
    if (useShortcut && shortcut && leftAt !== 'master') {
      tryShortcut(api, shortcut.gate, shortcut.place, paths, request, walkHome);
      return;
    }
    walkHome();
  }

  /** True when `name` is in `line` as whole words ("ivory waste" in "...a trophy room in ivory waste."). */
  function phraseIn(line: string, name: string): boolean {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`).test(line);
  }

  /** The areas the player does not want a quest in (`avoidAreas`: names as the game prints them, separated by commas, semicolons or lines). */
  function avoidedAreas(api: QuestHost): string[] {
    return splitList(api.getConfig().avoidAreas).map((area) => area.toLowerCase());
  }

  /**
   * The request named a place the player avoids: clear it at once, before any walking, with a free clear. With none left the bot takes the
   * quest, unless `waitOutBackoff` is on, when it clears anyway and waits the game's time. True: the quest was cleared.
   */
  function avoidStepArea(api: QuestHost, stepLine: string): boolean {
    // an avoided name matches the area the step names, or any other part of the step line (a subzone picked from the map list)
    const named = parseStepArea(stepLine);
    const avoided = avoidedAreas(api);
    const plain = stripAnsi(stepLine).toLowerCase();
    const area =
      named !== null && avoided.includes(named) ? named : (avoided.find((name) => phraseIn(plain, name)) ?? null);
    if (area === null) return false;
    const free = clears(api).freeLeft(Date.now()) > 0;
    if (!free && !api.getConfig().waitOutBackoff) {
      api.writeTerminal?.(
        `{Y[QuestBot] ${area} is on your avoid list, but no clear is free for the next ${fmtMs(CLEAR_WINDOW_MS)}: taking this quest. Turn on "wait out the backoff" to clear it anyway.{x\n`,
      );
      return false;
    }
    retryWithNewQuest(api, `${area} is on your avoid list`, false);
    return true;
  }

  /** `counted`: a bad quest counts toward the three that end the cycle; a quest cleared by choice (an avoided area) does not. */
  function retryWithNewQuest(api: QuestHost, reason: string, counted = true): void {
    api.writeTerminal?.(`{Y[QuestBot] ${reason}{x\n`);

    if (counted && questAttemptCount >= 3) {
      api.writeTerminal?.(`{R[QuestBot] 3 consecutive bad quests — returning to rest{x\n`);
      returnToRest(api);
      return;
    }

    // Fetch fresh QP — response arrives during the 45s wait and updates pendingEggBuy
    sendWorth(api);

    // Honour a pending egg buy before clearing so we don't miss the breakpoint
    if (pendingEggBuy && Number(api.getConfig().eggQpThreshold ?? '0') > 0) {
      guard(api, 'egg', () => {
        const eggContainer =
          String(api.getConfig().eggContainer ?? '').trim() || String(api.getConfig().gemPouch ?? '').trim();
        debug(api, 'Buying egg before clearing quest');
        api.sendCommand('pq buy egg');
        if (eggContainer) api.sendCommand(`put egg ${quoteArg(eggContainer)}`);
        pendingEggBuy = false;
      });
    }

    // the game's backoff is known from the ledger: the next request goes out after the delay setting, or after the wait the game makes
    const wait = recordClear(api);
    ownClearPending = true;
    const delay = Math.max(requestDelayMs(api), wait);
    if (wait > 0) nextQuestAt = Date.now() + wait;
    api.writeTerminal?.(
      `{Y[QuestBot] Clearing quest — asking again in ${fmtMs(delay)} (attempt ${questAttemptCount}/3${wait > 0 ? ', the game makes this clear wait' : ''}){x\n`,
    );
    api.sendCommand('pq clear');
    state = 'requesting';

    if (navRetryTimerId !== null) {
      clearTimeout(navRetryTimerId);
    }
    navRetryTimerId = setTimeout(() => {
      navRetryTimerId = null;
      if (!running) return;
      if (counted) questAttemptCount++;
      debug(api, `Quest re-request attempt ${questAttemptCount} of 3`);
      resetQuest();

      // worth response has arrived by now — buy egg if threshold was crossed during the wait
      const sendRetry = (): void => {
        api.sendCommand(requestCommand(api));
        state = 'capturing';
      };
      if (pendingEggBuy && Number(api.getConfig().eggQpThreshold ?? '0') > 0) {
        guard(
          api,
          'egg',
          () => {
            const eggContainer =
              String(api.getConfig().eggContainer ?? '').trim() || String(api.getConfig().gemPouch ?? '').trim();
            debug(api, 'Buying egg before retry request');
            api.sendCommand('pq buy egg');
            if (eggContainer) api.sendCommand(`put egg ${quoteArg(eggContainer)}`);
            pendingEggBuy = false;
            sendRetry();
          },
          sendRetry,
        );
        return;
      }
      sendRetry();
    }, delay);
  }

  function clears(api: QuestHost): ClearLedger {
    ledger ??= createClearLedger(api.loadClears?.() ?? []);
    return ledger;
  }

  /**
   * A clear is made: record it and return the wait the game now makes. The game's own "You can clear this quest without a wait." overrules the
   * ledger first (it is the truth, the ledger an estimate that drifts when a turn-in refund or a clear made elsewhere was missed).
   */
  function recordClear(api: QuestHost): number {
    const ledgerNow = clears(api);
    if (freeClearSaid) ledgerNow.assumeFree(Date.now());
    freeClearSaid = false;
    const wait = ledgerNow.record(Date.now());
    keepClears(api);
    return wait;
  }

  function keepClears(api: QuestHost): void {
    api.saveClears?.(clears(api).times(Date.now()));
  }

  /** Seconds between a clear and the next request (default 1, 0 allowed), as ms. */
  function requestDelayMs(api: QuestHost): number {
    const raw = String(api.getConfig().requestDelaySeconds ?? '').trim();
    const seconds = raw === '' ? 1 : Number(raw);
    return Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds * 1000) : 1000;
  }

  /** The game's "Quest cleared.": a clear the bot sent was recorded when it was sent; one the player typed is recorded now. */
  function noteCleared(api: QuestHost): void {
    if (ownClearPending) {
      ownClearPending = false;
      return;
    }
    const wait = recordClear(api);
    if (wait > 0) nextQuestAt = Date.now() + wait;
  }

  // ── a Normal quest by the map: the guide has set the quest's rooms as the destination; the bot walks to the nearest, asks for the item once
  // (`get all.<item>`), and the game's own answer says whether it is there ("I see no <item> here."). An empty room is marked and the next
  // is walked to; the path tables are the fallback when the route cannot be used before the first step. ──
  const NO_ITEM_HERE = /^I see no .+ here\.$/i;
  const PROBE_WAIT_MS = 6000;

  function normalByMap(api: QuestHost): boolean {
    const route = questWalk();
    return api.getConfig().normalByMap !== false && route !== null && route.guideOn() && itemKeyword !== null;
  }

  function beginMapComb(api: QuestHost, byTables: () => void): void {
    endElite(); // nothing of an earlier walk is left
    const run: NonNullable<typeof mapComb> = {
      visited: new Set<string>(),
      probing: false,
      walked: false,
      timer: null,
      onEmpty: null,
    };
    mapComb = run;
    state = 'navigating';
    const still = (): boolean => running && mapComb === run;
    const useTables = (): void => {
      mapComb = null;
      byTables();
    };
    afterGuide(
      still,
      (route) => {
        const goal = route.destination();
        if (goal === null || goal.source !== 'quest') return useTables();
        mapCombStep(api, route, run, still, useTables);
      },
      useTables,
    );
  }

  /** Walk to the next room of the quest, or look here when already in one not yet looked in. */
  function mapCombStep(
    api: QuestHost,
    route: QuestWalk,
    run: NonNullable<typeof mapComb>,
    still: () => boolean,
    useTables: () => void,
  ): void {
    const goal = route.destination();
    if (goal === null) return giveUpMapComb(api, 'the route lost the quest room');
    const here = route.here();
    if (here !== null && goal.roomIds.includes(here) && !run.visited.has(here))
      return lookForItem(api, route, run, still, here);
    refreshMovement(
      api,
      () =>
        ensureTravelBuffs(api, () => {
          if (!still()) return;
          const retry = (): void => mapCombStep(api, route, run, still, useTables);
          if (realignAtSea(api, route, retry, still)) return;
          if (!route.start()) {
            if (realign(api, route, route.state().blocked ?? 'there is no route from here', retry, still)) return;
            if (!run.walked) return useTables();
            return giveUpMapComb(api, route.state().blocked ?? 'there is no route from here');
          }
          run.walked = true;
          eliteStarted = true;
          eliteUnwatch?.();
          const onChange = (): void => {
            const walkState = route.state();
            if (walkState.walking || !still() || run.probing) return;
            eliteUnwatch?.();
            eliteUnwatch = null;
            eliteStarted = false;
            if (walkState.arrived) return lookForItem(api, route, run, still, route.here());
            if (resumeStalledWalk(api, walkState.notice ?? '', () => mapCombStep(api, route, run, still, useTables), still)) return;
            giveUpMapComb(api, `the walk ended: ${walkState.notice ?? 'it did not arrive'}`);
          };
          eliteUnwatch = route.subscribe(onChange);
          onChange(); // a walk that ended while it started
        }),
      true,
    );
  }

  /** In a room of the quest: ask for the item once; the pickup line (handled with every pickup) or the game's "I see no ..." answers. */
  function lookForItem(
    api: QuestHost,
    route: QuestWalk,
    run: NonNullable<typeof mapComb>,
    still: () => boolean,
    here: string | null,
  ): void {
    if (!still() || !itemKeyword) return;
    if (here !== null) run.visited.add(here);
    run.probing = true;
    run.onEmpty = () => nothingHere(api, route, run, still);
    state = 'combing';
    api.sendCommand(`get all.${itemKeyword}`);
    if (run.timer) clearTimeout(run.timer);
    run.timer = setTimeout(() => {
      run.timer = null;
      if (still()) nothingHere(api, route, run, still);
    }, PROBE_WAIT_MS);
  }

  /** The item is not in this room: the next of the quest's rooms that has not been looked in, or the quest is given up. */
  function nothingHere(api: QuestHost, route: QuestWalk, run: NonNullable<typeof mapComb>, still: () => boolean): void {
    if (run.timer) clearTimeout(run.timer);
    run.timer = null;
    run.probing = false;
    run.onEmpty = null;
    state = 'navigating';
    const goal = route.goal?.() ?? route.destination();
    const remaining = goal === null ? [] : goal.roomIds.filter((id) => !run.visited.has(id));
    if (remaining.length === 0 || !route.narrow(remaining)) {
      return giveUpMapComb(
        api,
        `the item was not in any of the ${run.visited.size} room(s) of ${questArea ?? 'the area'}`,
      );
    }
    // the narrowed destination has a new route to find before the walk can start
    const walkOn = (): void => {
      if (still()) mapCombStep(api, route, run, still, () => giveUpMapComb(api, 'the route cannot go on'));
    };
    route.settled().then(walkOn, walkOn);
  }

  /** No room is left or the walk cannot go on: back to the task master by the home's path, then a new quest. `what` names the walk in the line said. */
  function giveUpMapComb(api: QuestHost, why: string, what = 'The map comb'): void {
    endElite();
    const paths = getPaths(api);
    if (!paths) return retryWithNewQuest(api, `${what} ended (${why}): asking for another quest.`);
    api.sendCommand('recall');
    refreshMovement(api, () => {
      if (!running) return;
      walk(api, paths.quest_master);
      retryWithNewQuest(api, `${what} ended (${why}): back to the task master, then another quest.`);
    });
  }

  /** The pickup of the quest item: one of the known lines, or the game's "You get <the item the quest named>." for any other item. */
  function pickupLine(line: string): string | null {
    for (const pattern of PICKUP_PATTERNS) if (line.includes(pattern)) return pattern;
    if (item && stripAnsi(line).toLowerCase().includes(`you get ${item}.`)) return `You get ${item}.`;
    return null;
  }

  function navigateToArea(api: QuestHost): void {
    if (!questArea || !questRoom) {
      retryWithNewQuest(api, 'Area or room not captured — retrying');
      return;
    }
    if (normalByMap(api)) return beginMapComb(api, () => navigateByTables(api));
    navigateByTables(api);
  }

  function navigateByTables(api: QuestHost): void {
    if (!questArea || !questRoom) {
      retryWithNewQuest(api, 'Area or room not captured — retrying');
      return;
    }
    const areas = getAreas(api);
    const areaData = areas[questArea];
    if (!areaData) {
      retryWithNewQuest(api, `Unknown area: "${questArea}" — map its rooms on the world map`);
      return;
    }
    if (!areaData.walk_paths[questRoom]) {
      retryWithNewQuest(api, `Unknown room "${questRoom}" in "${questArea}" — map it on the world map`);
      return;
    }

    state = 'navigating';
    const paths = getPaths(api);
    if (!paths) return;

    debug(api, `Navigating: start_point=${areaData.start_point}`);
    const arrival = portArrival(api, paths, areaData.start_point);
    if (arrival) return walkToPort(api, arrival, paths[areaData.start_point], areaData, questRoom);
    combFromPort(api, paths[areaData.start_point], areaData, questRoom);
  }

  /** From the port: the walk into the area, then the comb. `toPort` is what is still to be sent to stand at the port. */
  function combFromPort(api: QuestHost, toPort: string[] | undefined, areaData: QuestArea, room: string): void {
    if (toPort?.length) walk(api, toPort);
    walk(api, areaData.start_to_area);

    state = 'combing';
    debug(api, `Combing room: ${room}`);
    combStepsRemaining = [...areaData.walk_paths[room]];
    debug(api, `Comb setup: ${combStepsRemaining.length} step(s)`);
    sendAllCombSteps(api);
  }

  /** The room the map should walk to for this port; null keeps the home's path: no room known, the player wrote their own path, or no route to ask. */
  function portArrival(api: QuestHost, paths: CharacterPaths, port: keyof CharacterPaths): PortArrival | null {
    const arrival = PORT_ARRIVALS[port];
    const home = homeKeyOf(api);
    if (!arrival || !home || questWalk() === null) return null;
    return JSON.stringify(paths[port]) === JSON.stringify(HOME_PATHS[home][port]) ? arrival : null;
  }

  /** While nothing has moved, a map that cannot walk there leaves the home's path; a walk that broke off cannot, as that path starts elsewhere. */
  function walkToPort(api: QuestHost, arrival: PortArrival, byPath: string[], areaData: QuestArea, room: string): void {
    const route = questWalk()!;
    const epoch = runEpoch;
    let moved = false;
    walkTo(
      api,
      route,
      route.goToPlace(arrival.area, arrival.room),
      `the map has no room "${arrival.room}" there`,
      () => running && runEpoch === epoch && state === 'navigating' && questRoom === room,
      () => combFromPort(api, undefined, areaData, room),
      (why) => {
        if (moved) return giveUpMapComb(api, why, 'The walk to the port');
        api.writeTerminal?.(`{Y[QuestBot] The map cannot walk to the port (${why}): using the home path.{x\n`);
        combFromPort(api, byPath, areaData, room);
      },
      () => {
        moved = true;
      },
    );
  }

  // ── steps that must be done in a room ──────────────────────────────────────────────────────────────────────────────────────────

  const ROOM_WAIT_MS = 8000;
  const ROOM_POLL_MS = 250;
  const SHOP_LIST_WAIT_MS = 3000;

  /**
   * Runs a step once the game says the bot is in the room the step must be done in (the `stepRooms` setting, or `room` when the caller has one). A
   * step with no room, or a host that cannot tell the room, runs at once, in the same tick. After ROOM_WAIT_MS in another room the step is NOT run: a
   * shop or a vault does nothing there, so one line says so and `skip` carries on. Nothing runs once the run was stopped or a newer run began.
   */
  function guard(api: QuestHost, step: StepName, run: () => void, skip?: () => void, room?: string | null): void {
    const parsed = parseStepRooms(api.getConfig().stepRooms);
    const problems = parsed.problems.join(' ');
    if (problems !== roomProblemsShown) {
      roomProblemsShown = problems;
      for (const line of parsed.problems) api.writeTerminal?.(`{Y[QuestBot] ${line}{x\n`);
    }
    const wanted = room ?? parsed.rooms[step] ?? null;
    if (wanted === null || !api.roomTitle) return run();
    if (sameRoom(api.roomTitle(), wanted)) return run();
    const epoch = runEpoch;
    const began = Date.now();
    const poll = (): void => {
      if (!running || epoch !== runEpoch) return;
      if (sameRoom(api.roomTitle?.() ?? null, wanted)) return run();
      if (Date.now() - began >= ROOM_WAIT_MS) {
        api.writeTerminal?.(
          `{Y[QuestBot] Not in "${wanted}", so the ${step} step was skipped (a shop or a vault does nothing in another room).{x\n`,
        );
        return skip?.();
      }
      setTimeout(poll, ROOM_POLL_MS);
    };
    setTimeout(poll, ROOM_POLL_MS);
  }

  /** Sends `list` at the shop and reports how many of the item it holds (null when no row names it in time). */
  function askShop(api: QuestHost, item: string, done: (held: number | null) => void): void {
    const epoch = runEpoch;
    let finished = false;
    const lines: string[] = [];
    const timer = setTimeout(() => finish(), SHOP_LIST_WAIT_MS);
    function finish(): void {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      shopList = null;
      if (!running || epoch !== runEpoch) return;
      done(shopQuantity(lines, item));
    }
    shopList = { item, lines, finish };
    api.sendCommand('list');
  }

  /**
   * The home's rest commands. `wear helm` is there for the beeswax earplugs, which sit in the helmet slot: it puts the normal helmet back on at the end of
   * the run (2026-12-26). With no earplugs container set nothing took the helmet off, so the step is left out.
   */
  function homeRestCommands(api: QuestHost, paths: CharacterPaths): string[] {
    const earplugs = String(api.getConfig().beeContainer ?? '').trim() !== '';
    return earplugs ? paths.rest_command : paths.rest_command.filter((command) => command.trim().toLowerCase() !== 'wear helm');
  }

  /** What the player wants done when the run home is over (`afterQuestCommands`): commands split on ; and on lines, nothing walked or checked. */
  function afterQuestCommands(api: QuestHost): string[] {
    return String(api.getConfig().afterQuestCommands ?? '')
      .split(/[;\r\n]+/)
      .map((command) => command.trim())
      .filter((command) => command !== '');
  }

  function restsAtQuestMaster(api: QuestHost): boolean {
    return api.getConfig().restAtQuestMaster === true;
  }

  /** The walk from the recall room to wherever the character rests. */
  function restRoute(api: QuestHost, paths: CharacterPaths): string[] {
    leftAt = restsAtQuestMaster(api) ? 'master' : 'rest';
    return leftAt === 'master' ? paths.quest_master : paths.to_resting_room;
  }

  /** The end of a run home: the home's own last commands, then the player's. The resting furniture is not with the quest master. */
  function restCommands(api: QuestHost, paths: CharacterPaths): string[] {
    const commands = [...homeRestCommands(api, paths), ...afterQuestCommands(api)];
    if (!restsAtQuestMaster(api)) return commands;
    return commands.map((command) => command.replace(/^(rest|sleep|sit)\s.*$/i, '$1'));
  }

  /** The earplugs' bees go back into their container (a step done in its room, see `stepRooms`). */
  function putBeesAway(api: QuestHost): void {
    const beeContainer = String(api.getConfig().beeContainer ?? '').trim();
    if (!beeContainer) return;
    guard(api, 'bees', () => {
      debug(api, `Returning bees to ${beeContainer}`);
      api.sendCommand(`put bees ${beeContainer}`);
    });
  }

  /**
   * The tail of every hand-in: recall, then the walk to the resting room and its commands. With `returnToStart` on and a start room noted, the
   * bot walks back to that room by the map instead (`mayReturn` is false for the fall-back after that walk could not be made). With
   * `restAtQuestMaster` on, a bot still with the quest master (`atQuestMaster`) rests there with no recall.
   */
  function restAfterTurnIn(api: QuestHost, paths: CharacterPaths, mayReturn = true, atQuestMaster = false): void {
    const room = startRoom;
    if (mayReturn && api.getConfig().returnToStart === true && room !== null) return backToStart(api, paths, room);
    const rest = (): void => {
      walk(api, restCommands(api, paths));
      putBeesAway(api);
    };
    if (atQuestMaster && restsAtQuestMaster(api)) {
      leftAt = 'master';
      return rest();
    }
    api.sendCommand('recall');
    refreshMovement(api, () => {
      walk(api, restRoute(api, paths));
      rest();
    });
  }

  /** What the player stands in now, when the map is sure of it: kept at a start, for `returnToStart`. */
  function takeStock(api: QuestHost): { roomId: string; title: string } | null {
    const wanted = api.getConfig().returnToStart === true;
    const roomId = questWalk()?.here() ?? null;
    if (roomId === null) {
      if (wanted)
        api.writeTerminal?.(
          '{Y[QuestBot] The map is not sure which room you stand in, so the bot cannot come back to it after a quest.{x\n',
        );
      return null;
    }
    const title = api.roomTitle?.() ?? 'the room you started in';
    if (wanted) api.writeTerminal?.(`{C[QuestBot] Start room kept: ${title}. After a quest the bot walks back to it.{x\n`);
    return { roomId, title };
  }

  /**
   * After the hand-in, to the room the bot was started in: by the map from where the player stands, with the shortcuts and portals any route
   * takes. The helmet and the bees are seen to on arrival (not the resting furniture: the player was not resting there). A walk that cannot be
   * made, or that ends short, falls back to the usual rest.
   */
  function backToStart(api: QuestHost, paths: CharacterPaths, room: { roomId: string; title: string }): void {
    const token = ++returnToken;
    leftAt = 'away';
    const still = (): boolean => running && returnToken === token;
    const route = questWalk();
    const fallBack = (why: string): void => {
      if (!still()) return;
      returning = false;
      api.writeTerminal?.(`{Y[QuestBot] Cannot walk back to ${room.title} (${why}): resting as usual.{x\n`);
      restAfterTurnIn(api, paths, false);
    };
    const arrived = (): void => {
      if (!still()) return;
      returning = false;
      api.writeTerminal?.(`{G[QuestBot] Back in ${room.title}.{x\n`);
      // the home's resting furniture is left out (the player was not resting there); the player's own commands are sent as written
      walk(api, [
        ...homeRestCommands(api, paths).filter((command) => !/^(rest|sleep|sit)\b/i.test(command.trim())),
        ...afterQuestCommands(api),
      ]);
      putBeesAway(api);
    };
    if (route === null || route.goToRoom === undefined) return fallBack('the route is not available');
    returning = true;
    api.writeTerminal?.(`{Y[QuestBot] Walking back to ${room.title}.{x\n`);
    // The game has worked through what was sent (the hand-in, the gem store's walk and sale) before the map is asked where the player stands. Always
    // a sentinel, never the command log's guess: moves, a buy and a put carry no lag in it, so a queued walk to the gem store looked like an empty queue
    // and the map walk back started on top of it (the two walks' moves interleaved and the bot ended in a shop, 2026-12-26). A sentinel still waiting
    // from an earlier step (the look at the last room) was sent before all of that: it is let go, never joined, and its answer is counted off.
    barrier.cancel();
    drain(api, () => {
      if (!still()) return;
      if (route.here() === room.roomId) return arrived();
      walkTo(api, route, route.goToRoom!([room.roomId], room.title), `the map has no way to ${room.title}`, still, arrived, fallBack);
    });
  }

  /** A walk back to the start room still under way when the next quest is due is given up: the recall walk takes over. */
  function dropWalkBack(): void {
    if (!returning) return;
    returning = false;
    returnToken++;
    barrier.cancel();
    questWalk()?.stop();
  }

  /** The kept item goes to the vault: recall, the home's vault walk, the vault's room, the vault commands. */
  function vaultTrip(api: QuestHost, paths: CharacterPaths, rule: VaultRule, done: () => void): void {
    api.sendCommand('recall');
    refreshMovement(api, () => {
      walk(api, paths.vault);
      guard(
        api,
        'vault',
        () => {
          for (const cmd of rule.commands) api.sendCommand(cmd);
          done();
        },
        () => {
          api.writeTerminal?.('{Y[QuestBot] The item is still in your pack: nothing was put in the vault.{x\n');
          done();
        },
        rule.room,
      );
    });
  }

  function completeQuestAndRest(api: QuestHost): void {
    // a turn-in gives the most recent clear back
    clears(api).refund(Date.now());
    keepClears(api);
    const paths = getPaths(api);
    if (!paths) return;

    const gemPath = paths.gem_merchant;
    const gemThreshold = wholeNumber(api.getConfig().gemGoldThreshold, 550);
    if (saleWanted !== null && pendingSales.length === 0)
      api.writeTerminal?.(`{Y[QuestBot] No ${saleWanted.item} was collected, so there is nothing to sell.{x\n`);
    saleWanted = null;
    const sales = pendingSales;
    pendingSales = [];
    const vaultRule = pendingVault;
    pendingVault = null;
    const stop = planGemStop({
      gold: latestGold,
      threshold: gemThreshold,
      price: wholeNumber(api.getConfig().gemBluePrice, 550),
      maxPerVisit: wholeNumber(api.getConfig().gemMaxPerVisit, 10),
      hasPath: gemPath.length > 0,
      sales: sales.length,
    });
    const rich = latestGold >= gemThreshold;

    if (sales.length > 0 && gemPath.length === 0) {
      api.writeTerminal?.(
        `{Y[QuestBot] No gem merchant is known for ${homeNameOf(api)}, so "${sales.join('; ')}" was not sent: what you carry may make mobs aggressive on the next visit.{x\n`,
      );
    }
    if (!stop.visit) {
      if (gemPath.length > 0) debug(api, `Gold: ${latestGold} < ${gemThreshold} — skipping gem merchant`);
      return restAfterTurnIn(api, paths, true, true);
    }

    debug(api, `Gold: ${latestGold}, ${sales.length} sale(s) — walking to gem merchant`);
    // the vault is an option only when its way is known: a sale that cannot be kept is made
    const vault = vaultRule !== null && sales.length > 0 && paths.vault.length > 0 ? vaultRule : null;
    if (vaultRule !== null && sales.length > 0 && vault === null)
      api.writeTerminal?.(
        `{Y[QuestBot] No vault route is set for ${homeNameOf(api)} (the "vault" route in Routes), so the item is sold.{x\n`,
      );

    const buy = gemPath.at(-1)!.startsWith('buy') ? 1 : 0;
    // the sale goes first, before the buy command the path ends with; under the threshold the stop is only for the sale
    walk(api, gemPath.slice(0, gemPath.length - buy));

    /** At the store: sell, or keep it for the vault, by what the shop holds. */
    const decide = (next: (sell: string[], keep: VaultRule | null) => void): void => {
      if (vault === null) return next(sales, null);
      guard(
        api,
        'sell',
        () =>
          askShop(api, vault.item, (held) => {
            const decision = decideSale(held, vault);
            api.writeTerminal?.(
              `{Y[QuestBot] ${decision.action === 'vault' ? 'Keeping the item for the vault' : 'Selling the item'}: ${decision.reason}.{x\n`,
            );
            if (decision.action === 'vault') next([], vault);
            else next(sales, null);
          }),
        () => next([], null),
      );
    };
    const sell = (cmds: string[], next: () => void): void => {
      if (cmds.length === 0) return next();
      guard(
        api,
        'sell',
        () => {
          walk(api, cmds);
          next();
        },
        next,
      );
    };
    const buyAndStore = (next: () => void): void => {
      if (!rich) return next();
      guard(
        api,
        'buy',
        () => {
          // as many blues as the gold last read pays for (up to the limit): one counted command, which the game refuses whole if the gold fell short
          if (buy && stop.buy > 0) walk(api, [buyCommand(stop.buy)]);
          else if (buy)
            api.writeTerminal?.(`{Y[QuestBot] ${latestGold} gold does not pay for a blue gem, so none was bought.{x\n`);
          const gemPouch = String(api.getConfig().gemPouch ?? '').trim();
          if (gemPouch && (stop.buy > 0 || !buy))
            guard(
              api,
              'pouch',
              () => {
                api.sendCommand(putCommand(stop.buy, gemPouch));
                next();
              },
              next,
            );
          else next();
        },
        next,
      );
    };

    decide((cmds, keep) =>
      sell(cmds, () =>
        buyAndStore(() => {
          if (keep !== null) vaultTrip(api, paths, keep, () => restAfterTurnIn(api, paths));
          else restAfterTurnIn(api, paths);
        }),
      ),
    );
  }

  /** `recalled`: an after-pickup rule already sent the recall, so it is not sent again. */
  function turnIn(api: QuestHost, recalled = false): void {
    state = 'turning-in';
    const paths = getPaths(api);
    if (!paths) return;
    if (stackClearedForRule) stackClearedForRule = false;
    else api.sendCommand('~');
    if (!recalled) api.sendCommand('recall');
    refreshMovement(api, () =>
      ensureTravelBuffs(api, () => {
        walk(api, paths.quest_master);
        api.sendCommand('pq complete');
        sendWorth(api);
      }),
    );
  }

  function stopBot(api: QuestHost): void {
    running = false;
    resuming = false;
    dropTimerWatch();
    returnToken++;
    if (returning) {
      returning = false;
      questWalk()?.stop();
    }
    saleWanted = null;
    stackClearedForRule = false;
    state = 'idle';
    nextQuestAt = null;
    awaitingFromStart = false;
    infoRead = null;
    bagCheck = null;
    dropBuffWait();
    dropMoveWait();
    dropBuffCast();
    dropGateWait();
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
      running ||
      combatBreakPending ||
      navRetryTimerId !== null ||
      combatResumeTimerId !== null ||
      buffWaitDrop !== null ||
      moveWait !== null ||
      gateWait !== null ||
      castBuff !== null ||
      promptWait !== null ||
      barrier.pending()
    );
  }

  function onEmergencyStop(api: QuestHost): boolean {
    if (!isActive()) {
      // A PK interrupt stops the bot without giving the knockdown triggers back; the player is likely under attack now.
      restoreKnockdownTriggers(api);
      return false;
    }
    stopBot(api);
    return true;
  }

  /** The bot cannot know where the character is after a reconnect, so a dropped connection stops it. */
  function onConnectionClosed(api: QuestHost): void {
    const active = isActive();
    lastIsFighting = false;
    // what was read in the session that just ended says nothing about the next one
    latestGold = 0;
    goldAt = 0;
    latestQp = 0;
    qpAt = 0;
    latestMove = 0;
    latestMaxMove = 0;
    ledger = null;
    ownClearPending = false;
    freeClearSaid = false;
    buffsOn.clear(); // a new connection starts with what the game says it has
    barrier.cancel(); // and with an empty queue: nothing learned in the old session delays the new one
    barrier.reset();
    queueLog.reset();
    if (!active) return;
    stopBot(api);
    api.writeTerminal?.(`{Y[QuestBot] Connection lost — stopped{x\n`);
  }

  function handleLine(api: QuestHost, raw: string): void {
    const line = stripAnsi(raw);

    // PK interrupt — always fires, stops everything
    if (/Help!\s+I am being attacked by/.test(line)) {
      if (running) {
        running = false;
        state = 'idle';
        dropBuffWait();
        dropMoveWait();
        dropBuffCast();
        dropGateWait();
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
      qpAt = Date.now();
      checkEggBuyThreshold(api);
      return;
    }

    if (!running) return;

    // The game says the wait is over. It starts the next quest only when the bot is waiting for it (idle, running, auto-restart on):
    // in any other state (asking, walking, hand-in) the line is ignored, and a stopped bot never reaches this point.
    if (line.includes('You can now quest again.') && line.split('\n').some((l) => isQuestAgain(l.trim()))) {
      nextQuestAt = null;
      if (state !== 'idle') {
        debug(api, `Quest-again line ignored: the bot is ${state}`);
        return;
      }
      if (api.getConfig().autoRestart) {
        debug(api, 'Cooldown expired → requesting next quest');
        const fromRecall = awaitingFromStart;
        awaitingFromStart = false;
        resetQuest();
        requestQuest(api, fromRecall);
      } else {
        api.writeTerminal?.(
          `{C[QuestBot] You can quest again. Auto-restart is off, so nothing is asked: stop and start again for the next quest.{x\n`,
        );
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
        avoidStepArea(api, questArea);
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
      const pattern = pickupLine(line);
      if (pattern !== null) {
        debug(api, `Picked up: ${pattern}`);
        endElite(); // a map comb ends with the item
        afterPickup(api, questArea, (recalled) => turnIn(api, recalled));
        return;
      }
    }

    // Reward line
    const rewardM = line.match(/granting you (\d+) quest points, and (\d+) gold/i);
    if (rewardM) {
      const earnedQp = Number(rewardM[1]);
      const earnedGold = Number(rewardM[2]);
      latestQp += earnedQp;
      qpAt = Date.now();
      api.writeTerminal?.(`{G[QuestBot] Reward: {W${rewardM[1]}{G QP, {W${rewardM[2]}{G gold{x\n`);
      checkEggBuyThreshold(api);

      const durationMs = questStartTime > 0 ? Date.now() - questStartTime : 0;
      if (currentSession) {
        currentSession.questCount += 1;
        currentSession.totalQp += earnedQp;
        currentSession.totalGold += earnedGold;
        currentSession.totalQuestMs += durationMs;
        sessionQpPerHour = projectedQph(currentSession.totalQp, currentSession.startedAt, Date.now());
        recordQuestCompletion({
          session: { ...currentSession },
          qp: earnedQp,
          gold: earnedGold,
          durationMs,
          cycleMs: lastRewardAt > 0 ? Date.now() - lastRewardAt : 0,
          areaName: questArea,
        }).catch(() => {});
        lastRewardAt = Date.now();
      }
      // the game's wait for the next quest starts with this reward: ask for it now, so the countdown is live instead of "unknown"
      api.sendCommand('pq info');

      questAttemptCount = 0;
      state = 'idle';
      resetQuest();
      return;
    }
  }

  function onEvent(api: QuestHost, evt: PluginEvent): void {
    shareQuestMasterPath(api);
    if (evt?.name === 'game:char-data') {
      const p = evt.payload as Record<string, unknown> | null;
      if (typeof p?.gold === 'number') {
        latestGold = p.gold;
        goldAt = Date.now();
      }
      if (typeof p?.move === 'number') latestMove = p.move;
      if (typeof p?.max_move === 'number') latestMaxMove = p.max_move;
      promptWait?.run();
      if (moveWait?.ok) afterRefresh(api);

      const isFighting = p?.is_fighting === true;

      if (isFighting && !lastIsFighting && running) {
        running = false;
        preCombatState = eliteBack ? 'turning-in' : state; // on the way back, the old way finishes the hand-in
        preMapComb = mapComb !== null;
        state = 'idle';
        endElite();
        dropBuffWait(); // the cycle restarts (and runs the start alias again) when the fight is over
        dropMoveWait();
        dropBuffCast();
        dropGateWait();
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
        saRuntime()?.cancelDoAfterTimers();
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
          runEpoch++;
          if (preCombatState === 'turning-in') {
            debug(api, 'Resuming turn-in');
            bringItemHome(api);
          } else if (preCombatState === 'combing' && preMapComb) {
            debug(api, 'Resuming the map comb from where you stand');
            goOnToArea(api);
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
            goOnToArea(api);
          } else {
            requestQuest(api, true);
          }
        }, 30_000);
      }

      lastIsFighting = isFighting;
      return;
    }

    if (evt?.name !== 'shatteredarchive:raw-data') return;
    const p = evt.payload as string | { rawText?: unknown; text?: unknown } | null | undefined;
    const raw = typeof p === 'string' ? p : String(p?.rawText ?? p?.text ?? '');
    if (raw) {
      handleQuestLines(api, raw);
      handleLine(api, raw);
    }
  }

  /** A start asks the game first: `pq info` says whether a quest is active, on cooldown or free, and the bot acts on that instead of guessing. */
  function askQuestInfo(api: QuestHost): void {
    state = 'asking';
    infoRead = { notOn: false, active: false, item: null, area: null, room: null, unread: [] };
    if (navRetryTimerId !== null) clearTimeout(navRetryTimerId);
    navRetryTimerId = setTimeout(() => decideFromInfo(api, true), INFO_WAIT_MS);
    debug(api, 'Asking pq info before requesting a quest');
    api.sendCommand('pq info');
  }

  function settleInfo(api: QuestHost): void {
    if (navRetryTimerId !== null) clearTimeout(navRetryTimerId);
    navRetryTimerId = setTimeout(() => decideFromInfo(api, true), INFO_SETTLE_MS);
  }

  /** One line of the game's answer to `pq info`. */
  function readInfoLine(api: QuestHost, plain: string): void {
    const info = infoRead;
    if (!info || plain === '') return;
    if (isNotOnQuest(plain)) {
      info.notOn = true;
      settleInfo(api);
      return;
    }
    if (isMayRequestQuest(plain)) {
      decideFromInfo(api, false);
      return;
    }
    const cooldown = parseQuestCooldown(plain);
    if (cooldown !== null) {
      nextQuestAt = Date.now() + cooldown;
      decideFromInfo(api, false);
      return;
    }
    const recovered = parseRecoverItem(plain);
    if (recovered !== null) {
      info.active = true;
      info.item = recovered;
      settleInfo(api);
      return;
    }
    const place = /^Look in the general vicinity of (.+) for (.+)!$/i.exec(plain);
    if (place) {
      info.active = true;
      info.area = place[1].trim().toLowerCase();
      info.room = place[2].trim().toLowerCase();
      settleInfo(api);
      return;
    }
    if (isActiveQuestInfo(plain)) {
      info.active = true;
      settleInfo(api);
      return;
    }
    // a line this does not know (the prompt, chat, room text) is only kept as a shape for the debug output
    if (info.unread.length < 5 && !/^<.*>/.test(plain)) info.unread.push(plain.replace(/\d[\d,]*/g, '#').slice(0, 80));
  }

  /** The answer is in, or the wait is over: resume what is active, wait out a cooldown, ask for a quest, or say it could not tell. */
  function decideFromInfo(api: QuestHost, timedOut: boolean): void {
    if (!running || state !== 'asking' || !infoRead) return;
    const info = infoRead;
    if (navRetryTimerId !== null) {
      clearTimeout(navRetryTimerId);
      navRetryTimerId = null;
    }
    infoRead = null;

    // a resume carries on a quest in hand and never asks for one: no quest, a wait, or no answer ends it with the reason
    if (resuming && !info.active) {
      const why =
        nextQuestAt !== null
          ? `no quest is active, and the next can be asked for in ${fmtMs(Math.max(0, nextQuestAt - Date.now()))}`
          : info.notOn || !timedOut
            ? 'no quest is active'
            : 'pq info did not answer in time';
      stopBot(api);
      api.writeTerminal?.(`{Y[QuestBot] Nothing to resume: ${why}. Press Start to begin a quest.{x\n`);
      return;
    }

    if (nextQuestAt !== null && !info.active) {
      state = 'idle';
      awaitingFromStart = true;
      const wait = fmtMs(Math.max(0, nextQuestAt - Date.now()));
      api.writeTerminal?.(
        `{C[QuestBot] The next quest can be asked for in ${wait}. Waiting for "You can now quest again."${api.getConfig().autoRestart ? '' : ' (auto-restart is off, so nothing will be asked)'}{x\n`,
      );
      return;
    }

    if (info.active) {
      if (info.area && info.room && info.item) {
        debug(api, `A quest is active: ${info.item} in ${info.area} / ${info.room}: resuming`);
        item = info.item;
        itemKeyword = ITEM_KEYWORDS[info.item] ?? lastWord(info.item);
        questArea = info.area;
        questRoom = info.room;
        questStartTime = Date.now();
        // a resumed quest gets the same preparation as a new one: the start alias first
        runStartAlias(api, () =>
          checkHeld(api, info.item, (held) => (held ? bringItemHome(api) : goOnToArea(api))),
        );
        return;
      }
      stopBot(api);
      api.writeTerminal?.(
        `{Y[QuestBot] A quest is already active but pq info did not show its item and place. Finish it or type pq clear, then start again.{x\n`,
      );
      return;
    }

    if (info.notOn || !timedOut) {
      requestQuest(api, true);
      return;
    }

    stopBot(api);
    api.writeTerminal?.(
      `{Y[QuestBot] pq info did not answer in time, so nothing was asked. Type pq start to try again.{x\n`,
    );
    if (info.unread.length > 0) debug(api, `pq info lines not read: ${info.unread.join(' | ')}`);
  }

  /** A "Next quest in ..." line outside a start: the game's own wait, kept; a request it refused leaves the bot waiting instead of asking again. */
  function noteCooldownLine(api: QuestHost, plain: string): void {
    const cooldown = parseQuestCooldown(plain);
    if (cooldown === null) return;
    nextQuestAt = Date.now() + cooldown;
    if (state === 'requesting' || state === 'capturing') {
      state = 'idle';
      awaitingFromStart = false;
      questAttemptCount = Math.max(0, questAttemptCount - 1);
      api.writeTerminal?.(
        `{C[QuestBot] The game says the next quest is ${fmtMs(cooldown)} away. Waiting for "You can now quest again."{x\n`,
      );
    }
  }

  /** The start behind both a typed `pq start` and a button: the same checks, the same words. */
  function startRun(api: QuestHost): QuestStartResult {
    return beginRun(api, false);
  }

  /** The resume behind a typed `pq resume` and the Resume button: the start's checks, then the game's `pq info` decides what is carried on. */
  function resumeRun(api: QuestHost): QuestStartResult {
    return beginRun(api, true);
  }

  function beginRun(api: QuestHost, resume: boolean): QuestStartResult {
    if (running) {
      api.writeTerminal?.(`{Y[QuestBot] Already running{x\n`);
      return 'already-running';
    }
    if (!mayStartAutomation()) {
      api.writeTerminal?.(`{Y[QuestBot] Not started: automation is stopped. Type pq start yourself, or resume.{x\n`);
      return 'held';
    }
    if (eliteChosen(api) && !questWalk()?.guideOn()) {
      api.writeTerminal?.(
        `{Y[QuestBot] Not started: Elite quests need "Guide me for quests" on in the route window.{x\n`,
      );
      return 'guide-off';
    }
    if (api.resolveHome && api.resolveHome().home === null) {
      api.writeTerminal?.(
        `{Y[QuestBot] Not started: the game has not said which clan or kingdom you belong to and no home is chosen. Choose your home in the quest settings.{x\n`,
      );
      return 'no-home';
    }
    running = true;
    resuming = resume;
    // a press after a fight takes over from the automatic resume still counting down (30 s): two runs would walk at once
    combatBreakPending = false;
    if (combatResumeTimerId !== null) {
      clearTimeout(combatResumeTimerId);
      combatResumeTimerId = null;
    }
    aliasNoticed = false;
    leftAt = 'rest';
    stallRetries = 0;
    timerStalls = 0;
    alignLooked = false;
    alignRecalled = false;
    watchTimers(api);
    runEpoch++;
    // a resume stands where the fight left the player: the room the run began in (for the walk back to it) stays the one noted then, when there is one
    startRoom = resume ? (startRoom ?? takeStock(api)) : takeStock(api);
    ledger = null; // the clears of the character in the game now are loaded from the host
    ownClearPending = false;
    freeClearSaid = false;
    resetQuest();
    currentSession = {
      startedAt: Date.now(),
      endedAt: 0,
      questCount: 0,
      totalQp: 0,
      totalGold: 0,
      totalQuestMs: 0,
    };
    lastRewardAt = currentSession.startedAt;
    sessionQpPerHour = null;
    incrementSessionCount().catch(() => {});
    disableKnockdownTriggers(api);
    api.writeTerminal?.(
      resume
        ? `{G[QuestBot] Resuming: asking the game which quest is active, then going on from here...{x\n`
        : `{G[QuestBot] Starting quest automation...{x\n`,
    );
    askQuestInfo(api);
    return 'started';
  }

  function stopRun(api: QuestHost): void {
    stopBot(api);
    api.writeTerminal?.(`{Y[QuestBot] Stopped{x\n`);
  }

  function snapshot(): QuestSnapshot {
    return {
      running,
      active: isActive(),
      state,
      item,
      area: questArea,
      room: questRoom,
      attempt: questAttemptCount,
      gold: latestGold,
      goldAt,
      qp: latestQp,
      qpAt,
      sessionQuests: currentSession?.questCount ?? 0,
      sessionQp: currentSession?.totalQp ?? 0,
      sessionGold: currentSession?.totalGold ?? 0,
      sessionStartedAt: currentSession?.startedAt ?? 0,
      sessionQpPerHour,
      nextQuestAt,
    };
  }

  function onAlias(api: QuestHost, input: string): boolean | undefined {
    const cmd = input.trim().toLowerCase();

    if (cmd === 'pq start') {
      startRun(api);
      return true;
    }

    if (cmd === 'pq stop') {
      stopRun(api);
      return true;
    }

    if (cmd === 'pq resume') {
      resumeRun(api);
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
        lastRewardAt = currentSession.startedAt;
        sessionQpPerHour = null;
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
                {
                  questCount: 0,
                  totalQp: 0,
                  totalGold: 0,
                  totalQuestMs: 0,
                  sessionCount: 0,
                  firstQuestAt: 0,
                  totalCycleMs: 0,
                  cycleQp: 0,
                },
                [],
              ).join('\n') + '\n',
            );
        });
      return true;
    }

    if (cmd === 'pq areas') {
      const areas = getAreas(api);
      const lines = Object.entries(areas).map(([name, data]) => {
        const rooms = Object.keys(data.walk_paths).join(', ') || 'none';
        return `  {W${name}{x — start: ${data.start_point} — rooms: ${rooms}`;
      });
      api.writeTerminal?.(`{C[QuestBot] Known areas (${lines.length}):{x\n${lines.join('\n')}\n`);
      return true;
    }

    return false;
  }

  return {
    onEvent,
    onAlias,
    onEmergencyStop,
    onConnectionClosed,
    start: startRun,
    resume: resumeRun,
    stop: stopRun,
    snapshot,
  };
}
