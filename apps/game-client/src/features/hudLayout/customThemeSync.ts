import { applyMergePlan, planMerge, themesFromCloud } from './customThemeMerge';
import { isCustomThemesLoaded, listCustomThemes } from './customThemeStore';
import { CUSTOM_THEME_MAX_COUNT, type CustomTheme } from './customThemeTypes';

/**
 * What the account window's Save and Load do with custom themes. Both MERGE (customThemeMerge, mode `sync`: the newest copy of each id wins,
 * nothing is deleted on either side), so a device that never loaded cannot wipe another device's themes (CLOUDSYNC-02): Save reads the cloud
 * copy first, folds it into this device, and uploads the union.
 */

export type ThemeSavePlan =
  /** This device's themes could not be read (storage refused), so an upload of "nothing" must not go: themes are left out of this save. */
  | { kind: 'skip' }
  /** Nothing may be uploaded: the message says why. */
  | { kind: 'stop'; message: string }
  | { kind: 'ready'; themes: CustomTheme[] };

/** Folds the cloud copy into this device and returns the list to upload. Changes only this device, and only when it can finish. */
export function prepareThemesForSave(cloudData: unknown): ThemeSavePlan {
  if (!isCustomThemesLoaded()) return { kind: 'skip' };
  const cloud = themesFromCloud(cloudData);
  if (cloud.unreadable > 0) {
    return {
      kind: 'stop',
      message: `Save stopped: ${cloud.unreadable} theme(s) in the cloud cannot be read by this version of the client, and saving would erase them. Update the client and try again. Nothing was changed in the cloud.`,
    };
  }
  const steps = planMerge(listCustomThemes(), cloud.themes, 'sync');
  if (steps.some((step) => step.action === 'over-limit')) {
    return {
      kind: 'stop',
      message: `Save stopped: the cloud holds themes that do not fit under the limit of ${CUSTOM_THEME_MAX_COUNT} together with the ones on this device. Delete some themes and try again. Nothing was changed in the cloud.`,
    };
  }
  const outcome = applyMergePlan(steps);
  if (outcome.failed.length > 0) {
    return {
      kind: 'stop',
      message: `Save stopped: a theme from the cloud could not be stored on this device (${outcome.failed[0].reason}). Nothing was changed in the cloud.`,
    };
  }
  return { kind: 'ready', themes: [...listCustomThemes()] };
}

/** Folds the cloud copy into this device (Load). `text` is empty when there is nothing to say. */
export function loadThemesFromCloud(cloudData: unknown): { text: string; changed: boolean } {
  if (!isCustomThemesLoaded()) return { text: 'Custom themes were not loaded: this browser would not let the client read its saved themes.', changed: false };
  const cloud = themesFromCloud(cloudData);
  const steps = planMerge(listCustomThemes(), cloud.themes, 'sync');
  const outcome = applyMergePlan(steps);
  const notes: string[] = [];
  const done = [outcome.added > 0 ? `${outcome.added} added` : '', outcome.replaced > 0 ? `${outcome.replaced} updated` : ''].filter(Boolean);
  if (done.length > 0) notes.push(`Custom themes: ${done.join(', ')}.`);
  const overLimit = steps.filter((step) => step.action === 'over-limit').length;
  if (overLimit > 0) notes.push(`${overLimit} theme(s) from the cloud did not fit under the limit of ${CUSTOM_THEME_MAX_COUNT} and were left there.`);
  if (cloud.unreadable > 0) notes.push(`${cloud.unreadable} theme(s) in the cloud cannot be read by this version of the client.`);
  if (outcome.failed.length > 0) notes.push(`${outcome.failed.length} theme(s) could not be stored on this device (${outcome.failed[0].reason}).`);
  return { text: notes.join(' '), changed: outcome.added + outcome.replaced > 0 };
}
