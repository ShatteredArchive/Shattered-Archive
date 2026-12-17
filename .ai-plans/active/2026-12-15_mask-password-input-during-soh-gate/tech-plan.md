# Tech plan: Mask what the player types while the game's hidden-input (SOH) span is open, with an eye to reveal it

Item: item.md · Scope: scope.md · Planned against: feature/Autopilot-and-more @ 31d5545d (ShatteredArchive), @ 3b1b5ca (shatteredarchive-mobile) · Date: 2026-12-15
Standards: docs/standards/typescript.md (formatting and lint, naming and layout, types, errors, async and state, testing; mobile section), docs/standards/scss.md (formatting, naming and layout, colours that follow a theme) · Data classification: restricted (the work handles a typed password; this document holds no values)
Edge-case catalog: hidden-input-fields (new), client-session-recording, shared-event-bus, connection-lifecycle, react-component-tests, automation-run-loops, command-templates, theming-dark-mode, test-environments, web-to-app-port, shared-workspace-packages, mobile-screen-insets, game-data-privacy, privacy-compliance, persisted-settings-and-defaults, pointer-interaction, log-tailing · Classifiers added (user-approved 2026-12-15): HIDIN-01, HIDIN-02

## Goal

While the game has opened a hidden-input span (its two SOH characters around a password prompt), the command input on the web client shows what the player types as dots, an eye button next to it reveals the text and hides it again, and the eye exists only while the span is open. A line sent during the span reaches the game byte for byte and appears nowhere else on the player's screen: not as an echo (a row of dots is shown instead), not in the command history, not in the payload other features hear. When the span ends the field returns to normal and any text still in it is cleared. After the owner signs off the web part, the phone app gets the same behaviour.

Decisions that bind this plan (owner answers recorded in scope.md): web first, then the phone; a line typed under the mask is never added to the command history; this item is built after the session logger item and reuses the shared `SohGate` that item creates in `utils-global`; the terminal shows a fixed-length row of dots after Enter and no typed text; the mask follows the shared gate's rule of one flip per game chunk, the same as the logger. Defaults chosen by this plan and flagged for the owner's review: the eye choice is never remembered (every span starts masked); text still in the field when the span ends is cleared; the arrow keys do nothing while the span is open; voice dictation is paused while the span is open; the mask uses the browser's `type="password"` on the same input element.

## Out of scope

- Hiding the password from the game's own output or the server logs (the server's gate already does that).
- Detecting a password prompt by its words; only the game's SOH marks open the span.
- Storing, autofilling or managing passwords; the account sign-in forms.
- A setting to turn the mask off (none was asked for).
- Changing how ordinary commands are split, prefixed or aliased.
- Any other client than the web client and the phone app.

## Workflows (before and after)

### W1 — A typed line is sent     changed by: Phases 3, 4, 6
Before  (`hooks/useGameCommand.ts:87` `sendCommand`; echo at `hooks/useGameConnection.ts:166-175`; history at `useGameCommand.ts:133-140`)
```mermaid
flowchart TD
    A["Enter in the input (useGameCommand.ts:153)"] --> B["emergency stop match, then preprocessOutgoingCommand (:94-104)"]
    B --> C["lines queued, each runs executeAlias (:77-81)"]
    C --> D["send-command event (userScriptRuntime.ts:364)"]
    D --> E["bridge writes the line to the terminal as > text (useGameConnection.ts:171)"]
    E --> F["sendTelnetData writes the socket and fires command-sent with the text (:156)"]
    B --> G["original text added to history, up to 500 (:133-140)"]
    G --> H["ArrowUp brings it back into the field (:159-167)"]
```
After  (new or changed steps marked)
```mermaid
flowchart TD
    A["Enter in the input"] --> S{"CHANGED is the hidden-input span open?"}
    S -- "no" --> B["unchanged path: stop match, preprocess, queue, alias, echo, history"]
    S -- "yes" --> H1["NEW skip stop match, preprocess, alias, queue and history"]
    H1 --> H2["NEW terminal shows a fixed row of dots, never the text"]
    H1 --> H3["NEW sendRaw sends the line byte for byte"]
    H3 --> H4["CHANGED sendTelnetData fires command-sent with empty text while the span is open"]
    H1 --> H5["NEW field cleared whatever keep-input-after-send says"]
    K["ArrowUp or ArrowDown"] --> K1["NEW ignored while the span is open"]
```

### W2 — The client learns that the span is open or closed     changed by: Phases 1, 2, 4, 6
Before  (`hooks/useGameConnection.ts:76-82` emits `game:remote-server:raw`; no client code reads SOH except the speech-text strip at `features/plugins/core-plugins/speech-text.ts:44-46`)
```mermaid
flowchart TD
    A["Socket message (useGameConnection.ts:232)"] --> B["emitServerRaw (:76)"]
    B --> C["terminal and scripts only"]
    C --> D["Nobody tracks the SOH span on the client"]
```
After
```mermaid
sequenceDiagram
    participant G as Game text
    participant T as hiddenInputState NEW
    participant S as SohGate in utils-global
    participant U as Input, send path, dictation
    G->>T: game:remote-server:raw chunk
    T->>S: shouldDrop once per chunk
    T->>S: isOpen NEW
    S-->>T: true after the first SOH chunk
    T-->>U: subscribers told, field masked, eye shown
    G->>T: chunk with the second SOH
    S-->>T: isOpen false
    T-->>U: field cleared, eye removed
    Note over T,S: a timer ends the span after 5 minutes if no chunk arrives
    G->>T: open or close event
    T->>S: endConnection and reset
```

### W3 — The input field display     changed by: Phase 4, 6
Before  (`components/CommandInput.tsx:95-112` always a text input)
```mermaid
stateDiagram-v2
    [*] --> Plain
    Plain --> Plain: typing shows the text
```
After
```mermaid
stateDiagram-v2
    [*] --> Plain
    Plain --> Masked: span opens
    Masked --> Revealed: eye pressed
    Revealed --> Masked: eye pressed
    Masked --> Plain: span closes and the field is cleared
    Revealed --> Plain: span closes and the field is cleared
```

## Standards applied

- **TypeScript** (`docs/standards/typescript.md`): new modules are camelCase under `features/hiddenInput/` with co-located tests; unknown payloads narrowed from `unknown`, no new `any`; no logging of typed text or payloads, and no `console` call carries a line the player typed; every subscription returns its unsubscribe, and a test proves nothing fires after stop (Async and state); timers and the clock are injected. Phone: kebab-case modules and `__tests__/*-test.ts(x)`; run state belongs to app-lifetime objects, not a screen (the span state lives in a module the connection manager feeds).
- **SCSS** (`docs/standards/scss.md`): the eye button style goes into the existing `styles/CommandInput.module.scss` (one module per component), colours as `var(--sa-ui-<token>, <literal>)` with the literal as fallback, no theme names, a visible focus state.
- **Undecided categories**: none needed.
- **Repo-wide**: pnpm via Corepack, `--frozen-lockfile`; no new third-party dependency.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `utils/utils-global/src/soh-gate.ts` | new from the logger plan | `class SohGate` | add `isOpen(connectionId?): boolean`: applies the same 5-minute heal as `shouldDrop`, never changes state other than that heal; read-only otherwise | 1 |
| `utils/utils-global/src/soh-gate.test.ts`, `soh-gate.cases.json` | new from the logger plan | `describe('SohGate')` | add `isOpen` cases to the shared cases file (open after the first SOH, closed after the second, heal after 5 minutes, per connection, `endConnection`) | 1 |
| `apps/game-client/src/features/hiddenInput/hiddenInputState.ts` | new | `startHiddenInputTracking`, `isHiddenInputOpen`, `subscribeHiddenInput` | owns ONE `SohGate` fed once per raw chunk; keeps the open flag, a 5-minute timer, and resets on open and close events; idempotent start returning one stop | 2 |
| `.../hiddenInput/hiddenInputState.test.ts` | new | `describe('hiddenInputState')` | see Phase 2 | 2 |
| `.../hiddenInput/useHiddenInputOpen.ts` | new | `useHiddenInputOpen` | `useSyncExternalStore` over the state | 2 |
| `apps/game-client/src/hooks/useGameConnection.ts` | 146-160 | `DispatchEvent('shatteredarchive:command-sent', { text: data });` | text is `''` while `isHiddenInputOpen()` | 3 |
| `apps/game-client/src/hooks/useGameCommand.ts` | 87-149 | `const sendCommand = useCallback(() => {` / `if (!isConnected) return;` | a branch for the open span right after the connection check: send with `sendRaw`, write the dots, clear the field, touch nothing else | 3 |
| `apps/game-client/src/hooks/useGameCommand.ts` | 151-195 | `if (e.key === 'ArrowUp')` | ignore ArrowUp and ArrowDown while the span is open; reset `historyIndex` when it opens | 3 |
| `apps/game-client/src/features/plugins/core-plugins/voice-dictation.plugin.ts` | 271-275, 293-310 | `rec.onend = () => {`, `const startRecognition` | refuse to start for the command input and drop a result for it while the span is open, with a visible message | 3 |
| `apps/game-client/src/components/CommandInput.tsx` | 95-112 | `<input … id="game-command-input" … type="text"` | `type` is `password` while masked and not revealed; `autoComplete`, ignore-manager attributes; eye button after the input; clear the field when the span closes | 4 |
| `apps/game-client/src/styles/CommandInput.module.scss` | 19-45 (`.commandInput`), 70 (`.micButton`) | `.commandInput`, `.micButton` | `.revealButton` with rest, hover, focus-visible, active, and pressed styles from tokens | 4 |
| `apps/game-client/src/main.tsx` | 38-39 | `void connectionIdMigrationReady.then(() => {` | call `startHiddenInputTracking()` before render (after `startSessionLog()` when that exists) | 4 |
| new tests | new | see phases | `hiddenInputState.test.ts`, `useGameCommand.hiddenInput.test.tsx`, `CommandInput.hiddenInput.test.tsx`, cases added to `useGameConnection.test.ts` and `voice-dictation.plugin.test.ts` | 2, 3, 4 |
| `docs/game/hidden-input.md` | new | — | developer doc with a "For players" section | 5 |
| `docs/game-client.md` | 187, 418 | `With no open socket, shatteredarchive:send-command`, `### shatteredarchive:send-command` | one sentence each: during the span a typed line is sent without the echo, and `command-sent` carries empty text | 5 |
| `docs/game/voice-dictation.md` | 36 | `Command-input mic` | dictation is paused while the game asks for a password | 5 |
| `docs/game-server.md` | 157-161 | `When LOG_RESPECT_SOH is true` | one line: the clients use the same rule to mask the input | 5 |
| `docs/game/emergency-stop.md`, `docs/copilot/client.md`, `docs/game/autopilot.md`, `docs/architecture/Emitted Events.md`, `docs/context.md`, `docs/game/simulacrum-admin.md`, the two `docs/superpowers` files | — | doc-impact hits | each read in Phase 5 and either updated or recorded `checked, still accurate: <reason>` | 5 |
| `apps/game-client/src/features/hiddenInput/.ai-context`, `components/.annotated`, `hooks/.annotated`, `features/plugins/core-plugins/.annotated`, `styles` index, `utils/utils-global/src/.ai-context` | whole | — | index entries (context the code cannot tell) | 1, 2, 4, 5 |
| `shatteredarchive-mobile/dsl-client/features/connection/hidden-input-state.ts` | new | `startHiddenInputTracking` | the phone's tracker over the parity-checked copy of the gate | 6 |
| `dsl-client/features/connection/connection-manager.ts` | 249-295, 322-336, 345-372, 392-401 | `case 'line':`, `sendUserInput`, `sendTypedInput`, `private noteSent` | feed the tracker; a hidden-line send path; `noteSent` redacts while the span is open | 6 |
| `dsl-client/components/AnsiViewer.tsx` | 173-177, 270-292, 336-371 | `subscribeDictatedText`, `handleSend`, `<TextInput` | masked field and eye, dictation paused, field cleared when the span ends | 6 |
| `dsl-client/components/PlayContainer.tsx` | 187-195 | `handleTypedCommand` | route a line to the hidden path while the span is open | 6 |
| mobile docs: `docs/features/` entry, `docs/reference/mobile.md`, folder indexes | new / whole | — | phone docs | 7 |

## Edge cases

Catalog rows (every classifier of every picked file is a row or listed as not applicable).

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| C1 | HIDIN-01 | the typed line goes to the terminal echo | while the span is open the terminal gets one line of 8 dots and never the text; the dots do not depend on the length of what was typed, and an empty line shows the same dots | Phase 3 test: type three different lengths and an empty line, assert every `write-terminal` payload equals the one dots line and contains no typed character |
| C2 | HIDIN-01 | the command history | a line sent under the mask is not added; ArrowUp and ArrowDown do nothing while the span is open and bring back no earlier line; history after the span is what it was before | Phase 3 tests: history before and after, ArrowUp during the span leaves the field empty |
| C3 | HIDIN-01 | the alias, split and prefix path | the line goes out in one `sendRaw` call, unchanged, whatever it contains: the split character, the clear-stack, repeat and speedwalk prefixes, the emergency-stop key, an alias word | Phase 3 test per character class, asserting the single call and the exact string, and that `executeAlias` and the emergency stop were not called |
| C4 | HIDIN-01 | what other features hear | `shatteredarchive:command-sent` carries empty text while the span is open, for every sender, and its normal text afterwards | Phase 3 test in `useGameConnection.test.ts` for both |
| C5 | HIDIN-01 | keep input after send | the accessibility setting does not keep or select the line while the span is open | Phase 3 test with the setting on |
| C6 | HIDIN-01 | voice dictation | the command-input mic does not start while the span is open and a result that arrives after it opened is dropped; both say why in the terminal's usual plugin message | Phase 3 plugin tests |
| C7 | HIDIN-01 | text left in the field when the mask ends | the field is cleared at the moment the span closes (second SOH, 5-minute heal, disconnect, reconnect), so typed text never turns into plain text | Phase 4 test per ending |
| C8 | HIDIN-02 | the eye button takes focus | pressing it keeps focus and the caret in the input: `onMouseDown` prevents the default (the pattern at `CommandInput.tsx:119`), and the same element stays mounted | Phase 4 test (value, focus, `selectionStart` equal before and after) and the Playwright step |
| C9 | HIDIN-02 | the reveal choice | resets to masked each time the span opens and when it closes; never stored | Phase 4 test: reveal, close, open again, assert masked; storage untouched |
| C10 | HIDIN-02 | keyboard and screen reader | the eye is a `button` with a name that says what it does and `aria-pressed`, reachable by Tab, and exists only while the span is open | Phase 4 test by role and name in both states, and absent when closed |
| C11 | CLOGREC-01 | the span rule | one shared `SohGate` implementation, applied to the raw output only; marker chunks never open it twice; the 5-minute heal; reset at the connection's end | Phase 1 and 2 tests |
| C12 | EVENTBUS-01 | the tracker listens to events the app already listens to | listener keys `hiddenInput::game:remote-server:raw`, `…:open`, `…:close`; the app's default-key listeners still receive each event | Phase 2 test: a default-key listener before and after still hears the event; stopping leaves it working |
| C13 | EVENTBUS-02 | one event feeding a stateful tracker | exactly one tracker instance; `startHiddenInputTracking()` called twice (StrictMode, hot reload) still flips the state once per chunk | Phase 2 test |
| C14 | CONNLIFE-01 | duplicate and late closes (`cleanupSocket` and `emitServerClose` both fire for one drop, `useGameConnection.ts:102-140`) | a second close changes nothing and notifies once | Phase 2 test |
| C15 | CONNLIFE-02 | the open flag and the gate state are learned during a session | both reset at every open and close; a span left open by a dropped connection never masks the next session | Phase 2 test: open the span, close, open, assert not masked |
| C16 | CMDTPL-02 | a line the app sends on the player's behalf must not be rewritten | the hidden line goes through `sendRaw` byte for byte, one send, no trim, no case change | Phase 3 test (C3) |
| C17 | RUNLOOP-08 | typed-only handling | the hidden branch lives only in the typed-input entry (`useGameCommand.sendCommand`); buttons, scripts and automation keep their paths, and none of them is affected except through the `command-sent` redaction (C4) | Phase 3 test: `shatteredarchive:send-command` during the span still echoes and sends as before |
| C18 | RTEST-01 | the masked and revealed states | asserted through the input's `type` attribute, the button's role, name and `aria-pressed`, never a CSS-module class | Phase 4 tests |
| C19 | RTEST-02 | `CommandInput` tests mock the runtime singleton | spies reached through a handle object, as the neighbouring `CommandInput.assist.test.tsx` mock is extended | Phase 4 tests |
| C20 | TH-02 | a native control in a themed surface | the password input and the eye follow the theme (`color-scheme`, the existing `.commandInput` tokens) | Phase 4 screenshot per theme in the audit |
| C21 | TH-03 | every interactive state of the eye | rest, hover, focus-visible, active, pressed (revealed) and disabled (not connected) styled for each theme; text and icon meet AA | Phase 4 computed-style test and screenshots |
| C22 | TH-04 | placeholder, selection, caret and autofill | legible while masked; the browser's own autofill suggestion list is looked at in the real browser and noted as run or not run | Phase 4 screenshot with a focused empty masked input |
| C23 | TH-05 | a theme change while the field is masked | updates with no reload | Phase 4 Playwright step |
| C24 | TH-09 | a changed surface must be on the audit list | the main command bar with the span open is checked by `theme-check.mjs` or a named script, and the result recorded | Phase 4 |
| C25 | TH-10 | text and its fill | the eye's icon colour and its fill come from tokens together | Phase 4 stylesheet search |
| C26 | WSPKG-01 | the browser consumes `utils-global` | the Vite bundle of the game client contains the gate; the same proof the logger plan records | Phase 2 |
| C27 | TESTENV-01 | the browser check opens the client | local dev stack only, origins printed and refused otherwise | Phase 4 script header |
| C28 | TESTENV-03 | the check needs a game connection | a mocked `/ws/game` (Playwright `routeWebSocket`) that sends the SOH marks and records what the client sent; never the production game; the host and port the page uses are read back first | Phase 4 script |
| C29 | PRIVNAME-01 | fixtures, docs and screenshots | the fake password is a visible placeholder word that is not a real password, no character names, no account names | Phase 5 scan |
| C30 | PORT-01 | the phone listens to the same signal | the table lists each web event the tracker uses and its phone producer | Phase 6 |
| C31 | PORT-04 | the gate is a parity-checked copy on the phone | `isOpen` is in the shared cases file and runs in both repositories; the parity check fails when the copies differ | Phase 1 (cases), Phase 6 (run) |
| C32 | TESTENV-04 | the phone needs an on-screen keyboard and a hardware keyboard to show both input kinds | the emulator's capability is confirmed first; a state it cannot show is recorded as not run with an owner | Phase 7 |
| C33 | INSET-03 | in landscape the Android keyboard hides what typing should show | the eye sits inside the existing input row and the check is made in landscape | Phase 7 |

Plan-specific cases (classifier `-`):

| Id | Condition | Required behaviour | Covered by |
|---|---|---|---|
| E1 | the span never closes (an unpaired SOH, a lost closing mark) | the tracker's own timer ends it after 5 minutes without waiting for another chunk, and the field is cleared | Phase 2 test with fake timers; Phase 4 test |
| E2 | the player has typed ordinary text before the span opens | it is shown masked from that moment, and cleared when the span closes (C7) | Phase 4 test |
| E3 | Enter while not connected | nothing is sent, nothing is cleared, the mask stays (the existing `if (!isConnected) return` comes first) | Phase 3 test |
| E4 | Enter on an empty field during the span | a blank line is sent as a bare Enter, the dots line is shown | Phase 3 test |
| E5 | the password holds `;`, `~`, `&`, `#`, a space at either end or an alias word | sent exactly once, unchanged (C3) | Phase 3 tests |
| E6 | the span opens or closes while a line is being typed | the next keystroke already sees the new state; no line typed under the mask can be sent through the normal path, because the state is read at Enter | Phase 3 test: flip the state between two keystrokes and Enter |
| E7 | an automation or script sends during the span | its line is sent and echoed as before; only the `command-sent` text is empty (C4, C17) | Phase 3 test |
| E8 | the password manager of the browser offers or saves a password for a field of `type="password"` | `autoComplete="off"` and the manager-ignore attributes are set; a real-browser look is recorded; if a prompt appears the fallback is CSS text masking (`-webkit-text-security`) on a text input, decided with the owner | Phase 4 (browser check) |
| E9 | switching `type` re-mounts the input | it must not: the element, focus, caret and value survive (C8) | Phase 4 test |
| E10 | several tabs | each tab has its own socket and tracker; nothing is shared | none needed: no shared state (documented) |
| E11 | the field is `disabled` while not connected | the eye disappears with the span at disconnect (C15) and no stale eye remains | Phase 4 test |
| E12 | `shatteredarchive:user-typing` fires while masked | it carries only a time, so it is unchanged | Phase 3 test asserts the payload has no text |
| E13 | the phone's hardware-keyboard mode sets `keyboardType='visible-password'` | while masked the field uses the secure flag and a keyboard type that does not undo it; the field is remounted on the change (the existing comment in `AnsiViewer.tsx:338-340`) | Phase 6 test and Phase 7 emulator check |
| E14 | the phone's secure flag clears the text when it flips (a platform behaviour) | the eye does not flip the flag on the live field in a way that clears the text, or the text is restored and the caret kept; the behaviour is looked at on the emulator before the plan is called done | Phase 6 test and Phase 7 check |
| E15 | the game sends the marks inside one chunk (owner decision: same rule as the logger) | the span follows the gate (one flip); the eye reveals the text; recorded in the developer doc as a known rule | Phase 1 and 2 tests (a chunk with two marks) |

Classifiers not applicable (reasons):

- CLOGREC-02, CLOGREC-03: nothing is recorded or buffered by this work.
- CONNLIFE-03, CONNLIFE-04: no per-connection store is switched and no character state is read.
- RUNLOOP-01 to -07, -09 to -14: no timer-driven run loop, retry, buff, fight or sender of commands is added; the only timer is the tracker's 5-minute end (E1).
- CMDTPL-01, CMDTPL-03: no template is expanded and no reply to a sent command is interpreted.
- POINTER-01 to -04: no pan, zoom or drag surface; the eye is a plain button.
- PORT-02, PORT-03, PORT-05: nothing is stored, no identity is cached, no web change is carried as a patch.
- PRIVACY-01 to -03: nothing new is collected, stored or sent; no dependency is added (checked again in Phase 5 and 7).
- SETTINGS-01 to -09 (persisted-settings-and-defaults): nothing is persisted by design (the reveal choice and the span state live in memory).
- LOGTAIL-01 to -03: nothing tails a log.
- TH-01 (no new scrolling area), TH-06, TH-07, TH-08 (no overlay or tint), TH-11, TH-12: no new token layer, no recolouring, no island, no theme editor.
- INSET-01, INSET-02: no edge control or rail.
- WSPKG-01 beyond C26: the package format and Docker order are the logger plan's Phase 1 and are re-checked, not redone.

## Verification toolbox

Web (from `C:/Projects/ShatteredArchive`; the user runs pnpm in PowerShell, so verify there too):
- Tests, filtered output: `pnpm --filter @shatteredarchive/utils-global test 2>&1 | grep -E "Tests:|Test Suites:|FAIL|✕"` and the same for `@shatteredarchive/game-client` and `@shatteredarchive/services-server` (each script runs `--runInBand`; never a hand-run jest).
- Typecheck: `pnpm typecheck` (game-client only; `utils-global` is type-checked by its `build`). Build: `pnpm --filter @shatteredarchive/utils-global build`, then `pnpm --filter @shatteredarchive/game-client... build` (the Dockerfile's own command, `deploy/game-client.Dockerfile:67`).
- Lint: `pnpm exec eslint <changed files>` while working, `pnpm lint` at the end of each phase that changes source.
- Coverage: `pnpm test:coverage` for the touched packages; every added branch and error path is executed.
- Theme: `pnpm check:theme-skins`, `pnpm check:theme-parity`; `C:/Projects/Shattered-AI/tools/browser-test/theme-check.mjs` or a named script for the command bar.
- Guards and docs: `pnpm test:guards`, `pnpm check:private-names`, `pnpm check:local-only`, `node scripts/check-doc-impact.mjs <item folder>`.
- API checks: none (no endpoint is added or changed).
- UI checks: Playwright through `C:/Projects/Shattered-AI/tools/browser-test` against `https://game-client.shatteredarchive.dev/` after the user's stack rebuilds the game-client container (never start or stop a dev server, never kill a process). The game is mocked with `page.routeWebSocket` (Playwright 1.62.1 in that tool) so no real game is involved. Progress shots `screenshots/incremental/phase-NN_<name>.png` (git-ignored); final `saveShowcase` shots.

Phone (`C:/Projects/shatteredarchive-mobile/dsl-client`; the repo's `CLAUDE.md` is read first):
- Tests `pnpm test -- --runInBand`; typecheck `pnpm exec tsc --noEmit`; lint `pnpm lint`; parity `node C:/Projects/ShatteredArchive/scripts/check-soh-parity.mjs`.
- Emulator and device: open `docs/claude/emulator-testing.md` first; `emulator-5554` only; dev stack only; the one reusable test account; `node C:/Projects/Shattered-AI/tools/mobile-test/session.mjs up --planned-phase | signin | down --reset`; no credential or token printed or photographed.

## Phases

### [x] Phase 1 — The shared gate can report that the span is open
Goal:        `SohGate` answers "is a span open for this connection" without changing what `shouldDrop` does
Depends on:  the session logger plan's Phase 1 (check first: `utils/utils-global/src/soh-gate.ts` exists and `pnpm --filter @shatteredarchive/utils-global test` is green; if not, stop and finish that phase)
Workflow:    W2

Work
- [x] 1.1 `utils/utils-global/src/soh-gate.ts` (`class SohGate`): add `isOpen(connectionId?: string): boolean`: true when the connection has an `offSince` entry younger than the maximum, deleting an entry that is not (the heal), changing nothing else; `shouldDrop` and `endConnection` stay as they are.
- [x] 1.2 Tests: add `isOpen` cases to `soh-gate.cases.json` and `soh-gate.test.ts` (C11, C31, E15): false at start; true after the first SOH chunk; false after the second; a chunk holding two marks flips once (open); false exactly at 5 minutes with a controllable clock; independent per connection; false after `endConnection`; calling `isOpen` never changes the answer of the next `shouldDrop`.
- [x] 1.3 If the phone copy already exists (logger Phase 7 done): `node scripts/check-soh-parity.mjs --write`, then the phone tests; otherwise recorded as owned by Phase 6.
- [x] 1.4 Docs and indexes: `utils/utils-global/src/.ai-context` mentions `isOpen` and who reads it; end-user doc: no user-visible effect.

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-12-16): utils-global build · lint · utils-global, services-server and game-client tests green (a failing test is fixed now) · coverage of the new method · no API or UI check · doc-impact 0 unresolved · the After diagram of W2 matches (the shared part)

State on exit: the server behaves as before; nothing calls `isOpen` yet.

### [x] Phase 2 — The web span tracker (built and tested, not started)
Goal:        a module knows, from the game's raw chunks, whether the span is open, tells subscribers, ends the span by itself after 5 minutes, and the browser bundle contains the gate
Depends on:  Phase 1
Workflow:    W2

Work
- [x] 2.1 `apps/game-client/src/features/hiddenInput/hiddenInputState.ts` (new): `startHiddenInputTracking()` builds one `SohGate` (enabled, toggle event type `game:remote-server:raw` only), subscribes with keys `hiddenInput::game:remote-server:raw`, `…:open`, `…:close`, calls `shouldDrop` once per raw chunk with the payload string and then reads `isOpen`; keeps the flag and the listeners set; arms a timer for the remaining time when the span opens and clears it on every flip; on `open` and `close` events calls `endConnection` and closes the span; notifies subscribers only when the flag changes; returns one stop that removes every listener and the timer; a second call returns the same stop (C13). Exports `isHiddenInputOpen()` and `subscribeHiddenInput(cb)`. The clock and timer functions are arguments with defaults.
- [x] 2.2 `.../hiddenInput/useHiddenInputOpen.ts` (new): `useSyncExternalStore` over the two functions.
- [x] 2.3 Tests `hiddenInputState.test.ts` (real `DispatchEvent`, fake timers): closed at start; opens on a chunk with SOH, closes on the next (C11); a chunk with two marks opens (E15); the 5-minute timer closes it with no further chunk and notifies once (E1); a close event and a second close close it once (C14); an open event after a dropped span starts closed (C15); start twice, one flip per chunk (C13); a default-key listener on the same events still hears them before and after the tracker starts and after it stops (C12); after stop no listener and no timer remain; subscribers are called only on a change.
- [x] 2.4 Browser proof (C26): `pnpm --filter @shatteredarchive/game-client... build` succeeds and a search of `apps/game-client/dist` finds the gate code; record the command and the match count. If the Vite build cannot consume the package, stop and ask (the logger plan names the same choice).
- [x] 2.5 Docs and indexes: `features/hiddenInput/.ai-context` created (why one gate instance feeds the tracker and the logger has its own; why the timer exists; why the state is per page not per connection); end-user doc: none yet (the tracker is not started).

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-12-16): build including the Vite bundle · typecheck · lint · game-client tests green · coverage (every branch of the tracker) · no API or UI check · doc-impact 0 unresolved · the After diagram of W2 matches the tracker half

State on exit: the tracker exists and is tested; nothing starts it, so the app behaves as before.

### [x] Phase 3 — The send path while the span is open
Goal:        a line sent while the span is open reaches the game unchanged and is shown, kept or heard nowhere else
Depends on:  Phase 2
Workflow:    W1

Work
- [x] 3.1 `hooks/useGameCommand.ts:87-149` (`sendCommand`): directly after `if (!isConnected) return;`, `if (isHiddenInputOpen())`: write one terminal line of 8 dots with the same `write-terminal` and `dslToAnsi` pattern as `useGameCommand.ts:15-22` and `useGameConnection.ts:171-174` (`{D> ` then the dots, a fixed string), call `sendRaw(txt)` once, `setHistoryIndex(null)`, `setInputValue('')`, return. No stop match, no preprocess, no queue, no history, no `selectInputAll`.
- [x] 3.2 `hooks/useGameCommand.ts:151-195` (`handleKeyDown`): ArrowUp and ArrowDown return after `preventDefault` while the span is open; a `useEffect` on the state resets `historyIndex` to `null` when it opens.
- [x] 3.3 `hooks/useGameConnection.ts:156` (`sendTelnetData`): the `command-sent` payload text is `''` while `isHiddenInputOpen()`; the socket still gets the real `data`.
- [x] 3.4 `features/plugins/core-plugins/voice-dictation.plugin.ts:293-310` and `:271-275`: `startRecognition` refuses for the command input while the span is open and says why through `api.error`; `rec.onend` drops the combined text for the command input if the span is open then; a subscription to the state stops an active recognition when the span opens, removed in the cleanup function that `onEnable` returns (:377).
- [x] 3.5 Tests: `useGameCommand.hiddenInput.test.tsx` (C1 to C3, C5, C16, E3 to E6, E12; the fake state is set through the tracker's exported start with real events or an injected test double): the single `sendRaw` call with the exact string for a plain word, a `;`, a `~` prefix, an `&` prefix, a `#` prefix, the configured emergency-stop key, an alias word and padded spaces; `executeAlias`, `matchEmergencyStop` and the history are untouched; the dots line is identical for every length and the empty line; the field is empty after send with keep-input-after-send on; ArrowUp and ArrowDown leave the field empty and history intact; Enter while not connected does nothing; state flipped between a keystroke and Enter; after the span closes the next line takes the normal path with the echo and history. `useGameConnection.test.ts` cases (C4, C17, E7): `command-sent` text empty during the span for a typed and a script send, the socket still receives the text, and `send-command` still echoes as before. `voice-dictation.plugin.test.ts` cases (C6).
- [x] 3.6 Docs and indexes: `hooks/.annotated` entries for the two hooks (why the hidden branch lives only in the typed entry), `core-plugins/.annotated`; end-user doc: none yet (the tracker is not started, so no player can reach the branch).

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-12-16): build · typecheck · lint · game-client tests green (the five existing command-input test files included) · coverage of every added branch · no API or UI check · doc-impact 0 unresolved · the After diagram of W1 matches the built behaviour

State on exit: the code path exists and is tested; with the tracker not started, the span is never open, so the app behaves exactly as before.

### [x] Phase 4 — The masked field, the eye and the wiring
Goal:        a player on the web client sees dots and an eye while the game asks for a password, and nothing else changes
Depends on:  Phase 3
Workflow:    W2, W3

Work
- [x] 4.1 `components/CommandInput.tsx:95-112`: read `useHiddenInputOpen()`; keep one `revealed` state that resets to `false` whenever the span flips; the input keeps its element and its props and gets `type={open && !revealed ? 'password' : 'text'}`, `autoComplete="off"` plus the attributes that ask password managers to ignore the field (E8), and an `aria-description`-free name unchanged; after the input, `{open ? <button type="button" className={styles.revealButton} onMouseDown={(e) => e.preventDefault()} onClick={...} aria-pressed={revealed} aria-label={revealed ? 'Hide typed text' : 'Show typed text'} title=...>` with an inline SVG eye and eye-off (no new dependency); a `useEffect` clears the field (`setInputValue('')`) on the transition from open to closed (C7, E2). The existing mic and auto-level buttons are untouched.
- [x] 4.2 `styles/CommandInput.module.scss`: `.revealButton` beside `.micButton`: tokens with the original literals as fallback, `:hover`, `:focus-visible`, `:active`, `[aria-pressed='true']`, `:disabled` (C21, C25).
- [x] 4.3 `apps/game-client/src/main.tsx:38-39`: call `startHiddenInputTracking()` before render, after `startSessionLog()` when the logger work has landed; the feature is now live.
- [x] 4.4 Tests `CommandInput.hiddenInput.test.tsx` (C8 to C10, C18, C19, E2, E9, E11): through roles, names and attributes only; closed state shows `type=text` and no eye; opened by a real raw event shows `type=password` and the button named "Show typed text"; pressing it gives the text `type`, `aria-pressed=true`, the same value and the input still the active element with the caret where it was (`selectionStart` equal), and the same DOM node; a second press masks again; reveal, close and open again starts masked; text typed or pre-existing is cleared when the span closes by a second SOH chunk, by the 5-minute timer, by a close event and by an open event; the eye is absent when closed and after a disconnect; the mock of the runtime singleton is extended through a handle object (C19).
- [x] 4.5 UI check (C20 to C25, C27, C28, E8, E9): a new script in `C:/Projects/Shattered-AI/tools/browser-test/` `hidden-input-check.mjs` (model `voice-dictation-check.mjs`) that targets the local dev stack only and prints and checks the origin first, mocks `/ws/game` with `routeWebSocket`, connects through the client's own form with local placeholder host and port read back before connecting, sends `{type:'raw', data}` messages: ordinary text, then a prompt with the opening mark, types a placeholder word, presses the eye, presses Enter, then sends the closing mark. It asserts: the field is `type=password`; the eye is present; the frame the mock received equals the typed word exactly; the terminal holds the dots line and not the word; ArrowUp recalls nothing; after the closing mark the field is empty, the eye is gone and a normal command is echoed and recorded in history; a pressed eye keeps the caret (C8); the page text and the terminal never contain the word at any step. Shots `phase-04_masked.png`, `phase-04_revealed.png`, `phase-04_after.png`, a theme switch with the field masked (C23), a lightest-theme shot, a focused empty masked input (C22), and the command bar through the theme audit (C24). Character names in shots are codenames (C29).
- [x] 4.6 Docs and indexes: `components/.annotated`, `styles` index entry; end-user doc is written in Phase 5.

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-12-16): build · typecheck · lint · game-client tests green · coverage · UI checks done and shots recorded · doc-impact 0 unresolved · the After diagrams of W2 and W3 match the built behaviour

State on exit: the web feature works for a player; documentation and the final showcase are not written yet.

### [ ] Phase 5 — Web documentation, the final checks and the owner's sign-off
Goal:        the web feature is documented for developers and players and every web check is green
Depends on:  Phase 4
Workflow:    W1, W2, W3

Work
- [x] 5.1 `docs/game/hidden-input.md` (new): how the span is detected (the diagrams of W1 to W3 as built), what is and is not hidden (the field, the echo, the history, the event payload, dictation) and what is not (the game's own text, a game that sends no SOH), the one-flip-per-chunk rule (E15), the 5-minute end, the defaults chosen (not remembered, field cleared, arrow keys off), and a "For players" section in plain language (what the eye does, that it appears only when the game asks for a password, that a revealed password is visible to others, that a password manager may not offer to save it).
- [x] 5.2 `docs/game-client.md:187,418`, `docs/game/voice-dictation.md:36`, `docs/game-server.md:157-161`: the sentences named in the Edit map; the other doc-impact hits (`emergency-stop.md`, `copilot/client.md`, `autopilot.md`, `Emitted Events.md`, `context.md`, `simulacrum-admin.md`, the two `superpowers` files) are each read and either updated or recorded `checked, still accurate: <reason>`.
- [x] 5.3 Indexes: `docs/game/.ai-context`, `features/hiddenInput/.ai-context` final, `components/.annotated`, `hooks/.annotated`, `core-plugins/.annotated`, `styles`, `utils/utils-global/src/.ai-context`; `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved.
- [x] 5.4 Final checks for every touched web package with coverage: `utils-global`, `services-server`, `game-client` typecheck, lint, tests, build, `pnpm check:theme-skins`, `pnpm check:theme-parity`, `pnpm check:local-only`, `pnpm check:private-names`, `pnpm test:guards`; a scan of the new fixtures and docs for registered test names (C29); the PRIVACY-01 to -03 reasons re-checked (no new data collected or stored).
- [x] 5.5 Final showcase shots through `saveShowcase`: `showcase_01_masked-input.png`, `showcase_02_revealed-input.png`, `showcase_03_dots-echo.png`.
- [ ] 5.6 deferred (A1): the owner tests the web part later; waits on the owner. Owner sign-off of the web part recorded before Phase 6 starts, including the defaults flagged in Goal (eye not remembered, field cleared when the span ends, arrow keys off, dictation paused, `type="password"`).

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-12-16): build · typecheck · lint · all tests of the touched packages · coverage · UI check done · doc-impact 0 unresolved · the After diagrams of W1 to W3 match the built behaviour

State on exit: the web feature is complete and documented; the phone app is unchanged.

### [x] Phase 6 — Phone: the tracker, the masked field and the hidden send path
Goal:        the phone masks its command input with an eye while the span is open and sends the line unchanged
Depends on:  Phase 5 (the owner's web sign-off) and the session logger plan's Phase 7 (the parity-checked gate copy exists in `dsl-client/features/session-log/soh-gate.ts`)
Workflow:    W1, W2, W3

Work
- [x] 6.1 Read `dsl-client/features/connection/telnet-socket.ts` and `connection-manager.ts:249-295` and record: whether a SOH survives into the `line` and `partial` events (it may be stripped before the manager sees it), how a `partial` that is not `final` relates to the lines after it, whether the phone echoes a sent line into the terminal, and whether it keeps a command history. If the SOH does not reach the manager, take the signal where the bytes are still intact and say so here; if no place can give it, stop and ask (deferred: waits on this read). Run `node scripts/check-soh-parity.mjs --write` so the copy has `isOpen` (C31). Read `docs-hub` for the React Native secure-field behaviour (the lookup returned nothing on 2026-12-15 because react-native was not installed, so the emulator check in 7.3 is the proof).
- [x] 6.2 `dsl-client/features/connection/hidden-input-state.ts` (new): the tracker over the copied gate, fed from the place found in 6.1, once per chunk, reset at connect, close and a replaced socket, a 5-minute timer, subscribe, idempotent start; the PORT-01 table (C30) lists each web event and its phone producer.
- [x] 6.3 `connection-manager.ts:322-372,392-401`: a `sendHiddenLine(line)` that sends the line to the socket directly, bypassing `preprocessCommand`, the `;` split, the prefixes, the emergency-stop match, the alias intercept and the queue (and unlike `sendProgrammatic` accepting `;`), writing the dots line if the phone echoes sent lines; `noteSent` emits `command-sent` with empty text while the span is open.
- [x] 6.4 `components/PlayContainer.tsx:187-195` and `components/AnsiViewer.tsx:173-177,270-292,336-371`: the field is `secureTextEntry` while the span is open and not revealed, with a keyboard type that does not undo it, remounted through the existing `key` when the mode changes (E13); an eye `TouchableOpacity` with `accessibilityRole="button"`, a label and `accessibilityState={{checked}}` inside the input row; `handleSend` routes to the hidden path while the span is open and always clears the field, whatever `preserveInput` says; dictated text is ignored while the span is open; the field is cleared when the span ends (C7); the reveal resets each span (C9).
- [x] 6.5 Tests (`__tests__/hidden-input-state-test.ts`, `AnsiViewer-hidden-input-test.tsx`, additions to `PlayContainer-test.tsx`): the tracker cases of Phase 2 over the copied gate; the shared `isOpen` cases file run in the phone repo (C31); a `;`, a `~` and padded spaces sent byte for byte once; `command-sent` text empty; the field cleared after send with preserve-input on; the eye label and state; reveal resets; cleared on each ending; the secure flag and keyboard type per mode (E13, E14).
- [x] 6.6 Docs and indexes: `features/connection/.ai-context`, `components/` index; mobile developer doc in Phase 7.

Sign-off
- [x] 6.S (2026-12-16) Exit gate verified and recorded in test-results.md: `check-soh-parity` and `test:guards` green · phone tests, typecheck and lint green · coverage of new code · doc-impact for the phone docs · the After diagrams of W1 to W3 match (phone half)

State on exit: the phone behaves as built but has not been checked on a device.

### [x] Phase 7 — Phone: documentation and emulator verification
Goal:        the phone behaviour is documented and seen working on the emulator against the dev stack
Depends on:  Phase 6
Workflow:    W1, W3

Work
- [x] 7.1 Mobile docs: a developer doc (with a player section) beside the other feature docs, `docs/reference/mobile.md`, the repo `CLAUDE.md` layout lines, folder indexes; the store data-safety text is checked against "nothing is collected or stored" and recorded `checked, still accurate`.
- [x] 7.2 Open `docs/claude/emulator-testing.md`; confirm the emulator can show both an on-screen and a hardware keyboard state (C32); preflight and `signin` through the tool; origins printed.
- [x] 7.3 On `emulator-5554`, against a local fake or the Simulacrum that sends the marks (never the production game; host and port read back before connecting): the field is masked, the eye reveals without clearing the text or losing the caret (E14), the line arrives unchanged, the field is cleared after send and when the span ends, in portrait and landscape (C33), with each keyboard kind; shots `phase-07_*.png` with no credential, token or real name visible. Checks the emulator cannot show are listed as not run with an owner.
- [x] 7.4 Final phone checks with coverage and showcase shots (`showcase_04_phone-masked-input.png`, `showcase_05_phone-revealed-input.png`).

Sign-off
- [x] 7.S (2026-12-16) Exit gate verified and recorded in test-results.md: phone build, typecheck, lint, tests · coverage · device check done and recorded · doc-impact 0 unresolved · the After diagrams of W1 and W3 match

State on exit: web and phone both ship the feature.

## Risks and rollback

- **The marks have not been seen on the wire.** No recorded game log holds a SOH (the server drops them), so how the game splits the two marks across chunks was not observed. The plan follows the logger's rule (one flip per chunk) by the owner's choice; if the game sends both in one chunk the mask would stay on for up to 5 minutes, with the eye available. Phase 4's script exercises both splits with a mock, and the owner can confirm with one real login in their own session. A game that sends no SOH gets no mask.
- **The terminal echo is a second leak.** Before this work a sent password was printed in the terminal as `> <text>`; Phase 3 removes that for the span and the player may see it as a visible change (the dots line).
- **A password manager** may react to `type="password"` (E8); fallback is CSS masking, decided with the owner if the real-browser look shows a prompt.
- **The tracker feeds a second gate** next to the logger's. Both read the same raw chunks, so they agree; the only coupling is the shared class.
- **Phone secure-field behaviour** (E13, E14) is verified only on the emulator in Phase 7; a physical-device check is listed as not run with an owner.
- **Rollback.** Web: remove the `startHiddenInputTracking()` call in `main.tsx` and the state never opens, so every new branch is dead and the app behaves as before; the code can then be reverted per phase. Phone: Phase 6 reverts independently of the web.
- **Unknowns carried from the scope**: the chunking of the marks (above), the SOH reaching the phone's connection manager (6.1), the secure flag on Android with a hardware keyboard (E13, E14), whether another game server uses SOH (not checked; out of scope).

## Plan amendments

### A1 — 2026-12-16 — The owner defers the web sign-off (5.6) and starts the phone (approved by user 2026-12-16)
- **Original:** 5.6 records the owner's sign-off of the web part before Phase 6 starts.
- **Decision:** asked once Phases 1 to 5 were done and the feature was live on the local stack; the owner chose "Start the phone, I'll test the web later".
- **Effect:** 5.6 stays unticked with `deferred: the owner tests the web part later; waits on the owner`, and the Phase 5 heading stays open with it (5.S is ticked: its gate ran green). Phase 6 starts without it. The web sign-off is a gate for the final plan sign-off. Nothing in Phases 6 and 7 changes web code, except the two doc sentences that say "the phone follows".
- **Wider impact:** none on scope or contracts.


### A2 — 2026-12-16 — Phase 6.1 findings and the small differences they cause (minor, no decision needed)
- **Original:** 6.1 asks what the phone's socket does with a SOH, whether it echoes a sent line, and whether it keeps a history; 6.3 says `sendHiddenLine` writes the dots line "if the phone echoes".
- **Read (`telnet-socket.ts:177-275`, `connection-manager.ts:226-310`, `AnsiViewer.tsx`, `PlayContainer.tsx`):** a SOH is a plain Latin-1 character, so it survives into both the `line` and the `partial` events untouched; but those are split, and one line may hold both marks, so the signal is taken from `TelnetSocket.onRaw` (the logger's A10 tap), which carries each chunk as it arrived. A `partial` without `final` is only a preview of `lineBuffer`: the whole line is emitted again as a `line` when it ends, so a preview never adds a second flip. The phone prints NO echo of a sent line (`emitLine` is called only for game text and notices) and keeps NO command history (`AnsiViewer` holds only `inputText`).
- **Effect:** no dots line is written on the phone (nothing leaks that needs replacing), and W3's echo step has no phone counterpart. `sendHiddenLine` also refuses a line break (returns false) like `sendChatLine`, because a single-line field cannot hold one but a paste might, and it would go out as two lines. After the field is rebuilt (the input type changes), it asks for the keyboard focus back through the existing `focusInputSoon`, but only when it had the focus. Files outside the Edit map: none (`use-hidden-input-open.ts` is the phone twin of the web hook; `PlayContainer-test.tsx` and the indexes were already planned).

## Progress log

- 2026-12-15 plan written against feature/Autopilot-and-more @ 31d5545d; edge-case classifiers HIDIN-01 and HIDIN-02 added with the owner's approval.
- 2026-12-16 `/implement-plan` started: item moved from `proposed/` to `active/`, `state: active`; baseline green (utils-global 59, services-server 40, game-client 383 suites / 6370). The logger item is finished, so its gate and the phone copy exist.
- 2026-12-16 Phase 1 done: `SohGate.isOpen(connectionId?)`, nine shared scenarios with `expectOpen` and a `query` step run by both harnesses (web and phone), parity copy rewritten, soh-gate.ts 100% covered; utils-global 68, services-server 40, game-client 6370, guards 332, phone session-log 224; doc-impact 0 unresolved.
- 2026-12-16 Phase 2 done: `features/hiddenInput/hiddenInputState.ts` (tracker, own gate, 5-minute timer, keys of its own) and `useHiddenInputOpen.ts`, 15 tests at 100% coverage, game-client 385 suites / 6385, Vite bundle carries the gate with isOpen, doc-impact 0. Nothing starts the tracker yet.
- 2026-12-16 Phase 3 done: the masked branch in useGameCommand.sendCommand, ArrowUp and ArrowDown guards, the history position reset (render-time, not an effect: a new lint warning otherwise), the empty command-sent text in useGameConnection, the dictation guards; 26 new tests, a mutation check, game-client 386 suites / 6411, lint baseline 296 held, doc-impact 0 unresolved indexes (the 10 docs belong to 5.2).
- 2026-12-16 Phase 4 done: CommandInput masks and shows the eye while the prompt is open, the tracker is started in main.tsx (the feature is live), the field is emptied when the prompt ends; the browser check on the redeployed client found the caret moving on a real press (fixed: mouseup cancelled and the caret restored), 27/27 checks, game-client 387 suites / 6426, lint baseline held. C24 is not reachable by the menu-based audit (recorded). The feature is live on the local stack.
- 2026-12-16 Phase 5 done except 5.6: `docs/game/hidden-input.md` (with W1 to W3 as built and "For players"), the sentences in game-client, voice-dictation, game-server and emergency-stop docs, indexes, final web checks (utils-global 68, services-server 40, game-client 6426, guards 332, lint baseline 296), three showcase shots through saveShowcase, doc-impact 0 unresolved. The owner deferred the web sign-off and started the phone (A1).
- 2026-12-16 Phase 6 done: `features/connection/hidden-input-state.ts` (tracker over the copied gate, fed from `TelnetSocket.onRaw`, reset at connect and in `endSession`, 5-minute timer) and `use-hidden-input-open.ts`; `ConnectionManager.sendHiddenLine` and the empty `command-sent` text; `AnsiViewer` masks the field (secure flag, default keyboard type, rebuilt through its key), shows the eye, empties the field after each send and at the end of the span, drops dictated words; `PlayContainer` routes a typed line to `sendHiddenLine` while the span is open. 36 new tests, mutation check on the refocus, phone 265 suites / 4375 tests, `tsc` 0, parity OK, guards 332. Not yet seen on a device (Phase 7).
- 2026-12-16 Phase 7 done: phone developer doc `docs/features/hidden-input.md` (with a player section and the wiring diagram), `docs/reference/mobile.md`, the phone `CLAUDE.md` layout line, the phone and web indexes, and the web docs now point to each other; device check on `emulator-5554` against a local stand-in for the game (loopback, never the production game): masked with both keyboard settings, the eye reveals and hides without losing the text or the caret, the password reached the stand-in byte for byte, the field emptied and the eye went away at the end, a second prompt started hidden, landscape fine. Emulator, port mapping and the stand-in were stopped; `session.mjs down --reset` ran. The owner's web sign-off (5.6) and the plan sign-off are still open.
- 2026-12-16 Classifier HIDIN-03 (a button beside a text input must cancel mouseup as well as mousedown, and the caret is restored after a type change) proposed and approved by the owner, added to docs/standards/edge-cases/hidden-input-fields.md and its index row. Sign-off asked: the owner chose "Not testing yet", so the item stays in active/ with 5.6 and the plan sign-off open.

## Plan sign-off
- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [x] (2026-12-16) `node scripts/check-doc-impact.mjs <item folder> --files <the item's files>` reports 0 unresolved (the whole-item form lists unrelated dirty-tree docs)
- [x] (2026-12-16) The After diagrams are in the developer doc(s) (docs/game/hidden-input.md and the phone doc) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
