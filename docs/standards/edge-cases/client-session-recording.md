---
topic: "A client recording its own session (game output and typed commands) to storage on the player's device"
prefix: CLOGREC
applies-when: "client-side log, session log, recording game output or sent commands in IndexedDB or app storage, hidden password echo (SOH), storage limits and quota, buffered writes, downloading or sharing a recording"
---

### CLOGREC-01 A recording that includes typed commands captures a password the game hid
- Applies when: a client records what the player sends, or the game's output, and the game hides password echo with a control character (the DSL game brackets a password prompt with two SOH characters).
- Edge case: the server drops every record between the two SOH characters, but a client recorder that listens to its own send and receive events has no such rule, so the typed password is stored and ends up in a file the player may share.
- Required behaviour: the recorder uses the same gate as the server (one shared implementation, not a copy), applied to the output source and the sent-text source of one session. The marker records themselves are never stored, the gate turns itself back on after 5 minutes, and its state is reset when the session ends.
- Verify: tests that a command sent between two SOH records is not stored and the records around them are; that an unpaired SOH resumes recording after 5 minutes; that a session end resets the gate so the next session's first records are stored.
- Origin: 2026-12-15_client-side-session-logger-in-settings

### CLOGREC-02 A recording with no limit meets the storage quota and fails silently or deletes the session being written
- Applies when: a client writes a recording that can grow without a cap (the player may choose no limit), or applies a user limit by deleting stored data.
- Edge case: the browser or phone refuses a write when storage is full, and the recorder either keeps going without storing anything while showing "recording", or enforces the limit by deleting the session that is still being written.
- Required behaviour: a failed write stops recording at once, shows a notice the player can see, and keeps everything stored so far. A limit deletes finished sessions, oldest first, and never the active one; when the active session alone is over the limit, recording stops with a notice instead.
- Verify: a store double that throws a quota error on the Nth write: recording stops, the notice is shown, earlier records are all still readable. A store over its limit: oldest finished sessions are deleted until under it, the active session is untouched; a limit smaller than the active session stops recording.
- Origin: 2026-12-15_client-side-session-logger-in-settings

### CLOGREC-03 Buffered recording loses its tail when the page closes or the connection drops
- Applies when: a recorder batches writes (to avoid one write per received packet) or writes an end marker only when a session closes cleanly.
- Edge case: the page is closed, reloaded or put to sleep with a batch unwritten, or the end marker is never written, so the last part of the session is missing and the stored session looks complete.
- Required behaviour: pending records are flushed when the page is hidden or closing and when the session ends. A stored session with no end marker is shown as interrupted, never as complete.
- Verify: a test fires the page-hide event with a pending batch and asserts it is stored; a test reopens a store that holds a session with no end marker and asserts the list shows it as interrupted.
- Origin: 2026-12-15_client-side-session-logger-in-settings
