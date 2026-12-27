// apps/game-client/src/features/worldmap/route/questGuide.ts
//
// "Guide me for quests": when it is on and the quest master names a place, that place becomes the destination and the route window opens. It only ever
// sets or clears a destination: nothing here walks or sends, and the quest bot plugin is not touched (RUNLOOP-14). A quest destination ends when the
// item is picked up ("You get ...") or handed in; it is cleared whether or not "guide me" is on, since an old goal is wrong either way. Bound by the app for its whole life, because the
// line can arrive with no map or route window open.
//
// The area is matched by name (case and article aside); every room of the quest's title in it is a goal, and the route takes the nearest. An area the map
// does not have sets nothing and says so; a title it does not have in that area leads to the area.
//
// Picking the item up also sets the way back (with "guide me" on): every room a task master is known to be in (where quests were given, and the room the
// quest bot's path from the recall room leads to) becomes the destination "Quest master" and the route takes the nearest. With none known, one terminal
// line says how to get one. It ends at the hand-in, and a new quest line replaces it.
//
// An Elite quest has steps instead of one place: the game prints "Question the <npc> at <room> in <area>." (and "Look for the cache at …" for the last) at the
// request, at `pq info` and after every `pq question`, and each is a place line like the others. At the spot the room text carries the quest's hint, the
// command in bright yellow ("… PQ lift plank"): with the option on it is told once per step ("Type: pq lift plank") and added to the destination's label.
// Nothing is sent: typing it is the player's, or the quest bot's in full automation.
//
// `pq info` also says where to return ("Return to The <title> in <room> (<area>)."): when the player has asked, the way back goes to that room alone, found on
// the map by area and room title, and the room is added to the list of rooms where quests were given. Without it the sources above are used.
//
// A quest that is given or given up ends the route of the last one: the quest master naming a stolen item is a new quest (an Elite one names no place, so
// no new place line would replace the old route) and "Quest cleared." is the player giving it up.

import { subscribeSession } from '../../connection/sessionGate';
import { DispatchEvent, ListenEvent } from '../../event-emitter/event-dispatcher';
import type { WorldMapApi } from '../api';
import { createRoomTextBuffer } from '../position/roomTextBuffer';
import type { Destination, DestinationStore } from './destination';
import { areaByName, areaDestination, roomsTitled } from './destinations';
import { findTaskMasters, type TaskMasterSources } from './questMaster';
import {
  createColourLines,
  isQuestCleared,
  isQuestHandIn,
  isQuestItemPickup,
  parseQuestHint,
  parseQuestLine,
  parseReturnLine,
  type ReturnPlace,
  parseStolenItem,
  type QuestPlace,
} from './questLine';
import type { RouteSettingsStore } from './routeSettings';

export interface QuestGuideDeps {
  /** Read when a line arrives: the world shown then. */
  api: () => WorldMapApi;
  settings: () => Pick<RouteSettingsStore, 'get'>;
  destination: () => Pick<DestinationStore, 'get' | 'set' | 'clear'>;
  /** Shows the route window. */
  show: () => void;
  echo?: (line: string) => void;
  /** Where the task masters are known to be. Without it the way back to the quest master is not set. */
  taskMasters?: () => TaskMasterSources;
  /** The game named the room a task master is in (`pq info`): to be kept in the list of rooms where quests were given. */
  rememberTaskMaster?: (roomIds: readonly string[]) => void;
}

export interface QuestGuide {
  /** Starts listening; returns the release. */
  bind(): () => void;
  /** Resolves when the quest line being looked up (if any) has been dealt with. */
  whenSettled(): Promise<void>;
  /**
   * Shows the way to a room of an area by its title (the quest bot's after-pickup rule: the room with the cabinet). True when the
   * destination now shown is that room; false when the map has no such area or room (the route window says why).
   */
  routeToPlace(area: string, room: string): Promise<boolean>;
}

/** The directions as the player would type them: "n, n, e". */
const wordsOf = (directions: readonly string[]): string => directions.join(', ');

/** Between a destination's name and the command its hint told. */
const HINT_JOIN = ' - pq ';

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
  /** The hint last told, so a hint the game prints at every look or entry is told once per step. */
  let hinted: string | null = null;

  /** The game's text with its colour codes, cut into lines: the hint is told apart by its colour, which the plain lines of the buffer no longer have. */
  const colourLines = createColourLines();

  function scanHints(chunk: string): void {
    for (const line of colourLines.push(chunk)) {
      const hint = parseQuestHint(line);
      if (hint !== null) onHint(hint);
    }
  }

  /** The quest's hint is in the room text: tell the command once, and show it in the route window while the quest's destination is the one shown. */
  function onHint(command: string): void {
    if (!deps.settings().get().guideQuests || command === hinted) return;
    hinted = command;
    echo(`You are at the quest spot. Type: ${command}`);
    const shown = deps.destination().get();
    if (shown?.source === 'quest') {
      const base = shown.label.split(HINT_JOIN)[0];
      deps.destination().set({ ...shown, label: `${base}${HINT_JOIN}${command.replace(/^pq /, '')}` });
    }
  }

  /** The rooms the game's "Return to" line named for the quest being run, and the line they came from (so `pq info` typed again is not looked up again). */
  let returnRooms: string[] | null = null;
  let returnKey: string | null = null;
  let returning: Promise<void> = Promise.resolve();
  let returnController: AbortController | null = null;

  /** The quest is over or a new one began: the task master a line named is no longer the one to return to. */
  function forgetReturn(): void {
    returnController?.abort();
    returnRooms = null;
    returnKey = null;
  }

  async function lookUpReturn(place: ReturnPlace, own: AbortController): Promise<void> {
    const api = deps.api();
    await api.checkFresh(own.signal);
    const index = await api.getIndex(own.signal);
    const area = index.ok ? areaByName(index.value.areas, place.area) : undefined;
    if (own.signal.aborted || area === undefined) return;
    const loaded = await api.getArea(area.id, own.signal);
    if (own.signal.aborted || !loaded.ok) return;
    for (const title of place.rooms) {
      const rooms = roomsTitled(loaded.value, title);
      if (rooms !== null) {
        returnRooms = rooms;
        deps.rememberTaskMaster?.(rooms);
        return;
      }
    }
  }

  function onReturnLine(place: ReturnPlace): void {
    const key = `${place.area}|${place.rooms.join('|')}`;
    if (key === returnKey) return;
    returnKey = key;
    const own = new AbortController();
    returnController = own;
    returning = lookUpReturn(place, own)
      .catch(() => undefined)
      .then(() => {
        // not found or not readable: ask again at the next `pq info`
        if (returnRooms === null && returnController === own) returnKey = null;
      });
  }

  /** The quest's route is over: the item is in hand (the way to it is no use) or the quest is handed in. Another kind of destination is not touched. */
  function endQuestRoute(): void {
    hinted = null;
    controller?.abort();
    const source = deps.destination().get()?.source;
    if (source === 'quest' || source === 'quest-master') deps.destination().clear();
  }

  /** The item is in hand: the way back to the nearest task master, or one line saying how to get it. Sends nothing to the game (RUNLOOP-14). */
  async function routeToQuestMaster(signal: AbortSignal): Promise<void> {
    await returning;
    if (signal.aborted) return;
    if (returnRooms !== null) {
      // the task master the game named; a place the player has chosen since is theirs to keep
      if (deps.destination().get() === null) {
        deps.destination().set({ roomIds: returnRooms, label: 'Quest master', source: 'quest-master' });
        deps.show();
      }
      return;
    }
    const sources = deps.taskMasters?.();
    if (sources === undefined) return;
    const found = await findTaskMasters(sources, signal);
    // a newer quest line, the hand-in or a closed connection came first
    if (signal.aborted) return;
    if (found.roomIds.length > 0) {
      // a place the player has chosen since is theirs to keep
      if (deps.destination().get() !== null) return;
      deps.destination().set({ roomIds: found.roomIds, label: 'Quest master', source: 'quest-master' });
      deps.show();
      return;
    }
    if (found.path !== null && !found.recallKnown) {
      return echo(
        `No quest master room is known yet. Type recall once and the route will find it (from recall: ${wordsOf(found.path.directions)}).`,
      );
    }
    if (found.path !== null) {
      return echo(
        `The path from recall (${wordsOf(found.path.directions)}) does not lead anywhere on the map, so no route to the quest master was set.`,
      );
    }
    echo('No quest master room is known yet. The route learns one when a quest master gives you a quest.');
  }

  function onLine(line: string): void {
    const item = parseStolenItem(line);
    if (item !== null) {
      stolen = item;
      forgetReturn();
      endQuestRoute();
    }
    if (isQuestCleared(line)) {
      stolen = null;
      forgetReturn();
      return endQuestRoute();
    }
    const back = parseReturnLine(line);
    if (back !== null) {
      if (deps.settings().get().guideQuests) onReturnLine(back);
      return;
    }
    if (isQuestItemPickup(line, stolen)) {
      endQuestRoute();
      if (!deps.settings().get().guideQuests) return;
      const own = new AbortController();
      controller = own;
      running = routeToQuestMaster(own.signal).catch(() => {
        if (!own.signal.aborted) echo('The map could not be read, so no route to the quest master was set.');
      });
      return;
    }
    if (isQuestHandIn(line)) {
      forgetReturn();
      return endQuestRoute();
    }
    const places = parseQuestLine(line);
    if (places !== null) hinted = null;
    // a new quest has begun: the way back from the last one is over, with "guide me" on or off
    if (places !== null && deps.destination().get()?.source === 'quest-master') deps.destination().clear();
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
            const text = String(payload?.text ?? '');
            buffer.push(text);
            buffer.take().forEach(onLine);
            scanHints(text);
          },
          { key: 'route-quest::raw-data' },
        ),
        subscribeSession((change) => {
          if (change.state !== 'down') return;
          buffer.clear();
          colourLines.clear();
          stolen = null;
          hinted = null;
          forgetReturn();
          controller?.abort();
        }),
      ];
      return () => {
        stops.forEach((stop) => stop());
        controller?.abort();
        returnController?.abort();
      };
    },
    whenSettled: () => Promise.all([running, returning]).then(() => undefined),
    async routeToPlace(area, room) {
      // replaces whatever the guide was setting (after a pickup it sets the way to the quest master)
      controller?.abort();
      const own = new AbortController();
      controller = own;
      deps.destination().clear();
      running = guide([{ area, room }], own.signal).catch(() => {
        if (!own.signal.aborted) echo('The map could not be read, so no route was set.');
      });
      await running;
      const shown = deps.destination().get();
      const isRoom =
        shown !== null && shown.source === 'quest' && shown.label.toLowerCase().startsWith(room.toLowerCase());
      // a newer request owns the destination now: this one neither answers yes nor touches what that one set
      if (own.signal.aborted) return false;
      // the area alone (no room of that title) is not the place asked for
      if (!isRoom && shown !== null) deps.destination().clear();
      return isRoom;
    },
  };
}
