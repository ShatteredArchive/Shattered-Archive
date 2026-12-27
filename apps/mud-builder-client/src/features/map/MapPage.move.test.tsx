import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import MapPage from './MapPage.js';

describe('MapPage Move tool (drag a room to a cell, save it to the personal layout)', () => {
  // Two rooms with no exits: room 100 ("Room A") at cell (0,0) and room 101 ("Room B") at (0,2), as in the drag-to-connect fixture.
  // A room's <rect> sits at x = 40 + cellX * 170 and y = 40 + cellY * 100 (the drawing starts at the cell that was top-left when framed).
  const AREA = {
    sections: [
      {
        kind: 'rooms',
        rooms: [
          {
            vnum: 100,
            name: 'Room A',
            description: '',
            areaNumber: 0,
            roomFlags: 0,
            sectorType: 0,
            exits: [],
            extraDescrs: [],
          },
          {
            vnum: 101,
            name: 'Room B',
            description: '',
            areaNumber: 0,
            roomFlags: 0,
            sectorType: 0,
            exits: [],
            extraDescrs: [],
          },
        ],
      },
    ],
  };
  const MAP = {
    file: 'tiny.are',
    name: 'Tiny',
    minVnum: 100,
    maxVnum: 199,
    rooms: [
      { vnum: 100, name: 'Room A', sectorType: 0, exits: [] },
      { vnum: 101, name: 'Room B', sectorType: 0, exits: [] },
    ],
  };
  const ROOM_A = 'room #100 Room A';
  const ROOM_B = 'room #101 Room B';
  const doc = (rev: number, positions: Record<string, { x: number; y: number }>) => ({
    rev,
    updatedAt: '2026-12-24T00:00:00.000Z',
    positions,
  });

  type Reply = { status: number; body: unknown };
  let personalGet: Reply;
  let personalPut: Reply[];
  let writeEnabled: boolean;
  let requests: { method: string; url: string; body?: unknown }[];
  let capture: jest.Mock;
  let release: jest.Mock;
  let confirmSpy: jest.SpyInstance;

  beforeEach(() => {
    personalGet = { status: 200, body: { file: 'tiny.are', personal: null } };
    personalPut = [];
    writeEnabled = true;
    requests = [];
    // One client pixel is one SVG unit, so a pointer delta in pixels is a delta in map units (jsdom has no layout).
    jest.spyOn(SVGSVGElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: SVGSVGElement) {
      const [, , w, h] = (this.getAttribute('viewBox') ?? '0 0 1 1').split(' ').map(Number);
      return { left: 0, top: 0, right: w, bottom: h, width: w, height: h, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    capture = jest.fn();
    release = jest.fn();
    (SVGSVGElement.prototype as unknown as Record<string, unknown>).setPointerCapture = capture;
    (SVGSVGElement.prototype as unknown as Record<string, unknown>).releasePointerCapture = release;
    confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true);
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const reply = (status: number, body: unknown) =>
        ({ ok: status < 400, status, statusText: `status ${status}`, json: async () => body }) as unknown as Response;
      requests.push({ method, url, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
      if (url.endsWith('/api/capabilities')) return reply(200, { writeEnabled });
      if (url.endsWith('/api/areas')) return reply(200, { areas: [{ file: 'tiny.are', name: 'Tiny' }] });
      if (url.endsWith('/api/map/tiny.are')) return reply(200, MAP);
      if (url.endsWith('/api/areas/tiny.are')) return reply(200, { file: 'tiny.are', area: AREA, baseHash: 'h1' });
      if (url.endsWith('/layout/personal')) {
        if (method === 'PUT') {
          const next = personalPut.shift();
          return next ? reply(next.status, next.body) : reply(200, { file: 'tiny.are', personal: doc(1, {}) });
        }
        if (method === 'DELETE') return reply(200, { file: 'tiny.are', deleted: true });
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

  const pointer = (el: Element, type: string, x: number, y: number, pointerId = 1) => {
    const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
    Object.defineProperty(ev, 'pointerId', { value: pointerId });
    fireEvent(el, ev);
  };
  const svg = () => screen.getByRole('img', { name: 'Map of tiny.are' });
  const rectOf = (name: string) => {
    const rect = screen.getByRole('button', { name }).querySelector('rect') as SVGRectElement;
    return { x: Number(rect.getAttribute('x')), y: Number(rect.getAttribute('y')) };
  };
  /** Press on a room at client (100, 100), move to the offset in two steps, release. */
  const dragRoom = (name: string, dx: number, dy: number) => {
    pointer(screen.getByRole('button', { name }), 'pointerdown', 100, 100);
    pointer(svg(), 'pointermove', 100 + dx / 2, 100 + dy / 2);
    pointer(svg(), 'pointermove', 100 + dx, 100 + dy);
    pointer(svg(), 'pointerup', 100 + dx, 100 + dy);
  };

  async function enterMoveMode() {
    render(<MapPage />);
    await screen.findByRole('button', { name: ROOM_A });
    fireEvent.click(screen.getByRole('button', { name: 'Edit exits' }));
    await screen.findByRole('radio', { name: 'Move' });
    await waitFor(() => expect((screen.getByRole('radio', { name: 'Move' }) as HTMLInputElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('radio', { name: 'Move' }));
    expect((screen.getByRole('radio', { name: 'Move' }) as HTMLInputElement).checked).toBe(true);
  }

  describe('availability', () => {
    it('has no Tool choice in view mode', async () => {
      render(<MapPage />);
      await screen.findByRole('button', { name: ROOM_A });
      expect(screen.queryByRole('radiogroup', { name: 'Tool' })).toBeNull();
    });

    it('offers Connect (checked) and Move in Edit mode', async () => {
      render(<MapPage />);
      await screen.findByRole('button', { name: ROOM_A });
      fireEvent.click(screen.getByRole('button', { name: 'Edit exits' }));
      expect(((await screen.findByRole('radio', { name: 'Connect' })) as HTMLInputElement).checked).toBe(true);
      expect((screen.getByRole('radio', { name: 'Move' }) as HTMLInputElement).disabled).toBe(false);
    });

    it('turns Move off with the reason while the Layout is not Mine', async () => {
      render(<MapPage />);
      await screen.findByRole('button', { name: ROOM_A });
      fireEvent.click(screen.getByRole('button', { name: 'Edit exits' }));
      await screen.findByRole('radio', { name: 'Move' });
      fireEvent.change(screen.getByRole('combobox', { name: 'Layout' }), { target: { value: 'shared' } });
      const move = screen.getByRole('radio', { name: 'Move' }) as HTMLInputElement;
      expect(move.disabled).toBe(true);
      expect(move.closest('label')?.title).toBe('Switch the Layout to Mine to move rooms');
    });

    it('turns Move off with the reason when there is no personal layout to save into', async () => {
      personalGet = { status: 403, body: { error: 'a personal layout needs a centrally-authenticated account' } };
      render(<MapPage />);
      await screen.findByRole('button', { name: ROOM_A });
      fireEvent.click(screen.getByRole('button', { name: 'Edit exits' }));
      await screen.findByRole('radio', { name: 'Move' });
      const move = screen.getByRole('radio', { name: 'Move' }) as HTMLInputElement;
      expect(move.disabled).toBe(true);
      expect(move.closest('label')?.title).toContain('a personal layout needs a centrally-authenticated account');
    });

    it('falls back to the Connect tool when the Layout is switched away from Mine', async () => {
      await enterMoveMode();
      fireEvent.change(screen.getByRole('combobox', { name: 'Layout' }), { target: { value: 'seed' } });
      expect((screen.getByRole('radio', { name: 'Connect' }) as HTMLInputElement).checked).toBe(true);
      expect(screen.getByText(/drag a room onto another to add an exit/)).toBeTruthy();
    });

    it('says why Move is off when the layers could not be read at all', async () => {
      (globalThis.fetch as jest.Mock).mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response;
        if (url.endsWith('/api/areas')) return json({ areas: [{ file: 'tiny.are', name: 'Tiny' }] });
        if (url.endsWith('/api/map/tiny.are')) return json(MAP);
        if (url.endsWith('/api/areas/tiny.are')) return json({ file: 'tiny.are', area: AREA, baseHash: 'h1' });
        throw new Error(`unexpected fetch ${url}`);
      });
      render(<MapPage />);
      await screen.findByRole('button', { name: ROOM_A });
      fireEvent.click(screen.getByRole('button', { name: 'Edit exits' }));
      const move = (await screen.findByRole('radio', { name: 'Move' })) as HTMLInputElement;
      expect(move.disabled).toBe(true);
      expect(move.closest('label')?.title).toBe('Moving rooms needs a personal layout: it could not be read');
    });
  });

  describe('dragging a room', () => {
    it('snap on: a drag by a known distance lands on the exact nearest cell', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 200, 130); // 1.18 cells right, 1.3 down: nearest cell (1, 1)
      expect(rectOf(ROOM_A)).toEqual({ x: 210, y: 140 });
      expect(screen.getByText('1 staged room move')).toBeTruthy();
      expect(screen.getByText('Move #100 Room A to (1, 1)')).toBeTruthy();
      expect(rectOf(ROOM_B)).toEqual({ x: 40, y: 240 });
    });

    it('snap off: the room stays at the exact free spot (two decimals)', async () => {
      await enterMoveMode();
      fireEvent.click(screen.getByRole('checkbox', { name: 'Snap to grid' }));
      expect((screen.getByRole('checkbox', { name: 'Snap to grid' }) as HTMLInputElement).checked).toBe(false);
      dragRoom(ROOM_A, 85, 50); // exactly half a cell each way
      expect(screen.getByText('Move #100 Room A to (0.5, 0.5)')).toBeTruthy();
      expect(rectOf(ROOM_A)).toEqual({ x: 125, y: 90 });
    });

    it('a drop on a taken cell stages nothing, shows the reason and leaves the room where it was', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 0, 200); // onto room B's cell (0, 2)
      expect(screen.getByText('That cell is taken.')).toBeTruthy();
      expect(screen.queryByText(/staged room move/)).toBeNull();
      expect(rectOf(ROOM_A)).toEqual({ x: 40, y: 40 });
    });

    it('a free-mode drop that overlaps another room is refused like a taken cell', async () => {
      await enterMoveMode();
      fireEvent.click(screen.getByRole('checkbox', { name: 'Snap to grid' }));
      dragRoom(ROOM_A, 0, 160); // (0, 1.6) is 0.4 of a cell from room B: the boxes overlap
      expect(screen.getByText('That spot overlaps another room.')).toBeTruthy();
      expect(screen.queryByText(/staged room move/)).toBeNull();
    });

    it('a drop back on the starting cell stages nothing and says nothing', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 10, 10);
      expect(screen.queryByText(/staged room move/)).toBeNull();
      expect(screen.queryByText('The room is already there.')).toBeNull();
    });

    it('a drop beyond the map limit is refused with the reason', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 170 * 100_001, 0);
      expect(screen.getByText('That is outside the map limit.')).toBeTruthy();
      expect(screen.queryByText(/staged room move/)).toBeNull();
    });

    it('does not capture the pointer for a press that stays within 4 px, and a click stages nothing', async () => {
      await enterMoveMode();
      pointer(screen.getByRole('button', { name: ROOM_A }), 'pointerdown', 100, 100);
      pointer(svg(), 'pointermove', 102, 102);
      pointer(svg(), 'pointerup', 102, 102);
      expect(capture).not.toHaveBeenCalled();
      expect(release).not.toHaveBeenCalled();
      expect(screen.queryByText(/staged room move/)).toBeNull();
    });

    it('captures the pointer once for a drag and releases it on drop', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 170, 100);
      expect(capture).toHaveBeenCalledTimes(1);
      expect(capture).toHaveBeenCalledWith(1);
      expect(release).toHaveBeenCalledTimes(1);
      expect(release).toHaveBeenCalledWith(1);
    });

    it('shows a preview box while dragging: blue over a free cell, red over a taken one', async () => {
      await enterMoveMode();
      pointer(screen.getByRole('button', { name: ROOM_A }), 'pointerdown', 100, 100);
      pointer(svg(), 'pointermove', 270, 200);
      expect(screen.getByRole('img', { name: 'drop here' })).toBeTruthy();
      pointer(svg(), 'pointermove', 100, 300);
      expect(screen.getByRole('img', { name: 'cannot drop here' })).toBeTruthy();
      expect(screen.queryByRole('img', { name: 'drop here' })).toBeNull();
      pointer(svg(), 'pointerup', 100, 300);
      expect(screen.queryByRole('img', { name: 'cannot drop here' })).toBeNull();
    });

    it('Escape cancels a drag in progress without staging anything', async () => {
      await enterMoveMode();
      pointer(screen.getByRole('button', { name: ROOM_A }), 'pointerdown', 100, 100);
      pointer(svg(), 'pointermove', 270, 200);
      expect(screen.getByRole('img', { name: 'drop here' })).toBeTruthy();
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('img', { name: 'drop here' })).toBeNull();
      expect(release).toHaveBeenCalledTimes(1);
      pointer(svg(), 'pointerup', 270, 200);
      expect(screen.queryByText(/staged room move/)).toBeNull();
    });

    it('a cancelled pointer drops the drag without staging anything', async () => {
      await enterMoveMode();
      pointer(screen.getByRole('button', { name: ROOM_A }), 'pointerdown', 100, 100);
      pointer(svg(), 'pointermove', 270, 200);
      pointer(svg(), 'pointercancel', 270, 200);
      expect(screen.queryByRole('img', { name: 'drop here' })).toBeNull();
      expect(release).toHaveBeenCalledTimes(1);
      pointer(svg(), 'pointerup', 270, 200);
      expect(screen.queryByText(/staged room move/)).toBeNull();
    });

    it('a press that leaves the map before the slop is forgotten', async () => {
      await enterMoveMode();
      pointer(screen.getByRole('button', { name: ROOM_A }), 'pointerdown', 100, 100);
      pointer(svg(), 'pointerout', 100, 100);
      pointer(svg(), 'pointermove', 300, 300);
      expect(capture).not.toHaveBeenCalled();
      expect(screen.queryByRole('img', { name: 'drop here' })).toBeNull();
    });

    it('a captured drag survives a pointer leave and still drops', async () => {
      await enterMoveMode();
      pointer(screen.getByRole('button', { name: ROOM_A }), 'pointerdown', 100, 100);
      pointer(svg(), 'pointermove', 270, 200);
      pointer(svg(), 'pointerout', 270, 200);
      pointer(svg(), 'pointerup', 270, 200);
      expect(screen.getByText('Move #100 Room A to (1, 1)')).toBeTruthy();
    });

    it('a move of another pointer does not drag the armed room', async () => {
      await enterMoveMode();
      pointer(screen.getByRole('button', { name: ROOM_A }), 'pointerdown', 100, 100, 1);
      pointer(svg(), 'pointermove', 270, 200, 2);
      expect(capture).not.toHaveBeenCalled();
    });

    it('is not a connect: a press on one room and a release on another opens no exit popover', async () => {
      await enterMoveMode();
      pointer(screen.getByRole('button', { name: ROOM_A }), 'pointerdown', 100, 100);
      pointer(screen.getByRole('button', { name: ROOM_B }), 'pointerup', 100, 300);
      expect(screen.queryByRole('dialog', { name: 'Create exit' })).toBeNull();
    });

    it('the Connect tool still opens the exit popover (unchanged)', async () => {
      render(<MapPage />);
      await screen.findByRole('button', { name: ROOM_A });
      fireEvent.click(screen.getByRole('button', { name: 'Edit exits' }));
      await screen.findByRole('radio', { name: 'Move' });
      await screen.findByRole('button', { name: ROOM_B }); // the map redraws once the area is loaded for editing
      pointer(screen.getByRole('button', { name: ROOM_A }), 'pointerdown', 0, 0);
      pointer(screen.getByRole('button', { name: ROOM_B }), 'pointerup', 0, 200);
      expect(await screen.findByRole('dialog', { name: 'Create exit' })).toBeTruthy();
    });
  });

  describe('the view while rooms move', () => {
    it('does not move when a room is dragged left of the others: the other room keeps its screen point', async () => {
      await enterMoveMode();
      const before = svg().getAttribute('viewBox');
      const roomB = rectOf(ROOM_B);
      dragRoom(ROOM_A, -340, 0); // two cells left of the origin
      expect(screen.getByText('Move #100 Room A to (-2, 0)')).toBeTruthy();
      expect(rectOf(ROOM_A)).toEqual({ x: -300, y: 40 });
      expect(rectOf(ROOM_B)).toEqual(roomB);
      expect(svg().getAttribute('viewBox')).toBe(before);
    });
  });

  describe('keyboard', () => {
    it('an arrow key moves the focused room one cell through the same check', async () => {
      await enterMoveMode();
      fireEvent.keyDown(screen.getByRole('button', { name: ROOM_A }), { key: 'ArrowRight' });
      expect(screen.getByText('Move #100 Room A to (1, 0)')).toBeTruthy();
      expect(rectOf(ROOM_A)).toEqual({ x: 210, y: 40 });
    });

    it('an arrow key onto a taken cell is refused with the reason', async () => {
      await enterMoveMode();
      fireEvent.keyDown(screen.getByRole('button', { name: ROOM_A }), { key: 'ArrowDown' }); // (0, 1)
      fireEvent.keyDown(screen.getByRole('button', { name: ROOM_A }), { key: 'ArrowDown' }); // (0, 2) is room B
      expect(screen.getByText('That cell is taken.')).toBeTruthy();
      expect(screen.getByText('Move #100 Room A to (0, 1)')).toBeTruthy();
    });

    it('other keys do nothing in the Move tool (Enter does not arm an exit)', async () => {
      await enterMoveMode();
      fireEvent.keyDown(screen.getByRole('button', { name: ROOM_A }), { key: 'Enter' });
      fireEvent.keyDown(screen.getByRole('button', { name: ROOM_B }), { key: 'Enter' });
      expect(screen.queryByRole('dialog', { name: 'Create exit' })).toBeNull();
      expect(screen.queryByText(/staged room move/)).toBeNull();
    });
  });

  describe('the tray', () => {
    it('lists each staged move with its own undo, and a second drop of the same room replaces the first', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 170, 100);
      dragRoom(ROOM_B, 170, 0);
      expect(screen.getByText('2 staged room moves')).toBeTruthy();
      dragRoom(ROOM_A, 170, 0); // from (1,1) to (2,1)
      expect(screen.getByText('2 staged room moves')).toBeTruthy();
      expect(screen.getByText('Move #100 Room A to (2, 1)')).toBeTruthy();
      expect(screen.queryByText('Move #100 Room A to (1, 1)')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Undo staged move 1' })); // room B (the older op)
      expect(screen.getByText('1 staged room move')).toBeTruthy();
      expect(rectOf(ROOM_B)).toEqual({ x: 40, y: 240 });
    });

    it('Discard moves puts every room back', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 170, 100);
      fireEvent.click(screen.getByRole('button', { name: 'Discard moves' }));
      expect(screen.queryByText(/staged room move/)).toBeNull();
      expect(rectOf(ROOM_A)).toEqual({ x: 40, y: 40 });
    });

    it('locks the Layout choice while moves are staged', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 170, 100);
      expect((screen.getByRole('combobox', { name: 'Layout' }) as HTMLSelectElement).disabled).toBe(true);
    });

    it('asks before leaving Edit mode with staged moves, and stays when declined', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 170, 100);
      confirmSpy.mockReturnValueOnce(false);
      fireEvent.click(screen.getByRole('button', { name: 'Edit exits' }));
      expect(confirmSpy).toHaveBeenCalledWith('Discard unsaved room moves?');
      expect(screen.getByText('1 staged room move')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Edit exits' }));
      await waitFor(() => expect(screen.queryByText(/staged room move/)).toBeNull());
    });

    it('names both kinds of staged work in the confirm when exits and moves are staged', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 170, 100);
      fireEvent.click(screen.getByRole('radio', { name: 'Connect' }));
      pointer(screen.getByRole('button', { name: ROOM_A }), 'pointerdown', 0, 0);
      pointer(screen.getByRole('button', { name: ROOM_B }), 'pointerup', 0, 200);
      fireEvent.click(await screen.findByRole('button', { name: 'Create' }));
      confirmSpy.mockReturnValueOnce(false);
      fireEvent.click(screen.getByRole('button', { name: 'Edit exits' }));
      expect(confirmSpy).toHaveBeenCalledWith('Discard unsaved exit changes and room moves?');
    });
  });

  describe('saving', () => {
    it('writes the staged positions to the personal layer, names no revision for a first save and clears the tray', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 170, 100);
      personalPut = [{ status: 200, body: { file: 'tiny.are', personal: doc(1, { '100': { x: 1, y: 1 } }) } }];
      fireEvent.click(screen.getByRole('button', { name: 'Save layout (1)' }));
      await screen.findByText('saved your layout');
      const put = requests.find((r) => r.method === 'PUT' && r.url.endsWith('/layout/personal'));
      expect(put?.body).toEqual({ baseRev: null, positions: { '100': { x: 1, y: 1 } } });
      expect(screen.queryByText(/staged room move/)).toBeNull();
      expect(screen.getByText('no shared layout · personal v1')).toBeTruthy();
      expect(rectOf(ROOM_A)).toEqual({ x: 210, y: 140 });
    });

    it('sends the loaded revision and the positions already saved, with the staged ones over them', async () => {
      personalGet = { status: 200, body: { file: 'tiny.are', personal: doc(4, { '101': { x: 3, y: 3 } }) } };
      await enterMoveMode();
      expect(rectOf(ROOM_B)).toEqual({ x: 40 + 3 * 170, y: 40 + 3 * 100 });
      dragRoom(ROOM_A, 170, 100);
      personalPut = [{ status: 200, body: { file: 'tiny.are', personal: doc(5, {}) } }];
      fireEvent.click(screen.getByRole('button', { name: 'Save layout (1)' }));
      await screen.findByText('saved your layout');
      const put = requests.find((r) => r.method === 'PUT' && r.url.endsWith('/layout/personal'));
      expect(put?.body).toEqual({ baseRev: 4, positions: { '100': { x: 1, y: 1 }, '101': { x: 3, y: 3 } } });
    });

    it('a failed save keeps the staged moves and says what went wrong', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 170, 100);
      personalPut = [{ status: 500, body: { error: 'disk on fire' } }];
      fireEvent.click(screen.getByRole('button', { name: 'Save layout (1)' }));
      await screen.findByText('saving your layout failed: disk on fire');
      expect(screen.getByText('1 staged room move')).toBeTruthy();
      expect((screen.getByRole('button', { name: 'Save layout (1)' }) as HTMLButtonElement).disabled).toBe(false);
    });

    it('a 409 reloads the personal layer, keeps the staged moves and saves again against the new revision', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 170, 100);
      personalPut = [{ status: 409, body: { error: 'the layout moved on', currentRev: 5 } }];
      personalGet = { status: 200, body: { file: 'tiny.are', personal: doc(5, { '101': { x: 2, y: 2 } }) } };
      fireEvent.click(screen.getByRole('button', { name: 'Save layout (1)' }));
      await screen.findByText(/your personal layout was changed somewhere else/);
      expect(screen.getByText('1 staged room move')).toBeTruthy();
      expect(screen.getByText('no shared layout · personal v5')).toBeTruthy();
      personalPut = [{ status: 200, body: { file: 'tiny.are', personal: doc(6, {}) } }];
      fireEvent.click(screen.getByRole('button', { name: 'Save layout (1)' }));
      await screen.findByText('saved your layout');
      const puts = requests.filter((r) => r.method === 'PUT' && r.url.endsWith('/layout/personal'));
      expect(puts[1].body).toEqual({ baseRev: 5, positions: { '100': { x: 1, y: 1 }, '101': { x: 2, y: 2 } } });
    });

    it('a 409 whose reload also fails still keeps the staged moves and says to save again', async () => {
      await enterMoveMode();
      dragRoom(ROOM_A, 170, 100);
      personalPut = [{ status: 409, body: { error: 'the layout moved on', currentRev: 5 } }];
      personalGet = { status: 500, body: { error: 'disk on fire' } };
      fireEvent.click(screen.getByRole('button', { name: 'Save layout (1)' }));
      await screen.findByText(/your personal layout was changed somewhere else/);
      expect(screen.getByText('1 staged room move')).toBeTruthy();
      expect(screen.getByText('no shared layout · no personal layout yet')).toBeTruthy();
    });

    it('with writes disabled on the server both the layout Save and Reset are off, with the reason', async () => {
      writeEnabled = false;
      personalGet = { status: 200, body: { file: 'tiny.are', personal: doc(2, {}) } };
      await enterMoveMode();
      await waitFor(() =>
        expect((screen.getByRole('button', { name: 'Reset my layout' }) as HTMLButtonElement).disabled).toBe(true),
      );
      dragRoom(ROOM_A, 170, 100);
      const save = screen.getByRole('button', { name: 'Save layout (1)' }) as HTMLButtonElement;
      expect(save.disabled).toBe(true);
      expect(save.title).toBe('Disk writes are disabled on this server');
      expect((screen.getByRole('button', { name: 'Reset my layout' }) as HTMLButtonElement).title).toBe(
        'Disk writes are disabled on this server',
      );
    });
  });

  describe('Reset my layout', () => {
    beforeEach(() => {
      personalGet = { status: 200, body: { file: 'tiny.are', personal: doc(2, { '100': { x: 4, y: 4 } }) } };
    });

    it('is offered when a personal layout exists, and deletes it after a confirm', async () => {
      await enterMoveMode();
      expect(rectOf(ROOM_A)).toEqual({ x: 40 + 4 * 170, y: 40 + 2 * 100 }); // room B at (0, 2) is the top row
      fireEvent.click(screen.getByRole('button', { name: 'Reset my layout' }));
      await screen.findByText('your personal layout was reset');
      expect(confirmSpy).toHaveBeenCalledWith('Delete your personal layout of tiny.are and go back to the shared one?');
      expect(requests.some((r) => r.method === 'DELETE' && r.url.endsWith('/layout/personal'))).toBe(true);
      expect(screen.getByText('no shared layout · no personal layout yet')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Reset my layout' })).toBeNull();
    });

    it('does nothing when the confirm is declined', async () => {
      await enterMoveMode();
      confirmSpy.mockReturnValueOnce(false);
      fireEvent.click(screen.getByRole('button', { name: 'Reset my layout' }));
      expect(requests.some((r) => r.method === 'DELETE')).toBe(false);
      expect(screen.getByText('no shared layout · personal v2')).toBeTruthy();
    });

    it('also discards staged moves, and the confirm says so', async () => {
      await enterMoveMode();
      dragRoom(ROOM_B, 170, 0);
      fireEvent.click(screen.getByRole('button', { name: 'Reset my layout' }));
      await screen.findByText('your personal layout was reset');
      expect(confirmSpy).toHaveBeenCalledWith(
        'Delete your personal layout of tiny.are and go back to the shared one? Your staged room moves are discarded too.',
      );
      expect(screen.queryByText(/staged room move/)).toBeNull();
    });

    it('says when the reset failed and keeps the layer', async () => {
      await enterMoveMode();
      (globalThis.fetch as jest.Mock).mockImplementationOnce(async () => {
        throw new Error('network down');
      });
      fireEvent.click(screen.getByRole('button', { name: 'Reset my layout' }));
      await screen.findByText('reset failed: network down');
      expect(screen.getByText('no shared layout · personal v2')).toBeTruthy();
    });
  });
});
