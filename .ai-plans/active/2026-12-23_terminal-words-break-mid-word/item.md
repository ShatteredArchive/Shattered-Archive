---
type: bug
title: Terminal text breaks mid-word instead of wrapping at word boundaries in every width mode
slug: 2026-12-23_terminal-words-break-mid-word
created: 2026-12-23
state: active
data-classification: personal
---

# Terminal text breaks mid-word instead of wrapping at word boundaries in every width mode

## What happens / what should happen

- **Happens:** in all three terminal width modes (80 columns, 120 columns, full width) a long line wraps in the middle of a word, so a
  word is split across two lines.
- **Should happen:** a line that is too long wraps at a whole-word boundary; a word moves to the next line intact. (A single word longer
  than the whole line may still have to break.)

**Constraint from the owner:** where possible the fix should use xterm features directly rather than CSS rules.

## Steps to reproduce

Reported by the owner without steps; the numbered steps below are the obvious reading of the report and have not been run.

1. Open the game client and connect (or load any session that prints long lines of prose: room descriptions, tells, help text).
2. In the terminal width setting choose 80 columns, and look at a line longer than 80 characters.
3. Repeat with 120 columns and with full width.
4. Observe that the wrap point can fall inside a word in all three modes.

Not yet known: whether it affects every kind of line (game output, echoed input, plugin output) or only some, and whether it needs
coloured (ANSI) text.

## Where

- App: `apps/game-client` (the terminal).
- Environment: branch `enhancement/routing-questing`, local dev stack. Browser and exact build not stated by the reporter.

## Evidence

None captured yet. No logs or screenshots, so nothing needed scrubbing. A screenshot of a mid-word break in each mode would help; it
must pass `docs/standards/data-classification.md` first (no character or account names).

## Impact

Affects every user of the terminal in every width mode, on any line long enough to wrap, so reading prose is harder. No workaround
stated. Reported by the owner, who wants it fixed.

## Suspected area (unverified)

- `apps/game-client/src/features/terminal/terminalWidth.ts` (the 80 / 120 / full width modes) and its test.
- `apps/game-client/src/features/terminal/shatteredArchiveTerminal.ts` (the terminal itself) and its test.
- `apps/game-client/src/components/GraphicsSettingsModal.tsx` (where the width mode is chosen).

Not read; named only because they match the width-mode names. It is not known whether the break comes from the terminal's own
hard wrap at the column count, from CSS, or from the text being pre-wrapped before it reaches the terminal.
