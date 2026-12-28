import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import MapPage from './MapPage.js';

type Pos = { x: number; y: number };

describe('MapPage shared layout and layout files', () => {
  const ROOM_A = 'room #100 Room A';
  const doc = (rev: number, positions: Record<string, Pos>) => ({
    rev,
    updatedAt: '2026-12-24T00:00:00.000Z',
    positions,
  });
  const golden = readFileSync(join(process.cwd(), 'src/features/map/layout-file.golden.json'), 'utf8');

  let rooms: { vnum: number; name: string }[];
  let sharedDoc: ReturnType<typeof doc> | null;
  let sharedAfterConflict: ReturnType<typeof doc> | null;
  let personalDoc: ReturnType<typeof doc> | null;
  let sharedPut: { status: number; body?: unknown };
  let writeEnabled: boolean;
  let requests: { method: string; url: string; body?: { baseRev: number | null; positions: Record<string, Pos> } }[];
  let confirmSpy: jest.SpyInstance;

  beforeEach(() => {
    rooms = [
      { vnum: 100, name: 'Room A' },
      { vnum: 101, name: 'Room B' },
    ];
    sharedDoc = doc(3, { '100': { x: 0, y: 0 }, '101': { x: 2, y: 1 } });
    sharedAfterConflict = null;
    personalDoc = null;
    sharedPut = { status: 200 };
    writeEnabled = true;
    requests = [];
    jest.spyOn(SVGSVGElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: SVGSVGElement) {
      const [, , w, h] = (this.getAttribute('viewBox') ?? '0 0 1 1').split(' ').map(Number);
      return { left: 0, top: 0, right: w, bottom: h, width: w, height: h, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
    confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true);
    globalThis.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const reply = (status: number, body: unknown) =>
        ({ ok: status < 400, status, statusText: `status ${status}`, json: async () => body }) as unknown as Response;
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      requests.push({ method, url, body });
      if (url.endsWith('/api/capabilities')) return reply(200, { writeEnabled });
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
      if (url.endsWith('/layout/personal')) return reply(200, { file: 'tiny.are', personal: personalDoc });
      if (url.endsWith('/layout/shared')) {
        if (sharedPut.status !== 200) {
          if (sharedPut.status === 409) sharedDoc = sharedAfterConflict ?? sharedDoc;
          return reply(sharedPut.status, sharedPut.body ?? { error: 'conflict', currentRev: 9 });
        }
        sharedDoc = doc((sharedDoc?.rev ?? 0) + 1, body.positions);
        return reply(200, { file: 'tiny.are', shared: sharedDoc });
      }
      if (url.endsWith('/layout')) return reply(200, { file: 'tiny.are', shared: sharedDoc });
      throw new Error(`unexpected fetch ${url}`);
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function enterEditMode() {
    render(<MapPage />);
    await screen.findByRole('button', { name: ROOM_A });
    fireEvent.click(screen.getByRole('button', { name: 'Edit exits' }));
    await waitFor(() =>
      expect((screen.getByRole('button', { name: '+ Add room' }) as HTMLButtonElement).disabled).toBe(false),
    );
  }
  const sharedPuts = () => requests.filter((r) => r.method === 'PUT' && r.url.endsWith('/layout/shared'));
  const saveShared = () => screen.getByRole('button', { name: 'Save to shared' }) as HTMLButtonElement;

  describe('Save to shared', () => {
    it('sends the whole-cell snapshot of the layout on screen with the loaded revision, and says so', async () => {
      await enterEditMode();
      fireEvent.click(saveShared());
      expect(await screen.findByText('saved the shared layout of tiny.are (v4)')).toBeTruthy();
      expect(confirmSpy).toHaveBeenCalledWith(
        'Save the layout you see as the shared layout of tiny.are? Everyone who opens this area gets it.',
      );
      expect(sharedPuts()).toHaveLength(1);
      expect(sharedPuts()[0].body).toEqual({
        baseRev: 3,
        positions: { '100': { x: 0, y: 0 }, '101': { x: 2, y: 1 } },
      });
    });

    it('sends a null revision when no shared layout exists yet', async () => {
      sharedDoc = null;
      await enterEditMode();
      fireEvent.click(saveShared());
      await screen.findByText('saved the shared layout of tiny.are (v1)');
      expect(sharedPuts()[0].body?.baseRev).toBeNull();
    });

    it('rounds free positions of the personal layer to whole cells and tells the builder before it does', async () => {
      personalDoc = doc(1, { '100': { x: 0.4, y: 0 } });
      await enterEditMode();
      fireEvent.click(saveShared());
      await screen.findByText(/saved the shared layout/);
      expect(confirmSpy).toHaveBeenCalledWith(
        expect.stringContaining('1 free position will be rounded to whole cells.'),
      );
      expect(sharedPuts()[0].body?.positions['100']).toEqual({ x: 0, y: 0 });
    });

    it('sends nothing when the builder declines', async () => {
      confirmSpy.mockReturnValue(false);
      await enterEditMode();
      fireEvent.click(saveShared());
      expect(confirmSpy).toHaveBeenCalledTimes(1);
      expect(sharedPuts()).toHaveLength(0);
      expect(screen.queryByText(/saved the shared layout/)).toBeNull();
    });

    it('on a 409 reloads the shared layer, keeps the work and says how to go on', async () => {
      sharedPut = { status: 409 };
      sharedAfterConflict = doc(9, { '100': { x: 5, y: 5 }, '101': { x: 6, y: 5 } });
      await enterEditMode();
      fireEvent.click(saveShared());
      expect(
        await screen.findByText(/the shared layout was changed by someone else: it was reloaded and your work is kept/),
      ).toBeTruthy();
      expect(requests.filter((r) => r.method === 'GET' && r.url.endsWith('/api/map/tiny.are/layout')).length).toBe(2);
      // the retry names the reloaded revision
      sharedPut = { status: 200 };
      await waitFor(() => expect(saveShared().disabled).toBe(false));
      fireEvent.click(saveShared());
      await screen.findByText('saved the shared layout of tiny.are (v10)');
      expect(sharedPuts()[1].body?.baseRev).toBe(9);
    });

    it('on any other failure says what failed', async () => {
      sharedPut = { status: 500, body: { error: 'disk full' } };
      await enterEditMode();
      fireEvent.click(saveShared());
      expect(await screen.findByText(/saving the shared layout failed/)).toBeTruthy();
      await waitFor(() => expect(saveShared().disabled).toBe(false));
    });

    it('is off with the reason while exit changes are staged', async () => {
      await enterEditMode();
      fireEvent.click(screen.getByRole('button', { name: '+ Add room' }));
      await screen.findByRole('button', { name: 'room #102 A New Room' });
      expect(saveShared().disabled).toBe(true);
      expect(saveShared().title).toBe(
        'Save or discard the staged exit changes first: the shared layout names rooms that must be on disk',
      );
    });

    it('is off with the reason when the server does not write', async () => {
      writeEnabled = false;
      render(<MapPage />);
      await screen.findByRole('button', { name: ROOM_A });
      fireEvent.click(screen.getByRole('button', { name: 'Edit exits' }));
      await waitFor(() => expect(saveShared().disabled).toBe(true));
      expect(saveShared().title).toBe('Disk writes are disabled on this server');
      expect(sharedPuts()).toHaveLength(0);
    });

    it('is off when the area has no rooms', async () => {
      rooms = [];
      render(<MapPage />);
      await screen.findByText('Edit exits').catch(() => undefined);
      fireEvent.click(await screen.findByRole('button', { name: 'Edit exits' }));
      await waitFor(() => expect(saveShared().title).toBe('There are no rooms to place'));
      expect(saveShared().disabled).toBe(true);
    });
  });

  describe('Export layout', () => {
    let created: Blob[];
    let downloads: string[];

    beforeEach(() => {
      created = [];
      downloads = [];
      (URL as unknown as Record<string, unknown>).createObjectURL = jest.fn((b: Blob) => {
        created.push(b);
        return 'blob:test';
      });
      (URL as unknown as Record<string, unknown>).revokeObjectURL = jest.fn();
      jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        downloads.push(this.download);
      });
    });
    afterEach(() => {
      delete (URL as unknown as Record<string, unknown>).createObjectURL;
      delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
    });

    const readBlob = (b: Blob) =>
      new Promise<string>((resolve) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.readAsText(b);
      });

    it('downloads the layout on screen as a layout file named after the area, in view mode too', async () => {
      render(<MapPage />);
      await screen.findByRole('button', { name: ROOM_A });
      fireEvent.click(screen.getByRole('button', { name: 'Export layout' }));
      expect(downloads).toEqual(['tiny.layout.json']);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
      expect(await readBlob(created[0])).toBe(
        '{\n  "format": "shattered-room-layout",\n  "version": 1,\n  "area": "tiny.are",\n  "rooms": [\n' +
          '    { "vnum": 100, "x": 0, "y": 0 },\n    { "vnum": 101, "x": 2, "y": 1 }\n  ]\n}\n',
      );
      expect(screen.getByText('exported 2 rooms')).toBeTruthy();
    });

    it('rounds free positions in the file and says how many', async () => {
      personalDoc = doc(1, { '100': { x: 0.4, y: 0 } });
      render(<MapPage />);
      await screen.findByRole('button', { name: ROOM_A });
      fireEvent.click(screen.getByRole('button', { name: 'Export layout' }));
      expect(screen.getByText('exported 2 rooms (1 free position rounded to whole cells)')).toBeTruthy();
      expect(JSON.parse(await readBlob(created[0])).rooms[0]).toEqual({ vnum: 100, x: 0, y: 0 });
    });

    it('is off with the reason when the area has no rooms', async () => {
      rooms = [];
      render(<MapPage />);
      await waitFor(() =>
        expect((screen.getByRole('button', { name: 'Export layout' }) as HTMLButtonElement).disabled).toBe(true),
      );
      expect((screen.getByRole('button', { name: 'Export layout' }) as HTMLButtonElement).title).toBe(
        'There are no rooms to export',
      );
    });
  });

  describe('Import layout', () => {
    const pick = (text: string, name = 'tiny.layout.json') => {
      const file = new File([text], name, { type: 'application/json' });
      fireEvent.change(screen.getByLabelText('Import layout file'), { target: { files: [file] } });
    };

    it('stages the moves of a layout file for review, skipping rooms the area does not have', async () => {
      await enterEditMode();
      pick(golden);
      expect(
        await screen.findByText(
          'imported tiny.layout.json: 2 rooms placed (1 moved); not in this area: 205. Review it, then Save layout',
        ),
      ).toBeTruthy();
      expect(screen.getByText('1 staged room move')).toBeTruthy();
      expect(screen.getByText('Move #101 Room B to (1, 0)')).toBeTruthy();
      expect(sharedPuts()).toHaveLength(0); // nothing is saved by an import
    });

    it('a layout file for another area is refused and stages nothing', async () => {
      await enterEditMode();
      pick(golden.replace('tiny.are', 'other.are'));
      expect(await screen.findByText(/could not import tiny.layout.json: .*other.are.*tiny.are/)).toBeTruthy();
      expect(screen.queryByText(/staged room move/)).toBeNull();
    });

    it.each([
      ['text that is not JSON', 'not json at all'],
      ['another format', golden.replace('shattered-room-layout', 'something-else')],
      ['a newer version', golden.replace('"version": 1', '"version": 2')],
      ['a room off the grid', golden.replace('"x": 1,', '"x": 1.5,')],
      ['a repeated room', golden.replace('"vnum": 101', '"vnum": 100')],
    ])('%s is refused with its own message and stages nothing', async (_name, text) => {
      await enterEditMode();
      pick(text);
      expect(await screen.findByText(/could not import tiny.layout.json: /)).toBeTruthy();
      expect(screen.queryByText(/staged room move/)).toBeNull();
    });

    it('says so when the file cannot be read, and stages nothing', async () => {
      await enterEditMode();
      jest.spyOn(FileReader.prototype, 'readAsText').mockImplementation(function (this: FileReader) {
        this.onerror?.(new ProgressEvent('error') as ProgressEvent<FileReader>);
      });
      pick(golden);
      expect(await screen.findByText('could not read tiny.layout.json')).toBeTruthy();
      expect(screen.queryByText(/staged room move/)).toBeNull();
    });

    it('is off with the reason while the layout is not the personal one', async () => {
      await enterEditMode();
      fireEvent.change(screen.getByRole('combobox', { name: 'Layout' }), { target: { value: 'shared' } });
      const input = screen.getByLabelText('Import layout file') as HTMLInputElement;
      expect(input.disabled).toBe(true);
      expect(screen.getByText('Import layout…').closest('label')?.title).toBe(
        'Switch the Layout to Mine to move rooms',
      );
    });
  });
});
