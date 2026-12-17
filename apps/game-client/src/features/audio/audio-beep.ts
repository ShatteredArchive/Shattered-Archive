// apps\game-client\src\features\audio\audio-beep.ts
import { StripAnsi } from '@shatteredarchive/utils-client';
import type { AudioSettings, BeepSound, InclusionRule } from './audio-settings-store';
import { getAudioAssetBlob } from './audio-asset-store';

function lineHasBellChar(line: string): boolean {
  return line.indexOf('\u0007') !== -1;
}

function matchesAny(line: string, patterns: string[]): boolean {
  for (let i = 0; i < patterns.length; i++) {
    const p = patterns[i];
    if (!p) continue;
    if (line.indexOf(p) !== -1) return true;
  }
  return false;
}

function matchIncludeRule(line: string, rules: InclusionRule[]): InclusionRule | null {
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i];
    if (!r?.enabled) continue;
    if (!r?.pattern) continue;
    if (line.indexOf(r.pattern) !== -1) return r;
  }
  return null;
}

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext | undefined;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  return audioCtx;
}

// The longest a beep may wait for audio to start. resume() stays pending while the browser has seen no click or key
// press, so waiting on it would save up every beep and play them all at once later: a late beep is dropped instead.
const START_WAIT_MS = 250;

async function ensureRunning(ctx: AudioContext): Promise<boolean> {
  if (ctx.state === 'running') return true;

  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    ctx.resume().catch(() => {}),
    new Promise<void>((done) => {
      timer = setTimeout(done, START_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);

  return (ctx.state as AudioContextState) === 'running';
}

/** Call from a real click or key press: some browsers (iOS Safari above all) only let audio start from inside one. */
export function unlockAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => {});
  } catch {
    // no audio device, or the browser refuses another context
  }
}

function clamp01(n: number) {
  if (!Number.isFinite(n)) return 0;
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function playOscBeep(ctx: AudioContext, sound: Extract<BeepSound, { kind: 'osc' }>) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = sound.type ?? 'sine';
  osc.frequency.value = Math.max(50, Math.min(6000, sound.frequencyHz));
  gain.gain.value = clamp01(sound.volume);

  osc.connect(gain);
  gain.connect(ctx.destination);

  const now = ctx.currentTime;
  const dur = Math.max(10, Math.min(4000, sound.durationMs)) / 1000;

  // soften clicks
  gain.gain.setValueAtTime(gain.gain.value, now);
  gain.gain.linearRampToValueAtTime(0.0001, now + dur);

  osc.start(now);
  osc.stop(now + dur);
}

// Decoded sounds by assetId/url: a repeat beep reads nothing from storage or the network.
const decodedCache = new Map<string, AudioBuffer>();

/** Drops the decoded copy of a stored file, so a deleted file stops playing at once (LOCASSET-02). Safe for an id never played. */
export function forgetDecodedAudio(assetId: string): void {
  decodedCache.delete(`asset:${assetId}`);
}

/** The decoded sound for `key`, reading it only the first time. A failure is not cached, so a later beep tries again. */
async function loadBuffer(ctx: AudioContext, key: string, read: () => Promise<Blob | null>): Promise<AudioBuffer | null> {
  const cached = decodedCache.get(key);
  if (cached) return cached;

  try {
    const blob = await read();
    if (!blob) return null;
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    decodedCache.set(key, buf);
    return buf;
  } catch {
    return null;
  }
}

async function playBuffer(ctx: AudioContext, buffer: AudioBuffer, volume: number) {
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  gain.gain.value = clamp01(volume);

  src.buffer = buffer;
  src.connect(gain);
  gain.connect(ctx.destination);
  src.start();
}

export async function playBeepSound(sound: BeepSound) {
  const ctx = getAudioContext();
  if (!ctx) return;

  if (!(await ensureRunning(ctx))) return;

  if (sound.kind === 'osc') {
    playOscBeep(ctx, sound);
    return;
  }

  if (sound.kind === 'asset') {
    const buffer = await loadBuffer(ctx, `asset:${sound.assetId}`, () => getAudioAssetBlob(sound.assetId));
    if (buffer) await playBuffer(ctx, buffer, sound.volume);
    return;
  }

  if (sound.kind === 'file') {
    const buffer = await loadBuffer(ctx, `url:${sound.url}`, async () => (await fetch(sound.url)).blob());
    if (buffer) await playBuffer(ctx, buffer, sound.volume);
  }
}

export type BeepDecision = { shouldBeep: false } | { shouldBeep: true; sound: BeepSound; reason: 'bell' | 'include' };

export function decideBeepForLine(line: string, settings: AudioSettings): BeepDecision {
  if (!settings.beepsEnabled) return { shouldBeep: false };

  // Rules are typed as the words on screen; the server puts colour codes in between them. BEL needs no stripping.
  const hasRules = settings.excludePatterns.length > 0 || settings.includeRules.length > 0;
  const visible = hasRules ? StripAnsi(line) : line;

  // exclusions win
  if (settings.excludePatterns.length > 0 && matchesAny(visible, settings.excludePatterns)) {
    return { shouldBeep: false };
  }

  // inclusion can force beeps (even without BEL)
  if (settings.includeRules.length > 0) {
    const rule = matchIncludeRule(visible, settings.includeRules);
    if (rule) {
      return { shouldBeep: true, sound: rule.sound ?? settings.defaultBeep, reason: 'include' };
    }
  }

  // default: BEL
  if (settings.beepOnBellChar && lineHasBellChar(line)) {
    return { shouldBeep: true, sound: settings.defaultBeep, reason: 'bell' };
  }

  return { shouldBeep: false };
}

export async function tryBeepForLine(line: string, settings: AudioSettings) {
  const decision = decideBeepForLine(line, settings);
  if (!decision.shouldBeep) return;
  await playBeepSound(decision.sound);
}
