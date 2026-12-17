# Hidden Input (Developer Notes)

This document explains how the web client notices that the game is asking for a password and what it does about it: the
command input shows dots and gets an eye button, the line is sent without being echoed, kept or heard anywhere else, and
dictation steps aside. It is for whoever next touches `features/hiddenInput/*`, `useGameCommand.ts`, `useGameConnection.ts`,
`CommandInput.tsx` or the shared `SohGate`. The player-facing text is "For players" at the end.

---

## What is it?

The DSL MUD brackets a password prompt with two SOH (`\u0001`) characters: the first opens a **hidden-input span**, the
second closes it. The server already uses the span to keep a password out of its log (`docs/game-server.md`, `LOG_RESPECT_SOH`),
and the client session log uses the same rule (`docs/game/session-logs.md`). This feature uses it a third way, so a player is
not caught out by someone reading over their shoulder:

- While the span is open, the command input **shows dots** instead of what is typed.
- An **eye button** appears beside it and shows the text again (and hides it again). The eye exists only while the span is open.
- The line the player sends goes to the game **byte for byte**, and the terminal shows a row of eight dots, never the text.
- The line is **not** added to the command history, and ArrowUp and ArrowDown do nothing while the span is open.
- `shatteredarchive:command-sent` carries an **empty text** while the span is open, so nothing that listens can see it.
- The command-input **mic** does not start while the span is open.
- When the span ends, the field is **emptied**, so a typed password can never turn into plain text.

It is not a password manager and does not know what a password is: it follows the game's own marks.

The phone app does the same in its Play command field (the phone repository, `docs/features/hidden-input.md`): it reads the same marks from the raw socket text with the parity-checked copy of `SohGate`, masks the field with the secure flag, and sends the line as typed. The phone prints no echo of a sent line and keeps no history, so it needs no dots line.

---

## Where the code is

| Piece | File | Role |
|---|---|---|
| The rule | `utils/utils-global/src/soh-gate.ts` (`SohGate.isOpen`) | the one SOH rule the server, the logger and this tracker share (copied to the phone by `scripts/check-soh-parity.mjs`) |
| The tracker | `apps/game-client/src/features/hiddenInput/hiddenInputState.ts` | one `SohGate`, the open flag, subscribers, the 5-minute timer; `startHiddenInputTracking()`, `isHiddenInputOpen()`, `subscribeHiddenInput()` |
| The hook | `features/hiddenInput/useHiddenInputOpen.ts` | `useSyncExternalStore` over the tracker |
| Started | `apps/game-client/src/main.tsx` | next to `startSessionLog()`, before the first render |
| The send path | `hooks/useGameCommand.ts` | the masked branch of `sendCommand`, the ArrowUp and ArrowDown guards, the history reset, the field emptied when the span ends |
| What others hear | `hooks/useGameConnection.ts` | `sendTelnetData` fires `command-sent` with `''` while the span is open |
| The field | `components/CommandInput.tsx`, `styles/CommandInput.module.scss` | `type`, the eye, the manager-ignore attributes |
| Dictation | `features/plugins/core-plugins/voice-dictation.plugin.ts` | refuses to start for the command input, stops when the span opens, drops what it heard |
| Browser check | `Shattered-AI/tools/browser-test/hidden-input-check.mjs` | the real-browser proof (a mocked game socket on the local stack) |

---

## How it works

### W2 — The client learns that the span is open or closed

```mermaid
sequenceDiagram
    participant G as Game text
    participant T as hiddenInputState
    participant S as SohGate in utils-global
    participant U as Input, send path, dictation
    G->>T: game:remote-server:raw chunk
    T->>S: shouldDrop once per chunk
    T->>S: isOpen
    S-->>T: true after the first SOH chunk
    T-->>U: subscribers told, field masked, eye shown
    G->>T: chunk with the second SOH
    S-->>T: isOpen false
    T-->>U: field cleared, eye removed
    Note over T,S: a timer ends the span after 5 minutes if no chunk arrives
    G->>T: open or close event
    T->>S: endConnection and reset
```

- The tracker listens to three events with keys of its own (`hiddenInput::game:remote-server:raw`, `…:open`, `…:close`). The
  event bus keeps ONE listener per key and a default-key listener replaces any other on the same event, so sharing a key would
  silently silence someone.
- It owns **its own** `SohGate`. The session logger has another and must follow the stream whether or not this tracker runs;
  this one also ends on `open` and `close` events and on a timer, which the logger's gate never sees. Both read the same rule, so
  they agree on where a span begins and ends.
- **One flip per chunk.** A chunk that holds both marks flips once, so it OPENS the span (same rule as the server's log). The
  rule is a toggle per chunk, so the marks are counted per chunk, not per character.
- **The 5-minute end.** The gate only notices an expired span when the next chunk arrives, and an unpaired mark may be followed
  by nothing, so the tracker arms a timer for the maximum (`SOH_MAX_SUPPRESS_MS`) when the span opens, clears it at every flip,
  and closes the span itself when it fires.
- **Per page, not per connection.** The web client has one connection at a time, so the gate is used without a connection id,
  and an `open` or `close` event ends the span. A span left open by a dropped connection never masks the next session.
- Started twice (React StrictMode, hot reload), `startHiddenInputTracking()` returns the first stop and changes nothing, so one
  gate hears each chunk.

### W1 — A typed line is sent

```mermaid
flowchart TD
    A["Enter in the input"] --> S{"is the hidden-input span open?"}
    S -- "no" --> B["unchanged path: stop match, preprocess, queue, alias, echo, history"]
    S -- "yes" --> H1["skip stop match, preprocess, alias, queue and history"]
    H1 --> H2["terminal shows a fixed row of dots, never the text"]
    H1 --> H3["sendRaw sends the line byte for byte"]
    H3 --> H4["sendTelnetData fires command-sent with empty text while the span is open"]
    H1 --> H5["field cleared whatever keep-input-after-send says"]
    K["ArrowUp or ArrowDown"] --> K1["ignored while the span is open"]
```

- The state is read **at Enter**, not when the key was pressed: a line typed before the prompt opened is still masked when
  sent, and a line typed under the mask can never take the normal path.
- The masked branch lives **only in the typed entry** (`useGameCommand.sendCommand`). Buttons, scripts and Autopilot keep
  their paths and are echoed and sent as before; the only thing that changes for them is the empty `command-sent` text.
- The line is sent exactly once, unchanged: no trim, no case change, no alias, no command split (`;`), no prefix (`~`, `&`,
  `#`) and no emergency-stop match, so a password containing any of those arrives intact.
- The dots line does not depend on the length of what was typed, and an empty line shows the same dots.
- A history position left over from before the prompt is reset when the span opens (adjusted while rendering, not in an
  effect), so nothing earlier can be recalled into a masked field.

### W3 — The input field display

```mermaid
stateDiagram-v2
    [*] --> Plain
    Plain --> Masked: span opens
    Masked --> Revealed: eye pressed
    Revealed --> Masked: eye pressed
    Masked --> Plain: span closes and the field is cleared
    Revealed --> Plain: span closes and the field is cleared
```

- It is **one input element** whose `type` is `password` while masked and `text` otherwise. Swapping elements would lose
  focus, caret and value, so only the attribute changes.
- Two browser behaviours were found only in a real browser (jsdom cannot show them): changing `type` and releasing the mouse
  over a button both move the caret to the start. The eye cancels `mousedown` AND `mouseup`, and a layout effect puts the caret
  back after the switch. `hidden-input-check.mjs` presses the eye with a real mouse and asserts the caret.
- What the eye shows is a choice for one prompt only: it starts hidden at every prompt and is stored nowhere.
- The field carries `autocomplete="off"` and the manager-ignore attributes (`data-lpignore`, `data-1p-ignore`, `data-bwignore`,
  `data-form-type="other"`) because it is the game's prompt, not a web login.
- A theme change rebuilds the HUD, so the command bar remounts (its history starts again and the field is empty). The masked
  state survives because it lives in the tracker, not the component.

---

## What it does not do

- It does not hide the game's own text: a prompt that echoes what the player types (a game that does not send the marks) is
  shown as the game shows it.
- A game that sends no SOH marks gets no masking. The marks are the only signal.
- A password revealed with the eye is visible on the screen to anyone looking at it.
- It does not remember the eye between prompts, and it does not offer to save a password.
- Scripts, plugins and anything else that listens to `shatteredarchive:command-sent` get an empty text for a line sent during a
  span, whoever sent it; they cannot tell what was sent, only that something was.

---

## Defaults chosen with the owner

The eye is not remembered; the field is emptied when the span ends; ArrowUp and ArrowDown are off while it is open; dictation is
paused; the input is `type="password"` (not CSS masking), with the manager-ignore attributes. If a browser's password manager
turns out to prompt anyway, the fallback is CSS text masking (`-webkit-text-security`) on a text input, which would need the
owner's decision.

---

## Tests

| What | Where |
|---|---|
| The rule (`isOpen`, shared with the phone) | `utils/utils-global/src/soh-gate.test.ts`, `soh-gate.cases.json` |
| The tracker | `features/hiddenInput/hiddenInputState.test.ts`, `useHiddenInputOpen.test.tsx` |
| The send path | `hooks/useGameCommand.hiddenInput.test.tsx` |
| What other features hear | `hooks/useGameConnection.test.ts` (what other features hear while the game asks for a password) |
| Dictation | `voice-dictation.plugin.test.ts` (while the game asks for a password) |
| The field and the eye | `components/CommandInput.hiddenInput.test.tsx` |
| A real browser | `Shattered-AI/tools/browser-test/hidden-input-check.mjs` against the local dev stack |

---

## For players

When the game asks for your password, the command box turns into a password box: what you type shows as dots, so someone
looking over your shoulder cannot read it. A small **eye** button appears next to the box. Press it to see what you typed
(for example to check a typo), and press it again to hide it. The eye is there only while the game is asking for a password.

When you press Enter, your password goes to the game and the terminal shows a row of dots instead of the password. It is not
kept in your command history, so the Up and Down arrow keys do nothing while the game is asking. If you were using the
microphone, dictation is switched off for the box while the game asks, so a spoken password is never sent to your browser's
speech service. When the game is done asking, the box is emptied.

Your browser's password manager may not offer to save this password, on purpose. If you show the password with the eye, it is
visible on your screen until you hide it.
