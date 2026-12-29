import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { addRoomToLayer, emptyLayer, type MapFile, type MapSubmission } from '@shatteredarchive/shattered-maps-core';
import { memoryKvStore } from '../features/autoleveling/autoleveling-idb';
import { createLayerStore } from '../features/worldmap/mine/layerStore';
import { createPortalStore } from '../features/worldmap/mine/portalStore';
import { buildSubmission, missingRooms, ownSubmittedRooms } from '../features/worldmap/mine/submit';
import { createNamedRouteStore } from '../features/worldmap/route/namedRoutes';
import type { SentSubmission } from '../features/auth/cloudSync';
import SubmitPanel, { SITE_SUBMISSIONS, type SubmissionCloud } from './SubmitPanel';

/** "Send for review": nothing leaves before Send, what is shown is what goes, and what became of it can be read, withdrawn or cleared. */

// siteApi.ts reads import.meta.env, which the jest transform does not support
jest.mock('../features/auth/siteApi', () => ({ siteApiBase: () => 'https://site.test' }));

const world = { id: 'dsl', label: '' };
const place = { continent: 'Isle', area: 'Cove', subzone: 'Sand' };

async function stores() {
  const kv = memoryKvStore();
  const layers = createLayerStore(kv);
  const portals = createPortalStore(kv);
  const routes = createNamedRouteStore(kv);
  const added = await layers.add(world.id, { title: 'The Mill', sector: 'inside', description: 'A quiet mill.', place, exits: { N: 'r-gate', S: null }, source: 'manual', at: '2026-12-28' });
  if (!added.ok) throw new Error(added.reason);
  const mill = added.roomId;
  const portal = await portals.add(world.id, { keyword: 'race', from: 'r-gate', to: mill, fromTitle: 'The Gate', fromAreaId: 'a-fields', toTitle: 'The Mill', toAreaId: 'a-cove', at: '2026-12-28' });
  const route = await routes.add(world.id, { name: 'To the mill', rooms: ['r-gate', mill], waypoints: [], areaIds: ['a-fields'] });
  if (!portal.ok || !route.ok) throw new Error('seed');
  return { layers, portals, routes, mill, portalId: portal.portal.id, routeId: route.route.id };
}

type Fake = SubmissionCloud & { sent: MapSubmission[]; rows: SentSubmission[]; withdrawn: string[] };

function fakeCloud(signedIn = true): Fake {
  const cloud: Fake = {
    sent: [] as MapSubmission[],
    rows: [] as SentSubmission[],
    withdrawn: [] as string[],
    signedIn: () => signedIn,
    send: jest.fn(async (submission: MapSubmission) => {
      cloud.sent.push(submission);
      cloud.rows.push({ id: `s${cloud.rows.length}`, status: 'pending', reason: null, createdAt: '2026-12-28T00:00:00Z', submission });
      return { kind: 'ok' as const, data: { id: 's', status: 'pending' } };
    }),
    list: jest.fn(async () => ({ kind: 'ok' as const, data: { submissions: cloud.rows } })),
    withdraw: jest.fn(async (id: string) => {
      cloud.withdrawn.push(id);
      cloud.rows = cloud.rows.filter((r) => r.id !== id);
      return { kind: 'ok' as const, data: undefined as void };
    }),
  };
  return cloud;
}

const open = async (cloud: SubmissionCloud, seeded?: Awaited<ReturnType<typeof stores>>) => {
  const s = seeded ?? (await stores());
  render(<SubmitPanel layers={s.layers} portals={s.portals} routes={s.routes} world={world} cloud={cloud} onClose={jest.fn()} />);
  await screen.findByRole('checkbox', { name: /The Mill \(Cove\)/ });
  return s;
};
const tickAll = () => screen.getAllByRole('checkbox').forEach((box) => fireEvent.click(box));
const send = () => screen.getByRole('button', { name: 'Send' });

it('sends nothing until Send is pressed, and then exactly what is shown', async () => {
  const cloud = fakeCloud();
  const s = await open(cloud);
  expect((send() as HTMLButtonElement).disabled).toBe(true);
  tickAll();
  const shown = screen.getByRole('region', { name: 'What will be sent' });
  expect(shown.textContent).toContain('Room “The Mill”, inside, in Isle / Cove / Sand');
  expect(shown.textContent).toContain('A quiet mill.');
  expect(shown.textContent).toContain('S to somewhere not known');
  expect(shown.textContent).toContain('Portal “enter race” from The Gate to The Mill');
  expect(shown.textContent).toContain('Route “To the mill”');
  expect(cloud.send).not.toHaveBeenCalled();

  fireEvent.click(send());

  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Sent.'));
  expect(cloud.sent[0]).toMatchObject({ format: 'map-submission/1', world: 'dsl', portals: [{ from: 'r-gate', command: 'enter race', to: s.mill }] });
  expect(cloud.sent[0]!.rooms[0]!.exits).toEqual({ N: 'r-gate', S: null });
  expect(JSON.stringify(cloud.sent[0])).not.toContain('fromTitle');
});

it('asks for the own room a ticked portal needs before it can be sent', async () => {
  await open(fakeCloud());
  fireEvent.click(screen.getByRole('checkbox', { name: /enter race/ }));
  expect(screen.getByText(/Also tick the room/).textContent).toContain('The Mill');
  expect((send() as HTMLButtonElement).disabled).toBe(true);
});

it('offers no Send and reads nothing from the site when signed out', async () => {
  const cloud = fakeCloud(false);
  await open(cloud);
  expect(screen.getByText('Sign in to send for review.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
  expect(cloud.list).not.toHaveBeenCalled();
});

it('says why a send, a list or a withdrawal failed', async () => {
  const cloud = fakeCloud();
  cloud.list = jest.fn(async () => ({ kind: 'error' as const, message: 'down' }));
  await open(cloud);
  expect((await screen.findByRole('alert')).textContent).toContain('could not be read: down');
  tickAll();
  cloud.send = jest.fn(async () => ({ kind: 'error' as const, message: 'This has already been sent.' }));
  fireEvent.click(send());
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('It was not sent: This has already been sent.'));
  cloud.send = jest.fn(async () => ({ kind: 'unauthenticated' as const }));
  fireEvent.click(send());
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Sign in to send for review.'));
});

it('lists what was sent for this world, with the reviewer’s reason, and withdraws a waiting one', async () => {
  const cloud = fakeCloud();
  const s = await stores();
  const submission = (buildSubmission('dsl', { layer: await s.layers.get('dsl'), portals: [], routes: [] }, { rooms: new Set([s.mill]), portals: new Set(), routes: new Set() }) as { ok: true; submission: MapSubmission }).submission;
  cloud.rows.push(
    { id: 'w', status: 'pending', reason: null, createdAt: '2026-12-27T00:00:00Z', submission },
    { id: 'x', status: 'rejected', reason: 'Not there.', createdAt: '2026-12-26T00:00:00Z', submission },
    { id: 'y', status: 'in-review', reason: null, createdAt: '2026-12-26T00:00:00Z', submission: { ...submission, world: 'sandbox' } },
  );
  await open(cloud, s);
  const list = await screen.findByRole('list', { name: 'Sent before' });
  expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  expect(list.textContent).toContain('Not accepted, 2026-12-26');
  expect(list.textContent).toContain('Reviewer: Not there.');
  expect(list.textContent).toContain('1 room, 0 portals, 0 routes');

  fireEvent.click(within(list).getByRole('button', { name: 'Withdraw' }));
  await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Withdrawn.'));
  expect(cloud.withdrawn).toEqual(['w']);

});

it('clears the player’s own copy of an accepted submission one item at a time', async () => {
  const cloud = fakeCloud();
  const s = await stores();
  const built = buildSubmission('dsl', { layer: await s.layers.get('dsl'), portals: await s.portals.list('dsl'), routes: await s.routes.list('dsl') }, { rooms: new Set([s.mill]), portals: new Set([s.portalId]), routes: new Set([s.routeId]) });
  if (!built.ok) throw new Error(built.reason);
  cloud.rows.push({ id: 'a', status: 'accepted', reason: null, createdAt: '2026-12-27T00:00:00Z', submission: built.submission });
  await open(cloud, s);

  fireEvent.click(await screen.findByRole('button', { name: 'Remove my copy of portal enter race' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Remove my copy of portal enter race' })).toBeNull());
  expect(await s.portals.list('dsl')).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Remove my copy of route To the mill' }));
  await waitFor(async () => expect(await s.routes.list('dsl')).toEqual([]));
  fireEvent.click(await screen.findByRole('button', { name: 'Remove my copy of room The Mill' }));
  await screen.findByText('You have no rooms, portals or routes of your own yet.');
});

it('says why a waiting one could not be withdrawn', async () => {
  const cloud = fakeCloud();
  const s = await stores();
  cloud.rows.push({ id: 'w', status: 'pending', reason: null, createdAt: '2026-12-27T00:00:00Z', submission: { format: 'map-submission/1', world: 'dsl', rooms: [], portals: [], routes: [] } });
  cloud.withdraw = jest.fn(async () => ({ kind: 'error' as const, message: 'It is already in review.' }));
  await open(cloud, s);
  fireEvent.click(await screen.findByRole('button', { name: 'Withdraw' }));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('It is already in review.'));
  cloud.withdraw = jest.fn(async () => ({ kind: 'unauthenticated' as const }));
  fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Sign in to send for review.'));
});

it('asks for a sign-in when the site no longer accepts the list request', async () => {
  const cloud = fakeCloud();
  cloud.list = jest.fn(async () => ({ kind: 'unauthenticated' as const }));
  await open(cloud);
  expect((await screen.findByRole('alert')).textContent).toBe('Sign in to send for review.');
});

it('drops an item from what will be sent when it is unticked', async () => {
  await open(fakeCloud());
  const mill = screen.getByRole('checkbox', { name: /The Mill \(Cove\)/ });
  fireEvent.click(mill);
  expect(screen.getByRole('region', { name: 'What will be sent' })).toBeTruthy();
  fireEvent.click(mill);
  expect(screen.queryByRole('region', { name: 'What will be sent' })).toBeNull();
  expect((send() as HTMLButtonElement).disabled).toBe(true);
});

it('names rooms it only knows through a portal, marks a correction and describes a bare room', async () => {
  const s = await stores();
  const yard = await s.layers.add(world.id, { title: 'The Yard', place, exits: { E: 'r-pier', W: 'r-nowhere' }, source: 'manual', at: '2026-12-28' });
  const shed = await s.layers.add(world.id, { title: 'The Shed', place, exits: {}, source: 'manual', at: '2026-12-28' });
  if (!yard.ok || !shed.ok) throw new Error('seed');
  await s.portals.add(world.id, { keyword: 'boat', from: s.mill, to: 'r-pier', fromTitle: 'The Mill', fromAreaId: 'a-cove', toTitle: 'The Pier', toAreaId: 'a-sea', at: '2026-12-28' });
  const fix = await s.routes.add(world.id, { name: 'Better way', rooms: [yard.roomId, shed.roomId], waypoints: [], areaIds: [], publishedId: 'pub-1' });
  if (!fix.ok) throw new Error('seed');
  await open(fakeCloud(), s);

  fireEvent.click(screen.getByRole('checkbox', { name: /Better way \(2 rooms\), a correction/ }));
  expect(screen.getByText(/Also tick the rooms/).textContent).toContain('The Yard, The Shed');
  fireEvent.click(screen.getByRole('checkbox', { name: /The Yard \(Cove\)/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: /The Shed \(Cove\)/ }));

  const shown = screen.getByRole('region', { name: 'What will be sent' }).textContent;
  expect(shown).toContain('Room “The Yard”, in Isle / Cove / Sand. Exits: E to The Pier, W to r-nowhere.');
  expect(shown).toContain('Room “The Shed”, in Isle / Cove / Sand. Exits: none.');
  expect(shown).toContain('Route “Better way”: 2 rooms from The Yard to The Shed.');
});

it('says why a selection is too large and keeps Send off', async () => {
  const s = await stores();
  for (let i = 0; i < 90; i += 1) await s.layers.add(world.id, { title: `Hall ${i}`, description: '€'.repeat(1500), place, exits: {}, source: 'manual', at: '2026-12-28' });
  await open(fakeCloud(), s);
  tickAll();
  expect(screen.getByText(/This cannot be sent:/).textContent).toContain('Send it in parts');
  expect((send() as HTMLButtonElement).disabled).toBe(true);
}, 30000);

it('offers no removal for an accepted item the player no longer has', async () => {
  const cloud = fakeCloud();
  cloud.rows.push({
    id: 'a',
    status: 'accepted',
    reason: null,
    createdAt: '2026-12-27T00:00:00Z',
    submission: {
      format: 'map-submission/1',
      world: 'dsl',
      rooms: [{ id: 'r-gone', title: 'Gone', place, exits: {} }],
      portals: [{ from: 'r-gone', command: 'enter void', to: 'r-gate' }],
      routes: [{ id: 'rt-gone', name: 'Old way', rooms: ['r-gone', 'r-gate'] }],
    } as unknown as MapSubmission,
  });
  await open(cloud);
  const list = await screen.findByRole('list', { name: 'Sent before' });
  expect(list.textContent).toContain('Accepted, 2026-12-27');
  expect(within(list).queryAllByRole('button')).toEqual([]);
});

it('uses the site and the signed-in state when no other is given', async () => {
  localStorage.clear();
  const s = await stores();
  render(<SubmitPanel layers={s.layers} portals={s.portals} routes={s.routes} world={world} onClose={jest.fn()} />);
  await screen.findByRole('checkbox', { name: /The Mill \(Cove\)/ });
  expect(screen.getByText('Sign in to send for review.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
});

it('lists what was sent before the own map has been read, with nothing to remove yet', async () => {
  const cloud = fakeCloud();
  cloud.rows.push({ id: 'a', status: 'accepted', reason: null, createdAt: '2026-12-27T00:00:00Z', submission: { format: 'map-submission/1', world: 'dsl', rooms: [], portals: [], routes: [] } });
  const s = await stores();
  s.layers.get = () => new Promise<MapFile>(() => {});
  render(<SubmitPanel layers={s.layers} portals={s.portals} routes={s.routes} world={world} cloud={cloud} onClose={jest.fn()} />);
  const list = await screen.findByRole('list', { name: 'Sent before' });
  expect(within(list).queryAllByRole('button')).toEqual([]);
  expect(screen.queryAllByRole('checkbox')).toEqual([]);
});

describe('building a submission', () => {
  const layerWith = (description: string): { layer: MapFile; id: string } => {
    const added = addRoomToLayer(emptyLayer(), { title: 'Hall', description, place, exits: {}, source: 'manual', at: '2026-12-28' }, Math.random);
    if (!added.ok) throw new Error(added.reason);
    return { layer: added.map, id: added.roomId };
  };

  it('refuses nothing ticked, and a submission too large to send', () => {
    const empty = { rooms: new Set<string>(), portals: new Set<string>(), routes: new Set<string>() };
    expect(buildSubmission('dsl', { layer: emptyLayer(), portals: [], routes: [] }, empty)).toEqual({ ok: false, reason: 'submission holds nothing' });
    let layer = emptyLayer();
    const ids = new Set<string>();
    for (let i = 0; i < 90; i += 1) {
      const added = addRoomToLayer(layer, { title: `Hall ${i}`, description: '€'.repeat(1500), place, exits: {}, source: 'manual', at: '2026-12-28' }, Math.random);
      if (!added.ok) throw new Error(added.reason);
      layer = added.map;
      ids.add(added.roomId);
    }
    expect(buildSubmission('dsl', { layer, portals: [], routes: [] }, { ...empty, rooms: ids })).toEqual({ ok: false, reason: 'This is larger than one submission may be. Send it in parts.' });
  });

  it('leaves out a merged-away room and names no missing room once it is ticked', () => {
    const { layer, id } = layerWith('x');
    expect(ownSubmittedRooms(layer)).toHaveLength(1);
    layer.continents[0]!.areas[0]!.subzones[0]!.rooms[0]!.aliasOf = 'r-other';
    expect(ownSubmittedRooms(layer)).toEqual([]);
    const again = layerWith('y');
    const mine = { layer: again.layer, portals: [], routes: [{ id: 'rt', name: 'n', rooms: [again.id, 'r-gate'], waypoints: [], areaIds: [] }] };
    expect(missingRooms(mine, { rooms: new Set(), portals: new Set(), routes: new Set(['rt']) })).toEqual([again.id]);
    expect(missingRooms(mine, { rooms: new Set([again.id]), portals: new Set(), routes: new Set(['rt']) })).toEqual([]);
    expect(id).toBeTruthy();
  });
});

it('asks the site as the signed-in player by default', () => {
  localStorage.clear();
  expect(SITE_SUBMISSIONS.signedIn()).toBe(false);
});
