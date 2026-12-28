import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { Area, MapFile } from '@shatteredarchive/shattered-maps-core';
import { candidatesMap, nroom } from '../../testing/neutralFixtures';
import { installPointerEvent } from '../../testing/pointerEvent';
import { VIEW_KEY } from '../viewSettings';
import type { Focus } from '../zoom';
import AreaFinder, { MAX_FINDER_LISTED, type AreaFinderProps } from './AreaFinder';
import SliceView from './SliceView';

/** Greenmarch (the Farm placed, the Harbor not) plus Drylands (the Dunes placed, an Oasis with no rooms). Neither continent is placed on the world. */
function twoContinents(placed = false): MapFile {
  const map: MapFile = JSON.parse(JSON.stringify(candidatesMap()));
  map.continents[0].placement = placed ? { x: 0, y: 0, w: 2, h: 2 } : null;
  map.continents.push({
    id: 'c-dry',
    name: 'Drylands',
    placement: placed ? { x: 3, y: 0, w: 2, h: 2 } : null,
    areas: [
      { id: 'a-oasis', name: 'Oasis', placement: null, subzones: [] },
      { id: 'a-dune', name: 'Dunes', placement: { x: 0, y: 0, w: 1, h: 1 }, subzones: [{ id: 's-dune', name: 'Sand', kind: 'consistent', rooms: [nroom('r-dune', 'The Dune', 0, 0)] }] },
    ],
  });
  return map;
}

/** One continent whose areas are none of them placed. */
function unplaced(): MapFile {
  const map: MapFile = JSON.parse(JSON.stringify(candidatesMap()));
  for (const area of map.continents[0].areas) area.placement = null;
  return map;
}

const inFarm: Focus = { level: 'area', id: 'a-farm' };
const atGreen: Focus = { level: 'continent', id: 'c-green' };

function show(over: Partial<AreaFinderProps> = {}) {
  const onPickArea = jest.fn();
  const view = render(<AreaFinder map={candidatesMap()} focus={atGreen} onPickArea={onPickArea} {...over} />);
  return { onPickArea, view };
}
const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const picker = (): HTMLSelectElement => screen.getByRole('combobox', { name: 'Picture of' }) as HTMLSelectElement;

beforeAll(installPointerEvent);
beforeEach(() => localStorage.clear());

describe('AreaFinder: the list', () => {
  it('opens on the list, with each continent as a heading, its areas with rooms first (with their counts) and the empty ones after', () => {
    show({ map: twoContinents() });
    expect(screen.getByRole('region', { name: 'Areas' })).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Greenmarch', 'Drylands']);
    const names = screen.getAllByRole('button').filter((b) => !['List', 'Map'].includes(b.textContent as string)).map((b) => b.textContent);
    expect(names).toEqual(['North Farm 4 rooms', 'Harbor 1 room', 'Dunes 1 room', 'Oasis no rooms yet']);
  });

  it('marks the area the viewer is in, whichever level they are at inside it', () => {
    show({ focus: { level: 'subzone', id: 's-fields' } });
    expect(screen.getByRole('button', { name: /^North Farm/ }).getAttribute('aria-current')).toBe('true');
    expect(screen.getByRole('button', { name: /^Harbor/ }).getAttribute('aria-current')).toBeNull();
  });

  it('marks nothing at the continent', () => {
    show();
    expect(document.querySelector('[aria-current]')).toBeNull();
  });

  it('reports the area that is pressed', () => {
    const { onPickArea } = show({ map: twoContinents() });
    press('Dunes 1 room');
    expect(onPickArea).toHaveBeenCalledWith('a-dune');
    press('Oasis no rooms yet');
    expect(onPickArea).toHaveBeenLastCalledWith('a-oasis');
  });

  it('cuts a very long list and says how many there are', () => {
    const map: MapFile = JSON.parse(JSON.stringify(candidatesMap()));
    const extra: Area[] = Array.from({ length: MAX_FINDER_LISTED + 25 }, (_, i) => ({ id: `a-x${i}`, name: `Empty ${String(i).padStart(4, '0')}`, placement: null, subzones: [] }));
    map.continents[0].areas.push(...extra);
    show({ map });
    expect(screen.getAllByRole('button', { name: /^Empty / })).toHaveLength(MAX_FINDER_LISTED - 2); // the first 300 names hold the Farm and the Harbor too
    expect(screen.getByText(/Showing the first 300 of 327 areas/)).toBeTruthy();
  });
});

describe('AreaFinder: the choice between the list and the picture is kept only when pressed (E29)', () => {
  it('opens without writing anything, and shows the list as the pressed switch', () => {
    show();
    expect(localStorage.getItem(VIEW_KEY)).toBeNull();
    expect(screen.getByRole('button', { name: 'List' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Map' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('writes the picture when Map is pressed and removes the key when List is pressed back', () => {
    show();
    press('Map');
    expect(localStorage.getItem(VIEW_KEY)).toBe('{"finder":"map"}');
    expect(screen.getByRole('button', { name: 'Map' }).getAttribute('aria-pressed')).toBe('true');
    press('List');
    expect(localStorage.getItem(VIEW_KEY)).toBeNull();
    expect(screen.getByRole('button', { name: 'List' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('opens on the picture when that is what was kept, and keeps the floors choice stored beside it', () => {
    localStorage.setItem(VIEW_KEY, '{"floors":"all","finder":"map"}');
    show();
    expect(screen.getByRole('button', { name: 'Map' }).getAttribute('aria-pressed')).toBe('true');
    press('List');
    expect(JSON.parse(localStorage.getItem(VIEW_KEY) as string)).toEqual({ floors: 'all' });
  });

  it('runs with the choice for this visit even when the browser refuses to keep it', () => {
    const set = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      show();
      press('Map');
      expect(screen.getByRole('button', { name: 'Map' }).getAttribute('aria-pressed')).toBe('true');
    } finally {
      set.mockRestore();
    }
  });
});

describe('AreaFinder: the picture of a continent', () => {
  beforeEach(() => localStorage.setItem(VIEW_KEY, '{"finder":"map"}'));

  it('draws the continent\'s boxes on the dark theme, and offers only that continent when the map has one', () => {
    show();
    expect(within(picker()).getAllByRole('option').map((o) => o.textContent)).toEqual(['Greenmarch']);
    expect(document.querySelector('svg [data-area="a-farm"]')).toBeTruthy();
    // the core's dark theme: the box is the dark tile and the label the dark ink, never the light ones (the same numbers as SliceView.theme.test.tsx)
    expect(document.querySelector('svg [data-area="a-farm"]')?.getAttribute('fill')).toBe('#4a505b');
    expect(document.querySelector('svg text')?.getAttribute('fill')).toBe('#e8eaee');
    expect(screen.getByRole('group', { name: 'Picture zoom' })).toBeTruthy();
  });

  it('opens the area whose box is clicked', () => {
    const { onPickArea } = show();
    fireEvent.click(document.querySelector('svg [data-area="a-farm"]') as Element);
    expect(onPickArea).toHaveBeenCalledWith('a-farm');
  });

  it('does nothing for a click on the empty sheet', () => {
    const { onPickArea } = show();
    fireEvent.click(document.querySelector('[aria-label$="scroll to zoom."]') as Element);
    expect(onPickArea).not.toHaveBeenCalled();
  });

  it('marks the area the viewer is in on the picture, and says what the outline means', () => {
    show({ focus: inFarm });
    expect(document.querySelector('svg [data-area="a-farm"]')?.getAttribute('data-current')).toBe('true');
    expect(screen.getByText('The green outline is the area you are in.')).toBeTruthy();
  });

  it('moves the mark when the viewer moves, and takes it off when they are not in a box of this picture', () => {
    const map = twoContinents();
    const { view } = show({ map, focus: inFarm });
    expect(document.querySelector('svg [data-current="true"]')).toBeTruthy();
    view.rerender(<AreaFinder map={map} focus={{ level: 'area', id: 'a-dune' }} onPickArea={jest.fn()} />);
    expect(document.querySelector('svg [data-current="true"]')).toBeNull(); // Greenmarch is still drawn; the Dunes are in the other one
    expect(screen.queryByText('The green outline is the area you are in.')).toBeNull();
  });

  it('shows no mark note at the continent or for an area with no box (the Harbor is not placed)', () => {
    show({ focus: { level: 'area', id: 'a-harbor' } });
    expect(screen.queryByText('The green outline is the area you are in.')).toBeNull();
  });
});

describe('AreaFinder: several continents and the world', () => {
  beforeEach(() => localStorage.setItem(VIEW_KEY, '{"finder":"map"}'));

  it('offers the World first when there is more than one continent, and starts on the continent the viewer is in', () => {
    show({ map: twoContinents(true) });
    expect(within(picker()).getAllByRole('option').map((o) => o.textContent)).toEqual(['World', 'Greenmarch', 'Drylands']);
    expect(picker().value).toBe('c-green');
  });

  it('starts on the world when the viewer is not inside a continent that exists', () => {
    show({ map: twoContinents(true), focus: { level: 'world', id: 'world' } });
    expect(picker().value).toBe('world');
    expect(document.querySelector('svg [data-continent="c-dry"]')).toBeTruthy();
  });

  it('shows a continent when its box is clicked on the world picture', () => {
    show({ map: twoContinents(true), focus: { level: 'world', id: 'world' } });
    fireEvent.click(document.querySelector('svg [data-continent="c-dry"]') as Element);
    expect(picker().value).toBe('c-dry');
    expect(document.querySelector('svg [data-area="a-dune"]')).toBeTruthy();
  });

  it('changes the picture with the select, and the world picture opens no area', () => {
    const { onPickArea } = show({ map: twoContinents(true) });
    fireEvent.change(picker(), { target: { value: 'c-dry' } });
    expect(document.querySelector('svg [data-area="a-dune"]')).toBeTruthy();
    fireEvent.change(picker(), { target: { value: 'world' } });
    expect(document.querySelector('svg [data-area]')).toBeNull();
    expect(onPickArea).not.toHaveBeenCalled();
    expect(screen.queryByText('The green outline is the area you are in.')).toBeNull();
  });

  it('says so, and lists the continents, when none is placed on the world (E28)', () => {
    show({ map: twoContinents(false), focus: { level: 'world', id: 'world' } });
    expect(screen.getByRole('status').textContent).toMatch(/No continent has been placed on the world map yet/);
    expect(document.querySelector('svg')).toBeNull();
    press('Drylands 1 room');
    expect(picker().value).toBe('c-dry');
    expect(document.querySelector('svg [data-area="a-dune"]')).toBeTruthy();
  });

  it('falls back to a continent that exists when the one being shown has gone from the map', () => {
    const map = twoContinents(true);
    const { view } = show({ map, focus: { level: 'continent', id: 'c-dry' } });
    expect(picker().value).toBe('c-dry');
    const without: MapFile = { ...map, continents: [map.continents[0]] };
    view.rerender(<AreaFinder map={without} focus={atGreen} onPickArea={jest.fn()} />);
    expect(picker().value).toBe('c-green');
    expect(within(picker()).queryByRole('option', { name: 'World' })).toBeNull();
  });
});

describe('AreaFinder: edges of the map', () => {
  beforeEach(() => localStorage.setItem(VIEW_KEY, '{"finder":"map"}'));

  it('shows the one continent, not a world, when the viewer is at the world of a map that has one continent', () => {
    show({ focus: { level: 'world', id: 'world' } });
    expect(picker().value).toBe('c-green');
    expect(document.querySelector('svg [data-area="a-farm"]')).toBeTruthy();
  });

  it('says there is nothing to draw, and lists nothing, for a map with no continent (the page does not open the panel then)', () => {
    show({ map: { ...candidatesMap(), continents: [] }, focus: { level: 'world', id: 'world' } });
    expect(screen.getByRole('status').textContent).toMatch(/nothing to draw/);
    expect(document.querySelector('svg')).toBeNull();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });
});

describe('AreaFinder: when the continent being shown goes', () => {
  it('goes to the world when other continents are left, so the picture still has something to show', () => {
    localStorage.setItem(VIEW_KEY, '{"finder":"map"}');
    const map = twoContinents(true);
    const { view } = show({ map, focus: { level: 'continent', id: 'c-dry' } });
    const third = { ...map.continents[1], id: 'c-third', name: 'Thirdland' };
    view.rerender(<AreaFinder map={{ ...map, continents: [map.continents[0], third] }} focus={atGreen} onPickArea={jest.fn()} />);
    // the viewer is now in Greenmarch, but the choice made before is a continent that has gone: the world, which exists with two continents
    expect(picker().value).toBe('world');
  });
});

describe('AreaFinder: a continent with no placed area (E28)', () => {
  it('does not draw it, says why, and lists its areas so one can still be opened', () => {
    localStorage.setItem(VIEW_KEY, '{"finder":"map"}');
    const { onPickArea } = show({ map: unplaced() });
    expect(screen.getByRole('status').textContent).toMatch(/No area of this continent has been placed on its map yet/);
    expect(document.querySelector('svg')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Picture zoom' })).toBeNull();
    press('Harbor 1 room');
    expect(onPickArea).toHaveBeenCalledWith('a-harbor');
  });
});

describe('AreaFinder: moving the picture', () => {
  const ptr = (clientX: number, clientY: number) => ({ clientX, clientY, pointerId: 1, button: 0, isPrimary: true });

  it('a drag moves the finder\'s picture, and the click that ends it opens nothing; the next click does', () => {
    localStorage.setItem(VIEW_KEY, '{"finder":"map"}');
    const { onPickArea } = show();
    const viewport = screen.getByRole('group', { name: /^Continent picture/ });
    viewport.setPointerCapture = jest.fn();
    viewport.releasePointerCapture = jest.fn();
    const stageEl = viewport.firstElementChild as HTMLElement;
    const before = stageEl.style.transform;
    fireEvent.pointerDown(viewport, ptr(0, 0));
    fireEvent.pointerMove(viewport, ptr(60, 30));
    fireEvent.pointerUp(viewport, ptr(60, 30));
    expect(stageEl.style.transform).not.toBe(before);
    const box = document.querySelector('svg [data-area="a-farm"]') as Element;
    fireEvent.click(box);
    expect(onPickArea).not.toHaveBeenCalled();
    fireEvent.click(box);
    expect(onPickArea).toHaveBeenCalledWith('a-farm');
  });

  it('a gesture the system takes away ends the press: moving on afterwards does not move the picture', () => {
    localStorage.setItem(VIEW_KEY, '{"finder":"map"}');
    show();
    const viewport = screen.getByRole('group', { name: /^Continent picture/ });
    viewport.setPointerCapture = jest.fn();
    viewport.releasePointerCapture = jest.fn();
    const stageEl = viewport.firstElementChild as HTMLElement;
    const start = stageEl.style.transform;
    fireEvent.pointerDown(viewport, ptr(0, 0));
    fireEvent.pointerMove(viewport, ptr(60, 30));
    fireEvent.pointerCancel(viewport, ptr(60, 30));
    const cancelled = stageEl.style.transform;
    expect(cancelled).not.toBe(start);
    fireEvent.pointerMove(viewport, ptr(200, 200));
    expect(stageEl.style.transform).toBe(cancelled);
  });

  it('the buttons zoom in and out and fit it again', () => {
    localStorage.setItem(VIEW_KEY, '{"finder":"map"}');
    show();
    const stageEl = (screen.getByRole('group', { name: /^Continent picture/ }).firstElementChild) as HTMLElement;
    const fitted = stageEl.style.transform;
    fireEvent.click(screen.getByRole('button', { name: 'Zoom the picture in' }));
    const closer = stageEl.style.transform;
    expect(closer).not.toBe(fitted);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom the picture out' }));
    expect(stageEl.style.transform).toBe(fitted);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom the picture in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fit the picture' }));
    expect(stageEl.style.transform).toBe(fitted);
  });

  it('the keys of the picture work on it: an arrow moves it and Home fits it again', () => {
    localStorage.setItem(VIEW_KEY, '{"finder":"map"}');
    show();
    const viewport = screen.getByRole('group', { name: /^Continent picture/ });
    const stageEl = viewport.firstElementChild as HTMLElement;
    const fitted = stageEl.style.transform;
    expect(fireEvent.keyDown(viewport, { key: 'ArrowLeft' })).toBe(false);
    expect(stageEl.style.transform).not.toBe(fitted);
    fireEvent.keyDown(viewport, { key: 'Home' });
    expect(stageEl.style.transform).toBe(fitted);
  });
});

describe('AreaFinder: its own view of the picture', () => {
  it('zooming it leaves the map\'s picture where it was, and the other way round', () => {
    localStorage.setItem(VIEW_KEY, '{"finder":"map"}');
    const map = candidatesMap();
    render(
      <>
        <AreaFinder map={map} focus={atGreen} onPickArea={jest.fn()} />
        <SliceView map={map} focus={atGreen} floor={null} selectedRoom={null} onFloor={jest.fn()} onFocus={jest.fn()} onSelectRoom={jest.fn()} />
      </>,
    );
    const finderStage = (): string => (screen.getByRole('region', { name: 'Areas' }).querySelector('[aria-label$="scroll to zoom."] > div') as HTMLElement).style.transform;
    const mapStage = (): string => (document.querySelector('[aria-label^="Map picture"] > div') as HTMLElement).style.transform;
    const before = { finder: finderStage(), map: mapStage() };
    fireEvent.click(within(screen.getByRole('region', { name: 'Areas' })).getByRole('button', { name: 'Zoom the picture in' }));
    expect(mapStage()).toBe(before.map);
    fireEvent.click(screen.getAllByRole('button', { name: 'Zoom the picture in' })[1]);
    expect(finderStage()).not.toBe(before.finder);
  });
});

describe('AreaFinder: how it looks on the dark page', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../styles/AreaFinder.module.scss'), 'utf8');
  const slice = fs.readFileSync(path.join(__dirname, '../../styles/SliceView.module.scss'), 'utf8');

  it('sits in a module whose root takes the dark scheme, so its select and scrollbar follow it (TH-01)', () => {
    expect(css).toMatch(/\.finder\s*\{[^}]*@include c\.controls/);
  });

  it('gives the list a height of its own and scrolls it inside it (OVERLAY-01, E30)', () => {
    expect(css).toMatch(/\.body\s*\{[^}]*max-height:[^;]+;[^}]*overflow:\s*auto/);
  });

  it('draws on the same sheet colour as the map\'s picture (TH-11)', () => {
    const sheet = (text: string): string | undefined => /\$sheet:\s*(#[0-9a-f]{6})/i.exec(text)?.[1];
    expect(sheet(css)).toBeDefined();
    expect(sheet(css)).toBe(sheet(slice));
  });

  it('gives the box under the pointer and the area the viewer is in outlines that differ from each other', () => {
    expect(css).toMatch(/\[data-area\]:hover[^{]*\{[^}]*stroke:\s*\$stroke-hover/);
    expect(css).toMatch(/\[data-area\]\[data-current='true'\]\)\s*\{[^}]*stroke:\s*\$stroke-current/);
    const value = (name: string): string | undefined => new RegExp(`\\$${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(css)?.[1];
    expect(value('stroke-current')).not.toBe(value('stroke-hover'));
  });
});
