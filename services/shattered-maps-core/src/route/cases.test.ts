// The shared route cases (cases.json). The phone app runs the same file against its copy of the route search, so a change of behaviour shows up
// in both: change a case only together with the rule it states.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Direction, Door, LinkState, SubzoneKind } from '../schema.js';
import { findRoute } from './findRoute.js';
import type { RouteEdge, RouteExpansion, RouteGraph, RouteOptions } from './graph.js';
import { routeSteps } from './steps.js';

interface CaseRoom {
  area?: string;
  sector?: string;
  kind?: SubzoneKind;
  exits?: Partial<Record<Direction, string | [string, LinkState?, Door?]>>;
  extra?: RouteEdge[];
}

interface Case {
  name: string;
  rooms: Record<string, CaseRoom>;
  starts: string[];
  goals: string[];
  options?: RouteOptions;
  expect: Record<string, unknown>;
}

const { cases } = JSON.parse(readFileSync(path.join(__dirname, 'cases.json'), 'utf8')) as { cases: Case[] };

function graphOf(rooms: Record<string, CaseRoom>): RouteGraph {
  return {
    async expand(id): Promise<RouteExpansion> {
      const room = rooms[id];
      if (!room) return { ok: false, reason: 'unmapped' };
      const edges: RouteEdge[] = Object.entries(room.exits ?? {}).map(([dir, value]) => {
        const [to, state, door] = Array.isArray(value) ? value : [value as string];
        return {
          to,
          dir: dir as Direction,
          kind: 'exit' as const,
          ...(state ? { state } : {}),
          ...(door ? { door } : {}),
        };
      });
      return {
        ok: true,
        node: {
          id,
          areaId: room.area ?? 'a1',
          edges: [...edges, ...(room.extra ?? [])],
          ...(room.sector ? { sector: room.sector } : {}),
          ...(room.kind ? { subzoneKind: room.kind } : {}),
        },
      };
    },
  };
}

describe('the shared route cases', () => {
  it('holds cases, each with a name and something to check', () => {
    expect(cases.length).toBeGreaterThan(10);
    for (const walk of cases) expect(Object.keys(walk.expect).length).toBeGreaterThan(0);
  });

  it.each(cases.map((c) => [c.name, c] as const))('%s', async (_name, c) => {
    const result = await findRoute(graphOf(c.rooms), c.starts, c.goals, c.options ?? {});
    const steps = result.ok ? routeSteps(result.path) : [];
    const got: Record<string, unknown> = { ok: result.ok, expanded: result.expanded, skips: result.skips };
    if (result.ok) {
      got.ids = [result.path.start, ...result.path.hops.map((hop) => hop.to)];
      got.cost = result.cost;
      got.commands = steps.map((step) => step.command);
      got.doors = steps.map((step) => step.door);
      got.floors = steps.map((step) => step.floorChange);
    } else {
      got.reason = result.reason;
    }
    expect(got).toMatchObject(c.expect);
  });
});
