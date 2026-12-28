import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { parseBuilderLayout, type MapFile, type Room } from '@shatteredarchive/shattered-maps-core';
import { candidatesMap } from '../../testing/neutralFixtures';
import NeutralApp from '../NeutralApp';
import { initialState, neutralReducer, type NeutralAction, type NeutralState } from '../store';

/** The layout panel inside the whole Mapper (so the notice a dispatch leaves is visible), on a map whose rooms have room numbers. */

const golden = fs.readFileSync(
  path.join(process.cwd(), '../../services/shattered-maps-core/src/builder-layout.golden.json'),
  'utf8',
);
const roomsOf = (map: MapFile): Room[] =>
  map.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms)));
const textFile = (name: string, text: string) => ({
  name,
  arrayBuffer: async () => new TextEncoder().encode(text).buffer as ArrayBuffer,
});

/** r-gate is number 100 at (0,0), r-barn 101 at (5,5), r-well 205 at (4,4); the golden layout puts them at (0,0), (1,0) and (-2,3). */
function numberedState(...actions: NeutralAction[]): NeutralState {
  const map = candidatesMap();
  const rooms = roomsOf(map);
  const set = (id: string, vnum: number, x: number, y: number) => {
    const room = rooms.find((r) => r.id === id) as Room;
    room.vnum = vnum;
    room.coords = { x, y };
  };
  set('r-gate', 100, 0, 0);
  set('r-barn', 101, 5, 5);
  set('r-well', 205, 4, 4);
  return [
    { type: 'open-audited', map } as NeutralAction,
    { type: 'focus', focus: { level: 'area', id: 'a-farm' } } as NeutralAction,
    ...actions,
  ].reduce(neutralReducer, initialState());
}

const show = (state: NeutralState) => render(<NeutralApp initial={state} />);
const load = async (name: string, text: string) => {
  fireEvent.change(screen.getByLabelText('Load a layout file'), { target: { files: [textFile(name, text)] } });
};
const panel = () => screen.getByRole('region', { name: 'Layout files' });

beforeEach(() => {
  localStorage.clear();
});

describe('loading a layout file', () => {
  it("shows what the file would do before anything changes, then applies it on the curator's word", async () => {
    show(numberedState());
    await load('tiny.layout.json', golden);
    const report = await within(panel()).findByRole('status');
    expect(report.textContent).toContain('tiny.layout.json is the layout of tiny.are: 3 rooms.');
    expect(report.textContent).toContain('2 would move, 1 is already there.');
    expect(report.textContent).toContain('Areas changed: a-farm.');
    expect(screen.queryByText(/Placed 2 rooms/)).toBeNull();

    fireEvent.click(within(panel()).getByRole('button', { name: 'Apply to the audited map' }));
    expect(await screen.findByText('Placed 2 rooms from tiny.layout.json.')).toBeTruthy();
    expect(within(panel()).queryByRole('button', { name: 'Apply to the audited map' })).toBeNull();
  });

  it('lists the room numbers that match no room, and changes nothing on Cancel', async () => {
    show(numberedState());
    await load('tiny.layout.json', golden.replace('"vnum": 205', '"vnum": 777'));
    const report = await within(panel()).findByRole('status');
    expect(report.textContent).toContain('1 room number matched no room of the audited map (777).');
    fireEvent.click(within(panel()).getByRole('button', { name: 'Cancel' }));
    expect(within(panel()).queryByRole('status')).toBeNull();
    expect(screen.queryByText(/Placed/)).toBeNull();
  });

  it('turns Apply off when no room would move', async () => {
    show(numberedState());
    await load('same.layout.json', golden.replace('"vnum": 101', '"vnum": 900').replace('"vnum": 205', '"vnum": 901'));
    await within(panel()).findByRole('status');
    expect(
      (within(panel()).getByRole('button', { name: 'Apply to the audited map' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it.each([
    ['text that is not JSON', 'not json', 'the file is not valid JSON'],
    ['another format', golden.replace('shattered-room-layout', 'other'), 'not a shattered-room-layout file'],
    [
      'a newer version',
      golden.replace('"version": 1', '"version": 2'),
      'the file is version 2, newer than the version 1 this tool reads',
    ],
    [
      'a position that is not a whole cell',
      golden.replace('"x": 1,', '"x": 1.5,'),
      'room 101: x must be a whole number',
    ],
    ['a room listed twice', golden.replace('"vnum": 101', '"vnum": 100'), 'room 100 appears twice'],
  ])('refuses %s with its own message and offers nothing to apply', async (_name, text, message) => {
    show(numberedState());
    await load('bad.layout.json', text);
    const alert = await within(panel()).findByRole('alert');
    expect(alert.textContent).toBe(`bad.layout.json: ${message}`);
    expect(within(panel()).queryByRole('button', { name: 'Apply to the audited map' })).toBeNull();
    expect(screen.queryByText(/Placed/)).toBeNull();
  });

  it('says so when the file cannot be read, and forgets an earlier file that was waiting', async () => {
    show(numberedState());
    await load('tiny.layout.json', golden);
    await within(panel()).findByRole('status');
    fireEvent.change(screen.getByLabelText('Load a layout file'), {
      target: {
        files: [{ name: 'broken.layout.json', arrayBuffer: async () => Promise.reject(new Error('disk gone')) }],
      },
    });
    expect((await within(panel()).findByRole('alert')).textContent).toBe('broken.layout.json: disk gone');
    expect(within(panel()).queryByRole('status')).toBeNull();
  });

  it('says so when the file fails to read with something that is not an error, and writes "room" for one', async () => {
    show(numberedState());
    fireEvent.change(screen.getByLabelText('Load a layout file'), {
      target: { files: [{ name: 'odd.layout.json', arrayBuffer: async () => Promise.reject('nope') }] },
    });
    expect((await within(panel()).findByRole('alert')).textContent).toBe('odd.layout.json: the file could not be read');
    await load(
      'one.layout.json',
      golden
        .replace(/\{ "vnum": 100.*\n/, '')
        .replace(/\{ "vnum": 205.*\n/, '')
        .replace('"x": 1, "y": 0 },', '"x": 1, "y": 0 }'),
    );
    const report = await within(panel()).findByRole('status');
    expect(report.textContent).toContain('is the layout of tiny.are: 1 room.');
    expect(report.textContent).toContain('1 would move, 0 are already there.');
  });

  it('ignores a cancelled pick', async () => {
    show(numberedState());
    fireEvent.change(screen.getByLabelText('Load a layout file'), { target: { files: [] } });
    await waitFor(() => expect(within(panel()).queryByRole('alert')).toBeNull());
    expect(within(panel()).queryByRole('status')).toBeNull();
  });
});

describe('exporting a layout file', () => {
  const blobs: Blob[] = [];
  const names: string[] = [];
  const read = (b: Blob): Promise<string> =>
    new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.readAsText(b);
    });
  const state = () => {
    // the golden positions on the three numbered rooms
    const s = numberedState();
    const rooms = roomsOf(s.audited);
    const put = (id: string, x: number, y: number) => ((rooms.find((r) => r.id === id) as Room).coords = { x, y });
    put('r-gate', 0, 0);
    put('r-barn', 1, 0);
    put('r-well', -2, 3);
    return s;
  };

  beforeEach(() => {
    blobs.length = 0;
    names.length = 0;
    Object.assign(URL, {
      createObjectURL: jest.fn((b: Blob) => {
        blobs.push(b);
        return 'blob:test';
      }),
      revokeObjectURL: jest.fn(),
    });
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
  });

  it('asks for a zoom to an area at the other levels', () => {
    show(numberedState({ type: 'focus', focus: { level: 'continent', id: 'c-green' } }));
    expect(within(panel()).getByText('Zoom to an area of the audited map to export its layout.')).toBeTruthy();
    expect(within(panel()).queryByRole('button', { name: 'Export layout' })).toBeNull();
  });

  it("downloads the focused area as the Builder's exact text, named after the file it is for", async () => {
    show(state());
    const field = within(panel()).getByLabelText('Builder file the layout is for') as HTMLInputElement;
    expect(field.value).toBe('a-farm.are');
    fireEvent.change(field, { target: { value: 'tiny.are' } });
    fireEvent.click(within(panel()).getByRole('button', { name: 'Export layout' }));
    expect(names).toEqual(['tiny.layout.json']);
    expect(await read(blobs[0])).toBe(golden);
    expect(within(panel()).getByRole('status').textContent).toBe(
      "Exported 3 rooms, 1 left out (no room number or position). Import it in the Builder's Map tab.",
    );
    expect(parseBuilderLayout(await read(blobs[0])).ok).toBe(true);
  });

  it('says how many positions were rounded, and says so when there is nothing to export', async () => {
    const s = state();
    (roomsOf(s.audited).find((r) => r.id === 'r-well') as Room).coords = { x: -1.6, y: 3 };
    const { unmount } = show(s);
    fireEvent.click(within(panel()).getByRole('button', { name: 'Export layout' }));
    expect(within(panel()).getByRole('status').textContent).toContain(', 1 rounded to a whole cell.');
    unmount();

    const bare = numberedState();
    for (const r of roomsOf(bare.audited)) delete r.vnum;
    show(bare);
    fireEvent.click(within(panel()).getByRole('button', { name: 'Export layout' }));
    expect(within(panel()).getByRole('status').textContent).toMatch(
      /^Nothing to export: no room of this area has both a room number and a position \(\d+ left out\)\.$/,
    );
    expect(blobs).toHaveLength(1); // only the first export wrote a file
  });

  it('writes "1 room" for a single room', () => {
    const s = state();
    for (const subzone of s.audited.continents[0].areas[0].subzones)
      subzone.rooms = subzone.rooms.filter((r) => r.id === 'r-gate');
    show(s);
    fireEvent.click(within(panel()).getByRole('button', { name: 'Export layout' }));
    expect(within(panel()).getByRole('status').textContent).toBe(
      "Exported 1 room. Import it in the Builder's Map tab.",
    );
  });

  it('refuses a name the Builder would not take and writes no file', () => {
    show(state());
    fireEvent.change(within(panel()).getByLabelText('Builder file the layout is for'), { target: { value: '../x' } });
    fireEvent.click(within(panel()).getByRole('button', { name: 'Export layout' }));
    expect(within(panel()).getByRole('alert').textContent).toContain('is not a file name the Builder accepts');
    expect(blobs).toHaveLength(0);
  });

  it('is not offered while the candidates are shown', () => {
    show(numberedState({ type: 'open-candidates', map: candidatesMap(), name: 'azah.json' }));
    expect(within(panel()).queryByRole('button', { name: 'Export layout' })).toBeNull();
  });
});
