import { useService } from '../service/serviceState';
import { isWorldId, type WorldInfo } from '../service/serviceClient';
import styles from '../../styles/WorldSwitcher.module.scss';

/**
 * Which world the editor holds, and a way to move to the other: a native select in the header, each world with its revision or "empty".
 * Choosing another world keeps the unsaved work here as a draft first (the bridge does that), and a world with no map takes you to the
 * "Open a map" screen, where a builder can fill it. Renders nothing outside service mode or when the server has only one world.
 */

/** The world as the list had it, except the one being edited: its revision is the page's own (a save moves it past the list). */
const labelOf = (world: WorldInfo, here: number | null): string => {
  if (world.unreadable) return `${world.name} (cannot be read)`;
  const revision = here ?? world.revision ?? 0;
  const empty = here === null ? world.empty : revision === 0;
  return `${world.name} (${empty ? 'empty' : `r${revision}`})`;
};

export default function WorldSwitcher() {
  const service = useService();
  if (!service || service.worlds.length < 2) return null;
  const { world, worlds, revision, busy, switchWorld } = service;

  return (
    <label className={styles.switcher}>
      <span>World</span>
      <select
        aria-label="World"
        value={world}
        disabled={busy !== 'idle'}
        onChange={(event) => {
          if (isWorldId(event.target.value)) switchWorld(event.target.value);
        }}
      >
        {worlds.map((w) => (
          <option key={w.id} value={w.id}>
            {labelOf(w, w.id === world ? revision : null)}
          </option>
        ))}
      </select>
    </label>
  );
}
