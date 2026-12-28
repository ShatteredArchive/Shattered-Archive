/**
 * AI-ANNOTATION
 * @ai-summary The layout controls of the Map tab: the Layout choice (Mine = personal over shared over the generated
 *   seed, Shared, or the generated Seed alone), the one-line state of each layer and, in Edit mode, the Tool choice
 *   (Connect exits or Move rooms), the Snap to grid switch, "+ Add room", "Save to shared", "Import layout…" and "Reset my layout";
 *   "Export layout" is always there.
 * @ai-public MapLayoutBar, LayoutChoice, MapTool
 * @ai-notes Presentational: MapPage owns the fetched layers, the choice and the staged work. The personal layer being
 *   unavailable (a local key, the master key, no sign-in, auth off) is a note here, never an error: Shared and Seed
 *   still work, and Move says why it is off. Switching the Layout while moves are staged is refused (`layoutLocked`).
 */

export type LayoutChoice = 'mine' | 'shared' | 'seed';
export type MapTool = 'connect' | 'move';

const LAYOUT_CHOICES: ReadonlyArray<{ value: LayoutChoice; label: string }> = [
  { value: 'mine', label: 'Mine (personal, then shared)' },
  { value: 'shared', label: 'Shared' },
  { value: 'seed', label: 'Seed (generated)' },
];

/** Edit-mode controls; absent in view mode. A `*Reason` is why that control is off (null = it works). */
export interface MapEditControls {
  tool: MapTool;
  onTool: (tool: MapTool) => void;
  moveBlockedReason: string | null;
  snap: boolean;
  onSnap: (snap: boolean) => void;
  resetBlockedReason: string | null;
  onReset: () => void;
  addRoomBlockedReason: string | null;
  onAddRoom: () => void;
  saveSharedBlockedReason: string | null;
  onSaveShared: () => void;
  importBlockedReason: string | null;
  /** A layout file the builder picked: the page reads it and stages what it says into the personal layout. */
  onImport: (file: File) => void;
}

export interface MapLayoutBarProps {
  choice: LayoutChoice;
  onChoice: (choice: LayoutChoice) => void;
  /** True while moves are staged: the Layout cannot change under them. */
  layoutLocked: boolean;
  /** Revision of the shared layer, null when none was saved. */
  sharedRev: number | null;
  /** The personal layer: its revision, null when none was saved, undefined when it is unavailable. */
  personalRev: number | null | undefined;
  /** Why there is no personal layer for this caller. */
  personalReason: string | null;
  /** Why the layers could not be read at all (the map then shows the seed). */
  loadError: string | null;
  /** Why the layout cannot be exported right now (null = it can). */
  exportBlockedReason: string | null;
  onExport: () => void;
  edit?: MapEditControls;
}

export default function MapLayoutBar({
  choice,
  onChoice,
  layoutLocked,
  sharedRev,
  personalRev,
  personalReason,
  loadError,
  exportBlockedReason,
  onExport,
  edit,
}: MapLayoutBarProps) {
  return (
    <span className="mb-map-layout-bar">
      <label className="mb-map-layout-choice">
        Layout{' '}
        <select
          aria-label="Layout"
          value={choice}
          disabled={layoutLocked}
          title={layoutLocked ? 'Save or discard your staged room moves before changing the layout' : undefined}
          onChange={(e) => onChoice(e.target.value as LayoutChoice)}
        >
          {LAYOUT_CHOICES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      {loadError ? (
        <span className="mb-map-layout-note mb-map-layout-note--warn" role="status">
          Saved layouts could not be read ({loadError}); showing the generated layout
        </span>
      ) : (
        <span className="mb-map-layout-note" role="status">
          {sharedRev === null ? 'no shared layout' : `shared v${sharedRev}`}
          {' · '}
          {personalRev === undefined
            ? `no personal layout: ${personalReason ?? 'unavailable'}`
            : personalRev === null
              ? 'no personal layout yet'
              : `personal v${personalRev}`}
        </span>
      )}
      <button
        type="button"
        disabled={exportBlockedReason !== null}
        title={exportBlockedReason ?? undefined}
        onClick={onExport}
      >
        Export layout
      </button>
      {edit ? (
        <>
          <button
            type="button"
            disabled={edit.addRoomBlockedReason !== null}
            title={edit.addRoomBlockedReason ?? undefined}
            onClick={edit.onAddRoom}
          >
            + Add room
          </button>
          <span className="mb-map-tool" role="radiogroup" aria-label="Tool">
            <label>
              <input
                type="radio"
                name="mb-map-tool"
                checked={edit.tool === 'connect'}
                onChange={() => edit.onTool('connect')}
              />
              Connect
            </label>
            <label title={edit.moveBlockedReason ?? undefined}>
              <input
                type="radio"
                name="mb-map-tool"
                checked={edit.tool === 'move'}
                disabled={edit.moveBlockedReason !== null}
                onChange={() => edit.onTool('move')}
              />
              Move
            </label>
          </span>
          {edit.tool === 'move' ? (
            <label
              className="mb-map-snap"
              title="On: a dropped room goes to the nearest cell. Off: it stays where you drop it."
            >
              <input type="checkbox" checked={edit.snap} onChange={(e) => edit.onSnap(e.target.checked)} /> Snap to grid
            </label>
          ) : null}
          <button
            type="button"
            disabled={edit.saveSharedBlockedReason !== null}
            title={edit.saveSharedBlockedReason ?? undefined}
            onClick={edit.onSaveShared}
          >
            Save to shared
          </button>
          <label
            className="mb-map-import"
            title={edit.importBlockedReason ?? 'Stage the positions of a layout file into your personal layout'}
          >
            <span
              className={
                edit.importBlockedReason === null ? 'mb-map-import-btn' : 'mb-map-import-btn mb-map-import-btn--off'
              }
            >
              Import layout…
            </span>
            <input
              type="file"
              hidden
              accept=".json,application/json"
              aria-label="Import layout file"
              disabled={edit.importBlockedReason !== null}
              onChange={(e) => {
                const picked = e.target.files?.[0];
                e.target.value = '';
                if (picked) edit.onImport(picked);
              }}
            />
          </label>
          {personalRev ? (
            <button
              type="button"
              disabled={edit.resetBlockedReason !== null}
              title={edit.resetBlockedReason ?? undefined}
              onClick={edit.onReset}
            >
              Reset my layout
            </button>
          ) : null}
        </>
      ) : null}
    </span>
  );
}
