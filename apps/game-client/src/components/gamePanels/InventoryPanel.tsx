// apps/game-client/src/components/gamePanels/InventoryPanel.tsx
//
// What the character carries and wears, as far as the game has said. Items can be hidden; only the hidden names are kept.
import React from 'react';
import styles from '../../styles/GamePanels.module.scss';
import { getEquipmentProfile, hydrateEquipment, subscribeEquipment } from '../../features/equipment/equipment-store';
import type { EqSlot } from '../../features/equipment/equipment-types';
import { wornItems } from '../../features/equipment/worn';
import { getInventory, subscribeInventory } from '../../features/inventory/inventoryStore';
import { itemKey, splitFlags } from '../../features/inventory/itemLine';
import type { PanelBodyProps } from '../../features/gamePanels/panelTypes';

/** "worn_around_neck" as the player says it: "neck". */
const place = (slot: EqSlot): string =>
  slot.replace(/^(?:worn_(?:on|around|about|as)_|used_as_)/, '').replace(/_/g, ' ');

type Row = { id: string; name: string; meta?: string; changed?: boolean };

export const InventoryPanel: React.FC<PanelBodyProps> = ({ characterKey, settings, onSettings }) => {
  const carried = React.useSyncExternalStore(subscribeInventory, () => getInventory(characterKey));
  const snapshot = React.useSyncExternalStore(subscribeEquipment, () => getEquipmentProfile(characterKey).snapshot);
  const [showHidden, setShowHidden] = React.useState(false);

  React.useEffect(() => {
    void hydrateEquipment(characterKey);
  }, [characterKey]);

  const hidden = Array.isArray(settings.hidden) ? settings.hidden.filter((name) => typeof name === 'string') : [];
  const shown = (row: Row): boolean => !hidden.includes(itemKey(row.name));

  const carriedRows: Row[] = (carried?.items ?? []).map((item) => ({
    id: itemKey(item.name),
    name: item.name,
    meta: item.quantity > 1 ? `×${item.quantity}` : undefined,
  }));
  const wornRows: Row[] = (snapshot ? wornItems(snapshot) : [])
    .filter((entry) => entry.rawLine !== '(nothing)')
    .map((entry, i) => ({
      id: `${entry.slot}-${i}`,
      name: splitFlags(entry.rawLine).name,
      meta: place(entry.slot),
      changed: entry.dirty,
    }));

  const list = (label: string, rows: Row[]) => (
    <ul className={styles.items} aria-label={label}>
      {rows.filter(shown).map((row) => (
        <li key={row.id} className={styles.item} aria-label={row.name}>
          <span className={styles.itemName}>{row.name}</span>
          {row.changed && (
            <span className={styles.mark} title="Changed since your last eq">
              new
            </span>
          )}
          {row.meta && <span className={styles.itemMeta}>{row.meta}</span>}
          <button
            type="button"
            className={styles.iconButton}
            aria-label={`Hide ${row.name}`}
            title="Hide"
            onClick={() => onSettings({ hidden: [...hidden, itemKey(row.name)] })}
          >
            ×
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <h4 className={styles.section}>Carried</h4>
      {carried?.unconfirmed && (
        <p className={styles.warning} role="status">
          May be out of date. Type inventory to refresh.
        </p>
      )}
      {!carried && <p className={styles.hint}>Type inventory in the game to list what you carry.</p>}
      {carried && !carried.items.length && <p className={styles.hint}>Nothing carried.</p>}
      {list('Carried', carriedRows)}

      <h4 className={styles.section}>On person</h4>
      {!wornRows.length && <p className={styles.hint}>Type eq in the game to list what you wear.</p>}
      {list('On person', wornRows)}

      {hidden.length > 0 && (
        <div className={styles.addRow}>
          <button type="button" className={styles.button} aria-expanded={showHidden} onClick={() => setShowHidden((v) => !v)}>
            Hidden ({hidden.length})
          </button>
        </div>
      )}
      {showHidden && (
        <ul className={styles.items} aria-label="Hidden">
          {hidden.map((name) => (
            <li key={name} className={styles.item}>
              <span className={styles.itemName}>{name}</span>
              <button
                type="button"
                className={styles.button}
                aria-label={`Show ${name}`}
                onClick={() => onSettings({ hidden: hidden.filter((other) => other !== name) })}
              >
                Show
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
};

export default InventoryPanel;
