import { matchEmergencyStop } from './matchEmergencyStop';

const match = (input: string, binding = '~~', clear = '~', split = ';') =>
  matchEmergencyStop(input, binding, clear, split);

describe('matchEmergencyStop', () => {
  it('gives only the clear command for the binding alone (E2)', () => {
    expect(match('~~')).toEqual(['~']);
    expect(match('~~;')).toEqual(['~']);
  });

  it('sends the clear command once, then the rest split on the split character', () => {
    expect(match('~~recall')).toEqual(['~', 'recall']);
    expect(match('~~flee;n')).toEqual(['~', 'flee', 'n']);
  });

  it('drops one leading split character so no blank line goes before the command (E1)', () => {
    expect(match('~~;flee')).toEqual(['~', 'flee']);
    expect(match('~~;;flee')).toEqual(['~', '', 'flee']);
  });

  it('keeps blank segments and leading spaces, as the clear-stack key does', () => {
    expect(match('~~ flee;;n')).toEqual(['~', ' flee', '', 'n']);
  });

  it('is not a stop with a leading space or the binding mid-line (E3)', () => {
    expect(match(' ~~')).toBeNull();
    expect(match('say ~~')).toBeNull();
    expect(match('~who')).toBeNull();
    expect(match('')).toBeNull();
  });

  it('wins when the binding equals or prefixes the clear-stack key (E4)', () => {
    expect(match('~who', '~')).toEqual(['~', 'who']);
    expect(match('!!flee', '!')).toEqual(['~', '!flee']);
  });

  it('sends the configured clear command, not the typed binding, for a rebound stop', () => {
    expect(match('stop!recall', 'stop!', '^', '|')).toEqual(['^', 'recall']);
    expect(match('stop!|flee|n', 'stop!', '^', '|')).toEqual(['^', 'flee', 'n']);
  });

  it('does not split when there is no split character', () => {
    expect(match('~~a;b', '~~', '~', '  ')).toEqual(['~', 'a;b']);
  });

  it('never matches an empty binding', () => {
    expect(match('who', '')).toBeNull();
  });
});
