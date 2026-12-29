import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { buildIndex, type MapSubmission, type NamedRoute } from '@shatteredarchive/shattered-maps-core';
import { renderEditor } from '../../testing/renderEditor';
import { WHO, goldenShared, reply, scriptedClient, type ScriptedClient } from '../../testing/serviceFakes';
import { createServiceClient, readSubmissionQueue, type SubmissionQueueData } from '../service/serviceClient';
import { MEMBERS_HINT, NAME_HINT, submissionHints } from '../service/submissionHints';

/** The review queue for player submissions: full text, what a correction changes, what is taken and why something is not. */

const rooms = [...buildIndex(goldenShared().map).rooms.values()].filter((l) => l.room.aliasOf === undefined).map((l) => l.room);
const [first, second] = [rooms[0]!, rooms[1]!];

const submission = (over: Partial<MapSubmission> = {}): MapSubmission => ({
  format: 'map-submission/1',
  world: 'dsl',
  rooms: [{ id: 'mine-mill', title: 'The Mill', description: 'A quiet mill.', place: { continent: 'Isle', area: 'Cove', subzone: 'Sand' }, exits: { S: first.id, E: null, W: 'mine-gone' } }],
  portals: [{ from: first.id, command: 'enter race', to: second.id }],
  routes: [{ id: 'rt-1', name: 'Across', rooms: [first.id, 'mine-mill'], waypoints: [], areaIds: [] }],
  ...over,
});

const queued = (sent = submission(), over: Partial<SubmissionQueueData> = {}): SubmissionQueueData => ({
  revision: 3,
  routes: [],
  unreadable: [],
  submissions: [{ id: 'a'.repeat(32), submitter: 'abc123', createdAt: '2026-12-28T10:00:00Z', submission: sent }],
  ...over,
});

const withQueue = (queue: SubmissionQueueData, who = WHO.builder()): ScriptedClient => {
  const client = scriptedClient({ who });
  client.queue = queue;
  return client;
};
const panel = () => screen.findByRole('region', { name: 'Player submissions' });

beforeEach(() => localStorage.clear());

it('is not there for an account that cannot accept, or a server that takes none', async () => {
  const trusted = withQueue(queued(), WHO.trusted());
  const one = renderEditor(WHO.trusted(), { client: trusted });
  await screen.findByRole('group', { name: 'Arrange' });
  expect(screen.queryByRole('region', { name: 'Player submissions' })).toBeNull();
  expect(trusted.queueCalls).toEqual([]);
  one.unmount();

  const none = scriptedClient({ who: WHO.builder() });
  renderEditor(WHO.builder(), { client: none });
  await waitFor(() => expect(none.queueCalls).toEqual(['list:dsl']));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Player submissions' })).toBeNull());
});

it('shows every text that was sent, where it leads, and warns about unreadable files', async () => {
  renderEditor(WHO.builder(), { client: withQueue(queued(submission(), { unreadable: ['x.json'] })) });
  const q = await panel();
  await within(q).findByDisplayValue('The Mill');
  expect(within(q).getByDisplayValue('A quiet mill.')).toBeTruthy();
  expect(within(q).getByDisplayValue('enter race')).toBeTruthy();
  expect(within(q).getByDisplayValue('Across')).toBeTruthy();
  expect(q.textContent).toContain('Isle / Cove / Sand');
  expect(q.textContent).toContain(`S → ${first.title}`);
  expect(q.textContent).toContain('E → not known');
  expect(q.textContent).toContain('W → a room not in the map (mine-gone)');
  expect(q.textContent).toContain('x.json');
  fireEvent.click(within(q).getByRole('button', { name: 'Show a neighbour on the map' }));
  expect(await screen.findByRole('article', { name: `Room ${first.title}` })).toBeTruthy();
});

it('sends what is ticked with the reviewer’s edits, loads the new saved map and refreshes', async () => {
  const client = withQueue(queued());
  renderEditor(WHO.builder(), { client });
  const q = await panel();
  fireEvent.change(await within(q).findByDisplayValue('The Mill'), { target: { value: 'The Old Mill' } });
  fireEvent.change(within(q).getByDisplayValue('A quiet mill.'), { target: { value: 'Quiet.' } });
  fireEvent.change(within(q).getByDisplayValue('enter race'), { target: { value: 'enter gate' } });
  fireEvent.click(within(q).getByRole('checkbox', { name: 'Route' }));
  fireEvent.click(within(q).getByRole('checkbox', { name: 'Route' }));
  fireEvent.click(within(q).getByRole('checkbox', { name: 'Route' }));
  const loads = client.loads;

  fireEvent.click(within(q).getByRole('button', { name: 'Accept ticked (2)' }));

  await waitFor(() => expect(client.decisions).toHaveLength(1));
  expect(client.decisions[0]).toEqual({
    id: 'a'.repeat(32),
    baseRevision: client.shared.revision,
    accept: ['room:mine-mill', 'portal:0'],
    edits: { 'room:mine-mill': { title: 'The Old Mill', description: 'Quiet.' }, 'portal:0': { command: 'enter gate' } },
    reason: '',
  });
  await waitFor(() => expect(client.loads).toBe(loads + 1));
  await waitFor(() => expect(client.queueCalls.filter((c) => c === 'list:dsl')).toHaveLength(2));
});

it('rejects only with a reason', async () => {
  const client = withQueue(queued());
  renderEditor(WHO.builder(), { client });
  const q = await panel();
  fireEvent.click(await within(q).findByRole('button', { name: 'Reject all' }));
  expect(within(q).getByRole('alert').textContent).toMatch(/Say why/);
  expect(client.decisions).toEqual([]);

  fireEvent.change(within(q).getByLabelText(/Reason/), { target: { value: ' Not there. ' } });
  fireEvent.click(within(q).getByRole('button', { name: 'Reject all' }));
  await waitFor(() => expect(client.decisions[0]).toMatchObject({ accept: [], edits: {}, reason: 'Not there.' }));
});

it('shows the server’s refusal, and a failed list', async () => {
  const client = withQueue(queued());
  client.decideFails = { ok: false, kind: 'invalid', status: 422, message: 'The portal uses a room that is neither published nor accepted.' };
  renderEditor(WHO.builder(), { client });
  const q = await panel();
  fireEvent.click(await within(q).findByRole('button', { name: 'Accept ticked (3)' }));
  expect((await within(q).findByRole('alert')).textContent).toMatch(/neither published/);

  client.listFails = { ok: false, kind: 'unavailable', status: 503, message: 'The submissions folder cannot be read.' };
  fireEvent.click(within(q).getByRole('button', { name: 'Refresh' }));
  expect(await within(q).findByText('The submissions folder cannot be read.')).toBeTruthy();
});

it('compares a correction with what is published, and says when that is gone', async () => {
  const published: NamedRoute = { id: 'rt-0', name: 'Old way', rooms: [second.id, first.id], waypoints: [], areaIds: [] };
  const sent = submission({
    rooms: [{ id: first.id, title: 'Renamed', place: { continent: 'x', area: 'y', subzone: 'z' }, exits: {} }],
    portals: [],
    routes: [
      { id: 'rt-1', name: 'New way', rooms: [first.id, second.id], waypoints: [], areaIds: [], publishedId: 'rt-0' },
      { id: 'rt-2', name: 'Orphan', rooms: [first.id, second.id], waypoints: [], areaIds: [], publishedId: 'rt-gone' },
    ],
  });
  renderEditor(WHO.builder(), { client: withQueue(queued(sent, { routes: [published] })) });
  const q = await panel();
  const old = await within(q).findByRole('region', { name: 'Published now' });
  expect(old.textContent).toContain('Old way');
  expect(old.textContent).toContain(second.title);
  expect(q.textContent).toContain(`Already published as “${first.title}”`);
  expect(q.textContent).toContain('The route this corrects is gone');
});

it('says when the map already sends a portal’s command elsewhere', async () => {
  const client = withQueue(queued(submission({ rooms: [], routes: [], portals: [{ from: first.id, command: 'enter race', to: 'r-else' }] })));
  client.shared = { ...client.shared, map: { ...client.shared.map, typedLinks: [{ id: 't1', from: first.id, command: 'enter race', to: second.id, state: 'confirmed', confidence: 1, offPage: false, traversals: 0 }] } };
  renderEditor(WHO.builder(), { client });
  const q = await panel();
  expect(await within(q).findByText(new RegExp(`already sends this command to ${second.title}`))).toBeTruthy();
});

describe('hints', () => {
  it('flags members-only wording and names in free text, and nothing otherwise', () => {
    const plain = submission();
    expect(submissionHints(plain)).toEqual([]);
    expect(submissionHints({ ...plain, portals: [{ from: 'a', command: 'enter guild', to: 'b' }] })).toEqual([MEMBERS_HINT]);
    expect(submissionHints({ ...plain, routes: [{ ...plain.routes[0]!, name: "Arlo's shortcut" }] })).toEqual([NAME_HINT]);
  });
});

describe('the client calls', () => {
  const answer = (status: number, body: unknown) => createServiceClient(async () => reply(status, body));

  it('reads a queue and a decision, and refuses answers that are not ones', async () => {
    const queue = queued();
    expect(await answer(200, queue).submissions('dsl')).toEqual({ ok: true, ...queue });
    expect(await answer(200, { status: 'accepted', revision: 4, added: 2 }).decideSubmission('dsl', 'x', { baseRevision: 3, accept: [], edits: {}, reason: '' })).toEqual({ ok: true, status: 'accepted', revision: 4, added: 2 });
    expect(await answer(200, { status: 'maybe' }).decideSubmission('dsl', 'x', { baseRevision: 3, accept: [], edits: {}, reason: '' })).toMatchObject({ ok: false });
    expect(await answer(404, { error: 'no-submissions', message: 'none' }).submissions('dsl')).toMatchObject({ ok: false, code: 'no-submissions' });
    const dead = createServiceClient(async () => {
      throw new Error('down');
    });
    expect(await dead.submissions('dsl')).toMatchObject({ ok: false, kind: 'network' });
    expect(await dead.decideSubmission('dsl', 'x', { baseRevision: 3, accept: [], edits: {}, reason: '' })).toMatchObject({ ok: false, kind: 'network' });
  });

  it.each([
    ['not an object', 5],
    ['no revision', { ...queued(), revision: 'x' }],
    ['a route that is not one', { ...queued(), routes: [{}] }],
    ['an entry without a sender', { ...queued(), submissions: [{ id: 'a' }] }],
    ['a submission that does not read', { ...queued(), submissions: [{ id: 'a', submitter: 'b', createdAt: 'c', submission: {} }] }],
  ])('reads %s as no queue', (_name, raw) => {
    expect(readSubmissionQueue(raw)).toBeNull();
  });
});

it('takes edits to terrain, where a portal leads and a route name, and shows each end on the map', async () => {
  const client = withQueue(queued(submission({ rooms: [{ id: first.id, title: 'Renamed', place: { continent: 'x', area: 'y', subzone: 'z' }, exits: {} }] })));
  renderEditor(WHO.builder(), { client });
  const q = await panel();
  fireEvent.change(await within(q).findByLabelText('Terrain'), { target: { value: 'forest' } });
  fireEvent.change(within(q).getByLabelText('Leads to (room id)'), { target: { value: first.id } });
  fireEvent.change(within(q).getByDisplayValue('Across'), { target: { value: 'Over' } });
  for (const name of ['Show on the map', 'Show where it leads', 'Show where it starts']) fireEvent.click(within(q).getAllByRole('button', { name })[0]!);
  fireEvent.click(within(q).getByRole('button', { name: 'Accept ticked (3)' }));
  await waitFor(() => expect(client.decisions[0]?.edits).toEqual({ [`room:${first.id}`]: { sector: 'forest' }, 'portal:0': { to: first.id }, 'route:rt-1': { name: 'Over' } }));
});
