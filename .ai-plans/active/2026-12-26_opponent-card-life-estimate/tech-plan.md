# Tech plan: Opponent card, a local-only estimate of an opponent's life range

Item: item.md · Scope: scope.md · Planned against: enhancement/routing-questing @ 522b0ef2 (with uncommitted changes) · Date: 2026-12-26
Standards: docs/standards/typescript.md, docs/standards/scss.md  ·  Data classification: personal
Edge-case catalog: local-only-features, game-data-privacy, shared-workspace-packages, log-extraction-pipelines, log-tailing,
ansi-color-handling, theming-dark-mode, overlay-layout, react-component-tests  ·  Classifiers added (user-approved): LOCAL-06

## Goal

On the local dev stack, the Game menu opens an Opponent card window. Entering a name shows that opponent's estimated life range from the
server `.jsonl` and `.txt` game logs, and can rescan the logs while the window shows progress. A production build and the production
compose files hold no trace of the feature.

## Out of scope

Mana; the compressed `.gz` archive; the Simulacrum's logs; a typed command; the mobile client; narrowing a range from the condition
percentages ("has quite a few wounds"); any automation in the game.

## Owner decisions that bind this plan

- **Combining fights:** the card's `high` is the highest high and its `low` is the highest low, each checked against the median so that
  wildly out-of-range fights are flagged. Healing causes large variation. Most players sit around 1500-2500 HP, which gear and special
  effects can exceed, so that band is a hint and never a hard limit.
- **Lookup:** a window only.
- **Parser:** moved to a shared package that the log viewer re-exports.

## What the logs showed (research, names replaced)

- A withstand-death revive prints `<name> is DEAD!!` and then `<name> shudders and rises to his|her feet.`
- A shadow is its own name, `<name>'s shadow`, in its damage, condition and death lines.
- Mirror copies showed no wording of their own.
- Arena lines carry a `[ <room> ] ` prefix.

## Estimation rules

**Per fight** (the segment that ends at `<name> is DEAD!!`):

- The name is one capitalised word (letters and `'`). A shadow (`<name>'s shadow`) never matches, because the whole target must equal the name.
- Walk back from the death line. The segment starts after an earlier death of the name, at `<name> is in excellent condition.`, at the
  start of the file, or after 400 lines that do not mention the name, whichever comes first.
- If the walk reaches `<name> shudders and rises to … feet.`, the segment is a revived life and is **not used**.
- `lo` = the sum of the band minimum of every hit on the name before the killing hit, plus 1, plus 1 per weapon-flag line on the name.
- `hi` = the sum of the band maximum of every hit including the killing hit, plus twice the flag value per weapon-flag line.
- The killing hit is the last hit on the name within the 5 lines before the death. With none, or with an `UNSPEAKABLE` hit (no upper limit),
  `hi` is unknown.

**Combining** (`combineFights`, constants in `fights/limits.ts`):

- A fight is flagged when `lo` > 1.5 × median `lo` **and** `lo` > 2500, or `hi` > 1.5 × median `hi` **and** `hi` > 3000.
- A flagged fight is accepted again when another flagged fight agrees with its `lo` within 15% (a real boost repeats; healing varies).
- With fewer than 3 fights nothing is flagged, and the card says there are few fights.
- `low` = highest accepted `lo`; `high` = highest accepted known `hi`, or unknown. A flagged fight is left out of both and listed on the card.
- A fight seen only in part, or a copy that dies quickly, gives small numbers, so it cannot raise either maximum.

The 2500, 3000, 1.5 and 15% values are this plan's starting choices from the owner's 1500-2500 hint, to be checked against real cards at sign-off.

## Workflows (before and after)

### W1 — Looking up an opponent        changed by: Phases 2, 3, 4

Before (there is no lookup; `apps/game-client/src/components/MainMenuBar.tsx:274` is the last group of Game entries)

```mermaid
flowchart LR
  A["Player wants an opponent's strength"] --> B["Search the log files by hand"]
```

After

```mermaid
sequenceDiagram
  participant W as Opponent card window NEW
  participant S as opponent-card-server NEW
  participant L as Log folders read only
  W->>S: POST /cards/lookup with the name NEW
  S-->>W: stored card, or no record
  W->>S: POST /scan when the player presses Rescan NEW
  S->>L: read new and changed log files NEW
  W->>S: GET /scan for progress NEW
  W->>S: POST /cards/lookup again NEW
  S-->>W: card with low, high, fights and flags
```

## Standards applied

- TypeScript: kebab-case modules in the server package (the pattern of the other server packages) and camelCase under the client's
  `features/`; co-located tests; hand-written request validators, body cap, Origin check, enable flag; no names, log text or bodies in
  logs; `AbortSignal` on every client fetch and the progress poll stops on unmount.
- SCSS: one module per component with its own palette, `color-scheme: dark`, `var(--sa-ui-*, <literal>)` for themed colours.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `services/combat-text/` (new: package.json, tsconfig.json, src/damageParser.ts, src/index.ts, .ai-context) | - | - | the parser, moved unchanged | 1 |
| `apps/dsl-log-viewer/src/damageParser.ts` | whole file | `DAMAGE_VALUES` | becomes a re-export of the package | 1 |
| `apps/dsl-log-viewer/test/*.test.mjs`, `scripts/*.mjs` | imports | `damageParser.ts` | import the package source directly, so tests need no build | 1 |
| `apps/dsl-log-viewer/package.json`, `.ai-context`, `README.md` | - | - | dependency; where the parser lives | 1 |
| `deploy/*.Dockerfile` | manifest COPY lines | `services/copilot-core/package.json` | add the two new manifests | 1, 2 |
| `apps/opponent-card-server/` (new) | - | - | log reading, fight extraction, combining, index store, HTTP API | 2, 3 |
| `deploy/opponent-card-server.Dockerfile` (new) | - | - | image, pinned as `copilot-server.Dockerfile` | 3 |
| `deploy/docker-compose.shattered-archive-experimental.yml` | 81, 90, 124, 158, 483 | `edge-copilot.conf`, `COPILOT_LOCAL`, `copilot-server:` | service (profile `opponent-card`), vhost template, alias, build switch | 3, 4 |
| `deploy/nginx/edge-opponent-card.conf` (new) | - | - | vhost like `edge-copilot.conf`, with `access_log off` | 3 |
| `deploy/nginx/edge-copilot-csp.conf` | 14 | `connect-src` | add `https://opponent-card.shatteredarchive.dev` | 3 |
| `scripts/check-local-only.mjs` (+ test) | 24, 26, 36 | `LOCAL_DOCKERFILES`, `LOCAL_NGINX_FILE`, `FEATURES` | a new feature entry for Opponent Card | 3, 4 |
| `docs/dsl-log-viewer/app.md`, `docs/agent/dsl-log-viewer-log-formats.md`, `docs/game-client.md`, `docs/ports.md` | - | - | name a changed file or need the new service: update, or record "checked, still accurate" with the other doc-impact hits | 1, 3, 4 |
| `apps/game-client/vite.config.ts` | 45 | `__COPILOT_LOCAL__` | `__OPPONENT_CARD_LOCAL__` from `OPPONENT_CARD_LOCAL` | 4 |
| `apps/game-client/src/opponent-card-local.d.ts` (new) | - | - | constant type | 4 |
| `jest.config.cjs` | 116 | `__COPILOT_LOCAL__: false` | define the new constant false | 4 |
| `deploy/game-client.Dockerfile` | 57, 67 | `MAP_HISTORY_LOCAL` | `ARG` and `ENV OPPONENT_CARD_LOCAL` | 4 |
| `apps/game-client/src/features/opponentCard/` (new: index, marker, api, config, types) | - | - | gated runtime, fetch calls | 4 |
| `apps/game-client/src/components/OpponentCardWindow.tsx`, `styles/OpponentCardWindow.module.scss` (new) | - | - | the card window | 4 |
| `apps/game-client/src/components/MainMenuBar.tsx` | 32, 57, 274 | `onOpenCopilot` | `onOpenOpponentCard` entry | 4 |
| `apps/game-client/src/pages/MainContainer.tsx` | 77, 260, 414, 561 | `CopilotWindow` | lazy import, open state, menu prop, mount | 4 |
| `docs/game/opponent-card.md` (new), indexes of touched folders | - | - | developer and player sections | 2-5 |
| DSL repo `.gitignore` | end | - | ignore `GameLogs/ShatteredArchive/Docker/opponent-card/` (the DSL repo tracks `GameLogs`) | 3 |

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | - | withstand-death revive | the revived segment is not used; the first life is | P2 extract test |
| E2 | - | shadow present, hit and killed | its lines add nothing to the owner of the shadow | P2 extract test |
| E3 | - | copy dies after a few hits | maxima unchanged | P2 combine test |
| E4 | - | healing inflates one fight | flagged, listed, left out of both maxima; two agreeing fights accepted | P2 combine test |
| E5 | - | death with no hit just before it | `lo` kept, `hi` unknown | P2 extract test |
| E6 | - | `UNSPEAKABLE` hit | `hi` unknown, never `Infinity` in JSON | P2 extract and store tests |
| E7 | - | same fight in a `.txt` and a `.jsonl` | counted once (hash of name and segment lines) | P2 store test |
| E8 | - | a `.jsonl` record ends mid-line | chunks are joined before splitting | P2 reader test |
| E9 | LOGTAIL-01 | a log is still being written | an unterminated last line is ignored; the changed file is read whole again next scan | P2 reader and store tests |
| E10 | - | Rescan pressed twice | one scan runs; the second request reports the running one | P3 API test |
| E11 | - | a log file is deleted or rewritten | its cached fights are dropped or replaced | P2 store test |
| E12 | - | a proc line says "hits" | scored as a weapon flag, not the `hits` band | P2 extract test |
| E13 | - | no fights for the name, or a malformed name | "no record"; a bad name is rejected with 400 | P3 API test, P4 window test |
| E14 | LOCAL-06 | a name appears in a URL | names travel only in POST bodies and the vhost has `access_log off` | P3 API test and config test |
| E15 | LOCAL-01, LOCAL-02, LOCAL-04 | the new switch, vhost, marker | own constant, marker, allowed lines and guard cases; production files and dist stay clean | P3, P4 guard tests; P5 build |
| E16 | LOCAL-03 | two new workspace projects | every Dockerfile's manifest lines match the lockfile | `node scripts/check-workspace-manifests.mjs` in P1, P2 |
| E17 | LOCAL-05 | addresses in config or tests | dev hostnames only, no private IP literals beyond the nginx allow ranges already used | P5 diff scan |
| E18 | PRIVNAME-01, PRIVNAME-02 | fixtures, docs, screenshots | invented names only; the data folder is git-ignored | P2, P5 `check-private-names` |
| E19 | WSPKG-01 | the parser gains a Node consumer | the viewer build, its tests and the server build pass from a clean checkout | P1, P3 image builds |
| E20 | LOGPIPE-01 | revive, excellent and flag lines | the reader passes them through to extraction | P2 test from raw file to card |
| E21 | ANSI-01, ANSI-02 | coloured names and BEL | stripped before matching | P2 reader test |
| E22 | TH-01, TH-02, TH-03, TH-04 | a new dark window with an input and a list | scrollbar, input, hover, focus, disabled and placeholder styled | P4 screenshots |
| E23 | OVERLAY-01, OVERLAY-04 | small window; keyboard after use | list scrolls inside; Escape returns the keyboard to the game | P4 test and screenshot |
| E24 | RTEST-01 | window tests | assert text and roles, not CSS class names | P4 tests |
| E25 | - | two sessions written into one server log double every line (amended: see A1) | a fight whose prompts go from one max HP to another and back is not used | P2 extract test |
| E26 | - | a fight with no upper bound has a lower bound above every known upper one (amended: see A3) | the card shows no upper bound, never a low above its high | P3 combine test |
| E27 | - | a hit line ends with a damage note (amended: see A5) | the note is removed, the hit counts for its target | P6 reader test |

Not applicable: LOGTAIL-02, LOGTAIL-03 (nothing follows a live stream); TH-05 to TH-12 (no new theme, token set or theme editor);
OVERLAY-02, OVERLAY-03 (no portal; opens only on request).


## Verification toolbox

```
pnpm --filter @shatteredarchive/combat-text build
pnpm --filter @shatteredarchive/dsl-log-viewer test        # also: test:coverage, build, lint
pnpm --filter @shatteredarchive/opponent-card-server build
pnpm --filter @shatteredarchive/opponent-card-server test -- --coverage
pnpm exec jest --runInBand --selectProjects <client project> -t OpponentCard   # or the game-client package's test script
pnpm --filter @shatteredarchive/game-client build
pnpm lint
node scripts/check-local-only.mjs [--dist apps/game-client/dist]
node scripts/check-workspace-manifests.mjs
node scripts/check-private-names.mjs --names <untracked names file>
node scripts/check-doc-impact.mjs .ai-plans/active/2026-12-26_opponent-card-life-estimate
docker compose -f deploy/docker-compose.shattered-archive-experimental.yml --profile opponent-card up -d --build opponent-card-server
```

UI shots: `C:/Projects/Shattered-AI/tools/browser-test` against `https://game-client.shatteredarchive.dev`, using an invented name from a
fixture data folder, never a real opponent. The owner adds the `opponent-card.shatteredarchive.dev` hosts entry if their setup needs one.

## Phases

### [x] Phase 1 — Share the damage line parser
Goal: the parser lives in `@shatteredarchive/combat-text` and the log viewer behaves as before.
Depends on: nothing
Workflow: none

Work
- [x] 1.1 `services/combat-text/`: new package (copy the shape of `services/copilot-core`: ESM, `tsc` to `dist`); move `damageParser.ts` unchanged, `index.ts` re-exports it. Keep it one type-strippable file.
- [x] 1.2 `apps/dsl-log-viewer`: add the dependency; `src/damageParser.ts` re-exports the package; tests and scripts import `services/combat-text/src/damageParser.ts`.
- [x] 1.3 Manifest COPY lines in `deploy/*.Dockerfile`; refresh the lockfile.
- [x] 1.4 Tests: the 7 viewer test files pass unchanged apart from the import; coverage of the parser stays at or above 91.15% lines, 88.77% branches.
- [x] 1.5 Docs and indexes: new `.ai-context`; update the viewer's `.ai-context` and `README.md` (including "change the wordings together with both compression plugins"); `docs/dsl-log-viewer/app.md`.

Sign-off
- [x] 1.S Exit gate recorded in test-results.md: build (package, viewer, viewer image) · typecheck · lint · viewer tests and coverage · manifest check · doc-impact 0 unresolved

State on exit: the viewer works as before; nothing new is visible.

### [x] Phase 2 — Fight extraction, combining and the card store
Goal: given log folders, the library code produces a stored card per name that follows the estimation rules.
Depends on: 1
Workflow: W1

Work
- [x] 2.1 `apps/opponent-card-server/src/sources/`: `list-files.ts` (`.txt` at the top of the text root plus `Archived/`, `Funny PK/`, `Mudlet/`; `.jsonl` under the game-server root; nothing else) and `read-lines.ts` (streamed; `.jsonl` raw chunks joined as `apps/dsl-log-viewer/scripts/corpus-hp-rounds.mjs:30-55` does; strip ANSI, BEL, CR and the `[ room ]` prefix; drop an unterminated last line).
- [x] 2.2 `src/fights/`: `extract.ts` (rolling buffer, death, revive, excellent, gap, flags from `WEAPON_FLAG_DAMAGE`), `combine.ts`, `limits.ts`.
- [x] 2.3 `src/store.ts`: a per-file index keyed by path, size, modified time and rules version, written atomically to the data folder; cards built from it with the duplicate hash.
- [x] 2.4 Tests with invented logs in both formats: E1-E9, E11, E12, E18, E20, E21; both sides of every threshold; unreadable file and bad JSON line skipped and counted.
- [x] 2.5 Manifest COPY lines, lockfile, jest config mapped to the package source; `.ai-context`; `docs/game/opponent-card.md` developer section with the estimation rules.

Sign-off
- [x] 2.S Exit gate recorded: build · lint · package tests with coverage · manifest and private-name checks · doc-impact 0 unresolved

State on exit: cards can be built from code; no server, no UI.

### [x] Phase 3 — The local service and its deployment
Goal: the dev stack serves lookups and scans at `opponent-card.shatteredarchive.dev`, and production files carry none of it.
Depends on: 2
Workflow: W1

Work
- [x] 3.1 `src/config.ts`, `app.ts`, `validate.ts`, `index.ts` (pattern: `apps/copilot-server/src/app.ts`): refuses to start without `OPPONENT_CARD_ENABLED=true`; Origin allowlist; 1 KB body cap; unknown fields rejected. Routes: `GET /health`, `POST /cards/lookup {name}` (200 card, 404 no record), `POST /scan` (202; one at a time), `GET /scan` (state, files done, files total, finished time). Request log holds method, route and status only.
- [x] 3.2 `deploy/opponent-card-server.Dockerfile`, compose service under profile `opponent-card` (read-only root, dropped capabilities, port 65120 not published, both log folders `:ro`, data folder `GameLogs/ShatteredArchive/Docker/opponent-card`), `edge-opponent-card.conf`, CSP and network alias.
- [x] 3.3 `scripts/check-local-only.mjs`: add the Dockerfile, the nginx name and an Opponent Card feature entry, with tests that plant each trace.
- [x] 3.4 DSL repo `.gitignore` line for the data folder.
- [x] 3.5 Tests: every route's success and failure paths, E10, E13, E14, the enable flag, the Origin refusal.
- [x] 3.6 API check against the running service: health 200; scan 202 then done; lookup of an unknown name 404; record the first full scan's duration and the card count.
- [x] 3.7 Docs and indexes: developer section (run, routes, data folder, privacy); `docs/ports.md`.

Sign-off
- [x] 3.S Exit gate recorded: build · lint · tests with coverage · image build · local-only guard · API check · doc-impact 0 unresolved

State on exit: the service works from `curl`; the game client has no entry yet.

### [x] Phase 4 — The card window and menu entry
Goal: a local build of the game client shows the card and can rescan.
Depends on: 3
Workflow: W1

Work
- [x] 4.1 Build switch: `vite.config.ts`, `opponent-card-local.d.ts`, `jest.config.cjs`, `game-client.Dockerfile`, experimental compose; `features/opponentCard/marker.ts` and the guard's marker entry.
- [x] 4.2 `features/opponentCard/`: gated entry, `api.ts` with `AbortSignal` and checked response shapes, `config.ts` (dev address with a local-only localStorage override, as `features/copilot/config.ts`).
- [x] 4.3 `OpponentCardWindow.tsx` and its SCSS: name field, Look up, Rescan with progress, range ("about low to high", or "at least low"), fights used, flagged list with reasons, few-fights note, service-unreachable message. `useWindowLayer`, `useResizableModal`, `ResizeGrip`.
- [x] 4.4 `MainMenuBar.tsx` and `MainContainer.tsx` wiring, lazy and behind the constant.
- [x] 4.5 Tests: menu entry present and absent; each window state; the poll stops on close and unmount; E13, E23, E24.
- [x] 4.6 UI check: menu, empty, card, unknown upper bound, flagged, no record, scanning, narrow window; `phase-04_<name>.png`.
- [x] 4.7 Docs and indexes: player section of `docs/game/opponent-card.md`; client indexes.

Sign-off
- [x] 4.S Exit gate recorded: client build with and without the switch · lint · client tests with coverage of new files · guard on the production dist · screenshots · doc-impact 0 unresolved

State on exit: the feature works end to end on the local stack.

### [ ] Phase 5 — Full checks and showcase
Goal: the whole change is verified and documented.
Depends on: 4
Workflow: none

Work
- [x] 5.1 Run every command in the toolbox; scan the diff for names and private addresses (E17, E18).
- [x] 5.2 Production game-client build holds no marker (E15).
- [x] 5.3 Showcase shots `showcase_NN_<name>.png` with invented data.
- [ ] 5.4 Owner check of real cards against opponents they know; adjust `limits.ts` if the flags are wrong. deferred: waits on the owner, at sign-off.

Sign-off
- [x] 5.S Exit gate recorded: all builds, lint, tests and guards green · doc-impact 0 unresolved

State on exit: ready for sign-off.

### [x] Phase 6 — Base life from condition bands (added at the owner's request, see A5)
Goal: the card shows a likely base HP and band that healing inflates far less, beside what was absorbed with healing.
Depends on: 5
Workflow: W1 (same calls; the card holds more)

Work
- [x] 6.1 `fights/bands.ts`, `extract.ts`, `combine.ts`: band readings (weights 4, 4, 4, 2, 1), absorbed figures; `RULES_VERSION` 2; older saved cards not served.
- [x] 6.2 `read-lines.ts`: remove the "(N damage)" note that hid every annotated hit (E27).
- [x] 6.3 Card window, types and response check.
- [x] 6.4 Tests, rescan, screenshots, docs.

Sign-off
- [x] 6.S Exit gate recorded (2026-12-26): builds, lint, tests, guards green. Doc impact as in Phase 5.

State on exit: the card leads with base HP and band where condition changes were seen.

## Risks and rollback

- The ranges are estimates: damage lines are bands, and healing, unseen damage and temporary HP boosts all move them.
- A creature whose whole name is one capitalised word would be treated like a player; this only matters if its name is typed in.
- A copy's death looks like the opponent's death; it cannot raise a maximum but does count as a fight and lowers the medians.
- Temporary Enhanced Constitution is not detected.
- Weapon-flag values are corpus averages, not bounds.
- The first scan reads about 6.5 GB and has not been timed; later scans read only changed files.
- Rollback: remove the compose profile's service and leave the build switch unset; Phase 1 can be reverted on its own.

## Plan amendments

- A1 (2026-12-26, Phase 2): the server log records carry no connection id, so two characters connected at once are written into one stream. New rule and edge case E25. Additive; no contract changes.
- A2 (2026-12-26, Phase 2): `CardStore.open` takes the log reader as an optional argument, the seam for testing an unreadable file.
- A3 (2026-12-26, Phase 3): the first scan of the real logs produced a card with its lower bound above its upper one. New rule and edge case E26. The card shape is unchanged.
- A4 (2026-12-26, Phase 4): no `features/opponentCard/index.ts`; the page imports the window itself lazily, as it does Copilot's. The range wording is in `format.ts`. An upper bound below the lower one is handled by the service (A3).
- A5 (2026-12-26, owner request): estimate base life from condition band changes, weighting the higher bands, and show it with the absorbed figures. New Phase 6, edge case E27. Card shape gains `base` and `absorbed` (approved by user 2026-12-26).
- A6 (2026-12-26, owner request): band readings count without a defeat (`fights/stretches.ts`, `RULES_VERSION` 3). `low` and `absorbed.typical` are nullable.
- A7 (2026-12-26, owner request): vampiric drains give their wielder 5 HP, taken off readings and bounds (`fights/drains.ts`, `RULES_VERSION` 4).
- A8 (2026-12-26, owner request): the window is dragged by its header.

## Progress log

- 2026-12-26: plan written; nothing built.
- 2026-12-26: implementation started; item moved to active.
- 2026-12-26: Phase 1 done: parser moved to services/combat-text; viewer re-exports it and was rebuilt.
- 2026-12-26: Phase 2 done: extraction, combining and store, with A1 and A2.
- 2026-12-26: Phase 3 done: service, image, dev vhost and guard; first scan of the real logs ran, with A3.
- 2026-12-26: Phase 4 done: build switch, window, menu entry.
- 2026-12-26: Phase 5 checks and showcase shots done; only the owner's check of real cards (5.4) is open.
- 2026-12-26: Phase 6 done: condition-band estimate and the damage-note fix; rescanned.
- 2026-12-26: A6 built: readings from fights nobody lost.
- 2026-12-26: A7 and A8 built and deployed locally.

## Plan sign-off
- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [ ] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [x] The After diagram is in `docs/game/opponent-card.md` and matches the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
