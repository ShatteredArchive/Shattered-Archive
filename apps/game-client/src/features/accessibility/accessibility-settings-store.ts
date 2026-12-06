// apps\game-client\src\features\accessibility\accessibility-settings-store.ts
export type AccessibilitySettings = {
  fontScale: number; // 0.8..1.6
  reduceMotion: boolean;

  keepInputAfterSend: boolean;

  enableLocalPrefixes: boolean;

  clearStackKey: string; // user types (default "~")
  clearStackCommand: string; // we send to server (default "~")

  emergencyStopKey: string; // user types to stop all automation (default "~~", up to 16 characters)

  commandSplitChar: string; // default ";"

  repeaterPrefix: string; // default "#"

  repeatLastPrefix: string; // default "&"
};

export const ACCESSIBILITY_SETTINGS_KEY = 'shatteredarchive.accessibility.settings.v1';
const KEY = ACCESSIBILITY_SETTINGS_KEY;

const DEFAULTS: AccessibilitySettings = {
  fontScale: 1.0,
  reduceMotion: false,

  keepInputAfterSend: false,

  enableLocalPrefixes: true,

  clearStackKey: '~',
  clearStackCommand: '~',

  emergencyStopKey: '~~',

  commandSplitChar: ';',
  repeaterPrefix: '#',
  repeatLastPrefix: '&',
};

function clamp(n: number, min: number, max: number) {
  if (!Number.isFinite(n)) return min;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function oneChar(v: unknown, fallback: string) {
  const s = String(v ?? '').trim();
  if (!s) return fallback;
  return s.slice(0, 1);
}

export const EMERGENCY_STOP_KEY_MAX = 16;

/** Trimmed and capped; empty falls back to the default, so the stop can never be unbound. */
function normalizeEmergencyStopKey(v: unknown): string {
  const s = String(v ?? '')
    .trim()
    .slice(0, EMERGENCY_STOP_KEY_MAX)
    .trim();
  return s || DEFAULTS.emergencyStopKey;
}

export function getAccessibilitySettings(): AccessibilitySettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<AccessibilitySettings>;

    // `preferHighContrast` is a stored value of older versions (now the High Contrast theme, see highContrastMigration.ts); it is never read
    delete (parsed as Record<string, unknown>).preferHighContrast;

    return {
      ...DEFAULTS,
      ...parsed,

      fontScale: clamp(Number(parsed.fontScale ?? DEFAULTS.fontScale), 0.8, 1.6),

      clearStackKey: oneChar(parsed.clearStackKey, DEFAULTS.clearStackKey),
      clearStackCommand: oneChar(parsed.clearStackCommand, DEFAULTS.clearStackCommand),

      emergencyStopKey: normalizeEmergencyStopKey(parsed.emergencyStopKey),

      commandSplitChar: oneChar(parsed.commandSplitChar, DEFAULTS.commandSplitChar),
      repeaterPrefix: oneChar(parsed.repeaterPrefix, DEFAULTS.repeaterPrefix),
      repeatLastPrefix: oneChar(parsed.repeatLastPrefix, DEFAULTS.repeatLastPrefix),
    };
  } catch {
    return DEFAULTS;
  }
}

export function setAccessibilitySettings(next: AccessibilitySettings): void {
  try {
    const emergencyStopKey = normalizeEmergencyStopKey(next.emergencyStopKey);
    // The default binding is not stored, so a later change to the default reaches players who never chose one.
    const stored: Partial<AccessibilitySettings> = { ...next, emergencyStopKey };
    if (emergencyStopKey === DEFAULTS.emergencyStopKey) delete stored.emergencyStopKey;
    localStorage.setItem(KEY, JSON.stringify(stored));
  } catch {
    // ignore
  }
}
