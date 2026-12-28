// apps/game-client/src/features/questing/questEngineTestKit.ts
//
// Test helper only. The engine tests inherited from the retired quest bot plugin were written against the plugin's shape
// (`onAlias(api, input)`, `onEvent(api, evt)`, `onEnable(api)`); this keeps that shape over the engine so those tests assert the
// same sent commands and the same terminal text after the move. Nothing in the product imports it.

import type { IPluginModule, PluginEvent, PluginRuntimeApi } from '@shatteredarchive/types-client';
import { DispatchEvent } from '../event-emitter/event-dispatcher';
import { COMMAND_SENT_EVENT, __resetSharedCommandLogForTests } from '../autoleveling/autoleveling-queue';
import { createQuestEngine, type QuestHost } from './questEngine';
import { QUEST_DEFAULTS } from './questConfig';

type PluginShape = Pick<IPluginModule, 'configSchema' | 'onEnable' | 'onEmergencyStop' | 'onEvent' | 'onAlias'>;

/** What the stand-in game answers to `pq info` when no quest is active and none is cooling down. */
export const PQ_INFO_READY = "You aren't currently on a quest.\r\nYou may request a quest now.\r\n";

export function createQuestBotPlugin(): PluginShape {
  __resetSharedCommandLogForTests(); // a new bot starts with an empty queue; the engine binds the shared log as it is created
  const engine = createQuestEngine();
  // one host per api, so what the engine keeps for later (the route guide's path provider) holds the api it was first given
  const hosts = new WeakMap<PluginRuntimeApi, QuestHost>();
  // only the `pq info` a start sends is answered here; the Elite step re-asks later in a run are the game's to answer in each test
  let startAsking = false;
  const host = (api: PluginRuntimeApi): QuestHost => {
    let h = hosts.get(api);
    if (!h) {
      h = {
        getConfig: () => api.getConfig(),
        // a start asks `pq info` first; the stand-in game answers it at once ("free to request") and the command is not recorded,
        // so the tests below keep asserting the walk and the request that follow
        sendCommand: (cmd) => {
          if (cmd === 'pq info' && startAsking) {
            startAsking = false;
            engine.onEvent(
              h as QuestHost,
              {
                name: 'shatteredarchive:raw-data',
                payload: { rawText: PQ_INFO_READY },
              } as never,
            );
            return;
          }
          api.sendCommand(cmd);
          // the live app dispatches this once for every line that really reaches the game (hooks/useGameConnection.ts); the command log reads it
          DispatchEvent(COMMAND_SENT_EVENT, { text: cmd });
        },
        writeTerminal: (text) => api.writeTerminal?.(text),
        updateConfig: (patch) => api.updateConfig?.(patch),
        // a test api may carry a room reader, as the live host does (the gate's landing is judged by it)
        ...((api as unknown as Pick<QuestHost, 'roomKey'>).roomKey
          ? { roomKey: () => (api as unknown as Required<Pick<QuestHost, 'roomKey'>>).roomKey() }
          : {}),
        // a test api may carry the host's affects list and sent-line signal; without them the host has none, as the engine's fallback expects
        ...((api as unknown as Pick<QuestHost, 'affects'>).affects
          ? { affects: () => (api as unknown as Required<Pick<QuestHost, 'affects'>>).affects() }
          : {}),
        ...((api as unknown as Pick<QuestHost, 'onCommandSent'>).onCommandSent
          ? {
              onCommandSent: (listener: (text: string) => void) =>
                (api as unknown as Required<Pick<QuestHost, 'onCommandSent'>>).onCommandSent(listener),
            }
          : {}),
        ...((api as unknown as Pick<QuestHost, 'onUserTimer'>).onUserTimer
          ? {
              onUserTimer: (listener: (name: string) => void) =>
                (api as unknown as Required<Pick<QuestHost, 'onUserTimer'>>).onUserTimer(listener),
            }
          : {}),
        // a test api may carry its own `sendBatch` (to see one burst); without one the host has none, as the engine's fallback expects
        ...((api as unknown as { sendBatch?: (c: string[]) => void }).sendBatch
          ? { sendBatch: (cmds: string[]) => (api as unknown as { sendBatch: (c: string[]) => void }).sendBatch(cmds) }
          : {}),
      };
      hosts.set(api, h);
    }
    return h;
  };

  return {
    // the old plugin defaulted to Wargar; these tests walk the Wargar paths and have no clan or kingdom to read a home from
    configSchema: {
      defaults: {
        ...QUEST_DEFAULTS,
        homeLocation: 'wargar',
        questDifficulty: 'normal',
        travelBuffs: '',
        returnByRecall: false,
        useShortcuts: false,
        normalByMap: false,
      } as Record<string, unknown>,
      fields: [],
    },
    onEnable: (api: PluginRuntimeApi) =>
      api.onEvent('game:remote-server:close', () => engine.onConnectionClosed(host(api))),
    onEmergencyStop: (api: PluginRuntimeApi) => engine.onEmergencyStop(host(api)),
    onEvent: (api: PluginRuntimeApi, evt: PluginEvent) => engine.onEvent(host(api), evt),
    onAlias: (api: PluginRuntimeApi, input: string) => {
      if (input.trim().toLowerCase() === 'pq start') startAsking = true;
      return engine.onAlias(host(api), input);
    },
  };
}
