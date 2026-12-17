---
topic: masked or secret text fields in a client: password prompts, reveal controls, and the other places a typed secret goes
prefix: HIDIN
applies-when: a text field masks what is typed (password, hidden-input span, SOH gate), an eye or show toggle, the command input while the game hides its echo, a typed line that must not be kept, echoed or recalled
---

### HIDIN-01 Masking the field leaves the other places the secret goes
- Applies when: a client masks a field because what is typed is a secret (a password the game asked for).
- Edge case: the field shows dots, but the typed line still goes to the terminal echo, the command history (and comes back with the arrow keys), the alias and command-split path (a `;` in the secret becomes two commands), events other features hear (`command-sent`), the "keep input after send" setting, voice dictation, and it stays in the field when the mask ends.
- Required behaviour: every place the typed text goes is listed, and each one either never receives the secret or receives a fixed placeholder that does not show its length. Text typed under the mask is cleared from the field when the mask ends unsent.
- Verify: one test per place (echo, history and ArrowUp, alias/split with a `;` in the line, the event payload, keep-input-after-send, dictation, mask ending with text in the field), each asserting the secret text appears nowhere in what that place received.
- Origin: 2026-12-15_mask-password-input-during-soh-gate

### HIDIN-02 The reveal control changes the field it reveals
- Applies when: an eye or show toggle switches a field between masked and plain.
- Edge case: pressing the toggle takes focus from the field, moves the caret, or clears the text (a platform that clears a secure field when the secure flag changes); the choice to reveal stays on for the next secret; the toggle cannot be reached or understood without a pointer.
- Required behaviour: focus, caret position and text survive the toggle; the reveal choice resets to masked each time a new secret field starts; the toggle is reachable by keyboard, is a button with a label that states what it will do and whether the text is shown, and exists only while the field is masked.
- Verify: a test that types, toggles and asserts the same value and the field still focused with the caret where it was; a test that a second secret starts masked after the first was revealed; an accessible-name check on both states; a real-browser or emulator check that the first press does not blur the field.
- Origin: 2026-12-15_mask-password-input-during-soh-gate

### HIDIN-03 A button beside a text input moves the input's caret on a real press
- Applies when: a button sits beside a text input, or a control changes the type of a focused input (an eye that switches a field between password and text).
- Edge case: in a real browser, changing an input's `type` moves the caret to the start, and releasing the mouse over a button moves it again, so cancelling only `mousedown` is not enough. A synthetic `click` shows neither fault.
- Required behaviour: the button cancels `mouseup` as well as `mousedown`, and the caret position saved on click is restored after the type change, so the player keeps typing where they were.
- Verify: a real mouse press (move, down, up) in a real browser that asserts the caret position before and after; a unit test that the button's `mouseup` is default-prevented and that the saved caret is restored; do not rely on a synthetic click.
- Origin: 2026-12-15_mask-password-input-during-soh-gate
