import { createLogSource, isLogSource, validateLogSourceRequest } from './logSource';

describe('isLogSource', () => {
  it('accepts exactly the two sources', () => {
    expect(isLogSource('dsl')).toBe(true);
    expect(isLogSource('sandbox')).toBe(true);
    expect(['DSL', 'simulacrum', '', 1, null, undefined].some((v) => isLogSource(v))).toBe(false);
  });
});

describe('createLogSource', () => {
  it('starts on the production game, calls back only when the source really changes, and reports what happened', () => {
    const seen: string[] = [];
    const source = createLogSource(true, (s) => seen.push(s));
    expect(source.current()).toBe('dsl');
    expect(source.set('dsl')).toBe('same');
    expect(source.set('sandbox')).toBe('changed');
    expect(source.set('sandbox')).toBe('same');
    expect(source.current()).toBe('sandbox');
    expect(source.set('dsl')).toBe('changed');
    expect(seen).toEqual(['sandbox', 'dsl']);
  });

  it('refuses the Simulacrum when its folder is not configured, and stays where it was', () => {
    const seen: string[] = [];
    const source = createLogSource(false, (s) => seen.push(s));
    expect(source.hasSandbox()).toBe(false);
    expect(source.set('sandbox')).toBe('unavailable');
    expect(source.current()).toBe('dsl');
    expect(source.set('dsl')).toBe('same');
    expect(seen).toEqual([]);
  });
});

describe('validateLogSourceRequest', () => {
  it.each(['dsl', 'sandbox'] as const)('accepts { source: %s }', (source) => {
    expect(validateLogSourceRequest({ source })).toEqual({ ok: true, source });
  });

  it.each([
    [null, 'body must be an object'],
    [['dsl'], 'body must be an object'],
    ['dsl', 'body must be an object'],
    [{}, 'source must be "dsl" or "sandbox"'],
    [{ source: 'simulacrum' }, 'source must be "dsl" or "sandbox"'],
  ])('refuses %j', (body, reason) => {
    expect(validateLogSourceRequest(body)).toEqual({ ok: false, errors: [reason] });
  });

  it('names an unknown field (cut short) next to the other problems', () => {
    expect(validateLogSourceRequest({ source: 'dsl', ['y'.repeat(60)]: 1 })).toEqual({ ok: false, errors: ['unknown field: ' + 'y'.repeat(40)] });
    expect(validateLogSourceRequest({ other: 1 })).toEqual({ ok: false, errors: ['unknown field: other', 'source must be "dsl" or "sandbox"'] });
  });
});
