# Test results: terminal words break mid-word

Package: `@shatteredarchive/game-client` · branch `enhancement/routing-questing` · planned against 522b0ef2

Narrowing a run to one file: the package script holds `--testPathPatterns apps/game-client`, so extra patterns add to it and run everything. A narrow run
uses the root config with the bounded flag: `pnpm exec jest --config jest.config.cjs --runInBand --testPathPatterns "<path regex>"` from
`C:/Projects/ShatteredArchive` (the form `docs/claude/working-posture.md` allows). Whole-package runs use `pnpm --filter @shatteredarchive/game-client test`.

## Baseline (2026-12-23, before Phase 1)

Commands: `pnpm run typecheck`; `pnpm --filter @shatteredarchive/game-client test`
Results: typecheck OK · tests 7464 passed, 1 failed, of 7465 (441 of 442 suites). The one failure, `features/plugins/core-plugins/senderClasses.test.ts`,
belongs to the other active item (`2026-12-23_quest-tool-window-and-shadow-route-fixes`): the owner was editing that file and `questbot.plugin.ts`
during the run (`git status` shows both modified); run alone a few minutes later it passes (14/14). Not caused by this work, not touched by it.
Lint and build baselines are not separate: the plan's gates run lint over the changed files and the build at the end of each phase.

## Phase 1 — The pure word wrapper (2026-12-23)

Commands: `pnpm exec jest --config jest.config.cjs --runInBand --coverage --coverageReporters=text --collectCoverageFrom=<terminalWordWrap.ts> --testPathPatterns "apps/game-client/src/features/terminal/terminalWordWrap"`; `pnpm exec eslint <4 new files>`; `pnpm run typecheck`
Results (this file): tests 53/53 · coverage terminalWordWrap.ts: statements 99.28 · branches 100 · lines 100 · lint OK · typecheck OK
Tests added: `terminalWordWrap.test.ts` (53 cases, on a minimal screen that applies the controls as xterm does)
Edge cases covered: E1 (11 identity cases, plus the exact-width line followed by a newline gaining no blank row) · E3 (64 visible characters under 176 characters of codes, not wrapped) ·
E4 (cursor position, backspace, tab, wide character, `ESC c`: the rest of the line unchanged, the next line wrapped; invalidate; narrowed terminal; held spaces before a cursor sequence) ·
E6 (the fixture split at every position, and in three pieces; a short unfinished sequence held; an OSC cut right after its ESC held) · E7 (an ESC that never completes, released past the 64 cap) ·
E8 (moved coloured word keeps its colour, erase made with no colour, colour state after the move equals the state before; colours inside the word; bare reset and reset-with-more; style cap) ·
E9 (OSC with BEL, OSC with ESC backslash, charset select, a bell in a moved word rung once) · E10 (word longer than the line; word that starts the line) ·
E11 (one newline for the spaces at the edge, the run dropped; held spaces written back before a newline or a return) · E12 (cols 0, 1, NaN, -5, Infinity, and wrapping again after) ·
E13 (one 200,000-character chunk, no word cut) · E14 (the replay cap of 512: an over-long word is broken, not moved). TERMW-01, -02, -03 and ANSI-01, -02 proven as above.
Classifiers proposed / approved and added / declined: TERMW-01, -02, -03 approved and added at plan time (docs/standards/edge-cases/terminal-write-path.md)
API: none in this phase · Incremental screenshots: none (no UI)
Docs: none in this phase (owned by Phase 5) · Skipped verification: none

## Phase 2 — The wrap-mode setting store (2026-12-23)

Commands: as Phase 1, for `terminalWrapMode` · Results: tests 8/8 · coverage terminalWrapMode.ts: statements 100 · branches 100 · lines 100 · lint OK · typecheck OK
Tests added: `terminalWrapMode.test.ts` (8 cases)
Edge cases covered: E17 (only `anywhere` is stored; choosing `word` removes the key; default `word`) · E18 (`"Anywhere"`, `" word"`, `"1"`, null, undefined read as the default) ·
E19 (the running value is the store's value at once, no reload) · announced once with the mode, quiet for the same value · blocked storage keeps the choice for the page (get, set and remove all throwing).
Classifiers proposed / approved and added / declined: none · API: none · Incremental screenshots: none · Docs: none (Phase 5) · Skipped verification: none

## Phase 3 — Wire the wrapper into the terminal (2026-12-23)

Gate for Phases 1, 2 and 3 together (the Phase 1-2 gate was paused until the quest-tool item compiled; both phases only added unreferenced files, so one full run covers them).
Commands: `pnpm run typecheck`; `pnpm --filter @shatteredarchive/game-client test`; `pnpm --filter @shatteredarchive/game-client run build`; `pnpm exec eslint <changed files>`; narrow runs with `pnpm exec jest --config jest.config.cjs --runInBand --testPathPatterns ...`
Results: typecheck OK · build OK · eslint OK · full suite 7633 passed, 1 failed of 7634 (448 of 449 suites): the failure, features/questing/questController.test.ts, belongs to the quest-tool item, was being edited during the run, and passes alone (25/25); not touched by this work · coverage shatteredArchiveTerminal.ts: statements 99.29, branches 98.46, lines 100 (the one uncovered branch is the existing _windowEventsRegistered guard, line 189, not changed here)
Tests added: shatteredArchiveTerminal.test.ts, describe "word wrapping", 10 cases (35 in the file; the 25 existing are unchanged and green)
Edge cases covered: E1 (the 25 existing cases pass with the wrapper live; text that fits and a prompt come out unchanged) · E2 + E19 (Anywhere passes the text as it is; a mode change takes effect at the next write) · E5 (a resize, a width change and a mode switch each make the rest of the line pass unchanged) · E14 (the resize subscription is disposed once on detach; a failing dispose does not throw; a new terminal starts at column zero) · E15 (a default-key listener added on the wrap event leaves the terminal's own working; mutation check: without the listener key the test fails) · E16 (pieces written by two sources equal one write) · E23 (one write, scroll position kept with auto-scroll off) · a terminal with no onResize attaches
Classifiers proposed / approved and added / declined: none new
API: none · Incremental screenshots: none (jsdom cannot draw xterm; the real-terminal check is Phase 5) · Docs: owned by Phase 5 · Skipped verification: none

## Phase 4 — The Graphics "Line wrapping" select (2026-12-23)

Gate run together with Phase 5 (same full suite, below).
Tests added: GraphicsSettingsModal.test.tsx, describe "line wrapping", 4 cases (24 in the file): the two options with word boundaries chosen by default; a choice applies at once, Save stays disabled, only the non-default value is stored and choosing the default removes it (E20: the select is the single write route, through setTerminalWrapMode); the stored choice is shown on open; the hint is shown and tied to the select with aria-describedby.
Edge cases covered: E17, E20 (through the select) · SETTINGS-04 route list: the select, the storage read on load (no cloud sync, no import)
Incremental screenshots: phase-04_line-wrapping-select.png (opened and looked at: the select sits under Line width with "At word boundaries" chosen and the explanation below)
Docs: owned by Phase 5 · Skipped verification: none

## Phase 5 — Real xterm check, documentation, full gate (2026-12-23)

Commands: `node C:/Projects/Shattered-AI/tools/browser-test/terminal-word-wrap-check.mjs --shots <item>/screenshots/incremental` (and with `--showcase` for the final shots), after `pnpm --filter @shatteredarchive/game-client run build`
How the page was reached: the dev stack was not reachable at localhost:30080 (it serves a prebuilt image), so the script serves apps/game-client/dist on a loopback origin by request interception and cuts every other request and every WebSocket (amendment A1); the game is never connected; the Line width and Line wrapping are chosen through the real Graphics window; text goes in through the shatteredarchive:write-terminal event and rows are read back from xterm's DOM.
Results: 33 checks pass, 0 fail, no page errors. Per width (80, 120, full): the terminal has the expected column count (80, 120, 146 here); all 40 invented words stand whole on one row; no row is wider than the terminal or starts with a space; the long line takes more than one row; a line exactly as wide as the terminal gains no blank row; a red line keeps its colour on every row, moved words included (xterm-fg-1), and its words are whole; in 80 and 120 columns "Anywhere in the line" does cut a word (so the check can fail) and text that fits is unchanged.
Edge cases covered in a real xterm: E1, E2, E8 (colour kept, no stub), E10, E11, TERMW-01 (exact-width line, no blank row), ANSI-01.
Incremental screenshots (progress, git-ignored): phase-04_line-wrapping-select.png, phase-05_wrap-80.png, phase-05_wrap-120.png, phase-05_wrap-full.png
Final showcase screenshots (shipped with the PR): showcase_01_word-wrap-80.png, showcase_02_word-wrap-120.png, showcase_03_word-wrap-full.png, showcase_04_line-wrapping-select.png (each opened and looked at; no phase-* file in showcase/, no showcase_* file in incremental/)
Docs: developer doc and player section: docs/game/terminal-wrapping.md (new, with the two After diagrams of W1 and W2 as built); docs/game-client.md (the write-terminal event, one sentence); end-user text: the select's label and hint (owner's choice: a doc plus one hint line). Indexes: apps/game-client/src/features/terminal/.annotated and .ai-context; apps/game-client/src/components/.annotated; docs/game/.annotated and .ai-context.
Skipped verification: none

### Documentation impact, resolved (node scripts/check-doc-impact.mjs --files <this item's files>; the item-folder mode also lists the other active items' changes in the same working tree)
- docs/themes/creating-a-theme.md: checked, still accurate: it names GraphicsSettingsModal.tsx only for the Theme select on the Layout tab (line 84), which this work did not touch.
- docs/superpowers/plans/2026-09-14-custom-hud-layout.md: checked, still accurate: a historical plan about the Layout section and theme selector of the same modal; nothing in it describes the Rendering section.
- docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md: checked, still accurate: a historical design for the Layout tab; the Rendering section is not described.
- apps/game-client/src/features/terminal/: index updated (.annotated entries for terminalWordWrap.ts and terminalWrapMode.ts, .ai-context note on invalidate() and the write path).
- apps/game-client/src/components/: index updated (.annotated line for GraphicsSettingsModal.tsx now names Line wrapping).

### Folded proposal (plan item 5.5)
2026-11-20_play-area-word-boundary-wrapping (proposed, not moved: the owner folds it into this item): it wanted word-boundary wrapping of the play area and an optional split at 120 characters. This work delivers the word-boundary wrapping, with a choice to turn it off. Its "split at 120" is covered by the existing 120-column Line width. Its mobile question (does the mobile app get it) and its unknown about the text-to-speech plugin are not part of this work: the speech and highlighter plugins read game events, not xterm's buffer, so they never see the added line breaks (checked in the code, E24). Moving or closing that folder is left to the owner.

## Final state (2026-12-23)

Commands: `pnpm run typecheck`; `pnpm --filter @shatteredarchive/game-client run build`; `pnpm --filter @shatteredarchive/game-client test`; `pnpm exec eslint apps/game-client/src/features/terminal apps/game-client/src/components/GraphicsSettingsModal.tsx apps/game-client/src/components/GraphicsSettingsModal.test.tsx`
Results: typecheck OK · build OK · tests 7652/7652 in 449/449 suites (the full package, after the quest-tool item compiled and settled) · eslint: 0 errors, 1 warning (react-hooks/set-state-in-effect at GraphicsSettingsModal.tsx:94, the existing reset-on-open effect that already held the Line width state, not new) · coverage: terminalWordWrap.ts 99.28 statements / 100 branches / 100 lines; terminalWrapMode.ts 100/100/100; shatteredArchiveTerminal.ts 99.29 / 98.46 / 100 (the one uncovered branch is the existing _windowEventsRegistered guard); GraphicsSettingsModal.tsx: every added line and branch executed (the uncovered lines, 55-72 and 169, are the existing window-resize effect and the layout section)
Doc impact: 0 unresolved after the entries above (3 docs checked still accurate, 2 indexes updated)
Files changed in ShatteredArchive: apps/game-client/src/features/terminal/terminalWordWrap.ts, terminalWordWrap.test.ts, terminalWrapMode.ts, terminalWrapMode.test.ts (all new); shatteredArchiveTerminal.ts, shatteredArchiveTerminal.test.ts, .annotated, .ai-context (changed); apps/game-client/src/components/GraphicsSettingsModal.tsx, GraphicsSettingsModal.test.tsx, .annotated (changed); docs/game/terminal-wrapping.md (new), docs/game/.annotated, docs/game/.ai-context, docs/game-client.md (changed); docs/standards/edge-cases/terminal-write-path.md (new, TERMW-01..03), docs/standards/edge-cases/README.md (index row)
File in the sibling repo (the owner commits it): C:/Projects/Shattered-AI/tools/browser-test/terminal-word-wrap-check.mjs (new)
Workflow diagrams: the After diagrams of W1 and W2, as built, are in docs/game/terminal-wrapping.md.

### Incremental screenshots (progress, git-ignored)
phase-04_line-wrapping-select.png, phase-05_wrap-80.png, phase-05_wrap-120.png, phase-05_wrap-full.png

### Final showcase screenshots (shipped with the PR)
showcase_01_word-wrap-80.png, showcase_02_word-wrap-120.png, showcase_03_word-wrap-full.png, showcase_04_line-wrapping-select.png

### Findings that belong to another item (the item-folder mode reads the whole working tree)
- apps/game-client/src/features/plugins/ , apps/game-client/src/features/worldmap/ , apps/game-client/src/pages/ : unrelated change: 2026-12-23_quest-tool-window-and-shadow-route-fixes (registry.ts, normalizePluginModule.ts, MainContainer.tsx and the route files are that item's edits; this work touched none of them)
- The DOC findings that name registry.ts, normalizePluginModule.ts or MainContainer.tsx (docs/themes/*, docs/superpowers/plans/2026-09-17-crafting-orders.md, docs/superpowers/plans/2026-10-02-crafting-helper-v1.0.0-review-fixes.md, .ai-code-review/*, docs/agent/*, CLAUDE.md and the rest of the list): unrelated change: 2026-12-23_quest-tool-window-and-shadow-route-fixes
- This item's own findings: 0 unresolved (checked with --files over its 11 files; see "Documentation impact, resolved" above)

## Phase 6 — Fix: a wrapped line must not end flush at the last column (2026-12-23)
Commands: `pnpm exec jest --config jest.config.cjs --runInBand --coverage --coverageReporters=text --collectCoverageFrom=apps/game-client/src/features/terminal/terminalWordWrap.ts --testPathPatterns "apps/game-client/src/features/terminal/terminalWordWrap"`; `pnpm run typecheck`; `pnpm exec eslint apps/game-client/src/features/terminal`; `pnpm --filter @shatteredarchive/game-client run build`; `pnpm --filter @shatteredarchive/game-client test`; `node C:/Projects/Shattered-AI/tools/browser-test/terminal-word-wrap-check.mjs --dist <dist> --shots <item>/screenshots/incremental --showcase`
Results: build OK · typecheck OK · lint OK (terminal folder, 0 findings) · tests 7737/7737 in 453/453 suites · coverage terminalWordWrap.ts: statements 99.31 · branches 100 · lines 100 · real xterm: all checks passed at 80, 120 and 146 (full) columns
Tests added/updated: terminalWordWrap.test.ts: 7 new cases (describe "a break never leaves a word against the right edge") plus one fixture line in the chunk-split test (60 cases in the file, was 53); the existing 53 passed unchanged
Edge cases covered: TERMW-01 (a line the game ends in the last column, then a newline, comes out byte for byte: new case), TERMW-03 (split at every position and in three pieces over the fixture that now holds the flush line), ANSI-01 (the moved word keeps its colour, the colour after the spaces stays on what follows, the erase is uncoloured), no room for the space (width = cols - 1) is not moved, a word that is the whole line is not moved
Classifiers proposed / approved and added / declined: TERMW-04 proposed, approved by the user and added to docs/standards/edge-cases/terminal-write-path.md
API: none in this phase
Incremental screenshots: phase-05_wrap-80.png, phase-05_wrap-120.png, phase-05_wrap-full.png (retaken)
Showcase screenshots retaken: showcase_01_word-wrap-80.png, showcase_02_word-wrap-120.png, showcase_03_word-wrap-full.png (now with a line whose block of capitals would end in the last column), showcase_04_line-wrapping-select.png
Docs: docs/game/terminal-wrapping.md updated (players' text, the rules, the W1 diagram); features/terminal/.annotated updated; no new end-user doc (the Graphics hint line is unchanged: "Moves a word that does not fit to the next line")
Doc impact: check-doc-impact --files terminalWordWrap.ts,terminalWordWrap.test.ts lists docs/game/terminal-wrapping.md (updated) and the terminal folder index (.annotated updated; the script reads it as untouched because the file was already modified before this phase)
Skipped verification: none
