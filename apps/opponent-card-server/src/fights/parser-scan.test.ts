import { canonActor, dmgSource, dmgTarget, parseDrainLine, trimEndChars } from '@shatteredarchive/combat-text';

// The shared parser's text scans: what they read, and that a very long line does not stall them.

describe('the attacker of damage taken', () => {
  const source = (line: string) => dmgSource(line, line.indexOf('hit'));

  it.each([
    ["You get hit by Ilvane's concealed dagger!", 'Ilvane'],
    ["[ A Room ] You got hit by a gnome’s club!", 'gnome'],
    ["You get hit by the old  guard's spear!", 'old  guard'],
    ["You get hit by a 's trick!", 'a'],
  ])('reads %j as %j', (line, name) => {
    expect(source(line)).toBe(name);
  });

  it('falls back to "You" when no one is named', () => {
    expect(source('You get hit by falling rocks!')).toBe('You');
  });
});

describe('a drain line', () => {
  it('splits at the last "draws life from"', () => {
    expect(parseDrainLine('a blade that draws life from foes draws life from a purist.')).toEqual({ weapon: 'a blade that draws life from foes', victim: 'purist' });
  });

  it.each(['draws life from Fenna.', 'a blade draws life from .', 'a blade draws life from Fenna', 'a blade\ndraws life from Fenna.'])('refuses %j', (line) => {
    expect(parseDrainLine(line)).toBeNull();
  });
});

describe('trailing marks', () => {
  it('are dropped from the end only', () => {
    expect(trimEndChars('a!!b!!.', /[.!]/)).toBe('a!!b');
    expect(trimEndChars('!!!', /[.!]/)).toBe('');
    expect(dmgTarget(' a gryffon!\r\n')).toBe('gryffon');
    expect(dmgTarget(' things to Fenna...')).toBe('Fenna');
    expect(canonActor(' A gnome!. ')).toBe('gnome');
  });
});

describe('a very long line', () => {
  const run = 100_000;

  it('is read quickly', () => {
    const start = Date.now();
    dmgSource(`You get hit by ${' '.repeat(run)}x hits`, run + 17);
    dmgSource(`[${' '.repeat(run)}x hits`, run + 3);
    dmgTarget(` a${'!'.repeat(run)}b`);
    dmgTarget(` x${'\n'.repeat(run)}b`);
    canonActor(`a${'.'.repeat(run)}b`);
    parseDrainLine('a draws life from '.repeat(run / 20));
    trimEndChars(`a${'\t'.repeat(run)}b`, /[\s<>*=!.-]/);
    expect(Date.now() - start).toBeLessThan(1000);
  });
});
