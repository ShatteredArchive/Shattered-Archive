# Scope: Mask what the player types while the game's hidden-input (SOH) span is open, with an eye to reveal it

Item: item.md · Type: proposal · Scoped against: feature/Autopilot-and-more @ 31d5545d (ShatteredArchive); feature/Autopilot-and-more @ 3b1b5ca (shatteredarchive-mobile) · Date: 2026-12-15
Data classification of this work: restricted (the work handles what a player types as a password; this document holds no values; rules: docs/standards/data-classification.md, DRAFT: owner has not confirmed it)

## What the work is

While the game has opened a hidden-input span (its two SOH characters around a password prompt), the characters typed into the command input are masked, with an eye control that reveals them. The eye exists only while the span is open. The aim, in the owner's words, is to stop a password leaking to someone looking over the player's shoulder.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| Web command input | The field that shows what is typed: a plain `<input type="text">` with `autoComplete="off"` and its value held in `inputValue` | change | `apps/game-client/src/components/CommandInput.tsx:95-112`; value state `src/hooks/useGameCommand.ts:45` |
| Web layouts that mount it | The input is mounted in 2 layout shells | change (indirect) | `src/components/hud/CompactLayoutShell.tsx:57`, `CompactLayoutShellNarrow.tsx:68` (`grep -rn "<CommandInput"`) |
| Web send path | What a typed line becomes: emergency-stop match, then `preprocessOutgoingCommand` (prefixes and the command-split character), then alias execution; the original text is also saved to history | read, possibly change | `useGameCommand.ts:92-104,126-140`; `src/features/accessibility/accessibility-command.ts:35-62` |
| Web command history | Every sent line, passwords included, is kept in memory (up to 500) and recalled into the field with the arrow keys | read, possibly change | `useGameCommand.ts:46-47,133-140,161-191` |
| A signal that the span is open | No client code tracks it today. The client receives the SOH characters in game text and only strips them from speech text. The session logger plan adds a shared gate that tracks exactly this span | new (shared with the logger item) | `src/features/plugins/core-plugins/speech-text.ts:44-46`; `.ai-plans/proposed/2026-12-15_client-side-session-logger-in-settings/tech-plan.md` Phases 1, 2 |
| Where raw game text enters | The one place every raw chunk is emitted | read | `src/hooks/useGameConnection.ts:76-82` (`game:remote-server:raw`) |
| Phone command input | One `TextInput` with its own keyboard handling, including `keyboardType='visible-password'` while a hardware keyboard is connected | change | `shatteredarchive-mobile/dsl-client/components/AnsiViewer.tsx:336-371`; sent through `connection-manager.ts:323` (`sendUserInput`) and `components/PlayContainer.tsx:187` |
| Voice dictation | Writes into the same input by its id, so dictated text lands in the field | read | `src/features/plugins/core-plugins/voice-dictation.plugin.ts:29` (`COMMAND_INPUT_ID = 'game-command-input'`) |
| Accessibility setting "keep input after send" | Leaves the sent text in the field, selected, after Enter | read | `src/components/AccessibilitySettingsModal.tsx:163-164`; `accessibility-command.ts:32-37` |
| Docs | No document describes the input field; 5 docs mention it in passing | new | `grep -rln "CommandInput\|useGameCommand" docs` found `docs/copilot/client.md`, `docs/game/autopilot.md`, `docs/game/emergency-stop.md`, `docs/game/voice-dictation.md`, `docs/superpowers/plans/2026-09-14-custom-hud-layout.md` |

## Stakeholders

- **Players who sign in on a screen others can see:** the people the feature is for. A player who chooses to reveal the text is relying on the mask not hiding mistakes (a mistyped password they cannot check).
- **Players using assistive tools:** a screen reader and the keyboard need to reach and understand the eye and the masked state.
- **The owner:** decides the platforms, what happens to history, and the wording of what is and is not protected.
- **The session logger item:** shares the span signal; the order between the two is for the owner.
- **Phone maintainers:** a separate repo with its own input and keyboard rules.
- **Docs:** a developer doc for the input field does not exist.

## Data touched

| Data | Class | Read / Write / Store / Send / Log | Change in handling |
|---|---|---|---|
| The text typed while the span is open (a password) | Restricted | Read from the input, Display, Send to the game, held in memory history on the web | Display changes (masked, revealable). Whether history keeps it is not decided |
| The span state (open or closed) | Internal | Read from the game's raw text, Store in memory | New, in memory only |
| The reveal choice (eye on or off) | Internal | Store in memory or not at all | Not decided whether it is remembered |
| Passwords typed where the game sends no SOH (another game server, a changed engine) | Restricted | not covered | The mask would not appear; the owner may want this said in the feature's help |

## Inputs for sizing

Not sized: that is for a human. Counted facts:

- Repos touched: 2 (`ShatteredArchive`, `shatteredarchive-mobile`). Input components: 2 (web `CommandInput.tsx`, phone `AnsiViewer.tsx` input), the web one mounted in 2 shells.
- Places that already see typed text before it is sent on the web: 4 (the emergency-stop matcher, `preprocessOutgoingCommand`, history, `shatteredarchive:user-typing` which carries only a time) (`useGameCommand.ts:64-66,92-104,133-140`).
- Existing tests in the area: web 5 files (`CommandInput.assist.test.tsx`, `CommandInput.emergencyStop.test.tsx`, `useGameCommand.clearStack.test.tsx`, `useGameCommand.emergencyStop.test.tsx`, `useGameCommand.userTyping.test.tsx`); phone 2 files by name (`components/__tests__/PlayContainer-test.tsx`, `InputRestoreButton-test.tsx`); none targets a password or masked state.
- Client code that detects a hidden-input span: 0 today (`grep -rn "SOH" apps/game-client/src` finds only the speech-text strip).
- New storage keys: 0 if the reveal choice is not remembered; 1 if it is.
- New endpoints, schemas, Dockerfiles or migrations: 0.
- Unknowns listed below: 9.

## Dependencies and order

- The span signal is the same one the session logger plan builds (a shared gate in `utils-global`, then a recorder that tracks it while logging is off). If masking comes first, it needs its own signal or the gate moved first; if the logger comes first, masking reuses it. Order is for the owner (Decisions).
- The phone is a separate repo; the logger plan keeps the phone for after the web part, and masking may follow the same order.

## Risks and unknowns

1. **A password typed through the normal send path is not treated as a password.** A line containing the command-split character is split into several commands, a line starting with a prefix (the clear-stack, repeat or speedwalk key) or equal to the emergency-stop key is read as a local command, and the original text is added to history (`useGameCommand.ts:92-104,133-140`, `accessibility-command.ts:35-62`). Masking the display does not change any of this; whether it should is not stated and is an existing behaviour.
2. **History keeps the password and the arrow keys bring it back** into the field, where it would be masked or revealed (`useGameCommand.ts:161-191`). Whether a hidden-input line is kept out of history is not stated.
3. **"Keep input after send"** leaves the sent text in the field; after a password that would leave it there, selected (`accessibility-command.ts:37`). Not stated.
4. **How the gate is detected on the client.** The span is a pair of SOH characters in raw game text; the server treats an unpaired one as open for at most 5 minutes (`docs/game-server.md:157-163`). What the client should do with an unpaired span, a dropped connection mid-span, or an open span that outlives the prompt is not stated.
5. **Field type and the browser.** The field is a text input with autofill off; a different input type to mask it may invite a password manager's save prompt, and the phone input already sets `keyboardType='visible-password'` for hardware keyboards for another reason. How masking should interact was not determined.
6. **Voice dictation** writes into this field; a dictated password is masked on screen but the audio may go to a browser vendor's service (`PRIVACY.md`, voice dictation note). Whether dictation is blocked during the span is not stated.
7. **Other readers of the typed text** (terminal echo of a sent command, a history list, Copilot reading the line, a screenshot) were not enumerated beyond the 4 places above.
8. **Accessibility** of the eye (keyboard focus, label, state announcement, contrast on every theme) is not stated.
9. **Other game servers.** The SOH convention was seen on the DSL game only; whether any other game the client can connect to uses a different signal is not known.

A wrong assumption breaks: the mask appearing on ordinary commands (a stuck span), no mask on a real password prompt (the owner's aim not met), or a revealed password remaining visible after the prompt.

## Out of scope

- Hiding the password from the game's own output or the server logs (the server's SOH gate already does that for logs).
- Changing how the command line is split or interpreted for ordinary commands.
- Password storage, autofill by the client, or sign-in with the account system (separate flows).
- Detecting a password prompt by its words rather than by the game's SOH marks.

## Decisions for the human

1. **Which clients?**
   - Web first, phone after (matches the logger item's order).
   - Web and phone together.
   - Web only for now.
2. **Should a line typed while the span is open stay out of the command history?**
   - Yes: it is never added and the arrow keys never bring it back. Consequence: nothing to recall or leak from history; a mistyped password cannot be recalled to fix.
   - No: history behaves as today, with the text masked while the span is open. Consequence: the password sits in history and comes back with the arrow keys after the span closes, in plain text.
3. **Order against the session logger item.**
   - Logger first, masking reuses its shared gate.
   - Masking first, with its own signal; the logger later adopts it.
   - Independent: each tracks the span itself.

## Owner answers (2026-12-15)

1. **Clients:** web first, the phone after.
2. **History:** a line typed while the span is open is never added to the command history, so the arrow keys never bring it back.
3. **Order:** the session logger item goes first; masking reuses the shared gate its Phase 1 creates in `utils-global`.

Recorded while planning (2026-12-15):

4. **Echo of the sent line:** while the span is open the terminal shows a fixed-length row of dots after Enter (not the typed text and not its length), with no alias or command-split handling and nothing added to history.
5. **Two marks in one chunk:** the mask follows the shared gate's rule (one flip per chunk), the same as the logger.
