// apps/game-client/src/features/worldmap/route/questGuide.ts
//
// "Guide me for quests": when it is on and the quest master names a place, that place becomes the destination and the route window opens. It only ever
// sets or clears a destination: nothing here walks or sends, and the quest bot plugin is not touched (RUNLOOP-14). A quest destination ends when the
// item is picked up ("You get ...") or handed in; it is cleared whether or not "guide me" is on, since an old goal is wrong either way. Bound by the app for its whole life, because the
// line can arrive with no map or route window open.
//
// The area is matched by name (case and article aside); every room of the quest's title in it is a goal, and the route takes the nearest. An area the map
// does not have sets nothing and says so; a title it does not have in that area leads to the area.

import { subscribeSession } from '../../connection/sessionGate';
import { DispatchEvent, ListenEvent } from '../../event-emitter/event-dispatcher';
import type { WorldMapApi } from '../api';
import { createRoomTextBuffer } from '../position/roomTextBuffer';
import type { Destination, DestinationStore } from './destination';
import { areaByName, areaDestination, roomsTitled } from './destinations';
import { isQuestHandIn, isQuestItemPickup, parseQuestLine, parseStolenItem, type QuestPlace } from './questLine';
import type { RouteSettingsStore } from './routeSettings';

export interface QuestGuideDeps {
  /** Read when a line arrives: the world shown then. */
  api: () => WorldMapApi;
  settings: () => Pick<RouteSettingsStore, 'get'>;
  destination: () => Pick<DestinationStore, 'get' | 'set' | 'clear'>;
  /** Shows the route window. */
  show: () => void;
  echo?: (line: string) => void;
}

export interface QuestGuide {
  /** Starts listening; returns the release. */
  bind(): () => void;
  /** Resolves when the quest line being looked up (if any) has been dealt with. */
  whenSettled(): Promise<void>;
}

/** A line from the route feature in the terminal. */
export const writeRouteLine = (line: string): void =>
  DispatchEvent('shatteredarchive:write-terminal', { rawText: `\r\n\u001b[38;5;214m[route]\u001b[0m ${line}\r\n` });

export function createQuestGuide(deps: QuestGuideDeps): QuestGuide {
  const echo = deps.echo ?? writeRouteLine;
  let running: Promise<void> = Promise.resolve();
  let controller: AbortController | null = null;

  async function guide(places: QuestPlace[], signal: AbortSignal): Promise<void> {
    const api = deps.api();
    await api.checkFresh(signal);
    const index = await api.getIndex(signal);
    let found: { id: string; name: string; room: string } | null = null;
    if (index.ok) {
      for (const place of places) {
        const area = areaByName(index.value.areas, place.area);
        if (area !== undefined) {
          found = { id: area.id, name: area.name, room: place.room };
          break;
        }
      }
    }
    // a newer quest line has replaced this one
    if (signal.aborted) return;
    if (!index.ok) return echo('The map could not be read, so no quest route was set.');
    if (found === null) return echo(`The quest area "${places[0].area}" is not on the map, so no route was set.`);

    const loaded = await api.getArea(found.id, signal);
    if (signal.aborted) return;
    if (!loaded.ok) return echo('The map could not be read, so no quest route was set.');
    const rooms = roomsTitled(loaded.value, found.room);
    const destination: Destination | null =
      rooms === null
        ? areaDestination(loaded.value)
        : { roomIds: rooms, areaId: found.id, label: `${found.room} (${found.name})`, source: 'quest' };
    if (destination === null) return echo(`The map has no rooms for "${found.name}", so no route was set.`);
    if (rooms === null) echo(`No room called "${found.room}" on the map: showing the way to ${found.name}.`);
    deps.destination().set(rooms === null ? { ...destination, source: 'quest' } : destination);
    deps.show();
  }

  /** The quest item the quest master named for the quest being run, to know its pickup line. */
  let stolen: string | null = null;

  /** The quest's route is over: the item is in hand (the way to it is no use) or the quest is handed in. Another kind of destination is not touched. */
  function endQuestRoute(): void {
    controller?.abort();
    if (deps.destination().get()?.source === 'quest') deps.destination().clear();
  }

  function onLine(line: string): void {
    const item = parseStolenItem(line);
    if (item !== null) stolen = item;
    if (isQuestItemPickup(line, stolen) || isQuestHandIn(line)) return endQuestRoute();
    const places = parseQuestLine(line);
    if (places === null || !deps.settings().get().guideQuests) return;
    controller?.abort();
    const own = new AbortController();
    controller = own;
    running = guide(places, own.signal).catch(() => {
      if (!own.signal.aborted) echo('The map could not be read, so no quest route was set.');
    });
  }

  return {
    bind() {
      const buffer = createRoomTextBuffer();
      const stops = [
        ListenEvent<{ text?: string; fromUserScript?: boolean }>(
          'shatteredarchive:raw-data',
          (payload) => {
            if (payload?.fromUserScript) return;
            buffer.push(String(payload?.text ?? ''));
            buffer.take().forEach(onLine);
          },
          { key: 'route-quest::raw-data' },
        ),
        subscribeSession((change) => {
          if (change.state !== 'down') return;
          buffer.clear();
          stolen = null;
          controller?.abort();
        }),
      ];
      return () => {
        stops.forEach((stop) => stop());
        controller?.abort();
      };
    },
    whenSettled: () => running,
  };
}
