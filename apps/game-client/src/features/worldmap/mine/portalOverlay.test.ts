// The player's portals laid over a room: added as typed exits, replacing a published one of the same command, only toward areas the map has.
import type { RouteNode } from '@shatteredarchive/shattered-maps-core';
import type { WorldMapIndex } from '../api';
import { portalKey, portalOverlay, usablePortals, withoutFailedPortals, withPortalLinks } from './portalOverlay';
import type { OwnPortal } from './portalStore';

const portal = (extra: Partial<OwnPortal> = {}): OwnPortal => ({
  id: 'l:1',
  from: 'r1',
  command: 'enter mirror',
  to: 'r9',
  fromTitle: 'Hall',
  fromAreaId: 'a',
  toTitle: 'Isle',
  toAreaId: 'z',
  at: '2026-12-28',
  ...extra,
});

const node: RouteNode = {
  id: 'r1',
  areaId: 'a',
  edges: [
    { to: 'r2', dir: 'E', kind: 'exit', state: 'confirmed' },
    { to: 'r3', dir: null, kind: 'typed', command: 'enter mirror', state: 'conflict' },
    { to: 'r4', dir: null, kind: 'typed', command: 'enter pool', state: 'confirmed' },
  ],
};

describe('portalOverlay', () => {
  it('adds the portal, replaces the published exit of the same command (switched off or not) and keeps the others', () => {
    const shaped = portalOverlay([portal()])(node);
    expect(shaped.edges).toEqual([
      node.edges[0],
      node.edges[2],
      { to: 'r9', dir: null, kind: 'typed', command: 'enter mirror', state: 'confirmed' },
    ]);
    expect(node.edges).toHaveLength(3); // the room given is not changed
  });

  it('gives back a room with no portal of its own as it was', () => {
    expect(portalOverlay([portal({ from: 'elsewhere' })])(node)).toBe(node);
    expect(portalOverlay([])(node)).toBe(node);
  });

  it('gives each room only its own portals', () => {
    const shape = portalOverlay([portal(), portal({ id: 'l:2', from: 'r2', command: 'enter gate', to: 'r8' })]);
    const other = shape({ id: 'r2', areaId: 'a', edges: [] });
    expect(other.edges).toEqual([{ to: 'r8', dir: null, kind: 'typed', command: 'enter gate', state: 'confirmed' }]);
    expect(shape(node).edges.map((e) => e.to)).toEqual(['r2', 'r4', 'r9']);
  });

  it('adds every portal of one room', () => {
    const shaped = portalOverlay([portal(), portal({ id: 'l:2', command: 'enter gate', to: 'r8' })])(node);
    expect(shaped.edges.map((e) => e.command)).toEqual([undefined, 'enter pool', 'enter mirror', 'enter gate']);
  });
});

describe('usablePortals and withPortalLinks', () => {
  const index = { areas: [{ id: 'z' }] } as unknown as WorldMapIndex;

  it('leaves out a portal whose destination area the map does not have', () => {
    expect(usablePortals([portal(), portal({ id: 'l:2', toAreaId: 'gone' })], index).map((p) => p.id)).toEqual(['l:1']);
  });

  it('adds one area link for each portal, and nothing without portals or without area links', () => {
    const links = [{ from: 'a', to: 'b', dir: 'E' as const, count: 1 }];
    expect(withPortalLinks(links, [portal()])).toEqual([...links, { from: 'a', to: 'z', dir: 'N', count: 1 }]);
    expect(withPortalLinks(links, [])).toBe(links);
    expect(withPortalLinks(undefined, [portal()])).toBeUndefined();
  });
});

describe('withoutFailedPortals', () => {
  const same = (n: RouteNode) => n;

  it("leaves out a failed typed exit, the map's own included, and only in the room it failed from", () => {
    const shape = withoutFailedPortals(same, new Set([portalKey('r1', 'enter pool')]));
    expect(shape(node).edges.map((e) => e.command)).toEqual([undefined, 'enter mirror']);
    const elsewhere = { ...node, id: 'r2' };
    expect(shape(elsewhere)).toBe(elsewhere);
  });

  it('is the shape given when nothing has failed', () => {
    expect(withoutFailedPortals(same, new Set())).toBe(same);
  });
});
