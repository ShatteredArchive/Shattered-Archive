// apps/game-client/src/features/worldmap/route/questGivers.test.ts
// The list of rooms where quest masters gave quests: what is stored and how, and what teaches it. Rooms are invented.
import { memoryKvStore, type KvStore } from '../../autoleveling/autoleveling-idb';
import { startSessionGate } from '../../connection/sessionGate';
import { DispatchEvent, ListenEvent } from '../../event-emitter/event-dispatcher';
import type { Location } from '../session';
import {
  createQuestGiverLearner,
  SAME_GIVING_MS,
  createQuestGiverStore,
  MAX_GIVERS,
  USABLE_DAYS,
  type QuestGiver,
  type QuestGiverLearner,
} from './questGivers';

const DAY = 86_400_000;
const KEY = 'quest-givers:v1:dsl';

describe('the quest giver store', () => {
  let kv: KvStore;
  beforeEach(() => {
    kv = memoryKvStore();
  });

  it('starts empty, adds a room, and raises its count and date at the next quest', async () => {
    const store = createQuestGiverStore(kv);
    expect(await store.list('dsl')).toEqual([]);
    await store.learn('dsl', 'r1', 1000);
    await store.learn('dsl', 'r2', 2000);
    await store.learn('dsl', 'r1', 3000);
    const list = await store.list('dsl');
    expect(list).toHaveLength(2);
    expect(list).toEqual(
      expect.arrayContaining([
        { roomId: 'r1', count: 2, lastSeen: 3000 },
        { roomId: 'r2', count: 1, lastSeen: 2000 },
      ]),
    );
  });

  it('keeps each world to itself', async () => {
    const store = createQuestGiverStore(kv);
    await store.learn('dsl', 'r1', 1000);
    await store.learn('other', 'r9', 1000);
    expect((await store.list('dsl')).map((g) => g.roomId)).toEqual(['r1']);
    expect((await store.list('other')).map((g) => g.roomId)).toEqual(['r9']);
  });

  it('learns nothing for an empty room id', async () => {
    const store = createQuestGiverStore(kv);
    await store.learn('dsl', '', 1000);
    expect(await store.list('dsl')).toEqual([]);
    expect(await kv.get(KEY)).toBeNull();
  });

  it('offers only the rooms seen within 180 days, and keeps the older ones', async () => {
    const store = createQuestGiverStore(kv);
    const now = 500 * DAY;
    await store.learn('dsl', 'old', now - (USABLE_DAYS + 1) * DAY);
    await store.learn('dsl', 'edge', now - USABLE_DAYS * DAY);
    await store.learn('dsl', 'new', now - DAY);
    expect((await store.usable('dsl', now)).map((g) => g.roomId).sort()).toEqual(['edge', 'new']);
    expect((await store.list('dsl')).map((g) => g.roomId).sort()).toEqual(['edge', 'new', 'old']);
  });

  it('uses the clock when no time is given', async () => {
    const store = createQuestGiverStore(kv);
    await store.learn('dsl', 'r1');
    const [only] = await store.usable('dsl');
    expect(only.roomId).toBe('r1');
    expect(Math.abs(only.lastSeen - Date.now())).toBeLessThan(60_000);
  });

  it('drops the room with the fewest quests, then the oldest, when the list is full, never the room just learned', async () => {
    const store = createQuestGiverStore(kv);
    for (let i = 0; i < MAX_GIVERS; i += 1) await store.learn('dsl', `r${i}`, 1000 + i);
    // r5 and r6 gain a second quest: they are no longer the fewest
    await store.learn('dsl', 'r5', 5000);
    await store.learn('dsl', 'r6', 5001);
    await store.learn('dsl', 'new', 6000);
    const ids = (await store.list('dsl')).map((g) => g.roomId);
    expect(ids).toHaveLength(MAX_GIVERS);
    expect(ids).not.toContain('r0');
    expect(ids).toEqual(expect.arrayContaining(['r1', 'r5', 'r6', 'new']));
    // a full list of rooms with more quests still takes the new room in and drops the one given longest ago
    const crowded = memoryKvStore();
    const crowdedStore = createQuestGiverStore(crowded);
    for (let i = 0; i < MAX_GIVERS; i += 1) {
      await crowdedStore.learn('dsl', `c${i}`, 1000 + i);
      await crowdedStore.learn('dsl', `c${i}`, 2000 + i);
    }
    await crowdedStore.learn('dsl', 'fresh', 9000);
    const after = (await crowdedStore.list('dsl')).map((g) => g.roomId);
    expect(after).toHaveLength(MAX_GIVERS);
    expect(after).toContain('fresh');
    expect(after).not.toContain('c0');
  });

  it('reads a damaged or foreign stored value as an empty list, and leaves out a bad entry (E14, E15)', async () => {
    const store = createQuestGiverStore(kv);
    await kv.set(KEY, 'not a list');
    expect(await store.list('dsl')).toEqual([]);
    await kv.set(KEY, { roomId: 'r1', count: 1, lastSeen: 1 });
    expect(await store.list('dsl')).toEqual([]);
    const good: QuestGiver = { roomId: 'g', count: 2, lastSeen: 10 };
    await kv.set(KEY, [
      null,
      'x',
      { roomId: '', count: 1, lastSeen: 1 },
      { roomId: 'a', count: 0, lastSeen: 1 },
      { roomId: 'b', count: 1.5, lastSeen: 1 },
      { roomId: 'c', count: 1, lastSeen: 'yesterday' },
      { roomId: 7, count: 1, lastSeen: 1 },
      good,
      { roomId: 'g', count: 9, lastSeen: 99 },
    ]);
    expect(await store.list('dsl')).toEqual([good]);
    // the next learning writes the cleaned list back
    await store.learn('dsl', 'n', 20);
    expect((await kv.get<QuestGiver[]>(KEY))?.map((g) => g.roomId).sort()).toEqual(['g', 'n']);
  });

  it('keeps every room when two are learned at once', async () => {
    const store = createQuestGiverStore(kv);
    await Promise.all([store.learn('dsl', 'a', 1), store.learn('dsl', 'b', 2), store.learn('dsl', 'c', 3)]);
    expect((await store.list('dsl')).map((g) => g.roomId).sort()).toEqual(['a', 'b', 'c']);
  });

  it('tells listeners after each change until they stop, and carries on after a failed write', async () => {
    let told = 0;
    const failing: KvStore = {
      ...kv,
      set: jest
        .fn()
        .mockRejectedValueOnce(new Error('disk full'))
        .mockImplementation((k, v) => kv.set(k, v)),
    };
    const store = createQuestGiverStore(failing);
    const stop = store.subscribe(() => void (told += 1));
    await expect(store.learn('dsl', 'a', 1)).rejects.toThrow('disk full');
    expect(told).toBe(0);
    await store.learn('dsl', 'b', 2);
    expect(told).toBe(1);
    stop();
    await store.learn('dsl', 'c', 3);
    expect(told).toBe(1);
    expect((await store.list('dsl')).map((g) => g.roomId).sort()).toEqual(['b', 'c']);
  });
});

describe('the quest giver learner', () => {
  let listeners: ((location: Location) => void)[];
  let world: string;
  let time: number;
  let learned: { world: string; roomId: string; at: number | undefined }[];
  let store: { learn: jest.Mock };
  let learner: QuestGiverLearner;
  let release: () => void;

  const located = (roomId: string, sure = true): Location =>
    ({ status: 'located', roomIds: [roomId], sure }) as unknown as Location;
  const arrive = (location: Location): void => listeners.forEach((listener) => listener(location));
  const heard = async (text: string, extra: object = {}): Promise<void> => {
    DispatchEvent('shatteredarchive:raw-data', { text, ...extra });
    await learner.whenSettled();
  };
  const GIVEN = "The Royal Taskmaster of Verminasia says 'Look in the general vicinity of Algoron for A Hallway!'\r\n";
  const ELITE_GIVEN =
    "The Royal Taskmaster of Verminasia says 'Vile thieves have stolen the royal signet ring from the royal treasury!'\r\nElite Find - 200 to 300 QP, plus any daily bonus.\r\nQuestion the beggar at A Cavern in A Forest.\r\n";
  const STOLEN_GIVEN =
    "The Royal Taskmaster of Verminasia says 'Vile thieves have stolen the crown jewels from the royal treasury!'\r\n";

  beforeEach(() => {
    listeners = [];
    world = 'dsl';
    time = 1234;
    learned = [];
    store = {
      learn: jest.fn(async (w: string, roomId: string, at?: number) => void learned.push({ world: w, roomId, at })),
    };
    learner = createQuestGiverLearner({
      store,
      position: {
        onPlaced: (listener) => {
          const own = (location: Location) => listener(location, undefined);
          listeners.push(own);
          return () => void (listeners = listeners.filter((l) => l !== own));
        },
      },
      world: () => world,
      now: () => time,
    });
    release = learner.bind();
  });
  afterEach(() => release());

  it('records the room the player is sure of when the quest master speaks a quest', async () => {
    arrive(located('r1'));
    await heard(GIVEN);
    expect(learned).toEqual([{ world: 'dsl', roomId: 'r1', at: 1234 }]);
  });

  it('records each quest given, a line that arrives in pieces once', async () => {
    arrive(located('r1'));
    await heard(GIVEN.slice(0, 40));
    expect(learned).toEqual([]);
    await heard(GIVEN.slice(40));
    time += SAME_GIVING_MS;
    await heard(GIVEN);
    expect(learned.map((l) => l.roomId)).toEqual(['r1', 'r1']);
  });

  it('learns the room of an Elite quest, which names no place: the stolen-item speech alone is a giving', async () => {
    arrive(located('r1'));
    await heard(ELITE_GIVEN);
    expect(learned).toEqual([{ world: 'dsl', roomId: 'r1', at: 1234 }]);
  });

  it('counts a quest once when it is spoken in two lines, and again for the next quest', async () => {
    arrive(located('r1'));
    await heard(STOLEN_GIVEN);
    time += 400;
    await heard(GIVEN);
    expect(learned.map((l) => l.roomId)).toEqual(['r1']);
    time += SAME_GIVING_MS;
    await heard(STOLEN_GIVEN);
    expect(learned.map((l) => l.roomId)).toEqual(['r1', 'r1']);
  });

  it('counts a giving in another room at once, even a moment after the last one', async () => {
    arrive(located('r1'));
    await heard(ELITE_GIVEN);
    time += 400;
    arrive(located('r2'));
    await heard(ELITE_GIVEN);
    expect(learned.map((l) => l.roomId)).toEqual(['r1', 'r2']);
  });

  it('records nothing from a place the locator is not sure of, none, or an unplaced player (E1, MAPID-02)', async () => {
    await heard(GIVEN);
    arrive(located('r1', false));
    await heard(GIVEN);
    arrive({ status: 'unmapped' } as Location);
    await heard(GIVEN);
    expect(learned).toEqual([]);
  });

  it('forgets a sure room once the player is no longer placed, and follows the player to the next one', async () => {
    arrive(located('r1'));
    arrive({ status: 'unmapped' } as Location);
    await heard(GIVEN);
    expect(learned).toEqual([]);
    arrive(located('r2'));
    await heard(GIVEN);
    expect(learned.map((l) => l.roomId)).toEqual(['r2']);
  });

  it('ignores the speakerless status line, another player, other talk and script output', async () => {
    arrive(located('r1'));
    await heard('Look in the general vicinity of Algoron for A Hallway!\r\n');
    await heard("Bob says 'Look in the general vicinity of Algoron for A Hallway!'\r\n");
    await heard("The Royal Taskmaster of Verminasia says 'Come back soon.'\r\n");
    await heard(GIVEN, { fromUserScript: true });
    await heard(undefined as unknown as string);
    expect(learned).toEqual([]);
  });

  it('records nothing when the room was seen in another world', async () => {
    arrive(located('r1'));
    world = 'other';
    await heard(GIVEN);
    expect(learned).toEqual([]);
    world = 'dsl';
    await heard(GIVEN);
    expect(learned.map((l) => l.roomId)).toEqual(['r1']);
  });

  it('forgets the room and half a line when the connection closes', async () => {
    const stopGate = startSessionGate();
    DispatchEvent('game:remote-server:open', { host: 'test', port: 1 });
    arrive(located('r1'));
    DispatchEvent('shatteredarchive:raw-data', { text: "The Royal Taskmaster of Verminasia says 'Look in" });
    DispatchEvent('game:remote-server:close', { host: 'test', port: 1 });
    await heard(" the general vicinity of Algoron for A Hallway!'\r\n");
    await heard(GIVEN);
    expect(learned).toEqual([]);
    stopGate();
  });

  it('keeps listening when a write fails, and stops listening when released', async () => {
    store.learn.mockRejectedValueOnce(new Error('disk full'));
    arrive(located('r1'));
    await heard(GIVEN);
    time += SAME_GIVING_MS;
    await heard(GIVEN);
    expect(store.learn).toHaveBeenCalledTimes(2);
    release();
    await heard(GIVEN);
    expect(store.learn).toHaveBeenCalledTimes(2);
  });

  it('uses the real clock when none is given, and sends nothing to the game', async () => {
    release();
    const sent: unknown[] = [];
    const stopSpy = ListenEvent('shatteredarchive:send-command', (payload) => void sent.push(payload), {
      key: 'test::givers-send',
    });
    let place: ((location: Location) => void) | undefined;
    const own = createQuestGiverLearner({
      store,
      position: {
        onPlaced: (listener) => {
          place = (location) => listener(location, undefined);
          return () => undefined;
        },
      },
      world: () => 'dsl',
    });
    const stop = own.bind();
    place?.(located('r7'));
    DispatchEvent('shatteredarchive:raw-data', { text: GIVEN });
    await own.whenSettled();
    stop();
    stopSpy();
    expect(store.learn).toHaveBeenCalledTimes(1);
    const [, roomId, at] = store.learn.mock.calls[0];
    expect(roomId).toBe('r7');
    expect(Math.abs(at - Date.now())).toBeLessThan(60_000);
    expect(sent).toEqual([]);
  });
});
