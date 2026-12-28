// What the site says about an area, joined to the map's own area ids.
import type { AgentArea, AgentGatepost, ApiResult, AreaMapLink, WorldMapApi } from '../api';
import { joinAreaMeta, loadAreaMeta } from './areaMeta';

const signal = new AbortController().signal;

const link = (areaId: string, mapAreaId: string, mapAreaName?: string): AreaMapLink => ({
  areaId,
  mapAreaId,
  ...(mapAreaName ? { mapAreaName } : {}),
});
const area = (id: string, flags: string[] = [], gateposts: AgentGatepost[] = []): AgentArea => ({
  id,
  name: `Name of ${id}`,
  flags,
  gateposts,
});

describe('joinAreaMeta', () => {
  it('lists the kingdoms that have a map area, by the map’s name when it has one, in name order', () => {
    const meta = joinAreaMeta(
      [link('k1', 'zeta-map', 'Zeta Keep'), link('k2', 'alpha-map'), link('p1', 'plain-map')],
      [area('k1', ['IsKingdom']), area('k2', ['IsKingdom']), area('p1', ['IsDangerous'])],
    );
    expect(meta.kingdoms).toEqual([
      { mapAreaId: 'alpha-map', name: 'Name of k2' },
      { mapAreaId: 'zeta-map', name: 'Zeta Keep' },
    ]);
    expect([...meta.dangerous]).toEqual(['plain-map']);
    expect(meta.unmappedKingdoms).toBe(0);
    expect(meta.unmappedAreas).toBe(0);
  });

  it('counts an area with no map area, a kingdom among them, and leaves it out of every list', () => {
    const meta = joinAreaMeta(
      [link('k1', 'k1-map')],
      [
        area('k1', ['IsKingdom']),
        area('k2', ['IsKingdom', 'IsDangerous'], [{ name: 'Lost Gate' }]),
        area('x', ['IsDangerous']),
      ],
    );
    expect(meta.kingdoms).toHaveLength(1);
    expect(meta.unmappedKingdoms).toBe(1);
    expect(meta.unmappedAreas).toBe(2);
    expect(meta.dangerous.size).toBe(0);
    expect(meta.gatepostAreas.size).toBe(0);
  });

  it('reads the flags it knows and ignores the others', () => {
    const meta = joinAreaMeta([link('a', 'a-map')], [area('a', ['IsSomethingElse', 'NoRecall'])]);
    expect(meta.kingdoms).toEqual([]);
    expect(meta.dangerous.size).toBe(0);
  });

  it('keeps the gateposts of an area, a name once, and answers none for an area without', () => {
    const meta = joinAreaMeta(
      [link('a', 'a-map'), link('a-again', 'a-map'), link('b', 'b-map')],
      [
        area('a', [], [{ name: 'Gate One', recommendedLevel: 10 }, { name: 'Gate Two' }]),
        area('a-again', [], [{ name: 'Gate Two', notes: 'second copy' }, { name: 'Gate Three' }]),
        area('b'),
      ],
    );
    expect(meta.gatepostsOf('a-map').map((g) => g.name)).toEqual(['Gate One', 'Gate Two', 'Gate Three']);
    expect(meta.gatepostsOf('a-map')[1]).toEqual({ name: 'Gate Two' }); // the first copy wins
    expect(meta.gatepostsOf('b-map')).toEqual([]);
    expect(meta.gatepostsOf('nowhere')).toEqual([]);
    expect([...meta.gatepostAreas]).toEqual(['a-map']);
  });

  it('keeps the gate sightings of an area by its map area, the first copy winning, and answers none for the rest', () => {
    const seen = { attempts: 3, successes: 2, castSectors: { ocean: 2 }, lastSeenMonth: '2026-11' };
    const meta = joinAreaMeta(
      [link('a', 'a-map'), link('a-again', 'a-map'), link('b', 'b-map')],
      [
        { ...area('a'), gateRules: seen },
        { ...area('a-again'), gateRules: { attempts: 9, successes: 9, castSectors: {} } },
        area('b'),
      ],
    );
    expect(meta.gateRulesOf('a-map')).toEqual(seen);
    expect(meta.gateRulesOf('b-map')).toBeUndefined();
    expect(meta.gateRulesOf('nowhere')).toBeUndefined();
  });

  it('lets the first row of an area id decide which map area it is', () => {
    const meta = joinAreaMeta([link('a', 'first-map'), link('a', 'second-map')], [area('a', ['IsDangerous'])]);
    expect([...meta.dangerous]).toEqual(['first-map']);
  });

  it('lists a map area that two kingdoms share once', () => {
    const meta = joinAreaMeta(
      [link('k1', 'shared'), link('k2', 'shared')],
      [area('k1', ['IsKingdom']), area('k2', ['IsKingdom'])],
    );
    expect(meta.kingdoms).toHaveLength(1);
  });
});

describe('loadAreaMeta', () => {
  const ok = <T>(value: T): ApiResult<T> => ({ ok: true, value });
  const http = (status: number): ApiResult<never> => ({ ok: false, error: { kind: 'http', status, message: 'm' } });
  const fake = (parts: Partial<WorldMapApi>): WorldMapApi => parts as WorldMapApi;

  it('says unavailable, without a request, for a map client built without the two calls', async () => {
    expect(await loadAreaMeta(fake({}), signal)).toEqual({ status: 'unavailable', reason: 'no-agent-api' });
    expect(await loadAreaMeta(fake({ getAreaLinks: async () => ok([]) }), signal)).toEqual({
      status: 'unavailable',
      reason: 'no-agent-api',
    });
  });

  it('joins what both calls answer', async () => {
    const state = await loadAreaMeta(
      fake({
        getAreaMeta: async () => ok({ total: 1, areas: [area('k1', ['IsKingdom'])] }),
        getAreaLinks: async () => ok([link('k1', 'k1-map')]),
      }),
      signal,
    );
    expect(state.status).toBe('ready');
    expect(state.status === 'ready' && state.meta.kingdoms).toEqual([{ mapAreaId: 'k1-map', name: 'Name of k1' }]);
  });

  it.each([
    [
      'the agent areas are not on the site',
      { getAreaMeta: async () => http(404), getAreaLinks: async () => ok([]) },
      'no-agent-api',
    ],
    [
      'the site has no area links',
      { getAreaMeta: async () => ok({ total: 0, areas: [] }), getAreaLinks: async () => http(404) },
      'no-area-links',
    ],
  ] as [string, Partial<WorldMapApi>, 'no-agent-api' | 'no-area-links'][])(
    'says unavailable when %s',
    async (_n, parts, reason) => {
      expect(await loadAreaMeta(fake(parts), signal)).toEqual({ status: 'unavailable', reason });
    },
  );

  it.each([
    ['the agent areas fail', { getAreaMeta: async () => http(500), getAreaLinks: async () => ok([]) }, 500],
    [
      'the area links fail',
      { getAreaMeta: async () => ok({ total: 0, areas: [] }), getAreaLinks: async () => http(503) },
      503,
    ],
  ] as [string, Partial<WorldMapApi>, number][])('is an error, not unavailable, when %s', async (_n, parts, status) => {
    expect(await loadAreaMeta(fake(parts), signal)).toEqual({
      status: 'error',
      error: { kind: 'http', status, message: 'm' },
    });
  });

  it('does not ask for the links when the agent areas failed', async () => {
    const getAreaLinks = jest.fn(async () => ok<AreaMapLink[]>([]));
    await loadAreaMeta(
      fake({ getAreaMeta: async () => ({ ok: false, error: { kind: 'offline' } }), getAreaLinks }),
      signal,
    );
    expect(getAreaLinks).not.toHaveBeenCalled();
  });
});
