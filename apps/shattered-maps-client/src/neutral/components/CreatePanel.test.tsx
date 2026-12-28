import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { DIRECTIONS, buildIndex, emptyMap } from '@shatteredarchive/shattered-maps-core';
import { renderEditor } from '../../testing/renderEditor';
import { WHO, goldenShared } from '../../testing/serviceFakes';
import { createLink } from '../create';

/** Creating entries: builders only (E16 caps in the fields), each kind, the parent it starts from, the refusals in words, saving the result. */

const panel = () => screen.queryByRole('region', { name: 'Create an entry' });
const inPanel = () => within(screen.getByRole('region', { name: 'Create an entry' }));
const choose = (kind: RegExp | string) => fireEvent.change(inPanel().getByLabelText('What to create'), { target: { value: kind } });
const type = (label: RegExp | string, value: string) => fireEvent.change(inPanel().getByLabelText(label), { target: { value } });
const create = () => fireEvent.click(inPanel().getByRole('button', { name: 'Create' }));
const subzoneFocus = { level: 'subzone', id: 's-fields' } as const;

beforeEach(() => localStorage.clear());

describe('who is offered it', () => {
  it.each([
    ['a viewer', WHO.anonymous()],
    ['an account with no role', WHO.noRole()],
    ['a trusted account', WHO.trusted()],
  ])('is not shown to %s', async (_name, who) => {
    renderEditor(who, { focus: subzoneFocus });
    await screen.findByRole('group', { name: 'Arrange' });
    expect(panel()).toBeNull();
  });

  it('is shown to a builder, on the audited map', async () => {
    renderEditor(WHO.builder(), { focus: subzoneFocus });
    expect(await screen.findByRole('region', { name: 'Create an entry' })).toBeTruthy();
  });

  it('is not shown while candidates are showing', async () => {
    renderEditor(WHO.builder(), { focus: subzoneFocus, view: 'candidates' });
    await screen.findByRole('group', { name: 'Arrange' });
    expect(panel()).toBeNull();
  });
});

describe('a room', () => {
  it('starts in the subzone being looked at, makes the room, selects it, and says it is not saved yet', async () => {
    const { client } = renderEditor(WHO.builder(), { focus: subzoneFocus });
    await screen.findByRole('region', { name: 'Create an entry' });
    expect((inPanel().getByLabelText('In the subzone') as HTMLSelectElement).value).toBe('s-fields');
    type('Title', '  Old Mill ');
    type('Terrain (optional)', 'inside');
    type('Room number (optional)', '4242');
    type('x (optional)', '3');
    type('y (optional)', '2');
    await act(async () => create());
    expect(screen.getByRole('status').textContent).toContain('Created the room Old Mill. It is part of the shared map once you Save to server.');
    expect(await screen.findByRole('article', { name: 'Room Old Mill' })).toBeTruthy();
    expect((inPanel().getByLabelText('Title') as HTMLInputElement).value).toBe('');
    // it is unsaved, and Save sends it
    expect(screen.getByText(/Shared map r3 · unsaved changes/)).toBeTruthy();
    const save = screen.getByRole('button', { name: /Save to server/ }) as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    await act(async () => fireEvent.click(save));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Save revision \d+$/ })));
    const sent = client.saves[0];
    const found = [...buildIndex(sent.map).rooms.values()].find((r) => r.room.title === 'Old Mill')!;
    expect(found).toMatchObject({ subzoneId: 's-fields', room: { sector: 'inside', vnum: 4242, coords: { x: 3, y: 2, z: 0 } } });
    expect(sent.baseRevision).toBe(3);
  });

  it('can be put in another subzone, labelled with where it is', async () => {
    const { client } = renderEditor(WHO.builder(), { focus: subzoneFocus });
    await screen.findByRole('region', { name: 'Create an entry' });
    const where = inPanel().getByLabelText('In the subzone') as HTMLSelectElement;
    expect([...where.options].map((o) => o.textContent)).toEqual(['Greenmarch › Fields › Open fields', 'Greenmarch › Harbor › Quay']);
    fireEvent.change(where, { target: { value: 's-quay' } });
    type('Title', 'Fish stall');
    await act(async () => create());
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /Save to server/ })));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Save revision \d+$/ })));
    const found = [...buildIndex(client.saves[0].map).rooms.values()].find((r) => r.room.title === 'Fish stall');
    expect(found?.subzoneId).toBe('s-quay');
  });

  it('limits the fields as the map does, so a person cannot type past them (E16)', async () => {
    renderEditor(WHO.builder(), { focus: subzoneFocus });
    await screen.findByRole('region', { name: 'Create an entry' });
    expect((inPanel().getByLabelText('Title') as HTMLInputElement).maxLength).toBe(200);
    expect((inPanel().getByLabelText('Terrain (optional)') as HTMLInputElement).maxLength).toBe(200);
    expect((inPanel().getByLabelText('Room number (optional)') as HTMLInputElement).max).toBe('2147483647');
  });

  it.each([
    ['no title', () => undefined, /Give the room a title/],
    ['a room number a live room already has', () => { type('Title', 'A'); type('Room number (optional)', '100'); }, /Room number 100 is already used by/],
    ['one coordinate without the other', () => { type('Title', 'A'); type('x (optional)', '3'); }, /Give both coordinates/],
  ])('says why when given %s, and creates nothing', async (_name, fill, reason) => {
    const gate = goldenShared();
    gate.map.continents[0].areas[0].subzones[0].rooms[0].vnum = 100;
    const { client } = renderEditor(WHO.builder(), { focus: subzoneFocus, map: gate.map });
    await screen.findByRole('region', { name: 'Create an entry' });
    fill();
    await act(async () => create());
    expect((await inPanel().findByRole('alert')).textContent).toMatch(reason);
    expect(screen.queryByText(/unsaved changes/)).toBeNull();
    expect(client.saves).toEqual([]);
  });

  it('clears the old complaint when the kind changes', async () => {
    renderEditor(WHO.builder(), { focus: subzoneFocus });
    await screen.findByRole('region', { name: 'Create an entry' });
    await act(async () => create());
    expect(inPanel().getByRole('alert')).toBeTruthy();
    choose('continent');
    expect(inPanel().queryByRole('alert')).toBeNull();
  });
});

describe('a continent, an area and a subzone', () => {
  it('makes a continent and looks at it', async () => {
    renderEditor(WHO.builder(), { focus: subzoneFocus });
    await screen.findByRole('region', { name: 'Create an entry' });
    choose('continent');
    type('Name', 'Northreach');
    await act(async () => create());
    expect(screen.getByRole('status').textContent).toContain('Created the continent Northreach.');
    expect(await screen.findByRole('heading', { name: 'Northreach' })).toBeTruthy();
  });

  it('makes an area in the continent being looked at', async () => {
    renderEditor(WHO.builder(), { focus: subzoneFocus });
    await screen.findByRole('region', { name: 'Create an entry' });
    choose('area');
    expect((inPanel().getByLabelText('In the continent') as HTMLSelectElement).value).toBe('c-green');
    type('Name', 'Mill Hill');
    await act(async () => create());
    expect(screen.getByRole('status').textContent).toContain('Created the area Mill Hill.');
    expect(screen.getByRole('heading', { name: 'Mill Hill' })).toBeTruthy();
  });

  it('can be put in another continent when there are several', async () => {
    const map = goldenShared().map;
    map.continents.push({ id: 'c-north', name: 'Northreach', areas: [] });
    renderEditor(WHO.builder(), { focus: subzoneFocus, map });
    await screen.findByRole('region', { name: 'Create an entry' });
    choose('area');
    fireEvent.change(inPanel().getByLabelText('In the continent'), { target: { value: 'c-north' } });
    type('Name', 'Frost Pass');
    await act(async () => create());
    expect(screen.getByRole('status').textContent).toContain('Created the area Frost Pass.');
    expect(screen.getByRole('heading', { name: 'Frost Pass' })).toBeTruthy();
  });

  it('falls back to where you are looking when the parent that was chosen is gone after a reload', async () => {
    const { client } = renderEditor(WHO.builder(), { focus: subzoneFocus });
    await screen.findByRole('region', { name: 'Create an entry' });
    choose('subzone');
    fireEvent.change(inPanel().getByLabelText('In the area'), { target: { value: 'a-harbor' } });
    expect((inPanel().getByLabelText('In the area') as HTMLSelectElement).value).toBe('a-harbor');
    const without = goldenShared();
    without.map.continents[0].areas = without.map.continents[0].areas.filter((a) => a.id !== 'a-harbor');
    client.shared = { ...without, revision: 4 };
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Reload from server' })));
    await waitFor(() => expect((inPanel().getByLabelText('In the area') as HTMLSelectElement).value).toBe('a-fields'));
  });

  it('makes a subzone of a chosen kind in the area being looked at', async () => {
    renderEditor(WHO.builder(), { focus: { level: 'area', id: 'a-harbor' } });
    await screen.findByRole('region', { name: 'Create an entry' });
    choose('subzone');
    expect((inPanel().getByLabelText('In the area') as HTMLSelectElement).value).toBe('a-harbor');
    type('Name', 'Smugglers’ tunnels');
    type('Kind', 'maze');
    await act(async () => create());
    expect(screen.getByRole('status').textContent).toContain('Created the subzone Smugglers’ tunnels.');
  });

  it('can be put elsewhere than where you are looking', async () => {
    renderEditor(WHO.builder(), { focus: subzoneFocus });
    await screen.findByRole('region', { name: 'Create an entry' });
    choose('subzone');
    fireEvent.change(inPanel().getByLabelText('In the area'), { target: { value: 'a-harbor' } });
    type('Name', 'Docks');
    await act(async () => create());
    expect(screen.getByRole('status').textContent).toContain('Created the subzone Docks.');
  });

  it('refuses a name a sibling already has', async () => {
    renderEditor(WHO.builder(), { focus: subzoneFocus });
    await screen.findByRole('region', { name: 'Create an entry' });
    choose('area');
    type('Name', 'harbor');
    await act(async () => create());
    expect((await inPanel().findByRole('alert')).textContent).toMatch(/already has an area called harbor/);
  });
});

describe('an exit', () => {
  it('asks for a room first', async () => {
    renderEditor(WHO.builder(), { focus: subzoneFocus });
    await screen.findByRole('region', { name: 'Create an entry' });
    choose('exit');
    expect(inPanel().getByText('Select the room the exit starts in.')).toBeTruthy();
    expect((inPanel().getByRole('button', { name: 'Create' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('offers only the free directions and the rooms of the same area, and makes the exit', async () => {
    const { client } = renderEditor(WHO.builder(), { focus: subzoneFocus, selected: { kind: 'room', id: 'r-gate' } });
    await screen.findByRole('region', { name: 'Create an entry' });
    choose('exit');
    expect(inPanel().getByText('From: The Gate')).toBeTruthy();
    const dirs = inPanel().getByLabelText('Direction') as HTMLSelectElement;
    expect([...dirs.options].map((o) => o.value)).toEqual(DIRECTIONS.filter((d) => d !== 'E'));
    const leads = inPanel().getByLabelText('Leads to') as HTMLSelectElement;
    expect([...leads.options].map((o) => o.textContent)).toEqual(['Not known yet', 'The Barn']); // not itself, and not the harbor's room
    fireEvent.change(dirs, { target: { value: 'S' } });
    fireEvent.change(leads, { target: { value: 'r-barn' } });
    fireEvent.change(inPanel().getByLabelText('You vouch that it is'), { target: { value: 'candidate' } });
    await act(async () => create());
    expect(screen.getByRole('status').textContent).toContain('Created an exit S from The Gate.');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /Save to server/ })));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Save revision \d+$/ })));
    const link = client.saves[0].map.links.find((l) => l.from === 'r-gate' && l.dir === 'S')!;
    expect(link).toMatchObject({ to: 'r-barn', state: 'candidate', confidence: 0.6, offPage: false });
    expect(client.saves[0].map.continents[0].areas[0].subzones[0].rooms.find((r) => r.id === 'r-gate')!.exits.S).toBe(link.id);
  });

  it('does not make an exit when the form is sent with no room selected', async () => {
    renderEditor(WHO.builder(), { focus: subzoneFocus });
    await screen.findByRole('region', { name: 'Create an entry' });
    choose('exit');
    await act(async () => fireEvent.submit(inPanel().getByRole('button', { name: 'Create' }).closest('form')!));
    expect((await inPanel().findByRole('alert')).textContent).toBe('Select the room the exit starts in.');
    expect(screen.queryByText(/unsaved changes/)).toBeNull();
  });

  it('asks for a room when the selected exit is no longer in the map', async () => {
    renderEditor(WHO.builder(), { focus: subzoneFocus, selected: { kind: 'link', id: 'l-gone' } });
    await screen.findByRole('region', { name: 'Create an entry' });
    choose('exit');
    expect(inPanel().getByText('Select the room the exit starts in.')).toBeTruthy();
  });

  it('works from a selected exit too (it starts in that exit’s room), and can leave the target unknown', async () => {
    renderEditor(WHO.builder(), { focus: subzoneFocus, selected: { kind: 'link', id: 'l2' } });
    await screen.findByRole('region', { name: 'Create an entry' });
    choose('exit');
    expect(inPanel().getByText('From: The Barn')).toBeTruthy();
    await act(async () => create());
    expect(screen.getByRole('status').textContent).toContain('Created an exit N from The Barn.');
  });

  it('says so when the room has an exit in every direction', async () => {
    let map = goldenShared().map;
    for (const dir of DIRECTIONS) {
      if (dir === 'E') continue;
      const made = createLink(map, { from: 'r-gate', dir, to: null }, { at: '2026-12-25' });
      if (made.ok) map = made.map;
    }
    renderEditor(WHO.builder(), { focus: subzoneFocus, selected: { kind: 'room', id: 'r-gate' }, map });
    await screen.findByRole('region', { name: 'Create an entry' });
    choose('exit');
    expect(inPanel().getByText('The Gate has an exit in every direction.')).toBeTruthy();
    expect((inPanel().getByRole('button', { name: 'Create' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('lists at most 400 rooms of a very large area, and says so', async () => {
    const map = goldenShared().map;
    const subzone = map.continents[0].areas[0].subzones[0];
    for (let i = 0; i < 420; i += 1) subzone.rooms.push({ id: `rx${i}`, title: `Room ${String(i).padStart(3, '0')}`, exits: {}, sources: [{ kind: 'manual' }] });
    renderEditor(WHO.builder(), { focus: subzoneFocus, selected: { kind: 'room', id: 'r-gate' }, map });
    await screen.findByRole('region', { name: 'Create an entry' });
    choose('exit');
    expect((inPanel().getByLabelText('Leads to') as HTMLSelectElement).options).toHaveLength(401); // "Not known yet" and 400 rooms
    expect(inPanel().getByText('Only the first 400 rooms of this area are listed.')).toBeTruthy();
  });

  it('does not offer a direction again once an exit has been made in it', async () => {
    renderEditor(WHO.builder(), { focus: subzoneFocus, selected: { kind: 'room', id: 'r-gate' } });
    await screen.findByRole('region', { name: 'Create an entry' });
    choose('exit');
    fireEvent.change(inPanel().getByLabelText('Direction'), { target: { value: 'N' } });
    await act(async () => create());
    expect(screen.getByRole('status').textContent).toContain('Created an exit N from The Gate.');
    expect([...(inPanel().getByLabelText('Direction') as HTMLSelectElement).options].map((o) => o.value)).not.toContain('N');
  });
});

describe('an empty shared map', () => {
  it('lets a builder create the first continent, then the rest in order', async () => {
    renderEditor(WHO.builder(), { map: emptyMap('2026-12-25'), focus: undefined });
    const p = await screen.findByRole('region', { name: 'Create an entry' });
    expect(screen.getByRole('heading', { name: 'The audited file is empty' })).toBeTruthy();
    for (const [kind, hint] of [
      ['area', 'Create a continent first.'],
      ['subzone', 'Create an area first.'],
      ['room', 'Create a subzone first: a room has to belong to one.'],
    ] as const) {
      fireEvent.change(within(p).getByLabelText('What to create'), { target: { value: kind } });
      expect(within(p).getByText(hint)).toBeTruthy();
      expect((within(p).getByRole('button', { name: 'Create' }) as HTMLButtonElement).disabled).toBe(true);
    }
    fireEvent.change(within(p).getByLabelText('What to create'), { target: { value: 'continent' } });
    type('Name', 'Northreach');
    await act(async () => create());
    expect(await screen.findByRole('heading', { name: 'Northreach' })).toBeTruthy();
  });

  it('shows no create panel on the empty page to anyone else', async () => {
    renderEditor(WHO.trusted(), { map: emptyMap('2026-12-25'), focus: undefined });
    await screen.findByRole('heading', { name: 'The audited file is empty' });
    expect(panel()).toBeNull();
  });
});
