import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { candidatesMap } from '../../testing/neutralFixtures';
import { MAX_QUERY, buildFindIndex, search, type FindResult } from '../find';
import FindPanel, { type FindPanelProps } from './FindPanel';

const result = (text: string, map = candidatesMap()): FindResult => search(buildFindIndex(map), text);

function show(text: string, over: Partial<FindPanelProps> = {}) {
  const handlers = { onText: jest.fn(), onPickPlace: jest.fn(), onPickArea: jest.fn(), onPickRoom: jest.fn(), onBack: jest.fn() };
  const view = render(<FindPanel text={text} result={result(text)} canGoBack={false} ringed={false} {...handlers} {...over} />);
  return { ...handlers, view };
}
const box = (): HTMLInputElement => screen.getByRole('textbox', { name: /Find/ }) as HTMLInputElement;

describe('FindPanel: the box', () => {
  it('is a search landmark with a labelled box that says what to type', () => {
    show('');
    expect(screen.getByRole('search', { name: 'Find a place' })).toBeTruthy();
    expect(box().placeholder).toBe('part of a room, area or continent name');
    expect(box().value).toBe('');
    expect(screen.queryByRole('region', { name: 'Search results' })).toBeNull();
  });

  it('reports what is typed, as typed', () => {
    const { onText } = show('');
    fireEvent.change(box(), { target: { value: 'Ga' } });
    expect(onText).toHaveBeenCalledWith('Ga');
  });

  it('shows the text it was given', () => {
    show('gate');
    expect(box().value).toBe('gate');
  });

  it('leaves the keys of the picture alone: none typed here is stopped, so the browser still types, zooms and moves the field\'s caret (E9)', () => {
    show('gate');
    for (const key of ['ArrowLeft', 'ArrowUp', '+', '-', 'Home', 'PageUp', 'PageDown']) expect(fireEvent.keyDown(box(), { key })).toBe(true);
    expect(fireEvent.keyDown(box(), { key: '+', ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(box(), { key: 'ArrowLeft', altKey: true })).toBe(true);
  });

  it('asks for more than one letter, and says when the text was cut', () => {
    const one = show('g');
    expect(screen.getByRole('status').textContent).toBe('Type at least 2 letters.');
    expect(screen.queryByRole('region', { name: 'Search results' })).toBeNull();
    one.view.unmount();
    const long = show(`gate ${'x'.repeat(200)}`);
    expect(screen.getByRole('status').textContent).toBe(`Only the first ${MAX_QUERY} characters are used.`);
    long.view.unmount();
    show('gate');
    expect(screen.queryByRole('status')).toBeNull(); // nothing to say, no status region either
  });
});

describe('FindPanel: the results', () => {
  it('says nothing is called that, in words, when nothing matches', () => {
    show('zzzz');
    expect(screen.getByRole('region', { name: 'Search results' }).textContent).toBe('Nothing is called “zzzz”.');
  });

  it('lists places first, with what each is, then the rooms under their continent and area, each area with its count', () => {
    show('ar');
    const results = within(screen.getByRole('region', { name: 'Search results' }));
    expect(results.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Places', 'Greenmarch']);
    const places = within(results.getByRole('list', { name: 'Places' }));
    expect(places.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Greenmarch continent, 5 rooms',
      'Harbor area in Greenmarch, 1 room',
      'North Farm area in Greenmarch, 4 rooms',
    ]);
    const farm = results.getByRole('button', { name: 'Open North Farm, 2 matches' });
    expect(farm.textContent).toBe('North Farm 2 matches');
    expect(results.getByRole('button', { name: 'The Barn' })).toBeTruthy();
  });

  it('chooses a place, an area (with where it opens) and a room', () => {
    const { onPickPlace, onPickArea, onPickRoom } = show('ar');
    fireEvent.click(screen.getByRole('button', { name: /^Harbor/ }));
    expect(onPickPlace).toHaveBeenCalledWith({ kind: 'area', id: 'a-harbor', name: 'Harbor', where: 'Greenmarch', rooms: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Open North Farm, 2 matches' }));
    expect(onPickArea).toHaveBeenCalledWith(expect.objectContaining({ areaId: 'a-farm', count: 2, open: { roomId: 'r-cellar', subzoneId: 's-cellar', floor: 0 } })); // one match in each subzone on floor 0: a tie goes to the first subzone id
    fireEvent.click(screen.getByRole('button', { name: 'The Barn' }));
    expect(onPickRoom).toHaveBeenCalledWith({ id: 'r-barn', title: 'The Barn' });
  });

  it('counts the places it does not list, and says how to see them', () => {
    const map = candidatesMap();
    for (let i = 0; i < 25; i += 1) map.continents[0].areas.push({ id: `a-z${i}`, name: `Zone ${i}`, placement: null, subzones: [] });
    show('zone', { result: result('zone', map) });
    expect(screen.getByRole('list', { name: 'Places' }).querySelectorAll('li')).toHaveLength(20);
    expect(screen.getByText('and 5 more places: type more of the name.')).toBeTruthy();
  });

  it('says how many of the rooms are shown when the list was cut, and still shows an area with no rooms listed', () => {
    const cut: FindResult = { ...result('room'), status: 'ready', total: 1234, shown: 500, groups: [{ continentId: 'c', continentName: 'Alpha', areas: [{ areaId: 'a', areaName: 'Zone 01', count: 1000, rooms: [], open: { roomId: 'r-1', subzoneId: 's', floor: 0 } }] }] };
    show('room', { result: cut });
    expect(screen.getByText(/^Showing 500 of 1,234 rooms/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open Zone 01, 1,000 matches' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Search results' }).querySelectorAll('ul li button')).toHaveLength(0);
  });

  it('says nothing about a cut when nothing was cut', () => {
    show('gate');
    expect(screen.queryByText(/Showing/)).toBeNull();
  });
});

describe('FindPanel: Back to start and the rings', () => {
  it('shows Back to start only once there is a start to go back to', () => {
    const { onBack, view } = show('');
    expect(screen.queryByRole('button', { name: 'Back to start' })).toBeNull();
    view.rerender(<FindPanel text="" result={result('')} canGoBack ringed={false} onText={jest.fn()} onPickPlace={jest.fn()} onPickArea={jest.fn()} onPickRoom={jest.fn()} onBack={onBack} />);
    fireEvent.click(screen.getByRole('button', { name: 'Back to start' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('tells how to take the rings off only while there are rings', () => {
    const { view } = show('gate');
    expect(screen.queryByText(/Esc takes the rings off/)).toBeNull();
    view.rerender(<FindPanel text="gate" result={result('gate')} canGoBack={false} ringed onText={jest.fn()} onPickPlace={jest.fn()} onPickArea={jest.fn()} onPickRoom={jest.fn()} onBack={jest.fn()} />);
    expect(screen.getByText(/Esc takes the rings off/)).toBeTruthy();
  });
});

describe('FindPanel: the Areas button', () => {
  it('is not there unless the page gives a way to open the area finder', () => {
    show('');
    expect(screen.queryByRole('button', { name: 'Areas' })).toBeNull();
  });

  it('says whether the area finder is open, and asks the page to open or close it', () => {
    const onAreas = jest.fn();
    const { view } = show('', { onAreas, areasOpen: false });
    const button = screen.getByRole('button', { name: 'Areas' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-controls')).toBe('area-finder');
    fireEvent.click(button);
    expect(onAreas).toHaveBeenCalledTimes(1);
    view.rerender(<FindPanel text="" result={result('')} canGoBack={false} ringed={false} onText={jest.fn()} onPickPlace={jest.fn()} onPickArea={jest.fn()} onPickRoom={jest.fn()} onBack={jest.fn()} onAreas={onAreas} areasOpen />);
    expect(screen.getByRole('button', { name: 'Areas' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('is closed when the page does not say', () => {
    show('', { onAreas: jest.fn() });
    expect(screen.getByRole('button', { name: 'Areas' }).getAttribute('aria-expanded')).toBe('false');
  });
});

describe('FindPanel: how it looks on the dark page', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../styles/FindPanel.module.scss'), 'utf8');
  const mixin = fs.readFileSync(path.join(__dirname, '../../styles/_neutral-controls.scss'), 'utf8');

  it('sits in a module whose root takes the dark scheme: the box, its caret and its selection, and the results\' scrollbar (TH-01, TH-04)', () => {
    expect(css).toMatch(/\.find\s*\{[^}]*@include c\.controls/);
    expect(mixin).toMatch(/color-scheme:\s*dark/);
    expect(mixin).toMatch(/input/);
    expect(mixin).toMatch(/::selection/);
  });

  it('gives the results a height of their own and scrolls them inside it (OVERLAY-01)', () => {
    expect(css).toMatch(/\.results\s*\{[^}]*max-height:[^;]+;[^}]*overflow:\s*auto/);
  });
});
