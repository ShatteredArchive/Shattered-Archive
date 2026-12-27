# Tech plan: Terminal text breaks mid-word instead of wrapping at word boundaries in every width mode

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-23
Standards: docs/standards/typescript.md (formatting and lint, naming and layout, types, errors, async and state, testing: all decided; no new decision needed) · SCSS: no stylesheet change (the existing `.hint` class is reused)
Data classification: personal (game output passes through the code; nothing is stored or logged by this work)
Edge-case catalog: terminal-write-path.md (TERMW), ansi-color-handling.md (ANSI), persisted-settings-and-defaults.md (SETTINGS), shared-event-bus.md (EVENTBUS), live-stream-views.md (LIVESTRM), game-data-privacy.md (PRIVNAME), connection-lifecycle.md (CONNLIFE), second-window.md (POPOUT)  ·  Classifiers added (user-approved, 2026-12-23): TERMW-01, TERMW-02, TERMW-03

## Goal

In the web game client's terminal, a line that does not fit is wrapped at a word boundary in 80, 120 and full width, by code that runs before `xterm.write` and uses xterm's own cursor controls and column count. The player can choose "Anywhere in the line" (xterm's own hard wrap) in Graphics > Rendering. Text that fits is written byte for byte as before.

Decisions that bind this plan (scope.md, "Decisions recorded"): wrap in code before `t.write`; fold into `2026-11-20_play-area-word-boundary-wrapping`; a selectable setting, not always on; only lines past the column count are wrapped. Owner additions: colours, bells and other non-printable characters do not count toward the column count; the fix uses xterm features, not CSS.

## Out of scope

- CSS (it has no effect on the xterm grid).
- The mobile client, the chat panes, and the pop-out window (`usePopoutWindow.ts` holds no xterm: checked).
- Re-flowing text already on screen when the width or the setting changes (newlines are baked in, accepted in decision 1).
- Changing what the MUD sends, the 80/120/full presets, or a custom width.
- A holdback timer that delays the end of a line (rejected: see W1 After; it would delay prompts).

## Workflows (before and after)

### W1 — Text from the game to the screen    changed by: Phases 1, 3
Before (entry point `features/terminal/shatteredArchiveTerminal.ts:167`, write at `:188`)
```mermaid
flowchart TD
  A["shatteredarchive:write-terminal event (rawText)"] --> B{"omit rule matches (:174)?"}
  B -- yes --> Z["dropped"]
  B -- no --> C["t.write(raw) (:188)"]
  C --> D["xterm hard-wraps at its last column: a word can be cut in two"]
```
After
```mermaid
flowchart TD
  A["shatteredarchive:write-terminal event (rawText)"] --> B{"omit rule matches?"}
  B -- yes --> Z["dropped"]
  B -- no --> M{"wrap mode is word? NEW"}
  M -- "anywhere" --> C["t.write(raw) unchanged"]
  M -- "word" --> W["WordWrapper.write(raw, t.cols) NEW"]
  W --> F{"a character would pass the last column?"}
  F -- "no" --> C2["t.write(text unchanged) CHANGED"]
  F -- "yes, mid-word" --> R["move the word to the next line: reset colours, go to the word's column, erase to end of line, newline, replay the word and its colours NEW"]
  F -- "yes, at a space" --> N["newline instead of the space NEW"]
  R --> C2
  N --> C2
  C --> D["xterm draws"]
  C2 --> D
```

### W2 — Choosing the wrapping    changed by: Phases 2, 3, 4
Before: no choice exists; xterm always hard-wraps (`hooks/useTerminal.ts:69` builds the terminal with no wrap option).
After
```mermaid
flowchart TD
  S["Graphics > Rendering > Line wrapping select NEW (GraphicsSettingsModal.tsx)"] --> P["setTerminalWrapMode: stores only 'anywhere', removes the key for the default NEW"]
  P --> E["shatteredarchive:terminal-wrap-changed event NEW"]
  E --> I["ShatteredArchiveTerminal: wrapper.invalidate() NEW"]
  I --> L["next write: column unknown until the next newline, then wrapping resumes"]
  X["xterm onResize or width change NEW"] --> I
```

## Standards applied

- TypeScript (docs/standards/typescript.md): a new pure helper gets its own camelCase module under `features/terminal/` with its test beside it; no new `any` (the `_core` read in `shatteredArchiveTerminal.ts:94` is the only existing one and stays); storage reads and writes fail safe with `try`/`catch` and no user text in a warning; a subscription returns its unsubscribe and a test proves nothing fires after `detach()`; tests assert concrete behaviour and cover every added branch.
- Formatting and lint: `eslint.config.mjs` and prettier through `pnpm --filter @shatteredarchive/game-client run format`, reviewed with `git diff` and run only over changed files.

## Edit map

All lines are as of 522b0ef2 and re-verified in step 6; the anchor is the identifier at that line.

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `apps/game-client/src/features/terminal/terminalWordWrap.ts` | new | `class WordWrapper` | Pure streaming wrapper: `write(chunk, cols): string`, `invalidate(): void`. Rules in Phase 1 | 1 |
| `apps/game-client/src/features/terminal/terminalWordWrap.test.ts` | new | - | Tests listed in Phase 1 (with a tiny screen simulator for the cursor controls) | 1 |
| `apps/game-client/src/features/terminal/terminalWrapMode.ts` | new | `TERMINAL_WRAP_OPTIONS` | Setting store modelled on `terminalWidth.ts:5-43`: `'word' \| 'anywhere'`, key `shatteredArchive.terminal.wrap.v1`, event `shatteredarchive:terminal-wrap-changed`; default `word`; stores only `anywhere` | 2 |
| `apps/game-client/src/features/terminal/terminalWrapMode.test.ts` | new | - | Tests listed in Phase 2 | 2 |
| `apps/game-client/src/features/terminal/shatteredArchiveTerminal.ts` | 7, 30-35 | `import { getTerminalWidth, ...}`, `private autoScroll` | Import the wrapper and the mode store; add a `wrapper` field and a resize subscription field | 3 |
| same | 41-49 | `public attach(term, fitAddon)` | Fresh `WordWrapper`; subscribe `term.onResize` to `wrapper.invalidate()` inside `try`/`catch` (fakes have none) | 3 |
| same | 51-56 | `public detach()` | Dispose the resize subscription; drop the wrapper state | 3 |
| same | 188 | `t.write(raw);` | `t.write(wrapped)` where `wrapped` is `raw` for `anywhere`, else `this.wrapper.write(raw, t.cols)` | 3 |
| same | 215-218 | `ListenEvent(TERMINAL_WIDTH_CHANGED_EVENT, ...)` | Also `this.wrapper.invalidate()`; add a listener for the wrap-mode event with its own key `ShatteredArchiveTerminal::wrap-changed` that invalidates | 3 |
| `apps/game-client/src/features/terminal/shatteredArchiveTerminal.test.ts` | after 296 (`describe("fixed line width"`) | existing fakes (`makeTerm`, `send`) | New `describe("word wrapping")` cases from Phase 3; existing 25 cases must stay green unchanged (identity) | 3 |
| `apps/game-client/src/components/GraphicsSettingsModal.tsx` | 10-15, 52, 82, 194 | `terminalWidth` imports, `useState<TerminalWidth>`, `setTerminalWidthState(getTerminalWidth())`, `</label>` after the Line width select | Import the mode store; add state, reset it on open; add a "Line wrapping" select after Line width, applying at once, with a `styles.hint` line | 4 |
| `apps/game-client/src/components/GraphicsSettingsModal.test.tsx` | after 244 | `describe("GraphicsSettingsModal — line width"` | New `describe("line wrapping")` cases from Phase 4 | 4 |
| `C:/Projects/Shattered-AI/tools/browser-test/terminal-word-wrap-check.mjs` | new | - | Real-xterm check, sibling repo (see Phase 5) | 5 |
| `docs/game/terminal-wrapping.md` | new | - | Developer doc (wiring, rules, the After diagrams, storage key, event) and a short "what players see" section | 5 |
| `docs/game-client.md` | 385-390 | `### shatteredarchive:write-terminal` | One line: text is word-wrapped before it is written, unless the player chose "Anywhere" | 5 |
| `apps/game-client/src/features/terminal/.ai-context`, `.annotated` | - | `terminalWidth.ts` entry | Entries for the two new modules and the wiring gotchas (invalidate on resize, mode switch, width change) | 5 |
| `apps/game-client/src/components/.ai-context`, `.annotated` | `.annotated:220` | `GraphicsSettingsModal` Purpose line | Mention Line wrapping applies at once like Line width | 5 |
| `docs/game/.ai-context`, `.annotated` | - | - | Entry for `terminal-wrapping.md` | 5 |
| `docs/standards/edge-cases/terminal-write-path.md`, `README.md` | - | - | Already written and indexed (user-approved 2026-12-23) | done |

Documentation impact (`node scripts/check-doc-impact.mjs --files <the files above>`, run 2026-12-23): `docs/themes/creating-a-theme.md` names `GraphicsSettingsModal.tsx` and the two `docs/superpowers/` files (2026-09-14 plan and spec) name it too: each is recorded in test-results.md as `checked, still accurate: <reason>` after being read in Phase 5. The indexes of `features/terminal/` and `components/` are Edit-map rows above. Existing docs: no developer doc for the terminal or the Graphics settings exists (new `docs/game/terminal-wrapping.md`); end-user text is the select's label and hint (owner's choice 2026-12-23: a doc plus one hint line under the select).

## How the wrapper works (the rules Phase 1 builds)

`WordWrapper.write(chunk, cols)` returns the text to give `xterm.write`. It keeps: `col` (cells used on the cursor's line; `null` = unknown; `col === cols` means the last cell is filled and xterm will wrap on the next character), the current word (`raw` text with its zero-width sequences, `width`, `startCol`, the colour sequences active before it), the running colour state, `skipSpaces`, and a carried unfinished escape sequence. It never delays visible text: everything is returned at once.

1. **Counted cells.** A printable character of the Latin range (`0x20-0x7E`, `0xA0-0x2FF`) is one cell. Everything else that takes no cell does not count: C0 and C1 control characters, DEL, BEL, and every escape sequence (SGR colours, OSC titles, charset selects). A character of `0x300` or above (wide, combining, emoji, surrogate halves) makes `col` unknown until the next newline, because xterm's width for it is not known here (TERMW-02).
2. **Escape sequences.** Read whole. An incomplete one at the end of the chunk is carried to the next call (cap 64 characters: past it, release it as text and mark `col` unknown; TERMW-03). SGR (`ESC [ ... m`) updates the colour state (a reset clears it) and is zero width. OSC (ends in BEL or `ESC \`) and charset selects are zero width and pass through. Any other CSI (cursor movement, erase, mode) and any other ESC form: pass through and mark `col` unknown (TERMW-02).
3. **Newline and carriage return.** `\n` passes, `col = 0`, the word ends, `skipSpaces` clears. `\r` passes and sets `col = 0`. A line that exactly fills the width and is then followed by `\n` is untouched (xterm's pending wrap makes no blank line; TERMW-01). Backspace and tab pass and mark `col` unknown.
4. **A space.** Ends the word. At `col === cols` it is replaced by `\r\n` (`col = 0`, `skipSpaces = true`); while `skipSpaces` is set further spaces are dropped; otherwise it passes and `col` advances.
5. **A printable non-space character.** If `col < cols` it passes and joins the current word. If `col === cols` (it would pass the last column): when the current word began after column 0 and is narrower than `cols`, the word is moved: the output is `ESC[0m`, `ESC[<startCol+1>G` (cursor to the word's first column), `ESC[K` (erase to the end of line), `\r\n`, then the colours active before the word and the word's raw text, so the colour state afterwards equals what it was; `col` becomes the word's width. When the word began at column 0, or is as wide as the line, the line is broken where xterm would break it (`\r\n`, no move) and the rest of the word continues on the new line.
6. **Unknown column.** While `col` is `null` the text passes unchanged; the next `\n` makes it known (`0`). A `col` larger than `cols` (the terminal was narrowed) is treated as unknown.
7. **Bounds.** The word's shadow text is dropped (no move is possible) once it exceeds 512 characters; the carried escape sequence is capped at 64 (LIVESTRM-01).

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | TERMW-01 | Text that fits: plain, coloured, with BEL, with an OSC title, a line exactly `cols` wide then `\n`, a prompt with no newline | Output equals input exactly | Phase 1 identity tests; Phase 3 existing 25 cases unchanged |
| E2 | TERMW-01 | Mode is "Anywhere" | `t.write` receives `raw` itself | Phase 3 test |
| E3 | TERMW-02 | Colours, bell, other control characters, OSC | Zero width: a line of 70 visible characters plus any amount of these is not wrapped at 80 (owner requirement) | Phase 1 test with 40 colour changes and BELs inside 79 visible characters |
| E4 | TERMW-02 | Cursor-position/erase CSI, backspace, tab, character `>= 0x300` in the middle of a line | Rest of that line passes unchanged; next line wrapped normally | Phase 1 one test per trigger |
| E5 | TERMW-02 | Terminal resized, or width setting changed, or wrap mode switched, mid-line | `invalidate()`: rest of that line passes unchanged, then wrapping resumes | Phase 3 tests (resize, width event, mode event) |
| E6 | TERMW-03 | Word split across chunks; escape sequence split across chunks (1, 2 and 3 pieces) | Output joined equals output of the unsplit text, split at every position | Phase 1 test over a fixture |
| E7 | TERMW-03 | An ESC that never completes | Released after the 64-character cap, column unknown | Phase 1 test |
| E8 | ANSI-01 | A word holds colour changes and is moved to the next line | The colour state afterwards equals the state before the move; the erase leaves no coloured stub (reset first) | Phase 1 test on the simulator's attributes; Phase 5 real xterm check with a coloured long line |
| E9 | ANSI-02 | OSC ending in BEL, a lone BEL | The OSC is one zero-width unit and the BEL is zero width; neither is dropped or reordered, and the raw stays in the stream | Phase 1 tests |
| E10 | - | A word longer than `cols`, or a word that starts at column 0 | Hard break at the column, as xterm does; no move, no loop | Phase 1 tests |
| E11 | - | A space at the edge, and a run of spaces at a break | One newline replaces the space; the following spaces of that run are dropped; spaces inside a line that fits are kept | Phase 1 tests |
| E12 | - | `cols` is 0, 1, NaN or negative | The text passes unchanged | Phase 1 test |
| E13 | - | A long line fed in one 200,000-character chunk | One pass, bounded word text, no per-character copy of the whole chunk | Phase 1 test (completes, output length is input plus the inserted breaks) |
| E14 | LIVESTRM-01 | The carried sequence and the word's shadow text | Capped (64 and 512); the resize subscription is removed on `detach()` | Phase 1 cap tests; Phase 3 test that after `detach()` a resize event no longer reaches the wrapper |
| E15 | EVENTBUS-01 | New `ListenEvent` on the wrap-mode event | Own key `ShatteredArchiveTerminal::wrap-changed`; a default-key listener registered before and after both hear the event | Phase 3 test |
| E16 | EVENTBUS-02 | Several features write to the terminal | The single `write-terminal` listener is the only thing that feeds the wrapper; every producer (15 files) goes through it | Phase 3 test: two producers interleaved give the same result as one |
| E17 | SETTINGS-01 | Default is `word` | Only `anywhere` is stored; choosing `word` removes the key; a later change of the default reaches a player who never chose | Phase 2 tests |
| E18 | SETTINGS-02 | Stored value compared with the default | Exact string match; `"Word"`, `" word"`, `"1"` read as the default | Phase 2 test |
| E19 | SETTINGS-03 | A mode change while the terminal is running | The running mode is the store's value, not a patched copy; the terminal reads it at each write | Phase 2 and Phase 3 tests (change, then write, no reload) |
| E20 | SETTINGS-04 | Routes that write the setting | Only the select (and the storage read on load; not cloud-synced, no import): the one setter `setTerminalWrapMode` is the single write point | Phase 2 test; Phase 4 test |
| E21 | PRIVNAME-01 | Fixtures, the browser check, any log | Invented text only; nothing the wrapper sees is logged or stored | All tests use invented sentences; Phase 5 `git grep` of the new files for any `console.` call |
| E22 | - | Text copied from the terminal | A wrapped line now copies as two lines (newlines are baked in; accepted with decision 1); stated in the developer doc | Phase 5 doc |
| E23 | - | Auto-scroll off while a word is moved | The write-handler's scroll preservation (`shatteredArchiveTerminal.ts:178-198`) still holds: one `t.write` per event as before | Phase 3 test (existing scroll cases pass; a moved word keeps the saved scrollTop) |
| E24 | - | Consumers of terminal text (text-to-speech, highlighter, omit rules, listings capture) | They read the game events, not the xterm buffer (`buffer.active` is read only at `hooks/useTerminal.ts:168` for scroll position), so baked newlines do not reach them | Checked 2026-12-23; no code path reads the terminal's lines back, so no test is needed beyond Phase 3's write assertions |

Classifiers not applicable: SETTINGS-05 (no data-rewriting migration), SETTINGS-06 (no stored list to seed), SETTINGS-07 (no stored row rebuilt), SETTINGS-08 (no list editor), SETTINGS-09 (no rows keyed by value), SETTINGS-10 (one layer: no per-character override); CONNLIFE-01 to -04 (the wrapper learns only the cursor column and current word, which belong to the screen and correctly outlive a drop; it reads no socket and sends nothing); POPOUT-01 to -03 (the terminal is never drawn in a second window: `hooks/usePopoutWindow.ts` has no xterm reference); PRIVNAME-02 (nothing moves in from another repository); ANSI-01's DSL-code conversion half (no conversion is done, only zero-width recognition).

## Verification toolbox

Package `@shatteredarchive/game-client`, run from `C:/Projects/ShatteredArchive` (no bare `cd`).

- Tests (the package script, already `--runInBand`): `pnpm --filter @shatteredarchive/game-client test`. To run one file, check in Phase 1 which form of the path pattern the script accepts (it already holds `--testPathPatterns apps/game-client`) and record the working command in test-results.md. Keep the output short: `... 2>&1 | grep -E "Tests:|Test Suites:|FAIL|✕"`.
- Typecheck: `pnpm run typecheck` (root script: `tsc -p apps/game-client/tsconfig.json --noEmit`). The game-client package has no `typecheck`, `lint` or coverage script of its own; the root scripts are used.
- Lint: `pnpm run lint` (`eslint . --max-warnings=300`).
- Build: `pnpm --filter @shatteredarchive/game-client run build`.
- Coverage: `pnpm run test:coverage` restricted to the new and changed files (record the exact narrowing used in test-results.md); new code must have every branch executed.
- Doc impact: `node scripts/check-doc-impact.mjs <item folder>` must report 0 unresolved before sign-off.
- Real xterm check (Phase 5): `node C:/Projects/Shattered-AI/tools/browser-test/terminal-word-wrap-check.mjs` against the dev stack the user already runs (`http://localhost:30080/`, per the tool's README); it never starts or stops a server. Progress shots `phase-NN_<name>.png`; the final shots through `saveShowcase`.
- No API endpoint changes: no API checks.

## Phases

### [x] Phase 1 — The pure word wrapper
Goal: a tested `WordWrapper` that turns chunks into wrapped chunks by the rules above; nothing calls it yet.
Depends on: nothing
Workflow: W1 (the wrapping rules)

Work
- [x] 1.1 `apps/game-client/src/features/terminal/terminalWordWrap.ts` (new): `WordWrapper` with `write(chunk, cols)` and `invalidate()`, exactly the seven rules in "How the wrapper works"; exported constants for the two caps; no `any`; no logging.
- [x] 1.2 Tests `terminalWordWrap.test.ts` (new) with a minimal `Screen` helper in the test file that applies the output the way xterm does for the controls used here (printable with pending wrap, `\r`, `\n`, `ESC[<n>G`, `ESC[K`, `ESC[0m` and other SGR kept as text-free attributes) and returns the lines: (a) identity cases E1; (b) a 70-visible-character line with 40 colour changes and BELs is not wrapped at 80 (E3); (c) a word that does not fit is moved whole: lines asserted for 80, 120 and 20 columns (E10 hard break too); (d) a space at the edge is replaced by one newline, a run of spaces is dropped at the break, spaces inside a fitting line stay (E11); (e) each of cursor-position, backspace, tab, a character at or above `0x300` mid-line passes the rest of the line unchanged and the next line is wrapped (E4); (f) the split fixture at every position and in three pieces equals the unsplit output (E6); never-completing ESC released at the cap (E7); (g) a coloured word that is moved keeps its colours and leaves no stub (E8); (h) OSC with BEL and lone BEL (E9); (i) `cols` of 0, 1, NaN, negative (E12); (j) one 200,000-character chunk completes and the output length is input plus inserted breaks (E13); (k) the word shadow cap: a word with more than 512 characters of zero-width sequences is not moved but still breaks correctly (E14); (l) `invalidate()` mid-line then newline, then wrapping resumes. Every branch of the class is executed.
- [x] 1.3 Record in test-results.md the working command to run one test file.

Sign-off
- [x] 1.S Exit gate verified (2026-12-23, run together with Phase 3 after the quest-tool item compiled again) and recorded in test-results.md: build · typecheck · lint · all tests of `@shatteredarchive/game-client` · coverage of `terminalWordWrap.ts` (every branch) · no API or UI check in this phase · doc-impact check not yet due (Phase 5) · the W1 After rules match the module as built

State on exit: the module exists and is tested but is not imported anywhere; the app behaves exactly as before.

### [x] Phase 2 — The wrap-mode setting store
Goal: the choice between word wrapping and xterm's own wrap is stored, read and announced, with word as the default.
Depends on: nothing (parallel to Phase 1)
Workflow: W2

Work
- [x] 2.1 `terminalWrapMode.ts` (new), modelled on `terminalWidth.ts:5-43`: `TERMINAL_WRAP_OPTIONS = ['word', 'anywhere']`, `parseTerminalWrapMode` (exact match, anything else is `word`), `getTerminalWrapMode`, `setTerminalWrapMode` (stores `anywhere` only, removes the key for `word`; announces the change once; `try`/`catch` on storage), `TERMINAL_WRAP_STORAGE_KEY = 'shatteredArchive.terminal.wrap.v1'`, `TERMINAL_WRAP_CHANGED_EVENT = 'shatteredarchive:terminal-wrap-changed'`.
- [x] 2.2 Tests `terminalWrapMode.test.ts` (new), shaped like `terminalWidth.test.ts` (each case loads its own module copy): default is `word` with nothing stored (E17); choosing `anywhere` stores it and survives a reload; choosing `word` removes the key and an old stored `word` value is read as `word`; `"Word"`, `" word"`, `"1"` read as the default (E18); the change is announced once and a repeat is quiet; blocked storage still works for the page; a value changed while running is what `getTerminalWrapMode()` returns without reload (E19).

Sign-off
- [x] 2.S Exit gate verified (2026-12-23, run together with Phases 3-5) and recorded in test-results.md: build · typecheck · lint · all package tests · coverage of `terminalWrapMode.ts` · no API or UI check · the W2 store step matches the module

State on exit: the store exists and is tested; nothing reads it yet.

### [x] Phase 3 — Wire the wrapper into the terminal
Goal: every line written to the terminal is word-wrapped in word mode and untouched in "Anywhere" mode; the wrapper is kept honest across resizes, width changes and mode switches.
Depends on: Phases 1 and 2
Workflow: W1, W2

Work
- [x] 3.1 `shatteredArchiveTerminal.ts:7` and `:30-35`: import `WordWrapper`, `getTerminalWrapMode`, `TERMINAL_WRAP_CHANGED_EVENT`; add the `wrapper` and `offResize` fields.
- [x] 3.2 `shatteredArchiveTerminal.ts:41-49` (`attach`): new `WordWrapper`; `term.onResize(() => wrapper.invalidate())` in a `try`/`catch`, keeping the returned disposable.
- [x] 3.3 `shatteredArchiveTerminal.ts:51-56` (`detach`): dispose the resize subscription, drop the wrapper state.
- [x] 3.4 `shatteredArchiveTerminal.ts:188`: `t.write(...)` receives `raw` for `anywhere`, otherwise `this.wrapper.write(raw, t.cols)`.
- [x] 3.5 `shatteredArchiveTerminal.ts:215-218`: the width listener also calls `this.wrapper.invalidate()`; a new `ListenEvent(TERMINAL_WRAP_CHANGED_EVENT, ..., { key: 'ShatteredArchiveTerminal::wrap-changed' })` invalidates.
- [x] 3.6 Tests in `shatteredArchiveTerminal.test.ts`, new `describe("word wrapping")` using the existing fakes (`makeTerm`, `send`; the fake gets `cols` and an `onResize` that stores its handler): the existing 25 cases pass unchanged (E1); a long line written to a 20-column fake is received by `t.write` as the wrapped text (the simulator from Phase 1 is exported from a test helper or the expected string is asserted directly); "Anywhere" passes `raw` itself (E2); switching the mode mid-line and a width event and a fired resize each invalidate (E5); after `detach()` a fired resize handler is disposed and the next attach starts clean (E14); a default-key listener registered before and after the terminal's both hear the wrap event (E15); two producers interleaved give the same result as one (E16); a moved word with auto-scroll off keeps the saved scrollTop (E23); mode changed while running takes effect on the next write (E19).

Sign-off
- [x] 3.S Exit gate verified (2026-12-23) and recorded in test-results.md: build · typecheck · lint · all package tests (the 25 existing cases of the file included) · coverage of the changed lines · no API check · UI check is Phase 5 (the jsdom fake cannot draw xterm) · the W1 After diagram matches the code

State on exit: word wrapping is live by default; there is no Graphics control for it yet, so "Anywhere" can only be set through storage.

### [x] Phase 4 — The Graphics "Line wrapping" select
Goal: the player can choose word wrapping or "Anywhere in the line" in Graphics > Rendering, applied at once.
Depends on: Phase 3
Workflow: W2

Work
- [x] 4.1 `GraphicsSettingsModal.tsx:10-15`: import the store; `:52`: `useState<TerminalWrapMode>` from `getTerminalWrapMode()`; `:82`: reset it on open; after the Line width `</label>` (`:194`): a labelled `<select>` "Line wrapping" with options "At word boundaries" and "Anywhere in the line", `onChange` sets state and calls `setTerminalWrapMode`, outside the Save/Discard draft like Line width; under it `<div className={styles.hint}>` with: "Moves a word that does not fit to the next line. Applies to new text; lines already shown stay as they are."
- [x] 4.2 Tests in `GraphicsSettingsModal.test.tsx`, new `describe("GraphicsSettingsModal — line wrapping")` modelled on `:205-244`: offers the two options with the word option selected by default; choosing "Anywhere" is stored at once and Save stays disabled (E20); reopening shows the stored choice; the hint text is shown; choosing the default again removes the stored key.
- [x] 4.3 UI check: with the stack the user runs, a Playwright shot of Graphics > Rendering showing the new select and hint, `phase-04_line-wrapping-select.png` in `screenshots/incremental/`.

Sign-off
- [x] 4.S Exit gate verified (2026-12-23) and recorded in test-results.md: build · typecheck · lint · all package tests · coverage of the changed lines · UI check done · doc-impact check due in Phase 5 · the W2 After diagram matches the behaviour

State on exit: the feature works end to end; documentation and the real-xterm check remain.

### [x] Phase 5 — Real xterm check, documentation, full gate
Goal: the behaviour is proved in a real xterm at 80, 120 and full width, the documentation is in place, and the whole package is green.
Depends on: Phase 4
Workflow: W1, W2 (After diagrams move into the developer doc)

Work
- [x] 5.1 `C:/Projects/Shattered-AI/tools/browser-test/terminal-word-wrap-check.mjs` (new, sibling repo; page opening and `saveShowcase` as in the existing scripts such as `autopilot-pause-check.mjs`): at 80, 120 and full width, dispatch invented long sentences through `window.dispatchEvent(new CustomEvent('shatteredarchive:write-terminal', { detail: { rawText } }))` (the dispatcher's own shape, `event-dispatcher.ts:80-95`), including a coloured long line and a line exactly as wide as the terminal; read the rows from `.xterm-rows`; assert every word of the fixture appears whole in one row in word mode (and that at least one word is cut in "Anywhere" mode), that the exact-width line makes no blank row, and that no row after the first starts with a space. If the terminal needs a connection to mount, record how it was reached in test-results.md.
- [x] 5.2 Screenshots: `phase-05_wrap-80.png`, `phase-05_wrap-120.png`, `phase-05_wrap-full.png` as progress shots; final-state `showcase_01_word-wrap-80.png`, `showcase_02_word-wrap-120.png`, `showcase_03_word-wrap-full.png` and `showcase_04_line-wrapping-select.png` through `saveShowcase` with captions (what to look at: a long sentence whole at the line's end).
- [x] 5.3 `docs/game/terminal-wrapping.md` (new): developer section (files, the rules, the two storage/event names, the W1 and W2 After diagrams, why newlines are baked in and that copying a wrapped line gives two lines (E22), how to add a producer: nothing, the single listener) and a "what players see" section; `docs/game-client.md:385-390` one line; indexes: `features/terminal/.ai-context` and `.annotated`, `components/.ai-context` and `.annotated`, `docs/game/.ai-context` and `.annotated`.
- [x] 5.4 Record `checked, still accurate: <reason>` in test-results.md for `docs/themes/creating-a-theme.md`, `docs/superpowers/plans/2026-09-14-custom-hud-layout.md` and `docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md` after reading each (they name `GraphicsSettingsModal.tsx`), and `git grep` the new source files for `console.` (E21).
- [x] 5.5 Close the loop with the earlier proposal: the owner folded `2026-11-20_play-area-word-boundary-wrapping` into this work; say in test-results.md what that item still wants (its 120-character split option is covered by the existing 120 width; its mobile question is not), and leave the move of that folder to the owner.

Sign-off
- [x] 5.S Exit gate verified (2026-12-23) and recorded in test-results.md: build · typecheck · lint · all tests of `@shatteredarchive/game-client` · coverage of all new code · real-xterm check passes at all three widths · `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved · the After diagrams in `docs/game/terminal-wrapping.md` match the behaviour as built

State on exit: finished; ready for the owner's sign-off testing.

### [x] Phase 6 — Fix: a wrapped line must not end flush at the last column (owner finding, 2026-12-23)
Goal: a line the wrapper breaks never ends with a word in the last column (one column stays free), while a line the game itself ends there is left alone.
Depends on: Phase 5
Workflow: W1 (the After diagram gains the "word that ended in the last column" branch)

Work
- [x] 6.1 `terminalWordWrap.ts`: `Word.cut` (replay length when the word ended at a space held in the last column), `space()` keeps the word known while the space is held, `overflow()` moves that word with the spaces it had (up to one free column) when text follows; not moved when it starts the line, cannot be replayed, or leaves no room for the space (width = cols - 1).
- [x] 6.2 Tests in `terminalWordWrap.test.ts` (7 new cases, one fixture line added to the chunk-split test): the move, the kept spaces, the game-ended line untouched (TERMW-01), the whole-line word, the no-room case, colours of the word and a colour code after the spaces (ANSI-01), chunk cuts at every position and in three pieces (TERMW-03).
- [x] 6.3 UI check: `terminal-word-wrap-check.mjs` gains "no wrapped row ends in the last column" and "a word that ends in the last column moves to the next row when text follows" at 80, 120 and full; the showcase text gains a line that triggers it; showcase shots retaken.
- [x] 6.4 Docs and indexes: `docs/game/terminal-wrapping.md` (players' text, the rules, the W1 diagram), `features/terminal/.annotated`.

Sign-off
- [x] 6.S Exit gate verified (2026-12-23) and recorded in test-results.md: build · typecheck · lint · all tests of `@shatteredarchive/game-client` · coverage of `terminalWordWrap.ts` · real-xterm check passes at all three widths · the W1 After diagram matches the code

State on exit: finished; ready for the owner's sign-off testing.

## Risks and rollback

- **Rollback:** the setting. "Anywhere in the line" restores xterm's own wrap with no code removed; reverting Phase 3 line `:188` alone does the same for everyone.
- **Default is `word`.** The owner asked for a choice and the bug is the current behaviour, so the default fixes the bug for everyone. If the owner wants the default to be "Anywhere", only `terminalWrapMode.ts` changes (and its tests).
- **Mode names and the hint wording** were chosen here ("At word boundaries", "Anywhere in the line"); the owner can reword at sign-off.
- **Real xterm vs the jsdom fakes.** Jest cannot run xterm, so the cursor-move step (go to the word's column, erase, newline, replay) is proved on a simulator in Phase 1 and on the real terminal only in Phase 5. If the real check shows xterm treating the pending-wrap cursor differently, the move step is the one place to fix; a fallback is to hold the last word back until the next space, which adds a delay to prompts and was rejected for that reason.
- **Baked newlines** do not reflow when the pane is resized, and a copied wrapped line is two lines (E22); accepted by the owner with decision 1.
- **Characters at or above `0x300`** make the rest of their line fall back to xterm's wrap; the MUD's text is Latin, so this is a safety net.
- **The check script lives in a sibling repository** (`Shattered-AI`); the work item cannot commit there, so the owner commits that file.

## Plan amendments

- A1 (2026-12-23, Phase 5, minor): the real-xterm check serves the built client by request interception on a loopback origin (the pattern of voice-dictation-check.mjs) instead of using the running dev stack, which was not reachable at localhost:30080 and serves a prebuilt image. The plan's Phase 4 UI shot (4.3) is taken by the same script. No behaviour or scope change.
- A2 (2026-12-23, Phase 5, minor): the check's coloured line uses a plain red (`ESC[31m`) because xterm draws bold red as bright red (class xterm-fg-9), which would have made the colour assertion read the wrong class. No behaviour change.

- A3 (2026-12-23, new Phase 6, approved by user): after testing, the owner reported that the break still leaves the word against the column limit, so it looks cut off. Of the options offered (flush at the last column / text touching the pane edge / a word still split) they chose "Lines end flush at the last column". Original rule (Phase 1): a word is moved only when a character would pass the last column. New rule: a word that ends exactly in the last column is moved too when text follows. A line the game ends there itself (newline next) is unchanged, as decision 4 requires. Wider impact: only `terminalWordWrap.ts` and its tests, the check script, the doc and the index; no storage key, event or caller changes.

## Progress log

- 2026-12-23: plan written against 522b0ef2.
- 2026-12-23: moved to active; baseline recorded. Phase 1 (terminalWordWrap.ts, 53 tests) and Phase 2 (terminalWrapMode.ts, 8 tests) written and green on their own files (coverage, eslint, typecheck of these files clean). Full-suite gate NOT run green: the owner's quest-tool item is mid-edit (questbot.plugin.ts passes persistConfig that QuestHost does not declare), so questEngine.test.ts and questbot.plugin.routes.test.ts do not compile and the typecheck/build fail in those files. Owner chose to wait for that item; sign-off boxes 1.S and 2.S stay unticked; Phase 3 not started.
- 2026-12-23: Phases 4 and 5 done. Select + hint in Graphics (4 tests), real-xterm check passes at 80, 120 and full width (33 checks), docs and indexes written, final gate green: 449/449 suites, 7652 tests, typecheck, build, eslint. Owner sign-off pending.
- 2026-12-23: the quest-tool item compiles again (typecheck clean). Phase 3 done: wrapper wired into ShatteredArchiveTerminal (write path, onResize, width and wrap-mode events, detach), 10 new tests in shatteredArchiveTerminal.test.ts (35/35); mutation check: removing the listener key makes the EVENTBUS-01 test fail. Combined gate for Phases 1-3: typecheck OK, build OK, eslint OK, full suite 7633/7634 (the one failure, questing/questController.test.ts, is the other item's file under edit; it passes alone, 25/25).
- 2026-12-23: owner finding (lines end flush at the last column). Phase 6 added and done: word kept known while spaces are held and moved with the next line; 60 wrapper tests, real-xterm check 36 checks at 80/120/146, full suite 7737/7737 in 453 suites, typecheck, build and eslint clean. Owner sign-off pending.
- 2026-12-23: classifier TERMW-04 (a break the client adds leaves text against the right edge) proposed and approved by the user; added to the catalog. Sign-off question: "Not testing yet".

## Plan sign-off
- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved (see test-results.md, Final state)
- [x] The After diagrams are in the developer doc(s) (docs/game/terminal-wrapping.md) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
