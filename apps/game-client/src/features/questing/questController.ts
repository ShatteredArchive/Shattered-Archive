// apps/game-client/src/features/questing/questController.ts
//
// The one way a start or a stop reaches the engine, whether it comes from a button or from a typed `pq start`: the same
// refusals, the same words. A start is refused with a visible reason when no character is in the game (CONNLIFE-04), while the
// emergency stop holds a script's start (RUNLOOP-08, in the engine), or when one is already running (E39).
//
// The controller special-cases no typed text: a line reaches it only through `command`, which the alias fallback calls after
// every user alias, so the emergency-stop binding (read upstream, at the typed-input entry) never runs a stop from here (E7).

import { getCharacterState } from '../character/characterStore';
import type { QuestEngine, QuestHost, QuestStartResult } from './questEngine';

export type QuestRefusal = QuestStartResult | 'not-in-game';

export type QuestStartOutcome = { ok: true } | { ok: false; reason: Exclude<QuestRefusal, 'started'> };

export interface QuestController {
  start: () => QuestStartOutcome;
  /** Carries on with the quest the game says is active from where the player stands (after a fight or an attack), with the start's refusals. */
  resume: () => QuestStartOutcome;
  stop: () => void;
  /** A typed line: true when it was a quest command (taken), false for any other line, which goes to the game as before. */
  command: (input: string) => boolean;
  /** The engine, for the hook that feeds it events. */
  engine: QuestEngine;
  host: QuestHost;
}

export interface QuestControllerDeps {
  engine: QuestEngine;
  host: QuestHost;
  /** True only while a character is in the game (not merely connected). */
  isInGame?: () => boolean;
  /** Called after a start, a stop or a typed command, so a status shown somewhere is brought up to date at once. */
  onChange?: () => void;
}

export function createQuestController({
  engine,
  host,
  isInGame = () => getCharacterState().inGame,
  onChange = () => {},
}: QuestControllerDeps): QuestController {
  const refuseNoCharacter = (): void => {
    host.writeTerminal?.(`{Y[QuestBot] Not started: no character is in the game yet.{x\n`);
  };

  const begin = (run: (host: QuestHost) => QuestStartResult): QuestStartOutcome => {
    if (!isInGame()) {
      refuseNoCharacter();
      onChange();
      return { ok: false, reason: 'not-in-game' };
    }
    const result = run(host);
    onChange();
    return result === 'started' ? { ok: true } : { ok: false, reason: result };
  };

  const start = (): QuestStartOutcome => begin((h) => engine.start(h));
  const resume = (): QuestStartOutcome => begin((h) => engine.resume(h));

  const stop = (): void => {
    engine.stop(host);
    onChange();
  };

  const command = (input: string): boolean => {
    const cmd = input.trim().toLowerCase();
    if (cmd === 'pq start') {
      start();
      return true;
    }
    if (cmd === 'pq stop') {
      stop();
      return true;
    }
    if (cmd === 'pq resume') {
      resume();
      return true;
    }
    const taken = engine.onAlias(host, input) === true;
    onChange();
    return taken;
  };

  return { start, resume, stop, command, engine, host };
}

// ── the running controller ────────────────────────────────────────────────────

let active: QuestController | null = null;

/** The hook sets the controller of the connection it serves, and clears it on cleanup. */
export function setActiveQuestController(controller: QuestController | null): void {
  active = controller;
}

export function getActiveQuestController(): QuestController | null {
  return active;
}
