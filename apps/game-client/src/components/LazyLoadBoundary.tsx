// apps/game-client/src/components/LazyLoadBoundary.tsx
//
// Catches a lazily loaded part that fails to load (or to render) and says so, instead of React unmounting the whole client.
// The usual cause is a deploy while the page was open: the old hashed chunk is gone.
// It never reloads on its own, because a reload drops the game connection.
import React from 'react';
import styles from '../styles/LazyLoadBoundary.module.scss';

export interface LazyLoadBoundaryProps {
  /** What failed, as the player would name it, e.g. "The map". */
  what: string;
  /** Given only where the client still works without the failed part. Without it there is no Close button. */
  onDismiss?: () => void;
  children: React.ReactNode;
}

interface LazyLoadBoundaryState {
  failed: boolean;
}

export class LazyLoadBoundary extends React.Component<LazyLoadBoundaryProps, LazyLoadBoundaryState> {
  state: LazyLoadBoundaryState = { failed: false };

  static getDerivedStateFromError(): LazyLoadBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: unknown): void {
    console.error(`[LazyLoad] ${this.props.what} failed to open`, error);
  }

  render(): React.ReactNode {
    if (!this.state.failed) return this.props.children;
    const { what, onDismiss } = this.props;
    return (
      <div className={styles.notice} role="alert">
        <p>
          {what} could not be opened. This usually means the game client was updated while this page was open. Reload the
          page to get the new version. Reloading disconnects you from the game, so do it when you are ready.
        </p>
        <div className={styles.actions}>
          <button type="button" onClick={() => window.location.reload()}>
            Reload page
          </button>
          {onDismiss && (
            <button type="button" onClick={onDismiss}>
              Close
            </button>
          )}
        </div>
      </div>
    );
  }
}
