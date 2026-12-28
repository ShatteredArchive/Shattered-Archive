# Terminal word wrapping

The game client's terminal is xterm.js. xterm has no word wrap: a line that runs past the last column is cut there, in the middle of a word. The client therefore
wraps the text itself, just before it reaches xterm, and the player can switch that off in Graphics > Rendering > Line wrapping.

## What players see

Graphics > Rendering has a **Line wrapping** choice under **Line width**:

- **At word boundaries** (the default): a word that does not fit at the end of a line moves to the next line, in 80 columns, 120 columns and full width. A line the
  client breaks never ends in the last column: a word that would end exactly there moves down too, so the text does not look cut off at the edge. A line the game
  itself ends in the last column is left as it is.
- **Anywhere in the line**: xterm's own behaviour; a line is cut at the last column, even inside a word.

The choice applies at once and is remembered in the browser. It applies to new text; lines already on the screen stay as they are, also when the width or the
choice changes. Copying text that was wrapped gives two lines, not one, because the line break is part of the text on screen.

## Files (`apps/game-client/src/features/terminal/`)

| File | Role |
|---|---|
| `terminalWordWrap.ts` | `WordWrapper`: `write(chunk, cols)` returns the text to give xterm; `invalidate()` says the column can no longer be trusted. Pure, no xterm import |
| `terminalWrapMode.ts` | The choice (`'word'` or `'anywhere'`): `getTerminalWrapMode`, `setTerminalWrapMode`, `parseTerminalWrapMode`; storage key `shatteredArchive.terminal.wrap.v1`; event `shatteredarchive:terminal-wrap-changed` |
| `shatteredArchiveTerminal.ts` | The one place text is written to xterm; owns the `WordWrapper` and keeps it honest |
| `../../components/GraphicsSettingsModal.tsx` | The select and its one-line explanation |

Every feature that shows text in the terminal emits `shatteredarchive:write-terminal` (`docs/game-client.md`); the `ShatteredArchiveTerminal` singleton is its only
listener, so a new producer needs nothing to get its text wrapped.

## How it works

`WordWrapper` counts the cursor column from the text it passes on and keeps the word being written. Nothing is held back: text is returned as it arrives, so a
prompt with no newline still shows at once. When a printable character would pass the last column:

- at a space: the spaces are held, not written. If a newline follows they are written back untouched. If text follows, the spaces are dropped and one newline is
  written instead, and the word that ended in the last column is moved with the next line (same controls as below, followed by the spaces it had, up to one free
  column), so a line the wrapper broke never ends in the last column. A word that starts the line, or leaves no room for the space, is not moved;
- inside a word that began after column 0 and is narrower than the line: the word is moved with xterm's own cursor controls: reset colours, go to the word's
  column (`CSI n G`), erase to the end of the line (`CSI K`), newline, then the colours that were active before the word and the word itself;
- a word that starts the line, or is longer than a line, is broken where xterm would break it.

Only what takes a cell counts. Colours (SGR), bells, other control characters, OSC titles and character-set selects take none. Anything the counter cannot
follow (a cursor-moving escape sequence, backspace, tab, a character from U+0300 up) makes the column unknown until the next newline; while it is unknown the text
passes unchanged. An escape sequence cut between two chunks is carried to the next one (up to 64 characters). Text that needs no change comes out byte for byte as
it went in.

```mermaid
flowchart TD
  A["shatteredarchive:write-terminal event (rawText)"] --> B{"omit rule matches?"}
  B -- yes --> Z["dropped"]
  B -- no --> M{"wrap mode is word?"}
  M -- "anywhere" --> C["t.write(raw) unchanged"]
  M -- "word" --> W["WordWrapper.write(raw, t.cols)"]
  W --> F{"a character would pass the last column?"}
  F -- "no" --> C2["t.write(text unchanged)"]
  F -- "yes, mid-word" --> R["move the word: reset colours, go to the word's column, erase to end of line, newline, replay the word and its colours"]
  F -- "yes, after a word that ended in the last column" --> E["move that word too, with its spaces: it no longer ends at the edge"]
  F -- "yes, at a space" --> N["newline instead of the space"]
  R --> C2
  E --> C2
  N --> C2
  C --> D["xterm draws"]
  C2 --> D
```

```mermaid
flowchart TD
  S["Graphics > Rendering > Line wrapping select"] --> P["setTerminalWrapMode: stores only 'anywhere', removes the key for the default"]
  P --> E["shatteredarchive:terminal-wrap-changed event"]
  E --> I["ShatteredArchiveTerminal: wrapper.invalidate()"]
  I --> L["next write: column unknown until the next newline, then wrapping resumes"]
  X["xterm onResize or width change"] --> I
```

## Gotchas

- **Whoever moves the cursor or the width must call `wrapper.invalidate()`.** `ShatteredArchiveTerminal` does it on xterm's `onResize`, on the width-changed event and on
  the wrap-mode event. A new feature that resizes the terminal or changes how it lays out text needs to do the same, or lines are mangled until the next newline.
- The wrap-mode listener has its own key (`ShatteredArchiveTerminal::wrap-changed`); the event dispatcher keeps one listener per key, so a listener added with the
  default key on the same event would replace it (`docs/standards/edge-cases/shared-event-bus.md`, EVENTBUS-01).
- Newlines are baked into the text, so xterm cannot re-flow earlier output when the pane is resized (accepted when the work was planned).
- The setting stores only the non-default value, so a later change of the default reaches players who never chose (SETTINGS-01).
- Features that read the game's text (text-to-speech, highlighter, omit rules, listing captures) listen to the game events, not to the xterm buffer, so the added
  line breaks never reach them; the buffer is read only for the scroll position (`hooks/useTerminal.ts`).
- Rules for anything else that rewrites text before xterm: `docs/standards/edge-cases/terminal-write-path.md` (TERMW).

## Tests

- `terminalWordWrap.test.ts`: the wrapper on a minimal screen that applies the controls as xterm does (identity, colours and bells not counted, moves, hard breaks,
  split chunks at every position, unknown column, limits).
- `terminalWrapMode.test.ts`: default, storage, strict parsing, the change event, blocked storage.
- `shatteredArchiveTerminal.test.ts`, "word wrapping": the wiring (write path, resize, width change, mode switch, detach, listener key, scroll position).
- `GraphicsSettingsModal.test.tsx`, "line wrapping": the select.
- A check in a real xterm, at 80, 120 and full width, through the real Graphics window: `node C:/Projects/Shattered-AI/tools/browser-test/terminal-word-wrap-check.mjs`
  (serves the built client from `apps/game-client/dist`; start nothing, sign in to nothing).
