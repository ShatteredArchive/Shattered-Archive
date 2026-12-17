// The `routes` plugin config field: pick a group and a route, edit its commands (one per line), and reset it to the plugin's default.
// The value is the JSON of the overrides only (see features/plugins/routeOverrides.ts), so a route nobody touched keeps following the default.
import React from 'react';
import type { PluginConfigFieldRoutes } from '@shatteredarchive/types-client';
import {
  commandsFromText,
  isRouteCustomized,
  parseRouteOverrides,
  stringifyRouteOverrides,
  textFromCommands,
  validateCommands,
  withRoute,
  withoutRoute,
} from '../features/plugins/routeOverrides';
import styles from '../styles/PluginRoutesField.module.scss';

type Props = {
  field: PluginConfigFieldRoutes;
  /** The stored JSON string (or nothing). */
  value: unknown;
  /** The group to show first, e.g. the character's home location. */
  focusGroup?: string;
  onChange: (json: string) => void;
};

export const PluginRoutesField: React.FC<Props> = ({ field, value, focusGroup, onChange }) => {
  const overrides = React.useMemo(() => parseRouteOverrides(value), [value]);

  const firstGroup = field.groups.some((g) => g.id === focusGroup)
    ? (focusGroup as string)
    : (field.groups[0]?.id ?? '');
  const [groupId, setGroupId] = React.useState(firstGroup);
  const inGroup = React.useMemo(() => field.routes.filter((r) => r.group === groupId), [field.routes, groupId]);
  const [routeId, setRouteId] = React.useState(inGroup[0]?.id ?? '');
  const route = field.routes.find((r) => r.id === routeId && r.group === groupId) ?? inGroup[0];

  const currentCommands = route ? (overrides[route.id] ?? route.default) : [];
  const [text, setText] = React.useState(() => textFromCommands(currentCommands));
  const checked = validateCommands(commandsFromText(text));
  const customized = route ? isRouteCustomized(overrides, route.id) : false;
  const editedInGroup = inGroup.filter((r) => isRouteCustomized(overrides, r.id)).length;

  const show = (nextGroup: string, nextRoute?: string) => {
    const list = field.routes.filter((r) => r.group === nextGroup);
    const pick = list.find((r) => r.id === nextRoute) ?? list[0];
    setGroupId(nextGroup);
    setRouteId(pick?.id ?? '');
    setText(textFromCommands(pick ? (overrides[pick.id] ?? pick.default) : []));
  };

  const edit = (next: string) => {
    setText(next);
    if (!route) return;
    const v = validateCommands(commandsFromText(next));
    if (v.ok) onChange(stringifyRouteOverrides(withRoute(overrides, route.id, v.commands, route.default)));
  };

  const reset = () => {
    if (!route) return;
    onChange(stringifyRouteOverrides(withoutRoute(overrides, route.id)));
    setText(textFromCommands(route.default));
  };

  const resetGroup = () => {
    let next = overrides;
    for (const r of inGroup) next = withoutRoute(next, r.id);
    onChange(stringifyRouteOverrides(next));
    setText(textFromCommands(route?.default ?? []));
  };

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div className={styles.field} data-testid="routes-field">
      <div className={styles.label}>{field.label}</div>
      {field.description ? <div className={styles.desc}>{field.description}</div> : null}

      <div className={styles.pickers}>
        <select
          className={styles.input}
          aria-label="Route group"
          value={groupId}
          onChange={(e) => show(e.target.value)}
          onKeyDown={stop}
          onKeyUp={stop}
        >
          {field.groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.label}
            </option>
          ))}
        </select>
        <select
          className={styles.input}
          aria-label="Route"
          value={route?.id ?? ''}
          onChange={(e) => show(groupId, e.target.value)}
          onKeyDown={stop}
          onKeyUp={stop}
        >
          {inGroup.map((r) => (
            <option key={r.id} value={r.id}>
              {isRouteCustomized(overrides, r.id) ? `${r.label} (edited)` : r.label}
            </option>
          ))}
        </select>
      </div>

      {route ? (
        <>
          <div className={styles.statusRow}>
            {customized ? (
              <span className={styles.badgeEdited}>Edited</span>
            ) : (
              <span className={styles.badgeDefault}>Default</span>
            )}
            <span className={styles.count}>
              {checked.ok
                ? `${checked.commands.length} command${checked.commands.length === 1 ? '' : 's'}`
                : 'not saved'}
            </span>
            <button type="button" className={styles.button} onClick={reset} disabled={!customized}>
              Reset to default
            </button>
            {editedInGroup > 1 ? (
              <button type="button" className={styles.button} onClick={resetGroup}>
                Reset all {editedInGroup} in this group
              </button>
            ) : null}
          </div>
          <textarea
            className={styles.textarea}
            aria-label="Route commands, one per line"
            value={text}
            rows={8}
            spellCheck={false}
            onChange={(e) => edit(e.target.value)}
            onKeyDown={stop}
            onKeyUp={stop}
          />
          {checked.ok ? null : <div className={styles.error}>Not saved: {checked.reason}</div>}
          {customized ? (
            <div className={styles.defaultHint} data-testid="route-default">
              Default: {route.default.length ? route.default.join(', ') : '(no commands)'}
            </div>
          ) : null}
        </>
      ) : (
        <div className={styles.desc}>No routes.</div>
      )}
    </div>
  );
};

export default PluginRoutesField;
