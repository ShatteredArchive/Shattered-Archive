// apps/game-client/src/features/audio/audio-asset-usage.ts
// Which settings point at which stored sound file. Pure: it reads settings objects and nothing else, so the Files tab and the
// Audio window agree on what "in use" means (LOCASSET-01).
import type { AudioSettings } from './audio-settings-store';

/** One place a stored file is used: the default beep, or an inclusion rule (named by its pattern). */
export type AudioAssetUse = { kind: 'default' } | { kind: 'rule'; ruleId: string; pattern: string };

/** The stored audio files these settings use. */
export function assetIds(settings: AudioSettings): string[] {
  return [settings.defaultBeep, ...settings.includeRules.map((r) => r.sound)].flatMap((s) =>
    s?.kind === 'asset' ? [s.assetId] : [],
  );
}

/** Where `settings` use the file `id`: the default beep first, then each rule in its order. */
export function assetUses(settings: AudioSettings, id: string): AudioAssetUse[] {
  const uses: AudioAssetUse[] = [];
  if (settings.defaultBeep.kind === 'asset' && settings.defaultBeep.assetId === id) uses.push({ kind: 'default' });
  for (const rule of settings.includeRules) {
    if (rule.sound?.kind === 'asset' && rule.sound.assetId === id) {
      uses.push({ kind: 'rule', ruleId: rule.id, pattern: rule.pattern });
    }
  }
  return uses;
}

/**
 * Every place the file is used by the window's unsaved draft or by the saved settings (another tab may have saved since the
 * window opened). A rule that exists in both is listed once, under the draft's wording of its pattern.
 */
export function mergeUses(draft: AudioSettings, saved: AudioSettings, id: string): AudioAssetUse[] {
  const merged = assetUses(draft, id);
  for (const use of assetUses(saved, id)) {
    const known = merged.some((m) => (use.kind === 'default' ? m.kind === 'default' : m.kind === 'rule' && m.ruleId === use.ruleId));
    if (!known) merged.push(use);
  }
  return merged;
}

/** The words for one use in a sentence: "the default sound" or `the rule "ding"`. */
export function describeUse(use: AudioAssetUse): string {
  return use.kind === 'default' ? 'the default sound' : `the rule "${use.pattern}"`;
}

/** The volume the file is set to in `settings` (the default beep first, then the rules in order), or undefined when unused there. */
export function assetVolume(settings: AudioSettings, id: string): number | undefined {
  const sounds = [settings.defaultBeep, ...settings.includeRules.map((r) => r.sound)];
  for (const sound of sounds) {
    if (sound?.kind === 'asset' && sound.assetId === id) return sound.volume;
  }
  return undefined;
}
