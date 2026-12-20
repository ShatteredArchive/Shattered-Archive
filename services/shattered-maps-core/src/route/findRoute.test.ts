import type { Direction, Door, LinkState, SubzoneKind } from '../schema.js';
import { findRoute } from './findRoute.js';
import type { RouteEdge, RouteExpansion, RouteGraph, RouteNode } from './graph.js';
import { routeSteps } from './steps.js';

interface Spec {
  area?: string;
  sector?: string;
  kind?: SubzoneKind;
  /** direction -> target, or [target, state, door] */
  exits?: Partial<Record<Direction, string | [string, LinkState?, Door?]>>;
  /** edges a graph builder offers that are not exits (a shortcut where it should not be) */
  extra?: RouteEdge[];
}

function graphOf(table: Record<string, Spec>): RouteGraph & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async expand(id): Promise<RouteExpansion> {
      calls.push(id);
      const spec = table[id];
      if (!spec) return { ok: false, reason: 'unmapped' };
      const edges: RouteEdge[] = Object.entries(spec.exits ?? {}).map(([dir, value]) => {
        const [to, state, door] = Array.isArray(value) ? value : [value as string];
        return {
          to,
          dir: dir as Direction,
          kind: 'exit' as const,
          ...(state ? { state } : {}),
          ...(door ? { door } : {}),
        };
      });
      const node: RouteNode = {
        id,
        areaId: spec.area ?? 'a1',
        edges: [...edges, ...(spec.extra ?? [])],
        ...(spec.sector ? { sector: spec.sector } : {}),
        ...(spec.kind ? { subzoneKind: spec.kind } : {}),
      };
      return { ok: true, node };
    },
  };
}

/** a - b - c - d in a line, and a longer way round a - x - y - z - d */
const lineWithDetour: Record<string, Spec> = {
  a: { exits: { E: 'b', N: 'x' } },
  b: { exits: { E: 'c', W: 'a' } },
  c: { exits: { E: 'd', W: 'b' } },
  d: { exits: { W: 'c' } },
  x: { exits: { E: 'y' } },
  y: { exits: { E: 'z' } },
  z: { exits: { S: 'd' } },
};

const ids = (path: { hops: { to: string }[]; start: string }): string[] => [path.start, ...path.hops.map((h) => h.to)];

describe('findRoute: typed exits', () => {
  const enter = (to: string, extra: Partial<RouteEdge> = {}): RouteEdge => ({ to, dir: null, kind: 'typed', command: 'enter tempest', ...extra });
  /** foothills f - south - beneath b, whose typed exit leads into the air maze i, then one more maze room e */
  const world = (typed: RouteEdge[] = [enter('i')]): Record<string, Spec> => ({
    f: { exits: { S: 'b' } },
    x: { exits: { E: 'f' } },
    b: { exits: { N: 'f' }, extra: typed },
    i: { area: 'tempest', kind: 'maze', sector: 'air', exits: { N: 'e' } },
    e: { area: 'tempest', kind: 'maze', sector: 'air' },
  });

  it('crosses a typed exit at one step and sends its command (MAPID-13)', async () => {
    const result = await findRoute(graphOf(world()), ['f'], ['i']);
    expect(result.ok && ids(result.path)).toEqual(['f', 'b', 'i']);
    expect(result.ok && result.cost).toBe(2);
    expect(result.ok && routeSteps(result.path).map((s) => [s.dir, s.command, s.shortcut])).toEqual([
      ['S', 's', null],
      [null, 'enter tempest', null],
    ]);
  });

  it('uses it only from the room that has it (MAPID-07): a walk that never reaches that room finds no way', async () => {
    const elsewhere = world([]);
    elsewhere.x = { exits: { E: 'f' }, extra: [enter('i')] }; // the typed exit hangs on a room the walk from f never stands in
    expect(await findRoute(graphOf(elsewhere), ['f'], ['i'])).toMatchObject({ ok: false, reason: 'no-route' });
    const from = await findRoute(graphOf(world()), ['x'], ['i']);
    expect(from.ok && ids(from.path)).toEqual(['x', 'f', 'b', 'i']); // a start elsewhere still reaches it by walking
  });

  it('never crosses a typed exit whose target is unknown or in conflict, and counts it as unreliable (MAPID-06)', async () => {
    for (const state of ['unknown-target', 'conflict'] as const) {
      const result = await findRoute(graphOf(world([enter('i', { state })])), ['f'], ['i']);
      expect(result).toMatchObject({ ok: false, reason: 'no-route' });
      expect(result.skips.unreliable).toBe(1);
    }
    const fine = await findRoute(graphOf(world([enter('i', { state: 'confirmed' })])), ['f'], ['i']);
    expect(fine.ok).toBe(true);
  });

  it('costs one like an exit, so it wins over a longer walk and loses to a shorter one', async () => {
    const long = world();
    long.f = { exits: { S: 'b', E: 'p1' } };
    long.p1 = { exits: { E: 'p2' } };
    long.p2 = { exits: { E: 'p3' } };
    long.p3 = { exits: { E: 'i' } };
    const typedWins = await findRoute(graphOf(long), ['f'], ['i']);
    expect(typedWins.ok && ids(typedWins.path)).toEqual(['f', 'b', 'i']);
    long.f = { exits: { S: 'b', E: 'i' } };
    const walkWins = await findRoute(graphOf(long), ['f'], ['i']);
    expect(walkWins.ok && ids(walkWins.path)).toEqual(['f', 'i']);
  });

  it('judges the room it arrives in by the avoid rules like an exit: a goal deeper in an avoided maze is blocked, the first room is not (E16)', async () => {
    const rules = { avoidSubzoneKinds: ['maze' as const], avoidSectors: ['air'] };
    const deeper = await findRoute(graphOf(world()), ['f'], ['e'], rules);
    expect(deeper).toMatchObject({ ok: false, reason: 'no-route' });
    expect(deeper.skips.sector).toBe(1); // the room entered is air, so the sector rule is the one that matched
    // the goal is judged before the rules, so the room a typed exit lands in is reachable when it is the goal itself
    const first = await findRoute(graphOf(world()), ['f'], ['i'], rules);
    expect(first.ok && ids(first.path)).toEqual(['f', 'b', 'i']);
    // the goal's area exempts only the area rule: the maze and air rules still apply in it
    const sameArea = await findRoute(graphOf(world()), ['f'], ['e'], { ...rules, goalAreas: ['tempest'] });
    expect(sameArea).toMatchObject({ ok: false, reason: 'no-route' });
    // with the rules lifted (the player allowed mazes and air) the way is found
    const lifted = await findRoute(graphOf(world()), ['f'], ['e'], {});
    expect(lifted.ok && ids(lifted.path)).toEqual(['f', 'b', 'i', 'e']);
  });
});

describe('findRoute', () => {
  it('finds the cheapest of two paths', async () => {
    const result = await findRoute(graphOf(lineWithDetour), ['a'], ['d']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(ids(result.path)).toEqual(['a', 'b', 'c', 'd']);
    expect(result.cost).toBe(3);
    expect(result.path.goal).toBe('d');
  });

  it('is already there when a start is a goal', async () => {
    const result = await findRoute(graphOf(lineWithDetour), ['a', 'b'], ['b']);
    expect(result).toMatchObject({ ok: true, cost: 0, expanded: 0, path: { start: 'b', goal: 'b', hops: [] } });
  });

  it('picks the nearest of several starts and several goals', async () => {
    const graph = graphOf({
      a: { exits: { E: 'b' } },
      b: { exits: { E: 'c' } },
      c: { exits: { E: 'd' } },
      d: { exits: { E: 'e' } },
      e: {},
    });
    const result = await findRoute(graph, ['a', 'c'], ['e', 'd']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.path.start).toBe('c');
    expect(result.path.goal).toBe('d');
    expect(result.cost).toBe(1);
  });

  it('settles equal costs in the order found, so the answer is the same every time', async () => {
    const square: Record<string, Spec> = {
      s: { exits: { E: 'p', S: 'q' } },
      p: { exits: { S: 'g' } },
      q: { exits: { E: 'g' } },
      g: {},
    };
    const first = await findRoute(graphOf(square), ['s'], ['g']);
    const second = await findRoute(graphOf(square), ['s'], ['g']);
    expect(first).toEqual(second);
    expect(first.ok && ids(first.path)).toEqual(['s', 'p', 'g']);
  });

  describe('avoid rules', () => {
    const lake: Record<string, Spec> = {
      a: { exits: { E: 'w1', N: 'n1' } },
      w1: { sector: 'swim', exits: { E: 'w2' } },
      w2: { sector: 'swim', exits: { E: 'g' } },
      n1: { exits: { E: 'n2' } },
      n2: { exits: { E: 'n3' } },
      n3: { exits: { S: 'g' } },
      g: {},
    };

    it('goes round a water room when water is avoided', async () => {
      const wet = await findRoute(graphOf(lake), ['a'], ['g']);
      const dry = await findRoute(graphOf(lake), ['a'], ['g'], { avoidSectors: ['swim'] });
      expect(wet.ok && wet.cost).toBe(3);
      expect(dry.ok && ids(dry.path)).toEqual(['a', 'n1', 'n2', 'n3', 'g']);
      expect(dry.ok && dry.skips.sector).toBe(1);
    });

    it('says there is no route when avoiding leaves no way round, and counts what it skipped', async () => {
      const graph = graphOf({
        a: { exits: { E: 'w1' } },
        w1: { sector: 'ocean', exits: { E: 'g' } },
        g: {},
      });
      const result = await findRoute(graph, ['a'], ['g'], { avoidSectors: ['ocean'] });
      expect(result).toMatchObject({ ok: false, reason: 'no-route' });
      expect(result.skips.sector).toBe(1);
    });

    it('keeps the start working when it stands in an avoided area, sector or maze', async () => {
      const graph = graphOf({
        a: { area: 'kingdom', sector: 'swim', kind: 'maze', exits: { E: 'b' } },
        b: { area: 'kingdom', sector: 'swim', kind: 'maze', exits: { E: 'g' } },
        g: { area: 'plain' },
      });
      const result = await findRoute(graph, ['a'], ['g'], {
        avoidAreas: ['kingdom'],
        avoidSectors: ['swim'],
        avoidSubzoneKinds: ['maze'],
      });
      expect(result.ok && ids(result.path)).toEqual(['a', 'b', 'g']);
    });

    it('does not avoid the area of the goal, and avoids other rooms of an avoided area', async () => {
      const graph = graphOf({
        a: { exits: { E: 'k1', N: 'n1' } },
        k1: { area: 'kingdom', exits: { E: 'k2' } },
        k2: { area: 'kingdom', exits: { E: 'g' } },
        n1: { exits: { E: 'n2' } },
        n2: { exits: { E: 'g' } },
        g: { area: 'plain' },
      });
      const around = await findRoute(graph, ['a'], ['g'], { avoidAreas: ['kingdom'] });
      expect(around.ok && ids(around.path)).toEqual(['a', 'n1', 'n2', 'g']);
      const into = await findRoute(
        graphOf({ ...lineWithDetour, d: { area: 'kingdom', exits: { W: 'c' } } }),
        ['a'],
        ['d'],
        {
          avoidAreas: ['kingdom'],
          goalAreas: ['kingdom'],
        },
      );
      expect(into.ok && ids(into.path)).toEqual(['a', 'b', 'c', 'd']);
    });

    it('reaches a goal inside a maze with the goal as the only maze room, and skips a maze on the way', async () => {
      const graph = graphOf({
        a: { exits: { E: 'm1', N: 'n1' } },
        m1: { kind: 'maze', exits: { E: 'g' } },
        n1: { exits: { E: 'n2' } },
        n2: { exits: { E: 'g' } },
        g: { kind: 'maze' },
      });
      const result = await findRoute(graph, ['a'], ['g'], { avoidSubzoneKinds: ['maze'] });
      expect(result.ok && ids(result.path)).toEqual(['a', 'n1', 'n2', 'g']);
      expect(result.skips.subzone).toBe(1);
    });

    it('treats an unknown sector and an unknown subzone kind as neutral', async () => {
      const graph = graphOf({ a: { exits: { E: 'b' } }, b: { exits: { E: 'g' } }, g: {} });
      const result = await findRoute(graph, ['a'], ['g'], {
        avoidSectors: ['ocean', 'swim'],
        avoidSubzoneKinds: ['maze', 'teleport', 'loop'],
        avoidAreas: ['nowhere'],
      });
      expect(result.ok && result.cost).toBe(2);
    });
  });

  describe('doors', () => {
    const doors: Record<string, Spec> = {
      a: { exits: { E: ['b', 'confirmed', 'door'], N: 'n1' } },
      b: { exits: { E: 'g' } },
      n1: { exits: { E: 'n2' } },
      n2: { exits: { E: 'n3' } },
      n3: { exits: { S: 'g' } },
      g: {},
    };

    it('charges a door extra and flags the step', async () => {
      const near = await findRoute(graphOf(doors), ['a'], ['g'], { doorCost: 1 });
      expect(near.ok && near.cost).toBe(3);
      expect(near.ok && routeSteps(near.path)[0].door).toBe('door');
      const far = await findRoute(graphOf(doors), ['a'], ['g'], { doorCost: 5 });
      expect(far.ok && ids(far.path)).toEqual(['a', 'n1', 'n2', 'n3', 'g']);
    });

    it('never crosses a locked door unless allowed', async () => {
      const graph = (): RouteGraph => graphOf({ a: { exits: { E: ['g', 'confirmed', 'locked'] } }, g: {} });
      const blocked = await findRoute(graph(), ['a'], ['g']);
      expect(blocked).toMatchObject({ ok: false, reason: 'no-route' });
      expect(blocked.skips.locked).toBe(1);
      const allowed = await findRoute(graph(), ['a'], ['g'], { allowLocked: true });
      expect(allowed.ok && allowed.cost).toBe(4);
    });
  });

  describe('links the map is unsure of (MAPID-06)', () => {
    it('never uses an unknown-target or conflict link on the shortest path, and goes round', async () => {
      const graph = graphOf({
        a: { exits: { E: ['b', 'conflict'], S: ['c', 'unknown-target'], N: 'n1' } },
        b: { exits: { E: 'g' } },
        c: { exits: { E: 'g' } },
        n1: { exits: { E: 'n2' } },
        n2: { exits: { E: 'g' } },
        g: {},
      });
      const result = await findRoute(graph, ['a'], ['g']);
      expect(result.ok && ids(result.path)).toEqual(['a', 'n1', 'n2', 'g']);
      expect(result.skips.unreliable).toBe(2);
    });

    it('reports no route, with the count, when the only way is an unsure link; a candidate link is used', async () => {
      const unsure = graphOf({ a: { exits: { E: ['g', 'conflict'] } }, g: {} });
      const result = await findRoute(unsure, ['a'], ['g']);
      expect(result).toMatchObject({ ok: false, reason: 'no-route' });
      expect(result.skips.unreliable).toBe(1);
      const candidate = await findRoute(graphOf({ a: { exits: { E: ['g', 'candidate'] } }, g: {} }), ['a'], ['g']);
      expect(candidate.ok).toBe(true);
    });
  });

  it('steps up and down', async () => {
    const graph = graphOf({ a: { exits: { U: 'b' } }, b: { exits: { D: 'a', E: 'g' } }, g: {} });
    const result = await findRoute(graph, ['a'], ['g']);
    expect(result.ok && routeSteps(result.path).map((s) => [s.command, s.floorChange])).toEqual([
      ['u', 'up'],
      ['e', null],
    ]);
  });

  describe('shortcuts (MAPID-07)', () => {
    const cast = { spell: 'gate' as const, label: 'cast gate guard', command: 'cast gate guard' };
    const far: Record<string, Spec> = {
      a: { exits: { E: 'b' } },
      b: { exits: { E: 'c' } },
      c: { exits: { E: 'd' } },
      d: { exits: { E: 'e' } },
      e: { exits: { E: 'f' } },
      f: {},
      landing: { exits: { E: 'f' } },
    };

    it('uses a shortcut only as the first step', async () => {
      const result = await findRoute(graphOf(far), ['a'], ['f'], {
        shortcuts: [{ to: 'landing', cost: 2, shortcut: cast }],
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(ids(result.path)).toEqual(['a', 'landing', 'f']);
      const steps = routeSteps(result.path);
      expect(steps[0]).toMatchObject({ dir: null, command: 'cast gate guard', shortcut: cast });
      expect(steps[1].command).toBe('e');
    });

    it('does not offer it from a room along the way, and offers it again when the start moves', async () => {
      const mid = await findRoute(graphOf(far), ['c'], ['f'], {
        shortcuts: [{ to: 'landing', cost: 2, shortcut: cast }],
      });
      // from c the shortcut is offered because c is now a start: the search starts again from the new position
      expect(mid.ok && ids(mid.path)).toEqual(['c', 'landing', 'f']);
      // a graph builder that attaches a shortcut to a middle room is ignored
      const stray: RouteEdge = { to: 'landing', dir: null, kind: 'shortcut', cost: 0, shortcut: cast };
      const withStray = await findRoute(graphOf({ ...far, c: { exits: { E: 'd' }, extra: [stray] } }), ['a'], ['f']);
      expect(withStray.ok && withStray.path.hops.some((h) => h.edge.kind === 'shortcut')).toBe(false);
    });

    it('is not taken when it costs more than walking', async () => {
      const result = await findRoute(graphOf(far), ['a'], ['f'], {
        shortcuts: [{ to: 'landing', cost: 50, shortcut: cast }],
      });
      expect(result.ok && result.path.hops).toHaveLength(5);
    });

    it('may land in a room an avoid rule names, and goes on only through rooms the rules allow', async () => {
      const wet: Record<string, Spec> = {
        a: { exits: { E: 'f' } },
        landing: { area: 'swamp', exits: { E: 'shore' } },
        shore: { exits: { E: 'f' } },
        f: {},
      };
      const options = { avoidAreas: ['swamp'], shortcuts: [{ to: 'landing', cost: 0, shortcut: cast }] };
      const out = await findRoute(graphOf({ ...wet, a: {} }), ['a'], ['f'], options);
      expect(out.ok && ids(out.path)).toEqual(['a', 'landing', 'shore', 'f']);
      // a second room of the avoided area is not crossed
      const deeper = { ...wet, a: {}, shore: { area: 'swamp', exits: { E: 'f' } } } as Record<string, Spec>;
      expect(await findRoute(graphOf(deeper), ['a'], ['f'], options)).toMatchObject({ ok: false, reason: 'no-route' });
      // and walking into the landing room is still judged by the rules
      const walked = { a: { exits: { E: 'landing' } }, landing: wet.landing, shore: wet.shore, f: {} } as Record<
        string,
        Spec
      >;
      expect(await findRoute(graphOf(walked), ['a'], ['f'], { avoidAreas: ['swamp'] })).toMatchObject({ ok: false });
    });
  });

  describe('limits and failures', () => {
    it('gives limit, not no-route, past the expansion cap', async () => {
      const chain: Record<string, Spec> = {};
      for (let i = 0; i < 50; i += 1) chain[`r${i}`] = { exits: { E: `r${i + 1}` } };
      chain.r50 = {};
      const capped = await findRoute(graphOf(chain), ['r0'], ['r50'], { maxExpanded: 10 });
      expect(capped).toMatchObject({ ok: false, reason: 'limit' });
      expect(capped.expanded).toBe(10);
      const enough = await findRoute(graphOf(chain), ['r0'], ['r50'], { maxExpanded: 100 });
      expect(enough.ok).toBe(true);
    });

    it('stays inside the cap on a 25,000-room synthetic graph', async () => {
      const width = 150;
      const rooms = new Map<string, Spec>();
      for (let y = 0; y < 170; y += 1)
        for (let x = 0; x < width; x += 1) {
          const exits: Spec['exits'] = {};
          if (x + 1 < width) exits.E = `${x + 1},${y}`;
          if (x > 0) exits.W = `${x - 1},${y}`;
          if (y + 1 < 170) exits.S = `${x},${y + 1}`;
          if (y > 0) exits.N = `${x},${y - 1}`;
          rooms.set(`${x},${y}`, { exits });
        }
      const graph: RouteGraph = {
        async expand(id) {
          const spec = rooms.get(id) as Spec;
          return {
            ok: true,
            node: {
              id,
              areaId: 'a',
              edges: Object.entries(spec.exits ?? {}).map(([dir, to]) => ({
                to: to as string,
                dir: dir as Direction,
                kind: 'exit' as const,
              })),
            },
          };
        },
      };
      const result = await findRoute(graph, ['0,0'], ['149,169'], { maxExpanded: 30_000 });
      expect(result.ok && result.cost).toBe(149 + 169);
      expect(result.expanded).toBeLessThanOrEqual(30_000);
      const tight = await findRoute(graph, ['0,0'], ['149,169'], { maxExpanded: 500 });
      expect(tight).toMatchObject({ ok: false, reason: 'limit' });
    });

    it('answers start-unmapped when no start is on the map, and still works when one of several is', async () => {
      const graph = graphOf({ a: { exits: { E: 'g' } }, g: {} });
      expect(await findRoute(graph, ['nowhere'], ['g'])).toMatchObject({ ok: false, reason: 'start-unmapped' });
      const result = await findRoute(graph, ['nowhere', 'a'], ['g']);
      expect(result.ok && result.path.start).toBe('a');
    });

    it('does not fail on a room the graph cannot expand mid-search, it is just not crossed', async () => {
      const graph = graphOf({ a: { exits: { E: 'gone', N: 'n' } }, n: { exits: { E: 'g' } }, g: {} });
      const result = await findRoute(graph, ['a'], ['g']);
      expect(result.ok && ids(result.path)).toEqual(['a', 'n', 'g']);
    });

    it('gives error when the graph throws, and aborted when the signal is aborted', async () => {
      const broken: RouteGraph = {
        async expand() {
          throw new Error('boom');
        },
      };
      expect(await findRoute(broken, ['a'], ['g'])).toMatchObject({ ok: false, reason: 'error' });

      const controller = new AbortController();
      controller.abort();
      expect(await findRoute(graphOf(lineWithDetour), ['a'], ['d'], {}, controller.signal)).toMatchObject({
        ok: false,
        reason: 'aborted',
      });

      const later = new AbortController();
      const slow: RouteGraph = {
        async expand(id) {
          if (id === 'b') later.abort();
          return graphOf(lineWithDetour).expand(id);
        },
      };
      expect(await findRoute(slow, ['a'], ['d'], {}, later.signal)).toMatchObject({ ok: false, reason: 'aborted' });
    });

    it('answers a failure the graph reports as error, not as no route', async () => {
      const failing: RouteGraph = {
        async expand(id) {
          return id === 'a'
            ? graphOf({ a: { exits: { E: 'b' } } }).expand('a')
            : { ok: false, reason: 'error', message: 'down' };
        },
      };
      expect(await findRoute(failing, ['a'], ['g'])).toMatchObject({ ok: false, reason: 'error' });
    });

    it('settles a room once when it was found first by a dearer way', async () => {
      const graph = graphOf({
        a: { exits: { E: ['c', 'confirmed', 'door'], N: 'n1' } },
        n1: { exits: { E: 'c' } },
        c: { exits: { E: 'd' } },
        d: { exits: { E: 'g' } },
        g: {},
      });
      const result = await findRoute(graph, ['a'], ['g']);
      expect(result.ok && ids(result.path)).toEqual(['a', 'n1', 'c', 'd', 'g']);
      expect(graph.calls.filter((id) => id === 'c')).toHaveLength(1);
    });

    it('answers aborted when the graph throws because the search was aborted meanwhile', async () => {
      const controller = new AbortController();
      const graph: RouteGraph = {
        async expand() {
          controller.abort();
          throw new Error('aborted');
        },
      };
      expect(await findRoute(graph, ['a'], ['g'], {}, controller.signal)).toMatchObject({
        ok: false,
        reason: 'aborted',
      });
    });

    it('answers limit when the graph reports its own cap, for a start or a room on the way', async () => {
      const capped = (at: string): RouteGraph => {
        const inner = graphOf(lineWithDetour);
        return {
          async expand(id, signal) {
            return id === at ? { ok: false, reason: 'limit' } : inner.expand(id, signal);
          },
        };
      };
      expect(await findRoute(capped('a'), ['a'], ['d'])).toMatchObject({ ok: false, reason: 'limit' });
      expect(await findRoute(capped('c'), ['a'], ['d'])).toMatchObject({ ok: false, reason: 'limit' });
    });

    it('answers error when a start cannot be read', async () => {
      const graph: RouteGraph = { expand: async () => ({ ok: false, reason: 'error' }) };
      expect(await findRoute(graph, ['a'], ['d'])).toMatchObject({ ok: false, reason: 'error' });
    });

    it('never asks for a goal room or a room twice', async () => {
      const graph = graphOf(lineWithDetour);
      await findRoute(graph, ['a'], ['d']);
      expect(graph.calls).not.toContain('d');
      expect(new Set(graph.calls).size).toBe(graph.calls.length);
    });
  });

  describe('goal areas', () => {
    const intoK: Record<string, Spec> = { a: { exits: { E: 'b' } }, b: { exits: { E: 'g' } }, g: { area: 'k', exits: { E: 'h' } }, h: { area: 'k' } };

    it('reads the room it arrives in and nothing past it', async () => {
      const graph = graphOf(intoK);
      expect(await findRoute(graph, ['a'], [], { goalWithin: ['k'] })).toMatchObject({ ok: true, cost: 2, expanded: 3 });
      expect(graph.calls).toEqual(['a', 'b', 'g']);
    });

    it('gives limit when the cap is reached before a room of the area can be read', async () => {
      expect(await findRoute(graphOf(intoK), ['a'], [], { goalWithin: ['k'], maxExpanded: 2 })).toMatchObject({ ok: false, reason: 'limit' });
    });
  });
});
