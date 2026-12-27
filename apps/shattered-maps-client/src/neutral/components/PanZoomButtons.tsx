import styles from '../../styles/PanZoomButtons.module.scss';

/**
 * The picture's own zoom row: in, out and fit. Their names say "the picture" on purpose, because the map also has a zoom between LEVELS
 * (continent, area, subzone, room) in the row above it; the two are different things and must not read alike to a screen reader.
 */
export interface PanZoomButtonsProps {
  canZoomIn: boolean;
  canZoomOut: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
}

export default function PanZoomButtons({ canZoomIn, canZoomOut, onZoomIn, onZoomOut, onFit }: PanZoomButtonsProps) {
  return (
    <div className={styles.row} role="group" aria-label="Picture zoom">
      <button type="button" aria-label="Zoom the picture in" disabled={!canZoomIn} onClick={onZoomIn}>
        +
      </button>
      <button type="button" aria-label="Zoom the picture out" disabled={!canZoomOut} onClick={onZoomOut}>
        −
      </button>
      <button type="button" aria-label="Fit the picture" onClick={onFit}>
        Fit
      </button>
    </div>
  );
}
