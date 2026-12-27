// apps/game-client/src/hooks/useQuesting.ts
//
// Binds the quest engine to one connection, the way useAutoLeveling binds Autopilot: the engine is made once per connection,
// fed by three event-bus listeners with their own keys (EVENTBUS-01/02), stopped by the player's emergency stop, and released
// on cleanup. It never starts anything by itself: a quest starts only from the controller (a button or a typed `pq start`).
// The engine's state is copied into the status store after every event and once a second, for a window to show.

import { useEffect, useState, useSyncExternalStore } from 'react';

import { ListenEvent } from '../features/event-emitter/event-dispatcher';
import { onEmergencyStop } from '../features/emergencyStop/emergencyStop';
import { currentCharacterKey, startCharacterStore, subscribeCharacter } from '../features/character/characterStore';
import { bindCharacterProfile } from '../features/character/characterProfile';
import { classNames, getClassCatalog } from '../features/autoleveling/autoleveling-classes';
import { createQuestEngine } from '../features/questing/questEngine';
import {
  createQuestController,
  setActiveQuestController,
  type QuestController,
} from '../features/questing/questController';
import { startAffiliation, stopAffiliation } from '../features/questing/affiliation';
import { createQuestHost } from '../features/questing/questHost';
import { createMapRecallKingdom } from '../features/questing/recallKingdomBinding';
import { setSharedRecallKingdom } from '../features/questing/recallKingdom';
import { migratePluginRecord } from '../features/questing/questConfig';
import {
  getQuestStatus,
  resetQuestStatus,
  setQuestStatus,
  subscribeQuestStatus,
} from '../features/questing/questStatus';

const KEY_RAW = 'QuestEngine::raw-data';
const KEY_CHAR = 'QuestEngine::char-data';
const KEY_CLOSE = 'QuestEngine::close';
/** How often a status that changes on a timer (a wait ending, a countdown) is copied out. */
export const QUEST_STATUS_TICK_MS = 1000;

export function useQuesting(connectionId: string): {
  status: ReturnType<typeof getQuestStatus>;
  controller: QuestController | null;
} {
  const status = useSyncExternalStore(subscribeQuestStatus, getQuestStatus, getQuestStatus);
  const [controller, setController] = useState<QuestController | null>(null);

  useEffect(() => {
    startCharacterStore();
    startAffiliation();
    migratePluginRecord();

    // the kingdom around the recall room, for a character with no clan or kingdom: looked up when the room changes
    const recallKingdom = createMapRecallKingdom();
    setSharedRecallKingdom(recallKingdom);

    // level, class and race of each character, learned from what the game already says (nothing is sent)
    const releaseProfile = bindCharacterProfile({ classNames: async () => classNames(await getClassCatalog()) });

    const engine = createQuestEngine();
    const host = createQuestHost(connectionId);
    const publish = () => {
      void recallKingdom.refresh();
      setQuestStatus({ ...engine.snapshot(), home: host.resolveHome() });
    };
    const next = createQuestController({ engine, host, onChange: publish });

    const disposers = [
      ListenEvent<unknown>(
        'shatteredarchive:raw-data',
        (payload) => {
          engine.onEvent(host, { name: 'shatteredarchive:raw-data', payload });
          publish();
        },
        { key: KEY_RAW },
      ),
      ListenEvent<unknown>(
        'game:char-data',
        (payload) => {
          engine.onEvent(host, { name: 'game:char-data', payload });
          publish();
        },
        { key: KEY_CHAR },
      ),
      ListenEvent<unknown>(
        'game:remote-server:close',
        () => {
          engine.onConnectionClosed(host);
          publish();
        },
        { key: KEY_CLOSE },
      ),
      // A run belongs to the character that started it: when they quit or another logs in on this connection it ends, with one line (E46).
      (() => {
        let playing = currentCharacterKey();
        return subscribeCharacter(() => {
          const now = currentCharacterKey();
          if (now === playing) return;
          playing = now;
          if (engine.onEmergencyStop(host)) {
            host.writeTerminal?.('{Y[QuestBot] Stopped: the character changed.{x\n');
          }
          publish();
        });
      })(),
      // The player's stop ends the job and names it; the engine sends nothing from here.
      onEmergencyStop('questing', () => {
        const stopped = engine.onEmergencyStop(host);
        publish();
        return stopped ? 'Quest' : undefined;
      }),
    ];
    const tick = setInterval(publish, QUEST_STATUS_TICK_MS);

    setActiveQuestController(next);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the controller is made with the listeners it drives, and a window needs it once they are bound
    setController(next);
    publish();

    return () => {
      clearInterval(tick);
      releaseProfile();
      for (const dispose of disposers) {
        try {
          dispose?.();
        } catch {
          // a listener already gone is not a failure
        }
      }
      // silent: the quiet stop of the emergency path, not the typed one that prints "Stopped"
      engine.onEmergencyStop(host);
      recallKingdom.clear();
      setSharedRecallKingdom(null);
      stopAffiliation();
      setActiveQuestController(null);
      setController(null);
      resetQuestStatus();
    };
  }, [connectionId]);

  return { status, controller };
}
