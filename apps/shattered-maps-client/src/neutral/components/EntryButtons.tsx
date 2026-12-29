import { useState } from 'react';
import { setTypedLinkState } from '../create';
import { entryKey, removeEntry, type Removal } from '../remove';
import { useService, type ServiceCtx } from '../service/serviceState';
import { useNeutral } from '../state';
import styles from '../../styles/RoomPanel.module.scss';

/**
 * The buttons that change one entry of the shared map: delete what this account added, switch a portal off or on. They show only where the
 * server says the account may (it decides again at Save), so nothing here appears in the browser-only Mapper.
 */

const today = (): string => new Date().toISOString().slice(0, 10);

/** `label` names the entry in the buttons, e.g. `room The Mill`. */
export function DeleteEntry({ entry, label }: { entry: Removal; label: string }) {
  const service = useService();
  return service && service.who.can.delete ? <ConfirmDelete service={service} entry={entry} label={label} /> : null;
}

function ConfirmDelete({ service, entry, label }: { service: ServiceCtx; entry: Removal; label: string }) {
  const { state, dispatch } = useNeutral();
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (state.view !== 'audited' || !service.mine.has(entryKey(entry))) return null;

  const remove = (): void => {
    const result = removeEntry(state.audited, entry, service.mine, today());
    setAsking(false);
    if (!result.ok) {
      setProblem(result.reason);
      return;
    }
    dispatch({ type: 'remove-entry', map: result.map, text: `Deleted the ${label}. It leaves the shared map once you Save to server.` });
  };

  return (
    <span className={styles.entryButtons}>
      {asking ? (
        <>
          <span>Delete the {label}?</span>
          <button type="button" onClick={remove}>
            Yes, delete
          </button>
          <button type="button" onClick={() => setAsking(false)}>
            Keep it
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => {
            setProblem(null);
            setAsking(true);
          }}
        >
          Delete {label}
        </button>
      )}
      {problem !== null && (
        <span role="alert" className={styles.conflict}>
          {problem}
        </span>
      )}
    </span>
  );
}

export function PortalSwitch({ id, command, on }: { id: string; command: string; on: boolean }) {
  const service = useService();
  return service && service.who.can.edit ? <Switch id={id} command={command} on={on} /> : null;
}

function Switch({ id, command, on }: { id: string; command: string; on: boolean }) {
  const { state, dispatch } = useNeutral();
  if (state.view !== 'audited') return null;
  const change = (): void => {
    const result = setTypedLinkState(state.audited, id, !on, { at: today() });
    if (!result.ok) return dispatch({ type: 'notice', notice: { tone: 'error', text: result.reason } });
    dispatch({ type: 'portal-state', map: result.map, text: `Switched ${on ? 'off' : 'on'} “${command}”. Routes use the change once it is saved and published.` });
  };
  return (
    <button type="button" className={styles.goto} onClick={change}>
      Switch {on ? 'off' : 'on'} {command}
    </button>
  );
}
