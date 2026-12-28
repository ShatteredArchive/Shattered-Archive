// apps/game-client/src/components/gamePanels/panelFocus.ts
//
// Panels sit beside the game: the keyboard stays with the command input unless the player is using a panel's own field.
import type React from 'react';

const FORM_CONTROLS = 'input, select, textarea, option, label';

/** A press that is not on a form control keeps the focus where it is (the command input). */
export function keepGameFocus(event: React.MouseEvent<HTMLElement>): void {
  const target = event.target as HTMLElement;
  if (target.closest(FORM_CONTROLS)) return;
  // a press on an element's own scrollbar keeps its default, or the scrollbar cannot be dragged
  const { offsetX, offsetY } = event.nativeEvent;
  if (target.clientWidth > 0 && (offsetX > target.clientWidth || offsetY > target.clientHeight)) return;
  event.preventDefault();
}

/** Once a choice is made with a select or a tick box, or typed text is submitted, the keyboard goes back to the game. */
export function returnGameFocus(event: React.FormEvent<HTMLElement>): void {
  const target = event.target as HTMLInputElement;
  if (target.ownerDocument !== document) return;
  if (target.tagName === 'SELECT' || target.tagName === 'FORM' || target.type === 'checkbox' || target.type === 'radio') {
    document.getElementById('game-command-input')?.focus();
  }
}
