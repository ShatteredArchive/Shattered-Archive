// apps/game-client/src/components/gamePanels/AbilityPanel.tsx
//
// The character's spells, skills and songs as last listed, in groups the player lays out: which to show, in what order, and
// with or without their cost.
import React from 'react';
import styles from '../../styles/GamePanels.module.scss';
import { getClassCatalog } from '../../features/autoleveling/autoleveling-classes';
import type { AutoPilotClass } from '../../features/autoleveling/autoleveling-content-types';
import { groupAbilities, inOrder } from '../../features/abilities/abilityGroups';
import type { GroupBy } from '../../features/abilities/abilityGroups';
import { getAbilities, subscribeAbilities } from '../../features/abilities/abilityStore';
import { CLASS_RESOURCES } from '../../features/abilities/classResources';
import type { PanelBodyProps } from '../../features/gamePanels/panelTypes';

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v) => typeof v === 'string') : []);
const toggled = (list: string[], item: string): string[] =>
  list.includes(item) ? list.filter((other) => other !== item) : [...list, item];

export const AbilityPanel: React.FC<PanelBodyProps> = ({ characterKey, settings, onSettings }) => {
  const record = React.useSyncExternalStore(subscribeAbilities, () => getAbilities(characterKey));
  const [classes, setClasses] = React.useState<AutoPilotClass[]>([]);
  const [layingOut, setLayingOut] = React.useState(false);

  React.useEffect(() => {
    let current = true;
    // without the catalog the abilities are still listed, typed by whether they have a cost
    void getClassCatalog().then(
      (loaded) => current && setClasses(loaded),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, []);

  const groupBy: GroupBy = settings.groupBy === 'group' ? 'group' : 'type';
  const hidden = strings(settings.hidden);
  const namesOnly = strings(settings.namesOnly);
  const order = strings(settings.order);
  const resources = strings(settings.resources);
  const groups = record ? inOrder(groupAbilities(record, classes, groupBy), order) : [];

  const move = (from: number, to: number): void => {
    const keys = groups.map((group) => group.key);
    keys.splice(to, 0, ...keys.splice(from, 1));
    // places chosen for the other grouping are kept
    onSettings({ order: [...order.filter((key) => !keys.includes(key)), ...keys] });
  };

  return (
    <>
      <div className={styles.toolbar}>
        <select
          className={styles.field}
          aria-label="Group abilities by"
          value={groupBy}
          onChange={(event) => onSettings({ groupBy: event.target.value })}
        >
          <option value="type">By type</option>
          <option value="group">By class group</option>
        </select>
        <button type="button" className={styles.button} aria-expanded={layingOut} onClick={() => setLayingOut((v) => !v)}>
          Layout
        </button>
      </div>

      {layingOut && (
        <div className={styles.layout}>
          {groups.map((group, index) => (
            <fieldset key={group.key} className={styles.layoutRow}>
              <legend>{group.label}</legend>
              <label>
                <input
                  type="checkbox"
                  checked={!hidden.includes(group.key)}
                  onChange={() => onSettings({ hidden: toggled(hidden, group.key) })}
                />
                Show
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={!namesOnly.includes(group.key)}
                  onChange={() => onSettings({ namesOnly: toggled(namesOnly, group.key) })}
                />
                Cost
              </label>
              <button
                type="button"
                className={styles.iconButton}
                aria-label={`Move ${group.label} up`}
                disabled={index === 0}
                onClick={() => move(index, index - 1)}
              >
                ▲
              </button>
              <button
                type="button"
                className={styles.iconButton}
                aria-label={`Move ${group.label} down`}
                disabled={index === groups.length - 1}
                onClick={() => move(index, index + 1)}
              >
                ▼
              </button>
            </fieldset>
          ))}
          <fieldset className={styles.layoutRow}>
            <legend>Class resources</legend>
            {CLASS_RESOURCES.map((resource) => (
              <label key={resource}>
                <input
                  type="checkbox"
                  checked={resources.includes(resource)}
                  onChange={() => onSettings({ resources: toggled(resources, resource) })}
                />
                {resource}
              </label>
            ))}
          </fieldset>
        </div>
      )}

      {CLASS_RESOURCES.filter((resource) => resources.includes(resource)).map((resource) => (
        <div key={resource} className={styles.item}>
          <span className={styles.itemName}>{resource}</span>
          <span className={styles.itemMeta}>not available yet</span>
        </div>
      ))}

      {!record && <p className={styles.hint}>Type spells and skills in the game to list your abilities.</p>}

      {groups
        .filter((group) => !hidden.includes(group.key))
        .map((group) => (
          <React.Fragment key={group.key}>
            <h4 className={styles.section}>{group.label}</h4>
            <ul className={styles.items} aria-label={group.label}>
              {group.abilities.map((ability) => (
                <li
                  key={ability.name}
                  className={ability.percent === null ? `${styles.item} ${styles.unlearned}` : styles.item}
                  aria-label={ability.name}
                >
                  <span className={styles.itemName}>{ability.name}</span>
                  {ability.percent === null && <span className={styles.itemMeta}>not learned</span>}
                  {ability.cost !== null && !namesOnly.includes(group.key) && (
                    <span className={styles.itemMeta}>{ability.cost} mana</span>
                  )}
                </li>
              ))}
            </ul>
          </React.Fragment>
        ))}
    </>
  );
};

export default AbilityPanel;
