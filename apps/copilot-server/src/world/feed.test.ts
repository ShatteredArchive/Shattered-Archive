import type { FeedEvent } from '@shatteredarchive/copilot-core';
import { commandEvent, linesEvent, MemoryWorldIo, roomEvent, viewEvents } from '../testing/worldFixtures';
import { createWorldFeed, playDay, type ViewSink } from './feed';
import type { ApplyContext } from './memory';
import { WorldMemory } from './memory';
import type { Labeler } from './parseRoom';

const T0 = Date.parse('2026-11-05T10:00:00Z');

async function setup(character: string | null = 'Agate-F', label?: Labeler) {
  const io = new MemoryWorldIo();
  const { memory } = await WorldMemory.open({
    io,
    file: '/data/world.json',
    baseline: { minVisits: 5, minDays: 3, minRatio: 0.8, demoteAfterMisses: 3 },
    random: (() => {
      let n = 0;
      return () => ((n += 1) * 0.173) % 1;
    })(),
  });
  const state = { character, refreshed: 0 };
  const feed = createWorldFeed({
    memory,
    character: () => state.character ?? undefined,
    label: label ?? (() => 'unknown'),
    refreshNames: () => (state.refreshed += 1),
  });
  return { memory, feed, state, io };
}

const hall = (at: number, extra: Partial<Parameters<typeof viewEvents>[1]> = {}): FeedEvent[] =>
  viewEvents(at, { title: 'Hall', gmcpExits: ['N'], exitWords: ['north'], ...extra });
const study = (at: number): FeedEvent[] => viewEvents(at, { title: 'Study', gmcpExits: ['S'], exitWords: ['south'] });

describe('createWorldFeed', () => {
  it('stores the room of a view: the text before the room event, with its play day', async () => {
    const { memory, feed } = await setup();
    await feed.handle(hall(T0, { contents: ['     A brass bell.'] }));
    const rooms = memory.candidates().continents[0].areas[0].subzones[0].rooms;
    expect(rooms).toHaveLength(1);
    expect(memory.room(rooms[0].id)).toMatchObject({
      title: 'Hall',
      visits: 1,
      days: 1,
      transient: [{ label: 'A brass bell.', firstSeen: '2026-11-05' }],
    });
    expect(playDay(T0)).toBe('2026-11-05');
  });

  it('keeps the text of a view that arrives in an earlier batch than its room event', async () => {
    const { memory, feed } = await setup();
    const [text, room] = hall(T0, { contents: ['     A brass bell.'] });
    await feed.handle([text]);
    await feed.handle([room]);
    const id = memory.current!.id;
    expect(memory.room(id)!.transient.map((c) => c.label)).toEqual(['A brass bell.']);
  });

  it('follows one movement command into a link, the way back confirms it', async () => {
    const { memory, feed } = await setup();
    await feed.handle(hall(T0));
    await feed.handle([commandEvent(T0 + 1, 'north'), ...study(T0 + 2)]);
    await feed.handle([commandEvent(T0 + 3, 's'), ...hall(T0 + 4)]);
    const id = memory.candidates().continents[0].areas[0].subzones[0].rooms[0].id;
    expect(memory.room(id)!.exits[0]).toMatchObject({
      dir: 'N',
      state: 'confirmed',
      confidence: 0.95,
      toTitle: 'Study',
    });
    expect(memory.stats).toMatchObject({ newRooms: 2, matched: 1, traversals: 2 });
  });

  it('records no link when more than one movement command came before the view (a move failed or rooms were skipped)', async () => {
    const { memory, feed } = await setup();
    await feed.handle(hall(T0));
    await feed.handle([commandEvent(T0 + 1, 'east'), commandEvent(T0 + 2, 'north'), ...study(T0 + 3)]);
    expect(memory.stats.traversals).toBe(0);
    await feed.handle([commandEvent(T0 + 4, 'south'), commandEvent(T0 + 5, 'south'), ...hall(T0 + 6)]);
    expect(memory.stats.traversals).toBe(0);
  });

  it('records no link when the last command was not a movement (a failed move, then a recall)', async () => {
    const { memory, feed } = await setup();
    await feed.handle(hall(T0));
    await feed.handle([commandEvent(T0 + 1, 'north'), commandEvent(T0 + 2, 'recall'), ...study(T0 + 3)]);
    expect(memory.stats.traversals).toBe(0);
    await feed.handle([commandEvent(T0 + 4, 'south'), commandEvent(T0 + 5, 'look'), ...hall(T0 + 6)]);
    expect(memory.stats.traversals).toBe(0);
  });

  it('does not count movement commands from an earlier view against the next one', async () => {
    const { memory, feed } = await setup();
    await feed.handle(hall(T0));
    await feed.handle([commandEvent(T0 + 1, 'north'), ...study(T0 + 2)]);
    await feed.handle([commandEvent(T0 + 3, 'south'), ...hall(T0 + 4)]);
    expect(memory.stats.traversals).toBe(2); // two moves, two single-move views: nothing carried over
  });

  it('ignores vitals and other events, and text from before the last command', async () => {
    const { memory, feed } = await setup();
    await feed.handle([
      linesEvent(T0, 'Hall', '  Stale text.', '', ' [Exits: north  ]', '     A stale thing.'),
      commandEvent(T0 + 1, 'look'),
    ]);
    await feed.handle([
      {
        type: 'vitals',
        at: T0 + 2,
        vitals: { hp: 1, maxHp: 1, mana: 1, maxMana: 1, move: 1, maxMove: 1 },
        inFight: false,
      },
      ...hall(T0 + 3),
    ]);
    const id = memory.current!.id;
    expect(memory.room(id)!.transient).toEqual([]);
  });

  it('a login or a session event ends the session: the next view is not an arrival', async () => {
    const { memory, feed } = await setup();
    await feed.handle(hall(T0));
    await feed.handle([
      commandEvent(T0 + 1, 'north'),
      { type: 'session', at: T0 + 2, state: 'closed' },
      ...study(T0 + 3),
    ]);
    expect(memory.stats.traversals).toBe(0);
    await feed.handle([commandEvent(T0 + 4, 's'), { type: 'login', at: T0 + 5, name: 'ignored' }, ...hall(T0 + 6)]);
    expect(memory.stats.traversals).toBe(0);
    expect(memory.counts.rooms).toBe(2);
  });

  it('a session event forgets the text and commands collected so far', async () => {
    const { memory, feed } = await setup();
    await feed.handle([
      commandEvent(T0, 'north'),
      linesEvent(T0, 'Hall', '  Old.', '', ' [Exits: north  ]', '     A ghost.'),
    ]);
    await feed.handle([{ type: 'session', at: T0 + 1, state: 'connected' }, ...hall(T0 + 2)]);
    expect(memory.room(memory.current!.id)!.transient).toEqual([]);
  });

  it('stores nothing without a registered character, and counts the view as refused', async () => {
    const { memory, feed, state } = await setup(null);
    await feed.handle(hall(T0));
    expect(memory.counts.rooms).toBe(0);
    expect(memory.stats.refused).toBe(1);
    state.character = 'Agate-F';
    await feed.handle(hall(T0 + 1));
    expect(memory.counts.rooms).toBe(1);
  });

  it("uses the character's codename for the session: two characters on one day are two sessions", async () => {
    const { memory, feed, state } = await setup('Agate-F');
    await feed.handle(hall(T0));
    state.character = 'Jade-M';
    await feed.handle([commandEvent(T0 + 1, 'north'), ...study(T0 + 2)]);
    expect(memory.stats.traversals).toBe(0); // the first character's room is not this character's origin
    expect(memory.room(memory.candidates().continents[0].areas[0].subzones[0].rooms[0].id)).toMatchObject({
      visits: 1,
    });
  });

  it('labels contents through the labeler and asks for the names on each room view', async () => {
    const { memory, feed, state } = await setup('Agate-F', (text, placement) =>
      placement === 'object' ? 'item' : 'mob',
    );
    await feed.handle(hall(T0, { contents: ['     A brass bell.', 'A grey rat sniffs about.'] }));
    expect(state.refreshed).toBe(1);
    expect(memory.room(memory.current!.id)!.transient.map((c) => [c.label, c.kind])).toEqual([
      ['A brass bell.', 'item'],
      ['A grey rat sniffs about.', 'mob'],
    ]);
    await feed.handle(study(T0 + 1));
    expect(state.refreshed).toBe(2);
  });

  it('works without a refresh callback', async () => {
    const { memory } = await setup();
    const feed = createWorldFeed({ memory, character: () => 'Agate-F', label: () => 'unknown' });
    await feed.handle(hall(T0));
    expect(memory.counts.rooms).toBe(1);
  });

  it('keeps only a bounded window of events while it waits for a room event', async () => {
    const { memory, feed } = await setup();
    const noise = Array.from({ length: 500 }, (_, i) => linesEvent(T0 + i, `noise ${i}`));
    await feed.handle(noise);
    await feed.handle(hall(T0 + 1000));
    expect(memory.room(memory.current!.id)).toMatchObject({ title: 'Hall', visits: 1 });
  });

  it('counts a room event with no text before it as a view with absent text', async () => {
    const { memory, feed } = await setup();
    await feed.handle([roomEvent(T0, 'Hall', ['N'])]);
    expect(memory.stats).toMatchObject({ views: 1, textAbsent: 1 });
  });

  it('the play day is the UTC date of the event', () => {
    expect(playDay(Date.parse('2026-11-05T23:59:59Z'))).toBe('2026-11-05');
    expect(playDay(Date.parse('2026-11-06T00:00:00Z'))).toBe('2026-11-06');
  });
});

describe('createWorldFeed: where the next views are from', () => {
  it("tells the sink about each connection: the target of a connect, and a close with none, after the memory's session ended", async () => {
    const { feed, memory } = await setup();
    const seen: unknown[] = [];
    const ended = jest.spyOn(memory, 'endSession');
    const withHook = createWorldFeed({
      memory,
      character: () => 'Agate-F',
      label: () => 'unknown',
      onSession: (s) => seen.push([s, ended.mock.calls.length]),
    });
    await withHook.handle([
      { type: 'session', at: T0, state: 'connected', target: 'dsl-mud.org:4000' },
      { type: 'session', at: T0 + 1, state: 'closed', code: 1001 },
      { type: 'session', at: T0 + 2, state: 'connected' },
    ]);
    expect(seen).toEqual([
      [{ state: 'connected', target: 'dsl-mud.org:4000' }, 1],
      [{ state: 'closed' }, 2],
      [{ state: 'connected' }, 3],
    ]);
    await feed.handle([{ type: 'session', at: T0, state: 'connected', target: 'x:1' }]); // a feed with no hook ignores the target
  });
});

describe('createWorldFeed: the steps of a walk', () => {
  function capture() {
    const calls: { title: string; context: ApplyContext }[] = [];
    const sink: ViewSink = {
      apply: async (view, context) => void calls.push({ title: view.title, context }),
      endSession: () => undefined,
      noteRefused: () => undefined,
    };
    const feed = createWorldFeed({ memory: sink, character: () => 'Agate-F', label: () => 'unknown' });
    return { calls, feed };
  }
  const text = (title: string): FeedEvent => linesEvent(0, title, '  A plain room.', '', ' [Exits: east west  ]', '');

  it('gives every movement command since the last room view, each with the text printed after it', async () => {
    const { calls, feed } = capture();
    await feed.handle(hall(T0));
    await feed.handle([
      commandEvent(T0 + 1, 'e'),
      linesEvent(T0 + 1, 'Hall', '  A plain room.', '', ' [Exits: north  ]', ''),
      commandEvent(T0 + 2, 'n'),
      linesEvent(T0 + 2, 'Alas, you cannot go that way.'),
      commandEvent(T0 + 3, 'south'),
      ...study(T0 + 4),
    ]);
    const steps = calls[1].context.steps;
    expect(steps?.map((s) => s.dir)).toEqual(['E', 'N', 'S']);
    expect(steps?.[0].lines).toContain('Hall');
    expect(steps?.[1].lines).toEqual(['Alas, you cannot go that way.']);
    expect(calls[1].context.arrivalDir).toBeUndefined();
  });

  it('gives no steps when a command that could move the character was typed between the views, or the last command was a recall', async () => {
    const { calls, feed } = capture();
    await feed.handle(hall(T0));
    await feed.handle([commandEvent(T0 + 1, 'cast teleport'), commandEvent(T0 + 2, 'n'), ...study(T0 + 3)]);
    await feed.handle([commandEvent(T0 + 4, 'n'), commandEvent(T0 + 5, 'recall'), ...hall(T0 + 6)]);
    expect(calls[1].context.steps).toBeUndefined();
    expect(calls[2].context.steps).toBeUndefined();
  });

  it("keeps looking commands out of a walk: they do not break it and what they print is no room's text", async () => {
    const { calls, feed } = capture();
    await feed.handle(hall(T0));
    await feed.handle([
      commandEvent(T0 + 1, 'scan'),
      linesEvent(T0 + 1, 'You scan the area. Nothing is near.'),
      commandEvent(T0 + 2, 'e'),
      linesEvent(T0 + 2, 'Hall', '  A plain room.', '', ' [Exits: north  ]', ''),
      commandEvent(T0 + 3, 'l'),
      linesEvent(T0 + 3, 'Hall', '  A plain room.', '', ' [Exits: north  ]', ''),
      commandEvent(T0 + 4, 'SAY hello'),
      commandEvent(T0 + 5, 'n'),
      ...study(T0 + 6),
    ]);
    const steps = calls[1].context.steps;
    expect(steps?.map((s) => s.dir)).toEqual(['E', 'N']);
    expect(steps?.[0].lines).toEqual(['Hall', '  A plain room.', '', ' [Exits: north  ]']);
  });

  const room = ['Hall', '  A plain room.', '', ' [Exits: north  ]', ''];

  it("reads a followed move: the leader's own leaving line gives the exit, else the exit every player seen leaving took", async () => {
    const { calls, feed } = capture();
    await feed.handle(hall(T0));
    await feed.handle([
      linesEvent(
        T0 + 1,
        'Brenna floats north.',
        'Aldric floats east.',
        'You follow Aldric.',
        ...room,
        'Brenna floats in.',
      ),
      linesEvent(T0 + 2, '(Red Aura) Corwin floats north.', 'Brenna floats north.', 'You follow Aldric.'),
      ...study(T0 + 3),
    ]);
    const steps = calls[1].context.steps;
    expect(steps?.map((s) => s.dir)).toEqual(['E', 'N']);
    expect(steps?.[0].lines).toEqual(['Hall', '  A plain room.', '', ' [Exits: north  ]']);
    expect(calls[1].context.arrivalDir).toBeUndefined();
  });

  it('gives the exit as the arrival of a single followed move, for a leader seen by a title, an aura or no name at all', async () => {
    const { calls, feed } = capture();
    await feed.handle(hall(T0));
    await feed.handle([
      linesEvent(
        T0 + 1,
        '(Red Aura) Aldric Stormwind, the Warden of the Gate floats down.',
        'You follow Aldric.',
      ),
      ...study(T0 + 2),
    ]);
    await feed.handle([linesEvent(T0 + 3, 'Someone floats west.', 'You follow someone.'), ...hall(T0 + 4)]);
    expect(calls[1].context.arrivalDir).toBe('D');
    expect(calls[2].context.arrivalDir).toBe('W');
  });

  it('does not know the exit of a followed move when no player was seen leaving, the players went different ways, or only a creature left', async () => {
    const { calls, feed } = capture();
    await feed.handle(hall(T0));
    await feed.handle([linesEvent(T0 + 1, 'You follow Aldric.'), ...study(T0 + 2)]);
    await feed.handle([
      linesEvent(T0 + 3, 'Brenna floats north.', 'Corwin floats south.', 'You follow Aldric.'),
      ...hall(T0 + 4),
    ]);
    await feed.handle([
      linesEvent(T0 + 5, 'A torrential undine floats down.', 'You follow Aldric.'),
      ...study(T0 + 6),
    ]);
    for (const call of calls.slice(1)) {
      expect(call.context.steps).toBeUndefined();
      expect(call.context.arrivalDir).toBeUndefined();
    }
  });

  it('keeps a followed walk when the character only looked or cast a harmless spell between the moves, and drops it for a spell that could move them', async () => {
    const { calls, feed } = capture();
    await feed.handle(hall(T0));
    await feed.handle([
      commandEvent(T0 + 1, 'scan'),
      linesEvent(
        T0 + 1,
        'You scan the area. Nothing is near.',
        'Brenna floats north.',
        'You follow Aldric.',
        ...room,
      ),
      commandEvent(T0 + 2, 'c imp'),
      linesEvent(T0 + 2, 'You feel better.', 'Brenna floats east.', 'You follow Aldric.', ...room),
      commandEvent(T0 + 3, 'cast haste'),
      ...study(T0 + 4),
    ]);
    await feed.handle([
      linesEvent(T0 + 5, 'Brenna floats north.', 'You follow Aldric.'),
      commandEvent(T0 + 6, "cast 'word of recall'"),
      ...hall(T0 + 7),
    ]);
    const steps = calls[1].context.steps;
    expect(steps?.map((s) => s.dir)).toEqual(['N', 'E']);
    expect(steps?.[0].lines).toEqual(['Hall', '  A plain room.', '', ' [Exits: north  ]']);
    expect(calls[2].context.steps).toBeUndefined();
  });

  it('keeps the room text of a followed move when the next output starts with the status line', async () => {
    const { calls, feed } = capture();
    const prompt = '<100/100hp 50/50m 80/80mv 1000tnl> [Hall] [N] [3:00pm]';
    await feed.handle(hall(T0));
    await feed.handle([
      linesEvent(T0 + 1, prompt, '', 'Brenna floats east.', 'You follow Aldric.', ...room),
      linesEvent(T0 + 2, prompt, '', 'Brenna floats north.', 'You follow Aldric.'),
      ...study(T0 + 3),
    ]);
    const steps = calls[1].context.steps;
    expect(steps?.map((s) => s.dir)).toEqual(['E', 'N']);
    expect(steps?.[0].lines).toEqual(['Hall', '  A plain room.', '', ' [Exits: north  ]']);
  });

  it('keeps the latest steps only when a very long run of moves comes without a room view', async () => {
    const { calls, feed } = capture();
    const walk: FeedEvent[] = [];
    for (let i = 0; i < 260; i += 1) walk.push(commandEvent(T0 + i, 'n'), text('Hall'));
    await feed.handle([...walk.slice(0, -1), ...study(T0 + 300)]);
    expect(calls[0].context.steps).toHaveLength(200);
  });
});
