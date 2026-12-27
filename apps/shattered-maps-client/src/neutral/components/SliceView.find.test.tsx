import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import type { MapFile } from '@shatteredarchive/shattered-maps-core';
import { candidatesMap } from '../../testing/neutralFixtures';
import { installPointerEvent } from '../../testing/pointerEvent';
import SliceView, { type SliceViewProps } from './SliceView';

beforeAll(installPointerEvent);
beforeEach(() => localStorage.clear());

const subzone = { level: 'subzone', id: 's-fields' } as const;
const handlers = () => ({ onFloor: jest.fn(), onFocus: jest.fn(), onSelectRoom: jest.fn() });
function show(props: Partial<SliceViewProps> = {}) {
  const h = handlers();
  const view = render(<SliceView map={candidatesMap()} focus={subzone} floor={null} selectedRoom={null} {...h} {...props} />);
  return { ...h, view };
}
const ringed = (): string[] => [...document.querySelectorAll('svg polygon[data-room][data-match="true"]')].map((p) => p.getAttribute('data-room') as string).sort();
const key = (): Element | null => document.querySelector('li[data-kind="match"]');
const viewport = (): HTMLElement => document.querySelector('[aria-label^="Map picture"]') as HTMLElement;

describe('SliceView: the ring a search puts on the rooms it found', () => {
  it('rings the matching rooms the picture draws, and no others, and keys the ring', () => {
    show({ matches: new Set(['r-gate', 'r-barn', 'r-quay']) }); // The Quay is in another area: not drawn here
    expect(ringed()).toEqual(['r-barn', 'r-gate']);
    expect(key()?.textContent).toBe('yellow ring: a room that matches your search');
  });

  it('has no ring and no key without a search', () => {
    show();
    expect(ringed()).toEqual([]);
    expect(key()).toBeNull();
  });

  it('has no key when the matching rooms are on another floor than the drawn one', () => {
    const map: MapFile = JSON.parse(JSON.stringify(candidatesMap()));
    map.continents[0].areas[0].subzones[0].rooms[2].coords = { x: 1, y: 1, z: 1 }; // The Well is on floor 1; floor 0 is drawn
    show({ map, matches: new Set(['r-well']) });
    expect(ringed()).toEqual([]);
    expect(key()).toBeNull();
  });

  it('follows the search: rings and key go when the matches go, and change with them', () => {
    const { view, ...h } = show({ matches: new Set(['r-gate']) });
    expect(ringed()).toEqual(['r-gate']);
    const again = (matches?: ReadonlySet<string>) => view.rerender(<SliceView map={candidatesMap()} focus={subzone} floor={null} selectedRoom={null} matches={matches} {...h} />);
    again(new Set(['r-barn']));
    expect(ringed()).toEqual(['r-barn']);
    again(undefined);
    expect(ringed()).toEqual([]);
    expect(key()).toBeNull();
    again(new Set());
    expect(key()).toBeNull();
  });

  it('keeps the ring on a room that is also selected', () => {
    show({ matches: new Set(['r-gate']), selectedRoom: 'r-gate' });
    const tile = document.querySelector('svg polygon[data-room="r-gate"]') as Element;
    expect(tile.getAttribute('data-match')).toBe('true');
    expect(tile.getAttribute('data-selected')).toBe('true');
  });

  it('lists no ring key on a picture of boxes (no rooms are drawn)', () => {
    show({ focus: { level: 'continent', id: 'c-green' }, matches: new Set(['r-gate']) });
    expect(ringed()).toEqual([]);
    expect(key()).toBeNull();
  });
});

describe('SliceView: taking the keyboard after a choice made beside it', () => {
  it('focuses the picture each time the request number goes up, and not before', () => {
    const { view, ...h } = show();
    expect(document.activeElement).not.toBe(viewport());
    const request = (n?: number) => view.rerender(<SliceView map={candidatesMap()} focus={subzone} floor={null} selectedRoom={null} focusRequest={n} {...h} />);
    request(0);
    expect(document.activeElement).not.toBe(viewport());
    request(1);
    expect(document.activeElement).toBe(viewport());
    viewport().blur();
    request(1); // the same request again: nothing new was asked
    expect(document.activeElement).not.toBe(viewport());
    request(2);
    expect(document.activeElement).toBe(viewport());
  });

  it('does not take the keyboard away from a box that has it, until asked', () => {
    show();
    const field = document.createElement('input');
    document.body.appendChild(field);
    field.focus();
    fireEvent.keyDown(field, { key: 'a' });
    expect(document.activeElement).toBe(field);
    field.remove();
  });
});

describe('SliceView: Escape is used up by an arrange drag', () => {
  const ptr = (clientX: number, clientY: number) => ({ clientX, clientY, pointerId: 1, button: 0, isPrimary: true });

  it('marks the key as used while a drag is held, so the page leaves the search rings alone, and not otherwise', () => {
    show({ focus: { level: 'continent', id: 'c-green' }, arrange: { onMove: jest.fn() } });
    expect(fireEvent.keyDown(window, { key: 'Escape' })).toBe(true); // nothing held: not used
    fireEvent.pointerDown(document.querySelector('[data-area="a-farm"]') as Element, ptr(100, 100));
    fireEvent.pointerMove(viewport(), ptr(160, 100));
    expect(fireEvent.keyDown(window, { key: 'Escape' })).toBe(false); // used: it let go of the drag
    expect(fireEvent.keyDown(window, { key: 'Escape' })).toBe(true); // the drag is gone: the next Escape is free for the page
    fireEvent.pointerUp(viewport(), ptr(160, 100));
  });

  it('does not use the other keys', () => {
    show({ focus: { level: 'continent', id: 'c-green' }, arrange: { onMove: jest.fn() } });
    fireEvent.pointerDown(document.querySelector('[data-area="a-farm"]') as Element, ptr(100, 100));
    fireEvent.pointerMove(viewport(), ptr(160, 100));
    expect(fireEvent.keyDown(window, { key: 'Enter' })).toBe(true);
    fireEvent.pointerUp(viewport(), ptr(160, 100));
  });
});

describe('SliceView: the ring is legible on the dark sheet', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../styles/SliceView.module.scss'), 'utf8');
  const channel = (v: number): number => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const luminance = (hex: string): number => [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16))).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a: string, b: string): number => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
  const variable = (name: string): string => (css.match(new RegExp(`\\$${name}:\\s*(#[0-9a-f]{6})`, 'i')) as RegExpMatchArray)[1];

  it('is yellow, at least 3:1 against the sheet and the dark tile, and not the colour of any other state', () => {
    const ring = variable('stroke-match');
    expect(ratio(ring, variable('sheet'))).toBeGreaterThanOrEqual(3);
    expect(ratio(ring, '#4a505b')).toBeGreaterThanOrEqual(3);
    for (const other of ['stroke-hover', 'stroke-accepted', 'stroke-edited', 'stroke-rejected']) expect(variable(other).toLowerCase()).not.toBe(ring.toLowerCase());
  });

  it('is painted on a matched tile, from the variable and not a loose colour', () => {
    expect(css).toMatch(/\[data-room\]\[data-match='true'\]\)\s*\{\s*stroke:\s*\$stroke-match;/);
  });
});

describe('SliceView: the keys', () => {
  it('still lists the plain keys beside the ring key', () => {
    show({ matches: new Set(['r-gate']) });
    expect(screen.getByRole('list', { name: 'How to read the map' }).textContent).toContain('solid line: walked both ways');
  });
});
