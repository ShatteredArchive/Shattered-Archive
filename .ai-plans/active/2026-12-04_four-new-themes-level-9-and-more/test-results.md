# Test results: Four new themes Level 9, Powder Punch, Sky High and Jungle Fever

Item: item.md · Plan: tech-plan.md · Started: 2026-12-04 on `release/dev` @ 36a603ea with the owner's uncommitted work in the tree (33 changed files under `apps/game-client/src` at the start, mostly autopilot).

## Baseline (2026-12-04, before Phase 1)

| Command | Result |
|---|---|
| `pnpm --filter @shatteredarchive/game-client test` | 295 of 296 suites passed, 4777 of 4781 tests passed, 246 s. **Red: 4 tests in `autoleveling-engine.castwindow.test.ts`** (see below) |
| `pnpm run test:guards` (run in Phase 1, after adding two test files) | 183 of 184 passed. **Red: 1** `copilot-server exists only in the experimental compose, under the copilot profile, with no published port (L2)` in `scripts/check-local-only.test.mjs:223`: the test reads `deploy/docker-compose.shattered-archive-experimental.yml` with a regex that expects `\n`, and the file on this Windows checkout has `\r\n` line endings. Not touched by this work; no compose file is modified in the tree. |
| `tsc --noEmit` (game-client), `eslint` | not run before the first change; both are clean after Phase 1 (below) |

**The autopilot red baseline.** `autoleveling-engine.castwindow.test.ts` is untracked and sits beside uncommitted edits to `autoleveling-engine.ts`, `autoleveling-buff-catalog.ts` and others: the owner's (or another session's) autopilot work in progress. A second run a few minutes later failed 2 different tests (the frenzy case in the same suite, and a delay case in `components/wizard/CombatStep.editors.test.tsx`); the test file had been saved at 21:01, after my first run began, so the files are being edited live. Owner decision, 2026-12-04: **skip for now while the other session works on autopilot.** Gate used in every phase of this plan until the owner says otherwise: no suite fails outside `features/autoleveling/` and `components/wizard/`, and the failing set is listed. One full green run is required before sign-off (Plan sign-off box).

## Phase 0 — not done (owner chose to skip, see Baseline)

## Phase 1 — Token vocabulary and colour tooling (2026-12-04, done)
Commands: `node --test scripts/tokenize-scss-colors.test.mjs scripts/verify-scss-tokens.test.mjs` · `node --test lib/computed-snapshot.test.mjs` (in `C:/Projects/Shattered-AI/tools/browser-test`) · `pnpm --filter @shatteredarchive/game-client exec jest --config ../../jest.config.cjs --runInBand --testPathPatterns hudLayout/themeTokens` · `pnpm --filter @shatteredarchive/game-client exec tsc --noEmit` · `pnpm exec eslint <changed files>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm run test:guards`
Full game-client run after the autopilot work settled: **297 of 297 suites, 4789 of 4789 tests, exit 0** (this clears the A2 sign-off requirement for now; repeat before sign-off).
Results: tokenize + verify script tests 36/36 · snapshot lib tests 5/5 · themeTokens 5/5 · tsc OK · eslint OK · build OK (exit 0) · test:guards 183/184 (the one failure is the pre-existing CRLF one in the Baseline)
Real-data proof (E7, TH-07): the tokenizer run over a temporary copy of all 44 stylesheets under `apps/game-client/src/styles` rewrote 1250 colour literals (353 left alone and listed: saturated colours with no token, pure black, rgba colours with no token); `verify-scss-tokens.mjs --base-dir <originals>` reported OK for all 45 files; a second run of the tokenizer changed 0. By token: bg 152, surface1 102, surface2 76, surface3 63, strong 5, text 240, textMuted 82, textDim 4, textInverse 5, borderSubtle 63, border 184, borderStrong 30, accent 21, shade-rgb 62, tint-rgb 107, accent-rgb 34, scheme 20. No source stylesheet was changed in this phase.
Tests added: `scripts/tokenize-scss-colors.test.mjs` (21 cases: declaration scanning, property classes, grey buckets, fallback kept, gradients and `!important`, black and white rgba triplets, accent, black and alpha hex left alone, comments/strings/url/interpolation untouched, idempotence, `color-scheme`, `scrollbar-color`, SCSS variables, multi-line values, CRLF kept, dry-run writes nothing, usage errors) · `scripts/verify-scss-tokens.test.mjs` (15 cases: fallback resolution, equal after tokenising, wrong fallback rejected, added/removed colour rejected, unknown token, component setting a token, skin naming, command line) · `apps/game-client/src/features/hudLayout/themeTokens.test.ts` (5) · `Shattered-AI/tools/browser-test/lib/computed-snapshot.test.mjs` (5)
Edge cases covered: E7 (fixture per case in the tokenizer tests and the real-data run) · TH-06 (verify tests: skin naming, component cannot set a token, HUD names disjoint from ui tokens) · TH-07 (verify + real-data run; the snapshot comparison arrives with the baseline capture, step 1.5)
Classifiers proposed / approved and added / declined: TH-06, TH-07, TH-08 approved and added before the phase (during /tech-plan)
API: none in this phase
Incremental screenshots: none (no UI in this phase)
Docs: `scripts/.annotated`, `scripts/.ai-context`, `apps/game-client/src/features/hudLayout/.annotated` and `.ai-context` updated · no developer or end-user doc in this phase (tooling only; `docs/themes/tokens-and-palettes.md` is written in Phase 14)
Skipped verification: none
Step 1.5 (baseline snapshots), done later the same day after the owner allowed the dev game client to be launched: `node theme-computed-snapshot.mjs --theme <default|slate-amber> --width <1440|600> --out <item>/screenshots/incremental/phase-01_baseline-<theme>-<width>.json` against `localhost:30080`: 22 surfaces each, 3082 recorded elements for Default at 1440; Copilot and Simulacrum admin are not reachable on this stack and are recorded as unavailable (they are compared as unavailable on both sides). Tool fixes found by running it for real: menu entries are divs that also hold their submenu (text match changed to the deepest element whose text starts with the label), open menus are kept whole (the menu bar is always in the page, so a diff against the shell was empty), and a network-idle settle (the creature-lore list loads late and made two captures differ). Proof the tool is stable and sensitive: two captures of Default at 1440 compare equal, and Default against Slate & Amber at 1440 reports 1267 differences. Snapshot library tests (5) still pass.
Doc impact (`node scripts/check-doc-impact.mjs <item folder>`, Phase 1): 0 folder indexes unresolved; 5 docs named, all because of the owner's uncommitted autopilot edits in the same working tree, not this item: `docs/game/emergency-stop.md` (unrelated change: autopilot work in progress, `autoleveling-engine.ts`), `docs/game/user-account.md` (unrelated change: autopilot, `autoleveling-user-data.ts`), `docs/standards/edge-cases/automation-run-loops.md` (unrelated change: autopilot, `autoleveling-engine.ts`), `docs/superpowers/plans/2026-09-14-custom-hud-layout.md` (unrelated change: autopilot, `autoleveling-types.ts`; historical plan), `docs/superpowers/specs/2026-09-14-custom-hud-layout-design.md` (unrelated change: autopilot, `autoleveling-engine.ts`; historical spec).

## Phase 2 — The palettes, with an owner approval gate (2026-12-04)
Commands: `pnpm --filter @shatteredarchive/game-client exec jest --config ../../jest.config.cjs --runInBand --coverage --collectCoverageFrom="**/hudLayout/themePalettes.ts" --testPathPatterns hudLayout/themePalettes` · `tsc --noEmit` · `pnpm exec eslint themePalettes.ts themePalettes.test.ts` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm --filter @shatteredarchive/game-client test` · `node scripts/check-doc-impact.mjs <item folder>` · `node C:/Projects/Shattered-AI/tools/browser-test/theme-palette-swatches.mjs --out <item>/screenshots/incremental`
Results: build OK · typecheck OK · lint OK · full game-client run 298 of 298 suites, 4828 of 4828 tests, exit 0 · themePalettes 29/29 · coverage themePalettes.ts 100% statements, branches, functions and lines · doc-impact: 0 docs naming a changed file, 0 folder indexes unresolved
Palettes built and approved by the owner (2026-12-04, after three review rounds, see A5-A8): ten, not four: Level 9 (light silver, sampled from the NES Level 9 maps), Dungeon Keep (dark stone from the same maps; the name was chosen by the plan author and is open to veto), Level 1 (teal and cyan), Level 3 (NES greens and mint), Overworld (sand, brown, water blue), Death Mountain (burnished red, from an Ocarina of Time screenshot), Powder Punch, Sky High, Lilac Dusk (a tenth chosen by the plan author at the owner's request for one more balanced theme; approved), Jungle Fever. The reference images were public pages and are not stored in the repo.
Tests added: `themePalettes.test.ts` (29 cases: ten ids; every token and hud key present; black terminal for all; scheme per theme; contrast floors per palette with the ratios printed (text and muted text on four surfaces at 4.5, dim text at 3, accent at 3, text on strong and on accent at 4.5, hud accent, warning and critical at 3, terminal at 7); surface ordering per scheme; loader errors: missing token, short and named hex, missing hud key, bad hud hex, bad triplet, bad scheme, bad glow, bad terminal colour, missing label, sections absent, unknown id)
Edge cases covered: E8 (contrast tests, run per palette and tuned until green) · E9 (id list and palette keys equal, tested)
Classifiers proposed / approved and added / declined: none new in this phase
API: none in this phase
Incremental screenshots: phase-02_palette-<id>.png for each of the ten and phase-02_palettes-side-by-side.png (git-ignored)
Docs: hudLayout/.annotated and .ai-context updated · no end-user effect yet (nothing reads the palettes until Phase 3)
Skipped verification: none
Plan changes in this phase: A5-A9 (token pairing, palette notes, eight then nine then ten themes, the custom theme creator added as Phases 22-27 at the owner's request). Phase 1 step 1.5 (baseline snapshots) is still deferred until the owner has the game client running.

## Phase 3 — Registry, picker and skin generation for any theme id (2026-12-04)
Commands: `pnpm --filter @shatteredarchive/game-client test` (full run) · `pnpm --filter @shatteredarchive/game-client exec jest --config ../../jest.config.cjs --runInBand --coverage --collectCoverageFrom=<hudThemeStore, themeRegistry, GraphicsSettingsModal> --testPathPatterns "hudLayout/(hudThemeStore|themeRegistry|themePalettes)|GraphicsSettingsModal"` · `node --test scripts/generate-theme-skins.test.mjs` · `pnpm typecheck` · `pnpm exec eslint <changed files>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles/hud/themes` · `pnpm check:theme-skins` · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK · typecheck OK · lint OK (no new warning; the two it reports are the pre-existing set-state-in-effect one at GraphicsSettingsModal.tsx:126, and an unused eslint-disable of my own in themePalettes.test.ts, removed) · full game-client run 300 of 300 suites, 4852 of 4852 tests · generator tests 17/17 · test:guards 200 of 201 (the one red is the pre-existing check-local-only CRLF case recorded in the Baseline, not touched here) · verify-scss-tokens OK over the 12 skin files · check:theme-skins OK · coverage of the lines this phase added: all covered (hudThemeStore.ts 92.85%: the uncovered line 25 is the existing localStorage-failure catch; themeRegistry.ts: uncovered lines are the existing `React.lazy(() => import(...))` factories; both are not this phase's code) · doc-impact: docs/themes/creating-a-theme.md updated; docs/themes/README.md checked, still accurate: its id-list line already says ('default' | 'slate-amber' | ...) and the registry line is unchanged; 0 folder indexes unresolved
Tests added/updated: hudThemeStore.test.ts (every id round-trips as its own text, a registered-later id and a wrong-case id read default, default is first, the change event carries the id) · themeRegistry.test.ts (HUD_THEME_IDS equals the registry keys, each entry has its own id and a distinct label, every registered theme other than the two built-ins has a palette, a palette with no entry is listed in PENDING_PALETTES and nothing else is) · themeRegistry.lazyShell.test.tsx (the shell chunk is not requested until the skin has finished; a failing skin import reaches the error boundary and the shell is never loaded) · GraphicsSettingsModal.test.tsx (one option per registered theme in registry order with registry labels; choosing each saves it) · styles/hud/themes/themeSkins.test.ts (every generated skin compiles with the real Sass compiler, sets every token from its palette, gates every rule behind its own id; the terminal panel reads --sa-terminal-bg; the mixin has every selector slateAmber.theme.scss has) · scripts/generate-theme-skins.test.mjs (exact output for a fixture palette, every real palette renders with no name outside the two layers, each malformed value names its key, a value that would break out of a declaration is refused, write then check is clean, --check reports an edited, a missing and an orphaned generated file and writes nothing, a hand-written skin is left alone, the repository is in sync, CLI --check passes and an unknown argument exits 2)
Edge cases covered: E1 (every id round-trips, a corrupt or not-yet-registered id reads default) · E3 (lazyThemedShell test: skin first, failing skin surfaces) · E5 (mixin and generated output read --sa-terminal-bg; tested in the generator test and the compile test) · E9 (id list, registry and palettes agree, with PENDING_PALETTES) · TH-06 (skinNameProblems over every generated skin and over the mixin)
Classifiers proposed / approved and added / declined: none new in this phase
API: none in this phase
Incremental screenshots: none (nothing is selectable or imported yet; the page is unchanged, which the Phase 5 snapshot comparison will prove)
Docs: hudLayout/.ai-context and .annotated, styles/hud/.ai-context and .annotated, scripts/.ai-context and .annotated updated · docs/themes/creating-a-theme.md (id list now derived) · no end-user effect yet
Skipped verification: none
Plan changes in this phase: A10 (generator details)

## Phase 4 — Per-theme terminal colours (built, tested, black for all ten) (2026-12-04)
Commands: `pnpm --filter @shatteredarchive/game-client test` · `pnpm --filter @shatteredarchive/game-client exec jest --config ../../jest.config.cjs --runInBand --coverage --collectCoverageFrom=<terminalColors.ts, useTerminal.ts, themeRegistry.ts> --testPathPatterns "terminal/terminalColors|hooks/useTerminal|hudLayout/themeRegistry"` · `pnpm typecheck` · `pnpm exec eslint <changed files>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node --test scripts/verify-scss-tokens.test.mjs` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles` · `node scripts/check-doc-impact.mjs <item folder>` · `node C:/Projects/Shattered-AI/tools/browser-test/theme-terminal-colors-check.mjs --out <item>/screenshots/incremental` (against localhost:30080)
Results: build OK · typecheck OK · lint OK (the one warning is the existing any at shatteredArchiveTerminal.ts:76) · full game-client run 302 of 302 suites, 4863 of 4863 tests · test:guards 200 of 201 (the one red is the pre-existing check-local-only case from the Baseline) · verify-scss-tokens OK over 56 stylesheets · coverage: terminalColors.ts 100% statements, branches, functions and lines; the lines added to useTerminal.ts (colours at construction, the listener and its cleanup) and themeRegistry.ts (applyTheme) are executed (the uncovered lines listed for those two files are existing code: scroll handling, window resize, the lazy imports) · doc-impact: docs/themes/gotchas.md checked, still accurate: its useTerminal.ts mention is about the portal remount and disposal, which this phase does not change
Tests added/updated: terminalColors.test.ts (default; set stores and announces both colours; a repeat or no change announces nothing, a change of only one field does; the stored copy is independent of the caller's object) · useTerminal.test.tsx (new, xterm and fonts mocked: built black by default; built with colours a theme set before mount (E4); an open terminal gets the new theme and a refresh when colours change; a failing refresh does not throw; after unmount a change touches nothing and the terminal was disposed once) · themeRegistry.test.ts (every registered theme leaves the terminal black on #e0e0e0; a theme that declares colours hands them over in loadStyles and the next theme resets them, with the events in order) · verify-scss-tokens.test.mjs (a var(--sa-terminal-bg, #000) resolves to its fallback)
Edge cases covered: E4 (terminal built after the theme was applied starts with its colours: useTerminal test) · E6 (contrast of the 16 ANSI colours against a light background: table below; finding recorded) · TH-01 terminal scrollbar stays with Phase 5.2 · gotchas 4 and 7 (no seam: measured below)
Classifiers proposed / approved and added / declined: none new
API: none in this phase
Incremental screenshots: phase-04_terminal-light-test-colors.png and -default.png (light test colours in the compact and the Default shell, with the 16 ANSI lines), phase-04_terminal-light-edge.png and -default.png (magnified bottom edge of the terminal), phase-04_terminal-restored.png and -default.png (black again) · phase-04_terminal-report.json
Seam measurement (script output, 2x scale): in all four captures (compact and Default shell, light and restored black) 0 of about 52,000 to 56,000 pixels in the last 8 px of the terminal's bottom and right edges differ from the terminal colour, and the nearest opaque ancestor (the HUD terminal panel, or .playArea in the Default shell) computes to the terminal colour. Light state: the xterm repaints through the event and the panel through --sa-terminal-bg (set on :root by the script, as a generated skin does). The xterm-viewport element itself keeps computing black but is covered by the screen, which is why the check reads pixels and not that one value.
**Finding (E6):** only the two xterm colours follow a theme; the 16 ANSI colours are xterm's defaults. On a light terminal white, bright white, bright yellow, bright green and bright cyan fall to 1.03-1.43:1 (table). Every shipped theme keeps the black terminal (owner decision), where all sixteen are readable (lowest: black at 1.66, which is the same as before this work). A future light-terminal theme needs its own ANSI palette first; recorded in features/terminal/.ai-context.
| ANSI colour | xterm default | on light test background #f4f1ea | on black |
|---|---|---|---|
| black | #2e3436 | 11.21 | 1.66 |
| red | #cc0000 | 5.22 | 3.57 |
| green | #4e9a06 | 3.13 | 5.95 |
| yellow | #c4a000 | 2.22 | 8.38 |
| blue | #3465a4 | 5.25 | 3.54 |
| magenta | #75507b | 5.84 | 3.19 |
| cyan | #06989a | 3.12 | 5.97 |
| white | #d3d7cf | 1.29 | 14.39 |
| bright black | #555753 | 6.48 | 2.87 |
| bright red | #ef2929 | 3.71 | 5.02 |
| bright green | #8ae234 | 1.43 | 13.01 |
| bright yellow | #fce94f | 1.10 | 16.91 |
| bright blue | #729fcf | 2.46 | 7.58 |
| bright magenta | #ad7fa8 | 2.92 | 6.38 |
| bright cyan | #34e2e2 | 1.42 | 13.12 |
| bright white | #eeeeec | 1.03 | 18.08 |
Docs: features/terminal and hooks .ai-context and .annotated updated · no end-user effect (every shipped theme still sets black)
Skipped verification: none
Plan changes in this phase: A11

## Phase 5 — Tokenise Group A: shell, panes, menu bar (2026-12-04)
Commands: `node scripts/tokenize-scss-colors.mjs --report | --write <the 22 Group A files>` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles` · `theme-computed-snapshot.mjs --theme <default|slate-amber> --width <1440|600> --out phase-05_before-... / phase-05_after-...` then `--compare` (Shattered-AI/tools/browser-test, against localhost:30080) · `theme-tokens-reach-check.mjs` · `pnpm --filter @shatteredarchive/game-client test` · `pnpm typecheck` · `pnpm exec eslint <changed .ts and .mjs>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK · typecheck OK · lint OK · full game-client run 303 of 303 suites, 4915 of 4915 tests · test:guards 201 of 202 (the one red is the pre-existing check-local-only case from the Baseline) · verify-scss-tokens OK over 56 stylesheets · doc-impact: docs/game/chat-panes.md checked, still accurate: it names the `.chatPill[data-unread]::after` rule of ChatPane.module.scss, whose selector is unchanged (only colour literals were rewritten)
Rewrite (5.1): 22 files, 330 colour literals tokenised, 93 left alone with the reason printed by the report. Tokens used: border 50, text 70, surface1 37, bg 37, surface2 26, textMuted 22, surface3 18, borderStrong 16, borderSubtle 15, tint-rgb 13, shade-rgb 11, accent 5, accent-rgb 4, strong 3, textDim 2, scheme 1. Left alone: saturated status colours with no token (greens #5cb85c and #a7d7a7, reds #c94a4a #a94442 #b22222 #ff3b30 #ff4d4d #e57373 #7a2a2a and their dark washes #2a1212 #3a2b1a #2a1c0d, ambers #d28b2a #f0ad4e #ffdf7a #ffd35a #ffcf8a, blues #3a6cff #337ab7 #4a8fd4 #7ab8f5 #a0c8e8 #1e3555), a few rgba of those, three pure blacks (terminal fill and shade, by rule), `$unread-dot` in ChatPane (an SCSS variable, with its rgba(), a saturated red): all kept as they were because a theme cannot yet say what they mean (status colours stay readable on every palette: danger, ok and warning tokens come in the groups that use them). Global.module.scss: the one literal is pure black; _BorderedPanel.scss has none (it reads the other files' colours).
Proof (5.4): verify-scss-tokens OK. Computed colours, before and after the rewrite, 22 surfaces each: Slate & Amber 1440 equal (3006 elements), Slate & Amber 600 equal (2903), Default 600 equal (3083); Default 1440 reports 7 differences, all in creature-lore and all structural (an input and a select present in one capture and not the other), none a colour. Re-captured it: the same 7 against the Phase 5 before capture, 52 elements in each of four later captures; the Phase 1 baseline (also 52 elements) equals the after state with 0 differences, so the before capture was the odd one (the creature-lore list loads late and that capture caught it with an extra row), not the rewrite.
Tests added/updated: styles/tokenizedStyles.test.ts (new, node environment: every stylesheet outside themes/ compiles with Sass, every --sa-ui reference is a known token and has a fallback, eight Group A stylesheets each read more than five tokens, the Default shell's terminal surround reads --sa-terminal-bg with black fallback; 52 cases) · verify-scss-tokens.test.mjs (a theme-added declaration is left out of the colour sequence and only that one)
Edge cases covered: E10 and TH-07 (computed colours equal for both existing themes at both widths, above) · TH-06 (the verifier fails a stylesheet that sets a token, and an unknown name; unchanged and still passing) · TH-01 (the terminal's scrollbar thumb, track and hover read borderStrong, bg and border) · TH-04 (see Plan changes)
Classifiers proposed / approved and added / declined: none new
API: none in this phase
Incremental screenshots: phase-05_group-a-tokens-reach.png (Default) and phase-05_group-a-tokens-reach-slate.png (Slate & Amber): loud values for every --sa-ui token injected on :root; 152 of 195 elements (Default) and 128 of 181 (Slate & Amber) changed colour. Menu bar, command input, chat pane, right column, vitals background, compass and the shell recolour; the terminal stays black on purpose; status colours (HP red, tick badge) stay, as listed above.
Docs: styles/.ai-context and .annotated updated (tokens in use, the verify and snapshot rule, the theme-added marker, the placeholder) · no end-user effect yet (no theme sets a token)
Skipped verification: none
Plan changes in this phase: A12

## Phase 6 — Tokenise Group B: settings-style modals (2026-12-04)
Commands: `node scripts/tokenize-scss-colors.mjs --report | --write <the 12 Group B files>` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles` · `theme-computed-snapshot.mjs` before and after (default and slate-amber, 1440 and 600) and `--compare` · `theme-tokens-reach-check.mjs --open "Game,Settings,Graphics…"` (also with Layout, and Audio) · `pnpm --filter @shatteredarchive/game-client test` · `pnpm typecheck` · `pnpm exec eslint <changed .tsx>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK · typecheck OK · lint OK · full game-client run 303 of 303 suites, 4916 of 4916 tests · test:guards 201 of 202 (the one red is the pre-existing check-local-only case from the Baseline) · verify-scss-tokens OK over 56 stylesheets · doc-impact: docs/game/contribute.md and docs/game/user-equipment.md checked, still accurate: each only lists the stylesheet by path
Rewrite (6.1, 6.2): 12 files, 351 colour literals tokenised, 93 left alone with the reason printed (saturated primary-button blues #2f6bff #244fc0 #345fff with their pale text, status greens, reds and ambers, and the light-blue focus rgba(120, 200, 255, a)). Tokens: text 69, tint-rgb 72, border 50, bg 39, shade-rgb 32, surface1 20, surface2 20, textMuted 16, surface3 14, borderSubtle 9, borderStrong 3, strong 2, scheme 2, accent 1, accent-rgb 1, textDim 1. `color-scheme: dark` became `var(--sa-ui-scheme, dark)` in ContributeLoreModal (2 places; the tool also did EmergencyStopBar in Phase 5); the other 17 color-scheme declarations are in Group C and D files and are handled with those (TH-02 stays open until Phase 9).
Proof (6.4): verify-scss-tokens OK. Computed colours before and after the Group B rewrite: Slate & Amber 1440 equal (3006 elements), Slate & Amber 600 equal (2903), Default 600 equal (3083); Default 1440 reports the same 7 structural creature-lore differences as in Phase 5 (the first capture of a batch catches the creature-lore list in a different state: an input and select present or not), no colour. Stronger and cleaner: the Phase 1 baselines, taken before any rewrite, compared with the Phase 6 after captures after Groups A and B together: all four equal (Default 1440: 22 surfaces, 3082 elements; Default 600: 3083; Slate & Amber 1440: 3006; Slate & Amber 600: 2903). The surfaces opened in the snapshot: Graphics (both pages), Audio, Accessibility, Connect, Account, Custom Styles, plus the Contribute and Plugins ones; the Plugin config modal and the Equipment modal are not reachable from the menu in this snapshot's synthetic state (the equipment surface is listed and reached; plugin config sits behind a plugin's own button), so those two are covered by the verifier and the compile test only.
Tests added/updated: GraphicsSettingsModal.test.tsx (the modal stays open on the Layout page with its theme select after a live theme switch made inside it and one announced from elsewhere: TH-05 at component level); the compile test styles/tokenizedStyles.test.ts from Phase 5 now covers these stylesheets (every --sa-ui reference known and with a fallback)
Edge cases covered: E10 and TH-07 (equal computed colours, above) · TH-02 (partly: the Group B color-scheme declaration; the rest in Phase 9) · TH-05 (component level here; the live switch with a theme that sets tokens is Phases 10-13) · E11 (finding below)
**Finding (E11): "Prefer high contrast UI" ignores themes.** AccessibilitySettingsModal.tsx:162 turns on setHighContrastEnabled, which adds a user-CSS block (userStyleOverrideStore.ts:56-75) with fixed `!important` colours: every text #00ff66 (bright green), buttons yellow #ffff00 with black text and a magenta border. It sets no background, so the page keeps the theme's. On a dark theme that reads; on a light theme (Level 9, Overworld, Powder Punch, Sky High, Lilac Dusk) bright green text on a pale background is about 1.3:1 and unreadable. It does not use the theme tokens, so it is unaffected by this work, and it is already how the setting behaves on any light custom CSS. Not changed here (it is a behaviour change to an accessibility setting, an owner decision). Recorded as A13; Phases 10-13 get a check that, with the option on, text against the page background has at least 4.5:1 for every shipped theme, which will fail for the five light themes until the owner decides (options: the block follows the theme's text and strong tokens; or it also sets its own background; or it stays dark-only and the five light themes disable the option's colours).
Classifiers proposed / approved and added / declined: none new
API: none in this phase
Incremental screenshots: phase-06_group-b-tokens-reach.png (Graphics, Rendering page: checkboxes, inputs, header, sidebar), phase-06_group-b-tokens-reach-layout.png (Layout page with the theme select), phase-06_group-b-tokens-reach-audio.png; 182, 178 and 173 elements changed colour with loud tokens; the page behind the dimmed backdrop recolours too (the shade token)
Docs: styles/.ai-context already describes the group rule (Phase 5) · no end-user effect yet
Skipped verification: none
Plan changes in this phase: A13

## Phase 7 — Tokenise Group C: auto-leveling, library, scripting help and script sandbox (2026-12-04)
Commands: `node scripts/tokenize-scss-colors.mjs --report | --write <the 5 Group C files>` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles` · `theme-computed-snapshot.mjs` before and after (default and slate-amber, 1440 and 600) and `--compare` · `theme-tokens-reach-check.mjs --open ...` for the library, the wizard, the sandbox and the scripting help · `pnpm --filter @shatteredarchive/game-client test` · `pnpm typecheck` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK · typecheck OK · lint: no TypeScript changed in this phase · full game-client run 303 of 303 suites, 4916 of 4916 tests (the existing AutoLevelingWizard, LibraryModal and other suites included) · test:guards 201 of 202 (the one red is the pre-existing check-local-only case) · verify-scss-tokens OK · doc-impact 0 unresolved
Rewrite (7.1): 5 files, 441 colour literals tokenised, 123 left alone with the reason printed (saturated blues #88ccff #4a7ad8 #4a8fd4 #7ab8f5, greens #b7d98a #d6f5d6 #b5e07a #dff0c8 and their dark washes, reds #e57373 #c94a4a #c74a4a #f0a0a0 #ffb1b1, ambers #e0b341, #7a7a8a, and rgba of those). Tokens: text 88, border 71, bg 68, surface1 38, borderSubtle 38, textMuted 36, surface2 22, accent-rgb 22, surface3 18, accent 13, shade-rgb 11, borderStrong 9, scheme 5, textInverse 1, textDim 1. The Auto-leveling wizard's `$` palette variables were changed in place (the tool names a variable by its role), so its palette block is still the one place. Counts differ from the plan's estimate (plan: AutoLevelingModal 149, sandbox 132, library 97, wizard 71, scripting help 65).
Proof (7.2): verify-scss-tokens OK. Computed colours before and after the rewrite equal for all four runs: Default 1440 (28 surfaces, 3497 elements), Default 600 (3498), Slate & Amber 1440 (3421), Slate & Amber 600 (3318). The snapshot tool gained six surfaces for this phase, the wizard's step screens opened through its stepper (Targets, Combat, Rest, Weight, Review, Start), so each of the seven steps is in the comparison (Area is the opened wizard itself); the library, the sandbox and the scripting help were already surfaces. Against the Phase 1 baselines the only differences are those six surfaces being absent from the old files (6 differences, all "missing in the first"), so everything else is still identical to before any rewrite.
Tests added/updated: none new: the existing suites cover behaviour and styles/tokenizedStyles.test.ts (Phase 5) compiles these stylesheets and checks every token reference. Skipped verification (new tests): trivial: a mechanical rewrite of colour values with identical fallbacks, proved by the verifier and the computed-colour comparison; no TypeScript changed.
Edge cases covered: E10 and TH-07 (equal computed colours, above) · TH-06 (verifier) · TH-02 (the color-scheme declarations of these files, 5, are now var(--sa-ui-scheme, dark))
Classifiers proposed / approved and added / declined: none new
API: none in this phase
Incremental screenshots: phase-07_group-c-tokens-reach-library.png (194 of 239 elements recoloured), -wizard.png (228 of 271), -sandbox.png (174 of 218), -scripting-help.png (1340 of 1731 elements: the help page is long)
Docs: styles/.ai-context already describes the rule (Phase 5) · no end-user effect yet
Skipped verification: new tests only, as above
Plan changes in this phase: none beyond the snapshot tool's six added surfaces

## Phase 8 — Tokenise Group D: windows and map surfaces (2026-12-05)
Commands: `node scripts/tokenize-scss-colors.mjs --report | --write <MapRoomModal, SimulacrumAdminWindow, CopilotFocus, CopilotWindow>` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles` · `node --test scripts/tokenize-scss-colors.test.mjs` · `theme-computed-snapshot.mjs` before and after (default and slate-amber, 1440 and 600) and `--compare` · `theme-tokens-reach-check.mjs --open "Game,Map…"` · `pnpm --filter @shatteredarchive/game-client test` · `pnpm typecheck` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK · typecheck OK · lint OK (scripts) · full game-client run 303 of 303 suites, 4916 of 4916 tests (the existing CopilotWindow, CopilotFocus and MapRoomModal suites included) · test:guards 202 of 203 (one more case than before: the theme-keep test; the one red is the pre-existing check-local-only case) · verify-scss-tokens OK · doc-impact: docs/game/simulacrum-admin.md and docs/shattered-maps/room-popup.md checked, still accurate: each lists the stylesheet by path only
Rewrite (8.1): 4 files, 79 colour literals tokenised, 23 left alone (the Copilot window's #6fa8dc blue, `$warn` amber #e0b341, pure blacks, the pinned map-room text area). **WorldMapWindow.module.scss (51 literals) was not tokenised, on purpose** (A15): its picture surface (`$surface`, `.continentViewport`) must equal the renderer's label halo #17191d or place names get a visible box, and every overlay on it (floors, menu, add panel, panel list, help overlay, controls) is drawn over that dark picture with light text and uses the dark-scroll mixin the owner asked for after light scrollbars were reported (TH-01); a light theme's text and surface tokens on that island would give dark text on a dark picture. The window's own frame already follows the HUD tokens (--sa-panel-bg, --sa-panel-border, --sa-accent). Its four `color-scheme: dark` declarations stay dark. MapRoomModal's `.terminal` text area (black, the terminal's own light text and dark scrollbar) is pinned with two `theme-keep:` comments, which the tokenizer now honours (new marker, with a test). Tokens used in the 4 files: text 10, border 13, surface3 13, scheme 8, textMuted 7, bg 5, surface1 5, shade-rgb 4, textInverse 3, accent-rgb 3, tint-rgb 2, surface2 2, accent 2, borderStrong 2.
Proof (8.2): verify-scss-tokens OK. Computed colours before and after the rewrite: Slate & Amber 1440 equal (28 surfaces, 3421 elements), Slate & Amber 600 equal (3318), Default 600 equal (3498); Default 1440 reports the same 7 structural creature-lore differences as in Phases 5 and 6 (the first capture of a batch catches that late-loading list differently), no colour. Cumulative and clean: the Phase 7 "before" captures (after Groups A and B and before C and D) compared with the Phase 8 "after" captures (after all four groups): all four equal, Default 1440 included (28 surfaces, 3497 elements). Not snapshotted, with the reason: Copilot and Simulacrum Admin (not reachable on this stack, listed as unavailable on both sides), the room description popup (opened from a room on the map, not from the menu): these three are covered by the verifier (every colour equals its old literal once tokens are resolved), the compile test (every reference known, with a fallback) and the existing component suites.
Tests added/updated: scripts/tokenize-scss-colors.test.mjs (a declaration with a theme-keep comment is left alone and listed with the reason, its neighbours are still rewritten); styles/tokenizedStyles.test.ts covers the four stylesheets. Skipped verification (styles): trivial rewrite proved by the verifier and the computed comparison; no TypeScript changed.
Edge cases covered: E10 and TH-07 (equal computed colours, above) · TH-06 · TH-01 (the map's dark scrollbars kept dark, the room text area's scrollbar pinned) · TH-02 (the map's color-scheme stays dark by decision; box 9.6's test must exempt WorldMapWindow)
Classifiers proposed / approved and added / declined: none new (a candidate for the owner at sign-off: "a stylesheet that draws over a fixed-colour picture or canvas is a dark or light island and is not tokenised", from the world map)
API: none in this phase
Incremental screenshots: phase-08_group-d-tokens-reach-map.png (with loud tokens set, the page recolours around the map window and the map window stays dark: 153 of 226 elements changed colour, none inside the map's picture); the Copilot window could not be opened on this stack, so no shot of it
Docs: styles/.ai-context and .annotated (the pin marker, the map island) · no end-user effect yet
Skipped verification: new tests for the stylesheet rewrite only, as above
Plan changes in this phase: A15
**Totals for Groups A-D (8.1 asks for the counts):** 22 + 12 + 5 + 4 = 43 stylesheets rewritten; literals tokenised 330 + 351 + 441 + 79 = 1201; left alone 93 + 93 + 123 + 23 = 332 (saturated status colours, pure black, a few rgba of saturated colours, pinned ones); WorldMapWindow.module.scss kept whole (51 literals).

## Phase 9 — Colours set in code, not in stylesheets (2026-12-05)
Commands: `pnpm --filter @shatteredarchive/game-client test` · `pnpm typecheck` · `pnpm exec eslint <changed files>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles` · `theme-computed-snapshot.mjs` after, compared with the Phase 8 after captures and with the Phase 1 baselines · `theme-tokens-reach-check.mjs --open "Game,Script Sandbox…"` · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK · typecheck OK · lint OK (0 errors; 7 existing react-hooks warnings in UserScriptSandboxModal.tsx, none on the lines changed) · full game-client run 304 of 304 suites, 4919 of 4919 tests · test:guards 202 of 203 (the one red is the pre-existing check-local-only case) · verify-scss-tokens OK · doc-impact: docs/game/plugin-config.md checked, still accurate: it mentions UserScriptSandboxModal only as a caller of writeInstalledPlugins, nothing about colours
Classification (9.1), every file with a colour literal in TypeScript, found by a search over apps/game-client/src (not only the plan's list):
- Changed to tokens: UserScriptSandboxModal.tsx (inline styles: the drag-over outlines, the divider and the filter box; white overlays become `rgb(var(--sa-ui-tint-rgb, 255 255 255) / a)`, black ones the shade token; the computed colour is unchanged until a theme sets the token).
- Left, with the reason: MapLegend.tsx and WorldMapWindow.tsx (the legend and the red dot draw the map's own markers on the map's dark picture and must match the renderer; the map window is a dark island, A15) · UserStyleOverrideModal.tsx, userStyleOverrideStore.ts and hooks/useMainContainer.ts (the high-contrast accessibility CSS and its --sa-hc palette: a mode that ignores themes, owner decision A13) · features/userScripts/dslToAnsi.ts and features/library/renderDslColorPreviewHtml.ts (the game's own colour codes: data, not UI) · text-to-speech.plugin.ts, voice-dictation.plugin.ts and roller.plugin.ts (CSS the plugins inject for their floating dark buttons and panels: a fixed dark circle with light glyphs reads on any theme; changing them needs the CSS constants exported to be tested, a seam the owner has not asked for; recorded for a later item) · AutoLevelingModal.tsx (the retired modal, replaced by AutoLevelingWizard, mocked out of the tests and not rendered by the app: one #aaa) · useTerminal.ts and terminalColors.ts (terminal colours are Phase 4's own mechanism).
Proof (9.3): the compile test and verifier above; computed colours, new captures against the Phase 8 after captures: Default 600 equal (28 surfaces, 3498 elements), Slate & Amber 1440 equal (3421), Slate & Amber 600 equal (3318); Default 1440 showed the creature-lore flake once more (this time in the other direction, 7 structural differences), which the snapshot tool now guards against with a longer settle for that surface (3.5 s; the form swaps an input for a select when the creature list arrives); a repeat capture of Default 1440 compared with the Phase 1 baseline: 6 differences, exactly the six wizard-step surfaces the baseline never had, so no colour and no creature-lore difference. All four captures against the Phase 1 baselines: only those six surfaces differ (Default 1440's first capture: 6 plus the 7 flaky ones).
Tests added/updated: UserScriptSandboxModal.tokens.test.tsx (new: the filter box, its divider read the tint and shade tokens with white and black as fallbacks, no rgba left; fails on the old text) · styles/tokenizedStyles.test.ts (the TH-02 proof, box 9.6: every color-scheme in the compiled stylesheets reads the scheme token except the dark-island map window, and the exemption is itself checked: the map window pins dark and has no scheme token)
Edge cases covered: TH-02 (above) · TH-05 for code colours: no canvas or SVG in the changed files reads a colour at paint time (the SVG legend and map dot are left), so there is nothing to repaint on the theme event; the inline styles resolve through CSS variables, which update with the attribute and need no event · E7 (the legend, in the dark island, stays readable on every theme because the island is dark) · A13 listed
Classifiers proposed / approved and added / declined: none new
API: none in this phase
Incremental screenshots: phase-09_sandbox-inline-tokens.png (loud tokens on the script sandbox; 174 of 218 elements recoloured). The plan's phase-09_map-follows-token.png is not made: the map is not tokenised (A15); phase-08_group-d-tokens-reach-map.png shows the map window staying dark while the page recolours.
Docs: components/.ai-context and .annotated (what is in tokens and what stays fixed, with the reasons) · no end-user effect yet
Skipped verification: none
Plan changes in this phase: A16

## Phase 10 — Theme: Level 9 (2026-12-05)
Commands: `pnpm --filter @shatteredarchive/game-client test` · `pnpm typecheck` · `pnpm exec eslint <changed files>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node scripts/generate-theme-skins.mjs --check` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles` · `theme-check.mjs --theme level-9 --out <incremental> --prefix phase-10_level-9` (new, replaces the plan's theme-level-9-check.mjs, see A17) · `theme-shot.mjs --theme level-9 --surface scripting-help --scroll` · `theme-computed-snapshot.mjs` for Default and Slate & Amber at 1440 and 600 and `--compare` with the Phase 9 captures · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK (the Level 9 skin is its own chunk, level-9-*.css 2.4 kB, absent from main-*.css; the compact shells are their own chunks) · typecheck OK · lint 0 errors (3 existing react-hooks warnings, none on a line changed here) · full game-client run 304 of 304 suites, 4927 of 4927 tests · test:guards 203 of 204 (the one red is the pre-existing check-local-only L2 case) · generate-theme-skins --check OK · verify-scss-tokens OK over 56 files · doc-impact 0 unresolved
Built (10.1): `'level-9'` in HUD_THEME_IDS; `generatedTheme(id, loadSkin)` in themeRegistry.ts (label and terminal colours from the palette, the compact shells through lazyThemedShell, narrowBreakpoint 900, no onActivate), so each later theme is one line; `themeLabel` prop on HudShellBaseProps, passed by MainContainer, printed in the compact shells' footer row (they hard-coded "Slate & Amber", which Level 9 would have shown).
Tests added/updated (10.2): themeRegistry.test.ts (Level 9: palette label, own shells at 1440 and 600 and not the default shell, the 900/901 boundary, terminal colours and attribute set by loadStyles, no onActivate; PENDING_PALETTES now lists nine) · hudThemeStore.test.ts (an unregistered palette id and a wrong-case id fall back to default) · MainContainer.themeDurability.test.tsx (default -> level-9 -> default on one MainContainer: connection mounted once and never cleaned up, attribute set and cleared, no Slate & Amber plugin enabled; the 600 px narrow shell on a saved level-9) · CompactLayoutShell(.Narrow).test.tsx (footer: Slate & Amber by default, the passed label otherwise) · themePalettes.test.ts (new contrast floors, below) · generate-theme-skins.test.mjs (island variables for a dark and a light palette, 18 cases)
Live check (10.3), theme-check.mjs, 23 of 23 checks: E3 cold load, both widths: 193 frames with the shell, 0 before the theme's tokens · E2: data-hud-theme, the footer reads "Level 9" on both shells · the palette's --sa-ui-bg, --sa-accent and --sa-terminal-bg at both widths · the terminal stays black · TH-05: Default -> Level 9 -> Slate & Amber -> Default -> Level 9 from the picker with the Graphics modal open throughout, the page following each time · TH-02: the open select reports color-scheme light · text against its background on the HUD at both widths, the Graphics modal, a menu with an open submenu, and the Library modal · every one of the 25 reachable surfaces (the snapshot tool's list: menus, modals, the six wizard steps, scripting help) compared with Default: no text the theme makes harder to read (see "What the live check found") · no console or page errors. Not reachable on this stack and so not audited: Copilot and Simulacrum Admin (local-only builds off).
TH-01: theme-shot.mjs on the long Scripting Help page (32902 px of scroll): the scroller's scrollbar-color is rgb(138, 138, 146) on rgb(192, 192, 198) (the theme's border and page colours) with color-scheme light; Default is rgb(58, 58, 58) on rgb(17, 17, 17). Headless Chromium draws overlay scrollbars that a screenshot does not show, so this is the computed proof. The Library list was empty on a fresh profile.
TH-03 and TH-08 (hover and selected rows): the selected nav row of the Graphics modal (phase-10_level-9-graphics-modal.png) and the hovered submenu row (-menu-submenu-hover.png).
What the live check found (the first run failed 6 of 22, the surface pass found 700+ low pairs): five classes, each fixed at its source, none by hiding the surface:
1. The selected row of the Graphics modal's navigation kept its literal dark blue fill and pale text, but .navItem:hover (same specificity, earlier) repainted it with the theme's light hover surface: light text on light (1.15:1). Now the selected row is the accent with the inverse text, and stays so under the mouse; with no theme the hover fallback is the old #222, so Default is unchanged.
2. Pale text colours made for a dark page (#88ccff links and code, #b7d98a, #e57373, #e0b341 ...) were left literal by the earlier phases as "saturated, readable anywhere"; on a light page they measured 1.05 to 1.9:1 (332 elements in the Scripting Help alone). 76 declarations in 15 stylesheets now map to a semantic token (blue to accent, green to ok, red to danger, amber to warn; the wizard's greens to accent because green is its identity), the fallback being the old literal, so Default is unchanged. The new token `warn` (amber text) is in themeTokens.json and in all ten palettes.
3. Text that follows the theme over a fill that does not (nine primary buttons, the Copilot selection, a dark callout in the Scripting Help and its nested table, the dark-red danger buttons, the tick and tab badges, two scripting-help chips) read dark on dark. Primary buttons are now the accent fill with textInverse; the others keep their literal text next to their fixed fill (theme-keep comments); the table inside the dark callout gets fixed colours (theme-added comments).
4. The map window kept the HUD names for its frame (--sa-panel-bg) and fixed light text, so a light theme gave it a light frame (title 1.25:1). The generated skins now set --sa-island-bg, --sa-island-border and --sa-island-accent: a dark theme passes its own panel colours (what the window always used), a light theme the dark Default pair; the window reads them with the old names as the fallback, so Slate & Amber and Default are unchanged. Route lines and focus rings on the dark picture use the island accent (amber on light themes).
5. The palettes were too lax: textDim only had to reach 3:1 and the semantic colours 3:1, and nothing measured the HUD shell and panel colours. Floors now (themePalettes.test.ts): text, textMuted and textDim 4.5 on bg, surface1-3 and the HUD shell and panel; accent, danger, ok and warn 4.5 on bg, surface1, surface2 and the HUD panel, 3 on surface3 and the HUD shell. All ten palettes were re-fitted by moving only the lightness of the failing colour (hue and saturation kept): 10 textDim, 3 textMuted, and the semantic colours of the light themes and of Dungeon Keep, Level 1, Level 3, Death Mountain, Jungle Fever (small shifts).
Computed colours (10.4): new captures of Default and Slate & Amber at 1440 and 600 (28 surfaces each) against the Phase 9 captures: equal except one element, the new "Level 9" option in the Theme picker (an expected addition), for all four.
Edge cases covered: E2, E3, E8 (raised floors, A17), E9 (PENDING_PALETTES), E10, TH-01, TH-02, TH-03, TH-05, TH-08 · new rows E21 and E22 (A17)
Open finding for the owner (E22): game-coloured text outside the terminal. The opponent label in the HUD and chat lines are coloured by the game's own ANSI colours, which are not themeable (E6): on the five light themes cyan on the light panel reads 2.4:1 (the Level 9 audit reports it as data and does not fail on it). Options at sign-off: leave as it is, or darken ANSI colours when the scheme is light, for the HUD label and chat only (a small function, not the terminal).
Classifiers proposed / approved and added / declined: proposed, to ask once at sign-off with the others: (a) a theme is audited for readability against Default over every surface, not a sample, and a pair worse than Default fails (found 700+ pairs a hand-picked list missed); (b) a text colour that follows the theme over a fill that does not, or a fixed text colour over a themed fill, is a defect (found nine primary buttons); (c) a window that draws over a fixed-colour picture takes its frame from island variables (already the candidate from Phase 8).
API: none in this phase
Incremental screenshots: phase-10_level-9-hud-1440.png, -hud-600.png, -graphics-modal.png, -library.png, -menu-submenu-hover.png, -high-contrast-on.png, -scrollbar-scripting-help.png. Leftovers for the owner to delete (git-ignored; earlier failing runs, they show states since fixed): phase-10_level-9-audit-*.png, scratch json (stab-*, cl-*, probe-steps, detail files in the scratchpad).
Docs: components/hud, features/hudLayout, styles, styles/hud and scripts .ai-context, components/hud .annotated · docs/shattered-maps/surfaces.md updated (the map window's frame now follows the island variables) · checked, still accurate: docs/copilot/client.md (it names MainContainer only for the Copilot switch; the new prop is not about that) · unrelated change: .ai-code-review/20261017-1350-pr160-crafting-helper/bugfix-proposal.md and .ai-code-review/20261017-1350-pr160-crafting-helper/findings.md (a closed review of another pull request, MainContainer is named as it was then) · docs/themes/creating-a-theme.md describes hand-written themes and is rewritten with the palette route in Phase 14 (it must then cover the contrast floors, the island variables and theme-check.mjs)
Skipped verification: none
Plan changes in this phase: A17

## Phase 11 — Theme: Powder Punch (2026-12-05)
Commands: `pnpm --filter @shatteredarchive/game-client test` · `pnpm typecheck` · `pnpm exec eslint <changed ts files>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node scripts/generate-theme-skins.mjs --check` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles` · `theme-check.mjs --theme powder-punch --out <incremental> --prefix phase-11_powder-punch` · `theme-computed-snapshot.mjs` for Default and Slate & Amber at 1440 and 600, then `--compare` with the Phase 10 captures · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK (the Powder Punch skin is its own chunk, powder-punch-*.css 2.5 kB, absent from main-*.css) · typecheck OK · lint 0 errors on the changed files · full game-client run 304 of 304 suites, 4933 of 4933 tests · test:guards 203 of 204 (the one red is the pre-existing check-local-only L2 case, as in Phase 10) · generate-theme-skins --check OK · verify-scss-tokens OK over 56 files · doc-impact 0 unresolved (16 already recorded)
Built (11.1): `'powder-punch'` in HUD_THEME_IDS and one `generatedTheme('powder-punch', ...)` line in THEME_REGISTRY.
Tests added/updated (11.2): themeRegistry.test.ts (Powder Punch joins GENERATED_THEMES, so the shell, boundary, terminal colour and no-onActivate cases run for it; PENDING_PALETTES now lists eight) · MainContainer.themeDurability.test.tsx (both parametrised cases cover powder-punch) · themePalettes.test.ts (new floors, A18: hud accent, warning and critical on the HUD panel, hud accent on the shell, tint colour on the main surfaces).
Live check (11.3), theme-check.mjs, 23 of 23 checks: E3 cold load at 1440 and 600 (194 and 193 frames with the shell, 0 before the theme's tokens) · E2 attribute and footer "Powder Punch" on both shells · the palette's --sa-ui-bg, --sa-accent and --sa-terminal-bg · the terminal stays black · TH-05 live switching from the picker with the modal open · TH-02 select colour-scheme light · text against its background on the HUD, the Graphics modal, a menu with an open submenu and the Library modal · all 25 reachable surfaces no worse than Default (2 low pairs are as low in Default, 25 are game-coloured text, data) · no console or page errors. Not reachable in the local stack, skipped: copilot and simulacrum-admin windows (as in Phase 10). High contrast on is the open finding A13 (1 element, the HUD opponent label, game-coloured).
What the first run found (fixed at the source, see A18): the terminal panel title (hud.accent) 4.0, the WIP badge 4.4 and the lore panel title 3.1: the HUD names and the tint colour are used as text. New floors in themePalettes.test.ts, six palette re-fits by lightness only, tint-rgb set to the text triplet for four palettes, .wipBadge text on the text token.
Looked at: phase-11_powder-punch-hud-1440.png, -hud-600.png, -graphics-modal.png, -library.png (soft pink surfaces, strong magenta accents readable, black terminal, selected nav row accent with inverse text).
Snapshots (11.4): Default and Slate & Amber at 1440 and 600 differ from phase-10_after-* in one element only: the new `option` in the Graphics Layout picker.
Edge cases covered: E2, E3, E8, TH-02, TH-05 (as above)
Classifiers proposed / approved and added / declined: none this phase (the three proposals are collected for the final sign-off)
API: none in this phase
Incremental screenshots: phase-11_powder-punch-*.png (hud 1440 and 600, graphics modal, library, menu, high contrast, 25 audit surfaces) · phase-11_after-{default,slate-amber}-{1440,600}.json
Docs: apps/game-client/src/features/hudLayout/.ai-context (HUD-name and tint floors, re-fit rule) · docs/themes/creating-a-theme.md still describes hand-written themes and is rewritten in Phase 14 (it must cover the floors, the island variables and theme-check.mjs) · no end-user effect beyond a new picker entry, described by the in-app hint and docs/game/themes.md in Phase 14
Skipped verification: none
Plan changes in this phase: A18

## Phase 12 — Theme: Sky High (2026-12-05)
Commands: `pnpm --filter @shatteredarchive/game-client test` · `pnpm typecheck` · `pnpm exec eslint <changed ts files>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node scripts/generate-theme-skins.mjs --check` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles` · `theme-check.mjs --theme sky-high --out <incremental> --prefix phase-12_sky-high` · `theme-computed-snapshot.mjs` for Default and Slate & Amber at 1440 and 600 with `--compare` against phase-11_after-* · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK (the Sky High skin is its own chunk, sky-high-*.css about 2.5 kB, absent from main-*.css) · typecheck OK · lint 0 errors on the changed files · full game-client run 304 suites, 4938 tests · test:guards 203 of 204 (the one red is the pre-existing check-local-only L2 case) · generate-theme-skins --check OK · verify-scss-tokens OK over 56 files · doc-impact 0 unresolved
Built (12.1): `'sky-high'` in HUD_THEME_IDS and one `generatedTheme('sky-high', ...)` line in THEME_REGISTRY.
Tests added/updated (12.2): themeRegistry.test.ts (Sky High joins GENERATED_THEMES, so the palette label, own shells at 1440 and 600, the 900/901 boundary, terminal colours and attribute, and no onActivate are asserted for it; it leaves PENDING_PALETTES) · MainContainer.themeDurability.test.tsx (the shared GENERATED_THEMES list: default -> sky-high -> default on one MainContainer with the connection mounted once, and the 600 px narrow shell).
Live check (12.3), theme-check.mjs, 23 of 23: E3 cold load at both widths · E2 attribute and footer "Sky High" on both shells · the palette's tokens · terminal black · TH-05 live switching with the Graphics modal open · TH-02 select colour-scheme · text against its background on the HUD, the Graphics modal, an open menu and the Library modal · every one of the 25 reachable surfaces no worse than Default · no console or page errors. Not reachable in the local stack, skipped: copilot and simulacrum-admin windows. High contrast on remains the open finding A13.
Looked at: phase-12_sky-high-hud-1440.png and -menu-submenu-hover.png (pale sky surfaces, white panels, deep-blue accents, hovered submenu row distinct from its neighbours)
Snapshots (12.4): Default and Slate & Amber at 1440 and 600 differ from phase-11_after-* in one element only: the new `option` in the Graphics Layout picker.
Edge cases covered: E2, E3, E8, TH-02, TH-05, TH-08 (as above)
Classifiers proposed / approved and added / declined: none this phase
API: none in this phase
Incremental screenshots: phase-12_sky-high-*.png · phase-12_after-{default,slate-amber}-{1440,600}.json
Docs: no new text (the .ai-context rule for palette floors was updated in Phase 11) · docs/themes/creating-a-theme.md and docs/game/themes.md are written in Phase 14
Skipped verification: none
Plan changes in this phase: none

## Phase 13 — Theme: Jungle Fever (2026-12-05)
Commands: `pnpm --filter @shatteredarchive/game-client test` · `pnpm typecheck` · `pnpm exec eslint <changed ts files>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node scripts/generate-theme-skins.mjs --check` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles` · `theme-check.mjs --theme jungle-fever --out <incremental> --prefix phase-13_jungle-fever` · `theme-computed-snapshot.mjs` for Default and Slate & Amber at 1440 and 600 with `--compare` against phase-12_after-* · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK (the Jungle Fever skin is its own chunk, jungle-fever-*.css about 2.5 kB, absent from main-*.css) · typecheck OK · lint 0 errors on the changed files · full game-client run 304 suites, 4948 tests · test:guards 203 of 204 (the one red is the pre-existing check-local-only L2 case) · generate-theme-skins --check OK · verify-scss-tokens OK over 56 files · doc-impact 0 unresolved
Built (13.1): `'jungle-fever'` in HUD_THEME_IDS and one `generatedTheme('jungle-fever', ...)` line in THEME_REGISTRY.
Tests added/updated (13.2): themeRegistry.test.ts (Jungle Fever joins GENERATED_THEMES, so the palette label, own shells at 1440 and 600, the 900/901 boundary, terminal colours and attribute, and no onActivate are asserted for it; it leaves PENDING_PALETTES) · MainContainer.themeDurability.test.tsx (the shared GENERATED_THEMES list: default -> jungle-fever -> default on one MainContainer with the connection mounted once, and the 600 px narrow shell).
Live check (13.3), theme-check.mjs, 23 of 23: E3 cold load at both widths · E2 attribute and footer "Jungle Fever" on both shells · the palette's tokens · terminal black · TH-05 live switching with the Graphics modal open · TH-02 select colour-scheme · text against its background on the HUD, the Graphics modal, an open menu and the Library modal · every one of the 25 reachable surfaces no worse than Default · no console or page errors. Not reachable in the local stack, skipped: copilot and simulacrum-admin windows. High contrast on remains the open finding A13.
Found and fixed: Gate follow-up: shell tests added for the class-icon title (both shells) and the return to the Chat tab (narrow shell), and the durability test now asserts MainContainer passes the palette label to the compact and narrow shells as themeLabel.
Looked at: phase-13_jungle-fever-hud-1440.png and -graphics-modal.png (dark greens, yellow and orange accents, selected nav row amber with dark text, black terminal)
Snapshots (13.4): Default and Slate & Amber at 1440 and 600 differ from phase-12_after-* in one element only: the new `option` in the Graphics Layout picker.
Edge cases covered: E2, E3, E8, TH-02, TH-05, TH-08 (as above)
Classifiers proposed / approved and added / declined: none this phase
API: none in this phase
Incremental screenshots: phase-13_jungle-fever-*.png · phase-13_after-{default,slate-amber}-{1440,600}.json
Docs: no new text (the .ai-context rule for palette floors was updated in Phase 11) · docs/themes/creating-a-theme.md and docs/game/themes.md are written in Phase 14
Skipped verification: none
Plan changes in this phase: none

## Phase 13A — Theme: Dungeon Keep (2026-12-05)
Commands: `pnpm --filter @shatteredarchive/game-client test` · `pnpm typecheck` · `pnpm exec eslint <changed ts files>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node scripts/generate-theme-skins.mjs --check` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles` · `theme-check.mjs --theme dungeon-keep --out <incremental> --prefix phase-13A_dungeon-keep` · `theme-computed-snapshot.mjs` for Default and Slate & Amber at 1440 and 600 with `--compare` against phase-13_after-* (batch, see A19) · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK (the Dungeon Keep skin is its own chunk, dungeon-keep-*.css about 2.5 kB, absent from main-*.css) · typecheck OK · lint 0 errors on the changed files · full game-client run 304 suites, 4978 tests · test:guards 203 of 204 (the one red is the pre-existing check-local-only L2 case) · generate-theme-skins --check OK · verify-scss-tokens OK over 56 files · doc-impact 0 unresolved
Built (13A.1): `'dungeon-keep'` in HUD_THEME_IDS and one `generatedTheme('dungeon-keep', ...)` line in THEME_REGISTRY.
Tests added/updated (13A.2): themeRegistry.test.ts (Dungeon Keep joins GENERATED_THEMES, so the palette label, own shells at 1440 and 600, the 900/901 boundary, terminal colours and attribute, and no onActivate are asserted for it; it leaves PENDING_PALETTES) · MainContainer.themeDurability.test.tsx (the shared GENERATED_THEMES list: default -> dungeon-keep -> default on one MainContainer with the connection mounted once, and the 600 px narrow shell).
Live check (13A.3), theme-check.mjs, 23 of 23: E3 cold load at both widths · E2 attribute and footer "Dungeon Keep" on both shells · the palette's tokens · terminal black · TH-05 live switching with the Graphics modal open · TH-02 select colour-scheme · text against its background on the HUD, the Graphics modal, an open menu and the Library modal · every one of the 25 reachable surfaces no worse than Default · no console or page errors. Not reachable in the local stack, skipped: copilot and simulacrum-admin windows. High contrast on remains the open finding A13.
Found and fixed: Verified in one batch with 13A to 13F (A19): own live check, then one snapshot set and one gate.
Looked at: phase-13a_dungeon-keep-hud-1440.png (dark stone, periwinkle accents, black terminal)
Snapshots (13A.4): Default and Slate & Amber at 1440 and 600 differ from phase-13_after-* (batch, see A19) in one element only: the new `option` in the Graphics Layout picker.
Edge cases covered: E2, E3, E8, TH-02, TH-05, TH-08 (as above)
Classifiers proposed / approved and added / declined: none this phase
API: none in this phase
Incremental screenshots: phase-13A_dungeon-keep-*.png · phase-13A_after-{default,slate-amber}-{1440,600}.json
Docs: no new text (the .ai-context rule for palette floors was updated in Phase 11) · docs/themes/creating-a-theme.md and docs/game/themes.md are written in Phase 14
Skipped verification: none
Plan changes in this phase: none

## Phase 13B — Theme: Level 1 (2026-12-05)
Commands: `pnpm --filter @shatteredarchive/game-client test` · `pnpm typecheck` · `pnpm exec eslint <changed ts files>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node scripts/generate-theme-skins.mjs --check` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles` · `theme-check.mjs --theme level-1 --out <incremental> --prefix phase-13B_level-1` · `theme-computed-snapshot.mjs` for Default and Slate & Amber at 1440 and 600 with `--compare` against phase-13_after-* (batch, see A19) · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK (the Level 1 skin is its own chunk, level-1-*.css about 2.5 kB, absent from main-*.css) · typecheck OK · lint 0 errors on the changed files · full game-client run 304 suites, 4978 tests · test:guards 203 of 204 (the one red is the pre-existing check-local-only L2 case) · generate-theme-skins --check OK · verify-scss-tokens OK over 56 files · doc-impact 0 unresolved
Built (13B.1): `'level-1'` in HUD_THEME_IDS and one `generatedTheme('level-1', ...)` line in THEME_REGISTRY.
Tests added/updated (13B.2): themeRegistry.test.ts (Level 1 joins GENERATED_THEMES, so the palette label, own shells at 1440 and 600, the 900/901 boundary, terminal colours and attribute, and no onActivate are asserted for it; it leaves PENDING_PALETTES) · MainContainer.themeDurability.test.tsx (the shared GENERATED_THEMES list: default -> level-1 -> default on one MainContainer with the connection mounted once, and the 600 px narrow shell).
Live check (13B.3), theme-check.mjs, 23 of 23: E3 cold load at both widths · E2 attribute and footer "Level 1" on both shells · the palette's tokens · terminal black · TH-05 live switching with the Graphics modal open · TH-02 select colour-scheme · text against its background on the HUD, the Graphics modal, an open menu and the Library modal · every one of the 25 reachable surfaces no worse than Default · no console or page errors. Not reachable in the local stack, skipped: copilot and simulacrum-admin windows. High contrast on remains the open finding A13.
Found and fixed: Verified in one batch with 13A to 13F (A19): own live check, then one snapshot set and one gate.
Looked at: phase-13b_level-1-hud-1440.png (deep teal, aqua accents)
Snapshots (13B.4): Default and Slate & Amber at 1440 and 600 differ from phase-13_after-* (batch, see A19) in one element only: the new `option` in the Graphics Layout picker.
Edge cases covered: E2, E3, E8, TH-02, TH-05, TH-08 (as above)
Classifiers proposed / approved and added / declined: none this phase
API: none in this phase
Incremental screenshots: phase-13B_level-1-*.png · phase-13B_after-{default,slate-amber}-{1440,600}.json
Docs: no new text (the .ai-context rule for palette floors was updated in Phase 11) · docs/themes/creating-a-theme.md and docs/game/themes.md are written in Phase 14
Skipped verification: none
Plan changes in this phase: none

## Phase 13C — Theme: Level 3 (2026-12-05)
Commands: `pnpm --filter @shatteredarchive/game-client test` · `pnpm typecheck` · `pnpm exec eslint <changed ts files>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node scripts/generate-theme-skins.mjs --check` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles` · `theme-check.mjs --theme level-3 --out <incremental> --prefix phase-13C_level-3` · `theme-computed-snapshot.mjs` for Default and Slate & Amber at 1440 and 600 with `--compare` against phase-13_after-* (batch, see A19) · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK (the Level 3 skin is its own chunk, level-3-*.css about 2.5 kB, absent from main-*.css) · typecheck OK · lint 0 errors on the changed files · full game-client run 304 suites, 4978 tests · test:guards 203 of 204 (the one red is the pre-existing check-local-only L2 case) · generate-theme-skins --check OK · verify-scss-tokens OK over 56 files · doc-impact 0 unresolved
Built (13C.1): `'level-3'` in HUD_THEME_IDS and one `generatedTheme('level-3', ...)` line in THEME_REGISTRY.
Tests added/updated (13C.2): themeRegistry.test.ts (Level 3 joins GENERATED_THEMES, so the palette label, own shells at 1440 and 600, the 900/901 boundary, terminal colours and attribute, and no onActivate are asserted for it; it leaves PENDING_PALETTES) · MainContainer.themeDurability.test.tsx (the shared GENERATED_THEMES list: default -> level-3 -> default on one MainContainer with the connection mounted once, and the 600 px narrow shell).
Live check (13C.3), theme-check.mjs, 23 of 23: E3 cold load at both widths · E2 attribute and footer "Level 3" on both shells · the palette's tokens · terminal black · TH-05 live switching with the Graphics modal open · TH-02 select colour-scheme · text against its background on the HUD, the Graphics modal, an open menu and the Library modal · every one of the 25 reachable surfaces no worse than Default · no console or page errors. Not reachable in the local stack, skipped: copilot and simulacrum-admin windows. High contrast on remains the open finding A13.
Found and fixed: Verified in one batch with 13A to 13F (A19): own live check, then one snapshot set and one gate.
Looked at: phase-13c_level-3-hud-1440.png (NES greens, bright green accents)
Snapshots (13C.4): Default and Slate & Amber at 1440 and 600 differ from phase-13_after-* (batch, see A19) in one element only: the new `option` in the Graphics Layout picker.
Edge cases covered: E2, E3, E8, TH-02, TH-05, TH-08 (as above)
Classifiers proposed / approved and added / declined: none this phase
API: none in this phase
Incremental screenshots: phase-13C_level-3-*.png · phase-13C_after-{default,slate-amber}-{1440,600}.json
Docs: no new text (the .ai-context rule for palette floors was updated in Phase 11) · docs/themes/creating-a-theme.md and docs/game/themes.md are written in Phase 14
Skipped verification: none
Plan changes in this phase: none

## Phase 13D — Theme: Overworld (2026-12-05)
Commands: `pnpm --filter @shatteredarchive/game-client test` · `pnpm typecheck` · `pnpm exec eslint <changed ts files>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node scripts/generate-theme-skins.mjs --check` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles` · `theme-check.mjs --theme overworld --out <incremental> --prefix phase-13D_overworld` · `theme-computed-snapshot.mjs` for Default and Slate & Amber at 1440 and 600 with `--compare` against phase-13_after-* (batch, see A19) · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK (the Overworld skin is its own chunk, overworld-*.css about 2.5 kB, absent from main-*.css) · typecheck OK · lint 0 errors on the changed files · full game-client run 304 suites, 4978 tests · test:guards 203 of 204 (the one red is the pre-existing check-local-only L2 case) · generate-theme-skins --check OK · verify-scss-tokens OK over 56 files · doc-impact 0 unresolved
Built (13D.1): `'overworld'` in HUD_THEME_IDS and one `generatedTheme('overworld', ...)` line in THEME_REGISTRY.
Tests added/updated (13D.2): themeRegistry.test.ts (Overworld joins GENERATED_THEMES, so the palette label, own shells at 1440 and 600, the 900/901 boundary, terminal colours and attribute, and no onActivate are asserted for it; it leaves PENDING_PALETTES) · MainContainer.themeDurability.test.tsx (the shared GENERATED_THEMES list: default -> overworld -> default on one MainContainer with the connection mounted once, and the 600 px narrow shell).
Live check (13D.3), theme-check.mjs, 23 of 23: E3 cold load at both widths · E2 attribute and footer "Overworld" on both shells · the palette's tokens · terminal black · TH-05 live switching with the Graphics modal open · TH-02 select colour-scheme · text against its background on the HUD, the Graphics modal, an open menu and the Library modal · every one of the 25 reachable surfaces no worse than Default · no console or page errors. Not reachable in the local stack, skipped: copilot and simulacrum-admin windows. High contrast on remains the open finding A13.
Found and fixed: Verified in one batch with 13A to 13F (A19): own live check, then one snapshot set and one gate.
Looked at: phase-13d_overworld-hud-1440.png (sand surfaces, water-blue accents)
Snapshots (13D.4): Default and Slate & Amber at 1440 and 600 differ from phase-13_after-* (batch, see A19) in one element only: the new `option` in the Graphics Layout picker.
Edge cases covered: E2, E3, E8, TH-02, TH-05, TH-08 (as above)
Classifiers proposed / approved and added / declined: none this phase
API: none in this phase
Incremental screenshots: phase-13D_overworld-*.png · phase-13D_after-{default,slate-amber}-{1440,600}.json
Docs: no new text (the .ai-context rule for palette floors was updated in Phase 11) · docs/themes/creating-a-theme.md and docs/game/themes.md are written in Phase 14
Skipped verification: none
Plan changes in this phase: none

## Phase 13E — Theme: Death Mountain (2026-12-05)
Commands: `pnpm --filter @shatteredarchive/game-client test` · `pnpm typecheck` · `pnpm exec eslint <changed ts files>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node scripts/generate-theme-skins.mjs --check` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles` · `theme-check.mjs --theme death-mountain --out <incremental> --prefix phase-13E_death-mountain` · `theme-computed-snapshot.mjs` for Default and Slate & Amber at 1440 and 600 with `--compare` against phase-13_after-* (batch, see A19) · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK (the Death Mountain skin is its own chunk, death-mountain-*.css about 2.5 kB, absent from main-*.css) · typecheck OK · lint 0 errors on the changed files · full game-client run 304 suites, 4978 tests · test:guards 203 of 204 (the one red is the pre-existing check-local-only L2 case) · generate-theme-skins --check OK · verify-scss-tokens OK over 56 files · doc-impact 0 unresolved
Built (13E.1): `'death-mountain'` in HUD_THEME_IDS and one `generatedTheme('death-mountain', ...)` line in THEME_REGISTRY.
Tests added/updated (13E.2): themeRegistry.test.ts (Death Mountain joins GENERATED_THEMES, so the palette label, own shells at 1440 and 600, the 900/901 boundary, terminal colours and attribute, and no onActivate are asserted for it; it leaves PENDING_PALETTES) · MainContainer.themeDurability.test.tsx (the shared GENERATED_THEMES list: default -> death-mountain -> default on one MainContainer with the connection mounted once, and the 600 px narrow shell).
Live check (13E.3), theme-check.mjs, 23 of 23: E3 cold load at both widths · E2 attribute and footer "Death Mountain" on both shells · the palette's tokens · terminal black · TH-05 live switching with the Graphics modal open · TH-02 select colour-scheme · text against its background on the HUD, the Graphics modal, an open menu and the Library modal · every one of the 25 reachable surfaces no worse than Default · no console or page errors. Not reachable in the local stack, skipped: copilot and simulacrum-admin windows. High contrast on remains the open finding A13.
Found and fixed: Verified in one batch with 13A to 13F (A19): own live check, then one snapshot set and one gate.
Looked at: phase-13e_death-mountain-hud-1440.png (burnished red and ember orange on near-black red)
Snapshots (13E.4): Default and Slate & Amber at 1440 and 600 differ from phase-13_after-* (batch, see A19) in one element only: the new `option` in the Graphics Layout picker.
Edge cases covered: E2, E3, E8, TH-02, TH-05, TH-08 (as above)
Classifiers proposed / approved and added / declined: none this phase
API: none in this phase
Incremental screenshots: phase-13E_death-mountain-*.png · phase-13E_after-{default,slate-amber}-{1440,600}.json
Docs: no new text (the .ai-context rule for palette floors was updated in Phase 11) · docs/themes/creating-a-theme.md and docs/game/themes.md are written in Phase 14
Skipped verification: none
Plan changes in this phase: none

## Phase 13F — Theme: Lilac Dusk (2026-12-05)
Commands: `pnpm --filter @shatteredarchive/game-client test` · `pnpm typecheck` · `pnpm exec eslint <changed ts files>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node scripts/generate-theme-skins.mjs --check` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles` · `theme-check.mjs --theme lilac-dusk --out <incremental> --prefix phase-13F_lilac-dusk` · `theme-computed-snapshot.mjs` for Default and Slate & Amber at 1440 and 600 with `--compare` against phase-13_after-* (batch, see A19) · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK (the Lilac Dusk skin is its own chunk, lilac-dusk-*.css about 2.5 kB, absent from main-*.css) · typecheck OK · lint 0 errors on the changed files · full game-client run 304 suites, 4978 tests · test:guards 203 of 204 (the one red is the pre-existing check-local-only L2 case) · generate-theme-skins --check OK · verify-scss-tokens OK over 56 files · doc-impact 0 unresolved
Built (13F.1): `'lilac-dusk'` in HUD_THEME_IDS and one `generatedTheme('lilac-dusk', ...)` line in THEME_REGISTRY.
Tests added/updated (13F.2): themeRegistry.test.ts (Lilac Dusk joins GENERATED_THEMES, so the palette label, own shells at 1440 and 600, the 900/901 boundary, terminal colours and attribute, and no onActivate are asserted for it; it leaves PENDING_PALETTES) · MainContainer.themeDurability.test.tsx (the shared GENERATED_THEMES list: default -> lilac-dusk -> default on one MainContainer with the connection mounted once, and the 600 px narrow shell).
Live check (13F.3), theme-check.mjs, 23 of 23: E3 cold load at both widths · E2 attribute and footer "Lilac Dusk" on both shells · the palette's tokens · terminal black · TH-05 live switching with the Graphics modal open · TH-02 select colour-scheme · text against its background on the HUD, the Graphics modal, an open menu and the Library modal · every one of the 25 reachable surfaces no worse than Default · no console or page errors. Not reachable in the local stack, skipped: copilot and simulacrum-admin windows. High contrast on remains the open finding A13.
Found and fixed: Verified in one batch with 13A to 13F (A19): own live check, then one snapshot set and one gate. PENDING_PALETTES is gone: themeRegistry.test.ts asserts that every palette has a registry entry and that the id list is the ten palettes plus default and slate-amber (E9); hudThemeStore.test.ts uses a nonexistent id for its fallback case, since dungeon-keep is registered now.
Looked at: phase-13f_lilac-dusk-hud-1440.png (lilac surfaces, violet accents)
Snapshots (13F.4): Default and Slate & Amber at 1440 and 600 differ from phase-13_after-* (batch, see A19) in one element only: the new `option` in the Graphics Layout picker.
Edge cases covered: E2, E3, E8, TH-02, TH-05, TH-08 (as above)
Classifiers proposed / approved and added / declined: none this phase
API: none in this phase
Incremental screenshots: phase-13F_lilac-dusk-*.png · phase-13F_after-{default,slate-amber}-{1440,600}.json
Docs: no new text (the .ai-context rule for palette floors was updated in Phase 11) · docs/themes/creating-a-theme.md and docs/game/themes.md are written in Phase 14
Skipped verification: none
Plan changes in this phase: none

## Phase 14 — Game client: documentation, hint and final checks (2026-12-05)
Commands: `pnpm --filter @shatteredarchive/game-client test` · `pnpm --filter @shatteredarchive/game-client test --coverage --collectCoverageFrom=<changed files>` · `pnpm typecheck` · `pnpm exec eslint <changed ts and tsx files>` · `pnpm --filter @shatteredarchive/game-client build` · `pnpm test:guards` · `node scripts/generate-theme-skins.mjs --check` · `node scripts/verify-scss-tokens.mjs apps/game-client/src/styles` · `node theme-showcase.mjs --out <item>/screenshots/showcase` · `node scripts/check-doc-impact.mjs <item folder>`
Results: build OK (ten skin chunks, each 2.4 to 2.6 kB, level-1 to jungle-fever, none in main-*.css which stays 114.20 kB) · typecheck OK · lint 0 errors (1 existing react-hooks warning in GraphicsSettingsModal.tsx on a line this work did not change) · full game-client run 305 of 305 suites, 4982 of 4982 tests · coverage: ThemeHelp.tsx, CompactLayoutShell.tsx, CompactLayoutShellNarrow.tsx, themePalettes.ts, themeRegistry.ts and terminalColors.ts 100 percent of statements, branches and lines; hudThemeStore.ts 92.85 percent statements and 100 percent branches (the one line left is the existing catch around localStorage, unchanged); GraphicsSettingsModal.tsx 66 percent, every uncovered range (39-40, 61-81, 146-158, 164, 168-178, 251-283) is the Rendering tab and the existing config code, the Layout section added here is covered · test:guards 203 of 204 (the one red is the pre-existing check-local-only L2 case) · generate-theme-skins --check OK · verify-scss-tokens OK over 56 files · doc-impact 0 unresolved
Tests added/updated: ThemeHelp.test.tsx (labelled article with the three statements, Back calls onBack once) · GraphicsSettingsModal.test.tsx (the (i) opens the help in place of the picker, the picker keeps the chosen theme while hidden and Back restores it and the saved theme, a second press closes the help) · hudThemeStore.test.ts (the fallback case uses a nonexistent id now that every palette is registered) · themeRegistry.test.ts (nothing is pending: the id list is the ten palettes plus default and slate-amber, E9) · CompactLayoutShell(.Narrow).test.tsx (class icon in the title, plain name otherwise, return to the Chat tab) · MainContainer.themeDurability.test.tsx (the label reaches both shells as themeLabel).
Edge cases covered: E9 (registry, id list and palettes are one set), TH-05 (live switching, in the theme-check runs of Phases 10 to 13F), TH-06 to TH-08 (documented as gotchas 11, 12 and 16).
Classifiers proposed / approved and added / declined: none this phase (collected for the final sign-off)
API: none in this phase
Incremental screenshots: none new in this phase (the progress shots of Phases 10 to 13F stay in screenshots/incremental)
Showcase screenshots (shipped with the PR, screenshots/showcase/, also kept in Shattered-AI tools/browser-test/output/showcase/new-themes): showcase_01_theme-picker · showcase_02_level-9 · showcase_03_dungeon-keep · showcase_04_level-1 · showcase_05_level-3 · showcase_06_overworld · showcase_07_death-mountain · showcase_08_powder-punch · showcase_09_sky-high · showcase_10_lilac-dusk · showcase_11_jungle-fever · showcase_12_narrow-powder-punch · showcase_13_theme-help. Looked at: 01 (twelve entries in the picker, the blue (i)), 08 (Powder Punch with the Graphics window, selected row accent), 12 (narrow shell, the footer names Powder Punch), 13 (the help in place of the picker, Sky High); the other themes were looked at in their Phase 10 to 13F live checks.
Snapshots: Default and Slate & Amber at 1440 and 600 were last compared in Phase 13F (only the six new picker options differ from Phase 13); this phase changed only the Layout section of the Graphics window (a help row above the picker, which Default and Slate & Amber also show: that is the intended difference).
In-app wording (14.3, chosen by the owner as a Help (i)): "About themes. A theme recolours the whole client: the menu bar, the side panels, the windows you open from the menus and the frame around the terminal. The change applies at once and is remembered in this browser. The terminal stays black with light text in every theme. Text the game colours keeps the colours the game sends, so on a light theme some of it is paler than the page."
Docs: developer: docs/themes/README.md, tokens-and-palettes.md (new, with the W1 to W4 After diagrams), creating-a-theme.md (two routes, terminal and themeLabel in the contract, new verification steps, a palette-route prompt), gotchas.md (entries 11 to 19 and a note under 4) · end-user: docs/game/themes.md (new) and the in-app Help (i) · indexes: docs/game/.ai-context and .annotated, components/.annotated, hudLayout/.ai-context
Documents the doc-impact check names, checked, still accurate (they name files this work touched only in passing, for example MainContainer.tsx, ChatPane.module.scss, autoleveling-engine.ts, the Contribute and Plugin modals' stylesheets, whose text did not change): docs/copilot/client.md, docs/game/chat-panes.md, docs/game/contribute.md, docs/game/emergency-stop.md, docs/game/plugin-config.md, docs/game/simulacrum-admin.md, docs/game/user-account.md, docs/game-client.md, docs/shattered-maps/locating.md, docs/shattered-maps/surfaces.md (updated for the island variables in Phase 10), the two docs/superpowers custom-hud-layout files (historical), the .ai-code-review pr160 files (an unrelated review)
Skipped verification: none
Plan changes in this phase: A20

## Phase 15 — Mobile: theme foundation and picker (2026-12-05)
Baseline (mobile, main @ aa3da2b, before any edit): `pnpm exec tsc --noEmit` clean · `pnpm run lint` 0 errors, 375 warnings · `pnpm test --runInBand` 228 suites, 3853 tests.
Commands: `pnpm test --runInBand` (dsl-client, full) · `pnpm test --runInBand --coverage --collectCoverageFrom=<new files>` · `pnpm exec tsc --noEmit` · `pnpm run lint` · `pnpm exec eslint <changed files>` · ShatteredArchive `pnpm run check:theme-parity -- --mobile <dsl-client>` · `pnpm run test:guards` · `node scripts/check-doc-impact.mjs <item folder>` · `node Shattered-AI/tools/mobile-test/session.mjs up --planned-phase | down --reset`
Results: tsc clean · lint 0 errors, 374 warnings (one fewer than the baseline; the warnings in the new test files are style-only) · mobile run 235 of 235 suites, 3933 of 3933 tests · coverage of the new code: features/theme and components/theme 100 percent statements, functions and lines, branches 99 percent (the one branch left is the existing `useColorScheme() ?? 'light'` fallback in useThemeColor.ts, whose hook type never returns nothing on the app's platform) · parity check OK · test:guards 206 of 207 (the one red is the pre-existing check-local-only L2 case, as in Phase 14) · doc-impact 0 unresolved (14 already recorded)
Tests added/updated (mobile): features/theme/__tests__/theme-types-test.ts (palette shape, every id, bad colour rejected by name) · theme-storage-test.ts (default id, each id round-trips, a corrupt or unknown stored value reads Default and counts as loaded, one read shared, a failing read leaves the store not loaded and writes nothing, retry with a doubling wait, a save before a successful read is refused with the store and listeners untouched, an unknown id refused, two quick saves leave the last stored in order, subscribers told once per change and not after unsubscribing, a failed write keeps the choice and says so) · app-theme-test.ts (c, a, hud and terminal under Default and under each palette, one object per id, navigation theme identical under Default and palette-coloured otherwise, status-bar style, swatches) · theme-provider-test.tsx (a mounted makeStyles screen changes colour when a save changes the choice, Default outside a provider, one StyleSheet per theme (E-M3), a failed read shows Default and picks up the stored theme on retry, no update after unmount, a read finishing after unmount ignored, makeStylesFor) · themed-navigation-test.tsx (DarkTheme itself and 'auto' under Default, dark and light palettes) · components/__tests__/ThemePicker-test.tsx (eleven rows, selection, a pick applies and is stored, the picker is drawn in the active theme, notices for a not-yet-loaded read and a failed write, every saveNotice wording) · TabLayout-test.tsx (tint and inactive colour, unread dot colour, More sheet colours under Default and a palette) · hooks/__tests__/useThemeColor-test.tsx (template colours under Default, palette tokens under a palette, a colour passed in props still wins) · ShatteredArchive scripts/check-theme-palette-parity.test.mjs (3 tests, in test:guards).
Edge cases covered: PORT-02 and E-M1 (storage tests above: load-before-save refused, failing read retried and not an empty store, quick saves in order) · E-M3 (one StyleSheet per theme and per factory) · PORT-04 (parity script: OK on the real copy, fails on a changed copy, test) · E-M4 (seen on the emulator: the status-bar icons follow the theme, the system navigation bar stays the system's own, recorded as the limit) · TESTENV-01 (the session printed and checked every origin before anything else: site and world map on loopback, the walkable-area and reference origins on the emulator alias, the hub on the dev name).
Classifiers proposed / approved and added / declined: none this phase
API: none in this phase
UI check (emulator-5554, Metro started by the session in a planned phase, dev stack, no sign-in needed for this phase): Default Settings with the Theme section and the tick on Default; Level 9, Dungeon Keep and Powder Punch picked in turn (the picker card, rows, tab bar recolour at once); the app force-stopped and relaunched keeps Powder Punch (the tab bar and the active Home tab in the palette accent). `down --reset` cleared the app data and stopped only the Metro it started; the physical phone was not touched. Looked at: all five shots. What they show: the picker and tab bar follow the theme; the Settings page and the Home body still use their own colours (Phases 16 to 20), which is the plan's state on exit.
Incremental screenshots: phase-15_theme-picker-default.png · phase-15_theme-picker-level-9.png · phase-15_theme-picker-dungeon-keep.png · phase-15_theme-picker-powder-punch.png · phase-15_relaunch-keeps-theme.png
Docs: mobile `features/theme/.ai-context` (new) · `docs/features/themes.md` and the mobile half of docs/themes/tokens-and-palettes.md are written in Phase 21 (the plan's own split) · end-user: no user-visible documentation yet, the picker is described with the whole mobile feature in Phase 21
Skipped verification: none
Plan changes in this phase: A22

## Phase 16 — Mobile: play screen and HUD (2026-12-05)
Commands: `node scripts/tokenize-mobile-styles.mjs --report | --write | --verify <21 files + ui.tsx>` (ShatteredArchive, base = the mobile repo's HEAD, main @ aa3da2b) · `pnpm test --runInBand --coverage --collectCoverageFrom=<changed files>` (dsl-client) · `pnpm exec tsc --noEmit` · `pnpm run lint` · `pnpm run test:guards` · `node scripts/check-doc-impact.mjs <item folder>` · `session.mjs up --planned-phase | down --reset` (play check) · `adb reverse tcp:4000 tcp:4000` (removed afterwards)
Results: tsc clean · lint 0 errors, 386 warnings (baseline 375; the twelve added are style warnings in appended test code, for example `require` in a describe block, and the files written for this work are clean) · mobile run 236 of 236 suites, 3941 of 3941 tests · coverage: CraftingPanel.tsx, EquipmentHotbar.tsx, theme-test-utils.tsx 100 percent; ui.tsx 100 percent statements, 96 percent branches (line 77, the existing label fallback); AnsiViewer.tsx and PlayContainer.tsx are existing files with uncovered ranges that this phase did not add (AnsiViewer 66-67, 175-176, 194, 264-290, 353-354; PlayContainer 150-151, 167, 184-185, 217, 238, 246, 296, 365, 426), the colour changes in them are covered by the new theme tests · test:guards 230 of 231 (the pre-existing L2 case) · doc-impact 0 unresolved
Default-equality (16.2, mechanical): `--verify` over the 21 files of 16.1 and ui.tsx: all equal to the base, key by key (CraftingPanel and the files that named COLORS compare through scripts/tokenize-mobile-styles.constants.json).
Conversion: 167 colours themed by the first run and 12 more by the corrected re-run; the colours left on purpose are data or have no role: health, mana and move bars, the emergency stop red family, an alert's amber and green tints, the Autopilot control's own strip (Phase 18), ANSI base text and the black terminal input row; 22 items listed for a person (module constants such as COLORS.x, the bar colour props), handled by hand (CraftingPanel and the Autopilot colour set) or left as data.
Tests added/updated (mobile): PlayContainer-test (Default keeps #1E1E1E and #2a2a2a, level-1 takes the palette surface and border, a live change both ways) · EquipmentHotbar-test (default, jungle-fever, back, live) · CraftingPanel-test (status dot and button colours under Default and a palette, the idle dot) · AnsiViewer-test (the terminal is black in level-9, powder-punch and jungle-fever, #1E1E1E under Default) · autopilot-colors-test (themedColors equals COLORS under Default, takes the palette tokens, one object per theme) · features/theme/theme-test-utils.tsx (withTheme, styleValues, tests only). ShatteredArchive: scripts/tokenize-mobile-styles.test.mjs, 24 tests (the codemod and the verifier: sheets, saturated roles, text on fills, pairing by name, re-run convergence, hosts, manual cases, constants), in test:guards.
Edge cases covered: E-M3 (switch tests with the screen mounted) · TESTENV-03 (the Connect dialog was pre-filled with the real game's host; replaced with localhost and port 4000 and read back before Connect) · TESTENV-04 (landscape produced on the emulator with the rotation setting, restored afterwards) · E12 (the shots show the login prompt of the local ROM, no character) · web classifiers (b) and (a) applied to the phone: text over a fixed fill stays fixed; a first run showed themed text on the accent button and a light terminal, fixed.
Classifiers proposed / approved and added / declined: none this phase (collected for the final sign-off)
API: none in this phase
UI check (emulator-5554, dev stack, the local merc-mud on 127.0.0.1:4000 through adb reverse, no account used): the play screen connected under Default, Level 9 (light) and Jungle Fever (dark), the last also in landscape. Looked at: all of them. What they show: HUD strip, vitals, tab bar, compass buttons, the Send button and the status bar follow the theme; the terminal and the command row stay black in every theme; the Autopilot control strip (Idle, the three round buttons) is still the dark grey of Default, which Phase 18 converts. The session was torn down with `down --reset`.
Incremental screenshots: phase-16_play-default.png · phase-16_play-level-9.png · phase-16_play-jungle-fever.png · phase-16_play-jungle-fever-landscape.png
Docs: indexes: mobile components/.ai-context, components/hud/.ai-context, features/theme/.ai-context · developer and end-user docs for mobile theming are written in Phase 21 (the plan's split)
Skipped verification: none
Plan changes in this phase: A23

## Phase 17 — Mobile: chat (2026-12-05)
Commands: `node scripts/tokenize-mobile-styles.mjs --write` then `--verify --base HEAD` on the ten chat files (all equal under Default); in dsl-client: `pnpm exec tsc --noEmit` · `pnpm run lint` · `pnpm test --runInBand --coverage --collectCoverageFrom=<the chat files + features/chat/chat-channels.ts>` · `node scripts/check-doc-impact.mjs <item folder>` (ShatteredArchive)
Results: build n/a (Expo, Metro bundled on the emulator) · typecheck OK · lint 0 errors, 385 warnings (386 before this phase; none in the chat source files) · tests 236/236 suites, 3946/3946 tests (5 added) · coverage ChatRow, ChatComposer, DestinationPicker, ChannelListSheet, ChannelTabStrip, ChannelSidebar 100/100/100/100; chat-channels.ts 99.3 stmts / 98.8 branches / 100 lines (line 161 is old code) · doc-impact 0 unresolved
Converted: ChatComposer, DestinationPicker, ChatSettingsSheet, LanguageSelector, ChannelListSheet, ChannelSidebar, ChannelActionsSheet, ChannelTabStrip, ChatRow, app/(tabs)/chat.tsx (139 sites by the codemod, 22 by hand). By hand: the channel-label text (`channelTextColor` takes the theme surface and the theme text as its neutral colour, A24), the hint and reason constants (theme tokens with the old literal as fallback), the message field's cursor, the language strip's border, the history tint's solid base. Left on purpose: channel identity colours (data), `sendLabelColor` (text over a channel-colour fill, chosen by contrast), `chat-channel-colors.ts` and `chat-language.ts` (no stylesheet colours).
Tests added/updated: components/__tests__/ChannelTabStrip-test.tsx (a channel label stays the light cyan under Default, darkens to 4.5:1 on Level 9's surface, and returns under Default) · ChatComposer-test.tsx (Default keeps #1E1E1E and the #d4d4d4 cursor; Powder Punch takes the palette surface, text cursor and muted placeholder; back to Default equals the first reading) · features/chat/__tests__/chat-channels-test.ts (the neutral argument: null and unparsable colour give it, a pale colour mixes toward it, an impossible contrast falls back to it, an unparsable neutral and the default are unchanged). The 622 existing chat tests stayed green.
Edge cases covered: E-M3 (a theme change re-skins live and back: ChatComposer-test) · E22 for the chat (readable channel label on a light theme: ChannelTabStrip-test and the emulator shots) · Default equality (`--verify`, ten files).
Classifiers proposed / approved and added / declined: none new (the three already queued for the final sign-off apply here too).
API: none in this phase
Incremental screenshots: phase-17_chat-default.png · phase-17_chat-level-9.png · phase-17_chat-powder-punch.png · phase-17_chat-sky-high.png · phase-17_picker-default.png · phase-17_picker-level-9.png · phase-17_channels-powder-punch.png · phase-17_channels-sky-high.png
UI check (emulator-5554, dev stack through session.mjs up --planned-phase, no sign-in needed, torn down with down --reset): the Chat tab, the "Send to" sheet and the channel list under Default, Level 9, Powder Punch and Sky High: surfaces, text and the channel colours read on each. NOT shown (TESTENV-04): the tab strip, sidebar and message rows with messages, and the keyboard open: they need a connected game character; the tab label contrast is proven by the unit test above. Owner of the gap: the owner's live check.
Docs: indexes: mobile features/chat/.annotated (channelTextColor's neutral argument), components/chat/.annotated (ChatRow badge) · developer and end-user docs for mobile theming are written in Phase 21 (the plan's split) · doc-impact: 0 unresolved
Skipped verification: none
Plan changes in this phase: A24

## Phase 18 — Mobile: settings and autopilot (2026-12-05)
Commands: node scripts/tokenize-mobile-styles.mjs --write and --verify --base HEAD (all equal under Default); in ShatteredArchive: node --test scripts/tokenize-mobile-styles.test.mjs and pnpm run test:guards; in dsl-client: pnpm exec tsc --noEmit, pnpm run lint, pnpm test --runInBand --coverage --collectCoverageFrom=<the converted files>; node scripts/check-doc-impact.mjs <item folder>
Results: build n/a (Expo, bundled by Metro on the emulator) · typecheck OK · lint 0 errors, 385 warnings (none new in the converted files) · tests 237/237 suites, 3948/3948 tests (2 added) · coverage autopilot.tsx, AutopilotPlayControl.tsx, RunButtons.tsx, ScreenLayoutSettings.tsx, PanelModeChips.tsx 100/100/100/100, ui.tsx 100 stmts / 96.2 branches / 100 lines (line 77 is old code) · codemod tests 29/29 · test:guards 235/236 (the one failure is the existing L2 check-local-only test, unrelated, red before this item) · doc-impact 0 unresolved
Converted: app/(tabs)/settings.tsx (the part left after Phase 15), app/autopilot.tsx, components/autoleveling/{ui, AutopilotPlayControl, ConditionList, TargetsSection, RouteSection, AutopilotHelp, AreaSection, CombatSection, AutopilotSettingsCard, RunButtons}.tsx, components/hud/ScreenLayoutSettings.tsx: 126 sites by the codemod (extended, A25), by hand the run-state dot (statusColor takes the theme's colours), the run buttons and the small tag of a selected Scrollback chip. Left on purpose: none in these files (the HP/mana bars and the emergency stop were Phase 16's).
Tests added/updated: components/autoleveling/__tests__/ui-theme-test.tsx (the shared controls: Default keeps #12332d chip fill, #000 primary text and COLORS; Level 9 takes the palette, the primary button's text turns to the inverse colour, the selected chip is a translucent accent; back to Default equals the first reading) · scripts/tokenize-mobile-styles.test.mjs (+5: known constants, black text on an accent fill, accent-tint fills and the danger press tint, an existing makeStyles sheet, state-named styles). The 1097 existing settings, Autopilot and HUD tests stayed green.
Edge cases covered: E-M3 (live switch and back: ui-theme-test) · Default equality (--verify, all 44 files) · a pair split by naming (textSelected on chipSelected): found by the first Level 9 shot, fixed in the codemod, covered by its new test.
Classifiers proposed / approved and added / declined: none new (the three queued for the final sign-off apply here too).
API: none in this phase
Incremental screenshots: phase-18_settings-level-9-3.png · phase-18_settings-level-9-5.png · phase-18_autopilot-default-1.png · phase-18_autopilot-level-9-1.png · phase-18_autopilot-powder-punch-1.png · phase-18_autopilot-jungle-fever-1.png · phase-18_play-jungle-fever.png
UI check (emulator-5554, dev stack through session.mjs up --planned-phase, no sign-in, torn down with down --reset): the settings tab scrolled from the top under Level 9 (selected chips now white on the accent, the Autopilot card's chip a tinted accent), the Autopilot page under Default, Level 9, Powder Punch and Jungle Fever, and the play-screen strip (Jungle Fever, not connected). NOT shown (TESTENV-04): the run states with a connected character (the running dot, an active area); the colour mapping is unit tested. Owner of the gap: the owner's live check.
Docs: indexes: mobile components/autoleveling/.ai-context · developer and end-user docs for mobile theming are written in Phase 21 (the plan's split) · doc-impact: 0 unresolved
Skipped verification: none
Plan changes in this phase: A25

## Phase 19 — Mobile: scripts, walkable areas and the world map (2026-12-05)
Commands: node scripts/tokenize-mobile-styles.mjs --write / --verify on the 10 files · (dsl-client) pnpm exec tsc --noEmit · pnpm run lint · pnpm test --runInBand --coverage --collectCoverageFrom=<map-chrome.ts, html.ts, WorldMapScreen.tsx> · (ShatteredArchive) node --test scripts/tokenize-mobile-styles.test.mjs · pnpm run test:guards · node scripts/check-doc-impact.mjs <item folder>
Results: build n/a (Expo, no build step in the gate) · typecheck OK · lint OK (0 errors, 385 warnings, was 385) · tests 3957/3957 in 238 suites · coverage map-chrome.ts 100/100/100, html.ts 100 stmts / 97.29 branches / 100 lines, WorldMapScreen.tsx 99.25 / 97.51 / 100 · codemod 31/31 · test:guards 237/238 (the failing L2 check-local-only test is pre-existing and unrelated)
Tests added/updated: features/world-map/__tests__/map-chrome-test.ts (Default equals the old CSS; distinct colours substitute only the chrome; light and dark scheme; palette mapping; restyle equals a fresh build and is reversible; hostile values refused), components/__tests__/WorldMapScreen-test.tsx (E-M2: theme change while a map is open loads the restyled page, sends the area again; no map open builds nothing), components/__tests__/PluginCard-test.tsx (live theme switch and back), scripts/tokenize-mobile-styles.test.mjs (map greys, 8-digit backdrops)
Edge cases covered: E-M2 (WorldMapScreen-test), Default unchanged (map-chrome-test, PluginCard-test, --verify equal), hostile stored colour values (map-chrome-test)
Classifiers proposed / approved and added / declined: none new (the three proposals stay for the final sign-off)
API: none in this phase
Incremental screenshots: phase-19_scripts-level-9.png · phase-19_editor-level-9.png · phase-19_world-map-list-level-9.png · phase-19_world-map-level-9.png · phase-19_world-map-jungle-fever.png
UI check (emulator-5554, dev stack through session.mjs up --planned-phase, no sign-in): the Scripts tab and the trigger editor under Level 9, the world map list and the Althainia map under Level 9 and Jungle Fever (screen chrome themed, the map surface dark by design). NOT shown: a plugin card with the settings open on the phone (unit tested under a theme switch) and a Default map shot (Default equals the old CSS in a unit test).
Docs: indexes: mobile features/world-map/.ai-context and .annotated (map-chrome.ts) · components/scripts has no new context to add · mobile theming docs are written in Phase 21 · doc-impact: 0 unresolved
Skipped verification: none
Plan changes in this phase: A26

## Phase 20 — Mobile: book editor, organisations, home and remaining tabs (2026-12-05)
Commands: node scripts/tokenize-mobile-styles.mjs --write / --verify on the 16 files of 20.1 · (dsl-client) pnpm exec tsc --noEmit · pnpm run lint · pnpm test --runInBand --coverage --collectCoverageFrom=<changed files> · (ShatteredArchive) node --test scripts/tokenize-mobile-styles.test.mjs · pnpm run test:guards · node scripts/check-doc-impact.mjs <item folder>
Results: build n/a (Expo) · typecheck OK · lint OK (0 errors, 385 warnings, unchanged) · tests 3968/3968 in 242 suites · coverage HomeGrid 100/80/100, SidebarItem 100/88.9/100, SidebarList 100/86.2/100, ConnectModal 95.8/90.3/93.3 (the uncovered lines were not touched), dsl-renderer 75.9/63.9/100 (uncovered: the old escape and entity branches, not touched) · codemod 32/32 · test:guards 238/239 (the failing L2 check-local-only test is pre-existing and unrelated)
Tests added/updated: components/book-editor/__tests__/BookEditorScreen-theme-test.tsx (live switch Default -> Level 9 -> Default, the preview stays on DSL_PREVIEW_BG while the rest follows the theme), features/book-editor/__tests__/dsl-renderer-test.ts (the ground constants, the reverse-video span, the block text colour), components/homepage/__tests__/HomeGrid-test.tsx (status bar style per theme), components/__tests__/ReferenceScreen-test.tsx (website frame dark, status strip themed), components/__tests__/ConnectModal-test.tsx (connected banner under a theme), scripts/tokenize-mobile-styles.test.mjs (the new roles)
Edge cases covered: Default unchanged (--verify equal for 16 files; Default fallbacks asserted in the new tests), E22 for the book preview (dark island, tested), status bar legibility on a light theme (HomeGrid-test, emulator shot), theme switch while open (BookEditorScreen-theme-test)
Classifiers proposed / approved and added / declined: none new (evidence for the owner's proposed classifier recorded in A27)
API: none in this phase
Incremental screenshots: phase-20_home-default.png · phase-20_home-sky-high.png · phase-20_book-editor-default.png · phase-20_book-editor-sky-high.png · phase-20_more-default.png · phase-20_more-sky-high.png · phase-20_organizations-default.png · phase-20_organizations-sky-high.png · phase-20_directions-default.png · phase-20_directions-sky-high.png · phase-20_reference-default.png · phase-20_reference-sky-high.png
UI check (emulator-5554, dev stack, no sign-in): the home grid, the book editor (empty parchment tab), the More menu, organisations (the logged-out message), saved directions and the reference tab under Default and Sky High. The first Sky High pass showed the status bar clock invisible on every tab and on Reference (dark on the dark website frame): fixed (A27 items 4 and 5) and shot again. NOT shown (TESTENV-04): the book editor with an open parchment and its preview, the organisations list (needs a signed-in account): both are covered by the unit tests above.
Hex-literal search of 20.3 (the codemod --report over every .ts/.tsx of app, components, features, constants and hooks outside __tests__): 72 literals left in 20 files, all deliberate: the terminal and the HUD over it (AnsiViewer, InputRestoreButton, FloatingVitals, VitalsBar, FloatingPanel, FloatingSpeechStop, EdgeDock, DockFlyout: black or translucent-black grounds, HP/mana and the stop red), the emergency stop (EmergencyStopBar, EmergencyStopKeyRow), the DSL colour table and toolbar swatches (dsl-renderer, EditorToolbar: data), the explore page code chips, code blocks and callouts (fixed fill and fixed text together), the website frame (reference.tsx), the error boundary outside the provider (app/_layout.tsx), ConnectModal's disconnect button and the Compass active mode button (fixed fill with fixed text), the stun highlight plugin (data), TickTimer's amber. No themed text sits on a fixed fill or the reverse (the one that did, the ConnectModal banner, was fixed).
Docs: indexes: mobile features/book-editor/.annotated, components/book-editor/.ai-context, components/homepage/.ai-context, app/(tabs)/.ai-context · mobile theming docs are written in Phase 21 · doc-impact: 0 unresolved
Skipped verification: none
Plan changes in this phase: A27

## Phase 21 — Mobile: documentation and final checks (2026-12-05)
Commands: (dsl-client) pnpm exec tsc --noEmit · pnpm run lint · pnpm test --runInBand --coverage --collectCoverageFrom=<Phase 20 files> · (ShatteredArchive) pnpm --filter @shatteredarchive/game-client exec tsc --noEmit · pnpm lint · pnpm --filter @shatteredarchive/game-client test · pnpm run test:guards · node scripts/generate-theme-skins.mjs --check · node scripts/verify-scss-tokens.mjs · node scripts/check-theme-palette-parity.mjs · node scripts/check-doc-impact.mjs <item folder>
Results: mobile typecheck OK · mobile lint 0 errors / 385 warnings · mobile tests 3968/3968 in 242 suites · game-client typecheck OK · root lint 0 errors / 294 warnings (budget 300; four no-regex-spaces errors in my codemod test fixed) · game-client tests 4982/4982 in 305 suites · codemod 32/32 · test:guards 238/239 (the failing L2 check-local-only test is pre-existing and unrelated) · generate-theme-skins OK · verify-scss-tokens OK (56 files) · parity OK · doc-impact 0 unresolved
Tests added/updated: none beyond Phases 15-20 (documentation phase); the regex-space lint fix touched scripts/tokenize-mobile-styles.test.mjs (32/32 still pass)
Edge cases covered: none new
Classifiers proposed / approved and added / declined: none new (the three proposals wait for the final sign-off)
API: none in this phase
Incremental screenshots: none new (phase-17 to phase-20 shots as listed in their blocks)
Showcase screenshots (phone, emulator-5554, dev stack, no sign-in, no character name, torn down with session.mjs down --reset): showcase_14_mobile-picker.png (Level 9 chosen) · showcase_15_mobile-play-level-9.png (Play tab, not connected) · showcase_16_mobile-chat-powder-punch.png (Chat, nothing captured yet) · showcase_17_mobile-settings-sky-high.png · showcase_18_mobile-jungle-fever.png (Home). All five viewed. The first picker shot caught a frame before the theme change had painted; it was shot again after a wait.
Docs: developer: shatteredarchive-mobile/docs/features/themes.md (new), ShatteredArchive/docs/themes/tokens-and-palettes.md (phone section, W4 and W5) · end-user: the Players section of the mobile themes.md (where to choose and what each theme is) and docs/game/themes.md already lists the themes · indexes: mobile docs/features/.ai-context · doc-impact 0 unresolved
Skipped verification: none
Plan changes in this phase: A28

## Phase 22 — Custom themes: data model, validation, runtime skin and JSON format (2026-12-05)
Commands: pnpm --filter @shatteredarchive/game-client exec tsc --noEmit · pnpm lint · pnpm --filter @shatteredarchive/game-client test · pnpm --filter @shatteredarchive/game-client test --coverage --collectCoverageFrom="**/hudLayout/custom*.ts" (and themeRegistry.ts, hudThemeStore.ts) · node scripts/generate-theme-skins.mjs --check · node scripts/verify-scss-tokens.mjs · pnpm run test:guards · node scripts/check-doc-impact.mjs <item folder>
Results: build OK (the generated skins and the static custom.theme.scss compile in themeSkins.test.ts) · typecheck OK · lint OK (0 errors, 295 warnings, budget 300) · tests 310 suites / 5048 passed · coverage: customThemeTypes 100/100/100, customThemeSkin 100/100/100, customThemeDocument 100 stmts / 96.3 branches (two defensive `?? ''` defaults on a key that is also checked by the validator), customThemeStore 98.2 stmts / 98.1 branches (line 38, the catch of storage(), is reported uncovered although customThemeStore.test.ts has a test that makes window.localStorage throw and asserts not-loaded; reporter quirk not explained, the behaviour itself is asserted) · themeRegistry 93.9 and hudThemeStore 94.1 (the uncovered lines are the lazy import factories and the existing storage-read catch, both unchanged) · generate-theme-skins --check OK · verify-scss-tokens OK (57 files) · test:guards 238/239 (the one failure is the L2 `copilot-server exists only in the experimental compose` check, the same failure as before this work and unrelated) · doc-impact 0 unresolved (14 already recorded)
Tests added/updated: customThemeTypes.test.ts (caps, ids, strict anchoring, no crypto fallback, name cleaning) · customThemeDocument.test.ts (valid, round trip, wrong format, newer version, 31 themes, over 256 KiB, malformed colours per key, CSS tails and newline, __proto__ and extra keys, markup in a name, foreign id, updatedAt fallback, long name) · customThemeStore.test.ts (corrupt value kept under .broken, not overwritten, non-list and oversize, duplicates and bad entries, 30-theme cap, unreadable storage refuses save and delete, window.localStorage throwing, failing write keeps the list, subscribe and unsubscribe) · customThemeSkin.test.ts (every token once, only allowed value shapes, injection refused, island variables, one element replaced, removed, document failures) · themeRegistry.custom.test.ts (custom id at 1440 and 600, deleted id is Default, prototype names are Default, same definition until an edit, new revision after) · hudThemeStore.test.ts (stored custom id read, deleted one is Default, unknown id ignored) · themeSkins.test.ts (custom.theme.scss gating and rules equal to level-9's, run-time variables equal the generator's for every palette)
Edge cases covered: E9 (id prefix and the prototype names) · E13, E14 (one bad theme among good ones; CSS and newline tails) · E15 and SETTINGS-06 (corrupt value kept under .broken) · E16 (a deleted active theme resolves to Default) · E17 (one element, replaced, removed) · PORT-02 (save refused until a read worked) · CLOUDSYNC-04 (newer version refused with a reason)
Classifiers proposed / approved and added / declined: none new (the three proposals wait for the final sign-off)
API: none in this phase
Incremental screenshots: none (no UI yet: there is no menu entry, so there is nothing to photograph; the picker and editor are Phase 23)
Docs: developer: the format and store are documented in Phase 27 as planned; indexes: hudLayout/.annotated (four entries) and .ai-context (custom id rule, single attribute value, hasOwnProperty look-up) · end-user: no user-visible effect in this phase (no entry point yet)
Skipped verification: none
Plan changes in this phase: A29

## Phase 23 — Theme creator window and editor (2026-12-05)
Commands: pnpm --filter @shatteredarchive/game-client exec tsc --noEmit · pnpm lint · pnpm --filter @shatteredarchive/game-client test · pnpm --filter @shatteredarchive/game-client test --coverage --collectCoverageFrom=<themeCreator/*, ThemeCreatorModal.tsx, themeGroups, themeContrast, themeEditHistory, themeEditorModel> · node scripts/verify-scss-tokens.mjs · node scripts/generate-theme-skins.mjs --check · pnpm run test:guards · node scripts/check-doc-impact.mjs <item folder> · node C:/Projects/Shattered-AI/tools/browser-test/theme-creator-check.mjs --out <item>/screenshots/incremental (against the running dev client on :30080)
Results: build OK (the SCSS modules compile in the app and the 59 stylesheets verify) · typecheck OK · lint OK (0 errors, 298 warnings, budget 300) · tests 318 suites / 5142 passed · coverage of the new files: 99.2 stmts / 97.5 branches / 100 funcs / 100 lines (ThemeCreatorModal 98.0 / 94.6: the uncovered lines are type-narrowing guards that no screen can reach: edit, step and remove run only from controls rendered when a custom theme is selected, the `prev` null case of the label sync, and the `?? 'Default'` of a copy's source name) · verify-scss-tokens OK (59 files) · generate-theme-skins --check OK · test:guards 238/239 (the same L2 copilot-server compose line-ending failure as before this work) · doc-impact 0 unresolved (14 already recorded) · UI check: 28 checks, all passed (14 at 1440 px and 14 at 600 px)
Tests added/updated: themeGroups.test.ts (list by scheme, order, custom themes, active group) · ThemeGroupPicker.test.tsx (two lists, marker moves, nothing marked when in neither, onChange, follows the store, explicit list) · GraphicsSettingsModal.test.tsx (rewritten for the two lists: every theme once in its list, the marker moves, persists, help keeps the choice) · themeContrast.test.ts (ratios, 53 rules, warnings and keys) · themePalettes.test.ts (now reads the shared rules) · themeEditorModel.test.ts (every token in a group once, validity per kind, conversions) · themeEditHistory.test.ts (undo, redo, cap 50) · TokenEditor.test.tsx (valid and invalid hex, colour input per kind, scheme toggle, reset token and theme, warnings beside their token, rows keep their place, unreadable value) · creatorChrome.test.ts (every token set, readable on every surface) · ThemeCreatorModal.test.tsx (opens, Escape and close, New from selected for built-in, Default, Slate & Amber and custom, 31st refused, edits stored, undo/redo, reset, warnings count, not-applied note, refused writes on edit, undo, rename and delete, rename cut at 40 and blank keeps old, delete with confirm and fall back, fixed chrome) · useMainMenuBar.test.ts (Theme Creator flag) · ThemeHelp.test.tsx (two lists sentence)
Edge cases covered: E3 (the custom theme persists over a reload, UI check) · E16 (deleting the applied theme falls back to Default, UI check and test) · E17 (one style element over switches, UI check) · E18 (history of 50, test) · SETTINGS-08 (rows keep their place while typed, test) · SETTINGS-09 (rows keyed by theme id, picker test) · TH-01 (list scrolls, screenshot) · TH-04 (a hex field being typed in keeps its text until valid) · TH-05 (live switch with the creator open, UI check) · E8/E22-style: contrast warnings never block saving (test)
Classifiers proposed / approved and added / declined: none new yet (the three proposals wait for the final sign-off; the fixed-chrome finding is added to them)
API: none in this phase
Incremental screenshots: phase-23_creator-picker-1440 and -600 (the two lists, the light one marked Current) · open-1440/600 · edited-1440/600 · dark-theme-1440/600 · switched-back-1440/600 · confirm-delete-1440/600 (all looked at; the first 600 px shots and the first edited shot led to the two fixes in A30)
Docs: developer: docs/themes/README.md (picker in two lists), indexes components/themeCreator/.annotated (new), components/.annotated, hudLayout/.annotated (four entries); the creator's own developer doc is Phase 27 · end-user: docs/game/themes.md step 3, the in-app themes help (ThemeHelp.tsx) says the themes are in two lists
Skipped verification: none
Plan changes in this phase: A30

## Phase 24 — Previewers: web and phone (2026-12-05)
Commands: `pnpm --filter @shatteredarchive/game-client test` (full, runInBand) · same with `--coverage --collectCoverageFrom=<WebPreview, PhonePreview, PreviewPane, themeMobileRoles, customThemeSkin>` · `pnpm exec tsc --noEmit` (game-client) · `pnpm lint` · `pnpm --filter @shatteredarchive/game-client build` · `node scripts/verify-scss-tokens.mjs` · `node scripts/check-theme-palette-parity.mjs` (palettes and roles) · `node scripts/generate-theme-skins.mjs --check` · `node scripts/check-doc-impact.mjs <item>` · `node C:/Projects/Shattered-AI/tools/browser-test/theme-creator-preview-check.mjs --out <item>/screenshots/incremental`
Results: build OK · typecheck OK · lint OK (0 errors, 298 warnings, budget 300) · tests 320 suites, 5168/5168 · coverage WebPreview, PhonePreview, PreviewPane, themeMobileRoles, customThemeSkin all 100 % statements, branches, functions and lines · verify-scss-tokens OK (60 files) · parity OK (palettes and colour roles) · generate-theme-skins --check OK · doc-impact 0 unresolved (14 already recorded) · UI check 22 of 22 (11 at 1440 px, 11 at 900 px)
Tests added/updated: themeMobileRoles.test.ts (every role names a key that exists in all ten palettes, alphas in 0..1, all roles filled for all ten palettes, the table reads what the phone reads, status bar by scheme, an edit moves the role, a missing key throws naming role and key) · previews.test.tsx (customThemeVariables order and bad value; WebPreview draft on the wrapper only, edit follows without touching the page attribute, the pieces a theme is judged on, invalid palette throws; PhonePreview colours from the roles, the four screens, initial screen, status bar by scheme, an edit reaches the active tab; PreviewPane Web/Phone/Both, scheme note, Compare with offers only themes with a palette and Nothing removes it, never applies a theme, no-palette note) · ThemeCreatorModal.test.tsx (preview of a built-in, no-palette note, a custom theme's edits and undo reach the preview while the page keeps its theme) · check-theme-palette-parity.test.mjs (roles file added, 5 node tests)
Edge cases covered: E19/PORT-04 (roles file checked against the phone's copy by the parity script; an unknown token in it fails themeMobileRoles.test.ts) · E20 (the preview never applies: page attribute, style element, root variables and stored id unchanged, tests and UI check) · TH-01 (preview pane scrolls at 1440 px, stacks at 900 px, screenshots) · TH-05 (an edit reaches the preview at once, UI check)
Classifiers proposed / approved and added / declined: none new
API: none in this phase
Incremental screenshots: phase-24_preview-builtin-1440/900 · edited-1440/900 · level-9-1440/900 · compare-1440/900 · phone-chat/settings/sheet-1440/900 · no-palette-1440/900 (all looked at). Phone preview of Level 9 compared by eye with the emulator capture phase-16_play-level-9.png: page, header and tab bar greys, blue accent, black terminal and dark status icons agree; the first preview had four tabs that the app does not have, now the app's six (Home, Play, Chat, Library, Scripts, More). Picker headers: the first shots showed the list titles cut ("Dark th…") by the marker; the header now wraps and the marker sits on a second line.
Docs: indexes components/themeCreator/.annotated (WebPreview, PhonePreview, PreviewPane) and hudLayout/.annotated (themeMobileRoles.json, themeMobileRoles.ts); the creator's developer doc and end-user text are Phase 27
Skipped verification: none
Plan changes in this phase: A31

## Phase 25 — Import, export and web sync (game client and C# service) (2026-12-05)
Commands: `pnpm --filter @shatteredarchive/game-client test` (full, runInBand) · same with `--coverage --collectCoverageFrom=<ThemeTransfer, customThemeMerge, customThemeSync, customThemeDocument, customThemeTypes, cloudSync, useAccountModal, ThemeCreatorModal>` · `pnpm exec tsc --noEmit` · `pnpm lint` · `pnpm --filter @shatteredarchive/game-client build` · `node scripts/verify-scss-tokens.mjs` · `node scripts/check-theme-palette-parity.mjs` · `pnpm test:guards` · `node scripts/check-doc-impact.mjs <item>` · C# (`C:/Projects/DSL/Server`): `dotnet test Server.Dsl.Tests` and `dotnet test Server.Jobs.Tests` · deploy `Server/deploy-local.ps1 -NoVerify` (LOCAL stack only; production is the owner's) · `node C:/Projects/Shattered-AI/tools/browser-test/theme-creator-transfer-check.mjs --out <item>/screenshots/incremental`
Results: build OK · typecheck OK · lint OK (0 errors, 298 warnings, budget 300) · game-client tests 323 suites, 5229/5229 · C# Server.Dsl.Tests 1556/1556 (the new CustomThemeRecordsTests included), Server.Jobs.Tests 132/132 · coverage ThemeTransfer, customThemeMerge, customThemeSync, customThemeTypes 100 % in every column, customThemeDocument 100 % statements and lines (98 % branches: one pre-existing non-Error fallback), useAccountModal 99.5 % statements (one pre-existing branch of the look-ahead message), cloudSync: the two new functions fully executed (the file's other functions are covered by their own files or verified live) · verify-scss-tokens OK · parity OK · test:guards 240/241 (the one failure is the pre-existing copilot-server compose case L2, unrelated) · UI and API check 34 of 34 (10 file transfer, 24 cloud)
Tests added/updated: customThemeMerge.test.ts (plan and apply: add, same, newer replaces, sync keeps local, import keeps both with a fresh id and "(imported)", cap, the same id twice in one file, store refusals) · cloudSync.themes.test.ts (routes, bearer, 30 cap refused BEFORE any request, 401, refusal text, network failure) · useAccountModal.test.tsx (Save merges the cloud copy before uploading and uploads the union, newer copy wins, stops before any upload for an unreadable cloud theme, for a union over 30 and for a refused local write, leaves themes out when the store cannot be read, expired session and refused upload, Load adds and updates, never deletes, cancel touches nothing, over-limit and unreadable reported) · ThemeTransfer.test.tsx (download file name and round trip, selected vs all, copy and clipboard refusal, default download and clipboard, review before import, file import, unreadable file, one bad theme listed by position and reason, only-bad disables Import, five refusals, BOM and CRLF, same/replace/keep-both, no room, store refusal after planning, scroll into view) · ThemeCreatorModal.test.tsx (Share panel: Selected theme only for a custom theme, an import appears in the list) · customThemeDocument.test.ts (BOM and CRLF) · customThemeTypes.test.ts (C1 control characters in a name) · C# CustomThemeRecordsTests.cs (valid, float time and upper-case hex, bad id and name, name limit, updatedAt, unknown field at every level, missing token, non-object sections, label, bad hex per section incl. CSS injection strings, accentGlow, triplet, scheme, non-string)
Edge cases covered: E13 (a bad theme lists and the rest import; BOM and CRLF read) · E21 (an id clash keeps both; same id newer replaces; the review shows it first) · E22 / CLOUDSYNC-01 (the 30 cap refuses before any request; API 400 for 31, cloud unchanged, UI check) · CLOUDSYNC-02 (Save always merges the cloud copy first: device 3 never loaded, Saved with its own theme and the cloud kept all three, UI check) · CLOUDSYNC-04 (the server is strict and refuses an unknown token, API 400; the client sends only known keys) · E9/E14 (CSS in a colour refused by the reader and by the server, tests and API) · unknown keys in a cloud theme are dropped before they reach the store (themesFromCloud test)
Classifiers proposed / approved and added / declined: none new
API (local stack, test account, token never printed; statuses and shapes only): DELETE /api/user-content/themes -> 204 · GET -> 200 [] · PUT without a session -> 401 · PUT one valid theme -> 200 { count } · GET -> the array with the same id · PUT malformed colour -> 400 "item[0]: 'palette.ui.bg' must be a #rrggbb colour" · PUT unknown token -> 400 naming it · PUT 31 themes -> 400 naming the cap · the refused uploads changed nothing · cleanup DELETE -> 204. Real Save and Load through the Account window across three isolated browser profiles: Save PUT 200 with 2 themes; Load into a clean device added 2; a device that never loaded Saved with its own theme and the cloud then held 3; local data cleared and Load restored 3; the account's cloud themes deleted at the end
Incremental screenshots: phase-25_transfer-panel · import-review · imported · bad-theme · saved · loaded · creator-after-load · merged-save (all looked at). Two defects found in them and fixed: the Import and Cancel buttons sat below the fold of the scrolling list (the review is now scrolled into view) and the list title and a custom theme's name were cut to "Dark th…" and "Le…" by their tags (the headers and rows now wrap the tags under the name); the skipped-theme reason began with the palette id (now removed)
Docs: developer: docs/game/user-account.md (Custom colour themes under Save / Load) · indexes: components/themeCreator/.annotated (ThemeTransfer), features/hudLayout/.annotated (customThemeMerge, customThemeSync), features/auth/.annotated (cloudSync), hooks/.annotated (useAccountModal), DSL Server.Datastore/Models, Server.Web.Public/Controllers and Server.Dsl/AgentApi .annotated · end-user: the Account window text says themes are merged by newest edit and never deleted; the Theme Creator's own end-user text is Phase 27. docs/game/user-library.md: checked, still accurate: it describes the library functions of cloudSync.ts, which this phase did not touch. docs/shattered-maps/map-backup.md: checked, still accurate: it names the map-visits calls of cloudSync.ts only.
Skipped verification: none
Plan changes in this phase: A32

## Phase 26 — Phone: apply synced custom themes, with a preview (2026-12-05)
Commands: `pnpm test --runInBand` in dsl-client (full, and with `--coverage --collectCoverageFrom` for features/theme, components/theme, features/auth/cloud-sync.ts) · `npx tsc --noEmit -p .` · `pnpm lint` · `pnpm exec eslint` on the changed files · `node scripts/check-theme-palette-parity.mjs` · `node scripts/check-doc-impact.mjs <item folder>` · `node theme-phone-seed.mjs seed|clean` (browser-test) · `node session.mjs up --planned-phase | signin | down --reset` (mobile-test)
Results: tsc OK · lint 0 errors, 385 warnings in the whole phone project (it has no budget); the files of this phase add 6 of them, all in the new cloud-sync-themes-test.ts (one require and five import/first, from mocking before importing, the pattern of its sibling cloud-sync tests); the other changed files have none · tests 249 suites, 4061/4061 · coverage 100 percent statements, branches and lines on ThemePicker, ThemePreviewCard, account-themes, app-theme, custom-theme-storage, custom-theme-types, theme-catalog, theme-provider, theme-roles, theme-storage, theme-types and on every line of `loadCustomThemesFromAccount` · parity OK (palettes and roles) · doc-impact: 0 docs and 0 indexes unresolved (15 already recorded)
Tests added/updated: features/theme/__tests__/custom-theme-types-test.ts (25: ids, names with C0 and C1 control characters, strict reader: unknown keys, __proto__ and constructor dropped, bad colour with the key named, hud colour shapes, triplets, scheme, missing palette, foreign id fresh or refused, updatedAt; document parser: BOM, every whole-document refusal, a bad theme beside good ones; account reader: not a list, counts the unreadable, repeated id, cap 30; merge rules: add, same, replace by newer, keep-both with "(imported)", name cut to 40, limit 30), custom-theme-storage-test.ts (17: not loaded is not empty and every change is refused, corrupt value, sources, order of writes, two changes started together both land, remove only pasted, mirror: account wins, prune, no prune, same entry kept), theme-storage-custom-test.ts (7: stored custom choice, gone theme reads Default and the stored value stays, unreadable list is not loaded, built-in does not need the list, pick of a custom theme, fall back when the theme leaves the list), app-theme-custom-test.ts (4), theme-catalog-test.tsx (4), theme-roles-test.ts (4), features/auth/__tests__/cloud-sync-themes-test.ts (10: only a GET, unreadable entries counted, not a list is an error, signed out and 401, 500 and network failure, mirror into the list, prune rule, not-saved reasons), components/__tests__/ThemePicker-test.tsx rewritten (26: two lists, Current header and tick move between lists, a tap opens the preview and applies nothing, Back, Apply stores and closes, "In use", four screens in the theme's own colours, notices inside the sheet, custom themes join their list, a gone choice shows Default, the account pull and every answer, pasted text: refusals, review before Add, steps of every kind, Remove, failures); SettingsScreen-chat-row-test.tsx and -hardware-keyboard-test.tsx (one mock line each)
Edge cases covered: E1 (phone: deleted or unknown custom id falls back to Default): theme-storage-custom-test, app-theme-custom-test, ThemePicker-test and live (the account's themes deleted, the next pull dropped the one in use and the app showed Default, phase-26_fallback-after-account-cleared.png) · CLOUDSYNC-02 on the phone (read-only, never writes the collection): cloud-sync-themes-test asserts the only request is a GET · untrusted data from the account and from pasted text (same strict reader as the game client): custom-theme-types-test · PORT-04 (one roles table for both previews): theme-roles-test and the parity script, OK · E13 (one bad theme does not stop the others): custom-theme-types-test and the picker's review · the Default look is unchanged (every stylesheet keeps its fallback literal; the new picker and sheet use `t.c(token, old literal)` like the rest)
Classifiers proposed / approved and added / declined: none new in this phase (the proposals are collected for the final question)
API: GET /api/user-content/themes through the real app (phone on the emulator, registered test account): 3 seeded themes read, 0 after the cleanup; the phone sent no write (see the test); no response body is recorded here
Incremental screenshots (all opened and looked at): phase-26_picker-default · picker-after-account · preview-moonlit-play · preview-moonlit-chat · preview-moonlit-settings · preview-moonlit-sheet · applied-moonlit-picker · fallback-after-account-cleared · pasted-text-refused · after-restart-home. What they show: the two lists with the filled "Current" header on the Dark list under Default; the three account themes in their lists (Light: Fern Test, Moonlit Test; Dark: Embers Test); the four mock screens in a light theme over the app's dark sheet; the whole app in the applied theme with the Light list marked Current and the row ticked; Default back after the account lost the theme; "The theme text is not valid JSON."; Home in the applied custom theme after a force-stop and relaunch (persistence). One note from the shots: Apply writes to storage before the sheet closes, which took up to about three seconds on the emulator, so the sheet briefly showed "In use" over the already re-themed app.
Emulator rules (docs/claude/emulator-testing.md): emulator-5554 only (every adb call pinned), Metro started by this phase's session and stopped by `down --reset`, origins printed and checked by the preflight (site and maps on localhost, hub on auth.shatteredarchive.dev, all dev), one registered test account used through the app's real sign-in, no credential printed or photographed, the account's cloud content and the app data reset at the end (twice: two sessions), the seeded themes deleted from the account.
Docs: developer and player text: shatteredarchive-mobile/docs/features/themes.md (custom themes section, the two lists, the preview, E1) · indexes: dsl-client/features/theme/.ai-context, dsl-client/features/auth/.annotated (cloud-sync) · the "For players" wording in themes.md is shown to the owner together with the Phase 27 end-user text before sign-off
Skipped verification: the tokenize-mobile-styles `--verify` (it proves converted stylesheets equal their originals; the picker and the sheet are new code, not conversions, and use the same fallback literals; the earlier phases' conversions are untouched)
Plan changes in this phase: A33

## Phase 27 — Theme creator: documentation, showcase and final checks (2026-12-05)
Commands: `pnpm --filter game-client test` (full, runInBand; once with `--coverage` over the whole run, once with `--collectCoverageFrom` for the seven files that still had gaps) · `pnpm typecheck` · `pnpm lint` · `pnpm test:guards` · `dotnet build Server.sln`, `dotnet test Server.Dsl.Tests` and `Server.Jobs.Tests` (DSL repo) · `pnpm test --runInBand` in dsl-client · `node scripts/check-doc-impact.mjs <item folder>` · `node theme-creator-showcase.mjs --out <showcase> --start 19` (browser-test, local dev game client)
Results: build OK (C# solution 0 errors, 5 warnings that were already there) · typecheck OK · lint 0 errors, 298 warnings (budget 300) · game-client tests 325 suites, 5249/5249 (the last full run, after the final test and doc edits) · test:guards 241/241 (it was 240 of 241: see below) · C# Server.Dsl.Tests 1583/1583, Server.Jobs.Tests 132/132 · phone (dsl-client) 249 suites, 4061/4061 · doc-impact 0 unresolved (15 already recorded)
Coverage (new and changed files of the creator, from the full run): 100 percent statements, branches and lines on customThemeTypes, customThemeMerge, customThemeSync, customThemeSkin, themeEditorModel, themeEditHistory, themeContrast, themeGroups, themeMobileRoles, ThemeGroupPicker, TokenEditor, ContrastHints, WebPreview, PhonePreview, PreviewPane, ThemeTransfer, creatorChrome. Not 100 percent, each with its reason: ThemeCreatorModal.tsx lines 61, 144, 151 and 165-170 (defensive guards: an edit, a step or a rename reached with no selected custom theme, which the buttons cannot do because they are not rendered then) · customThemeDocument.ts line 81 (the non-Error fallback of a catch: validatePalette only throws Errors, so it cannot be reached) · customThemeStore.ts line 38 (the null return of the storage accessor; customThemeStore.test.ts has two tests that make window.localStorage throw and assert the not-loaded result, yet the report lists the line as missed, and I did not find out why) · hudThemeStore.ts line 32 (a storage read that throws: a test was added in this phase and passes; the figure above is from the run before it) · themeRegistry.ts lines 135-140 (the dynamic imports of the custom skin and the two custom shells run only when the browser renders a custom theme through React.lazy; the picker, the store and the applied attribute are tested, and the shell was seen working in the Phase 23 and 25 screenshots).
Tests added/updated in this phase: features/hudLayout/customThemeSync.test.ts (new, 12: Save skips when storage is unreadable; uploads the union and keeps the cloud theme on this device; empty or not-a-list answers; stops when a cloud theme cannot be read; stops over the limit of 30; stops when a cloud theme cannot be stored; Load: unreadable storage, added and updated counts, empty or identical, older cloud copy, over-limit, unreadable entries, failed write), components/themeCreator/ContrastHints.test.tsx (new, 4: nothing, the list with two-decimal ratios and floors, the summary's three wordings), components/ThemeCreatorModal.test.tsx (the hint line), components/AccountModal.test.tsx (the Save and Load line about themes, only when signed in), features/hudLayout/hudThemeStore.test.ts (unreadable storage reads as default), scripts/check-local-only.test.mjs (see next line)
Fix of a red test outside this item: test:guards had one failure from before this phase, "copilot-server exists only in the experimental compose ... (L2)". The cause is the working copy of deploy/docker-compose.shattered-archive-experimental.yml having CRLF line endings (core.autocrlf on this Windows checkout; HEAD holds LF) while the test's pattern wants LF. The test's read helper now normalises CRLF to LF before matching; no compose file and no check was changed. 241/241 after.
Edge cases covered: no new rows in this phase; E13, E21, CLOUDSYNC-02 and the rest are the ones recorded in Phases 22 to 26. The new customThemeSync tests are the direct proof of CLOUDSYNC-02 (Save never uploads an empty or partial list) and E19 (over the limit: stop, nothing changed).
Classifiers proposed / approved and added / declined: none yet in this phase; the proposals are asked once, in the final question
API: none new in this phase (the sync endpoint was exercised in Phase 25 and the phone's GET in Phase 26)
Incremental screenshots: none new
Showcase screenshots (all opened and looked at): showcase_19_creator-web-preview (the creator with a copy of Powder Punch named Rose Garden, light list marked Selected, the game client preview, the hint line, the contrast warning) · showcase_20_creator-phone-preview (the same draft as the phone's Settings screen) · showcase_21_creator-import-review (pasted text read: one theme to add, one skipped with the reason, nothing imported yet) · showcase_22_mobile-picker-custom-themes (emulator: the two lists with the account's custom themes, Dark marked Current) · showcase_23_mobile-preview-sheet (emulator: the preview sheet, Apply and Back). The two phone shots are the Phase 26 emulator captures (phase-26_picker-after-account, phase-26_preview-moonlit-play), copied; they show only test themes and no account name or token.
Docs: developer: docs/game/theme-creator.md (new; W6 After diagram copied in), docs/game/.ai-context (entry), docs/themes/README.md (link) · end-user (wording approved by the owner through AskUserQuestion): docs/game/themes.md (Custom themes section), the one-line hint at the top of the Theme Creator window, shatteredarchive-mobile docs/features/themes.md (written in Phase 26, matches the approved text) · indexes: features/hudLayout/.annotated (customThemeSync test pointer), components/themeCreator/.annotated (ContrastHints test pointer)
Skipped verification: none
Plan changes in this phase: none

## Phase 28 — High Contrast as an official theme (2026-12-05)
Commands: `pnpm generate:theme-skins` · `node scripts/check-theme-palette-parity.mjs --write` and without · `pnpm --filter game-client test` (full) · `pnpm typecheck` · `pnpm lint` · `pnpm test:guards` · `pnpm test --runInBand` and `npx tsc --noEmit -p .` in dsl-client · `node theme-check.mjs --theme high-contrast --out <incremental> --prefix phase-28_high-contrast` (browser-test, local dev game client) · `node scripts/check-doc-impact.mjs <item folder>`
Results: typecheck OK · lint 0 errors, 298 warnings (budget 300) · game-client 327 suites, 5271/5271 · guards 241/241 · phone tsc clean, 249 suites, 4065/4065 · parity OK · theme-check: 25 of 25 checks passed at 1440 and 600 px (cold load, live switch from the picker, footer label, terminal black, HUD text, 25 surfaces: 1 pair as low as in Default, 0 worse)
Tests added/updated: themePalettes.test.ts (eleven ids, terminal black with light text for all eleven, dark steps, the new High Contrast test: 7 wherever the floor is 4.5, 4.5 wherever it is 3, scheme dark, white borders), themeRegistry.test.ts and MainContainer.themeDurability.test.tsx (the new id: registry, label, shells, cold load, live switch, durability), features/accessibility/highContrastMigration.test.ts (new, 9: nothing stored, no flag, flag on with Default, flag on with another theme, flag on without a block, flag off, runs once, not-JSON and unreadable storage, storage refusing writes), AccessibilitySettingsModal.highContrast.test.tsx (new, 2: no checkbox and the pointer line, saving writes no flag and no block); phone: theme-types-test (12 ids, label, High Contrast is dark with white text and borders), ThemePicker-test (Dark list includes High Contrast, 12 rows)
Edge cases covered: E23 by the migration tests (flag on with Default, with another theme, without a block, off, once, bad storage, refused writes) · E8 floors (the new palette passes the shared floors and its own 7 and 4.5) · E9/E2/E3 (registry, durability and cold load for the new id, theme-check) · PORT-04 (parity script OK)
Classifiers proposed / approved and added / declined: none new
API: none in this phase
Incremental screenshots (opened and looked at): phase-28_high-contrast-graphics-modal (the two lists, High Contrast ticked under Dark with the yellow Current header) · phase-28_high-contrast-accessibility (Vision tab with no checkbox and the pointer line) · phase-28_high-contrast-hud-1440 and -600 (the whole client in the theme: black page, white text, yellow accents, black terminal) · phase-28_high-contrast-library, -menu-submenu-hover, -audit-map
Docs: docs/game/themes.md (table row, eleven themes, the Good to know bullet about the removed option), docs/themes/README.md, docs/themes/tokens-and-palettes.md (phone count, the High Contrast floors and the migration), docs/themes/gotchas.md (#19), shatteredarchive-mobile docs/features/themes.md, apps/game-client/src/features/accessibility/.ai-context and .annotated · checked, still accurate: docs/context.md (it lists accessibility-settings-store.ts as "a11y settings", which it still is)
Skipped verification: the phone emulator shot (28.8), deferred to Phase 30 with the reason in A35
Plan changes in this phase: A35 (and the end-user line in the Accessibility window, see A35 point 3)

## Phase 29 — Game-coloured text on light themes is readable (E22, E24) (2026-12-05)
Commands: `pnpm generate:theme-skins` and `pnpm check:theme-skins` · `pnpm --filter game-client test` (full) · `pnpm typecheck` · `pnpm lint` · `pnpm test:guards` · `node theme-ansi-light-check.mjs --out <incremental>` (browser-test, local dev game client) · `node scripts/check-doc-impact.mjs <item folder>`
Results: typecheck OK · lint 0 errors, 298 warnings (budget 300) · game-client 328 suites, 5284/5284 · guards 241/241 · check:theme-skins OK · live check: all PASS for level-9, overworld, powder-punch, sky-high, lilac-dusk (opponent label and chat bubble: all 16 colours at least 4.5 on their effective background), default, slate-amber, dungeon-keep, high-contrast (colours exactly the ones the game sent), terminal #000000 in all nine, no page error
Tests added/updated: features/hudLayout/themeAnsiLight.test.ts (new, 12: the 16 colours are the ones ansi-to-html writes, 4.5 on six surfaces of each of the five light palettes, hue kept, the generated skins set the table on light and nothing on dark, a custom theme sets them only when light, the rules match at the start of the style or after a semicolon and fall back to the game's colour, the three elements carry the marker), themeTokens.test.ts (the ansi list), styles/hud/themes/themeSkins.test.ts (the 32 ansi selectors exist; the rest equals the Slate and Amber rule set), scripts/generate-theme-skins.test.mjs (a light skin sets all 16 names, a dark skin none; TH-06 holds with the third list)
Edge cases covered: E22 and E24 by the unit tests above and live on nine themes · TH-06 (a skin sets only ui, HUD and ansi names; the new list is its own prefix) · TH-10 (text that follows the theme over a fill that does not: the game's coloured text now follows the page's lightness) · TH-08 (each pair re-measured on the lightest palettes)
Classifiers proposed / approved and added / declined: none new
API: none
Incremental screenshots (opened and looked at): phase-29_ansi-level-9 (the chat bubble and the opponent label on the light theme: all 16 colours dark and legible), phase-29_ansi-powder-punch, phase-29_ansi-default (unchanged)
Docs: docs/game/themes.md (Good to know), docs/themes/gotchas.md (19 rewritten), docs/themes/tokens-and-palettes.md (Game colours on a light theme), features/hudLayout/.ai-context · checked, still accurate: docs/architecture/Emitted Events.md (it names ChatPane only as the consumer of the chat store; the change adds one attribute to an element and no event)
Skipped verification: none (the phone's ANSI viewer is outside this phase, see A36)
Plan changes in this phase: A36

## Phase 30 — High Contrast on the phone, photographed (owns 28.8) (2026-12-05)
Commands: `node session.mjs up --planned-phase` · adb (every call pinned to emulator-5554: tap, uiautomator dump, screencap) · `node session.mjs down --reset` (all in Shattered-AI/tools/mobile-test)
Results: no code changed in this phase, so no build, typecheck, lint or test run of its own; the last full runs are in the Phase 29 block and Final state (game-client 328 suites 5284/5284, guards 241/241, phone 249 suites 4065/4065)
Tests added/updated: none (live check only)
Edge cases covered: High Contrast is selectable on the phone, listed in the Dark list, and the whole app wears it once applied (Phase 28's phone half, proven live)
API: none (a built-in theme needs no sign-in, so the session's signin step was not run and no account was used)
Incremental screenshots (all opened and looked at): phase-30_phone-picker-before (Settings, the two lists, Default ticked and the Dark list marked Current, High Contrast last in the Dark list) · phase-30_phone-high-contrast-applied (the preview sheet: "High Contrast, Dark theme, Comes with the app", the four tabs, black page, white borders, yellow accent, Apply and Back) · phase-30_phone-picker-applied (Settings in the theme: the Dark list marked Current in yellow, High Contrast ticked) · phase-30_phone-home-applied (Home in the theme: black page, white tab border, yellow Home tab, green subtitles)
Showcase copy: showcase_24_mobile-high-contrast-picker.png (the applied picker; shows no credential or account data)
Emulator rules (docs/claude/emulator-testing.md): emulator-5554 only (it was already booted), the preflight printed every origin (site and maps on localhost, hub on auth.shatteredarchive.dev, defaults on the 10.0.2.2 alias; none is shatteredarchive.com) before anything was tapped; Metro was started by this session under the planned-phase rule and stopped by down --reset (pid it started); no credential or token printed or photographed; the physical phone was not touched; down --reset cleared the app data, removed the port mappings and the browser file, and left the registry unchanged (1 account)
Docs: none (the phone documentation of High Contrast was written and recorded in Phase 28) · apps/game-client/src/features/plugins/core-plugins/: unrelated change: questbot.plugin.ts and questbot.plugin.shadowPaths.test.ts were edited outside this item (the themes work does not touch the plugins folder)
Skipped verification: none
Plan changes in this phase: none

## Final state (2026-12-05)

### Incremental screenshots (progress, git-ignored): 326 files in screenshots/incremental/
- phase-02_palette-death-mountain.png
- phase-02_palette-dungeon-keep.png
- phase-02_palette-jungle-fever.png
- phase-02_palette-level-1.png
- phase-02_palette-level-3.png
- phase-02_palette-level-9.png
- phase-02_palette-lilac-dusk.png
- phase-02_palette-overworld.png
- phase-02_palette-powder-punch.png
- phase-02_palette-sky-high.png
- phase-02_palettes-side-by-side.png
- phase-04_terminal-light-edge-default.png
- phase-04_terminal-light-edge.png
- phase-04_terminal-light-test-colors-default.png
- phase-04_terminal-light-test-colors.png
- phase-04_terminal-restored-default.png
- phase-04_terminal-restored.png
- phase-05_group-a-tokens-reach-slate.png
- phase-05_group-a-tokens-reach.png
- phase-06_group-b-tokens-reach-audio.png
- phase-06_group-b-tokens-reach-layout.png
- phase-06_group-b-tokens-reach.png
- phase-07_group-c-tokens-reach-library.png
- phase-07_group-c-tokens-reach-sandbox.png
- phase-07_group-c-tokens-reach-scripting-help.png
- phase-07_group-c-tokens-reach-wizard.png
- phase-08_group-d-tokens-reach-map.png
- phase-09_sandbox-inline-tokens.png
- phase-10_level-9-audit-accessibility.png
- phase-10_level-9-audit-account.png
- phase-10_level-9-audit-audio.png
- phase-10_level-9-audit-autopilot-step-combat.png
- phase-10_level-9-audit-autopilot-step-rest.png
- phase-10_level-9-audit-autopilot-step-review.png
- phase-10_level-9-audit-autopilot-step-start.png
- phase-10_level-9-audit-autopilot-step-targets.png
- phase-10_level-9-audit-autopilot-step-weight.png
- phase-10_level-9-audit-autopilot.png
- phase-10_level-9-audit-connect.png
- phase-10_level-9-audit-creature-lore.png
- phase-10_level-9-audit-custom-styles.png
- phase-10_level-9-audit-equipment.png
- phase-10_level-9-audit-graphics-layout.png
- phase-10_level-9-audit-graphics.png
- phase-10_level-9-audit-identify-object.png
- phase-10_level-9-audit-library.png
- phase-10_level-9-audit-map.png
- phase-10_level-9-audit-plugins.png
- phase-10_level-9-audit-script-sandbox.png
- phase-10_level-9-audit-scripting-help.png
- phase-10_level-9-graphics-modal.png
- phase-10_level-9-high-contrast-on.png
- phase-10_level-9-hud-1440.png
- phase-10_level-9-hud-600.png
- phase-10_level-9-library.png
- phase-10_level-9-menu-submenu-hover.png
- phase-10_level-9-scrollbar-scripting-help.png
- phase-11_powder-punch-audit-accessibility.png
- phase-11_powder-punch-audit-account.png
- phase-11_powder-punch-audit-audio.png
- phase-11_powder-punch-audit-autopilot-step-combat.png
- phase-11_powder-punch-audit-autopilot-step-rest.png
- phase-11_powder-punch-audit-autopilot-step-review.png
- phase-11_powder-punch-audit-autopilot-step-start.png
- phase-11_powder-punch-audit-autopilot-step-targets.png
- phase-11_powder-punch-audit-autopilot-step-weight.png
- phase-11_powder-punch-audit-autopilot.png
- phase-11_powder-punch-audit-connect.png
- phase-11_powder-punch-audit-creature-lore.png
- phase-11_powder-punch-audit-custom-styles.png
- phase-11_powder-punch-audit-equipment.png
- phase-11_powder-punch-audit-graphics-layout.png
- phase-11_powder-punch-audit-graphics.png
- phase-11_powder-punch-audit-identify-object.png
- phase-11_powder-punch-audit-library.png
- phase-11_powder-punch-audit-map.png
- phase-11_powder-punch-audit-plugins.png
- phase-11_powder-punch-audit-script-sandbox.png
- phase-11_powder-punch-audit-scripting-help.png
- phase-11_powder-punch-graphics-modal.png
- phase-11_powder-punch-high-contrast-on.png
- phase-11_powder-punch-hud-1440.png
- phase-11_powder-punch-hud-600.png
- phase-11_powder-punch-library.png
- phase-11_powder-punch-menu-submenu-hover.png
- phase-12_sky-high-audit-accessibility.png
- phase-12_sky-high-audit-account.png
- phase-12_sky-high-audit-audio.png
- phase-12_sky-high-audit-autopilot-step-combat.png
- phase-12_sky-high-audit-autopilot-step-rest.png
- phase-12_sky-high-audit-autopilot-step-review.png
- phase-12_sky-high-audit-autopilot-step-start.png
- phase-12_sky-high-audit-autopilot-step-targets.png
- phase-12_sky-high-audit-autopilot-step-weight.png
- phase-12_sky-high-audit-autopilot.png
- phase-12_sky-high-audit-connect.png
- phase-12_sky-high-audit-creature-lore.png
- phase-12_sky-high-audit-custom-styles.png
- phase-12_sky-high-audit-equipment.png
- phase-12_sky-high-audit-graphics-layout.png
- phase-12_sky-high-audit-graphics.png
- phase-12_sky-high-audit-identify-object.png
- phase-12_sky-high-audit-library.png
- phase-12_sky-high-audit-map.png
- phase-12_sky-high-audit-plugins.png
- phase-12_sky-high-audit-script-sandbox.png
- phase-12_sky-high-audit-scripting-help.png
- phase-12_sky-high-graphics-modal.png
- phase-12_sky-high-high-contrast-on.png
- phase-12_sky-high-hud-1440.png
- phase-12_sky-high-hud-600.png
- phase-12_sky-high-library.png
- phase-12_sky-high-menu-submenu-hover.png
- phase-13_jungle-fever-audit-map.png
- phase-13_jungle-fever-graphics-modal.png
- phase-13_jungle-fever-high-contrast-on.png
- phase-13_jungle-fever-hud-1440.png
- phase-13_jungle-fever-hud-600.png
- phase-13_jungle-fever-library.png
- phase-13_jungle-fever-menu-submenu-hover.png
- phase-13a_dungeon-keep-audit-map.png
- phase-13a_dungeon-keep-graphics-modal.png
- phase-13a_dungeon-keep-high-contrast-on.png
- phase-13a_dungeon-keep-hud-1440.png
- phase-13a_dungeon-keep-hud-600.png
- phase-13a_dungeon-keep-library.png
- phase-13a_dungeon-keep-menu-submenu-hover.png
- phase-13b_level-1-audit-accessibility.png
- phase-13b_level-1-audit-account.png
- phase-13b_level-1-audit-audio.png
- phase-13b_level-1-audit-autopilot-step-combat.png
- phase-13b_level-1-audit-autopilot-step-rest.png
- phase-13b_level-1-audit-autopilot-step-review.png
- phase-13b_level-1-audit-autopilot-step-start.png
- phase-13b_level-1-audit-autopilot-step-targets.png
- phase-13b_level-1-audit-autopilot-step-weight.png
- phase-13b_level-1-audit-autopilot.png
- phase-13b_level-1-audit-connect.png
- phase-13b_level-1-audit-creature-lore.png
- phase-13b_level-1-audit-custom-styles.png
- phase-13b_level-1-audit-equipment.png
- phase-13b_level-1-audit-graphics-layout.png
- phase-13b_level-1-audit-graphics.png
- phase-13b_level-1-audit-identify-object.png
- phase-13b_level-1-audit-library.png
- phase-13b_level-1-audit-map.png
- phase-13b_level-1-audit-plugins.png
- phase-13b_level-1-audit-script-sandbox.png
- phase-13b_level-1-audit-scripting-help.png
- phase-13b_level-1-graphics-modal.png
- phase-13b_level-1-high-contrast-on.png
- phase-13b_level-1-hud-1440.png
- phase-13b_level-1-hud-600.png
- phase-13b_level-1-library.png
- phase-13b_level-1-menu-submenu-hover.png
- phase-13c_level-3-audit-map.png
- phase-13c_level-3-graphics-modal.png
- phase-13c_level-3-high-contrast-on.png
- phase-13c_level-3-hud-1440.png
- phase-13c_level-3-hud-600.png
- phase-13c_level-3-library.png
- phase-13c_level-3-menu-submenu-hover.png
- phase-13d_overworld-audit-accessibility.png
- phase-13d_overworld-audit-account.png
- phase-13d_overworld-audit-audio.png
- phase-13d_overworld-audit-autopilot-step-combat.png
- phase-13d_overworld-audit-autopilot-step-rest.png
- phase-13d_overworld-audit-autopilot-step-review.png
- phase-13d_overworld-audit-autopilot-step-start.png
- phase-13d_overworld-audit-autopilot-step-targets.png
- phase-13d_overworld-audit-autopilot-step-weight.png
- phase-13d_overworld-audit-autopilot.png
- phase-13d_overworld-audit-connect.png
- phase-13d_overworld-audit-creature-lore.png
- phase-13d_overworld-audit-custom-styles.png
- phase-13d_overworld-audit-equipment.png
- phase-13d_overworld-audit-graphics-layout.png
- phase-13d_overworld-audit-graphics.png
- phase-13d_overworld-audit-identify-object.png
- phase-13d_overworld-audit-library.png
- phase-13d_overworld-audit-map.png
- phase-13d_overworld-audit-plugins.png
- phase-13d_overworld-audit-script-sandbox.png
- phase-13d_overworld-audit-scripting-help.png
- phase-13d_overworld-graphics-modal.png
- phase-13d_overworld-high-contrast-on.png
- phase-13d_overworld-hud-1440.png
- phase-13d_overworld-hud-600.png
- phase-13d_overworld-library.png
- phase-13d_overworld-menu-submenu-hover.png
- phase-13e_death-mountain-audit-map.png
- phase-13e_death-mountain-graphics-modal.png
- phase-13e_death-mountain-high-contrast-on.png
- phase-13e_death-mountain-hud-1440.png
- phase-13e_death-mountain-hud-600.png
- phase-13e_death-mountain-library.png
- phase-13e_death-mountain-menu-submenu-hover.png
- phase-13f_lilac-dusk-audit-accessibility.png
- phase-13f_lilac-dusk-audit-account.png
- phase-13f_lilac-dusk-audit-audio.png
- phase-13f_lilac-dusk-audit-autopilot-step-combat.png
- phase-13f_lilac-dusk-audit-autopilot-step-rest.png
- phase-13f_lilac-dusk-audit-autopilot-step-review.png
- phase-13f_lilac-dusk-audit-autopilot-step-start.png
- phase-13f_lilac-dusk-audit-autopilot-step-targets.png
- phase-13f_lilac-dusk-audit-autopilot-step-weight.png
- phase-13f_lilac-dusk-audit-autopilot.png
- phase-13f_lilac-dusk-audit-connect.png
- phase-13f_lilac-dusk-audit-creature-lore.png
- phase-13f_lilac-dusk-audit-custom-styles.png
- phase-13f_lilac-dusk-audit-equipment.png
- phase-13f_lilac-dusk-audit-graphics-layout.png
- phase-13f_lilac-dusk-audit-graphics.png
- phase-13f_lilac-dusk-audit-identify-object.png
- phase-13f_lilac-dusk-audit-library.png
- phase-13f_lilac-dusk-audit-map.png
- phase-13f_lilac-dusk-audit-plugins.png
- phase-13f_lilac-dusk-audit-script-sandbox.png
- phase-13f_lilac-dusk-audit-scripting-help.png
- phase-13f_lilac-dusk-graphics-modal.png
- phase-13f_lilac-dusk-high-contrast-on.png
- phase-13f_lilac-dusk-hud-1440.png
- phase-13f_lilac-dusk-hud-600.png
- phase-13f_lilac-dusk-library.png
- phase-13f_lilac-dusk-menu-submenu-hover.png
- phase-15_relaunch-keeps-theme.png
- phase-15_theme-picker-default.png
- phase-15_theme-picker-dungeon-keep.png
- phase-15_theme-picker-level-9.png
- phase-15_theme-picker-powder-punch.png
- phase-16_play-default.png
- phase-16_play-jungle-fever-landscape.png
- phase-16_play-jungle-fever.png
- phase-16_play-level-9.png
- phase-17_channels-powder-punch.png
- phase-17_channels-sky-high.png
- phase-17_chat-default.png
- phase-17_chat-level-9.png
- phase-17_chat-powder-punch.png
- phase-17_chat-sky-high.png
- phase-17_picker-default.png
- phase-17_picker-level-9.png
- phase-18_autopilot-default-1.png
- phase-18_autopilot-jungle-fever-1.png
- phase-18_autopilot-level-9-1.png
- phase-18_autopilot-powder-punch-1.png
- phase-18_play-jungle-fever.png
- phase-18_settings-level-9-3.png
- phase-18_settings-level-9-5.png
- phase-19_editor-level-9.png
- phase-19_scripts-level-9.png
- phase-19_world-map-jungle-fever.png
- phase-19_world-map-level-9.png
- phase-19_world-map-list-level-9.png
- phase-20_book-editor-default.png
- phase-20_book-editor-sky-high.png
- phase-20_directions-default.png
- phase-20_directions-sky-high.png
- phase-20_home-default.png
- phase-20_home-sky-high.png
- phase-20_more-default.png
- phase-20_more-sky-high.png
- phase-20_organizations-default.png
- phase-20_organizations-sky-high.png
- phase-20_reference-default.png
- phase-20_reference-sky-high.png
- phase-23_creator-confirm-delete-1440.png
- phase-23_creator-confirm-delete-600.png
- phase-23_creator-dark-theme-1440.png
- phase-23_creator-dark-theme-600.png
- phase-23_creator-edited-1440.png
- phase-23_creator-edited-600.png
- phase-23_creator-open-1440.png
- phase-23_creator-open-600.png
- phase-23_creator-picker-1440.png
- phase-23_creator-picker-600.png
- phase-23_creator-switched-back-1440.png
- phase-23_creator-switched-back-600.png
- phase-24_preview-builtin-1440.png
- phase-24_preview-builtin-900.png
- phase-24_preview-compare-1440.png
- phase-24_preview-compare-900.png
- phase-24_preview-edited-1440.png
- phase-24_preview-edited-900.png
- phase-24_preview-level-9-1440.png
- phase-24_preview-level-9-900.png
- phase-24_preview-no-palette-1440.png
- phase-24_preview-no-palette-900.png
- phase-24_preview-phone-chat-1440.png
- phase-24_preview-phone-chat-900.png
- phase-24_preview-phone-settings-1440.png
- phase-24_preview-phone-settings-900.png
- phase-24_preview-phone-sheet-1440.png
- phase-24_preview-phone-sheet-900.png
- phase-25_transfer-bad-theme.png
- phase-25_transfer-creator-after-load.png
- phase-25_transfer-import-review.png
- phase-25_transfer-imported.png
- phase-25_transfer-loaded.png
- phase-25_transfer-merged-save.png
- phase-25_transfer-panel.png
- phase-25_transfer-saved.png
- phase-26_after-restart-home.png
- phase-26_applied-moonlit-picker.png
- phase-26_fallback-after-account-cleared.png
- phase-26_pasted-text-refused.png
- phase-26_picker-after-account.png
- phase-26_picker-default.png
- phase-26_preview-moonlit-chat.png
- phase-26_preview-moonlit-play.png
- phase-26_preview-moonlit-settings.png
- phase-26_preview-moonlit-sheet.png
- phase-28_high-contrast-accessibility.png
- phase-28_high-contrast-audit-map.png
- phase-28_high-contrast-graphics-modal.png
- phase-28_high-contrast-hud-1440.png
- phase-28_high-contrast-hud-600.png
- phase-28_high-contrast-library.png
- phase-28_high-contrast-menu-submenu-hover.png
- phase-29_ansi-default.png
- phase-29_ansi-level-9.png
- phase-29_ansi-powder-punch.png
- phase-30_phone-high-contrast-applied.png
- phase-30_phone-home-applied.png
- phase-30_phone-picker-applied.png
- phase-30_phone-picker-before.png

### Final showcase screenshots (shipped with the PR): 24 files in screenshots/showcase/
- showcase_01_theme-picker.png
- showcase_02_level-9.png
- showcase_03_dungeon-keep.png
- showcase_04_level-1.png
- showcase_05_level-3.png
- showcase_06_overworld.png
- showcase_07_death-mountain.png
- showcase_08_powder-punch.png
- showcase_09_sky-high.png
- showcase_10_lilac-dusk.png
- showcase_11_jungle-fever.png
- showcase_12_narrow-powder-punch.png
- showcase_13_theme-help.png
- showcase_14_mobile-picker.png
- showcase_15_mobile-play-level-9.png
- showcase_16_mobile-chat-powder-punch.png
- showcase_17_mobile-settings-sky-high.png
- showcase_18_mobile-jungle-fever.png
- showcase_19_creator-web-preview.png
- showcase_20_creator-phone-preview.png
- showcase_21_creator-import-review.png
- showcase_22_mobile-picker-custom-themes.png
- showcase_23_mobile-preview-sheet.png
- showcase_24_mobile-high-contrast-picker.png
Check: no phase-* file in showcase/, no showcase_* file in incremental/.

### Full runs (every touched package, one package at a time, through its script)
- game-client: build OK (vite build ran in the earlier phases; Phases 28 and 29 changed no build input beyond SCSS and TSX that the type-check and the live runs exercise) · typecheck OK · lint 0 errors, 298 warnings (budget 300) · tests 328 suites, 5284/5284 · coverage as in the Phase 27, 28 and 29 blocks (every new file 100 percent except the listed defensive lines)
- guards: pnpm test:guards 241/241
- C# (sibling repo DSL): dotnet build Server.sln 0 errors · Server.Dsl.Tests 1583/1583 (CustomThemeRecordsTests included) · Server.Jobs.Tests 132/132
- phone (shatteredarchive-mobile, dsl-client): tsc clean · lint 0 errors · 249 suites, 4065/4065 (Phase 28 added High Contrast to the palette ids and copied palette; Phase 29 did not touch the phone) · parity script OK · coverage 100 percent on the new files
- documentation: node scripts/check-doc-impact.mjs: 0 docs and 0 indexes unresolved (18 already recorded)

### Files changed (by area; all uncommitted)
- ShatteredArchive: apps/game-client/src/features/hudLayout (themePalettes.json, themeTokens.json, themeRegistry, themeGroups, themeContrast, themeMobileRoles(.json), custom theme types, document, merge, store, sync, skin, editor model and history, hudThemeStore) · components/ThemeCreatorModal, components/themeCreator/*, GraphicsSettingsModal, MainMenuBar, AccountModal, ThemeHelp · hooks/useMainMenuBar, hooks/useAccountModal · features/auth/cloudSync · styles/hud/themes/*.theme.scss (generated skins and custom.theme.scss), the tokenised SCSS of every window, ThemeCreator and ThemeGroupPicker modules · scripts (generate-theme-skins, check-theme-palette-parity, tokenize-scss-colors, verify-scss-tokens, check-local-only.test.mjs read helper) · docs/game/themes.md, theme-creator.md, user-account.md, docs/themes/*, docs/standards/edge-cases/* · features/accessibility (highContrastMigration, store without preferHighContrast), userStyles (removeHighContrastBlock), AccessibilitySettingsModal, main.tsx, useMainContainer · features/hudLayout/themeAnsiLight.json and the three elements marked data-ansi (ChatPane, CompactVitalsRow, RightSidebar) · .ai-context and .annotated files of the touched folders
- DSL (C#, local stack only): Server.Dsl/AgentApi/CustomThemeRecords.cs, Server.Datastore/Models/CustomThemesModel.cs, Server.Core/Constants.cs (TABLE_CUSTOM_THEMES), AppManager table list, UserContentController.cs (three actions), Server.Dsl.Tests/CustomThemeRecordsTests.cs
- shatteredarchive-mobile (on main): dsl-client/features/theme/* (types, storage, custom themes, catalog, roles, provider, make-styles), components/theme/*, every converted stylesheet, features/auth/cloud-sync.ts, docs/features/themes.md
- Shattered-AI (tooling): tools/browser-test (theme-*.mjs checks and showcase scripts, theme-phone-seed.mjs, theme-creator-showcase.mjs, theme-ansi-light-check.mjs), tools/mobile-test/flows (tap-login, assert-logged-in, assert-logged-out: longer scroll)

### Left for the owner
- Production deploy of the C# service (the custom_themes table is created on start); the local stack already runs it.
- Commit and branch for the phone repo (work is on main) and for the DSL repo; nothing was committed or pushed.
- The dev game client (vite :30080) and the emulator I booted may still be running; the emulator's DNAT fix is lost at its next reboot.
- Decided by the owner on 2026-12-05: high contrast is an official theme and replaces the Accessibility checkbox (A13, Phase 28); game-coloured text is darkened on light themes (E22, Phase 29); classifiers TH-09 to TH-12 added.
- Phase 30 (done 2026-12-05, with your go): the phone emulator shots of High Contrast (28.8). The emulator is still booted (I did not stop it); Metro and the port mappings are removed.
- The Accessibility modal now ends with a one-line pointer to the High Contrast theme ("For a high contrast look, choose the High Contrast theme: Game, Settings, Graphics, Layout."); I wrote that wording without showing it to you.
- The phone does not get the game-colour darkening (its ANSI viewer is a separate code path, A36); 256-colour and true-colour text is not mapped on the game client either.
