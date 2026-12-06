import { canRedo, canUndo, createHistory, EDIT_HISTORY_LIMIT, pushEdit, redo, undo } from './themeEditHistory';

describe('themeEditHistory', () => {
  it('starts with nothing to undo or redo', () => {
    const h = createHistory({ a: 1 });
    expect(h.present).toEqual({ a: 1 });
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);
  });

  it('undo steps back through the edits and redo steps forward again, in order', () => {
    let h = createHistory(0);
    for (const n of [1, 2, 3]) h = pushEdit(h, n);
    h = undo(h);
    expect(h.present).toBe(2);
    h = undo(h);
    expect(h.present).toBe(1);
    expect(canRedo(h)).toBe(true);
    h = redo(h);
    expect(h.present).toBe(2);
    h = redo(h);
    h = redo(h); // nothing further to redo: unchanged
    expect(h.present).toBe(3);
    expect(canRedo(h)).toBe(false);
  });

  it('undo at the start and redo at the end return the same history', () => {
    const h = createHistory('x');
    expect(undo(h)).toBe(h);
    expect(redo(h)).toBe(h);
  });

  it('a new edit after an undo drops what could have been redone', () => {
    let h = createHistory(0);
    h = pushEdit(pushEdit(h, 1), 2);
    h = undo(h);
    h = pushEdit(h, 9);
    expect(canRedo(h)).toBe(false);
    expect(h.present).toBe(9);
    expect(undo(h).present).toBe(1);
  });

  it('an edit equal to the present is not a step (a re-typed identical colour does not fill the history)', () => {
    let h = createHistory({ bg: '#000000' });
    const same = pushEdit(h, { bg: '#000000' });
    expect(same).toBe(h);
    h = pushEdit(h, { bg: '#111111' });
    expect(h.past).toHaveLength(1);
  });

  it('keeps the last 50 edits and drops the oldest after that (E18)', () => {
    let h = createHistory(0);
    for (let n = 1; n <= EDIT_HISTORY_LIMIT + 10; n += 1) h = pushEdit(h, n);
    expect(h.past).toHaveLength(EDIT_HISTORY_LIMIT);
    let steps = 0;
    while (canUndo(h)) {
      h = undo(h);
      steps += 1;
    }
    expect(steps).toBe(EDIT_HISTORY_LIMIT);
    expect(h.present).toBe(10); // the 50 most recent steps are undoable; the first ten edits fell off the back
  });

  it('uses the comparison it is given', () => {
    const h = createHistory({ n: 1 });
    expect(pushEdit(h, { n: 2 }, () => true)).toBe(h);
  });
});
