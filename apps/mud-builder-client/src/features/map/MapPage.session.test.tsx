import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import MapPage from './MapPage.js';
import type { MapSession } from './map-session.js';

describe('MapPage opening a room, and coming back to where the builder was', () => {
  const ROOM_A = 'room #100 Room A';
  const ROOM_B = 'room #101 Room B';
  const NEW_ROOM = 'room #102 A New Room';
  let rooms: { vnum: number; name: string }[];
  let sessions: MapSession[];
  let opened: unknown[];
  const onSessionChange = (s: MapSession) => sessions.push(s);
  const onOpenRoom = (ref: unknown) => opened.push(ref);
  const frameSession = (over: Partial<MapSession> = {}): MapSession => ({
    file: 'tiny.are',
    layoutChoice: 'mine',
    editMode: false,
    tool: 'connect',
    snap: true,
    selectedVnum: null,
    ops: [],
    posOps: [],
    frame: { view: { x: 5, y: 6, w: 800, h: 300 }, origin: { x: 0, y: 0 } },
    ...over,
  });

  beforeEach(() => {
    rooms = [
      { vnum: 100, name: 'Room A' },
      { vnum: 101, name: 'Room B' },
    ];
    sessions = [];
    opened = [];
    jest.spyOn(SVGSVGElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: SVGSVGElement) {
      const [, , w, h] = (this.getAttribute('viewBox') ?? '0 0 1 1').split(' ').map(Number);
      return { left: 0, top: 0, right: w, bottom: h, width: w, height: h, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    (SVGSVGElement.prototype as unknown as Record<string, unknown>).setPointerCapture = jest.fn();
    (SVGSVGElement.prototype as unknown as Record<string, unknown>).releasePointerCapture = jest.fn();
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const reply = (status: number, body: unknown) =>
        ({ ok: status < 400, status, statusText: `status ${status}`, json: async () => body }) as unknown as Response;
      if (url.endsWith('/api/capabilities')) return reply(200, { writeEnabled: true });
      if (url.endsWith('/api/areas')) return reply(200, { areas: [{ file: 'tiny.are', name: 'Tiny' }] });
      if (url.endsWith('/api/map/tiny.are')) {
        return reply(200, {
          file: 'tiny.are',
          name: 'Tiny',
          minVnum: 100,
          maxVnum: 199,
          rooms: rooms.map((r) => ({ ...r, sectorType: 0, exits: [] })),
        });
      }
      if (url.endsWith('/api/areas/tiny.are') && method === 'GET') {
        return reply(200, {
          file: 'tiny.are',
          baseHash: 'h1',
          area: {
            sections: [
              {
                kind: 'area',
                fileName: 'tiny.are',
                name: 'Tiny',
                credits: '{ 1 50} Test  Tiny',
                minVnum: 100,
                maxVnum: 199,
              },
              {
                kind: 'rooms',
                rooms: rooms.map((r) => ({
                  ...r,
                  description: '',
                  areaNumber: 0,
                  roomFlags: 0,
                  sectorType: 0,
                  exits: [],
                  extraDescrs: [],
                })),
              },
            ],
          },
        });
      }
      if (url.endsWith('/layout/personal')) return reply(200, { file: 'tiny.are', personal: null });
      if (url.endsWith('/layout')) return reply(200, { file: 'tiny.are', shared: null });
      throw new Error(`unexpected fetch ${method} ${url}`);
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
  const last = () => sessions[sessions.length - 1];

  async function editMap() {
    fireEvent.click(await screen.findByRole('button', { name: 'Edit exits' }));
    await waitFor(() =>
      expect((screen.getByRole('button', { name: '+ Add room' }) as HTMLButtonElement).disabled).toBe(false),
    );
  }

  describe('opening a room', () => {
    it('a single click opens the room in view mode and hands over the state with the room selected', async () => {
      render(<MapPage onOpenRoom={onOpenRoom} onSessionChange={onSessionChange} />);
      fireEvent.click(await screen.findByRole('button', { name: ROOM_A }));
      expect(opened).toEqual([{ kind: 'room', vnum: 100, where: 'map', file: 'tiny.are', name: 'Room A' }]);
      expect(last()).toMatchObject({ file: 'tiny.are', editMode: false, selectedVnum: 100, ops: [], posOps: [] });
    });

    it('in Edit mode a single click does nothing and a double click opens the room, after the state is handed over', async () => {
      const handOver = jest.fn(onSessionChange);
      const open = jest.fn(onOpenRoom);
      render(<MapPage onOpenRoom={open} onSessionChange={handOver} />);
      await editMap();
      fireEvent.click(screen.getByRole('button', { name: '+ Add room' }));
      await screen.findByRole('button', { name: NEW_ROOM });
      fireEvent.click(screen.getByRole('button', { name: ROOM_A }));
      expect(open).not.toHaveBeenCalled();

      handOver.mockClear();
      fireEvent.doubleClick(screen.getByRole('button', { name: ROOM_A }));
      expect(open).toHaveBeenCalledWith({ kind: 'room', vnum: 100, where: 'map', file: 'tiny.are', name: 'Room A' });
      expect(handOver.mock.invocationCallOrder[0]).toBeLessThan(open.mock.invocationCallOrder[0]);
      expect(last()).toMatchObject({
        editMode: true,
        tool: 'move',
        selectedVnum: 100,
        ops: [{ op: 'addRoom', vnum: 102 }],
      });
      expect(last().posOps).toHaveLength(1);
    });

    it('a double click that is the tail of a drag opens nothing, and a fresh press makes the next one count', async () => {
      render(<MapPage onOpenRoom={onOpenRoom} onSessionChange={onSessionChange} />);
      await editMap();
      fireEvent.click(screen.getByRole('radio', { name: 'Move' }));
      const room = screen.getByRole('button', { name: ROOM_A });
      pointer(room, 'pointerdown', 100, 100);
      pointer(svg(), 'pointermove', 150, 100);
      pointer(svg(), 'pointermove', 270, 100);
      pointer(svg(), 'pointerup', 270, 100);
      fireEvent.doubleClick(screen.getByRole('button', { name: ROOM_A }));
      expect(opened).toEqual([]);

      pointer(screen.getByRole('button', { name: ROOM_A }), 'pointerdown', 10, 10);
      pointer(svg(), 'pointerup', 10, 10);
      fireEvent.doubleClick(screen.getByRole('button', { name: ROOM_A }));
      expect(opened).toHaveLength(1);
    });
  });

  describe('reporting the state', () => {
    it('reports the pan and zoom as the builder moves the view', async () => {
      render(<MapPage loadSession={() => frameSession()} onSessionChange={onSessionChange} />);
      await screen.findByRole('button', { name: ROOM_A });
      expect(last().frame?.view).toEqual({ x: 5, y: 6, w: 800, h: 300 });
      pointer(svg(), 'pointerdown', 100, 100);
      pointer(svg(), 'pointermove', 130, 110);
      pointer(svg(), 'pointerup', 130, 110);
      expect(last().frame?.view).toEqual({ x: -25, y: -4, w: 800, h: 300 });
      expect(svg().getAttribute('viewBox')).toBe('-25 -4 800 300');
    });
  });

  describe('coming back', () => {
    it('restores the area, the view, the tool, the selection and the staged work', async () => {
      const session = frameSession({
        editMode: true,
        tool: 'move',
        snap: false,
        selectedVnum: 102,
        ops: [{ op: 'addRoom', vnum: 102 }],
        posOps: [{ op: 'place', vnum: 102, x: 0, y: 1 }],
      });
      render(<MapPage loadSession={() => session} onSessionChange={onSessionChange} />);
      expect(await screen.findByRole('button', { name: NEW_ROOM })).toBeTruthy();
      expect(svg().getAttribute('viewBox')).toBe('5 6 800 300');
      expect((screen.getByRole('radio', { name: 'Move' }) as HTMLInputElement).checked).toBe(true);
      expect((screen.getByRole('checkbox', { name: 'Snap to grid' }) as HTMLInputElement).checked).toBe(false);
      expect(screen.getByText('Add room #102')).toBeTruthy();
      expect(screen.getByText('Move #102 A New Room to (0, 1)')).toBeTruthy();
      expect(screen.getByRole('button', { name: NEW_ROOM }).getAttribute('class')).toContain('mb-map-room--selected');
      expect(screen.queryByText(/no longer exists/)).toBeNull();
    });

    it('replays the staged exit changes over the area as it is now, dropping what names a room that is gone', async () => {
      rooms = [{ vnum: 100, name: 'Room A' }]; // room 101 was deleted on the Rooms tab
      const session = frameSession({
        editMode: true,
        selectedVnum: 101,
        ops: [
          { op: 'addExit', from: 100, door: 1, to: 101, twoWay: true, locks: 0, key: 0 },
          { op: 'addRoom', vnum: 102 },
        ],
        posOps: [
          { op: 'place', vnum: 101, x: 3, y: 3 },
          { op: 'place', vnum: 100, x: 0, y: 4 },
        ],
      });
      render(<MapPage loadSession={() => session} onSessionChange={onSessionChange} />);
      expect(
        await screen.findByText('restored your staged changes; 2 named a room that no longer exists and were dropped'),
      ).toBeTruthy();
      expect(screen.getByText('Add room #102')).toBeTruthy();
      expect(screen.queryByText(/Add exit/)).toBeNull();
      expect(screen.getByText('Move #100 Room A to (0, 4)')).toBeTruthy();
      expect(screen.queryByText(/#101/)).toBeNull();
      expect(screen.queryByRole('button', { name: ROOM_B })).toBeNull();
      expect(screen.getByRole('button', { name: ROOM_A }).getAttribute('class')).not.toContain('selected');
    });

    it('the pending staged work is not reported over the remembered one while the area loads', async () => {
      const session = frameSession({ editMode: true, ops: [{ op: 'addRoom', vnum: 102 }] });
      render(<MapPage loadSession={() => session} onSessionChange={onSessionChange} />);
      await screen.findByRole('button', { name: NEW_ROOM });
      expect(sessions.every((s) => s.ops.length === 1)).toBe(true);
      expect(sessions.length).toBeGreaterThan(0);
    });

    it('a hand-off that names a room replaces the remembered state', async () => {
      const session = frameSession({ editMode: true, ops: [{ op: 'addRoom', vnum: 102 }] });
      render(
        <MapPage
          loadSession={() => session}
          initialFocus={{ file: 'tiny.are', vnum: 101 }}
          onSessionChange={onSessionChange}
        />,
      );
      await screen.findByRole('button', { name: ROOM_B });
      expect(screen.getByRole('button', { name: 'Edit exits' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: NEW_ROOM })).toBeNull();
      expect(svg().getAttribute('viewBox')).not.toBe('5 6 800 300');
    });

    it('does not offer the remembered view to a different Layout choice', async () => {
      render(<MapPage loadSession={() => frameSession()} onSessionChange={onSessionChange} />);
      await screen.findByRole('button', { name: ROOM_A });
      expect(svg().getAttribute('viewBox')).toBe('5 6 800 300');
      fireEvent.change(screen.getByRole('combobox', { name: 'Layout' }), { target: { value: 'seed' } });
      await waitFor(() => expect(svg().getAttribute('viewBox')).not.toBe('5 6 800 300'));
    });
  });
});
