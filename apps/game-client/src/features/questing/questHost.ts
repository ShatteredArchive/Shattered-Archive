// apps/game-client/src/features/questing/questHost.ts
//
// The quest engine's host for the running game client: settings from the layered store (resolved for the character on THIS
// connection), commands through the same send event the plugins used, terminal text through the write event.

import { DispatchEvent, ListenEvent } from '../event-emitter/event-dispatcher';
import { getAffects } from '../affects/affectsStore';
import { currentCharacterKey, connectionOfCharacter } from '../character/characterStore';
import { getRoomData } from '../room/roomDataStore';
import { renderDslToAnsi } from '../userScripts/dslToAnsi';
import { USER_TIMER_FIRED_EVENT } from '../userScripts/userTimerEvent';
import type { QuestHost } from './questEngine';
import { affiliationOf } from './affiliation';
import { resolveConfig, saveConfigPatch, sourceOf } from './questConfig';
import { isHomeKey, resolveHome, type HomeResolution } from './questHome';
import { sharedRecallKingdomName } from './recallKingdom';

/**
 * The key of the character in the game on this connection, or null: a listener bound to one connection never reads another
 * character's settings (CONNLIFE-03), and with no character in the game the user's defaults apply.
 */
export function characterKeyFor(connectionId: string): string | null {
  const key = currentCharacterKey();
  return key && connectionOfCharacter(key) === connectionId ? key : null;
}

/**
 * The home of the character on this connection, with where it came from: their own choice (the character layer), their clan or
 * kingdom, a recall-room guess for a renegade or loner, the user's default home. With no character in the game only the user's
 * default can apply.
 */
export function resolveHomeFor(connectionId: string): HomeResolution {
  const characterKey = characterKeyFor(connectionId);
  const value = resolveConfig(characterKey).homeLocation;
  const layer = sourceOf('homeLocation', characterKey);
  // a character that set "automatic" for itself does not fall back to the user's own home either
  const userDefault = layer === 'character' && !isHomeKey(value) ? null : resolveConfig(null).homeLocation;
  return resolveHome({
    choice: layer === 'character' ? value : null,
    affiliation: affiliationOf(characterKey),
    recallKingdom: sharedRecallKingdomName(),
    userDefault,
  });
}

/** localStorage key of one character's clears (clearLedger.ts); with no character in the game, the user's own list. */
export const CLEARS_KEY_PREFIX = 'questing-clears-v1:';

function clearsKey(connectionId: string): string {
  return CLEARS_KEY_PREFIX + (characterKeyFor(connectionId) ?? 'user');
}

/** `pq route set` and `pq debug` write the user's own defaults; the window (Phase 6) writes either layer by its scope switch. */
let sentListeners = 0;

export function createQuestHost(connectionId: string): QuestHost & { resolveHome: () => HomeResolution } {
  return {
    getConfig: () => resolveConfig(characterKeyFor(connectionId)),
    resolveHome: () => resolveHomeFor(connectionId),
    roomTitle: () => {
      const title = getRoomData()?.room;
      return typeof title === 'string' && title !== '' ? title : null;
    },
    roomKey: () => {
      const room = getRoomData();
      if (typeof room?.room !== 'string' || room.room === '') return null;
      return JSON.stringify([room.room, room.sector ?? '', [...(room.exits ?? [])].sort()]);
    },
    updateConfig: (patch) => {
      saveConfigPatch({ kind: 'user' }, patch);
    },
    loadClears: () => {
      try {
        const stored = JSON.parse(localStorage.getItem(clearsKey(connectionId)) ?? '[]');
        return Array.isArray(stored) ? stored.filter((t): t is number => typeof t === 'number') : [];
      } catch {
        return [];
      }
    },
    saveClears: (times) => {
      try {
        localStorage.setItem(clearsKey(connectionId), JSON.stringify(times));
      } catch {
        // the list is only a memory of the last hour: a full store loses nothing the game does not say again
      }
    },
    sendCommand: (cmd) => {
      DispatchEvent('shatteredarchive:send-command', { cmd, connectionId });
    },
    // each command is its own send event, dispatched in one synchronous loop: the game gets them in one burst (the owner's alias did the same)
    sendBatch: (commands) => {
      for (const cmd of commands) DispatchEvent('shatteredarchive:send-command', { cmd, connectionId });
    },
    // the Autopilot's affects store: what the game's own list says is on, with the ticks left
    affects: () => getAffects(),
    // every line that really reaches the game, a user script's included: how the bot tells that a start alias has finished casting
    onCommandSent: (listener) =>
      ListenEvent<{ text?: unknown }>(
        'shatteredarchive:command-sent',
        (payload) => listener(String(payload?.text ?? '')),
        { key: `questHost::command-sent::${connectionId}::${(sentListeners += 1)}` },
      ),
    onUserTimer: (listener) =>
      ListenEvent<{ name?: unknown }>(
        USER_TIMER_FIRED_EVENT,
        (payload) => listener(String(payload?.name ?? 'a timer')),
        { key: `questHost::user-timer::${connectionId}::${(sentListeners += 1)}` },
      ),
    writeTerminal: (dslText) => {
      try {
        const ansi = renderDslToAnsi(dslText);
        DispatchEvent('shatteredarchive:write-terminal', {
          rawText: ansi,
          text: ansi,
          fromUserScript: true,
          fromPlugin: true,
        });
      } catch {
        // a line that cannot be drawn is not worth stopping a quest for
      }
    },
  };
}
