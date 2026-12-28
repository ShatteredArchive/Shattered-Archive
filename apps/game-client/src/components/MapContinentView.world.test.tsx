// The world picture inside the continent view: offered only when the map placed a continent, a press on a continent opens it.
import '@testing-library/jest-dom';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import type { WorldMapIndex } from '../features/worldmap/api';
import MapContinentView from './MapContinentView';

const placed: WorldMapIndex = {
  available: true,
  versionId: 'v1',
  credits: [],
  continents: [
    { id: 'a', name: 'Algoron', areas: 1, rooms: 5, placement: { x: 0, y: 0, w: 4, h: 3 } },
    { id: 'z', name: 'Zandar', areas: 1, rooms: 1, placement: { x: 6, y: 0, w: 3, h: 3 } },
    { id: 'q', name: 'Quiet Isle', areas: 0, rooms: 0 },
  ],
  areas: [
    { id: 'town', name: 'Old Town', continentId: 'a', rooms: 5, placement: { x: 0, y: 0, w: 3, h: 3 } },
    { id: 'sand', name: 'Sand Flats', continentId: 'z', rooms: 1, placement: { x: 0, y: 0 } },
  ],
};

const picture = () => screen.getByTestId('continent-picture');
const select = () => screen.getByRole('combobox', { name: 'Continent in the picture' }) as HTMLSelectElement;
const onChoose = jest.fn();

describe('the World choice', () => {
  it('is offered first when a continent is placed, draws the continents as boxes and names the unplaced one', () => {
    render(<MapContinentView index={placed} currentId="town" onChoose={onChoose} />);
    expect(Array.from(select().options, (o) => o.textContent)).toEqual(['World', 'Algoron', 'Quiet Isle', 'Zandar']);
    expect(select().value).toBe('a');
    fireEvent.change(select(), { target: { value: ':world' } });
    expect(select().value).toBe(':world');
    expect(picture().querySelector('[data-continent="a"]')).toBeInTheDocument();
    expect(picture().querySelector('[data-continent="z"]')).toBeInTheDocument();
    expect(picture().querySelector('[data-area]')).toBeNull();
    expect(picture().textContent).toContain('Not placed yet: Quiet Isle');
  });

  it('opens the continent whose box is pressed, and an area press in a continent still chooses the area', () => {
    render(<MapContinentView index={placed} currentId="town" onChoose={onChoose} />);
    fireEvent.change(select(), { target: { value: ':world' } });
    fireEvent.click(picture().querySelector('[data-continent="z"]') as Element);
    expect(select().value).toBe('z');
    expect(picture().querySelector('[data-area="sand"]')).toBeInTheDocument();
    expect(onChoose).not.toHaveBeenCalled();
    fireEvent.click(picture().querySelector('[data-area="sand"]') as Element);
    expect(onChoose).toHaveBeenCalledWith('sand');
  });

  it('is not offered when no continent is placed, and a later index without placements drops back to a continent', () => {
    const bare = { ...placed, continents: placed.continents.map(({ placement, ...c }) => ({ ...c, ...(placement ? { placement: null } : {}) })) };
    const { rerender } = render(<MapContinentView index={placed} currentId={null} onChoose={onChoose} />);
    fireEvent.change(select(), { target: { value: ':world' } });
    rerender(<MapContinentView index={bare} currentId={null} onChoose={onChoose} />);
    expect(Array.from(select().options, (o) => o.textContent)).toEqual(['Algoron', 'Quiet Isle', 'Zandar']);
    expect(select().value).toBe('a');
    expect(picture().querySelector('[data-area="town"]')).toBeInTheDocument();
  });
});
