// apps/game-client/src/features/worldmap/route/routeWalker.ts
//
// Walks the route for the player: one move, wait until the map has placed them in another room, then the next. It is part of the route feature, not a
// plugin (the owner's decision), so it registers its own emergency stopper while a walk runs.
//
//   starting   only the player's own press of Walk starts it (RUNLOOP-14): a sure position, a character in the game, no fight.
//   shortcuts  a recorded gate is its own step: the lines that worked before, byte for byte; if nothing moves, the route drops it for this destination.
//   following  it decides on the route service's state, which moves on the position service's one placed arrival, never on a raw message (C12).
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
import { classifyMovement } from '../../movement/classifyMovement';
import type { Destination, DestinationStore } from './destination';
import { isOneLine } from './gateRecords';
import type { RouteService, RouteState } from './routeService';

/** The pause after an arrival before the next move: the room's fight state can still be on its way (RUNLOOP-11). */
export const SETTLE_MS = 350;
/** How long a move may take to be placed. Well past the movement tracker's own timeout; a new area can be slow to load from the site. */
export const STEP_TIMEOUT_MS = 8000;
/** The same for a gate, portal or nexus: the cast has its own delay before it moves anyone. */
export const SHORTCUT_TIMEOUT_MS = 15000;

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
  route: Pick<RouteService, 'get' | 'subscribe' | 'bind' | 'shortcutFailed'>;
  destination: Pick<DestinationStore, 'get' | 'subscribe'>;
  /** Called when the world shown changes; returns the unsubscribe. */
  watchWorld?: (listener: () => void) => () => void;
  send?: (command: string) => void;
  echo?: (line: string) => void;
  session?: () => SessionState;
  watchSession?: (listener: (state: SessionState) => void) => () => void;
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

const sendToGame = (command: string): void => DispatchEvent('shatteredarchive:send-command', { cmd: command });

const writeLine = (line: string): void =>
  DispatchEvent('shatteredarchive:write-terminal', { rawText: `\r\n\u001b[38;5;214m[route]\u001b[0m ${line}\r\n` });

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
  let pending: { from: string; command: string; unsent: string[] } | null = null;
  let heading: Destination | null = null;
  /** The room whose way out this walk has already tried to open: a way that stays shut ends the walk instead of looping. */
  let openedFrom: string | null = null;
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
    const releases = walk;
    walk = [];
    releases.forEach((release) => release());
    notice = line;
    if (line !== null) echo(line);
    publish();
  }

  function sendStep(): void {
    clearTimer();
    // a fight needs no check here: its data ends the walk as it arrives, which the settling pause leaves time for
    if (session() !== 'live') return end('the connection is not in the game.');
    const next = nextStep(deps.route.get());
    if (next === null) return end('there is no route to follow.');
    const { step, from } = next;
    if (step.shortcut !== null) return sendShortcut(step.command, step.shortcut.then, from);
    pending = { from, command: step.command, unsent: [step.command] };
    timer = setTimeout(() => end('the move was not confirmed. Type look, then press Walk.'), STEP_TIMEOUT_MS);
    send(step.command);
  }

  /** The game refused our move: a shut way is opened and tried once, anything else ends the walk. */
  function onMoveFailed(reason: string | undefined): void {
    const why = (reason ?? '').trim();
    if (pending !== null && CLOSED_WAY.test(why) && OPENABLE.test(pending.command)) {
      if (openedFrom === pending.from) return end(`the way is still shut after opening it. ${why}`);
      const { from, command } = pending;
      openedFrom = from;
      clearTimer();
      pending = { from, command, unsent: [`open ${command}`, command] };
      timer = setTimeout(() => end('the move was not confirmed. Type look, then press Walk.'), STEP_TIMEOUT_MS);
      echo(`${why} Opening it (open ${command}) and trying once more.`);
      for (const line of [`open ${command}`, command]) if (pending !== null) send(line);
      return;
    }
    end(`the move failed. ${why}`.trim());
  }

  /** The cast, and for a portal or nexus the line that goes through it: the game holds the second until the first is done. */
  function sendShortcut(command: string, then: string | undefined, from: string): void {
    const lines = then === undefined ? [command] : [command, then];
    if (!lines.every(isOneLine)) return end('the shortcut cannot be sent as one line.');
    pending = { from, command, unsent: [...lines] };
    timer = setTimeout(() => {
      end(`"${command}" did not take you anywhere. The route leaves it out for this destination.`);
      deps.route.shortcutFailed(command);
    }, SHORTCUT_TIMEOUT_MS);
    // a send that ends the walk (a failure heard at once) stops the second line
    for (const line of lines) if (pending !== null) send(line);
  }

  function onRoute(): void {
    if (!walking) return publish();
    const state = deps.route.get();
    switch (state.phase) {
      case 'route': {
        if (pending === null) return; // settling: the next move reads the state when it is sent
        if (state.route.rooms[state.at] === pending.from) return; // not moved yet
        clearTimer();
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
        if (destination !== null && destination !== heading) end('the destination changed.');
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
