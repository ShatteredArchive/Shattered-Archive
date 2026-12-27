import styles from '../../styles/ArrangeBar.module.scss';
import type { LandMode } from '../arrange';
import type { ArrangeGrain } from '../arrangeDrag';

/**
 * The bar above the picture for arranging by hand: the Arrange switch, Show seed (the pre-generated positions, for comparison, read-only),
 * Undo and "put this level back". Only the switches and the sentence; the moves are made by dragging in the picture.
 */

export interface ArrangeBarProps {
  on: boolean;
  /** Why arranging is not offered here, or `null` when it is. */
  unavailable: string | null;
  onToggle: () => void;
  showSeed: boolean;
  /** Anything has been moved by hand (the seed is then different from what is drawn). */
  hasMoves: boolean;
  onSeed: () => void;
  undoSteps: number;
  onUndo: () => void;
  canReset: boolean;
  onReset: () => void;
  /** What a drag moves at this level: "continent", "area", "subzone" or "room". */
  moves: string | null;
  /** At an area only: what a drag on a room moves. Given together with `onGrain`, the bar shows the Room / Whole subzone switch. */
  grain?: ArrangeGrain;
  onGrain?: (grain: ArrangeGrain) => void;
  /** The host allows free placement: the Snap / Free switch is shown. Without it the bar says drops snap, and offers no choice. */
  freeAllowed?: boolean;
  /** The way chosen for a drop (only read with `freeAllowed`). */
  placement?: LandMode;
  onPlacement?: (mode: LandMode) => void;
}

const SNAP_NOTE = 'The shared map keeps every room on a whole cell here, so a drop lands on the nearest one.';
const SNAP_CHOSEN_NOTE = 'A drop lands on the nearest whole cell. Choose Free to land between cells, or hold Alt for one drop.';
const FREE_NOTE = 'A drop lands where you let go, to a hundredth of a cell. Rooms of one floor stay at least half a cell apart.';

export default function ArrangeBar({ on, unavailable, onToggle, showSeed, hasMoves, onSeed, undoSteps, onUndo, canReset, onReset, moves, grain, onGrain, freeAllowed = false, placement = 'snap', onPlacement }: ArrangeBarProps) {
  // what a drag on the empty sheet and on a box does right now: always say which, with a mark that does not rely on colour
  const arranging = on && moves !== null && !showSeed;
  const free = freeAllowed && placement === 'free';
  return (
    <div className={styles.bar} role="group" aria-label="Arrange">
      <button type="button" aria-pressed={on} disabled={unavailable !== null} onClick={onToggle}>
        Arrange
      </button>
      <button type="button" aria-pressed={showSeed} disabled={!hasMoves && !showSeed} onClick={onSeed}>
        Show seed
      </button>
      {on && (
        <>
          <button type="button" disabled={undoSteps === 0 || showSeed} onClick={onUndo}>
            Undo{undoSteps > 0 ? ` (${undoSteps})` : ''}
          </button>
          <button type="button" disabled={!canReset || showSeed} onClick={onReset}>
            Put this level back
          </button>
        </>
      )}
      {arranging && grain && onGrain && (
        <span className={styles.grain} role="group" aria-label="A drag moves">
          <span className={styles.label}>Drag moves</span>
          <button type="button" aria-pressed={grain === 'room'} onClick={() => onGrain('room')}>
            One room
          </button>
          <button type="button" aria-pressed={grain === 'zone'} onClick={() => onGrain('zone')}>
            Whole subzone
          </button>
        </span>
      )}
      {arranging && freeAllowed && onPlacement && (
        <span className={styles.grain} role="group" aria-label="A drop lands">
          <span className={styles.label}>A drop lands</span>
          <button type="button" aria-pressed={placement === 'snap'} onClick={() => onPlacement('snap')}>
            Snap to cells
          </button>
          <button type="button" aria-pressed={placement === 'free'} onClick={() => onPlacement('free')}>
            Free
          </button>
        </span>
      )}
      {arranging && (
        <span className={styles.snap} title={freeAllowed ? (free ? FREE_NOTE : SNAP_CHOSEN_NOTE) : SNAP_NOTE}>
          <span aria-hidden="true">{free ? '◇' : '▦'}</span>
          {free ? 'Lands between cells' : 'Snaps to whole cells'}
        </span>
      )}
      <span className={styles.mode} data-mode={arranging ? 'arrange' : 'pan'}>
        <span aria-hidden="true">{arranging ? '✥' : '✋'}</span>
        {arranging ? 'Arrange mode' : unavailable !== null ? 'Pan only' : 'Pan mode'}
      </span>
      <span className={styles.hint}>
        {unavailable ??
          (showSeed
            ? 'Showing the positions the seed gave (read-only). Switch it off to arrange.'
            : on
              ? moves
                ? `Drag ${/^[aeiou]/.test(moves) ? 'an' : 'a'} ${moves} to move it; it lands ${free ? 'where you let go' : 'on the nearest cell'}${freeAllowed && !free ? ' (Alt held: where you let go)' : ''}. Esc lets go.`
                : 'Nothing at this level can be moved by hand.'
              : 'Arrange moves things on the map by hand; the seed is kept and can be shown or put back.')}
      </span>
    </div>
  );
}
