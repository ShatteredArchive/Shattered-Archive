import fs from 'node:fs';
import path from 'node:path';
import { SUBMISSION_LIMITS, readNamedRoute, readSubmission } from './submission';

/** The submission reader: the shared fixture is read, and each rule refuses the whole document with a reason. */

const fixture = (): any => JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'src/fixtures/map-submission.json'), 'utf8'));
const why = (change: (doc: any) => void): string => {
  const doc = fixture();
  change(doc);
  const read = readSubmission(doc);
  return read.ok ? 'accepted' : read.reason;
};

describe('readSubmission', () => {
  it('reads the shared fixture as it stands', () => {
    const read = readSubmission(fixture());
    expect(read).toEqual({ ok: true, value: fixture() });
  });

  it('reads a room with no sector or description and a route that replaces a published one', () => {
    const doc = fixture();
    delete doc.rooms[0].sector;
    delete doc.rooms[0].description;
    doc.routes[0].publishedId = 'rt-old';
    expect(readSubmission(doc)).toEqual({ ok: true, value: doc });
  });

  it.each([
    ['another format', (d: any) => (d.format = 'x'), /format/],
    ['an unknown field', (d: any) => (d.account = 'a'), /unknown field/],
    ['not an object room', (d: any) => (d.rooms = [1]), /rooms\[0\] is not an object/],
    ['a list that is not one', (d: any) => (d.portals = {}), /portals is not a list/],
    ['too many rooms', (d: any) => (d.rooms = Array(SUBMISSION_LIMITS.rooms + 1).fill(d.rooms[0])), /more than 100/],
    ['an empty title', (d: any) => (d.rooms[0].title = '  '), /title must be/],
    ['a title that is not text', (d: any) => (d.rooms[0].title = 5), /title must be/],
    ['a long description', (d: any) => (d.rooms[0].description = 'x'.repeat(SUBMISSION_LIMITS.description + 1)), /description/],
    ['a control character', (d: any) => (d.rooms[0].title = 'a\u0007b'), /control character/],
    ['a bad id', (d: any) => (d.rooms[0].id = 'R 1'), /not an id/],
    ['an exit that is not a direction', (d: any) => (d.rooms[0].exits.X = null), /unknown field/],
    ['an exit to a bad id', (d: any) => (d.rooms[0].exits.N = '!'), /not an id/],
    ['a command that is not one', (d: any) => (d.portals[0].command = 'say;quit'), /not a command/],
    ['a portal into its own room', (d: any) => (d.portals[0].to = 'r-mill'), /its own room/],
    ['a route of one room', (d: any) => (d.routes[0].rooms = ['r-gate']), /at least two/],
    ['a repeated step', (d: any) => (d.routes[0].rooms = ['r-gate', 'r-gate']), /repeats a room/],
    ['a waypoint off the route', (d: any) => (d.routes[0].waypoints = ['r-else']), /does not pass/],
    ['two rooms with one id', (d: any) => d.rooms.push(d.rooms[0]), /rooms repeats an id/],
    ['two routes with one id', (d: any) => d.routes.push(d.routes[0]), /routes repeats an id/],
    ['nothing at all', (d: any) => Object.assign(d, { rooms: [], portals: [], routes: [] }), /holds nothing/],
  ])('refuses %s', (_name, change, reason) => {
    expect(why(change)).toMatch(reason);
  });

  it('does not swallow an error that is not a refusal', () => {
    const trap = {
      get format(): string {
        throw new Error('boom');
      },
    };
    expect(() => readSubmission(trap)).toThrow('boom');
  });

  it('reads one named route on its own', () => {
    expect(readNamedRoute(fixture().routes[0])).toMatchObject({ ok: true });
    expect(readNamedRoute(null)).toEqual({ ok: false, reason: 'route is not an object' });
  });
});
