---
topic: "Stored command templates with placeholders that are filled in when the command is sent to the game"
prefix: CMDTPL
applies-when: "command template, placeholder, {name}, <potion>, kill {name}, cast '<spell>' {name}, autopilot buff or fight command, alias or macro text sent to the game, send-command, initiation command"
---

### CMDTPL-01 A stored command template is expanded on one send path only
- Applies when: a command string holds a placeholder (`{name}`, `<potion>`, a seeded example) that is filled in when the command is sent, or a new place stores such a command.
- Edge case: the initiation command was expanded (`applyInitiationTemplate`) while fight, buff and in-combat commands went out untouched, so the game received `cast 'fog' {name}` and `quaff <potion>` literally; `{n` is a colour code, so the echo showed an orange `ame}`.
- Required behaviour: every send path goes through one expander. A placeholder with no value is dropped (with its separating space) or the command is refused with one visible notice; an unresolved `{...}` or `<...>` is never sent. A seed that needs the player's input is stored empty with a hint, not as a fake command.
- Verify: for every path that produces a command (initiation, fight, buff, in-combat, rest, weight, cloud-loaded and older saved rows), a test with a placeholder asserts the text handed to the send event contains no `{`...`}` or `<`...`>` and, with no value, that the command is dropped or refused.
- Origin: 2026-11-18_autopilot-live-test-findings

### CMDTPL-02 Free text wrapped in a game command is sent through the player-input path
- Applies when: code builds a game command from a fixed verb and text the user typed (a chat channel command plus a message, a note, a tell) and sends it.
- Edge case: the player-input path splits the line on the command separator (`;`), applies the repeat and clear-stack prefixes and offers it to aliases, so part of the user's text is sent as a separate game command, or an alias rewrites or redirects it.
- Required behaviour: the built command is sent as exactly one line, past aliases, triggers and prefixes; separator characters inside the text stay text; a line break is refused with a visible error and the text is kept.
- Verify: a test sends a message containing `;` and starting with `~` and asserts exactly one socket line equal to the built command, byte for byte, and no alias or trigger call.
- Origin: 2026-11-28_responsive-channel-chat-redesign

### CMDTPL-03 Hiding the reply to an app-sent command also hides the same reply to the user's own command
- Applies when: the app sends a game command for the user (a language change, a status query) and hides the game's echo or reply to keep the terminal clean.
- Edge case: a global rule hides that reply text every time, so when the user types the same command themselves they see nothing.
- Required behaviour: hide only replies tied to a command the app sent and is still waiting on, within a short time window and up to the expected number of lines; never a reply to a command the user typed.
- Verify: tests that the reply to an app-sent command is hidden, the same reply to a typed command is shown, and a late reply after the window is shown.
- Origin: 2026-11-29_chat-composer-lock-and-language
