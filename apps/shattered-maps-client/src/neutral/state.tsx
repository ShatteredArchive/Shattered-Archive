import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type Dispatch, type ReactNode } from 'react';
import { loadArranged, loadAudited, saveArranged, saveAudited } from './persist';
import { guardReason } from './service/permissions';
import type { WhoAmI } from './service/serviceClient';
import { initialState, neutralReducer, type NeutralAction, type NeutralState, type NoticeState } from './store';

/**
 * Provider and hook for the neutral viewer's state (the reducer is in store.ts). The audited file and the review log are kept in the browser,
 * except on the editor host (`who` given): there the shared map lives on the server, the browser copy is not touched, and an action the
 * account is known not to be allowed is turned into a notice saying why (the server still decides every save).
 */

const bad = (text: string): NoticeState => ({ tone: 'error', text });

interface Ctx {
  state: NeutralState;
  dispatch: Dispatch<NeutralAction>;
}

const NeutralContext = createContext<Ctx | null>(null);

export function NeutralProvider({ children, initial, who }: { children: ReactNode; initial?: NeutralState; who?: WhoAmI }) {
  const [state, rawDispatch] = useReducer(neutralReducer, initial, (given) => {
    if (given) return given;
    const stored = loadAudited();
    return initialState(stored.audited, stored.log, loadArranged());
  });
  // the account only changes on a sign-in or sign-out, so the guard may be rebuilt then
  const dispatch = useCallback<Dispatch<NeutralAction>>(
    (action) => {
      const reason = who ? guardReason(who, action) : null;
      rawDispatch(reason === null ? action : { type: 'notice', notice: bad(reason) });
    },
    [who],
  );
  const shared = who !== undefined;
  const first = useRef(true);
  useEffect(() => {
    // the first run only mirrors what was just read; later runs are the curator's changes
    if (shared) return;
    if (first.current) {
      first.current = false;
      return;
    }
    if (!saveAudited(state.audited, state.log)) dispatch({ type: 'notice', notice: bad('The browser would not keep the audited file (storage is full or unavailable). Download it now so the work is not lost.') });
  }, [shared, dispatch, state.audited, state.log]);
  const firstArranged = useRef(true);
  useEffect(() => {
    if (shared) return;
    if (firstArranged.current) {
      firstArranged.current = false;
      return;
    }
    if (!saveArranged(state.arranged)) dispatch({ type: 'notice', notice: bad('The browser would not keep where the seed had things, so "put it back" will not survive a reload.') });
  }, [shared, dispatch, state.arranged]);
  const value = useMemo(() => ({ state, dispatch }), [state, dispatch]);
  return <NeutralContext.Provider value={value}>{children}</NeutralContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components -- the hook lives beside its provider, as in the classic editor's store
export function useNeutral(): Ctx {
  const ctx = useContext(NeutralContext);
  if (!ctx) throw new Error('useNeutral must be used inside <NeutralProvider>');
  return ctx;
}
