// The shared locator walks (cases.json). The phone app runs the same file against its copy of the locator, so a change of behaviour shows up in
// both: change a case only together with the rule it states.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { EMPTY_LOCATOR_STATE, locate, type LocatorLookups, type LocatorMatch, type LocatorView } from './locator.js';
import type { Direction, LinkState } from '../schema.js';

interface Walk {
  name: string;
  rooms: LocatorMatch[];
  links: [string, Direction, string, LinkState][];
  learned: [string, Direction, string][];
  steps: (LocatorView & { matches: string[]; expect: { kind: string; sure: boolean; rooms: [string, number][] } })[];
}

const { walks } = JSON.parse(readFileSync(path.join(__dirname, 'cases.json'), 'utf8')) as { walks: Walk[] };

describe('the shared locator walks', () => {
  it.each(walks.map((walk) => [walk.name, walk] as const))('%s', (_name, walk) => {
    const lookups: LocatorLookups = {
      link: (from, dir) => {
        const link = walk.links.find((l) => l[0] === from && l[1] === dir);
        return link ? { to: link[2], state: link[3] } : undefined;
      },
      learned: (from, dir) => walk.learned.find((l) => l[0] === from && l[1] === dir)?.[2],
    };
    let state = EMPTY_LOCATOR_STATE;
    for (const { matches, expect: wanted, ...view } of walk.steps) {
      const out = locate(state, view, matches.map((id) => walk.rooms.find((r) => r.id === id) as LocatorMatch), lookups);
      state = out.state;
      expect({
        kind: out.result.kind,
        sure: out.result.sure,
        rooms: out.result.rooms.map((r) => [r.id, Math.round(r.confidence * 1000) / 1000]),
      }).toEqual(wanted);
    }
  });
});
