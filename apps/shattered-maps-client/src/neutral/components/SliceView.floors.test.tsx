import { fireEvent, render, screen, within } from '@testing-library/react';
import type { MapFile } from '@shatteredarchive/shattered-maps-core';
import { candidatesMap, nroom } from '../../testing/neutralFixtures';
import { VIEW_KEY } from '../viewSettings';
import SliceView, { type SliceViewProps } from './SliceView';
import fs from 'node:fs';
import path from 'node:path';

/** An invented area on two floors: The Gate and The Barn on floor 0, The Well on floor 1. */
function twoFloors(): MapFile {
  const map: MapFile = JSON.parse(JSON.stringify(candidatesMap()));
  map.continents[0].areas[0].subzones[0].rooms[2].coords = { x: 1, y: 1, z: 1 };
  return map;
}

/** Floors 0, 1 and 5, to prove a key goes to the next floor that has rooms and not to the next number. */
function gappedFloors(): MapFile {
  const map = twoFloors();
  map.continents[0].areas[0].subzones[0].rooms.push(nroom('r-roof', 'The Roof', 0, 0, { coords: { x: 0, y: 0, z: 5 } }));
  return map;
}

const subzone = { level: 'subzone', id: 's-fields' } as const;

function show(props: Partial<SliceViewProps> = {}) {
  const handlers = { onFloor: jest.fn(), onFocus: jest.fn(), onSelectRoom: jest.fn() };
  const view = render(<SliceView map={twoFloors()} focus={subzone} floor={null} selectedRoom={null} {...handlers} {...props} />);
  return { ...handlers, view };
}

const q = (selector: string): Element[] => [...document.querySelectorAll(selector)];
const root = (): Element => document.querySelector('svg') as Element;
const viewport = (): HTMLElement => document.querySelector('[aria-label^="Map picture"]') as HTMLElement;
const selectOf = (): HTMLSelectElement => screen.getByRole('combobox', { name: 'Other floors' }) as HTMLSelectElement;

beforeEach(() => localStorage.clear());

describe('SliceView: the floors behind the drawn one', () => {
  it('shows the nearby floors faintly by default, and says so in the select', () => {
    show();
    expect(root().getAttribute('data-ghosts')).toBe('2');
    const ghosts = q('[data-ghost-room]');
    expect(ghosts.map((g) => [g.getAttribute('data-ghost-room'), g.getAttribute('data-ghost-floor')])).toEqual([['r-well', '1']]);
    expect(selectOf().value).toBe('near');
    expect(within(selectOf()).getAllByRole('option').map((o) => o.textContent)).toEqual(['This floor only', 'Nearby floors (2 up and down)', 'All floors']);
  });

  it.each(['near', 'this'])('draws every floor in the slice\'s frame with "%s" chosen (the view does not move on a floor change)', (mode) => {
    // the two floors hold rooms at different places, so a frame of the drawn floor alone would differ between them
    const map = twoFloors();
    map.continents[0].areas[0].subzones[0].rooms[2].coords = { x: 6, y: 4, z: 1 };
    const { view, onFloor } = show({ map });
    fireEvent.change(selectOf(), { target: { value: mode } });
    const frame = (): string => [root().getAttribute('width'), root().getAttribute('height'), root().getAttribute('viewBox')].join('|');
    const polygon = (id: string): string | null => document.querySelector(`polygon[data-room="${id}"]`)?.getAttribute('points') ?? null;
    const leftOf = (points: string | null): number => Math.min(...(points ?? '').split(' ').map((p) => Number(p.split(',')[0])));
    const floor0 = frame();
    const gate = polygon('r-gate');
    expect(Number(floor0.split('|')[0])).toBeGreaterThan(600); // wide enough for the well at x 6, which is on another floor
    view.rerender(<SliceView map={map} focus={subzone} floor={1} selectedRoom={null} onFloor={onFloor} onFocus={() => undefined} onSelectRoom={() => undefined} />);
    expect(frame()).toBe(floor0); // the slice's frame, not the drawn floor's
    expect(leftOf(polygon('r-well'))).toBeGreaterThan(600); // six cells in, not moved to the corner as the lone room of its floor
    view.rerender(<SliceView map={map} focus={subzone} floor={0} selectedRoom={null} onFloor={onFloor} onFocus={() => undefined} onSelectRoom={() => undefined} />);
    expect(polygon('r-gate')).toBe(gate); // the room is where it was
  });

  it('asks for no other floor when the choice is this floor only, and keeps the choice in this browser', () => {
    show();
    fireEvent.change(selectOf(), { target: { value: 'this' } });
    expect(q('[data-ghost-room]')).toHaveLength(0);
    expect(root().getAttribute('data-ghosts')).toBeNull();
    expect(selectOf().value).toBe('this');
    expect(localStorage.getItem(VIEW_KEY)).toBe('{"floors":"this"}');
  });

  it('asks for every floor, and a choice back to the default removes the stored key', () => {
    show();
    fireEvent.change(selectOf(), { target: { value: 'all' } });
    expect(root().getAttribute('data-ghosts')).toBe('8');
    expect(localStorage.getItem(VIEW_KEY)).toBe('{"floors":"all"}');
    fireEvent.change(selectOf(), { target: { value: 'near' } });
    expect(root().getAttribute('data-ghosts')).toBe('2');
    expect(localStorage.getItem(VIEW_KEY)).toBeNull();
  });

  it('opens with the stored choice, and reads garbage as the default', () => {
    localStorage.setItem(VIEW_KEY, '{"floors":"all"}');
    const first = show();
    expect(selectOf().value).toBe('all');
    expect(root().getAttribute('data-ghosts')).toBe('8');
    first.view.unmount();
    localStorage.setItem(VIEW_KEY, '{"floors":"everything"}');
    show();
    expect(selectOf().value).toBe('near');
  });

  it('keeps working, with the choice for this visit, when the browser will not store it', () => {
    const set = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      show();
      fireEvent.change(selectOf(), { target: { value: 'this' } });
      expect(selectOf().value).toBe('this');
      expect(q('[data-ghost-room]')).toHaveLength(0);
    } finally {
      set.mockRestore();
    }
  });

  it('offers no other-floors choice, and draws no ghost, where there is one floor, no area floor or a room', () => {
    show({ map: candidatesMap() });
    expect(screen.queryByRole('combobox', { name: 'Other floors' })).toBeNull();
    expect(q('[data-ghost-room]')).toHaveLength(0);
    document.body.innerHTML = '';
    show({ focus: { level: 'room', id: 'r-gate' } });
    expect(screen.queryByRole('combobox', { name: 'Other floors' })).toBeNull();
  });

  it('chooses the floor of a faint room that is clicked, and selects nothing', () => {
    const { onFloor, onSelectRoom } = show();
    fireEvent.click(q('[data-ghost-room]')[0]);
    expect(onFloor).toHaveBeenCalledWith(1);
    expect(onSelectRoom).not.toHaveBeenCalled();
  });

  it('still selects a drawn room, and ignores a click on the empty sheet', () => {
    const { onFloor, onSelectRoom } = show();
    fireEvent.click(document.querySelector('polygon[data-room="r-gate"]') as Element);
    expect(onSelectRoom).toHaveBeenCalledWith('r-gate');
    fireEvent.click(root());
    expect(onFloor).not.toHaveBeenCalled();
  });

  it('says in words when the other floors hold too many rooms to draw, and draws none of them', () => {
    const big = twoFloors();
    // an invented crowd on floor 0 (more than the renderer draws behind another floor), the drawn floor being 1
    big.continents[0].areas[0].subzones[0].rooms = [
      nroom('r-top', 'The Top', 0, 0, { coords: { x: 0, y: 0, z: 1 } }),
      ...Array.from({ length: 6001 }, (_, i) => nroom(`r-${i}`, `Room ${i}`, i % 100, Math.floor(i / 100))),
    ];
    show({ map: big, floor: 1 });
    expect(root().getAttribute('data-ghosts')).toBe('skipped');
    expect(q('[data-ghost-room]')).toHaveLength(0);
    expect(screen.getByRole('status').textContent).toMatch(/too many rooms to draw faintly/);
  });

  it('says nothing about skipped floors when they were drawn', () => {
    show();
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('SliceView: PageUp and PageDown', () => {
  it('go to the next floor above and below, and stop at the ends', () => {
    const { onFloor, view } = show({ map: gappedFloors(), floor: 1 });
    expect(fireEvent.keyDown(viewport(), { key: 'PageUp' })).toBe(false);
    expect(onFloor).toHaveBeenLastCalledWith(5); // the next floor that has rooms, not floor 2
    expect(fireEvent.keyDown(viewport(), { key: 'PageDown' })).toBe(false);
    expect(onFloor).toHaveBeenLastCalledWith(0);
    onFloor.mockClear();
    view.rerender(<SliceView map={gappedFloors()} focus={subzone} floor={5} selectedRoom={null} onFloor={onFloor} onFocus={() => undefined} onSelectRoom={() => undefined} />);
    fireEvent.keyDown(viewport(), { key: 'PageUp' });
    expect(onFloor).not.toHaveBeenCalled(); // the top
    view.rerender(<SliceView map={gappedFloors()} focus={subzone} floor={0} selectedRoom={null} onFloor={onFloor} onFocus={() => undefined} onSelectRoom={() => undefined} />);
    fireEvent.keyDown(viewport(), { key: 'PageDown' });
    expect(onFloor).not.toHaveBeenCalled(); // the bottom
  });

  it('start from the floor the picture opens on when none was chosen', () => {
    const { onFloor } = show({ map: gappedFloors(), floor: null }); // the busiest floor is 0
    fireEvent.keyDown(viewport(), { key: 'PageUp' });
    expect(onFloor).toHaveBeenCalledWith(1);
  });

  it('do nothing, and are left to the browser, with one floor', () => {
    const { onFloor } = show({ map: candidatesMap() });
    expect(fireEvent.keyDown(viewport(), { key: 'PageUp' })).toBe(true);
    expect(fireEvent.keyDown(viewport(), { key: 'PageDown' })).toBe(true);
    expect(onFloor).not.toHaveBeenCalled();
  });

  it('do nothing on the room, continent and world pictures, which have no floors', () => {
    const room = show({ focus: { level: 'room', id: 'r-gate' } });
    expect(fireEvent.keyDown(viewport(), { key: 'PageUp' })).toBe(true);
    expect(room.onFloor).not.toHaveBeenCalled();
    room.view.unmount();
    const continent = show({ focus: { level: 'continent', id: 'c-green' } });
    expect(fireEvent.keyDown(viewport(), { key: 'PageDown' })).toBe(true);
    expect(continent.onFloor).not.toHaveBeenCalled();
  });

  it('are left alone while typing in the other-floors select', () => {
    const { onFloor } = show();
    expect(fireEvent.keyDown(selectOf(), { key: 'PageUp' })).toBe(true);
    expect(onFloor).not.toHaveBeenCalled();
  });
});

describe('SliceView: the other-floors choice looks right on the dark page', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'styles', 'SliceView.module.scss'), 'utf8');

  it('sits in the module whose root takes the dark scheme, so the select and its popup are dark (TH-02)', () => {
    expect(css).toMatch(/\.view\s*\{[^}]*@include c\.controls/);
    const mixin = fs.readFileSync(path.join(__dirname, '..', '..', 'styles', '_neutral-controls.scss'), 'utf8');
    expect(mixin).toMatch(/color-scheme:\s*dark/);
    expect(mixin).toMatch(/select,/);
  });

  it('gives the floor row and the choice room to wrap, and the note a warning colour that is not the sheet', () => {
    expect(css).toMatch(/\.floorBar\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(css).toMatch(/\.note\s*\{[^}]*color:\s*\$warn/);
  });

  it('marks the floor in use with a rule that beats the controls mixin\'s button rule (a bare class would lose to it)', () => {
    expect(css).toMatch(/\.floors button\.active\s*\{[^}]*border-color:\s*\$accent/);
    expect(css).not.toMatch(/^\.active\s*\{/m);
  });

  it('shows a pointer over a faint room', () => {
    expect(css).toMatch(/\[data-ghost-room\]\)\s*\{\s*cursor:\s*pointer/);
  });
});
