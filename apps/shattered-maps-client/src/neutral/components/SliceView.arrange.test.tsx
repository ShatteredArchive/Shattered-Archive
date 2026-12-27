import fs from 'node:fs';
import path from 'node:path';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { MapFile } from '@shatteredarchive/shattered-maps-core';
import { candidatesMap } from '../../testing/neutralFixtures';
import { installPointerEvent } from '../../testing/pointerEvent';
import SliceView, { type SliceViewProps } from './SliceView';

beforeAll(installPointerEvent);

/** Two continents: Greenmarch (the fixture, its area North Farm placed) and Saltreach with rooms and no place on the world map yet. */
function twoContinents(): MapFile {
  const map = candidatesMap();
  map.continents[0].placement = { x: 1, y: 1 };
  const salt = candidatesMap().continents[0];
  salt.id = 'c-salt';
  salt.name = 'Saltreach';
  salt.areas = salt.areas.slice(1).map((a) => ({ ...a, id: 'a-salt', name: 'Salt Flats', subzones: a.subzones.map((s) => ({ ...s, id: 's-salt', rooms: s.rooms.map((r) => ({ ...r, id: 'r-salt' })) })) }));
  map.continents.push(salt);
  return map;
}

const map = candidatesMap();

function show(props: Partial<SliceViewProps> = {}) {
  const onMove = jest.fn();
  const handlers = { onFloor: jest.fn(), onFocus: jest.fn(), onSelectRoom: jest.fn() };
  render(<SliceView map={map} focus={{ level: 'continent', id: 'c-green' }} floor={null} selectedRoom={null} arrange={{ onMove }} {...handlers} {...props} />);
  return { onMove, ...handlers };
}
const picture = (): HTMLElement => document.querySelector('[aria-label^="Map picture"]') as HTMLElement;
const at = (selector: string): Element => document.querySelector(selector) as Element;
const ptr = (clientX: number, clientY: number, extra: Record<string, unknown> = {}) => ({ clientX, clientY, pointerId: 1, button: 0, isPrimary: true, ...extra });

/** A press on `selector` at (100, 100) that travels by (dx, dy) pixels and is let go there. */
function drag(selector: string, dx: number, dy: number): void {
  fireEvent.pointerDown(at(selector), ptr(100, 100));
  fireEvent.pointerMove(picture(), ptr(100 + dx, 100 + dy));
  fireEvent.pointerUp(picture(), ptr(100 + dx, 100 + dy));
}

describe('SliceView arranging: what a drag moves at each level, in whole cells', () => {
  it('moves an area box at the continent level: 3 cells right and 2 down (16 px a cell) land on the corner plus that', () => {
    const { onMove } = show();
    drag('[data-area="a-farm"]', 48, 32);
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith({ level: 'area', id: 'a-farm' }, 3, 2, 'snap');
  });

  it('lands on the nearest cell: 23 px is one cell and a half minus a bit (1), 25 px is two (the half goes up)', () => {
    const first = show();
    drag('[data-area="a-farm"]', 23, 0);
    expect(first.onMove).toHaveBeenCalledWith({ level: 'area', id: 'a-farm' }, 1, 0, 'snap');
    document.body.innerHTML = '';
    const second = show();
    drag('[data-area="a-farm"]', 25, 0);
    expect(second.onMove).toHaveBeenCalledWith({ level: 'area', id: 'a-farm' }, 2, 0, 'snap');
  });

  it('moves left and up too (negative cells), and never reports -0', () => {
    const { onMove } = show();
    drag('[data-area="a-farm"]', -33, 0);
    expect(onMove).toHaveBeenCalledWith({ level: 'area', id: 'a-farm' }, -2, 0, 'snap');
    expect(Object.is(onMove.mock.calls[0][2], -0)).toBe(false);
  });

  it('moves a continent at the world level', () => {
    const { onMove } = show({ map: twoContinents(), focus: { level: 'world', id: 'world' } });
    drag('[data-continent="c-green"]', 16, 16);
    expect(onMove).toHaveBeenCalledWith({ level: 'continent', id: 'c-green' }, 2, 2, 'snap');
  });

  it('moves a whole subzone at the area level: a press on any of its rooms, the block corner plus the cells', () => {
    const { onMove } = show({ focus: { level: 'area', id: 'a-farm' } });
    expect(document.querySelector('svg')?.getAttribute('data-step')).toMatch(/^\d+ \d+$/);
    const [stepX, stepY] = (document.querySelector('svg')?.getAttribute('data-step') ?? '').split(' ').map(Number);
    drag('[data-room="r-gate"]', stepX, 2 * stepY);
    expect(onMove).toHaveBeenCalledWith({ level: 'subzone', id: 's-fields' }, 1, 2, 'snap');
  });

  it('moves ONE room at the area level when the grain is room: the room pressed, on its own cell plus the cells moved', () => {
    const onMove = jest.fn();
    show({ focus: { level: 'area', id: 'a-farm' }, arrange: { onMove, grain: 'room' } });
    const [stepX, stepY] = (document.querySelector('svg')?.getAttribute('data-step') ?? '').split(' ').map(Number);
    drag('[data-room="r-gate"]', stepX, 2 * stepY);
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith({ level: 'room', id: 'r-gate' }, 1, 2, 'snap');
  });

  it('shows the rooms of every subzone together at the area level while arranging (no chooser), and the chooser when not', () => {
    show({ focus: { level: 'area', id: 'a-farm' } });
    expect(screen.queryByText(/Choose one to see it/)).toBeNull();
    expect(document.querySelectorAll('[data-room]').length).toBeGreaterThan(3);
    document.body.innerHTML = '';
    show({ focus: { level: 'area', id: 'a-farm' }, arrange: undefined });
    expect(screen.getByText(/Choose one to see it/)).toBeTruthy();
  });

  it('moves one room at the subzone level, on the same floor (the cells only change x and y)', () => {
    const { onMove } = show({ focus: { level: 'subzone', id: 's-fields' } });
    const [stepX, stepY] = (document.querySelector('svg')?.getAttribute('data-step') ?? '').split(' ').map(Number);
    drag('[data-room="r-barn"]', -stepX, stepY);
    expect(onMove).toHaveBeenCalledWith({ level: 'room', id: 'r-barn' }, 0, 1, 'snap');
  });
});

describe('SliceView arranging: what is not a move', () => {
  it('a press that stays within the slope is a click (select the room), not a move', () => {
    const { onMove, onSelectRoom } = show({ focus: { level: 'subzone', id: 's-fields' } });
    drag('[data-room="r-barn"]', 2, 1);
    fireEvent.click(at('[data-room="r-barn"]'));
    expect(onMove).not.toHaveBeenCalled();
    expect(onSelectRoom).toHaveBeenCalledWith('r-barn');
  });

  it('a drag that ends on the cell it started on moves nothing', () => {
    const { onMove } = show();
    drag('[data-area="a-farm"]', 6, 5);
    expect(onMove).not.toHaveBeenCalled();
  });

  it('Escape lets go: nothing moves, the outline is gone, and the next press starts afresh', () => {
    const { onMove } = show();
    fireEvent.pointerDown(at('[data-area="a-farm"]'), ptr(100, 100));
    fireEvent.pointerMove(picture(), ptr(160, 100));
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.pointerUp(picture(), ptr(160, 100));
    expect(onMove).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Escape' }); // with nothing held: harmless
    drag('[data-area="a-farm"]', 16, 0);
    expect(onMove).toHaveBeenCalledWith({ level: 'area', id: 'a-farm' }, 1, 0, 'snap');
  });

  it('a cancelled pointer (the browser took it) lets go the same way', () => {
    const { onMove } = show();
    fireEvent.pointerDown(at('[data-area="a-farm"]'), ptr(100, 100));
    fireEvent.pointerMove(picture(), ptr(160, 100));
    fireEvent.pointerCancel(picture(), ptr(160, 100));
    fireEvent.pointerUp(picture(), ptr(160, 100));
    expect(onMove).not.toHaveBeenCalled();
    fireEvent.pointerCancel(picture(), ptr(0, 0)); // nothing held: harmless
  });

  it('ignores another button, another pointer, a press on empty ground, and moves with no press', () => {
    const { onMove } = show();
    fireEvent.pointerDown(at('[data-area="a-farm"]'), ptr(100, 100, { button: 2 }));
    fireEvent.pointerMove(picture(), ptr(160, 100));
    fireEvent.pointerUp(picture(), ptr(160, 100));
    fireEvent.pointerDown(picture(), ptr(100, 100));
    fireEvent.pointerMove(picture(), ptr(160, 100));
    fireEvent.pointerUp(picture(), ptr(160, 100));
    fireEvent.pointerDown(at('[data-area="a-farm"]'), ptr(100, 100));
    fireEvent.pointerMove(picture(), ptr(160, 100, { pointerId: 7 }));
    fireEvent.pointerUp(picture(), ptr(160, 100, { pointerId: 7 }));
    fireEvent.pointerMove(picture(), ptr(500, 500));
    expect(onMove).not.toHaveBeenCalled();
  });

  it('does nothing without the arrange prop, and at the room view', () => {
    const off = show({ arrange: undefined });
    drag('[data-area="a-farm"]', 48, 0);
    expect(off.onMove).not.toHaveBeenCalled();
    expect(picture().getAttribute('data-arranging')).toBeNull();
    document.body.innerHTML = '';
    const room = show({ focus: { level: 'room', id: 'r-gate' } });
    drag('[data-room="r-gate"]', 100, 0);
    expect(room.onMove).not.toHaveBeenCalled();
  });

  it('marks the picture as being arranged (cursor, no text selection, no touch scroll are styled from it)', () => {
    show();
    expect(picture().getAttribute('data-arranging')).toBe('true');
  });

  it('a picture with no rooms to hold (a message, not a grid), or one that tells no step, cannot be dragged', () => {
    const bare = candidatesMap();
    for (const room of bare.continents[0].areas[0].subzones[0].rooms) delete room.coords;
    const empty = show({ map: bare, focus: { level: 'subzone', id: 's-fields' } });
    fireEvent.pointerDown(document.querySelector('svg')!, ptr(100, 100));
    fireEvent.pointerMove(document.querySelector('svg')!, ptr(160, 100));
    fireEvent.pointerUp(document.querySelector('svg')!, ptr(160, 100));
    expect(empty.onMove).not.toHaveBeenCalled();
    document.body.innerHTML = '';
    const noStep = show({ focus: { level: 'subzone', id: 's-fields' } });
    document.querySelector('svg')!.removeAttribute('data-step');
    drag('[data-room="r-barn"]', 100, 0);
    expect(noStep.onMove).not.toHaveBeenCalled();
  });
});

describe('SliceView arranging: the outline of where it would land', () => {
  const original = (SVGElement.prototype as unknown as { getBBox?: unknown }).getBBox;
  beforeEach(() => {
    (SVGElement.prototype as unknown as { getBBox: () => unknown }).getBBox = () => ({ x: 10, y: 20, width: 30, height: 40 });
  });
  afterEach(() => {
    (SVGElement.prototype as unknown as { getBBox?: unknown }).getBBox = original;
  });

  it('dims the thing, shows a dashed outline one step per cell away while the pointer is down, and cleans up on the drop', () => {
    const { onMove } = show();
    const box = at('[data-area="a-farm"]');
    fireEvent.pointerDown(box, ptr(100, 100));
    expect(document.querySelector('[data-ghost]')).toBeNull(); // not before the slope
    fireEvent.pointerMove(picture(), ptr(148, 100));
    const ghost = document.querySelector('[data-ghost]') as Element;
    expect([ghost.getAttribute('x'), ghost.getAttribute('y'), ghost.getAttribute('width'), ghost.getAttribute('height')]).toEqual(['58', '20', '30', '40']);
    expect(ghost.getAttribute('pointer-events')).toBe('none');
    expect(box.getAttribute('opacity')).toBe('0.35');
    fireEvent.pointerMove(picture(), ptr(148, 100)); // the same cell: the outline stays
    expect(document.querySelectorAll('[data-ghost]')).toHaveLength(1);
    fireEvent.pointerUp(picture(), ptr(148, 100));
    expect(document.querySelector('[data-ghost]')).toBeNull();
    expect(box.getAttribute('opacity')).toBeNull();
    expect(onMove).toHaveBeenCalledWith({ level: 'area', id: 'a-farm' }, 3, 0, 'snap');
  });

  it('gives back the opacity a piece had before, and carries a subzone as one (every tile and name of its rooms)', () => {
    show({ focus: { level: 'area', id: 'a-farm' } });
    const gate = at('[data-room="r-gate"]');
    gate.setAttribute('opacity', '0.9');
    fireEvent.pointerDown(gate, ptr(100, 100));
    fireEvent.pointerMove(picture(), ptr(300, 100));
    const dimmed = [...document.querySelectorAll('[opacity="0.35"]')];
    expect(dimmed.some((el) => el.getAttribute('data-room') === 'r-barn')).toBe(true);
    expect(dimmed.some((el) => el.getAttribute('data-name-of') === 'r-gate')).toBe(true);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(gate.getAttribute('opacity')).toBe('0.9');
    expect(document.querySelector('[data-ghost]')).toBeNull();
  });
});

describe('SliceView arranging: things with no place yet', () => {
  it('offers a Place button for each continent that has rooms and no place, next to the placed ones', () => {
    const { onMove } = show({ map: twoContinents(), focus: { level: 'world', id: 'world' } });
    fireEvent.click(screen.getByRole('button', { name: 'Place Saltreach' }));
    expect(onMove).toHaveBeenCalledWith({ level: 'continent', id: 'c-salt' }, 3, 1, 'snap');
  });

  it('offers it for areas at the continent level, and says nothing when everything is placed or arranging is off', () => {
    const { onMove } = show({ map: twoContinents(), focus: { level: 'continent', id: 'c-green' } });
    fireEvent.click(screen.getByRole('button', { name: 'Place Harbor' }));
    expect(onMove).toHaveBeenCalledWith({ level: 'area', id: 'a-harbor' }, 3, 0, 'snap');
    document.body.innerHTML = '';
    show({ arrange: undefined });
    expect(screen.queryByRole('button', { name: /^Place / })).toBeNull();
    document.body.innerHTML = '';
    const placed = candidatesMap();
    placed.continents[0].areas[1].placement = { x: 5, y: 5 };
    show({ map: placed });
    expect(screen.queryByRole('list', { name: 'Not placed yet' })).toBeNull();
  });

  it('opens a continent from the world picture (a click on its box) and from its list', () => {
    const { onFocus } = show({ map: twoContinents(), focus: { level: 'world', id: 'world' }, arrange: undefined });
    fireEvent.click(at('[data-continent="c-green"]'));
    expect(onFocus).toHaveBeenCalledWith({ level: 'continent', id: 'c-green' });
    fireEvent.click(screen.getByRole('button', { name: /Saltreach/ }));
    expect(onFocus).toHaveBeenLastCalledWith({ level: 'continent', id: 'c-salt' });
  });

  it('says what is missing when no continent has been placed on the world map', () => {
    const none = twoContinents();
    none.continents[0].placement = undefined;
    show({ map: none, focus: { level: 'world', id: 'world' } });
    expect(screen.getByText(/No continent has been placed on the world map yet/)).toBeTruthy();
    act(() => undefined);
  });
});

/** The stage's pose, read from the transform it is drawn with. */
const poseOf = (): { x: number; y: number; scale: number } => {
  const stage = document.querySelector('[aria-label^="Map picture"] > div') as HTMLElement;
  const match = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(stage.style.transform);
  if (!match) throw new Error(`no pose in "${stage.style.transform}"`);
  return { x: Number(match[1]), y: Number(match[2]), scale: Number(match[3]) };
};
const stage = (): Element => document.querySelector('[aria-label^="Map picture"] > div') as Element;

/** Makes the svg report that it is drawn `factor` times its own size (a zoomed picture), as the browser does under a CSS transform. */
function drawnAt(factor: number): void {
  const svg = document.querySelector('svg') as SVGSVGElement;
  const width = Number((svg.getAttribute('viewBox') as string).split(' ')[2]);
  svg.getBoundingClientRect = () => ({ width: width * factor, height: 100, x: 0, y: 0, top: 0, left: 0, right: width * factor, bottom: 100, toJSON: () => ({}) });
}

describe('SliceView: an empty sheet pans and things arrange (POINTER-07)', () => {
  it('Arrange on, a press on a box: the box arranges, the picture does not move, and the click that ends it opens nothing (E8)', () => {
    const { onMove, onFocus } = show();
    const before = poseOf();
    drag('[data-area="a-farm"]', 48, 32);
    expect(onMove).toHaveBeenCalledWith({ level: 'area', id: 'a-farm' }, 3, 2, 'snap');
    expect(poseOf()).toEqual(before);
    fireEvent.click(at('[data-area="a-farm"]'));
    expect(onFocus).not.toHaveBeenCalled();
  });

  it('Arrange on, a press on the empty sheet: the picture pans by the distance and nothing is moved (E8)', () => {
    const { onMove } = show();
    const before = poseOf();
    fireEvent.pointerDown(stage(), ptr(100, 100));
    fireEvent.pointerMove(picture(), ptr(160, 130));
    fireEvent.pointerUp(picture(), ptr(160, 130));
    expect(poseOf()).toEqual({ ...before, x: before.x + 60, y: before.y + 30 });
    expect(onMove).not.toHaveBeenCalled();
    expect(document.querySelector('[data-ghost]')).toBeNull();
  });

  it('Arrange off, a press on a box pans (it never arranges), and the click that ends the drag opens nothing; a plain click then opens the area (E8)', () => {
    const { onMove, onFocus } = show({ arrange: undefined });
    const before = poseOf();
    drag('[data-area="a-farm"]', 60, 0);
    expect(poseOf()).toEqual({ ...before, x: before.x + 60 });
    expect(onMove).not.toHaveBeenCalled();
    fireEvent.click(at('[data-area="a-farm"]'));
    expect(onFocus).not.toHaveBeenCalled();
    fireEvent.pointerDown(at('[data-area="a-farm"]'), ptr(100, 100));
    fireEvent.pointerUp(picture(), ptr(101, 100));
    fireEvent.click(at('[data-area="a-farm"]'));
    expect(onFocus).toHaveBeenCalledWith({ level: 'area', id: 'a-farm' });
  });

  it('Arrange on, a press that never leaves the box is a click and selects, with no pan and no move (E1)', () => {
    const { onMove, onSelectRoom } = show({ focus: { level: 'area', id: 'a-farm' } });
    const before = poseOf();
    fireEvent.pointerDown(at('[data-room="r-barn"]'), ptr(100, 100));
    fireEvent.pointerMove(picture(), ptr(102, 101));
    fireEvent.pointerUp(picture(), ptr(102, 101));
    fireEvent.click(at('[data-room="r-barn"]'));
    expect(onSelectRoom).toHaveBeenCalledWith('r-barn');
    expect(onMove).not.toHaveBeenCalled();
    expect(poseOf()).toEqual(before);
  });

  it('one gesture does one thing: a drag that arranged leaves the pose alone, and the next press on the sheet starts a pan afresh', () => {
    const { onMove } = show();
    const before = poseOf();
    drag('[data-area="a-farm"]', 16, 0);
    expect(onMove).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(stage(), ptr(10, 10));
    fireEvent.pointerMove(picture(), ptr(40, 10));
    fireEvent.pointerUp(picture(), ptr(40, 10));
    expect(poseOf()).toEqual({ ...before, x: before.x + 30 });
    expect(onMove).toHaveBeenCalledTimes(1);
  });
});

describe('SliceView: arranging while the picture is zoomed or panned (POINTER-05, E6)', () => {
  it.each([0.5, 2])('at %s times the size, a drag of that many pixels per cell still lands 3 cells right and 2 down', (factor) => {
    const { onMove } = show();
    drawnAt(factor);
    drag('[data-area="a-farm"]', 48 * factor, 32 * factor);
    expect(onMove).toHaveBeenCalledWith({ level: 'area', id: 'a-farm' }, 3, 2, 'snap');
  });

  it('after the picture was panned, the same drag lands on the same cells', () => {
    const { onMove } = show();
    fireEvent.pointerDown(stage(), ptr(100, 100));
    fireEvent.pointerMove(picture(), ptr(180, 160));
    fireEvent.pointerUp(picture(), ptr(180, 160));
    drag('[data-area="a-farm"]', 48, 32);
    expect(onMove).toHaveBeenCalledWith({ level: 'area', id: 'a-farm' }, 3, 2, 'snap');
  });

  it('a drop on an unchanged cell still moves nothing at a zoom', () => {
    const { onMove } = show();
    drawnAt(2);
    drag('[data-area="a-farm"]', 6, 5);
    expect(onMove).not.toHaveBeenCalled();
  });

  it('Escape cancels a drag in progress and never changes the zoom (E27)', () => {
    const { onMove } = show();
    fireEvent.wheel(picture(), { deltaY: -120, clientX: 10, clientY: 10 });
    const zoomed = poseOf();
    expect(zoomed.scale).toBeGreaterThan(1);
    fireEvent.pointerDown(at('[data-area="a-farm"]'), ptr(100, 100));
    fireEvent.pointerMove(picture(), ptr(160, 100));
    fireEvent.keyDown(picture(), { key: 'Escape' });
    fireEvent.pointerUp(picture(), ptr(160, 100));
    expect(onMove).not.toHaveBeenCalled();
    expect(poseOf()).toEqual(zoomed);
  });
});

describe('SliceView: the picture is operable and named (E37, E40, E41)', () => {
  it('is a focusable group whose name tells the keys, with the zoom row named for the picture', () => {
    show();
    const viewport = screen.getByRole('group', { name: /^Map picture\./ });
    expect(viewport.getAttribute('tabindex')).toBe('0');
    expect(viewport.getAttribute('aria-label')).toMatch(/arrow keys move.*plus and minus zoom.*Home fits/);
    expect(screen.getByRole('button', { name: 'Zoom the picture in' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Fit the picture' })).toBeTruthy();
  });

  it('draws the picture again only when its content changes: pan, zoom and the buttons leave the same svg element (E13)', () => {
    show();
    const drawn = document.querySelector('svg');
    fireEvent.wheel(picture(), { deltaY: -100, clientX: 20, clientY: 20 });
    fireEvent.click(screen.getByRole('button', { name: 'Zoom the picture in' }));
    const zoomedIn = poseOf().scale;
    fireEvent.click(screen.getByRole('button', { name: 'Zoom the picture out' }));
    expect(poseOf().scale).toBeLessThan(zoomedIn);
    fireEvent.click(screen.getByRole('button', { name: 'Fit the picture' }));
    fireEvent.keyDown(picture(), { key: 'ArrowLeft' });
    expect(document.querySelector('svg')).toBe(drawn);
  });

  it('keeps the arrow keys on the picture and not on the buttons beside it', () => {
    show();
    const before = poseOf();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Fit the picture' }), { key: 'Home' });
    // a key on a button bubbles to nothing that pans: the viewport is a sibling of the zoom row
    expect(poseOf()).toEqual(before);
    fireEvent.keyDown(picture(), { key: 'ArrowLeft' });
    expect(poseOf().x).toBe(before.x + 48);
  });

  it('its stylesheet stops the page scrolling and selecting text under a finger or the mouse (touch-action and user-select on the viewport)', () => {
    const css = fs.readFileSync(path.join(__dirname, '../../styles/SliceView.module.scss'), 'utf8');
    const block = /\.viewport \{([\s\S]*?)\n\}/.exec(css);
    expect(block).not.toBeNull();
    expect(block?.[1]).toMatch(/touch-action:\s*none/);
    expect(block?.[1]).toMatch(/user-select:\s*none/);
    expect(block?.[1]).toMatch(/overflow:\s*hidden/);
    expect(block?.[1]).toMatch(/focus-visible/);
  });
});

describe('SliceView arranging: free placement lands on hundredths of a cell (E7, E8)', () => {
  const free = (extra: Record<string, unknown> = {}) => {
    const onMove = jest.fn();
    show({ arrange: { onMove, freeAllowed: true, placement: 'free', ...extra } });
    return onMove;
  };

  it('reports a drop half a cell away as 1.5 and says it landed free: 24 px at 16 px a cell', () => {
    const onMove = free();
    drag('[data-area="a-farm"]', 24, 8);
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith({ level: 'area', id: 'a-farm' }, 1.5, 0.5, 'free');
  });

  it('snaps when the host does not allow free placement, whatever the chosen way and whatever is held', () => {
    const onMove = jest.fn();
    show({ arrange: { onMove, freeAllowed: false, placement: 'free' } });
    drag('[data-area="a-farm"]', 24, 8);
    expect(onMove).toHaveBeenLastCalledWith({ level: 'area', id: 'a-farm' }, 2, 1, 'snap');
    fireEvent.pointerDown(at('[data-area="a-farm"]'), ptr(100, 100, { altKey: true }));
    fireEvent.pointerMove(picture(), ptr(124, 108, { altKey: true }));
    fireEvent.pointerUp(picture(), ptr(124, 108, { altKey: true }));
    expect(onMove).toHaveBeenLastCalledWith({ level: 'area', id: 'a-farm' }, 2, 1, 'snap');
  });

  it('snaps in the snap way, and lands free for a drop with Alt held, read from the pointer event only', () => {
    const onMove = jest.fn();
    show({ arrange: { onMove, freeAllowed: true } });
    drag('[data-area="a-farm"]', 24, 8);
    expect(onMove).toHaveBeenLastCalledWith({ level: 'area', id: 'a-farm' }, 2, 1, 'snap');
    fireEvent.pointerDown(at('[data-area="a-farm"]'), ptr(100, 100));
    fireEvent.pointerMove(picture(), ptr(124, 108, { altKey: true }));
    fireEvent.pointerUp(picture(), ptr(124, 108, { altKey: true }));
    expect(onMove).toHaveBeenLastCalledWith({ level: 'area', id: 'a-farm' }, 1.5, 0.5, 'free');
  });

  it('works the landing out again from where the pointer let go when Alt changed since the last move', () => {
    const onMove = jest.fn();
    show({ arrange: { onMove, freeAllowed: true } });
    fireEvent.pointerDown(at('[data-area="a-farm"]'), ptr(100, 100));
    fireEvent.pointerMove(picture(), ptr(124, 108)); // snapped, 2 and 1
    fireEvent.pointerUp(picture(), ptr(124, 108, { altKey: true }));
    expect(onMove).toHaveBeenLastCalledWith({ level: 'area', id: 'a-farm' }, 1.5, 0.5, 'free');
    fireEvent.pointerDown(at('[data-area="a-farm"]'), ptr(100, 100));
    fireEvent.pointerMove(picture(), ptr(124, 108, { altKey: true })); // free, 1.5 and 0.5
    fireEvent.pointerUp(picture(), ptr(124, 108)); // Alt let go before the drop
    expect(onMove).toHaveBeenLastCalledWith({ level: 'area', id: 'a-farm' }, 2, 1, 'snap');
  });

  it('draws the outline where the free landing is, a half cell from the whole one', () => {
    const original = (SVGElement.prototype as unknown as { getBBox?: unknown }).getBBox;
    (SVGElement.prototype as unknown as { getBBox: () => unknown }).getBBox = () => ({ x: 10, y: 20, width: 30, height: 40 });
    try {
      free();
      fireEvent.pointerDown(at('[data-area="a-farm"]'), ptr(100, 100));
      fireEvent.pointerMove(picture(), ptr(124, 100));
      const ghost = document.querySelector('[data-ghost]') as Element;
      expect([ghost.getAttribute('x'), ghost.getAttribute('y')]).toEqual(['34', '20']);
      fireEvent.pointerMove(picture(), ptr(124, 100, { altKey: true })); // nothing changes: free already
      expect(document.querySelectorAll('[data-ghost]')).toHaveLength(1);
    } finally {
      (SVGElement.prototype as unknown as { getBBox?: unknown }).getBBox = original;
    }
  });

  it('keeps the press as the decider in the free way: a box arranges, the empty sheet pans, with or without Alt', () => {
    const onMove = free();
    const before = poseOf();
    fireEvent.pointerDown(stage(), ptr(100, 100, { altKey: true }));
    fireEvent.pointerMove(picture(), ptr(160, 130, { altKey: true }));
    fireEvent.pointerUp(picture(), ptr(160, 130, { altKey: true }));
    expect(poseOf()).toEqual({ ...before, x: before.x + 60, y: before.y + 30 });
    expect(onMove).not.toHaveBeenCalled();
    drag('[data-area="a-farm"]', 48, 32);
    expect(onMove).toHaveBeenCalledWith({ level: 'area', id: 'a-farm' }, 3, 2, 'free');
  });
});
