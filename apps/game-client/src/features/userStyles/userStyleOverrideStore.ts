// apps/game-client/src/features/userStyles/userStyleOverrideStore.ts

const KEY_APPLIED = 'shatteredarchive.userStyleOverrides.appliedCss.v1';
const STYLE_TAG_ID = 'shatteredarchive-user-style-overrides';

export function getAppliedCss(): string {
  try {
    return localStorage.getItem(KEY_APPLIED) ?? '';
  } catch {
    return '';
  }
}

export function setAppliedCss(css: string): void {
  try {
    localStorage.setItem(KEY_APPLIED, css ?? '');
  } catch {
    // ignore
  }
  applyCssToDom(css ?? '');
}

export function applyCssToDom(css: string): void {
  const safeCss = css ?? '';

  // If this can ever run before <head> exists, you can optionally queue it.
  const head = document.head || document.getElementsByTagName('head')[0];
  if (!head) return;

  let el = document.getElementById(STYLE_TAG_ID);

  // If something else stole the id, remove it and recreate properly.
  if (el && el.tagName.toLowerCase() !== 'style') {
    el.parentElement?.removeChild(el);
    el = null;
  }

  const styleEl = (el as HTMLStyleElement) ?? document.createElement('style');
  styleEl.id = STYLE_TAG_ID;

  // Set CSS first
  styleEl.textContent = safeCss;

  // Then ensure it's LAST in <head> so it wins the cascade.
  // appendChild() will move it if it already exists.
  head.appendChild(styleEl);
}

// ------------------------------------------------------------
// The old high contrast block (removed by the migration; High Contrast is a theme now)
// ------------------------------------------------------------

const HC_BEGIN = '/* SA:HIGH_CONTRAST_BEGIN */';
const HC_END = '/* SA:HIGH_CONTRAST_END */';

function stripHighContrastBlock(css: string): string {
  const raw = css ?? '';
  const start = raw.indexOf(HC_BEGIN);
  const end = raw.indexOf(HC_END);
  if (start === -1 || end === -1 || end < start) return raw;
  const before = raw.slice(0, start).trimEnd();
  const after = raw.slice(end + HC_END.length).trimStart();
  return [before, after].filter(Boolean).join('\n\n');
}

/**
 * Removes the block the old "Prefer high contrast UI" checkbox injected (green text on everything), leaving the rest of the player's CSS as it
 * is. High Contrast is a theme now; this only runs from the one-time migration (highContrastMigration.ts). Returns true when a block was there.
 */
export function removeHighContrastBlock(): boolean {
  const current = getAppliedCss();
  const next = stripHighContrastBlock(current);
  if (next === current) return false;
  setAppliedCss(next);
  return true;
}
