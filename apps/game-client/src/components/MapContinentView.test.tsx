// The continent picture used for browsing, and the area panel's List / Map switch.
import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { renderSvg } from '@shatteredarchive/shattered-maps-core';
import type { LoadedArea, WorldMapApi, WorldMapIndex } from '../features/worldmap/api';
import { continentSlice } from '../features/worldmap/continent';
import type { BrowseView } from '../features/worldmap/settings';
import { fit } from '@shatteredarchive/shattered-maps-core';
import MapAreaPicker from './MapAreaPicker';
import MapContinentView from './MapContinentView';

const index: WorldMapIndex = {
  available: true,
  versionId: 'v1',
  credits: [],
  continents: [
    { id: 'z', name: 'Zandar', areas: 1, rooms: 1 },
    { id: 'a', name: 'algoron', areas: 3, rooms: 9 },
    { id: 'e', name: 'Empty', areas: 0, rooms: 0 },
  ],
  areas: [
    { id: 'town', name: 'Old Town', continentId: 'a', rooms: 5, placement: { x: 0, y: 0, w: 3, h: 3 } },
    { id: 'wood', name: 'Dark Wood', continentId: 'a', rooms: 3, placement: { x: 4, y: 0, w: 2, h: 2 } },
    { id: 'lost', name: 'Lost Isle', continentId: 'a', rooms: 1, placement: null },
    { id: 'sand', name: 'Sand Flats', continentId: 'z', rooms: 1, placement: { x: 0, y: 0 } },
  ],
  areaLinks: [
    { from: 'town', to: 'wood', dir: 'E', count: 2 },
    { from: 'town', to: 'sand', dir: 'S', count: 1 },
  ],
};

jest.mock('@shatteredarchive/shattered-maps-core', () => {
  const actual = jest.requireActual('@shatteredarchive/shattered-maps-core');
  return { ...actual, renderSvg: jest.fn(actual.renderSvg) };
});

const onChoose = jest.fn();
const picture = () => screen.getByTestId('continent-picture');
const box = (id: string) => picture().querySelector(`[data-area="${id}"]`) as Element;
const transform = () => (picture().firstElementChild as HTMLElement).style.transform;
const select = () => screen.getByRole('combobox', { name: 'Continent in the picture' }) as HTMLSelectElement;
const pointer = (type: string, x: number, y: number, target: Element, extra: object = {}) =>
  act(() => void target.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, ...extra })));

beforeEach(() => {
  jest.clearAllMocks();
  Element.prototype.setPointerCapture = jest.fn();
  Element.prototype.releasePointerCapture = jest.fn();
});

describe('continentSlice', () => {
  it('holds the continent’s areas and only the exits between them', () => {
    const slice = continentSlice(index, 'a');
    expect([slice.level, slice.title, slice.areas.map((a) => a.id)]).toEqual(['continent', 'algoron', ['town', 'wood', 'lost']]);
    expect(slice.areaLinks).toEqual([{ from: 'town', to: 'wood', dir: 'E', count: 2 }]);
    expect(continentSlice({ ...index, areaLinks: undefined }, 'gone')).toMatchObject({ title: 'gone', areas: [], areaLinks: [] });
  });
});

describe('MapContinentView', () => {
  it('opens the continent of the area shown, marks its box and names the unplaced ones', () => {
    render(<MapContinentView index={index} currentId="wood" onChoose={onChoose} />);
    expect(select().value).toBe('a');
    expect(Array.from(select().options, (o) => o.textContent)).toEqual(['algoron', 'Empty', 'Zandar']);
    expect(box('wood')).toHaveAttribute('data-current', 'true');
    expect(box('town')).not.toHaveAttribute('data-current');
    expect(picture().textContent).toContain('Not placed yet: Lost Isle');
  });

  it('opens the first continent by name with no area shown, and draws another or an empty one when chosen', () => {
    render(<MapContinentView index={index} currentId={null} onChoose={onChoose} />);
    expect(select().value).toBe('a');
    fireEvent.change(select(), { target: { value: 'z' } });
    expect(box('sand')).toBeInTheDocument();
    expect(box('town')).toBeNull();
    fireEvent.change(select(), { target: { value: 'e' } });
    expect(picture().textContent).toContain('Nothing mapped here yet');
  });

  it('shows nothing, without failing, for an index with no continent', () => {
    render(<MapContinentView index={{ ...index, continents: [], areas: [] }} currentId={null} onChoose={onChoose} />);
    expect(picture().textContent).toContain('Nothing mapped here yet');
  });

  it('chooses the box pressed, and nothing for a press on the empty picture', () => {
    render(<MapContinentView index={index} currentId={null} onChoose={onChoose} />);
    fireEvent.click(picture());
    expect(onChoose).not.toHaveBeenCalled();
    pointer('pointerdown', 10, 10, box('wood'));
    pointer('pointermove', 11, 11, box('wood'));
    pointer('pointerup', 11, 11, box('wood'));
    fireEvent.click(box('wood'));
    expect(onChoose).toHaveBeenCalledWith('wood');
    expect(Element.prototype.setPointerCapture).not.toHaveBeenCalled();
  });

  it('moves on a drag without choosing the box under the release, and chooses again on the next press', () => {
    render(<MapContinentView index={index} currentId={null} onChoose={onChoose} />);
    const before = transform();
    pointer('pointerdown', 10, 10, box('wood'));
    pointer('pointermove', 60, 40, picture());
    const moved = transform();
    pointer('pointermove', 70, 45, picture());
    expect(transform()).not.toBe(moved);
    pointer('pointerup', 70, 45, picture());
    expect(transform()).not.toBe(before);
    fireEvent.click(box('wood'));
    expect(onChoose).not.toHaveBeenCalled();
    expect(Element.prototype.setPointerCapture).toHaveBeenCalledTimes(1);
    expect(Element.prototype.releasePointerCapture).toHaveBeenCalledTimes(1);
    fireEvent.click(box('town'));
    expect(onChoose).toHaveBeenCalledWith('town');
  });

  it('still drags where the browser cannot capture the pointer', () => {
    delete (Element.prototype as Partial<Element>).setPointerCapture;
    delete (Element.prototype as Partial<Element>).releasePointerCapture;
    render(<MapContinentView index={index} currentId={null} onChoose={onChoose} />);
    const before = transform();
    pointer('pointerdown', 10, 10, picture());
    pointer('pointermove', 60, 40, picture());
    pointer('pointerup', 60, 40, picture());
    expect(transform()).not.toBe(before);
  });

  it('ignores another mouse button, and moves and releases with no press', () => {
    render(<MapContinentView index={index} currentId={null} onChoose={onChoose} />);
    const before = transform();
    act(() => void picture().dispatchEvent(new MouseEvent('pointerdown', { clientX: 0, clientY: 0, button: 2, bubbles: true })));
    pointer('pointermove', 80, 80, picture());
    pointer('pointerup', 80, 80, picture());
    expect(transform()).toBe(before);
  });

  it('zooms with the wheel and the buttons, and Fit brings the whole continent back', () => {
    render(<MapContinentView index={index} currentId={null} onChoose={onChoose} />);
    const fitted = transform();
    const scale = () => Number(/scale\(([\d.]+)\)/.exec(transform())![1]);
    const start = scale();
    act(() => void picture().dispatchEvent(new WheelEvent('wheel', { deltaY: -200, bubbles: true, cancelable: true })));
    expect(scale()).toBeGreaterThan(start);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom the picture out' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom the picture out' }));
    expect(scale()).toBeLessThan(start * Math.exp(0.3));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom the picture in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fit the continent' }));
    expect(transform()).toBe(fitted);
  });

  it('fits and zooms around the middle of the box it is really shown in', () => {
    render(<MapContinentView index={index} currentId={null} onChoose={onChoose} />);
    Object.defineProperty(picture(), 'clientWidth', { value: 800 });
    Object.defineProperty(picture(), 'clientHeight', { value: 600 });
    const svg = picture().querySelector('svg') as SVGSVGElement;
    const content = { x: 0, y: 0, width: Number(svg.getAttribute('width')), height: Number(svg.getAttribute('height')) };
    const pose = () => /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(transform())!.slice(1).map(Number);
    fireEvent.click(screen.getByRole('button', { name: 'Fit the continent' }));
    const want = fit(content, { width: 800, height: 600 });
    const [x, y, scale] = pose();
    expect([x, y, scale]).toEqual([expect.closeTo(want.x), expect.closeTo(want.y), expect.closeTo(want.scale)]);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom the picture in' }));
    const [zx, zy, zoomed] = pose();
    expect(zoomed).toBeGreaterThan(scale);
    // the picture point in the middle of the box stays there
    expect((400 - zx) / zoomed).toBeCloseTo((400 - x) / scale);
    expect((300 - zy) / zoomed).toBeCloseTo((300 - y) / scale);
  });

  it('leaves a picture that states no size where it is', () => {
    (renderSvg as jest.Mock).mockReturnValueOnce('<svg></svg>');
    render(<MapContinentView index={index} currentId={null} onChoose={onChoose} />);
    expect(transform()).toBe('translate(0px, 0px) scale(1)');
  });
});

describe('the area panel’s List / Map switch', () => {
  const town = { id: 'town' } as unknown as LoadedArea;
  const api = {
    getIndex: jest.fn(async () => ({ ok: true, value: index })),
    getArea: jest.fn(async () => ({ ok: true, value: town })),
  } as unknown as WorldMapApi;
  const onPick = jest.fn();
  const Panel: React.FC<{ onView: (v: BrowseView) => void }> = ({ onView }) => {
    const [view, setView] = React.useState<BrowseView>('list');
    return (
      <MapAreaPicker
        api={api}
        currentId={null}
        view={view}
        onView={(v) => {
          onView(v);
          setView(v);
        }}
        onPick={onPick}
        onClose={() => undefined}
      />
    );
  };

  it('switches between the names and the picture, reporting each choice, and a box loads its area', async () => {
    const onView = jest.fn();
    render(<Panel onView={onView} />);
    await act(async () => undefined);
    const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');
    expect([pressed('List'), pressed('Map')]).toEqual(['true', 'false']);
    fireEvent.click(screen.getByRole('button', { name: 'Map' }));
    expect(onView).toHaveBeenLastCalledWith('map');
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    await act(async () => void fireEvent.click(box('town')));
    expect(api.getArea).toHaveBeenCalledWith('town', expect.anything());
    expect(onPick).toHaveBeenCalledWith(town);
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(onView).toHaveBeenLastCalledWith('list');
    expect(screen.getByRole('searchbox', { name: 'Find an area' })).toBeInTheDocument();
    expect(screen.queryByTestId('continent-picture')).not.toBeInTheDocument();
  });
});
