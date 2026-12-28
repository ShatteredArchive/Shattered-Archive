import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

import App from './App.js';
import { SECTION_STATE_KEY } from './section-history.js';

describe('App: the browser history and the way back to the map', () => {
  const ROOM_A = 'room #100 Room A';
  const NEW_ROOM = 'room #102 A New Room';
  let confirmSpy: jest.SpyInstance;

  const nav = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
  const current = () =>
    screen.getByRole('navigation', { name: 'Builder sections' }).querySelector('[aria-current="page"]')?.textContent;
  const browserTo = (section: string) =>
    act(() => void window.dispatchEvent(new PopStateEvent('popstate', { state: { [SECTION_STATE_KEY]: section } })));
  const svg = () => screen.getByRole('img', { name: 'Map of tiny.are' });
  const pointer = (el: Element, type: string, x: number, y: number) => {
    const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
    Object.defineProperty(ev, 'pointerId', { value: 1 });
    fireEvent(el, ev);
  };

  beforeEach(() => {
    window.history.replaceState(null, '');
    confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true);
    jest.spyOn(SVGSVGElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: SVGSVGElement) {
      const [, , w, h] = (this.getAttribute('viewBox') ?? '0 0 1 1').split(' ').map(Number);
      return { left: 0, top: 0, right: w, bottom: h, width: w, height: h, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    const room = (vnum: number, name: string, exits: unknown[] = []) => ({
      vnum,
      name,
      description: '',
      areaNumber: 0,
      roomFlags: 0,
      sectorType: 0,
      exits,
      extraDescrs: [],
    });
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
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
          rooms: [
            { vnum: 100, name: 'Room A', sectorType: 0, exits: [{ door: 0, toVnum: 101 }] },
            { vnum: 101, name: 'Room B', sectorType: 0, exits: [] },
          ],
        });
      }
      if (url.endsWith('/api/areas/tiny.are')) {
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
                rooms: [
                  room(100, 'Room A', [{ door: 0, description: '', keyword: '', locks: 0, key: 0, toVnum: 101 }]),
                  room(101, 'Room B'),
                ],
              },
            ],
          },
        });
      }
      if (url.endsWith('/layout/personal')) return reply(200, { file: 'tiny.are', personal: null });
      if (url.endsWith('/layout')) return reply(200, { file: 'tiny.are', shared: null });
      return reply(404, { error: 'not found' });
    }) as unknown as typeof fetch;
  });

  afterEach(() => jest.restoreAllMocks());

  async function stageARoomOnTheMap() {
    fireEvent.click(nav('Map'));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit exits' }));
    await waitFor(() => expect(nav('+ Add room').disabled).toBe(false));
    fireEvent.click(nav('+ Add room'));
    await screen.findByRole('button', { name: NEW_ROOM });
  }

  describe('history entries', () => {
    it('marks the first section and adds one entry per change, none for the tab already shown', () => {
      render(<App />);
      expect(window.history.state).toEqual({ [SECTION_STATE_KEY]: 'areas' });
      const before = window.history.length;
      fireEvent.click(nav('Mobs'));
      expect(window.history.state).toEqual({ [SECTION_STATE_KEY]: 'mobs' });
      expect(window.history.length).toBe(before + 1);
      fireEvent.click(nav('Mobs'));
      fireEvent.click(nav('Mobs'));
      expect(window.history.length).toBe(before + 1);
    });

    it("the browser's Back and Forward move between the sections", () => {
      render(<App />);
      fireEvent.click(nav('Mobs'));
      browserTo('areas');
      expect(current()).toBe('Areas');
      browserTo('mobs');
      expect(current()).toBe('Mobs');
    });

    it("ignores a history state that is not the Builder's", () => {
      render(<App />);
      fireEvent.click(nav('Mobs'));
      act(() => void window.dispatchEvent(new PopStateEvent('popstate', { state: { other: 1 } })));
      act(() => void window.dispatchEvent(new PopStateEvent('popstate', { state: null })));
      expect(current()).toBe('Mobs');
    });
  });

  describe('leaving the map with staged work', () => {
    it("the browser's Back asks first, and stays on the map with the work when the builder declines", async () => {
      render(<App />);
      await stageARoomOnTheMap();
      const push = jest.spyOn(window.history, 'pushState');
      confirmSpy.mockReturnValue(false);
      browserTo('areas');
      expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('Leave the Map?'));
      expect(current()).toBe('Map');
      expect(push).toHaveBeenCalledWith({ [SECTION_STATE_KEY]: 'map' }, '');
      expect(screen.getByRole('button', { name: NEW_ROOM })).toBeTruthy();
    });

    it('a tab asks the same, and agreeing discards the staged work', async () => {
      render(<App />);
      await stageARoomOnTheMap();
      confirmSpy.mockReturnValue(false);
      fireEvent.click(nav('Mobs'));
      expect(current()).toBe('Map');
      expect(confirmSpy).toHaveBeenCalledTimes(1);

      confirmSpy.mockReturnValue(true);
      fireEvent.click(nav('Mobs'));
      expect(current()).toBe('Mobs');
      fireEvent.click(nav('Map'));
      await screen.findByRole('button', { name: ROOM_A });
      expect(screen.queryByRole('button', { name: NEW_ROOM })).toBeNull();
      expect(nav('Edit exits')).toBeTruthy();
    });

    it('a map with nothing staged is left without asking, and comes back to the same area view', async () => {
      render(<App />);
      fireEvent.click(nav('Map'));
      await screen.findByRole('button', { name: ROOM_A });
      pointer(svg(), 'pointerdown', 100, 100);
      pointer(svg(), 'pointermove', 140, 100);
      pointer(svg(), 'pointerup', 140, 100);
      const view = svg().getAttribute('viewBox');
      fireEvent.click(nav('Mobs'));
      expect(confirmSpy).not.toHaveBeenCalled();
      fireEvent.click(nav('Map'));
      await screen.findByRole('button', { name: ROOM_A });
      expect(svg().getAttribute('viewBox')).toBe(view);
    });
  });

  describe('opening a room from the map and coming back', () => {
    async function openRoomFromTheMap() {
      await stageARoomOnTheMap();
      pointer(svg(), 'pointerdown', 100, 100);
      pointer(svg(), 'pointermove', 140, 120);
      pointer(svg(), 'pointerup', 140, 120);
      const view = svg().getAttribute('viewBox');
      fireEvent.doubleClick(screen.getByRole('button', { name: ROOM_A }));
      expect(await screen.findByRole('button', { name: /Back to map/ })).toBeTruthy();
      expect(current()).toBe('Rooms');
      expect(confirmSpy).not.toHaveBeenCalled(); // opening a room keeps the work: nothing is discarded
      expect(((await screen.findByLabelText('Room name')) as HTMLInputElement).value).toBe('Room A');
      return view;
    }

    it('the Back to map button returns to the same area, view, selection and staged work', async () => {
      render(<App />);
      const view = await openRoomFromTheMap();
      fireEvent.click(screen.getByRole('button', { name: /Back to map/ }));
      expect(await screen.findByRole('button', { name: NEW_ROOM })).toBeTruthy();
      expect(current()).toBe('Map');
      expect(svg().getAttribute('viewBox')).toBe(view);
      expect(screen.getByText('Add room #102')).toBeTruthy();
      expect(screen.getByRole('button', { name: ROOM_A }).getAttribute('class')).toContain('mb-map-room--selected');
      expect((screen.getByRole('radio', { name: 'Move' }) as HTMLInputElement).checked).toBe(true);
    });

    it("the browser's Back returns to the map the same way, without asking", async () => {
      render(<App />);
      const view = await openRoomFromTheMap();
      browserTo('map');
      expect(await screen.findByRole('button', { name: NEW_ROOM })).toBeTruthy();
      expect(svg().getAttribute('viewBox')).toBe(view);
      expect(confirmSpy).not.toHaveBeenCalled();
    });

    it('a hand-off that names a room ("Go fix it on the Map") forgets where the map was', async () => {
      render(<App />);
      await openRoomFromTheMap();
      fireEvent.click(await screen.findByRole('button', { name: '#101 Room B' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete room #101' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Go fix it on the Map →' }));
      await screen.findByRole('button', { name: ROOM_A });
      expect(current()).toBe('Map');
      expect(screen.queryByRole('button', { name: NEW_ROOM })).toBeNull();
      expect(nav('Edit exits')).toBeTruthy();
    });
  });
});
