// apps/game-client/src/components/gamePanels/PanelManager.tsx
//
// Game > Panels: add, rename, switch off and remove the character's panels.
import React from 'react';
import styles from '../../styles/GamePanels.module.scss';
import { useWindowLayer } from '../../hooks/useWindowLayer';
import { getCharacterState, subscribeCharacter } from '../../features/character/characterStore';
import { addPanel, getPanels, removePanel, subscribePanels, updatePanel } from '../../features/gamePanels/panelStore';
import {
  PANEL_TYPES,
  PANEL_TYPE_HINTS,
  PANEL_TYPE_LABELS,
  isKnownPanelType,
  panelTitle,
} from '../../features/gamePanels/panelTypes';
import type { PanelType } from '../../features/gamePanels/panelTypes';

const TITLE_LENGTH = 40;

export type PanelManagerProps = {
  /** The panel whose title gets the cursor. */
  focusId?: string;
  onClose: () => void;
};

export const PanelManager: React.FC<PanelManagerProps> = ({ focusId, onClose }) => {
  const character = React.useSyncExternalStore(subscribeCharacter, getCharacterState);
  const panels = React.useSyncExternalStore(subscribePanels, () => getPanels(character.key));
  const layer = useWindowLayer({ open: true, onEscape: onClose });
  const [type, setType] = React.useState<PanelType>('inventory');
  const [title, setTitle] = React.useState('');
  const [removing, setRemoving] = React.useState<string | null>(null);
  const key = character.key;

  const add = (event: React.FormEvent, characterKey: string): void => {
    event.preventDefault();
    addPanel(characterKey, type, title.trim());
    setTitle('');
  };

  return (
    <div className={styles.backdrop} style={{ zIndex: layer.zIndex }} onMouseDown={onClose}>
      <div
        className={styles.manager}
        role="dialog"
        aria-modal="true"
        aria-label="Panels"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className={styles.managerHeader}>
          <span className={styles.title}>
            {key ? `Panels for ${character.name}${character.inGame ? '' : ' (not in game)'}` : 'Panels'}
          </span>
          <button type="button" className={styles.iconButton} aria-label="Close panels" onClick={onClose}>
            ×
          </button>
        </div>

        <div className={styles.managerBody}>
          {!key ? (
            <p className={styles.hint}>
              Panels are kept for each character, so they appear once the game says who you are. Log a character in with
              GMCP on, or type <b>score</b> once you are in.
            </p>
          ) : (
            <>
              <form className={styles.addForm} onSubmit={(event) => add(event, key)}>
                <select
                  className={styles.field}
                  aria-label="Panel type"
                  value={type}
                  onChange={(event) => setType(event.target.value as PanelType)}
                >
                  {PANEL_TYPES.map((option) => (
                    <option key={option} value={option}>
                      {PANEL_TYPE_LABELS[option]}
                    </option>
                  ))}
                </select>
                <input
                  className={styles.field}
                  aria-label="New panel title"
                  placeholder={PANEL_TYPE_LABELS[type]}
                  maxLength={TITLE_LENGTH}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                />
                <button type="submit" className={styles.button}>
                  + New panel
                </button>
              </form>
              <p className={styles.hint}>{PANEL_TYPE_HINTS[type]}</p>

              {panels.length === 0 && <p className={styles.hint}>No panels yet.</p>}
              <ul className={styles.list}>
                {panels
                  .filter((panel) => isKnownPanelType(panel.type))
                  .map((panel) => (
                    <li key={panel.id} className={styles.row} aria-label={panelTitle(panel)}>
                      <input
                        type="checkbox"
                        aria-label="Show this panel"
                        checked={panel.enabled}
                        onChange={(event) => updatePanel(key, panel.id, { enabled: event.target.checked })}
                      />
                      <input
                        className={styles.field}
                        aria-label="Panel title"
                        autoFocus={panel.id === focusId}
                        placeholder={PANEL_TYPE_LABELS[panel.type]}
                        maxLength={TITLE_LENGTH}
                        value={panel.title}
                        onChange={(event) => updatePanel(key, panel.id, { title: event.target.value })}
                      />
                      <span className={styles.kind}>{PANEL_TYPE_LABELS[panel.type]}</span>
                      {removing === panel.id ? (
                        <span className={styles.rowConfirm} role="alert">
                          Remove?
                          <button type="button" className={styles.danger} onClick={() => removePanel(key, panel.id)}>
                            Yes
                          </button>
                          <button type="button" className={styles.button} onClick={() => setRemoving(null)}>
                            No
                          </button>
                        </span>
                      ) : (
                        <button type="button" className={styles.button} onClick={() => setRemoving(panel.id)}>
                          Remove
                        </button>
                      )}
                    </li>
                  ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default PanelManager;
