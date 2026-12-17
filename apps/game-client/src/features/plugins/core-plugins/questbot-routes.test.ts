import {
  applyAreaOverrides,
  applyHallOverrides,
  areaRoomRouteId,
  areaStartRouteId,
  buildRouteCatalog,
  hallRouteId,
  parseRouteId,
} from './questbot-routes';

const AREAS = {
  'gahboom hill': { start_to_area: ['n', 'e'], walk_paths: { 'philosophy guild': ['w'], 'a cave, deep': ['d', 'd'] } },
  'ghost lake': { start_to_area: [], walk_paths: { 'a deep crevice': ['d'] } },
};

describe('route ids', () => {
  it.each([
    [hallRouteId('shadow', 'quest_master'), { kind: 'hall', home: 'shadow', key: 'quest_master' }],
    [areaStartRouteId('gahboom hill'), { kind: 'area-start', area: 'gahboom hill' }],
    [
      areaRoomRouteId('gahboom hill', 'a cave, deep'),
      { kind: 'area-room', area: 'gahboom hill', room: 'a cave, deep' },
    ],
  ])('%s reads back as what it names', (id, parsed) => {
    expect(parseRouteId(id)).toEqual(parsed);
  });

  it.each(['', 'nocolon', ':key', 'home:', 'area:', 'area:x', 'area::start', 'area:x:room:'])(
    '"%s" is not a route id',
    (id) => {
      expect(parseRouteId(id)).toBeNull();
    },
  );
});

describe('applyHallOverrides', () => {
  const paths = { quest_master: ['s'], gem_merchant: [] as string[] };

  it('replaces only the overridden routes of the hall, copying the commands', () => {
    const o = { 'shadow:quest_master': ['s', 'open south'] };
    const out = applyHallOverrides('shadow', paths, o);
    expect(out).toEqual({ quest_master: ['s', 'open south'], gem_merchant: [] });
    expect(out.quest_master).not.toBe(o['shadow:quest_master']);
    expect(paths.quest_master).toEqual(['s']);
  });

  it('lets an override make an empty route non-empty and a non-empty one empty', () => {
    expect(applyHallOverrides('shadow', paths, { 'shadow:gem_merchant': ['e', 'buy blue'] }).gem_merchant).toEqual([
      'e',
      'buy blue',
    ]);
    expect(applyHallOverrides('shadow', paths, { 'shadow:quest_master': [] }).quest_master).toEqual([]);
  });

  it("ignores another hall's overrides, an unknown route, and area overrides; with none it returns the paths as they are", () => {
    const o = { 'wargar:quest_master': ['x'], 'shadow:nope': ['x'], 'area:gahboom hill:start': ['x'] };
    expect(applyHallOverrides('shadow', paths, o)).toBe(paths);
  });
});

describe('applyAreaOverrides', () => {
  it('replaces the start walk and a room path, leaving everything else alone', () => {
    const out = applyAreaOverrides(AREAS, {
      [areaStartRouteId('gahboom hill')]: ['n', 'n'],
      [areaRoomRouteId('gahboom hill', 'a cave, deep')]: ['d'],
    });
    expect(out['gahboom hill'].start_to_area).toEqual(['n', 'n']);
    expect(out['gahboom hill'].walk_paths).toEqual({ 'philosophy guild': ['w'], 'a cave, deep': ['d'] });
    expect(out['ghost lake']).toBe(AREAS['ghost lake']);
    expect(AREAS['gahboom hill'].start_to_area).toEqual(['n', 'e']);
  });

  it('lets an area with an empty start walk get one', () => {
    expect(applyAreaOverrides(AREAS, { [areaStartRouteId('ghost lake')]: ['e'] })['ghost lake'].start_to_area).toEqual([
      'e',
    ]);
  });

  it('ignores an unknown area, a room the area does not have, a hall route, and an override-less call', () => {
    expect(applyAreaOverrides(AREAS, {})).toBe(AREAS);
    const out = applyAreaOverrides(AREAS, {
      [areaStartRouteId('nowhere')]: ['n'],
      [areaRoomRouteId('gahboom hill', 'no such room')]: ['n'],
      'shadow:quest_master': ['n'],
      'area:broken': ['n'],
    });
    expect(out['gahboom hill']).toBe(AREAS['gahboom hill']);
    expect(Object.keys(out)).toEqual(['gahboom hill', 'ghost lake']);
  });
});

describe('buildRouteCatalog', () => {
  const catalog = buildRouteCatalog(
    { shadow: { label: 'Shadow', paths: { quest_master: ['s'], weird_key: ['n'] } } },
    AREAS,
  );

  it('lists a group per hall and per area, halls first, areas by name', () => {
    expect(catalog.groups).toEqual([
      { id: 'shadow', label: 'Hall: Shadow' },
      { id: 'area:gahboom hill', label: 'Area: Gahboom Hill' },
      { id: 'area:ghost lake', label: 'Area: Ghost Lake' },
    ]);
  });

  it('gives every route its id, group, a readable label (the key when unlabelled) and its default commands', () => {
    const byId = (id: string) => catalog.routes.find((r) => r.id === id);
    expect(byId('shadow:quest_master')).toEqual({
      id: 'shadow:quest_master',
      group: 'shadow',
      label: 'Recall to the quest master',
      default: ['s'],
    });
    expect(byId('shadow:weird_key')?.label).toBe('weird_key');
    expect(byId('area:gahboom hill:start')).toEqual({
      id: 'area:gahboom hill:start',
      group: 'area:gahboom hill',
      label: 'Port to the area',
      default: ['n', 'e'],
    });
    expect(byId('area:gahboom hill:room:a cave, deep')?.default).toEqual(['d', 'd']);
    expect(byId('area:ghost lake:start')?.default).toEqual([]);
  });

  it('copies the defaults, so editing the catalog cannot change the built-in routes', () => {
    catalog.routes.find((r) => r.id === 'area:gahboom hill:start')!.default.push('zzz');
    expect(AREAS['gahboom hill'].start_to_area).toEqual(['n', 'e']);
  });

  it('every id it lists reads back through parseRouteId', () => {
    for (const r of catalog.routes) expect(parseRouteId(r.id)).not.toBeNull();
  });
});
