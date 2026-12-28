// The route options: every switch writes its choice at once, kingdoms are only the ones on the map, and what the site cannot say is said, not hidden.
import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { AgentArea, ApiResult, AreaMapLink, WorldMapApi } from '../features/worldmap/api';
import { DEFAULT_ROUTE_SETTINGS, type RouteSettings } from '../features/worldmap/route/routeSettings';
import MapRouteSettings from './MapRouteSettings';
import type { GateRecord } from '../features/worldmap/route/gateRecords';
import type { Tale } from '../features/worldmap/route/mappedTales';

const links: AreaMapLink[] = [
  { areaId: 'k1', mapAreaId: 'm-karth', mapAreaName: 'Karth' },
  { areaId: 'k2', mapAreaId: 'm-ael', mapAreaName: 'Aelmoor' },
  { areaId: 'd1', mapAreaId: 'm-pit' },
];
const agent: AgentArea[] = [
  { id: 'k1', name: 'Kingdom of Karth', flags: ['IsKingdom'], gateposts: [] },
  { id: 'k2', name: 'Kingdom of Aelmoor', flags: ['IsKingdom'], gateposts: [] },
  { id: 'k3', name: 'Kingdom of Nowhere', flags: ['IsKingdom'], gateposts: [] },
  { id: 'd1', name: 'The Pit', flags: ['IsDangerous'], gateposts: [] },
];
const HTTP_404 = { ok: false, error: { kind: 'http', status: 404, message: 'none' } } as const;

function fakeApi(
  parts: {
    agent?: ApiResult<{ total: number; areas: AgentArea[] }>;
    links?: ApiResult<AreaMapLink[]>;
    none?: boolean;
  } = {},
) {
  if (parts.none) return {} as WorldMapApi;
  return {
    getAreaMeta: jest.fn(async () => parts.agent ?? { ok: true, value: { total: agent.length, areas: agent } }),
    getAreaLinks: jest.fn(async () => parts.links ?? { ok: true, value: links }),
  } as unknown as WorldMapApi;
}

const base: RouteSettings = { ...DEFAULT_ROUTE_SETTINGS, avoidKingdoms: [] };
const onChange = jest.fn();
const onReset = jest.fn();
async function open(api: WorldMapApi = fakeApi(), settings: RouteSettings = base) {
  const view = render(<MapRouteSettings api={api} settings={settings} onChange={onChange} onReset={onReset} />);
  await act(async () => undefined);
  return view;
}
const box = (name: string | RegExp) => screen.getByRole('checkbox', { name });

beforeEach(() => jest.clearAllMocks());

describe('MapRouteSettings', () => {
  it('shows the options as they are now, mazes on by default', async () => {
    await open();
    expect(box('Go round mazes')).toBeChecked();
    for (const name of [
      'Go round water',
      'Go round the ocean',
      'Go round the air',
      'Go round dangerous areas',
      'Go through locked doors',
      'Guide me for quests',
    ]) {
      expect(box(name)).not.toBeChecked();
    }
  });

  it.each([
    ['Go round water', { avoidWater: true }],
    ['Go round the ocean', { avoidOceans: true }],
    ['Go round the air', { avoidAir: true }],
    ['Go round mazes', { avoidMazes: false }],
    ['Go round dangerous areas', { avoidDangerous: true }],
    ['Go through locked doors', { allowLocked: true }],
    ['Guide me for quests', { guideQuests: true }],
  ])('writes %s at once', async (name, patch) => {
    await open();
    fireEvent.click(box(name));
    expect(onChange).toHaveBeenCalledWith(patch);
  });

  it('offers the map warm-up on, and the metered one off and only while the warm-up is on', async () => {
    await open();
    expect(box('Load the whole map in the background')).toBeChecked();
    expect(box('Also on a metered connection')).not.toBeChecked();
    fireEvent.click(box('Load the whole map in the background'));
    expect(onChange).toHaveBeenCalledWith({ warmMap: false });
    fireEvent.click(box('Also on a metered connection'));
    expect(onChange).toHaveBeenCalledWith({ warmMapMetered: true });
  });

  describe('sharing what the map gets wrong', () => {
    const flag = globalThis as unknown as { __COPILOT_LOCAL__?: boolean };
    const original = flag.__COPILOT_LOCAL__;
    afterEach(() => {
      flag.__COPILOT_LOCAL__ = original;
    });

    it('is not offered at all in a build that is not local', async () => {
      flag.__COPILOT_LOCAL__ = false;
      await open();
      expect(screen.queryByRole('checkbox', { name: 'Share exits the map gets wrong' })).not.toBeInTheDocument();
      expect(screen.queryByRole('checkbox', { name: 'Share rooms the map does not know' })).not.toBeInTheDocument();
    });

    it('is offered in a local build, off, and each switch changes only its own setting', async () => {
      flag.__COPILOT_LOCAL__ = true;
      await open();
      expect(box('Share exits the map gets wrong')).not.toBeChecked();
      expect(box('Share rooms the map does not know')).not.toBeChecked();
      fireEvent.click(box('Share exits the map gets wrong'));
      expect(onChange).toHaveBeenCalledWith({ shareMapExits: true });
      fireEvent.click(box('Share rooms the map does not know'));
      expect(onChange).toHaveBeenCalledWith({ shareUnknownRooms: true });
    });

    it('shows a switch as on when the player has it on', async () => {
      flag.__COPILOT_LOCAL__ = true;
      await open(fakeApi(), { ...base, shareMapExits: true });
      expect(box('Share exits the map gets wrong')).toBeChecked();
      expect(box('Share rooms the map does not know')).not.toBeChecked();
    });
  });

  it('cannot allow the metered warm-up while the warm-up is off', async () => {
    await open(fakeApi(), { ...base, warmMap: false });
    expect(box('Load the whole map in the background')).not.toBeChecked();
    expect(box('Also on a metered connection')).toBeDisabled();
  });

  it('shows quest guidance as on when it is, can turn it off, and says it does not walk', async () => {
    await open(fakeApi(), { ...base, guideQuests: true });
    expect(box('Guide me for quests')).toBeChecked();
    expect(screen.getByText(/It does not walk/)).toBeInTheDocument();
    fireEvent.click(box('Guide me for quests'));
    expect(onChange).toHaveBeenCalledWith({ guideQuests: false });
  });

  it('lists only the kingdoms that are on the map, by their map names, and says how many cannot be avoided', async () => {
    await open();
    expect(screen.getAllByRole('checkbox').map((c) => c.closest('label')?.textContent)).toEqual(
      expect.arrayContaining(['Karth', 'Aelmoor']),
    );
    expect(screen.queryByRole('checkbox', { name: 'Kingdom of Nowhere' })).not.toBeInTheDocument();
    expect(screen.getByText('1 other kingdom is not on the map, so it cannot be avoided.')).toBeInTheDocument();
  });

  it('adds a kingdom to the list and takes one off, keeping the others', async () => {
    await open(fakeApi(), { ...base, avoidKingdoms: ['m-karth'] });
    expect(box('Karth')).toBeChecked();
    fireEvent.click(box('Aelmoor'));
    expect(onChange).toHaveBeenLastCalledWith({ avoidKingdoms: ['m-karth', 'm-ael'] });
    fireEvent.click(box('Karth'));
    expect(onChange).toHaveBeenLastCalledWith({ avoidKingdoms: [] });
  });

  it('counts several kingdoms that are not on the map, and says nothing when all are', async () => {
    const many = agent.concat({ id: 'k4', name: 'Kingdom of Elsewhere', flags: ['IsKingdom'], gateposts: [] });
    const first = await open(fakeApi({ agent: { ok: true, value: { total: many.length, areas: many } } }));
    expect(screen.getByText('2 other kingdoms are not on the map, so they cannot be avoided.')).toBeInTheDocument();
    first.unmount();
    await open(fakeApi({ agent: { ok: true, value: { total: 3, areas: agent.slice(0, 2) } } }));
    expect(screen.queryByText(/not on the map, so/)).not.toBeInTheDocument();
  });

  it('says it is reading the kingdoms, and keeps the kingdom and dangerous options off until it has', async () => {
    let release: (value: ApiResult<{ total: number; areas: AgentArea[] }>) => void = () => undefined;
    const api = {
      getAreaMeta: jest.fn(() => new Promise((resolve) => (release = resolve))),
      getAreaLinks: jest.fn(async () => ({ ok: true, value: links })),
    } as unknown as WorldMapApi;
    render(<MapRouteSettings api={api} settings={base} onChange={onChange} onReset={onReset} />);
    expect(screen.getByText(/Reading the site’s list of kingdoms/)).toBeInTheDocument();
    expect(box('Go round dangerous areas')).toBeDisabled();
    expect(screen.getByRole('group', { name: 'Go round these kingdoms' })).toBeDisabled();
    await act(async () => release({ ok: true, value: { total: agent.length, areas: agent } }));
    expect(box('Go round dangerous areas')).toBeEnabled();
    expect(screen.getByText('Karth')).toBeInTheDocument();
  });

  it.each([
    ['a site without the agent routes', { agent: HTTP_404 }],
    ['a site without the area links', { links: HTTP_404 }],
    ['a client without either call', { none: true }],
  ])(
    'says plainly that kingdoms and dangerous areas cannot be used with %s, and disables both',
    async (_name, parts) => {
      await open(fakeApi(parts));
      expect(screen.getByRole('note')).toHaveTextContent(/does not say which areas are kingdoms or dangerous/);
      expect(box('Go round dangerous areas')).toBeDisabled();
      expect(screen.getByRole('group', { name: 'Go round these kingdoms' })).toBeDisabled();
      // the other options still work
      expect(box('Go round water')).toBeEnabled();
    },
  );

  it('says it could not read the site’s list when the site fails, and keeps the other options', async () => {
    await open(fakeApi({ agent: { ok: false, error: { kind: 'offline' } } }));
    expect(screen.getByRole('note')).toHaveTextContent(/could not be read/);
    expect(box('Go round dangerous areas')).toBeDisabled();
    expect(box('Go round the air')).toBeEnabled();
  });

  it('does not show an answer that arrives after the screen has gone', async () => {
    let release: (value: ApiResult<{ total: number; areas: AgentArea[] }>) => void = () => undefined;
    const api = {
      getAreaMeta: jest.fn(() => new Promise((resolve) => (release = resolve))),
      getAreaLinks: jest.fn(async () => ({ ok: true, value: links })),
    } as unknown as WorldMapApi;
    const view = render(<MapRouteSettings api={api} settings={base} onChange={onChange} onReset={onReset} />);
    view.unmount();
    await act(async () => release({ ok: true, value: { total: 1, areas: agent } }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('puts the defaults back', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Use the defaults' }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});

describe('MapRouteSettings: tales', () => {
  const step = { label: 'Go', areaName: 'Karth' };
  const tales: Tale[] = [
    { id: 'inn', title: 'The Innkeeper', place: 'Karth', status: 'mapped', steps: [step, step] },
    { id: 'cave', title: 'The Cave', status: 'partial', steps: [step] },
    { id: 'hell', title: 'The Unfiled Soul', place: 'Hell', status: 'not-mapped', steps: [] },
  ];
  const withTales = async (list: Tale[], followed: string | null = null, over: Partial<RouteSettings> = {}) => {
    const follow = jest.fn();
    render(
      <MapRouteSettings
        api={fakeApi()}
        settings={{ ...base, ...over }}
        onChange={onChange}
        onReset={onReset}
        tales={{ list, followed, follow }}
      />,
    );
    await act(async () => undefined);
    return follow;
  };
  const rows = () => within(screen.getByRole('list', { name: 'Mapped tales' })).getAllByRole('listitem');

  it('lists the mapped tales with their step counts, counts the rest, and follows the one chosen', async () => {
    const follow = await withTales(tales);
    expect(rows().map((li) => li.textContent)).toEqual([
      'The Innkeeper (Karth)2 stepsFollow',
      'The Cave1 step, partly mappedFollow',
    ]);
    expect(screen.getByText('1 tale is not mapped yet.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Follow The Cave' }));
    expect(follow).toHaveBeenCalledWith('cave');
  });

  it('offers to show the way again for the tale being followed', async () => {
    const follow = await withTales(tales, 'inn');
    fireEvent.click(screen.getByRole('button', { name: 'Show the way for The Innkeeper' }));
    expect(follow).toHaveBeenCalledWith('inn');
  });

  it('writes the go-on-by-itself option, off by default', async () => {
    await withTales(tales);
    const option = box('Go on to the next tale step when I arrive');
    expect(option).not.toBeChecked();
    fireEvent.click(option);
    expect(onChange).toHaveBeenCalledWith({ guideTales: true });
  });

  it('shows the option as on when it is', async () => {
    await withTales(tales, null, { guideTales: true });
    expect(box('Go on to the next tale step when I arrive')).toBeChecked();
  });

  it('only counts them while none is mapped', async () => {
    await withTales([tales[2], { ...tales[2], id: 'two' }]);
    expect(screen.getByText('2 tales are not mapped yet.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Mapped tales' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /next tale step/ })).not.toBeInTheDocument();
  });

  it('counts nothing when every tale is mapped', async () => {
    await withTales([tales[0]]);
    expect(screen.queryByText(/not mapped yet/)).not.toBeInTheDocument();
  });
});

describe('MapRouteSettings: gateposts used', () => {
  const records: GateRecord[] = [
    {
      spell: 'gate',
      command: 'cast gate keeper',
      gatepostName: 'tower keeper',
      recommendedLevel: 18,
      areaId: 'm-karth',
      landingRoomIds: ['k'],
      at: 1,
    },
    {
      spell: 'gate',
      command: 'cast gate rat',
      gatepostName: 'tower rat',
      areaId: 'm-gone',
      landingRoomIds: ['r'],
      at: 1,
    },
    {
      spell: 'nexus',
      command: 'cast nexus witch',
      enter: 'enter portal',
      gatepostName: 'bog witch',
      recommendedLevel: 2,
      areaId: 'm-ael',
      landingRoomIds: ['w'],
      at: 1,
    },
  ];
  const names = {
    ok: true,
    value: {
      areas: [
        { id: 'm-karth', name: 'Karth' },
        { id: 'm-ael', name: 'Aelmoor' },
      ],
    },
  };
  const withGates = async (list: GateRecord[], index: unknown = names, over: Partial<RouteSettings> = {}) => {
    const forget = jest.fn();
    const api = { ...fakeApi(), getIndex: jest.fn(async () => index) } as unknown as WorldMapApi;
    render(
      <MapRouteSettings
        api={api}
        settings={{ ...base, ...over }}
        onChange={onChange}
        onReset={onReset}
        gates={{ records: list, forget }}
      />,
    );
    await act(async () => undefined);
    return { forget, api };
  };
  const rows = () => within(screen.getByRole('list', { name: 'Gateposts I have used' })).getAllByRole('listitem');

  it('lists each with its area and what limits it, and forgets the one chosen', async () => {
    const { forget } = await withGates(records);
    expect(rows().map((li) => li.textContent)).toEqual([
      'gate tower keeperKarth · same continent, level 15 or higherForget',
      'gate tower ratsame continentForget',
      'nexus bog witchAelmoorForget',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Forget nexus bog witch' }));
    expect(forget).toHaveBeenCalledWith(records[2]);
  });

  it('never says a level below one', async () => {
    await withGates([{ ...records[0], recommendedLevel: 2 }]);
    expect(rows()[0]).toHaveTextContent('level 1 or higher');
  });

  it('uses them by default and can be told not to', async () => {
    await withGates(records);
    expect(box('Use them as shortcuts')).toBeChecked();
    fireEvent.click(box('Use them as shortcuts'));
    expect(onChange).toHaveBeenCalledWith({ shortcuts: false });
  });

  it('says how one is learned while there is none, without reading the map', async () => {
    const { api } = await withGates([], names, { shortcuts: false });
    expect(screen.queryByRole('list', { name: 'Gateposts I have used' })).not.toBeInTheDocument();
    expect(screen.getByText(/is learned when you cast gate, portal or nexus/)).toBeInTheDocument();
    expect(box('Use them as shortcuts')).not.toBeChecked();
    expect(api.getIndex).not.toHaveBeenCalled();
  });

  it('lists them without area names when the map cannot be read', async () => {
    await withGates([records[2]], { ok: false, error: { kind: 'offline' } });
    expect(rows()[0].textContent).toBe('nexus bog witchForget');
  });
});
