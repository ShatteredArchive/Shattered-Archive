// apps/game-client/src/components/StoredItemList.tsx
// The rows of a window that lists what the player stored in this browser (Audio > Files, Session Logs): a title, a meta line,
// an optional badge, and Play / Download / Delete with an inline confirm. It draws and asks; the window decides what each action
// does, which refusals exist and which notice to show. Rows are keyed by the stored id, never by the name (SETTINGS-09).
import React, { useState } from 'react';
import styles from '../styles/StoredItemList.module.scss';

export interface StoredItem {
  id: string;
  title: string;
  meta: string;
  badge?: { text: string; tone: 'ok' | 'warn' | 'plain' };
}

export interface StoredItemLabels {
  play?: (item: StoredItem) => string;
  download: (item: StoredItem) => string;
  delete: (item: StoredItem) => string;
  confirmDelete: (item: StoredItem) => string;
}

export interface StoredItemListProps {
  items: StoredItem[];
  /** The accessible name of the list. */
  listLabel: string;
  labels: StoredItemLabels;
  /** Shows a Play button on every row when given. */
  onPlay?: (item: StoredItem) => void;
  onDownload: (item: StoredItem) => void;
  /** Runs when the player has confirmed, or at once when `needsConfirm` says the row needs no question. */
  onDelete: (item: StoredItem) => void;
  /** True: the first click on Delete asks "Confirm delete". False: the click goes straight to `onDelete` (the window refuses or acts). */
  needsConfirm: (item: StoredItem) => boolean;
  /** Called on every button click except Cancel, so the window can clear its last notice. */
  onActivity?: () => void;
}

export const StoredItemList: React.FC<StoredItemListProps> = ({
  items,
  listLabel,
  labels,
  onPlay,
  onDownload,
  onDelete,
  needsConfirm,
  onActivity,
}) => {
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const clickDelete = (item: StoredItem) => {
    onActivity?.();
    if (needsConfirm(item) && confirmId !== item.id) {
      setConfirmId(item.id);
      return;
    }
    setConfirmId(null);
    onDelete(item);
  };

  return (
    <ul className={styles.list} aria-label={listLabel}>
      {items.map((item) => (
        <li key={item.id} className={styles.item}>
          <div className={styles.itemMain}>
            <div className={styles.itemTitle}>{item.title}</div>
            <div className={styles.meta}>{item.meta}</div>
          </div>
          {item.badge && (
            <span className={`${styles.badge} ${styles[`badge_${item.badge.tone}`]}`}>{item.badge.text}</span>
          )}
          {onPlay && labels.play && (
            <button
              type="button"
              className={styles.button}
              aria-label={labels.play(item)}
              onClick={() => {
                onActivity?.();
                onPlay(item);
              }}
            >
              Play
            </button>
          )}
          <button
            type="button"
            className={styles.button}
            aria-label={labels.download(item)}
            onClick={() => {
              onActivity?.();
              onDownload(item);
            }}
          >
            Download
          </button>
          {confirmId === item.id ? (
            <>
              <button
                type="button"
                className={styles.dangerButton}
                aria-label={labels.confirmDelete(item)}
                onClick={() => clickDelete(item)}
              >
                Confirm delete
              </button>
              <button type="button" className={styles.button} onClick={() => setConfirmId(null)}>
                Cancel
              </button>
            </>
          ) : (
            <button type="button" className={styles.button} aria-label={labels.delete(item)} onClick={() => clickDelete(item)}>
              Delete
            </button>
          )}
        </li>
      ))}
    </ul>
  );
};

/** A failure or refusal the player should read: shown in the window's own words, announced to a screen reader. */
export const StoredNotice: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className={styles.notice} role="alert">
    {children}
  </div>
);

export default StoredItemList;
