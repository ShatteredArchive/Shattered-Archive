import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { buildIndex, type MapFile } from '@shatteredarchive/shattered-maps-core';
import { renderEditor } from '../../testing/renderEditor';
import { WHO, goldenShared, scriptedClient } from '../../testing/serviceFakes';
import { createTypedLink } from '../create';

/** Portals in the room panel, and deleting: only what this account added, asked twice, refused in words, gone from what Save sends. */

beforeEach(() => localStorage.clear());

const focus = { level: 'subzone', id: 's-fields' } as const;
const withPortal = (): MapFile => {
  const made = createTypedLink(goldenShared().map, { from: 'r-gate', command: 'enter mirror', to: 'r-quay' }, { at: '2026-12-28', random: () => 0.5 });
  if (!made.ok) throw new Error(made.reason);
  return made.map;
};
/** The server's copy holds a portal; `mine` are the keys it says this account added. */
function open(mine: (portalId: string) => string[], who = WHO.builder(), roomId = 'r-gate') {
  const client = scriptedClient({ who });
  client.shared = { ...client.shared, map: withPortal() };
  const id = client.shared.map.typedLinks![0].id;
  client.mineKeys = mine(id);
  renderEditor(who, { client, focus, selected: { kind: 'room', id: roomId } });
  return { client, id };
}
const room = (title: string) => within(screen.getByRole('article', { name: `Room ${title}` }));
const press = async (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const save = async () => {
  await press(/Save to server/);
  await press(/^Save revision \d+$/);
};

it('lists the portals of the room and switches one off and on again, which Save sends', async () => {
  const { client } = open(() => []);
  const portals = within(await screen.findByRole('region', { name: 'Portals' }));
  expect(portals.getByRole('listitem').textContent).toContain('enter mirror');
  expect(portals.getByRole('button', { name: 'The Quay' })).toBeTruthy();
  await press('Switch off enter mirror');
  expect(screen.getByRole('status').textContent).toContain('Switched off “enter mirror”.');
  expect(portals.getByRole('listitem').textContent).toContain('switched off');
  await press('Switch on enter mirror');
  expect(portals.getByRole('listitem').textContent).not.toContain('switched off');
  await press('Switch off enter mirror');
  await save();
  expect(client.saves[0].map.typedLinks![0].state).toBe('conflict');
});

it('offers Delete only for what this account added, asks first, and removes it from what Save sends', async () => {
  const { client } = open((id) => [`typed-link:${id}`]);
  await screen.findByRole('button', { name: 'Delete portal enter mirror' });
  expect(screen.queryByRole('button', { name: /^Delete room/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /^Delete exit/ })).toBeNull();
  await press('Delete portal enter mirror');
  await press('Keep it');
  await press('Delete portal enter mirror');
  await press('Yes, delete');
  expect(screen.getByRole('status').textContent).toContain('Deleted the portal enter mirror. It leaves the shared map once you Save to server.');
  expect(screen.queryByRole('region', { name: 'Portals' })).toBeNull();
  await press(/Save to server/);
  expect(screen.getByRole('dialog').textContent).toContain('Deleted: 1 entry.');
  await press(/^Save revision \d+$/);
  expect(client.saves[0].map.typedLinks).toBeUndefined();
});

it("says why a room somebody else's ways still use cannot be deleted", async () => {
  open(() => ['room:r-gate']);
  await screen.findByRole('button', { name: 'Delete room The Gate' });
  await press('Delete room The Gate');
  await press('Yes, delete');
  expect(screen.getByRole('alert').textContent).toMatch(/^Somebody else’s .* still leads from or to this room/);
  expect(room('The Gate')).toBeTruthy();
});

it('deletes a room with its exits and portal when all of them are this account’s', async () => {
  const { client } = open((id) => ['room:r-gate', 'link:l1', 'link:l2', `typed-link:${id}`]);
  await screen.findByRole('button', { name: 'Delete room The Gate' });
  await press('Delete room The Gate');
  await press('Yes, delete');
  expect(screen.queryByRole('article', { name: 'Room The Gate' })).toBeNull();
  await save();
  const sent = client.saves[0].map;
  expect(buildIndex(sent).rooms.has('r-gate')).toBe(false);
  expect(sent.links).toEqual([]);
});

it('treats an entry that is not saved yet as your own', async () => {
  renderEditor(WHO.builder(), { focus, selected: { kind: 'room', id: 'r-gate' } });
  await screen.findByRole('article', { name: 'Room The Gate' });
  expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull();
  const panel = within(screen.getByRole('region', { name: 'Create an entry' }));
  fireEvent.change(panel.getByLabelText('What to create'), { target: { value: 'portal' } });
  fireEvent.change(panel.getByLabelText('Find the room it comes out in'), { target: { value: 'quay' } });
  await act(async () => void fireEvent.click(panel.getByRole('button', { name: 'Create' })));
  expect(screen.getByRole('alert').textContent).toMatch(/Type what is entered as well/);
  fireEvent.change(panel.getByLabelText('What is typed'), { target: { value: '9' } });
  await act(async () => void fireEvent.click(panel.getByRole('button', { name: 'Create' })));
  expect(screen.getByRole('alert').textContent).toMatch(/starting with a letter/);
  fireEvent.change(panel.getByLabelText('What is typed'), { target: { value: 'enter gate' } });
  await act(async () => void fireEvent.click(panel.getByRole('button', { name: 'Create' })));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Delete portal enter gate' })).toBeTruthy());
});

it('gives a trusted account the switch but no Delete', async () => {
  open((id) => [`typed-link:${id}`], WHO.trusted());
  expect(await screen.findByRole('button', { name: 'Switch off enter mirror' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull();
});

it('lists the empty entries you added so they can be deleted', async () => {
  const client = scriptedClient({ who: WHO.builder() });
  const map = goldenShared().map;
  map.continents.push({ id: 'c-spare', name: 'Spare', areas: [] });
  map.continents[0].areas.push({ id: 'a-hollow', name: 'Hollow', placement: null, subzones: [] });
  map.continents[0].areas[0].subzones.push({ id: 's-bare', name: 'Bare', kind: 'consistent', rooms: [] });
  client.shared = { ...client.shared, map };
  client.mineKeys = ['continent:c-spare', 'area:a-hollow', 'subzone:s-bare'];
  renderEditor(WHO.builder(), { client, focus });
  const list = within(await screen.findByRole('list', { name: 'Empty entries you added' }));
  expect(list.getAllByRole('button').map((b) => b.textContent)).toEqual(['Delete continent Spare', 'Delete area Hollow', 'Delete subzone Bare of Fields']);
  await press('Delete continent Spare');
  await press('Yes, delete');
  expect(screen.queryByRole('button', { name: 'Delete continent Spare' })).toBeNull();
});

it('deletes an exit of your own, leaving the room selected', async () => {
  const { client } = open(() => ['link:l1']);
  await screen.findByRole('button', { name: 'Delete exit E' });
  await press('Delete exit E');
  await press('Yes, delete');
  expect(room('The Gate')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Delete exit E' })).toBeNull();
  await save();
  expect(client.saves[0].map.links.map((l) => l.id)).toEqual(['l2']);
});

it('offers neither button while candidates are showing', async () => {
  const client = scriptedClient({ who: WHO.builder() });
  client.shared = { ...client.shared, map: withPortal() };
  client.mineKeys = ['room:r-gate', 'link:l1'];
  renderEditor(WHO.builder(), { client, focus, view: 'candidates', selected: { kind: 'room', id: 'r-gate' } });
  await screen.findByRole('article', { name: 'Room The Gate' });
  expect(screen.queryByRole('button', { name: /^(Delete|Switch)/ })).toBeNull();
});

it('asks for the room first when a portal form is submitted with none selected', async () => {
  renderEditor(WHO.builder(), { focus });
  const panel = within(await screen.findByRole('region', { name: 'Create an entry' }));
  fireEvent.change(panel.getByLabelText('What to create'), { target: { value: 'portal' } });
  expect(panel.getByText('Select the room the portal is in.')).toBeTruthy();
  await act(async () => void fireEvent.submit(panel.getByRole('button', { name: 'Create' }).closest('form')!));
  expect(panel.getByRole('alert').textContent).toBe('Select the room the portal is in.');
});

it('goes to where a portal leads, and a new one comes out in the room picked from what the search found', async () => {
  const { client } = open(() => []);
  const panel = within(await screen.findByRole('region', { name: 'Create an entry' }));
  fireEvent.change(panel.getByLabelText('What to create'), { target: { value: 'portal' } });
  fireEvent.change(panel.getByLabelText('What is typed'), { target: { value: 'enter gate' } });
  const find = panel.getByLabelText('Find the room it comes out in');
  fireEvent.change(find, { target: { value: 'zzzz' } });
  expect(panel.getByText(/No room matches/)).toBeTruthy();
  expect((panel.getByRole('button', { name: 'Create' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(find, { target: { value: 'the' } });
  const out = panel.getByLabelText('Comes out in') as HTMLSelectElement;
  const picked = out.options[out.options.length - 1].value;
  fireEvent.change(out, { target: { value: picked } });
  await act(async () => void fireEvent.click(panel.getByRole('button', { name: 'Create' })));
  await act(async () => void fireEvent.click(within(screen.getByRole('region', { name: 'Portals' })).getAllByRole('button', { name: 'The Quay' })[0]));
  expect(screen.getByRole('article', { name: 'Room The Quay' })).toBeTruthy();
  await save();
  expect(client.saves[0].map.typedLinks!.find((t) => t.command === 'enter gate')?.to).toBe(picked);
});
