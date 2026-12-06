import { applyMergePlan, countChanges, importedName, planMerge, sameContent, themesFromCloud, type MergeStep } from './customThemeMerge';
import { getCustomTheme, listCustomThemes, resetCustomThemeStoreForTests, upsertCustomTheme } from './customThemeStore';
import { CUSTOM_THEME_MAX_COUNT, CUSTOM_THEME_NAME_MAX, makeCustomThemeId, type CustomTheme } from './customThemeTypes';
import { getPalette } from './themePalettes';

function theme(name: string, updatedAt: number, id: string = makeCustomThemeId(), from = 'sky-high'): CustomTheme {
  return { id: id as CustomTheme['id'], name, updatedAt, palette: { ...JSON.parse(JSON.stringify(getPalette(from))), label: name } };
}

const edited = (t: CustomTheme, accent: string): CustomTheme => ({ ...t, palette: { ...t.palette, ui: { ...t.palette.ui, accent } } });

beforeEach(() => {
  window.localStorage.clear();
  resetCustomThemeStoreForTests();
});

describe('importedName', () => {
  it('adds (imported) and cuts a long name so the whole still fits the 40 character cap', () => {
    expect(importedName('Mine')).toBe('Mine (imported)');
    const long = importedName('x'.repeat(40));
    expect(long).toHaveLength(CUSTOM_THEME_NAME_MAX);
    expect(long.endsWith(' (imported)')).toBe(true);
  });
});

describe('sameContent', () => {
  it('is true for equal name and colours whatever the time, false when either differs', () => {
    const a = theme('A', 1);
    expect(sameContent(a, { ...a, updatedAt: 99 })).toBe(true);
    expect(sameContent(a, edited(a, '#010203'))).toBe(false);
    expect(sameContent(a, { ...a, name: 'B' })).toBe(false);
  });
});

describe('planMerge', () => {
  it('adds a theme the list does not have and skips one that is identical', () => {
    const local = theme('Local', 5);
    const fresh = theme('Fresh', 6);
    const steps = planMerge([local], [fresh, { ...local, updatedAt: 9 }], 'import');
    expect(steps.map((s) => s.action)).toEqual(['add', 'same']);
    expect(steps[0].store).toBe(fresh);
    expect(steps[1].store).toBeUndefined();
  });

  it('replaces the local copy with a NEWER incoming copy of the same id, in both modes', () => {
    const local = theme('Mine', 5);
    const newer = edited(local, '#aa3366');
    for (const mode of ['import', 'sync'] as const) {
      const [step] = planMerge([local], [{ ...newer, updatedAt: 6 }], mode);
      expect(step.action).toBe('replace');
      expect(step.existing).toBe(local);
      expect(step.store?.palette.ui.accent).toBe('#aa3366');
    }
  });

  it('keeps the local copy when sync brings an older or equally old different copy', () => {
    const local = theme('Mine', 5);
    for (const updatedAt of [4, 5]) {
      const [step] = planMerge([local], [{ ...edited(local, '#aa3366'), updatedAt }], 'sync');
      expect(step.action).toBe('keep-yours');
      expect(step.store).toBeUndefined();
    }
  });

  it('keeps BOTH when an import brings an older or equally old different copy: a fresh id and (imported) after the name (E21)', () => {
    const local = theme('Mine', 5);
    for (const updatedAt of [4, 5]) {
      const [step] = planMerge([local], [{ ...edited(local, '#aa3366'), updatedAt }], 'import', () => 'custom-11111111-2222-4333-8444-555555555555');
      expect(step.action).toBe('keep-both');
      expect(step.store).toMatchObject({ id: 'custom-11111111-2222-4333-8444-555555555555', name: 'Mine (imported)', updatedAt });
      expect(step.store?.palette.label).toBe('Mine (imported)');
      expect(step.store?.palette.ui.accent).toBe('#aa3366');
      expect(step.existing).toBe(local);
    }
  });

  it('treats two copies of one id inside the same file in order: the second sees the first', () => {
    const base = theme('Same', 5);
    const steps = planMerge([], [base, { ...base }, { ...edited(base, '#010203'), updatedAt: 3 }], 'import');
    expect(steps.map((s) => s.action)).toEqual(['add', 'same', 'keep-both']);
  });

  it('never goes past the cap: what does not fit is over-limit, for a new theme and for a kept-both copy', () => {
    const local = Array.from({ length: CUSTOM_THEME_MAX_COUNT }, (_, i) => theme(`T${i}`, 1));
    const steps = planMerge(local, [theme('New', 2), { ...edited(local[0], '#010203'), updatedAt: 0 }], 'import');
    expect(steps.map((s) => s.action)).toEqual(['over-limit', 'over-limit']);
    expect(countChanges(steps)).toBe(0);

    const room = planMerge(local.slice(1), [theme('New', 2)], 'import');
    expect(room[0].action).toBe('add');
  });

  it('does not change its inputs', () => {
    const local = [theme('Mine', 5)];
    const copy = JSON.stringify(local);
    planMerge(local, [edited(local[0], '#aa3366')], 'import');
    expect(JSON.stringify(local)).toBe(copy);
  });
});

describe('applyMergePlan', () => {
  it('writes adds, replacements and kept-both copies, counts each, and keeps the incoming time', () => {
    const mine = theme('Mine', 5);
    upsertCustomTheme(mine, { keepUpdatedAt: true });
    const fresh = theme('Fresh', 7);
    const newer = { ...edited(mine, '#aa3366'), updatedAt: 9 };
    const other = theme('Other', 8);
    upsertCustomTheme(other, { keepUpdatedAt: true });
    const older = { ...edited(other, '#010203'), updatedAt: 2 };

    const outcome = applyMergePlan(planMerge(listCustomThemes(), [fresh, newer, older], 'import'));

    expect(outcome).toMatchObject({ added: 1, replaced: 1, keptBoth: 1, failed: [] });
    expect(getCustomTheme(fresh.id)?.updatedAt).toBe(7);
    expect(getCustomTheme(mine.id)?.palette.ui.accent).toBe('#aa3366');
    expect(getCustomTheme(mine.id)?.updatedAt).toBe(9);
    expect(listCustomThemes().map((t) => t.name).sort()).toEqual(['Fresh', 'Mine', 'Other', 'Other (imported)']);
  });

  it('does nothing for a plan with only same, keep-yours and over-limit steps', () => {
    const mine = theme('Mine', 5);
    upsertCustomTheme(mine, { keepUpdatedAt: true });
    const steps = planMerge(listCustomThemes(), [{ ...mine }, { ...edited(mine, '#010203'), updatedAt: 1 }], 'sync');
    expect(applyMergePlan(steps)).toEqual({ added: 0, replaced: 0, keptBoth: 0, failed: [] });
    expect(listCustomThemes()).toHaveLength(1);
  });

  it('reports a write the store refuses, with its reason, and still writes the others', () => {
    const bad = theme('Bad', 1);
    const forged: MergeStep[] = [
      { action: 'add', incoming: bad, store: { ...bad, palette: { ...bad.palette, ui: { ...bad.palette.ui, bg: 'red' } } } },
      { action: 'add', incoming: theme('Good', 2), store: theme('Good', 2) },
    ];
    const outcome = applyMergePlan(forged);
    expect(outcome.added).toBe(1);
    expect(outcome.failed).toHaveLength(1);
    expect(outcome.failed[0].reason).toMatch(/ui\.bg/);
    expect(listCustomThemes().map((t) => t.name)).toEqual(['Good']);

    const full = Array.from({ length: CUSTOM_THEME_MAX_COUNT - 1 }, (_, i) => theme(`T${i}`, 1));
    full.forEach((t) => upsertCustomTheme(t, { keepUpdatedAt: true }));
    const extra = [theme('X', 1), theme('Y', 1)];
    const second = applyMergePlan(extra.map((t) => ({ action: 'add' as const, incoming: t, store: t })));
    expect(second.added).toBe(0);
    expect(second.failed.map((f) => f.reason)).toEqual(['too-many', 'too-many']);
  });
});

describe('themesFromCloud', () => {
  it('reads valid themes, counts the unreadable ones, and treats anything that is not a list as empty', () => {
    const good = theme('Good', 3);
    expect(themesFromCloud([good, { id: good.id, name: 'No palette' }, 'text', null])).toEqual({ themes: [good], unreadable: 3 });
    expect(themesFromCloud({})).toEqual({ themes: [], unreadable: 0 });
    expect(themesFromCloud(undefined)).toEqual({ themes: [], unreadable: 0 });
  });

  it('drops keys it does not know, so a record from a newer client cannot carry anything extra into the store', () => {
    const good = theme('Good', 3);
    const { themes } = themesFromCloud([{ ...good, extra: 1, palette: { ...good.palette, extra: 2 } }]);
    expect(themes).toEqual([good]);
  });
});
