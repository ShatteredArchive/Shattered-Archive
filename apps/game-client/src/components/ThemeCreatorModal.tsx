import React, { useEffect, useMemo, useState } from 'react';
import styles from '../styles/ThemeCreator.module.scss';
import { useWindowLayer } from '../hooks/useWindowLayer';
import { useResizableModal } from '../hooks/useResizableModal';
import { ResizeGrip } from './ResizeGrip';
import { ListenEvent } from '../features/event-emitter/event-dispatcher';
import { getCustomTheme, listCustomThemes, removeCustomTheme, subscribeCustomThemes, upsertCustomTheme, type SaveResult } from '../features/hudLayout/customThemeStore';
import { CUSTOM_THEME_MAX_COUNT, CUSTOM_THEME_NAME_MAX, cleanThemeName, isCustomThemeId, makeCustomThemeId, type CustomTheme } from '../features/hudLayout/customThemeTypes';
import { getHudThemeId, HUD_THEME_CHANGED_EVENT, setHudThemeId, type ActiveThemeId } from '../features/hudLayout/hudThemeStore';
import { contrastWarnings } from '../features/hudLayout/themeContrast';
import { canRedo, canUndo, createHistory, pushEdit, redo, undo, type EditHistory } from '../features/hudLayout/themeEditHistory';
import { listThemeChoices, paletteForThemeId } from '../features/hudLayout/themeGroups';
import { getPalette, PALETTE_THEME_IDS, type ThemePalette } from '../features/hudLayout/themePalettes';
import { THEME_REGISTRY } from '../features/hudLayout/themeRegistry';
import { ContrastSummary } from './themeCreator/ContrastHints';
import { CREATOR_CHROME_STYLE } from './themeCreator/creatorChrome';
import { PreviewPane } from './themeCreator/PreviewPane';
import { ThemeGroupPicker } from './themeCreator/ThemeGroupPicker';
import { ThemeTransfer } from './themeCreator/ThemeTransfer';
import { TokenEditor } from './themeCreator/TokenEditor';

export interface ThemeCreatorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/** What one editing session of a custom theme holds: the history of its palette and the palette it started with (Reset goes back to it). */
interface EditSession {
  id: string;
  history: EditHistory<ThemePalette>;
  baseline: ThemePalette;
}

/** The theme every copy of Default or Slate & Amber starts from: neither has a palette, so the nearest dark built-in stands in. */
const LEGACY_START: (typeof PALETTE_THEME_IDS)[number] = 'dungeon-keep';

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Words for a refused save. */
function refusalText(result: Extract<SaveResult, { ok: false }>): string {
  switch (result.reason) {
    case 'too-many':
      return `You can keep up to ${CUSTOM_THEME_MAX_COUNT} custom themes. Delete one to make room.`;
    case 'not-loaded':
      return 'Your saved themes could not be read, so nothing was saved. Reload the page and try again.';
    case 'write-failed':
      return 'The theme could not be saved (the browser refused the write). Your last saved copy is kept.';
    default:
      return result.message ? `That theme was not saved: ${result.message}` : 'That theme was not saved.';
  }
}

/** The palette a new theme starts from, and the name of what it was copied from. */
function startingPoint(id: ActiveThemeId): { palette: ThemePalette; from: string; substituted: boolean } {
  const custom = getCustomTheme(id);
  if (custom) return { palette: clone(custom.palette), from: custom.name, substituted: false };
  if ((PALETTE_THEME_IDS as readonly string[]).includes(id)) {
    const palette = getPalette(id);
    return { palette: clone(palette), from: palette.label, substituted: false };
  }
  return { palette: clone(getPalette(LEGACY_START)), from: THEME_REGISTRY[id as keyof typeof THEME_REGISTRY]?.label ?? 'Default', substituted: true };
}

export const ThemeCreatorModal: React.FC<ThemeCreatorModalProps> = ({ isOpen, onClose }) => {
  const [selectedId, setSelectedId] = useState<ActiveThemeId>(() => getHudThemeId());
  const [appliedId, setAppliedId] = useState<ActiveThemeId>(() => getHudThemeId());
  const [, setRevision] = useState(0);
  const [session, setSession] = useState<EditSession | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [nameDraft, setNameDraft] = useState<string | null>(null);

  // The page's theme and the custom-theme list can change from elsewhere (the Graphics picker, another window); follow them.
  useEffect(() => {
    if (!isOpen) return undefined;
    const offTheme = ListenEvent<{ id: ActiveThemeId }>(HUD_THEME_CHANGED_EVENT, () => setAppliedId(getHudThemeId()), { key: 'theme-creator:theme-changed' });
    const offList = subscribeCustomThemes(() => setRevision((n) => n + 1));
    return () => {
      offTheme();
      offList();
    };
  }, [isOpen]);

  // Opening shows the theme in use.
  useEffect(() => {
    if (isOpen) {
      const current = getHudThemeId();
      setSelectedId(current);
      setAppliedId(current);
      setNotice(null);
      setConfirmingDelete(false);
    }
  }, [isOpen]);

  const selectedCustom: CustomTheme | undefined = isCustomThemeId(selectedId) ? getCustomTheme(selectedId) : undefined;

  // A selected custom theme starts an editing session; one that was deleted (here or elsewhere) falls back to the page's theme.
  useEffect(() => {
    if (!isOpen) return;
    if (isCustomThemeId(selectedId) && !selectedCustom) {
      setSelectedId(getHudThemeId());
      return;
    }
    if (!selectedCustom) {
      setSession(null);
      return;
    }
    setSession((prev) => (prev?.id === selectedCustom.id ? prev : { id: selectedCustom.id, history: createHistory(clone(selectedCustom.palette)), baseline: clone(selectedCustom.palette) }));
    setConfirmingDelete(false);
    setNameDraft(null);
  }, [isOpen, selectedId, selectedCustom]);

  // the session of the selected theme only: for one render after a new selection the state still holds the previous theme's
  const live = session && selectedCustom && session.id === selectedCustom.id ? session : null;
  const warnings = useMemo(() => (live ? contrastWarnings(live.history.present) : []), [live]);

  const layer = useWindowLayer({ open: isOpen, onEscape: () => onClose() });
  const { attach: resizeAttach, style: resizeStyle, gripProps: resizeGrip } = useResizableModal({ storageKey: 'shatteredarchive:modal-size:ThemeCreatorModal:v1', centered: true });
  if (!isOpen) return null;

  /** Saves a theme and says why when the store refuses. */
  const save = (theme: CustomTheme): boolean => {
    const result = upsertCustomTheme(theme);
    if (!result.ok) {
      setNotice(refusalText(result));
      return false;
    }
    setNotice(null);
    return true;
  };

  const createCopy = () => {
    const start = startingPoint(selectedId);
    const name = cleanThemeName(`${start.from} copy`);
    const id = makeCustomThemeId();
    const palette = { ...start.palette, label: name };
    if (!save({ id, name, palette, updatedAt: Date.now() })) return;
    if (start.substituted) setNotice(`${start.from} has no editable colours, so the copy starts from ${getPalette(LEGACY_START).label}.`);
    setSelectedId(id);
    setHudThemeId(id); // a new theme is applied at once, so the page shows what is being edited
  };

  const edit = (next: ThemePalette) => {
    if (!live || !selectedCustom) return;
    const history = pushEdit(live.history, next);
    if (history === live.history) return;
    if (save({ ...selectedCustom, palette: next })) setSession({ ...live, history });
  };

  const step = (change: (h: EditHistory<ThemePalette>) => EditHistory<ThemePalette>) => {
    if (!live || !selectedCustom) return;
    const history = change(live.history);
    if (save({ ...selectedCustom, palette: history.present })) setSession({ ...live, history });
  };

  const commitName = () => {
    if (!selectedCustom || nameDraft === null) return;
    const cleaned = cleanThemeName(nameDraft);
    setNameDraft(null);
    // an empty name keeps the old one
    if (!cleaned || cleaned === selectedCustom.name) return;
    const palette = { ...selectedCustom.palette, label: cleaned };
    if (save({ ...selectedCustom, name: cleaned, palette })) {
      // the label follows the name in the editing session too
      setSession((prev) => (prev ? { ...prev, history: { ...prev.history, present: { ...prev.history.present, label: cleaned } } } : prev));
    }
  };

  const remove = () => {
    if (!selectedCustom) return;
    const id = selectedCustom.id;
    const result = removeCustomTheme(id);
    setConfirmingDelete(false);
    if (!result.ok) {
      setNotice(result.reason === 'write-failed' ? 'The theme could not be deleted (the browser refused the write).' : 'That theme is already gone.');
      return;
    }
    setNotice(null);
    // the page falls back to Default if the deleted theme was the one applied (the store announces it); show that theme here too
    setSelectedId(getHudThemeId());
  };

  const choices = listThemeChoices();
  const selectedLabel = choices.find((c) => c.id === selectedId)?.label ?? 'Default';
  const isApplied = selectedId === appliedId;

  return (
    <div className={styles.backdrop} style={{ zIndex: layer.zIndex }}>
      <div ref={resizeAttach} className={styles.modal} style={{ ...resizeStyle, ...CREATOR_CHROME_STYLE }} role="dialog" aria-label="Theme Creator">
        <div className={styles.header}>
          <div className={styles.title}>Theme Creator</div>
          <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className={styles.hintLine}>
          Make your own theme: pick colours, check them in the two previews, then Apply. Export or Account Save keeps them; the phone app can use them too.
        </div>

        <div className={styles.body}>
          <div className={styles.listPane}>
            <ThemeGroupPicker label="Themes" value={selectedId} appliedId={appliedId} markerText="Selected" choices={choices} onChange={setSelectedId} />
            <div className={styles.listActions}>
              <button type="button" className={styles.primaryButton} onClick={createCopy}>
                New from selected
              </button>
              <button type="button" className={styles.secondaryButton} onClick={() => setHudThemeId(selectedId)} disabled={isApplied}>
                {isApplied ? 'Applied' : 'Apply'}
              </button>
            </div>
            <ThemeTransfer themes={listCustomThemes()} selected={selectedCustom} />
          </div>

          <div className={styles.editorPane}>
            {notice && (
              <div className={styles.notice} role="alert">
                {notice}
              </div>
            )}
            {selectedCustom && live ? (
              <>
                <div className={styles.nameRow}>
                  <label className={styles.nameLabel}>
                    Name
                    <input
                      type="text"
                      className={styles.nameInput}
                      maxLength={CUSTOM_THEME_NAME_MAX}
                      value={nameDraft ?? selectedCustom.name}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onBlur={commitName}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                      }}
                    />
                  </label>
                  {confirmingDelete ? (
                    <span className={styles.confirm} role="group" aria-label="Confirm delete">
                      Delete “{selectedCustom.name}”?
                      <button type="button" className={styles.dangerButton} onClick={remove}>
                        Delete
                      </button>
                      <button type="button" className={styles.secondaryButton} onClick={() => setConfirmingDelete(false)}>
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button type="button" className={styles.secondaryButton} onClick={() => setConfirmingDelete(true)}>
                      Delete…
                    </button>
                  )}
                </div>
                {!isApplied && <div className={styles.note}>This theme is not applied, so the page does not show these edits yet. Press Apply to see them.</div>}
                <ContrastSummary count={warnings.length} />
                <TokenEditor
                  palette={live.history.present}
                  baseline={live.baseline}
                  warnings={warnings}
                  onChange={edit}
                  canUndo={canUndo(live.history)}
                  canRedo={canRedo(live.history)}
                  onUndo={() => step(undo)}
                  onRedo={() => step(redo)}
                />
              </>
            ) : (
              <div className={styles.note}>
                {selectedLabel} is a built-in theme and cannot be changed. Press “New from selected” to make your own copy of it, then change any colour.
              </div>
            )}
          </div>

          <PreviewPane palette={live ? live.history.present : paletteForThemeId(selectedId)} label={selectedCustom?.name ?? selectedLabel} />
        </div>
        <ResizeGrip {...resizeGrip} />
      </div>
    </div>
  );
};

export default ThemeCreatorModal;
