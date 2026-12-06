import { upsertCustomTheme } from './customThemeStore';
import { sanitizeCustomTheme } from './customThemeDocument';
import { CUSTOM_THEME_MAX_COUNT, CUSTOM_THEME_NAME_MAX, makeCustomThemeId, type CustomTheme } from './customThemeTypes';

/**
 * How themes that arrive from outside (an imported file, the cloud copy) are folded into the local list. One rule set, two modes:
 *  - the same id and the same colours and name: nothing to do;
 *  - the same id, different content, and the incoming copy is NEWER (`updatedAt`): it replaces the local one (last writer wins);
 *  - the same id, different content, not newer: `sync` keeps the local copy (the cloud will be overwritten by the next save, which is
 *    the point of a newer local edit); `import` keeps BOTH, giving the incoming copy a fresh id and "(imported)" after its name, so a
 *    file never silently loses either version (E21);
 *  - no local theme with that id: it is added;
 *  - nothing is ever deleted, and nothing goes past the cap of CUSTOM_THEME_MAX_COUNT: what does not fit is reported, not dropped silently.
 * The plan is computed first (`planMerge`, pure) so the user can be shown what will happen before anything changes (`applyMergePlan`).
 */

export type MergeMode = 'import' | 'sync';

export type MergeAction = 'add' | 'same' | 'replace' | 'keep-both' | 'keep-yours' | 'over-limit';

export interface MergeStep {
  action: MergeAction;
  /** The theme as it arrived. */
  incoming: CustomTheme;
  /** The local theme it met, when the id was already there. */
  existing?: CustomTheme;
  /** What will be written to the store; absent for `same`, `keep-yours` and `over-limit`. */
  store?: CustomTheme;
}

const IMPORTED_SUFFIX = ' (imported)';

/** The name of a kept-both copy: "(imported)" always fits, the original name is cut to make room. */
export function importedName(name: string): string {
  return `${name.slice(0, CUSTOM_THEME_NAME_MAX - IMPORTED_SUFFIX.length)}${IMPORTED_SUFFIX}`;
}

export function sameContent(a: CustomTheme, b: CustomTheme): boolean {
  return a.name === b.name && JSON.stringify(a.palette) === JSON.stringify(b.palette);
}

/** What merging `incoming` into `local` would do, step by step, in the order the themes arrived. Changes nothing. */
export function planMerge(local: readonly CustomTheme[], incoming: readonly CustomTheme[], mode: MergeMode, newId: () => string = makeCustomThemeId): MergeStep[] {
  const working = new Map<string, CustomTheme>(local.map((t) => [t.id, t]));
  const steps: MergeStep[] = [];
  for (const theme of incoming) {
    const existing = working.get(theme.id);
    if (!existing) {
      if (working.size >= CUSTOM_THEME_MAX_COUNT) {
        steps.push({ action: 'over-limit', incoming: theme });
        continue;
      }
      working.set(theme.id, theme);
      steps.push({ action: 'add', incoming: theme, store: theme });
      continue;
    }
    if (sameContent(existing, theme)) {
      steps.push({ action: 'same', incoming: theme, existing });
      continue;
    }
    if (theme.updatedAt > existing.updatedAt) {
      working.set(theme.id, theme);
      steps.push({ action: 'replace', incoming: theme, existing, store: theme });
      continue;
    }
    if (mode === 'sync') {
      steps.push({ action: 'keep-yours', incoming: theme, existing });
      continue;
    }
    if (working.size >= CUSTOM_THEME_MAX_COUNT) {
      steps.push({ action: 'over-limit', incoming: theme, existing });
      continue;
    }
    const name = importedName(theme.name);
    const copy: CustomTheme = { ...theme, id: newId() as CustomTheme['id'], name, palette: { ...theme.palette, label: name } };
    working.set(copy.id, copy);
    steps.push({ action: 'keep-both', incoming: theme, existing, store: copy });
  }
  return steps;
}

export interface MergeOutcome {
  added: number;
  replaced: number;
  keptBoth: number;
  /** Steps whose write the store refused (with the store's reason), in order. */
  failed: Array<{ step: MergeStep; reason: string }>;
}

/** Writes the plan to the store, keeping each incoming `updatedAt`. A refused write is reported and the rest still run. */
export function applyMergePlan(steps: readonly MergeStep[]): MergeOutcome {
  const outcome: MergeOutcome = { added: 0, replaced: 0, keptBoth: 0, failed: [] };
  for (const step of steps) {
    if (!step.store) continue;
    const result = upsertCustomTheme(step.store, { keepUpdatedAt: true });
    if (!result.ok) {
      outcome.failed.push({ step, reason: result.message ?? result.reason });
      continue;
    }
    if (step.action === 'add') outcome.added += 1;
    else if (step.action === 'replace') outcome.replaced += 1;
    else outcome.keptBoth += 1;
  }
  return outcome;
}

/** How many steps change the store. */
export function countChanges(steps: readonly MergeStep[]): number {
  return steps.filter((s) => s.store).length;
}

/**
 * Themes from the cloud copy. The data came from a network answer, so each entry goes through the same strict reader as a pasted file; an
 * entry that fails is counted in `unreadable` (a theme written by a newer client, say) and never guessed at.
 */
export function themesFromCloud(data: unknown): { themes: CustomTheme[]; unreadable: number } {
  if (!Array.isArray(data)) return { themes: [], unreadable: 0 };
  const themes: CustomTheme[] = [];
  let unreadable = 0;
  for (const entry of data) {
    const result = sanitizeCustomTheme(entry, 0);
    if ('theme' in result) themes.push(result.theme);
    else unreadable += 1;
  }
  return { themes, unreadable };
}
