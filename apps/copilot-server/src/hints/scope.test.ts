// What of a hint answer may be used in the world of the connection (Phase 82).
import { scopeHint } from './scope';
import type { HintAnswer } from './types';

const answer = (over: Partial<HintAnswer> = {}): HintAnswer => ({
  tier: 'instant', commands: ['enter orb', 'open n', 'look statue'], proven: ['enter orb'], guesses: ['open n', 'look statue'], notes: ['1 command struck off'], tried: ['instant'], ms: 1, ...over,
});

describe('scopeHint', () => {
  it('leaves an answer as it is in the DSL or an unknown world', () => {
    const given = answer();
    expect(scopeHint(given, 'dsl', false, ['N'])).toBe(given);
    expect(scopeHint(given, undefined, false, ['N'])).toBe(given);
  });

  it('keeps the DSL evidence for a mirrored Simulacrum room, without opening a listed exit', () => {
    expect(scopeHint(answer(), 'sandbox', true, ['N'])).toMatchObject({ commands: ['enter orb', 'look statue'], proven: ['enter orb'], notes: ['1 command struck off'] });
  });

  it('keeps only what the room text suggests in any other Simulacrum room, notes from the logs included', () => {
    expect(scopeHint(answer(), 'sandbox', false, ['N'])).toMatchObject({ commands: ['look statue'], proven: [], notes: [] });
    expect(scopeHint(answer({ guesses: undefined }), 'sandbox', false, []).commands).toEqual([]);
  });

  it('holds a rule taught in the DSL to the same, and leaves other rules and the local model alone', () => {
    const taught = answer({ tier: 'learned', proven: undefined, guesses: undefined, notes: ['taught by you'] });
    expect(scopeHint({ ...taught, taughtIn: 'dsl' }, 'sandbox', false, [])).toMatchObject({ commands: [], notes: [] });
    expect(scopeHint({ ...taught, taughtIn: 'dsl' }, 'sandbox', true, []).commands).toEqual(taught.commands);
    expect(scopeHint({ ...taught, taughtIn: 'sandbox' }, 'sandbox', false, []).commands).toEqual(taught.commands);
    expect(scopeHint(taught, 'sandbox', false, []).commands).toEqual(taught.commands);
    expect(scopeHint(taught, 'sandbox', false, [])).not.toHaveProperty('proven', []);
    expect(scopeHint(answer({ tier: 'local' }), 'sandbox', false, []).commands).toEqual(answer().commands);
  });
});
