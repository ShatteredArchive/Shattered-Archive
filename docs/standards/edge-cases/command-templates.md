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

### CMDTPL-02 A command the app builds from the player's text is rewritten, split or reordered by the typed-input path
- Applies when: the app builds a command around text the player typed (a chat message, a recipient, a language name) or sends a command on the player's behalf, instead of the player typing the whole command.
- Edge case: the typed-input path expands aliases, lets triggers intercept, splits on `;` and honours repeat and clear-stack prefixes. A chat message such as `ok; quit` goes out as two commands, a message that starts with an alias word is rewritten, a line break turns one message into two lines for the game, and a recipient holding a space shifts the message into the name. Sending outside the shared outbound queue reorders the line against typed commands and skips the pacing.
- Required behaviour: such a command goes through one raw send path that keeps the player's text byte for byte (no trim, no case change; a `;` is allowed only where the game takes it as text), in the same queue and pacing as every other send. It refuses, before anything is queued, a line break, a missing connection, and a recipient with whitespace or `;`. Where the app writes the whole command itself (`speak <language>`), it uses the programmatic path, which refuses `;` and a line break.
- Verify: tests send a body with leading and trailing spaces, mixed case, a `;` and a leading alias word and assert the line handed to the socket equals the built line, sent once; a body with a line break queues nothing; two sends keep their order with a typed command between them.
- Origin: 2026-11-29_chat-composer-lock-and-language

### CMDTPL-03 The game's reply to a command the app sent shows up as text the player never asked for, or hides one the player did
- Applies when: the app sends a command the player did not type (a status query, a language change) and the game answers with lines in the terminal.
- Edge case: the replies appear as unexplained terminal lines; or the app hides them by pattern and so also hides the answer to the same command the player typed themselves, or a late reply that nothing is waiting for; or a user trigger that omits the reply leaves the app waiting for it forever.
- Required behaviour: only replies to a command the app sent and still waits on are hidden, at most the lines that command gets and within a fixed time window. A command the player typed is never hidden and a late reply is shown. The app's own store reads every reply before it is hidden. The wait is consulted for every line even when a trigger already omits it, and a wait that gets no line ends by itself. A refusal is shown where the player is looking (the composer's hint line), not only in the terminal.
- Verify: tests: a reply inside the window is hidden and read by the store; the same text after a typed command is shown; a reply after the window is shown; a reply that a trigger omits still ends the wait; more lines than the command gets are shown.
- Origin: 2026-11-29_chat-composer-lock-and-language
