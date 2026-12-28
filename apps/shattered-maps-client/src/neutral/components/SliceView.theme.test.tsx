import fs from 'node:fs';
import path from 'node:path';
import { render } from '@testing-library/react';
import type { MapFile } from '@shatteredarchive/shattered-maps-core';
import { candidatesMap } from '../../testing/neutralFixtures';
import SliceView, { type SliceViewProps } from './SliceView';

/** What the core's dark theme draws with (services/shattered-maps-core/src/render.ts, PALETTES.dark): the picture must be this, never the light one. */
const DARK = { label: '#e8eaee', halo: '#17191d', tile: '#4a505b', stroke: '#a8b0c0', conflict: '#ff6b5b', confirmed: '#6fbf7f' };
const LIGHT = { label: '#222', tile: '#dde1e6', stroke: '#556', conflict: '#c0392b' };

const scss = fs.readFileSync(path.join(__dirname, '../../styles/SliceView.module.scss'), 'utf8');
const variable = (name: string): string => {
  const match = new RegExp(`^\\$${name}:\\s*(#[0-9a-fA-F]{6});`, 'm').exec(scss);
  if (!match) throw new Error(`no $${name} in the stylesheet`);
  return match[1].toLowerCase();
};

/** Two continents with placed areas, so the world and the continent pictures have boxes to draw. */
function placed(): MapFile {
  const map = candidatesMap();
  map.continents[0].placement = { x: 0, y: 0, w: 4, h: 3 };
  const second = candidatesMap().continents[0];
  second.id = 'c-salt';
  second.name = 'Saltreach';
  second.placement = { x: 5, y: 0, w: 3, h: 3 };
  second.areas = second.areas.slice(0, 1).map((a) => ({ ...a, id: 'a-salt', name: 'Salt Flats', subzones: a.subzones.map((s) => ({ ...s, id: 's-salt', rooms: s.rooms.map((r) => ({ ...r, id: `${r.id}-salt` })) })) }));
  map.continents.push(second);
  return map;
}

function show(focus: SliceViewProps['focus']): void {
  render(<SliceView map={placed()} focus={focus} floor={null} selectedRoom={null} onFloor={jest.fn()} onFocus={jest.fn()} onSelectRoom={jest.fn()} />);
}
const first = (selector: string): Element => {
  const el = document.querySelector(selector);
  if (!el) throw new Error(`nothing matches ${selector}`);
  return el;
};

describe('SliceView draws the dark theme at every level', () => {
  it('the world: boxes in the dark tile and stroke colours, labels in the dark ink', () => {
    show({ level: 'world', id: 'world' });
    const box = first('svg [data-continent]');
    expect(box.getAttribute('fill')).toBe(DARK.tile);
    expect(box.getAttribute('stroke')).toBe(DARK.stroke);
    expect(first('svg text').getAttribute('fill')).toBe(DARK.label);
    expect(document.querySelector(`svg [fill="${LIGHT.tile}"]`)).toBeNull();
  });

  it('a continent: boxes for its areas in the dark colours', () => {
    show({ level: 'continent', id: 'c-green' });
    const box = first('svg [data-area]');
    expect(box.getAttribute('fill')).toBe(DARK.tile);
    expect(box.getAttribute('stroke')).toBe(DARK.stroke);
    expect(document.querySelector(`svg [stroke="${LIGHT.stroke}"]`)).toBeNull();
  });

  it('a subzone: tiles, room names and links in the dark colours, with the dark halo round the names', () => {
    show({ level: 'subzone', id: 's-fields' });
    expect(first('svg [data-room]').getAttribute('fill')).not.toBe(LIGHT.tile);
    const name = first('svg text[data-name-of]');
    expect(name.getAttribute('fill')).toBe(DARK.label);
    expect(name.getAttribute('stroke')).toBe(DARK.halo);
    expect(first('svg line[data-state="conflict"]').getAttribute('stroke')).toBe(DARK.conflict);
    expect(first('svg line[data-state="confirmed"]').getAttribute('stroke')).toBe(DARK.confirmed);
  });

  it('a room: the room and its neighbours in the dark colours', () => {
    show({ level: 'room', id: 'r-gate' });
    expect(first('svg text[data-name-of]').getAttribute('fill')).toBe(DARK.label);
    expect(first('svg text[data-name-of]').getAttribute('stroke')).toBe(DARK.halo);
    expect(document.querySelector(`svg [stroke="${LIGHT.conflict}"]`)).toBeNull();
  });
});

describe('the sheet is a fixed island (TH-11)', () => {
  it('has the colour of the renderer\'s label halo, so the halo round every name disappears into the sheet', () => {
    show({ level: 'subzone', id: 's-fields' });
    const halo = (first('svg text[data-name-of]').getAttribute('stroke') as string).toLowerCase();
    expect(variable('sheet')).toBe(halo);
  });

  it('is painted with that variable, and no colour is written outside the variable block', () => {
    expect(/\.viewport \{[^}]*background:\s*\$sheet;/.test(scss)).toBe(true);
    const outside = scss
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split('\n')
      .filter((line) => !/^\$[\w-]+:/.test(line.trim()))
      .filter((line) => /#[0-9a-fA-F]{3,8}\b/.test(line));
    expect(outside).toEqual([]);
  });

  it('takes the dark colour scheme for its controls and scrollbars from the shared controls mixin', () => {
    expect(/\.view \{[^}]*@include c\.controls\(/.test(scss)).toBe(true);
    const mixin = fs.readFileSync(path.join(__dirname, '../../styles/_neutral-controls.scss'), 'utf8');
    expect(mixin).toMatch(/color-scheme:\s*dark/);
  });
});

/** WCAG contrast, from "#rrggbb". `over` blends the colour with `under` at that opacity first. */
const channel = (v: number): number => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const luminance = (hex: string): number => {
  const [r, g, b] = rgb(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};
const blend = (hex: string, under: string, opacity: number): string =>
  `#${rgb(hex)
    .map((v, i) => Math.round(v * opacity + rgb(under)[i] * (1 - opacity)).toString(16).padStart(2, '0'))
    .join('')}`;
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('every state the page adds to the drawing is legible on the dark sheet (E32)', () => {
  const sheet = variable('sheet');
  const tile = DARK.tile;
  const states: [string, string, number][] = [
    ['hover and selected', variable('stroke-hover'), 1],
    ['accepted', variable('stroke-accepted'), 1],
    ['edited', variable('stroke-edited'), 1],
    ['rejected (drawn at 0.85 opacity)', variable('stroke-rejected'), 0.85],
  ];

  it.each(states)('%s: the stroke is at least 3:1 against the sheet and against the tile', (_name, stroke, opacity) => {
    // the element's opacity fades the tile and its stroke together over the sheet
    const drawnStroke = blend(stroke, sheet, opacity);
    expect(contrast(drawnStroke, sheet)).toBeGreaterThanOrEqual(3);
    expect(contrast(drawnStroke, blend(tile, sheet, opacity))).toBeGreaterThanOrEqual(3);
  });

  it('the opacity written in the stylesheet for a rejected room is the one measured above', () => {
    expect(/data-review='rejected'\]\)\s*\{[^}]*opacity:\s*0\.85;/.test(scss)).toBe(true);
  });

  it('the drag outline is at least 3:1 against the sheet', () => {
    const source = fs.readFileSync(path.join(__dirname, 'SliceView.tsx'), 'utf8');
    const ghost = /GHOST_STROKE = '(#[0-9a-fA-F]{6})'/.exec(source)?.[1];
    expect(ghost).toBeDefined();
    expect(contrast(ghost as string, sheet)).toBeGreaterThanOrEqual(3);
  });

  it('the picture\'s own ink and strokes are readable on the sheet (labels 4.5:1, tile strokes 3:1)', () => {
    expect(contrast(DARK.label, sheet)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(DARK.stroke, sheet)).toBeGreaterThanOrEqual(3);
    expect(contrast(DARK.conflict, sheet)).toBeGreaterThanOrEqual(3);
  });
});
