// apps/game-client/src/features/worldmap/route/taleGuide.ts
//
// Following a mapped tale: the current step's place is the destination. It only ever sets a destination and shows the route window; nothing here walks
// or sends (the route's Walk button stays the player's to press, step by step).
//
// A step is reached once, when the character is surely in one of its rooms. With "go on to the next step when I arrive" off, the player presses Next
// step. A step whose area is not on the map is reported and skipped; a step whose room title the map does not have leads to the area, and is never
// counted as reached by itself. Choosing another destination (a room, a search, a quest) ends the following. Followed in memory only, in the world it
// was started in. Bound by the app for its whole life, so arrivals count with the route window closed.

import type { WorldMapApi } from '../api';
import type { PositionService } from '../position/positionService';
import type { Location } from '../session';
import type { Destination, DestinationStore } from './destination';
import { areaByName, areaDestination, roomsTitled } from './destinations';
import { MAPPED_TALES, type Tale, type TaleStep } from './mappedTales';
import { writeRouteLine } from './questGuide';
import type { RouteSettingsStore } from './routeSettings';

export type TaleState =
  | { phase: 'idle' }
  | {
      phase: 'following';
      taleId: string;
      title: string;
      /** 0-based. */
      step: number;
      total: number;
      label: string;
      reached: boolean;
      notice?: string;
    }
  | { phase: 'ended'; title: string; notice: string };

export interface TaleGuideDeps {
  tales?: readonly Tale[];
  /** The world shown now, and its client, options and destination. */
  world: () => string;
  watchWorld?: (listener: () => void) => () => void;
  api: () => WorldMapApi;
  settings: () => Pick<RouteSettingsStore, 'get'>;
  destination: () => DestinationStore;
  position: Pick<PositionService, 'onPlaced'>;
  /** Shows the route window. */
  show: () => void;
  echo?: (line: string) => void;
}

export interface TaleGuide {
  readonly tales: readonly Tale[];
  get(): TaleState;
  subscribe(listener: () => void): () => void;
  /** Follows a tale from its first step; for the tale already followed, shows the way to its current step again. False for one with no steps. */
  start(taleId: string): boolean;
  /** Goes on from the current step. */
  next(): void;
  stop(): void;
  /** Starts listening for arrivals; returns the release. */
  bind(): () => void;
  /** Resolves when the step being looked up (if any) has been dealt with. */
  whenSettled(): Promise<void>;
}

const IDLE: TaleState = { phase: 'idle' };
const UNREADABLE = 'The map could not be read, so no way to this step was set. Follow the tale again to retry.';
const STATUSES: readonly string[] = ['mapped', 'partial', 'not-mapped'];

/** What is wrong with a list of tales; empty when it is well formed. */
export function taleProblems(tales: readonly Tale[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  const blank = (value: unknown): boolean => typeof value !== 'string' || value.trim() === '';
  for (const tale of tales) {
    const name = blank(tale.id) ? '(no id)' : tale.id;
    if (blank(tale.id) || ids.has(tale.id)) problems.push(`${name}: the id is missing or used twice`);
    ids.add(tale.id);
    if (blank(tale.title)) problems.push(`${name}: no title`);
    if (!STATUSES.includes(tale.status)) problems.push(`${name}: unknown status`);
    if ((tale.status === 'not-mapped') !== (tale.steps.length === 0))
      problems.push(`${name}: a mapped or partly mapped tale has steps, one not mapped has none`);
    tale.steps.forEach((step: TaleStep, i) => {
      if (blank(step.label) || blank(step.areaName)) problems.push(`${name}: step ${i + 1} needs a label and an area`);
      if (step.roomTitle !== undefined && blank(step.roomTitle))
        problems.push(`${name}: step ${i + 1} has an empty room title`);
    });
  }
  return problems;
}

interface Following {
  tale: Tale;
  world: string;
  destination: DestinationStore;
  /** Ends the watch for another destination. */
  unwatch: () => void;
}

export function createTaleGuide(deps: TaleGuideDeps): TaleGuide {
  const tales = deps.tales ?? MAPPED_TALES;
  const echo = deps.echo ?? writeRouteLine;
  const listeners = new Set<() => void>();
  let state: TaleState = IDLE;
  let following: Following | null = null;
  /** The rooms that count as reaching the current step; null while there are none. */
  let target: Set<string> | null = null;
  let controller: AbortController | null = null;
  let running: Promise<void> = Promise.resolve();

  function publish(next: TaleState): void {
    state = next;
    listeners.forEach((listener) => listener());
  }

  /** Stops looking up and waiting for the current step. */
  function drop(): void {
    controller?.abort();
    controller = null;
    target = null;
  }

  /** Lets go of the tale. Its destination goes with it unless the player has already chosen another. */
  function release(clear: boolean): void {
    drop();
    if (following === null) return;
    const { destination, unwatch } = following;
    following = null;
    unwatch();
    if (clear && destination.get()?.source === 'tale') destination.clear();
  }

  function end(title: string, notice: string): void {
    release(true);
    echo(notice);
    publish({ phase: 'ended', title, notice });
  }

  async function lead(current: Following, from: number, signal: AbortSignal): Promise<void> {
    const { tale } = current;
    const api = deps.api();
    const skipped: string[] = [];
    const at = (step: number, notice?: string, extra?: { reached: boolean }): TaleState => ({
      phase: 'following',
      taleId: tale.id,
      title: tale.title,
      step,
      total: tale.steps.length,
      label: tale.steps[step].label,
      reached: extra?.reached ?? false,
      ...(notice ? { notice } : {}),
    });
    const skip = (step: number, area: string): void => {
      const line = `Step ${step + 1} was skipped: "${area}" is not on the map.`;
      skipped.push(line);
      echo(line);
    };

    if (from < tale.steps.length) publish(at(from));
    await api.checkFresh(signal);
    const index = await api.getIndex(signal);
    if (signal.aborted) return;

    for (let step = from; step < tale.steps.length; step += 1) {
      const { areaName, roomTitle } = tale.steps[step];
      if (!index.ok) return publish(at(step, UNREADABLE));
      const area = areaByName(index.value.areas, areaName);
      if (area === undefined) {
        skip(step, areaName);
        continue;
      }
      const loaded = await api.getArea(area.id, signal);
      if (signal.aborted) return;
      if (!loaded.ok) return publish(at(step, UNREADABLE));
      const whole = areaDestination(loaded.value);
      if (whole === null) {
        skip(step, areaName);
        continue;
      }
      const rooms = roomTitle === undefined ? null : roomsTitled(loaded.value, roomTitle);
      const lost = roomTitle !== undefined && rooms === null;
      const destination: Destination =
        rooms === null
          ? { ...whole, source: 'tale' }
          : { roomIds: rooms, areaId: area.id, label: `${roomTitle} (${area.name})`, source: 'tale' };
      const notes = lost
        ? [
            ...skipped,
            `No room called "${roomTitle}" on the map: showing the way to ${area.name}. Press Next step when done.`,
          ]
        : skipped;
      target = lost ? null : new Set(destination.roomIds);
      publish(at(step, notes.join(' ')));
      current.destination.set(destination);
      deps.show();
      return;
    }
    end(tale.title, [...skipped, `"${tale.title}" has no more steps.`].join(' '));
  }

  function goTo(current: Following, step: number): void {
    drop();
    const own = new AbortController();
    controller = own;
    running = lead(current, step, own.signal).catch(() => {
      if (!own.signal.aborted && state.phase === 'following') publish({ ...state, notice: UNREADABLE });
    });
  }

  function onPlaced(location: Location): void {
    if (following === null || target === null || state.phase !== 'following') return;
    if (deps.world() !== following.world) return;
    if (location.status !== 'located' || !location.sure || !target.has(location.roomIds[0])) return;
    target = null;
    publish({ ...state, reached: true });
    if (deps.settings().get().guideTales) goTo(following, state.step + 1);
  }

  function stop(): void {
    release(true);
    publish(IDLE);
  }

  return {
    tales,
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    start(taleId) {
      const tale = tales.find((t) => t.id === taleId);
      if (tale === undefined || tale.steps.length === 0) return false;
      if (following !== null && following.tale.id === taleId && state.phase === 'following') {
        goTo(following, state.step);
        return true;
      }
      release(false);
      const destination = deps.destination();
      const current: Following = {
        tale,
        world: deps.world(),
        destination,
        unwatch: destination.subscribe(() => {
          const chosen = destination.get();
          if (chosen !== null && chosen.source !== 'tale') {
            release(false);
            publish(IDLE);
          }
        }),
      };
      following = current;
      goTo(current, 0);
      return true;
    },
    next() {
      if (following !== null && state.phase === 'following') goTo(following, state.step + 1);
    },
    stop,
    bind() {
      const stops = [
        deps.position.onPlaced((location) => onPlaced(location)),
        deps.watchWorld?.(() => {
          if (following !== null && deps.world() !== following.world) stop();
        }),
      ];
      return () => {
        stops.forEach((off) => off?.());
        drop();
      };
    },
    whenSettled: () => running,
  };
}
