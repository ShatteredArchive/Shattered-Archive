// apps/game-client/src/features/worldmap/route/routeWalker.ts
//
// Walks the route for the player: one move, wait until the map has placed them in another room, then the next. It is part of the route feature, not a
// plugin (the owner's decision), so it registers its own emergency stopper while a walk runs.
//
//   starting   only the player's own press of Walk starts it (RUNLOOP-14): a sure position, a character in the game, no fight.
//   shortcuts  a recorded gate is its own step: the lines that worked before, byte for byte; if nothing moves, the route drops it for this destination.
//   following  it decides on the route service's state, which moves on the position service's one placed arrival, never on a raw message (C12).
//   exits      a move the game answers "Alas, you cannot go that way." means the map lists an exit the room lacks: the exit is taken out of the route,
//              which is searched again, and the walk goes on by the new way (at most MAX_REPLANS times a walk). The game's exit list is NOT used to judge a
//              step beforehand: it leaves out a shut door or gate that the map does not flag, and only the game's answer tells the two apart.
//   stopping   anything doubtful ends the walk with one line saying why; Walk carries on from wherever the player then is. A move is never resent,
//              with one exception: a move the game refuses with "The <thing> is closed." is answered by `open <direction>` and the same move, once.
//
// A door: the map keeps recording a door after it is opened, so it cannot say whether one is shut now, and a gate the map does not list can be shut
// too. The walk therefore just moves; a shut way is opened and tried once, and one that stays shut (locked) ends the walk with a line.

import type { RouteStep } from '@shatteredarchive/shattered-maps-core';
import { getCharData } from '../../charData/charDataStore';
import { getSessionState, subscribeSession, type SessionState } from '../../connection/sessionGate';
import { mayStartAutomation, onEmergencyStop } from '../../emergencyStop/emergencyStop';
import { DispatchEvent, ListenEvent } from '../../event-emitter/event-dispatcher';
import { classifyMovement, normalizeExit } from '../../movement/classifyMovement';
import type { Destination, DestinationStore } from './destination';
import { isOneLine } from './gateRecords';
import type { RouteService, RouteState } from './routeService';

/** The pause after an arrival before the next move: the room's fight state can still be on its way (RUNLOOP-11). */
export const SETTLE_MS = 350;
/** How long a move may take to be placed, plus the lag the game still has queued (`lagMs`). Well past the movement tracker's own timeout; a new area can be slow to load from the site. */
export const STEP_TIMEOUT_MS = 8000;
/** The same for a gate, portal or nexus: the cast has its own delay before it moves anyone. Like STEP_TIMEOUT_MS, plus the lag the game still has queued. */
export const SHORTCUT_TIMEOUT_MS = 15000;
/** How many times one walk searches again after the game contradicted an exit of the map; the next one ends the walk with a line. */
export const MAX_REPLANS = 3;

export interface WalkState {
  walking: boolean;
  /** Why Walk cannot be pressed now, or null when it can. */
  blocked: string | null;
  /** How the last walk ended, until a new walk or destination. */
  notice: string | null;
}

export interface RouteWalkerDeps {
  /** Keeps this walker's listeners and its stopper apart from another world's. */
  world: string;
  route: Pick<RouteService, 'get' | 'subscribe' | 'bind' | 'shortcutFailed'> & Partial<Pick<RouteService, 'blockExit' | 'reportShut' | 'portalFailed'>>;
  destination: Pick<DestinationStore, 'get' | 'subscribe'>;
  /** Called when the world shown changes; returns the unsubscribe. */
  watchWorld?: (listener: () => void) => () => void;
  send?: (command: string) => void;
  /** Where the glittering stones are kept, or blank: read when a portal or nexus is cast, so a change in the options is used at once. */
  stoneContainer?: () => string;
  echo?: (line: string) => void;
  session?: () => SessionState;
  watchSession?: (listener: (state: SessionState) => void) => () => void;
  /**
   * How long the game is still busy with commands already sent (a cast holds its queue about 3 s, and a move waits behind it): added to the time a
   * move or a shortcut is given to be placed. Read when the timer is set, before the move is sent. A refusal ends or replans at once whatever the lag.
   * Without it the times are the fixed ones.
   */
  lagMs?: () => number;
}

export interface RouteWalker {
  get(): WalkState;
  subscribe(listener: () => void): () => void;
  /** Starts watching what Walk depends on (counted). The last release ends a walk: a character must not move with no Stop button on screen. */
  bind(): () => void;
  /** The player's press of Walk. False when it may not start. */
  start(): boolean;
  /** The player's press of Stop. */
  stop(): void;
}

/** The game's refusal of a move through a shut door or gate; the keyword varies (door, gate, bridgegate, boulder ...). */
const CLOSED_WAY = /^The .+ is closed\.$/;
/** The moves the route sends, which `open` takes as they are. */
const OPENABLE = /^(?:n|ne|e|se|s|sw|w|nw|u|d)$/;

/** The game's refusal of a direction that has no exit. */
const NO_EXIT = /^Alas, you cannot go that way\.?$/i;

const sendToGame = (command: string): void => DispatchEvent('shatteredarchive:send-command', { cmd: command });

const writeLine = (line: string): void =>
  DispatchEvent('shatteredarchive:write-terminal', { rawText: `\r\n\u001b[38;5;214m[route]\u001b[0m ${line}\r\n` });

/** The same place to reach (kind, area, continent and rooms), whatever the label says. */
function sameTarget(a: Destination, b: Destination): boolean {
  return (
    a.source === b.source &&
    a.areaId === b.areaId &&
    a.continentId === b.continentId &&
    a.roomIds.length === b.roomIds.length &&
    a.roomIds.every((id) => b.roomIds.includes(id))
  );
}

/** The step the walk would send now, with the room it leaves from. */
function nextStep(state: RouteState): { step: RouteStep; from: string } | null {
  if (state.phase !== 'route') return null;
  const step = state.route.steps[state.at];
  return step === undefined ? null : { step, from: state.route.rooms[state.at] };
}

export function createRouteWalker(deps: RouteWalkerDeps): RouteWalker {
  const send = deps.send ?? sendToGame;
  const echo = deps.echo ?? writeLine;
  const session = deps.session ?? getSessionState;
  const watchSession = deps.watchSession ?? ((listener) => subscribeSession((change) => listener(change.state)));
  const key = (purpose: string): string => `route-walk::${deps.world}::${purpose}`;
  const listeners = new Set<() => void>();

  let walking = false;
  let notice: string | null = null;
  let fighting = false;
  let bound = 0;
  let watching: (() => void)[] = [];
  let walk: (() => void)[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** The step in flight: the room it was sent from, and the lines of ours the game connection has not taken yet. */
  let pending: { from: string; command: string; unsent: string[]; door: boolean; portalTo?: string } | null = null;
  let heading: Destination | null = null;
  /** The room whose way out this walk has already tried to open: a way that stays shut ends the walk instead of looping. */
  let openedFrom: string | null = null;
  /** The route was asked to leave out an exit and the walk waits for the new one. */
  let replanning = false;
  let replans = 0;
  let snapshot: WalkState = { walking: false, blocked: null, notice: null };

  function blockedReason(): string | null {
    const state = deps.route.get();
    if (state.phase === 'tentative') return 'Say which room you are in first (I am here).';
    const next = nextStep(state);
    if (next === null) return 'There is no route to walk.';
    if (session() !== 'live') return 'Connect and enter the game to walk.';
    if (fighting) return 'You are fighting.';
    return null;
  }

  function publish(): void {
    const next: WalkState = { walking, notice, blocked: walking ? null : blockedReason() };
    if (next.walking === snapshot.walking && next.notice === snapshot.notice && next.blocked === snapshot.blocked)
      return;
    snapshot = next;
    listeners.forEach((listener) => listener());
  }

  function clearTimer(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  /** Ends the walk: its timers and listeners go first, so nothing that arrives afterwards can send (RUNLOOP-07). */
  function end(why: string | null, line: string | null = why === null ? null : `Walk stopped: ${why}`): void {
    clearTimer();
    pending = null;
    heading = null;
    openedFrom = null;
    walking = false;
    replanning = false;
    replans = 0;
    const releases = walk;
    walk = [];
    releases.forEach((release) => release());
    notice = line;
    if (line !== null) echo(line);
    publish();
  }

  /** A reply wait: its base plus the lag the game still has queued. Read before the command is sent, so the command's own lag is not counted. */
  function waitMs(baseMs: number): number {
    const lag = deps.lagMs?.() ?? 0;
    return baseMs + (Number.isFinite(lag) && lag > 0 ? lag : 0);
  }

  function sendStep(): void {
    clearTimer();
    // a fight needs no check here: its data ends the walk as it arrives, which the settling pause leaves time for
    if (session() !== 'live') return end('the connection is not in the game.');
    const next = nextStep(deps.route.get());
    if (next === null) return end('there is no route to follow.');
    const { step, from } = next;
    if (step.shortcut !== null) return sendShortcut(step.command, step.shortcut.then, from, step.shortcut.spell);
    // a typed exit (no direction) is a portal: where it should land is kept, to say when it led elsewhere
    const portalTo = step.dir === null ? step.to : undefined;
    pending = { from, command: step.command, unsent: [step.command], door: step.door !== null, portalTo };
    timer = setTimeout(() => {
      if (portalTo === undefined) return end('the move was not confirmed. Type look, then press Walk.');
      portalDidNothing(from, step.command);
    }, waitMs(STEP_TIMEOUT_MS));
    send(step.command);
  }

  function portalDidNothing(from: string, command: string): void {
    end(`"${command}" did not take you anywhere. The route leaves it out for this destination.`);
    deps.route.portalFailed?.(from, command);
  }

  /** The map has an exit the room does not: it is left out and the route searched again, up to MAX_REPLANS times a walk. */
  function replan(from: string, command: string, why: string): void {
    if (deps.route.blockExit === undefined) return end(`the move failed. ${why}.`);
    if (replans >= MAX_REPLANS) return end(`the map has too many exits the game does not show on this way (${why}).`);
    replans += 1;
    replanning = true;
    pending = null;
    echo(`The map is wrong here (${why}). Looking for another way.`);
    clearTimer();
    timer = setTimeout(() => end('no other way was found. Type look, then press Walk.'), STEP_TIMEOUT_MS);
    deps.route.blockExit(from, command);
  }

  /** The game refused our move: a shut way is opened and tried once, anything else ends the walk. */
  function onMoveFailed(reason: string | undefined): void {
    const why = (reason ?? '').trim();
    if (pending !== null && CLOSED_WAY.test(why) && OPENABLE.test(pending.command)) {
      // the game says it is shut and the map shows no door there: the map is missing one (reported once, when the player allows it)
      if (!pending.door && normalizeExit(pending.command) !== null) deps.route.reportShut?.(pending.from, pending.command);
      if (openedFrom === pending.from) return end(`the way is still shut after opening it. ${why}`);
      const { from, command, door } = pending;
      openedFrom = from;
      clearTimer();
      pending = { from, command, unsent: [`open ${command}`, command], door };
      timer = setTimeout(() => end('the move was not confirmed. Type look, then press Walk.'), waitMs(STEP_TIMEOUT_MS));
      echo(`${why} Opening it (open ${command}) and trying once more.`);
      for (const line of [`open ${command}`, command]) if (pending !== null) send(line);
      return;
    }
    // no exit that way: the map is wrong about this room, so the route goes another way (once the same exit is left out it is not tried again)
    if (pending !== null && deps.route.blockExit !== undefined && NO_EXIT.test(why) && normalizeExit(pending.command) !== null) {
      return replan(pending.from, pending.command, 'the game refused the move');
    }
    if (pending?.portalTo !== undefined) deps.route.portalFailed?.(pending.from, pending.command);
    end(`the move failed. ${why}`.trim());
  }

  /** The cast, and for a portal or nexus the line that goes through it: the game holds the second until the first is done. */
  function sendShortcut(command: string, then: string | undefined, from: string, spell?: string): void {
    // a portal or nexus burns a glittering stone ("You draw upon the power of a glittering white stone. It flares brightly and vanishes!"), which is held
    // for the cast: out of the container the player named, then held. A gate needs none.
    const container = (deps.stoneContainer?.() ?? '').trim();
    const stone =
      container !== '' && (spell === 'portal' || spell === 'nexus')
        ? [`get glittering ${container}`, 'hold glittering']
        : [];
    const lines = [...stone, command, ...(then === undefined ? [] : [then])];
    if (!lines.every(isOneLine)) return end('the shortcut cannot be sent as one line.');
    pending = { from, command, unsent: [...lines], door: false };
    timer = setTimeout(() => {
      end(`"${command}" did not take you anywhere. The route leaves it out for this destination.`);
      deps.route.shortcutFailed(command);
    }, waitMs(SHORTCUT_TIMEOUT_MS));
    // a send that ends the walk (a failure heard at once) stops the second line
    for (const line of lines) if (pending !== null) send(line);
  }

  function onRoute(): void {
    if (!walking) return publish();
    const state = deps.route.get();
    switch (state.phase) {
      case 'route': {
        if (replanning) {
          // the route searched again without the exit: carry on from where the player stands
          replanning = false;
          clearTimer();
          timer = setTimeout(() => sendStep(), SETTLE_MS);
          return;
        }
        if (pending === null) return; // settling: the next move reads the state when it is sent
        if (state.route.rooms[state.at] === pending.from) return; // not moved yet
        clearTimer();
        if (pending.portalTo !== undefined && state.route.rooms[state.at] !== pending.portalTo)
          echo(`"${pending.command}" did not lead where the map says. Going on from here.`);
        pending = null;
        timer = setTimeout(() => sendStep(), SETTLE_MS);
        return;
      }
      case 'searching':
        return;
      case 'arrived':
        return state.sure
          ? end(null, `Arrived at ${state.destination.label}.`)
          : end('the map cannot tell whether this room is the destination.');
      case 'tentative':
        return end('the map is not sure which room you are in.');
      case 'idle':
        return end('the route was cleared.');
      case 'no-route':
        return end('there is no route from here.');
      case 'limit':
        return end('the destination is too far to search.');
      case 'error':
        return end('the map could not be read.');
      case 'unavailable':
        return end(state.message);
    }
  }

  /** Our own move comes back once from the connection; any other move is the player (or something else) taking over. */
  function onCommandSent(text: string): void {
    const command = text.trim();
    if (pending !== null && pending.unsent.length > 0 && command === pending.unsent[0].trim()) {
      pending.unsent.shift();
      return;
    }
    if (classifyMovement(command).isMove) end('another move was sent.');
  }

  function start(): boolean {
    if (walking || blockedReason() !== null || !mayStartAutomation()) return false;
    walking = true;
    notice = null;
    heading = deps.destination.get();
    walk = [
      deps.route.bind(),
      deps.destination.subscribe(() => {
        const destination = deps.destination.get();
        // a cleared destination is told by the route state: it is also how an arrival looks
        if (destination === null || destination === heading) return;
        // the quest guide adds a hint to the label of the very destination being walked to ("... - pq question beggar") when the game prints it, which can
        // come before the arrival is placed: the same rooms under another label are the same destination, not a change (2026-12-25, an Elite step)
        if (heading !== null && sameTarget(heading, destination)) heading = destination;
        else end('the destination changed.');
      }),
      onEmergencyStop(key('stop'), () => {
        end(null);
        return 'route walk';
      }),
      ListenEvent<{ text?: string }>(
        'shatteredarchive:command-sent',
        (payload) => onCommandSent(String(payload?.text ?? '')),
        {
          key: key('command-sent'),
        },
      ),
      ListenEvent<{ cmd?: string; reasonLine?: string }>(
        'shatteredarchive:movement-failed',
        (payload) => {
          if (pending !== null && payload?.cmd === pending.command) onMoveFailed(payload.reasonLine);
        },
        { key: key('movement-failed') },
      ),
    ];
    publish();
    sendStep();
    return true;
  }

  function watch(): void {
    fighting = getCharData()?.ancillary.isFighting ?? false;
    watching = [
      deps.route.subscribe(onRoute),
      watchSession((state) => {
        if (state === 'down') fighting = false;
        if (walking && state !== 'live') return end('the connection was lost.');
        publish();
      }),
      ListenEvent<{ is_fighting?: unknown }>(
        'game:char-data',
        (payload) => {
          fighting = !!payload?.is_fighting;
          if (walking && fighting) return end('a fight started.');
          publish();
        },
        { key: key('char-data') },
      ),
      ...(deps.watchWorld
        ? [
            deps.watchWorld(() => {
              if (walking) end('another map world is shown.');
            }),
          ]
        : []),
    ];
  }

  return {
    get: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    bind() {
      bound += 1;
      if (bound === 1) {
        watch();
        publish();
      }
      let done = false;
      return () => {
        if (done) return;
        done = true;
        bound -= 1;
        if (bound > 0) return;
        if (walking) end('the route window was closed.');
        watching.forEach((release) => release());
        watching = [];
      };
    },
    start,
    stop() {
      if (walking) end(null, 'Walk stopped.');
    },
  };
}
