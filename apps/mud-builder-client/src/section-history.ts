import { useEffect, useRef } from 'react';

/**
 * AI-ANNOTATION
 * @ai-summary Gives the Builder's tabs a browser history: one entry per section change, and the browser's Back and Forward
 *   buttons move between them. The app is one page with a section in React state, so without this Back leaves the Builder.
 * @ai-public SECTION_STATE_KEY, sectionOfState, useSectionHistory
 * @ai-notes A popstate whose state is not one of ours (another library, a hash change) is ignored (E18). `canLeave` can refuse
 *   a move (staged work on the Map): the entry the browser just went back to is replaced by a new one for the section we are
 *   still on, so the history keeps matching the screen (E17). Selecting the tab already shown adds no entry.
 */

export const SECTION_STATE_KEY = 'mbSection';

/** The section a history state names, or null when the state is not ours or names a section this build does not have. */
export function sectionOfState<S extends string>(state: unknown, known: readonly S[]): S | null {
  if (typeof state !== 'object' || state === null) return null;
  const value = (state as Record<string, unknown>)[SECTION_STATE_KEY];
  return known.find((s) => s === value) ?? null;
}

export function useSectionHistory<S extends string>({
  section,
  known,
  go,
  canLeave,
}: {
  section: S;
  known: readonly S[];
  /** Shows a section the browser moved to. */
  go: (to: S) => void;
  /** Asked before the browser's Back or Forward leaves `from`; false keeps the builder where they are. */
  canLeave: (from: S, to: S) => boolean;
}): void {
  const current = useRef(section);
  const first = useRef(true);
  const latest = useRef({ go, canLeave, known });

  useEffect(() => {
    latest.current = { go, canLeave, known };
    current.current = section;
  });

  useEffect(() => {
    const state = { [SECTION_STATE_KEY]: section };
    if (first.current) {
      first.current = false;
      window.history.replaceState(state, '');
    } else if (sectionOfState(window.history.state, latest.current.known) !== section) {
      window.history.pushState(state, '');
    }
  }, [section]);

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const { go: show, canLeave: allowed, known: sections } = latest.current;
      const to = sectionOfState(e.state, sections);
      if (to === null || to === current.current) return;
      if (!allowed(current.current, to)) {
        window.history.pushState({ [SECTION_STATE_KEY]: current.current }, '');
        return;
      }
      show(to);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
}
