import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import MapPage from './MapPage.js';

type TestRoom = { vnum: number; name: string; exits: { door: number; toVnum: number }[] };

describe('MapPage add room, place it and link it from the drop', () => {
  const ROOM_A = 'room #100 Room A';
  const ROOM_B = 'room #101 Room B';
  const NEW_ROOM = 'room #102 A New Room';
  const doc = (rev: number, positions: Record<string, { x: number; y: number }>) => ({
    rev,
    updatedAt: '2026-12-24T00:00:00.000Z',
    positions,
  });
  const fullRoom = (r: TestRoom) => ({
    vnum: r.vnum,
    name: r.name,
    description: '',
    areaNumber: 0,
    roomFlags: 0,
    sectorType: 0,
    exits: r.exits.map((e) => ({ door: e.door, description: '', keyword: '', locks: 0, key: 0, toVnum: e.toVnum })),
    extraDescrs: [],
  });

  // The "disk": the area file the mocked server holds. A saved PUT replaces it, so the refetch after a save shows the new rooms.
  let disk: { rooms: TestRoom[]; minVnum: number; maxVnum: number };
  let personalGet: { status: number; body: unknown };
  let personalPut: { status: number; body: unknown }[];
  let areaPutStatus: number;
  let requests: { method: string; url: string; body?: unknown }[];
  let confirmSpy: jest.SpyInstance;

  const areaBody = () => ({
    sections: [
      {
        kind: 'area',
        fileName: 'tiny.are',
        name: 'Tiny',
        credits: '{ 1 50} Test  Tiny',
        minVnum: disk.minVnum,
        maxVnum: disk.maxVnum,
      },
      { kind: 'rooms', rooms: disk.rooms.map(fullRoom) },
    ],
  });
  const mapBody = () => ({
    file: 'tiny.are',
    name: 'Tiny',
    minVnum: disk.minVnum,
    maxVnum: disk.maxVnum,
    rooms: disk.rooms.map((r) => ({ vnum: r.vnum, name: r.name, sectorType: 0, exits: r.exits })),
  });

  beforeEach(() => {
    disk = {
      minVnum: 100,
      maxVnum: 199,
      rooms: [
        { vnum: 100, name: 'Room A', exits: [] },
        { vnum: 101, name: 'Room B', exits: [] },
      ],
    };
    personalGet = { status: 200, body: { file: 'tiny.are', personal: null } };
    personalPut = [];
    areaPutStatus = 200;
    requests = [];
    // One client pixel is one SVG unit, so a pointer delta in pixels is a delta in map units (jsdom has no layout).
    jest.spyOn(SVGSVGElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: SVGSVGElement) {
      const [, , w, h] = (this.getAttribute('viewBox') ?? '0 0 1 1').split(' ').map(Number);
      return { left: 0, top: 0, right: w, bottom: h, width: w, height: h, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    (SVGSVGElement.prototype as unknown as Record<string, unknown>).setPointerCapture = jest.fn();
    (SVGSVGElement.prototype as unknown as Record<string, unknown>).releasePointerCapture = jest.fn();
    confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true);
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const reply = (status: number, body: unknown) =>
        ({ ok: status < 400, status, statusText: `status ${status}`, json: async () => body }) as unknown as Response;
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      requests.push({ method, url, body });
      if (url.endsWith('/api/capabilities')) return reply(200, { writeEnabled: true });
      if (url.endsWith('/api/areas')) return reply(200, { areas: [{ file: 'tiny.are', name: 'Tiny' }] });
      if (url.endsWith('/api/map/tiny.are')) return reply(200, mapBody());
      if (url.endsWith('/api/areas/tiny.are/preview')) {
        return reply(200, {
          text: '#AREA\n...',
          diff: { identical: false, start: 5, removed: [] as string[], added: ['#102'] },
        });
      }
      if (url.endsWith('/api/areas/tiny.are')) {
        if (method === 'PUT') {
          if (areaPutStatus !== 200) return reply(areaPutStatus, { error: 'conflict' });
          const rooms = (
            body.area.sections.find((s: { kind: string }) => s.kind === 'rooms') as {
              rooms: (TestRoom & { exits: { door: number; toVnum: number }[] })[];
            }
          ).rooms;
          disk = {
            ...disk,
            rooms: rooms.map((r) => ({
              vnum: r.vnum,
              name: r.name,
              exits: r.exits.map((e) => ({ door: e.door, toVnum: e.toVnum })),
            })),
          };
          return reply(200, { saved: true, backupPath: null, hash: 'h2' });
        }
        return reply(200, { file: 'tiny.are', area: areaBody(), baseHash: 'h1' });
      }
      if (url.endsWith('/layout/personal')) {
        if (method === 'PUT') {
          const next = personalPut.shift();
          return next ? reply(next.status, next.body) : reply(200, { file: 'tiny.are', personal: doc(1, {}) });
        }
        return reply(personalGet.status, personalGet.body);
      }
      if (url.endsWith('/layout')) return reply(200, { file: 'tiny.are', shared: null });
      throw new Error(`unexpected fetch ${url}`);
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete (SVGSVGElement.prototype as unknown as Record<string, unknown>).setPointerCapture;
    delete (SVGSVGElement.prototype as unknown as Record<string, unknown>).releasePointerCapture;
  });

  const pointer = (el: Element, type: string, x: number, y: number) => {
    const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
    Object.defineProperty(ev, 'pointerId', { value: 1 });
    fireEvent(el, ev);
  };
  const svg = () => screen.getByRole('img', { name: 'Map of tiny.are' });
  const rectOf = (name: string) => {
    const rect = screen.getByRole('button', { name }).querySelector('rect') as SVGRectElement;
    return { x: Number(rect.getAttribute('x')), y: Number(rect.getAttribute('y')) };
  };
  const dragRoom = (name: string, dx: number, dy: number) => {
    pointer(screen.getByRole('button', { name }), 'pointerdown', 100, 100);
    pointer(svg(), 'pointermove', 100 + dx / 2, 100 + dy / 2);
    pointer(svg(), 'pointermove', 100 + dx, 100 + dy);
    pointer(svg(), 'pointerup', 100 + dx, 100 + dy);
  };

  async function enterEditMode() {
    render(<MapPage />);
    await screen.findByRole('button', { name: ROOM_A });
    fireEvent.click(screen.getByRole('button', { name: 'Edit exits' }));
    await waitFor(() =>
      expect((screen.getByRole('button', { name: '+ Add room' }) as HTMLButtonElement).disabled).toBe(false),
    );
  }
  async function enterMoveMode() {
    await enterEditMode();
    fireEvent.click(screen.getByRole('radio', { name: 'Move' }));
  }

  describe('+ Add room', () => {
    it('is not offered in view mode, and is off with the reason while the area loads for editing', async () => {
      render(<MapPage />);
      await screen.findByRole('button', { name: ROOM_A });
      expect(screen.queryByRole('button', { name: '+ Add room' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Edit exits' }));
      const add = screen.getByRole('button', { name: '+ Add room' }) as HTMLButtonElement;
      expect(add.disabled).toBe(true);
      expect(add.title).toBe('The area is still loading');
      await waitFor(() => expect(add.disabled).toBe(false));
    });

    it('stages the room with the next free number and a spot near the middle, selects it and switches to Move', async () => {
      await enterEditMode();
      fireEvent.click(screen.getByRole('button', { name: '+ Add room' }));
      expect(await screen.findByRole('button', { name: NEW_ROOM })).toBeTruthy();
      expect(screen.getByText('Add room #102')).toBeTruthy(); // the exit tray: the area change
      expect(screen.getByText('Move #102 A New Room to (0, 1)')).toBeTruthy(); // the room tray: its place, between the two rooms
      expect(rectOf(NEW_ROOM)).toEqual({ x: 40, y: 140 });
      expect(screen.getByRole('button', { name: NEW_ROOM }).getAttribute('class')).toContain('mb-map-room--selected');
      expect((screen.getByRole('radio', { name: 'Move' }) as HTMLInputElement).checked).toBe(true);
    });

    it('a second add takes the next number after the staged one, on the next free cell', async () => {
      await enterEditMode();
      fireEvent.click(screen.getByRole('button', { name: '+ Add room' }));
      fireEvent.click(screen.getByRole('button', { name: '+ Add room' }));
      expect(await screen.findByRole('button', { name: 'room #103 A New Room' })).toBeTruthy();
      expect(screen.getByText('Add room #103')).toBeTruthy();
      const first = rectOf(NEW_ROOM);
      const second = rectOf('room #103 A New Room');
      expect(second).not.toEqual(first);
    });

    it('with no free room number stages nothing and says so', async () => {
      disk.maxVnum = 101;
      await enterEditMode();
      fireEvent.click(screen.getByRole('button', { name: '+ Add room' }));
      expect(screen.getByText(/no free room number left in its range/)).toBeTruthy();
      expect(screen.queryByText(/staged change/)).toBeNull();
      expect(screen.queryByText(/staged room move/)).toBeNull();
    });

    it('where moving is not possible it still adds the room and says the generated layout places it', async () => {
      await enterEditMode();
      fireEvent.change(screen.getByRole('combobox', { name: 'Layout' }), { target: { value: 'shared' } });
      fireEvent.click(screen.getByRole('button', { name: '+ Add room' }));
      expect(await screen.findByRole('button', { name: NEW_ROOM })).toBeTruthy();
      expect(
        screen.getByText(
          /added room #102: it stays where the generated layout puts it \(Switch the Layout to Mine to move rooms\)/,
        ),
      ).toBeTruthy();
      expect(screen.queryByText(/staged room move/)).toBeNull();
    });

    it('undoing the staged room also removes its staged move, and Discard all does too', async () => {
      await enterEditMode();
      fireEvent.click(screen.getByRole('button', { name: '+ Add room' }));
      await screen.findByText('Move #102 A New Room to (0, 1)');
      fireEvent.click(screen.getByRole('button', { name: 'Undo staged change 1' }));
      expect(screen.queryByText(/staged room move/)).toBeNull();
      expect(screen.queryByRole('button', { name: NEW_ROOM })).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: '+ Add room' }));
      await screen.findByText('Move #102 A New Room to (0, 1)');
      fireEvent.click(screen.getByRole('button', { name: 'Discard all' }));
      expect(screen.queryByText(/staged room move/)).toBeNull();
      expect(screen.queryByText(/staged change/)).toBeNull();
    });

    it('keeps the move of an existing room when a new room is undone', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 340, 0); // (2, 0)
      fireEvent.click(screen.getByRole('button', { name: '+ Add room' }));
      await screen.findByText('2 staged room moves');
      fireEvent.click(screen.getByRole('button', { name: 'Undo staged change 1' }));
      expect(screen.getByText('1 staged room move')).toBeTruthy();
      expect(screen.getByText('Move #100 Room A to (2, 0)')).toBeTruthy();
    });

    it('turns the layout Save off until the new rooms are saved, with the reason', async () => {
      await enterEditMode();
      fireEvent.click(screen.getByRole('button', { name: '+ Add room' }));
      const save = (await screen.findByRole('button', { name: 'Save layout (1)' })) as HTMLButtonElement;
      expect(save.disabled).toBe(true);
      expect(save.title).toBe('Save the new rooms first: Save in the staged exit changes also saves their positions');
    });
  });

  describe('linking from the drop', () => {
    it('a drop next to a room opens the exit popover from that room, prefilled with the direction', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 170, 100); // room A to (1, 1): one cell diagonally from room B at (0, 2)
      expect(await screen.findByRole('dialog', { name: 'Create exit' })).toBeTruthy();
      expect(screen.getByText('#101 → #100')).toBeTruthy();
      expect((screen.getByLabelText('Exit direction') as HTMLSelectElement).value).toBe('6'); // north-east
    });

    it('accepting the popover stages the exit beside the move', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 170, 100);
      await screen.findByRole('dialog', { name: 'Create exit' });
      fireEvent.click(screen.getByRole('button', { name: 'Create' }));
      expect(await screen.findByText('1 staged change')).toBeTruthy();
      expect(screen.getByText(/Add northeast exit: Room B \(#101\) → Room A \(#100\) \(two-way\)/)).toBeTruthy();
      expect(screen.getByText('Move #100 Room A to (1, 1)')).toBeTruthy();
    });

    it('Escape leaves the room unlinked: the move stays, no exit is staged', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 170, 100);
      await screen.findByRole('dialog', { name: 'Create exit' });
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('dialog', { name: 'Create exit' })).toBeNull();
      expect(screen.queryByText(/staged change/)).toBeNull();
      expect(screen.getByText('Move #100 Room A to (1, 1)')).toBeTruthy();
    });

    it('a drop away from every room opens nothing', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 340, 0); // (2, 0): two cells from room B
      expect(screen.getByText('Move #100 Room A to (2, 0)')).toBeTruthy();
      expect(screen.queryByRole('dialog', { name: 'Create exit' })).toBeNull();
    });

    it('a drop next to a room it is already linked to offers no second link', async () => {
      disk.rooms = [
        { vnum: 100, name: 'Room A', exits: [{ door: 1, toVnum: 101 }] },
        { vnum: 101, name: 'Room B', exits: [{ door: 3, toVnum: 100 }] },
      ];
      await enterMoveMode();
      dragRoom(ROOM_A, 0, 100); // room A (0,0) to (0,1): beside room B at (1,0), already joined by an exit
      expect(screen.getByText('Move #100 Room A to (0, 1)')).toBeTruthy();
      expect(screen.queryByRole('dialog', { name: 'Create exit' })).toBeNull();
    });

    it('with two rooms in reach the nearest one is linked', async () => {
      disk.rooms = [
        { vnum: 100, name: 'Room A', exits: [] },
        { vnum: 101, name: 'Room B', exits: [] },
        { vnum: 102, name: 'Room C', exits: [] },
      ];
      await enterMoveMode();
      fireEvent.click(screen.getByRole('checkbox', { name: 'Snap to grid' }));
      // rooms sit at (0,0), (0,2), (0,4): room C goes to (0, 1.3): 1.3 from room A, 0.7 from room B
      dragRoom('room #102 Room C', 0, -270);
      expect(await screen.findByRole('dialog', { name: 'Create exit' })).toBeTruthy();
      expect(screen.getByText('#101 → #102')).toBeTruthy();
    });

    it('with two rooms equally near, the lowest room number is linked', async () => {
      disk.rooms = [
        { vnum: 100, name: 'Room A', exits: [] },
        { vnum: 101, name: 'Room B', exits: [] },
        { vnum: 102, name: 'Room C', exits: [] },
      ];
      await enterMoveMode();
      dragRoom(ROOM_A, 0, 300); // room A to (0, 3): one cell from room B (0,2) and room C (0,4)
      expect(await screen.findByRole('dialog', { name: 'Create exit' })).toBeTruthy();
      expect(screen.getByText('#101 → #100')).toBeTruthy();
    });

    it('an arrow key that lands next to a room offers the link as well', async () => {
      await enterMoveMode();
      fireEvent.keyDown(screen.getByRole('button', { name: ROOM_A }), { key: 'ArrowDown' }); // (0, 1) is beside room B at (0, 2)
      expect(await screen.findByRole('dialog', { name: 'Create exit' })).toBeTruthy();
      expect(screen.getByText('#101 → #100')).toBeTruthy();
    });
  });

  describe('an area with no rooms', () => {
    beforeEach(() => {
      disk.rooms = [];
    });

    it('says so in view mode', async () => {
      render(<MapPage />);
      expect(await screen.findByText('This area has no rooms yet.')).toBeTruthy();
      expect(screen.queryByRole('img', { name: 'Map of tiny.are' })).toBeNull();
    });

    it('shows the canvas in edit mode with a hint, and the first room can be added and placed', async () => {
      render(<MapPage />);
      await screen.findByText('This area has no rooms yet.');
      fireEvent.click(screen.getByRole('button', { name: 'Edit exits' }));
      expect(
        await screen.findByText('This area has no rooms yet: use + Add room to place the first one.'),
      ).toBeTruthy();
      expect(svg()).toBeTruthy();
      await waitFor(() =>
        expect((screen.getByRole('button', { name: '+ Add room' }) as HTMLButtonElement).disabled).toBe(false),
      );
      fireEvent.click(screen.getByRole('button', { name: '+ Add room' }));
      expect(await screen.findByRole('button', { name: 'room #100 A New Room' })).toBeTruthy();
      expect(screen.getByText('Move #100 A New Room to (0, 0)')).toBeTruthy();
      expect(screen.queryByText('This area has no rooms yet: use + Add room to place the first one.')).toBeNull();
    });
  });

  describe('saving', () => {
    async function stageNewRoom() {
      await enterEditMode();
      fireEvent.click(screen.getByRole('button', { name: '+ Add room' }));
      await screen.findByText('Move #102 A New Room to (0, 1)');
    }
    const confirmSave = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save (1)' }));
      await screen.findByText('Preview — exact file that would be written');
      fireEvent.click(screen.getByRole('button', { name: 'Confirm save' }));
    };

    it('saves the area first, then the positions of its rooms, and clears both trays', async () => {
      await stageNewRoom();
      personalPut = [{ status: 200, body: { file: 'tiny.are', personal: doc(1, { '102': { x: 0, y: 1 } }) } }];
      await confirmSave();
      await screen.findByText('saved tiny.are and your layout');
      const order = requests
        .filter((r) => r.method === 'PUT')
        .map((r) => (r.url.endsWith('/layout/personal') ? 'personal' : 'area'));
      expect(order).toEqual(['area', 'personal']);
      const personal = requests.find((r) => r.method === 'PUT' && r.url.endsWith('/layout/personal'));
      expect(personal?.body).toEqual({ baseRev: null, positions: { '102': { x: 0, y: 1 } } });
      expect(screen.queryByText(/staged room move/)).toBeNull();
      expect(screen.queryByText(/staged change/)).toBeNull();
      expect(screen.getByRole('button', { name: NEW_ROOM })).toBeTruthy();
      expect(rectOf(NEW_ROOM)).toEqual({ x: 40, y: 140 });
    });

    it('saves only the area when no move is staged', async () => {
      await enterEditMode();
      fireEvent.click(screen.getByRole('radio', { name: 'Connect' }));
      pointer(screen.getByRole('button', { name: ROOM_A }), 'pointerdown', 0, 0);
      pointer(screen.getByRole('button', { name: ROOM_B }), 'pointerup', 0, 200);
      await screen.findByRole('dialog', { name: 'Create exit' });
      fireEvent.click(screen.getByRole('button', { name: 'Create' }));
      await screen.findByText('1 staged change');
      await confirmSave();
      await screen.findByText(/^saved tiny\.are$/);
      expect(requests.some((r) => r.method === 'PUT' && r.url.endsWith('/layout/personal'))).toBe(false);
    });

    it('when the layout save fails after the area saved, the area stays saved and the moves stay for a retry', async () => {
      await stageNewRoom();
      personalPut = [{ status: 500, body: { error: 'disk on fire' } }];
      await confirmSave();
      await screen.findByText(
        /saved tiny\.are, but saving your layout failed: disk on fire\. Your room moves are kept: use Save layout to retry/,
      );
      expect(screen.queryByText(/staged change/)).toBeNull(); // the area change is on disk
      expect(screen.getByText('Move #102 A New Room to (0, 1)')).toBeTruthy();
      const retry = screen.getByRole('button', { name: 'Save layout (1)' }) as HTMLButtonElement;
      expect(retry.disabled).toBe(false);
      personalPut = [{ status: 200, body: { file: 'tiny.are', personal: doc(1, { '102': { x: 0, y: 1 } }) } }];
      fireEvent.click(retry);
      await screen.findByText('saved your layout');
      expect(screen.queryByText(/staged room move/)).toBeNull();
    });

    it('a 409 on the layout save after the area saved says so and keeps the moves', async () => {
      await stageNewRoom();
      personalPut = [{ status: 409, body: { error: 'moved on', currentRev: 3 } }];
      personalGet = { status: 200, body: { file: 'tiny.are', personal: doc(3, {}) } };
      await confirmSave();
      await screen.findByText(/saved tiny\.are, but your personal layout was changed somewhere else/);
      expect(screen.getByText('Move #102 A New Room to (0, 1)')).toBeTruthy();
    });

    it('a 409 on the area save, then Reload from disk, drops the moves of rooms that are gone and says so', async () => {
      await stageNewRoom();
      areaPutStatus = 409;
      await confirmSave();
      await screen.findByRole('alert', { name: 'Save conflict' });
      expect(screen.getByText('Move #102 A New Room to (0, 1)')).toBeTruthy(); // intact through the conflict
      areaPutStatus = 200;
      fireEvent.click(screen.getByRole('button', { name: /Reload from disk/ }));
      await screen.findByText(
        /reloaded tiny\.are from disk — your staged exit changes were discarded, and 1 staged room move of rooms that no longer exist/,
      );
      expect(screen.queryByText(/^\d+ staged room moves?$/)).toBeNull();
      expect(confirmSpy).toHaveBeenCalled();
    });

    it('Reload from disk keeps the moves of rooms that still exist, and names no drop', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 340, 0); // (2, 0): the room exists on disk
      pointer(screen.getByRole('button', { name: ROOM_B }), 'pointerdown', 0, 0);
      pointer(screen.getByRole('button', { name: ROOM_B }), 'pointerup', 0, 0);
      fireEvent.click(screen.getByRole('radio', { name: 'Connect' }));
      pointer(screen.getByRole('button', { name: ROOM_A }), 'pointerdown', 0, 0);
      pointer(screen.getByRole('button', { name: ROOM_B }), 'pointerup', 0, 200);
      await screen.findByRole('dialog', { name: 'Create exit' });
      fireEvent.click(screen.getByRole('button', { name: 'Create' }));
      await screen.findByText('1 staged change');
      areaPutStatus = 409;
      await confirmSave();
      await screen.findByRole('alert', { name: 'Save conflict' });
      areaPutStatus = 200;
      fireEvent.click(screen.getByRole('button', { name: /Reload from disk/ }));
      await screen.findByText(/^reloaded tiny\.are from disk — your staged exit changes were discarded$/);
      expect(screen.getByText('Move #100 Room A to (2, 0)')).toBeTruthy();
    });

    it('Save anyway after a conflict then saves the positions too', async () => {
      await stageNewRoom();
      areaPutStatus = 409;
      await confirmSave();
      await screen.findByRole('alert', { name: 'Save conflict' });
      areaPutStatus = 200;
      personalPut = [{ status: 200, body: { file: 'tiny.are', personal: doc(1, { '102': { x: 0, y: 1 } }) } }];
      fireEvent.click(screen.getByRole('button', { name: /Save anyway/ }));
      await screen.findByText('saved tiny.are over the conflicting version and your layout');
      expect(screen.queryByText(/staged room move/)).toBeNull();
    });

    it('turns + Add room off while a save conflict is open', async () => {
      await stageNewRoom();
      areaPutStatus = 409;
      await confirmSave();
      await screen.findByRole('alert', { name: 'Save conflict' });
      const add = screen.getByRole('button', { name: '+ Add room' }) as HTMLButtonElement;
      expect(add.disabled).toBe(true);
      expect(add.title).toBe('Resolve the save conflict first');
    });
  });
});
