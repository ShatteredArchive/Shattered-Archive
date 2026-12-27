# Scope: Terminal text breaks mid-word instead of wrapping at word boundaries in every width mode

Item: item.md · Type: bug · Scoped against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-23
Data classification of this work: personal (game output can carry character names and chat; the work reads and re-emits it in memory only). Rules: docs/standards/data-classification.md (DRAFT, owner to confirm)

## What the work is

In the web game client's terminal, a line longer than the column count wraps in the middle of a word, in all three width modes (80, 120,
full width). The line should wrap at a word boundary. The owner's constraint: use xterm features directly where possible, not CSS rules.

## What the code shows

- **The terminal is xterm.js** (`@xterm/xterm` 6.0.0 installed in `apps/game-client/node_modules`; `apps/game-client/package.json:17`), created in
  `apps/game-client/src/hooks/useTerminal.ts:69` with `convertEol: true` and no wrap-related option.
- **The column count comes from `ShatteredArchiveTerminal.Fit()`** (`features/terminal/shatteredArchiveTerminal.ts:69-87`): `full` uses
  `FitAddon.fit()`; 80 or 120 call `t.resize(cols, rows)` (`:102`) and let the pane scroll sideways. The width setting itself is
  `features/terminal/terminalWidth.ts:5` (`['full', 80, 120]`), chosen in `components/GraphicsSettingsModal.tsx` ("Line width", `:178`).
- **All text reaches xterm through one call**, `t.write(raw)` at `shatteredArchiveTerminal.ts:188`, inside the `shatteredarchive:write-terminal`
  listener (`:167`). The payload is `{ rawText, fromUserScript?, receivedTimestamp? }` (`:13-17`): raw text with ANSI, not whole lines.
- **xterm 6.0.0 has no word-wrap option or built-in addon for it.** Searching `typings/xterm.d.ts` for `wrap` finds only `reflowCursorLine`
  (`:214`, a resize-reflow option), `IBufferLine.isWrapped` (`:1600`, a read-only flag) and the auto-wrap mode flags (`:1938`, `:1955`).
  The only addon installed is `@xterm/addon-fit`. xterm always hard-wraps at the last column. So "use xterm features directly" can
  mean xterm's write/parser/buffer API (for example reading the buffer, or intercepting before `write`), but not a switch that
  turns word wrap on. This is a fact the owner's constraint has to be reconciled with (see Decisions).
- **Earlier item on the same symptom:** `.ai-plans/proposed/2026-11-20_play-area-word-boundary-wrapping/item.md` (proposal, state proposed, no
  scope) already records that CSS has no effect on the xterm grid and that wrapping must happen before the text is written. It also lists
  consumers to check and its unknowns.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client` terminal write path | where text would be wrapped or intercepted before it reaches xterm | change | `features/terminal/shatteredArchiveTerminal.ts:167-199` |
| `apps/game-client` terminal creation | xterm options; any addon would be loaded here | change (if an addon or option is used) | `hooks/useTerminal.ts:69-86` |
| `apps/game-client` width modes | the column count the wrapper must follow; a width change after text is written | possibly change | `features/terminal/terminalWidth.ts`, `shatteredArchiveTerminal.ts:69-115` |
| `apps/game-client` settings UI | only if the wrap behaviour gets a switch | possibly change | `components/GraphicsSettingsModal.tsx:178` |
| Producers of terminal text | 15 non-test source files mention `shatteredarchive:write-terminal` (including plugins, user scripts, route walker, autoleveling, session log, game connection) | consumers to check, not necessarily changed | `grep -rln` over `apps/game-client/src`, 21 matching lines |
| Pop-out window | `hooks/usePopoutWindow.ts` has no xterm reference; whether a popped-out terminal exists was not checked | unknown | `usePopoutWindow.ts` |
| Mobile client (`shatteredarchive-mobile`) | the earlier item says it already re-wraps to a column count; not examined here | out of this item unless the owner says otherwise | earlier item text |

## Stakeholders

- **Players** of the web game client: read the output; every width mode.
- **Owner:** set the "use xterm features, not CSS" constraint and decides how it is read.
- **Plugin and script authors:** the text-to-speech plugin, highlighter, and line squelch/omit rules act on terminal text (per the earlier item; not re-verified here).
- **Docs:** no developer doc for the terminal or the width setting exists under `docs/game/` (no `terminal*` or `graphics*` file; a search of `docs` and the app source for the width setting finds only `GraphicsSettingsModal` files), so documentation would be new.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Game output text (may contain character names, chat, room text) | Personal | Read and re-emit in memory; held in xterm's 5000-line scrollback (`useTerminal.ts:81`) | none intended; wrapping must not copy it to storage or logs |
| Terminal width setting (`shatteredArchive.terminal.width.v1`) | Internal | Read/Write localStorage | only if a new setting key is added |

No change moves data to a higher class, stores Personal data where it was not stored, or logs it.

## Inputs for sizing

Not sized: that is for a human. Counted facts:

- Packages touched: 1 (`apps/game-client`); 0 other repos required.
- Terminal source files: 6 (`shatteredArchiveTerminal.ts`, `terminalWidth.ts`, `lineAssembler.ts`, plus `useTerminal.ts`, `GraphicsSettingsModal.tsx`, `usePopoutWindow.ts` to check).
- Existing tests in the area: `terminalWidth.test.ts` (6 cases), `shatteredArchiveTerminal.test.ts` (25), `lineAssembler.test.ts` (5), `GraphicsSettingsModal.test.tsx`.
- Files that emit to the write event: 15 non-test files (`grep -rln "shatteredarchive:write-terminal" apps/game-client/src`).
- xterm addons installed: 1 (`addon-fit`); word-wrap addons or options in 6.0.0: 0.
- New storage keys, endpoints, schemas, migrations: none implied. Deploy artifacts: none implied (client bundle only).
- Unknowns below: 7.

## Dependencies and order

- Settle the reading of the owner's constraint (Decisions, 1) first: it decides whether the fix sits before `write` or reads xterm's buffer.
- The earlier proposal `2026-11-20_play-area-word-boundary-wrapping` covers the same symptom; the two should be merged or one closed so the work is not planned twice.
- The lockfile holds both xterm 5.5.0 and 6.0.0 (`pnpm-lock.yaml:2282,2285`), the game client being on 6.0.0; any addon must match that version.
- Adding any dependency follows the pnpm rules in `CLAUDE.md` (`minimumReleaseAge`, frozen lockfile).

## Risks and unknowns

1. **Where the break really comes from is unproven.** xterm hard-wraps at the last column, which explains breaks at every width; but whether the lines are the MUD's own pre-wrapped lines being wrapped a second time (for example at 80 columns after colour codes or prompts), or long unwrapped lines, was not examined.
2. **Raw text arrives in chunks, not lines.** A line can span several `write-terminal` events (`lineAssembler.ts:1-5` exists for that reason in another path), so a wrapper before `write` needs to know the cursor column and handle ANSI sequences and partial lines.
3. **Baked-in newlines do not reflow.** Per the earlier item, wrapping before `write` puts newlines in the buffer, so a later width change or window resize does not re-wrap earlier output. xterm's own reflow would be lost for that text.
4. **Width changes at runtime** (`setTerminalWidth` fires `shatteredarchive:terminal-width-changed`): what happens to already-written lines is undecided.
5. **Other consumers of terminal text** (text-to-speech grouping, highlighter, omit rules) may depend on the MUD's own line breaks; not re-checked here.
6. **Long unbreakable tokens** (URLs, ASCII art, map and table output laid out on a column grid) must not be reflowed; the MUD sends some fixed-layout output. Which lines are safe to rewrap is unknown.
7. **Pop-out window and mobile** parity not examined.

A wrong assumption on 2 or 6 would corrupt column-aligned output (maps, tables, prompts) for all players.

## Out of scope

- CSS changes (the owner's constraint; also the earlier item records CSS has no effect on an xterm grid).
- The mobile client and the web "chat" panes.
- Changing the column presets (80, 120, full) or adding a custom width.
- Changing what the MUD sends.

## Decisions for the human

1. **How to read "use xterm features directly", given xterm has no word-wrap feature.**
   - *Wrap in code before `t.write`* (using xterm's write API and parser knowledge of the column count): the earlier item's approach; newlines are baked in, no reflow on resize.
   - *Add or write an xterm addon / use buffer and parser hooks* to wrap inside xterm: stays "in xterm", but no ready addon exists, so it is new code to own, and its behaviour on resize is open.
   - *Both ruled out, keep xterm's hard wrap*: nothing changes.
2. **Merge with `2026-11-20_play-area-word-boundary-wrapping`?** Fold this bug into that proposal, supersede it with this item, or keep both separate.
3. **Always on, or a setting?** The earlier item says new behaviour of this kind is gated behind a settings page; a bug fix may reasonably be always on. Which applies here changes whether the settings modal is touched.
4. **Fixed-layout output** (maps, tables): wrap everything, or leave lines the MUD already wrapped alone.

## Decisions recorded (2026-12-23, from the owner)

1. **xterm route:** wrap in code before `t.write`, using xterm's column count and write API. Accepted consequence: newlines are baked in, so earlier output does not reflow on a width change or resize.
2. **Earlier item:** fold this bug into `2026-11-20_play-area-word-boundary-wrapping` (one item, the older proposal). Not yet done: that folder is outside this item and was not touched; the owner or `/tech-plan` carries the merge, and this item stays as the captured bug and scope until then.
3. **Setting:** word-break is a selectable choice (a selection control, next to "Line width" in `components/GraphicsSettingsModal.tsx:178`), not always on. The options offered and the default are for `/tech-plan`; a new storage key like `terminalWidth.ts:10` is implied.
4. **Fixed-layout output:** only lines longer than the column count are wrapped, at a word boundary; lines that fit are left untouched.

Effect on the sections above: the settings modal and a new localStorage key are now in scope (Affected areas and Data touched change from "possibly" to "change"); Decisions 1, 3 and 4 are closed; risks 2-6 remain open for the tech plan.
