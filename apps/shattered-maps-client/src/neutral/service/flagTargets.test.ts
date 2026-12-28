import { goldenShared } from '../../testing/serviceFakes';
import { describeTarget } from './flagTargets';

/** A flag points at a room or an exit of the audited map; the words for it, and what to look at. */

const map = () => goldenShared().map;

describe('describeTarget', () => {
  it('names a room by its title and looks at that room', () => {
    expect(describeTarget(map(), { kind: 'room', id: 'r-gate' })).toEqual({ label: 'The Gate', roomId: 'r-gate' });
  });

  it('names an exit by the room it leaves and its direction, and looks at that room', () => {
    expect(describeTarget(map(), { kind: 'link', id: 'l1' })).toEqual({ label: 'The Gate, exit E', roomId: 'r-gate' });
    expect(describeTarget(map(), { kind: 'link', id: 'l2' })).toEqual({ label: 'The Barn, exit W', roomId: 'r-barn' });
  });

  it('is null for a room or an exit that is no longer there', () => {
    expect(describeTarget(map(), { kind: 'room', id: 'r-gone' })).toBeNull();
    expect(describeTarget(map(), { kind: 'link', id: 'l-gone' })).toBeNull();
  });
});
