// apps/game-client/src/features/storedFiles/storedFilesFormat.ts
// How the windows that list the player's stored files (Audio > Files, Session Logs) write sizes and dates.
// One copy, so both windows say "1.5 KB" the same way and the size-limit field uses the same units.

export type SizeUnit = 'KB' | 'MB' | 'GB';

export const UNIT_BYTES: Record<SizeUnit, number> = { KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 };

/** The largest unit the size fills; anything under 1 MB is shown in KB. */
export function unitFor(bytes: number): SizeUnit {
  return bytes >= UNIT_BYTES.GB ? 'GB' : bytes >= UNIT_BYTES.MB ? 'MB' : 'KB';
}

/** 1.5 KB, 12 MB. 1024-based, the same units the limit field uses. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, Math.round(bytes || 0))} B`;
  const unit = unitFor(bytes);
  const value = bytes / UNIT_BYTES[unit];
  return `${value >= 100 ? Math.round(value) : Math.round(value * 10) / 10} ${unit}`;
}

/** A stored file's date in the player's own locale and time zone. */
export function formatWhen(ms: number): string {
  return new Date(ms).toLocaleString();
}
