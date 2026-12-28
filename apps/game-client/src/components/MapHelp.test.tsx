import '@testing-library/jest-dom';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import MapHelp from './MapHelp';

describe('MapHelp', () => {
  it('covers where you are, moving around, the settings, fog of war and your own rooms', () => {
    render(<MapHelp onBack={() => undefined} />);
    for (const heading of ['About the map', 'Where you are', 'Moving around', 'Settings (the gear)', 'Your own rooms']) {
      expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
    }
    expect(screen.getByText(/Fog of war/)).toBeInTheDocument();
    expect(document.body.textContent).toContain('less sure you were in is drawn fainter');
    expect(screen.getByText(/never changes the published map/)).toBeInTheDocument();
    for (const text of ['Browse areas', 'Click it again to', 'what the lines, marks, doors and colours mean']) {
      expect(document.body.textContent).toContain(text);
    }
  });

  it('explains mazes and tangled exits: the chips on the edge, round and square, the line drawn for the selected room, the hexagons and the labels', () => {
    render(<MapHelp onBack={() => undefined} />);
    expect(screen.getByRole('heading', { name: 'Mazes and tangled exits' })).toBeInTheDocument();
    const text = screen.getByText(/small chip on the edge of the room/).textContent ?? '';
    expect(text).toContain('a round chip means the exit does not lead straight on');
    expect(text).toContain('a square one means it lands far away');
    expect(text).toContain('Select the room and a line is drawn out of each exit');
    expect(text).toContain('each in its own colour');
    expect(text).toContain('A small arrow on a plain line marks a one-way join');
    expect(text).toContain('amber octagons');
    const labels = screen.getByText(/Small labels on the rooms of a maze/).textContent ?? '';
    for (const word of ['IN is a way into the maze', 'OUT is an exit to another area', 'END is a dead end', '1-WAY is a room you can land in']) expect(labels).toContain(word);
  });

  it('explains the red you-are-here dot and its button', () => {
    render(<MapHelp onBack={() => undefined} />);
    const item = screen.getByText(/sits on each of those rooms/).closest('li');
    expect(item).toHaveTextContent('the smaller and more solid the dot, the surer the map');
    expect(item).toHaveTextContent('turns it off and on');
    expect(item).toHaveTextContent('only shows when the map knows where you are');
    const text = document.body.textContent ?? '';
    expect(text).toContain('also while it is closed');
    expect(text).toContain('It must have the same name as the room you are in');
    expect(text).toContain('the map shows your floor again');
  });

  it('explains the cloud backup: only on Sync now, ids only, and how to erase it', () => {
    render(<MapHelp onBack={() => undefined} />);
    const item = screen.getByText(/Nothing is sent until you press it/).closest('li');
    expect(item).toHaveTextContent('Cloud backup');
    expect(item).toHaveTextContent('Sync now');
    expect(item).toHaveTextContent('ids only');
    expect(item).toHaveTextContent('Erase my backup…');
  });

  it('explains Walk: what ends it and when it stops by itself', () => {
    render(<MapHelp onBack={() => undefined} />);
    const text = document.body.textContent ?? '';
    for (const words of ['Stop, the emergency stop or closing the route window ends it', 'before a door (open it, then press Walk again)', 'when you move yourself']) {
      expect(text).toContain(words);
    }
  });

  it('explains quest guidance: how it is turned on, what sets it, and that nothing walks', () => {
    render(<MapHelp onBack={() => undefined} />);
    const item = screen.getByText('Guide me for quests').closest('li');
    expect(item).toHaveTextContent('off to begin with');
    expect(item).toHaveTextContent('pq info');
    expect(item).toHaveTextContent('Nothing walks');
  });

  it('explains going somewhere: how to choose a destination, the route window, the options, and that the route moves nothing by itself', () => {
    render(<MapHelp onBack={() => undefined} />);
    expect(screen.getByRole('heading', { name: 'Going somewhere (Route)' })).toBeInTheDocument();
    const text = document.body.textContent ?? '';
    for (const words of ['then press Route in the route window', 'beside a match in the room search', 'beside a name under Places', 'in the area list beside a continent, an area or a part of one', 'the nearest of its rooms that your route options allow', 'Clear forgets the destination', 'a room you have not seen is not named', 'It moves nothing unless you press Walk']) {
      expect(text).toContain(words);
    }
    expect(text).not.toContain('Go here');
  });

  it('explains the route window: its own window, moved and resized, and open without the map', () => {
    render(<MapHelp onBack={() => undefined} />);
    const text = document.body.textContent ?? '';
    for (const words of ['its own window, not part of the map', 'Game > Route…', 'Drag it by its title to move it', 'it stays open when the map is closed', 'Steps unfolds the rest']) {
      expect(text).toContain(words);
    }
  });

  it('explains the dimming and the route kept past an area’s edge', () => {
    render(<MapHelp onBack={() => undefined} />);
    const text = document.body.textContent ?? '';
    for (const words of ['its rooms are coloured orange and everything else is dimmed', 'the dimming goes when the route does', "Past an area's edge the route's own path is kept"]) {
      expect(text).toContain(words);
    }
  });

  it('calls onBack from its Back button', () => {
    const onBack = jest.fn();
    render(<MapHelp onBack={onBack} />);
    fireEvent.click(screen.getByRole('button', { name: '← Back to the map' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
