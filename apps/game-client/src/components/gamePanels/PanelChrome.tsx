// apps/game-client/src/components/gamePanels/PanelChrome.tsx
//
// What a panel looks like wherever it is drawn: in the page or in its own window.
import React from 'react';
import styles from '../../styles/GamePanels.module.scss';

export type PanelChromeProps = {
  title: string;
  characterName: string;
  inGame: boolean;
  /** Set where the panel can be dragged by its header. */
  onHeaderPointerDown?: (event: React.PointerEvent<HTMLElement>) => void;
  onDetach?: () => void;
  onReturn?: () => void;
  onEdit: () => void;
  onDisable: () => void;
  onRemove: () => void;
  /** Something the player should know about this panel, above its content. */
  notice?: React.ReactNode;
  children: React.ReactNode;
};

const HeaderButton: React.FC<{ label: string; hint: string; icon: string; onClick: () => void }> = ({
  label,
  hint,
  icon,
  onClick,
}) => (
  <button type="button" className={styles.iconButton} aria-label={label} title={hint} onClick={onClick}>
    {icon}
  </button>
);

export const PanelChrome: React.FC<PanelChromeProps> = ({
  title,
  characterName,
  inGame,
  onHeaderPointerDown,
  onDetach,
  onReturn,
  onEdit,
  onDisable,
  onRemove,
  notice,
  children,
}) => {
  const [removing, setRemoving] = React.useState(false);

  return (
    <>
      <div
        className={onHeaderPointerDown ? styles.header : `${styles.header} ${styles.fixedHeader}`}
        onPointerDown={onHeaderPointerDown}
      >
        <span className={styles.title}>{title}</span>
        <span className={styles.buttons}>
          {onDetach && <HeaderButton label="Detach panel" hint="Open in its own window" icon="⇱" onClick={onDetach} />}
          {onReturn && <HeaderButton label="Return panel to the page" hint="Back into the page" icon="⇲" onClick={onReturn} />}
          <HeaderButton label="Edit panel" hint="Edit" icon="✎" onClick={onEdit} />
          <HeaderButton
            label="Disable panel"
            hint="Disable (turn it back on under Game, Panels)"
            icon="⏸"
            onClick={onDisable}
          />
          <HeaderButton label="Remove panel" hint="Remove" icon="×" onClick={() => setRemoving(true)} />
        </span>
      </div>

      {!inGame && <div className={styles.stale}>{characterName} · not in game</div>}

      {removing && (
        <div className={styles.confirm} role="alert">
          <span>Remove this panel?</span>
          <button type="button" className={styles.danger} onClick={onRemove}>
            Remove
          </button>
          <button type="button" className={styles.button} onClick={() => setRemoving(false)}>
            Keep
          </button>
        </div>
      )}

      {notice}

      <div className={styles.body}>{children}</div>
    </>
  );
};

export default PanelChrome;
