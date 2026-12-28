import { parseDrainLine, VAMPIRIC_DAMAGE } from './damage-map';
import { UserScriptRuntime } from '../../userScripts/userScriptRuntime';

describe('parseDrainLine', () => {
  it('reads a drain on someone else, with the weapon as the source', () => {
    const line = '\u001b[0;35ma red blade\u001b[0m draws life from Brann.\r\n';
    expect(parseDrainLine(line)).toEqual({
      key: 'draws life',
      amount: VAMPIRIC_DAMAGE,
      index: line.indexOf('draws life'),
      token: 'draws life',
      line,
      source: 'a red blade',
      target: 'Brann',
    });
    expect(VAMPIRIC_DAMAGE).toBe(4);
  });

  it('reads the felt wording as a drain on you', () => {
    expect(parseDrainLine('You feel a red blade drawing your life away.')).toMatchObject({
      key: 'drawing your life away',
      amount: 4,
      source: 'a red blade',
      target: 'you',
    });
  });

  it.each([
    "Brann says 'a red blade draws life from you.'",
    'a red blade draws energy from Brann.',
    'Brann parries your attack.',
    '',
  ])('is null for %j', (line) => {
    expect(parseDrainLine(line)).toBeNull();
  });
});

describe('the script runtime', () => {
  const runtime = new UserScriptRuntime({} as never);

  it('reports a drain line as damage, so an event:damage trigger sees it', () => {
    expect(runtime.processForDamageLine('a red blade draws life from Brann.')).toMatchObject({
      key: 'draws life',
      amount: 4,
    });
  });

  it('still reads a coloured damage word, and nothing from a plain line', () => {
    expect(runtime.processForDamageLine('Brann\u0027s slash \u001b[0;32mhits\u001b[0m you.')).toMatchObject({
      key: 'hits',
      amount: 10.5,
    });
    expect(runtime.processForDamageLine('Brann parries your attack.')).toBeNull();
  });
});
