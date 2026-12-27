import { fireEvent, render, screen, within } from '@testing-library/react';
import type { MapFile } from '@shatteredarchive/shattered-maps-core';
import { candidatesMap, nlink, nroom } from '../../testing/neutralFixtures';
import SliceView, { type SliceViewProps } from './SliceView';
import fs from 'node:fs';
import path from 'node:path';

const clone = (): MapFile => JSON.parse(JSON.stringify(candidatesMap())) as MapFile;
const fields = (map: MapFile) => map.continents[0].areas[0].subzones[0].rooms;

/** The Fields with a staircase up from The Gate to The Top (floor 1), one down that nobody followed, and an exit from The Gate that lands far away (The Far Room). */
function withStairsAndTangle(): MapFile {
  const map = clone();
  const rooms = fields(map);
  rooms.push(nroom('r-top', 'The Top', 0, 0, { coords: { x: 0, y: 0, z: 1 } }), nroom('r-far', 'The Far Room', 6, 5));
  Object.assign(rooms[0].exits, { U: 'l-up', D: 'l-down', S: 'l-far' });
  map.links.push(
    nlink('l-up', 'r-gate', 'U', 'r-top', { state: 'confirmed', confidence: 0.9 }),
    nlink('l-down', 'r-gate', 'D', null),
    nlink('l-far', 'r-gate', 'S', 'r-far', { state: 'confirmed', confidence: 0.9 }),
  );
  return map;
}

const subzone = { level: 'subzone', id: 's-fields' } as const;

function show(props: Partial<SliceViewProps> = {}) {
  const handlers = { onFloor: jest.fn(), onFocus: jest.fn(), onSelectRoom: jest.fn(), onGoTo: jest.fn() };
  const view = render(<SliceView map={candidatesMap()} focus={subzone} floor={null} selectedRoom={null} {...handlers} {...props} />);
  return { ...handlers, view };
}
const q = (selector: string): Element[] => [...document.querySelectorAll(selector)];
const root = (): Element => document.querySelector('svg') as Element;

beforeEach(() => localStorage.clear());

describe('SliceView: an exit that leaves the picture, and a stairs arrow', () => {
  it('goes to the room the exit lands in when its chip is clicked, and selects nothing here', () => {
    const { onGoTo, onSelectRoom } = show();
    fireEvent.click(document.querySelector('g[data-link="l4"][data-offpage-to="r-quay"]') as Element);
    expect(onGoTo).toHaveBeenCalledTimes(1);
    expect(onGoTo).toHaveBeenCalledWith('r-quay');
    expect(onSelectRoom).not.toHaveBeenCalled();
  });

  it('goes to the room a stairs arrow names, even when that room is on another floor', () => {
    const { onGoTo, onSelectRoom, onFloor } = show({ map: withStairsAndTangle() });
    const up = document.querySelector('g[data-stairs="up"][data-stairs-to="r-top"]') as Element;
    expect(up).toBeTruthy();
    fireEvent.click(up.querySelector('polygon') as Element);
    expect(onGoTo).toHaveBeenCalledWith('r-top');
    expect(onSelectRoom).not.toHaveBeenCalled();
    expect(onFloor).not.toHaveBeenCalled(); // the app's one go-to step sets the floor, not a second callback
  });

  it('does nothing for a stairs arrow that leads somewhere nobody has followed', () => {
    const { onGoTo, onSelectRoom } = show({ map: withStairsAndTangle() });
    const down = document.querySelector('g[data-stairs="down"]') as Element;
    expect(down.getAttribute('data-stairs-to')).toBeNull();
    fireEvent.click(down.querySelector('polygon') as Element);
    expect(onGoTo).not.toHaveBeenCalled();
    expect(onSelectRoom).not.toHaveBeenCalled();
  });

  it('still selects a tile that is clicked, and a faint floor still chooses its floor', () => {
    const { onGoTo, onSelectRoom, onFloor } = show({ map: withStairsAndTangle() });
    fireEvent.click(document.querySelector('polygon[data-room="r-barn"]') as Element);
    expect(onSelectRoom).toHaveBeenCalledWith('r-barn');
    fireEvent.click(q('[data-ghost-room]')[0]);
    expect(onFloor).toHaveBeenCalledWith(1);
    expect(onGoTo).not.toHaveBeenCalled();
  });

  it('leaves the clicks alone when nobody is listening for a go-to', () => {
    const { onSelectRoom } = show({ onGoTo: undefined, map: withStairsAndTangle() });
    fireEvent.click(document.querySelector('g[data-link="l4"][data-offpage-to="r-quay"]') as Element);
    fireEvent.click((document.querySelector('g[data-stairs="up"]') as Element).querySelector('polygon') as Element);
    expect(onSelectRoom).not.toHaveBeenCalled();
    expect(screen.queryByText(/Leaving this page \(/)).toBeNull();
  });

  it('lists the exits that leave the page as buttons (the drawing cannot be tabbed through), each naming where it goes', () => {
    const { onGoTo } = show();
    const summary = screen.getByText('Leaving this page (1)');
    expect(summary.closest('details')).toBeTruthy();
    fireEvent.click(within(summary.closest('details') as HTMLElement).getByRole('button', { name: 'The Well E → The Quay' }));
    expect(onGoTo).toHaveBeenCalledWith('r-quay');
  });

  it('says so in the list when an exit leaves for a room that is not in the map, and still lets it be pressed', () => {
    const map = clone();
    map.links.find((l) => l.id === 'l4')!.to = 'r-gone';
    const { onGoTo } = show({ map });
    fireEvent.click(screen.getByRole('button', { name: 'The Well E → a room that is not in this map' }));
    expect(onGoTo).toHaveBeenCalledWith('r-gone');
  });

  it('lists nothing when no exit leaves the page, and on the picture of boxes', () => {
    const none = clone();
    none.links = none.links.filter((l) => l.id !== 'l4');
    show({ map: none });
    expect(screen.queryByText(/Leaving this page/)).toBeNull();
    document.body.innerHTML = '';
    show({ focus: { level: 'continent', id: 'c-green' } });
    expect(screen.queryByText(/Leaving this page/)).toBeNull();
  });

  it('shows a pointer over them (the stylesheet)', () => {
    const css = fs.readFileSync(path.join(__dirname, '../../styles/SliceView.module.scss'), 'utf8');
    expect(css).toMatch(/\[data-offpage-to\]\),\s*:global\(\[data-stairs-to\]\)\s*\{\s*cursor:\s*pointer/);
  });
});

describe('SliceView: the selected room\'s tangled exits', () => {
  const trace = (): Element | null => root().getAttribute('data-trace') === null ? null : root();
  const traceKey = (): Element | null => q('li[data-kind="trace"]')[0] ?? null;

  it('draws where each tangled exit of the selected room lands, and keys the curve in the legend', () => {
    show({ map: withStairsAndTangle(), selectedRoom: 'r-gate' });
    expect(root().getAttribute('data-trace')).toBe('r-gate');
    const lines = q('g[data-layer="trace"] [data-trace-to]');
    expect(lines.map((l) => [l.getAttribute('data-trace-to'), l.getAttribute('data-trace-exit')])).toEqual([['r-far', 'S']]);
    expect(traceKey()?.textContent).toMatch(/where each tangled exit of the selected room lands/);
  });

  it('draws nothing, and has no key, when the selected room has no tangled exit', () => {
    show({ map: withStairsAndTangle(), selectedRoom: 'r-barn' });
    expect(q('[data-layer="trace"]')).toHaveLength(0);
    expect(traceKey()).toBeNull();
  });

  it('takes the curve and its key away when the selection goes (a redraw from a picture with the mark to one without)', () => {
    const map = withStairsAndTangle();
    const { view, ...handlers } = show({ map, selectedRoom: 'r-gate' });
    expect(traceKey()).not.toBeNull();
    view.rerender(<SliceView map={map} focus={subzone} floor={null} selectedRoom={null} onFloor={handlers.onFloor} onFocus={handlers.onFocus} onSelectRoom={handlers.onSelectRoom} />);
    expect(trace()).toBeNull();
    expect(q('[data-layer="trace"]')).toHaveLength(0);
    expect(traceKey()).toBeNull();
    view.rerender(<SliceView map={map} focus={subzone} floor={null} selectedRoom="r-gate" onFloor={handlers.onFloor} onFocus={handlers.onFocus} onSelectRoom={handlers.onSelectRoom} />);
    expect(traceKey()).not.toBeNull();
  });

  it('asks for no trace for a room that is not on the drawn floor', () => {
    const map = withStairsAndTangle();
    show({ map, selectedRoom: 'r-top', floor: 0 }); // The Top is on floor 1
    expect(root().getAttribute('data-trace')).toBeNull();
    expect(traceKey()).toBeNull();
  });

  it('asks for no trace for an id that is not a room of the picture, or a room with no position', () => {
    const map = withStairsAndTangle();
    delete fields(map)[1].coords;
    show({ map, selectedRoom: 'r-barn' });
    expect(root().getAttribute('data-trace')).toBeNull();
    document.body.innerHTML = '';
    show({ map, selectedRoom: 'r-nowhere' });
    expect(root().getAttribute('data-trace')).toBeNull();
  });

  it('asks for no trace on a picture of boxes', () => {
    show({ focus: { level: 'continent', id: 'c-green' }, selectedRoom: 'r-gate' });
    expect(root().getAttribute('data-trace')).toBeNull();
    expect(q('[data-layer="trace"]')).toHaveLength(0);
  });

  it('treats a room whose coordinates have no z as being on floor 0', () => {
    const map = withStairsAndTangle();
    fields(map)[0].coords = { x: 0, y: 0 } as never;
    show({ map, selectedRoom: 'r-gate', floor: 0 });
    expect(root().getAttribute('data-trace')).toBe('r-gate');
  });

  it('traces the room of the room picture too', () => {
    show({ map: withStairsAndTangle(), focus: { level: 'room', id: 'r-gate' }, selectedRoom: 'r-gate' });
    expect(root().getAttribute('data-trace')).toBe('r-gate');
  });
});
