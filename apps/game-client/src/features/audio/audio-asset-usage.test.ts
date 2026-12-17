import { assetIds, assetUses, describeUse, mergeUses } from './audio-asset-usage';
import type { AudioSettings, BeepSound } from './audio-settings-store';

const OSC: BeepSound = { kind: 'osc', frequencyHz: 880, durationMs: 60, volume: 0.18, type: 'sine' };
const asset = (assetId: string): BeepSound => ({ kind: 'asset', assetId, volume: 0.5 });

const settings = (patch: Partial<AudioSettings> = {}): AudioSettings => ({
  beepsEnabled: true,
  beepOnBellChar: true,
  includeRules: [],
  excludePatterns: [],
  defaultBeep: OSC,
  ...patch,
});

const rule = (id: string, pattern: string, sound?: BeepSound) => ({ id, pattern, enabled: true, sound });

describe('assetIds', () => {
  it('lists the files of the default beep and of every rule, and skips tones, URLs and rules with no sound', () => {
    const s = settings({
      defaultBeep: asset('a'),
      includeRules: [
        rule('r1', 'one', asset('b')),
        rule('r2', 'two', OSC),
        rule('r3', 'three', { kind: 'file', url: '/x.wav', volume: 1 }),
        rule('r4', 'four'),
      ],
    });
    expect(assetIds(s)).toEqual(['a', 'b']);
  });

  it('is empty when no file is used', () => {
    expect(assetIds(settings())).toEqual([]);
  });
});

describe('assetUses', () => {
  it('names the default beep and each rule that use the file, in order (E1)', () => {
    const s = settings({
      defaultBeep: asset('a'),
      includeRules: [rule('r1', 'one', asset('a')), rule('r2', 'two', asset('b')), rule('r3', 'three', asset('a'))],
    });
    expect(assetUses(s, 'a')).toEqual([
      { kind: 'default' },
      { kind: 'rule', ruleId: 'r1', pattern: 'one' },
      { kind: 'rule', ruleId: 'r3', pattern: 'three' },
    ]);
    expect(assetUses(s, 'b')).toEqual([{ kind: 'rule', ruleId: 'r2', pattern: 'two' }]);
  });

  it('finds nothing for a file no setting uses (E4)', () => {
    expect(assetUses(settings({ defaultBeep: asset('a') }), 'orphan')).toEqual([]);
  });
});

describe('mergeUses', () => {
  const saved = settings({ defaultBeep: asset('a'), includeRules: [rule('r1', 'one', asset('b'))] });

  it('counts a use that only the saved settings have (another tab saved it) (E3)', () => {
    const draft = settings({ defaultBeep: OSC });
    expect(mergeUses(draft, saved, 'a')).toEqual([{ kind: 'default' }]);
  });

  it('counts a use that only the unsaved draft has (E2)', () => {
    const draft = settings({ includeRules: [rule('r9', 'new rule', asset('c'))] });
    expect(mergeUses(draft, saved, 'c')).toEqual([{ kind: 'rule', ruleId: 'r9', pattern: 'new rule' }]);
  });

  it('lists a use that both have once, with the draft wording of the pattern', () => {
    const draft = settings({ includeRules: [rule('r1', 'one edited', asset('b'))] });
    expect(mergeUses(draft, saved, 'b')).toEqual([{ kind: 'rule', ruleId: 'r1', pattern: 'one edited' }]);
  });

  it('lists the default once when both use the file for it', () => {
    expect(mergeUses(saved, saved, 'a')).toEqual([{ kind: 'default' }]);
  });

  it('is empty when neither holds the file (E4)', () => {
    expect(mergeUses(settings(), saved, 'orphan')).toEqual([]);
  });
});

describe('describeUse', () => {
  it('writes each use for a sentence', () => {
    expect(describeUse({ kind: 'default' })).toBe('the default sound');
    expect(describeUse({ kind: 'rule', ruleId: 'r1', pattern: 'ding' })).toBe('the rule "ding"');
  });
});
