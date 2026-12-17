import { UNIT_BYTES, unitFor } from '../storedFiles/storedFilesFormat';
import type { LimitUnit } from './sessionLogSettings';

/** The limit as the field shows it: the largest unit it fills, to at most two decimals. No limit is an empty field. */
export function limitToField(bytes: number | undefined): { text: string; unit: LimitUnit } {
  if (bytes === undefined) return { text: '', unit: 'MB' };
  const unit = unitFor(bytes);
  return { text: String(Math.round((bytes / UNIT_BYTES[unit]) * 100) / 100), unit };
}
