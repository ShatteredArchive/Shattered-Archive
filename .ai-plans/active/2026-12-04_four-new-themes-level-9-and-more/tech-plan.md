# Tech plan: Four new themes Level 9, Powder Punch, Sky High and Jungle Fever

Item: item.md · Scope: scope.md · Planned against: ShatteredArchive `release/dev` @ 36a603ea; shatteredarchive-mobile `feature/responsive-channel-chat` @ 3a52657 · Date: 2026-12-04
Standards: `docs/standards/typescript.md`, `docs/standards/scss.md` (extended 2026-12-04, "Colours that follow a theme"), `docs/standards/javascript.md` (extended 2026-12-04, "ShatteredArchive `scripts/`") · Data classification: internal
Edge-case catalog: `theming-dark-mode.md`, `persisted-settings-and-defaults.md`, `ansi-color-handling.md`, `react-component-tests.md`, `web-to-app-port.md`, `cloud-synced-user-content.md`, `test-environments.md` · Classifiers added (user-approved): TH-06, TH-07, TH-08 (already written to `theming-dark-mode.md`)

## Goal

A player can pick Level 9, Powder Punch, Sky High or Jungle Fever in Settings, Layout, in the game client and in the mobile app, and see the HUD, the modals and the menus recoloured live with no reload, while Default and Slate & Amber look exactly as they do today. Each theme's colours come from one shared palette file; the terminal keeps its black background and the engine has a tested per-theme terminal-colour option.

## Out of scope

- Any change to how Default or Slate & Amber look (proved by snapshot, Phases 1, 5-9, 15-20).
- Cloud sync of the chosen theme between devices (the choice stays in browser `localStorage` and mobile `AsyncStorage`; not a synced record kind, see CLOUDSYNC row below).
- A theme editor or player-made themes (palettes are data so this stays possible later).
- Apps other than the game client and the mobile app (web-client, scrum-poker, mud-builder and the rest).
- Music, sound and imagery for Level 9 (colours only).
- Changing the terminal colours of any shipped theme: all four use the black terminal (owner's decision); only the option is built and tested.
- The ANSI 16-colour palette (xterm default); a theme may not change it in this work.

## Workflows (before and after)

### W1 — Choosing a theme in the game client        changed by: Phases 3, 10-13
Before  (`GraphicsSettingsModal.tsx:289-302` lists two hard-coded options; `hudThemeStore.ts:3,6` lists the two ids; `themeRegistry.ts:53-69` holds two entries; `MainContainer.tsx:92,152-154` resolves and applies)
```mermaid
flowchart TD
  A["Settings, Layout: Theme select<br/>two typed options"] --> B["setHudThemeId(next)<br/>VALID has two ids"]
  B --> C["event shatteredarchive:hud-theme-changed"]
  C --> D["MainContainer: resolveActiveTheme(id, width)"]
  D --> E["lazy shell + loadStyles sets data-hud-theme"]
```
After  (ids come from one list; the picker reads the registry; each theme loads its own skin before its shell shows)
```mermaid
flowchart TD
  A["Settings, Layout: Theme select<br/>options from THEME_REGISTRY - CHANGED"] --> B["setHudThemeId(next)<br/>VALID from HUD_THEME_IDS - CHANGED"]
  B --> C["event shatteredarchive:hud-theme-changed"]
  C --> D["MainContainer: resolveActiveTheme(id, width)"]
  D --> E["lazy loader awaits the theme skin, then the compact shell - NEW"]
  E --> F["loadStyles sets data-hud-theme and the terminal colours - CHANGED"]
```

### W2 — The colour of a modal or menu        changed by: Phases 1, 5-9
Before  (hard-coded literals, for example `GraphicsSettingsModal.module.scss:14` background `#101010`, `MainMenuBar.module.scss:16` `#181818`)
```mermaid
flowchart LR
  A["Modal stylesheet"] --> B["literal hex per rule"]
  B --> C["same colours in every theme"]
```
After  (every themed colour is a token with its old literal as fallback; a theme skin sets the tokens)
```mermaid
flowchart LR
  A["Modal stylesheet"] --> B["var(--sa-ui-token, old literal) - CHANGED"]
  B --> C{"data-hud-theme skin sets the token?"}
  C -- "no (Default, Slate and Amber)" --> D["fallback: identical to today"]
  C -- "yes (new themes)" --> E["palette value - NEW"]
```

### W3 — Terminal colours when the theme changes        changed by: Phase 4
Before  (`useTerminal.ts:80-83` sets `#000000` and `#e0e0e0` once at creation; nothing listens to a theme change)
```mermaid
flowchart TD
  A["useTerminal creates the xterm once"] --> B["theme background 000000 and foreground e0e0e0"]
  B --> C["theme switch: terminal unchanged"]
```
After  (the active theme's terminal colours are kept in a store of its own and applied to the live instance)
```mermaid
flowchart TD
  A["loadStyles for the active theme"] --> B["setActiveTerminalColors - NEW"]
  B --> C["event shatteredarchive:terminal-colors-changed - NEW"]
  C --> D["useTerminal listener sets term.options.theme - NEW"]
  E["useTerminal creates the xterm"] --> F["initial colours read from the store - CHANGED"]
  D --> G["panel background follows --sa-terminal-bg"]
```

### W4 — Where a palette goes        changed by: Phases 2, 3, 15
Before  (no palette file; the one skin is hand-written in `slateAmber.theme.scss`; mobile has two colour sets in `constants/Colors.ts:9-26`)
```mermaid
flowchart LR
  A["slateAmber.theme.scss by hand"] --> B["game client"]
  C["Colors.ts light and dark"] --> D["mobile"]
```
After  (one data file feeds both apps, with a check that the copies match)
```mermaid
flowchart LR
  A["themePalettes.json - NEW"] --> B["generate-theme-skins.mjs - NEW"]
  B --> C["generated theme skin per id"]
  C --> D["game client"]
  A --> E["check-theme-palette-parity.mjs --write - NEW"]
  E --> F["mobile theme-palettes.json copy"]
  F --> G["mobile theme provider - NEW"]
```

### W5 — Choosing a theme on mobile        changed by: Phases 15-20
Before  (always dark: `app/_layout.tsx:88` `ThemeProvider value={DarkTheme}`; screens use `StyleSheet.create` with literals)
```mermaid
flowchart TD
  A["App starts"] --> B["DarkTheme always"]
  B --> C["screens render fixed colours"]
```
After  (a stored choice, loaded before it can be saved over, drives a provider that screens read)
```mermaid
flowchart TD
  A["App starts"] --> B["loadThemeId from AsyncStorage - NEW"]
  B --> C["ThemeProvider with palette and navigation theme - CHANGED"]
  C --> D["screens call useAppTheme and build styles - CHANGED"]
  E["Settings: Theme picker - NEW"] --> F["saveThemeId notifies subscribers - NEW"]
  F --> C
```

### W6 — A custom theme from creation to the phone        changed by: Phases 22-26
Before  (no custom themes exist: the Graphics settings picker lists only built-in ids, `hudThemeStore.ts`; account sync carries scripts, plugin configs and autopilot records only, `useAccountModal.ts:113-183`)
```mermaid
flowchart LR
  A["Graphics settings picker"] --> B["Built-in theme ids only"]
  C["Account Save and Load"] --> D["Scripts, plugin configs, autopilot records"]
```
After  (what Phases 22-26 build; every new step marked NEW)
```mermaid
flowchart TD
  M["Game then Settings then Theme Creator - NEW"] --> E["Token editor with contrast hints - NEW"]
  E --> P["Web and phone previewers, scoped to a wrapper - NEW"]
  E --> S["Custom theme store, custom-uuid ids - NEW"]
  S --> K["Run-time skin applied to the page - NEW"]
  S --> X["Export and import JSON, validated - NEW"]
  S --> U["Account Save to cloud - NEW"]
  U --> API["PUT api/user-content/themes, validated and capped - NEW"]
  API --> L["Account Load from cloud, merged by updatedAt - NEW"]
  L --> S
  API --> MB["Phone loads themes read-only - NEW"]
  X --> MB2["Phone paste-import - NEW"]
  MB --> PV["Phone preview sheet then Apply - NEW"]
  MB2 --> PV
```

## Standards applied

- **TypeScript** (`docs/standards/typescript.md`): storage reads and writes fail safe with `try`/`catch` and a fixed `console.warn` that holds no values; hooks that subscribe return the unsubscribe and a test proves nothing fires after unmount; tests are co-located, assert concrete behaviour and cover every added branch and error path; mobile modules are kebab-case in `features/<area>/` with tests in `__tests__/*-test.ts(x)` and the load / get / save / subscribe store shape (`features/hud/hud-settings-storage.ts`).
- **SCSS** (`docs/standards/scss.md`): themed colours are `var(--sa-ui-<token>, <original literal>)`; theme values only in the generated skins; new tokens use the `--sa-ui-` prefix and never reuse `--sa-accent`, `--sa-accent-glow`, `--sa-panel-bg`, `--sa-panel-border`.
- **JavaScript** (`docs/standards/javascript.md`, ShatteredArchive `scripts/`): `scripts/<name>.mjs` with exported pure functions and a `main` that runs only when executed directly, a sibling `<name>.test.mjs` with `node:test`, listed in the root `test:guards` script. Playwright scripts live in `C:/Projects/Shattered-AI/tools/browser-test/`, which is a sibling repository.
- **Repo-wide** (`CLAUDE.md`): pnpm only; tests run through `pnpm --filter <pkg> test` (`--runInBand`); no bare `cd`; the completion gate needs a test per logic change under `apps/game-client/src/` and a showcase screenshot for JSX changes.

## Edit map

Line numbers are as of the commits above; the anchor is the identifier at that line.

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `apps/game-client/src/features/hudLayout/themeTokens.ts` | new | - | `UI_TOKENS` list (names, role, kind) and `HUD_TOKENS`; the vocabulary both apps and the skin generator share | 1 |
| `scripts/tokenize-scss-colors.mjs` + `.test.mjs` | new | - | `--report`, `--dry-run`, `--write` over given stylesheets; role by property and lightness; keeps the original literal as fallback | 1 |
| `scripts/verify-scss-tokens.mjs` + `.test.mjs` | new | - | fails when a `var(--sa-ui-*, X)` fallback is not the literal in `git show HEAD:<file>` at the same place; fails on a name used by two layers | 1 |
| `C:/Projects/Shattered-AI/tools/browser-test/theme-computed-snapshot.mjs` | new | - | opens each surface under a chosen theme, writes computed colours of every element to JSON; `--compare` diffs two files | 1 |
| `apps/game-client/src/features/hudLayout/themePalettes.json` | new | - | the four palettes: `id`, `label`, `hud`, `ui`, `terminal` blocks | 2 |
| `apps/game-client/src/features/hudLayout/themePalettes.ts` + `.test.ts` | new | - | typed loader, validation, WCAG contrast checks | 2 |
| `package.json` (root) | 20 | `"test:guards"` | add the new `.test.mjs` files; add `generate:theme-skins`, `check:theme-skins`, `check:theme-parity` scripts | 1, 3, 15 |
| `apps/game-client/src/features/hudLayout/hudThemeStore.ts` | 3, 6 | `export type HudThemeId`, `const VALID` | `HUD_THEME_IDS` const array (the two existing ids), `HudThemeId` derived from it, `VALID` derived; each of Phases 10-13 appends its id together with its registry entry | 3, 10-13 |
| `apps/game-client/src/features/hudLayout/themeRegistry.ts` | 10-36, 45-51, 53-69 | `ThemeDefinition`, `setActiveThemeAttribute`, `THEME_REGISTRY` | add optional `terminal`; add `lazyThemedShell(loadSkin, loadShell)`; four entries; `loadStyles` also sets terminal colours | 3, 4, 10-13 |
| `apps/game-client/src/components/GraphicsSettingsModal.tsx` | 289-302 | `<select aria-label="Theme"` | options from `THEME_REGISTRY`; add hint and help text | 3, 14 |
| `apps/game-client/src/components/GraphicsSettingsModal.test.tsx` | 11-32 | `describe('GraphicsSettingsModal — Layout section'` | cases for every registered theme in the select | 3 |
| `scripts/generate-theme-skins.mjs` + `.test.mjs` | new | - | writes `styles/hud/themes/<id>.theme.scss` from `themePalettes.json`; `--check` fails on a difference | 3 |
| `apps/game-client/src/styles/hud/themes/_hudSkin.scss` | new | - | shared mixin: the rule set of `slateAmber.theme.scss:16-85` expressed with tokens, plus `--sa-terminal-bg` for the terminal panel | 3 |
| `apps/game-client/src/styles/hud/themes/<id>.theme.scss` (4, generated) | new | - | `:root[data-hud-theme='<id>']` token block and `@include` of the mixin; written in Phase 3, imported by the lazy loader in Phases 10-13 | 3, 10-13 |
| `apps/game-client/src/features/terminal/terminalColors.ts` + `.test.ts` | new | - | store (get, set, subscribe, cache) and event name | 4 |
| `apps/game-client/src/hooks/useTerminal.ts` | 80-83, 131, 196-217 | `theme: {`, `attach(term, fitAddon)`, `cleanup = () =>` | read initial colours from the store; listen for the change event; unsubscribe in cleanup | 4 |
| `apps/game-client/src/hooks/useTerminal.test.ts` | new | - | mocked xterm: initial colours, live change, no call after unmount | 4 |
| `apps/game-client/src/styles/Terminal.module.scss` | 36-65 | `scrollbar-color: #555 #111`, `background: #111` | scrollbar and chrome colours as tokens (TH-01) | 5 |
| `apps/game-client/src/styles/_BorderedPanel.scss` | 31 | `var(--sa-panel-bg, $bg-color)` | read for the panel title; no change expected, recorded as checked | 5 |
| `apps/game-client/src/styles/*.module.scss` (Group A) | many | see Phase 5 | tokenise via script; 341 literals plus the `hud/` modules | 5 |
| `apps/game-client/src/styles/*.module.scss` (Group B) | many | see Phase 6 | tokenise; 305 literals | 6 |
| `apps/game-client/src/styles/*.module.scss` (Group C) | many | see Phase 7 | tokenise; 514 literals | 7 |
| `apps/game-client/src/styles/*.module.scss` (Group D) | many | see Phase 8 | tokenise; 133 literals | 8 |
| `apps/game-client/src/components/MapLegend.tsx`, `WorldMapWindow.tsx`, `UserStyleOverrideModal.tsx` | - | hex literals in code | classify each: UI colour (tokenised through CSS variables read at paint) or data colour (left, reason recorded) | 9 |
| `apps/game-client/src/features/library/renderDslColorPreviewHtml.ts`, `features/userScripts/dslToAnsi.ts` | - | game colour codes | game data colours: left unthemed, reason recorded | 9 |
| `apps/game-client/src/components/hud/CompactLayoutShell.tsx`, `CompactLayoutShellNarrow.tsx` | 8, 7 | `import '../../styles/hud/themes/slateAmber.theme.scss'` | unchanged; recorded as checked (the new themes load their own skin through the lazy loader) | 3 |
| `apps/game-client/src/pages/MainContainer.tsx` | 92, 152-154 | `resolveActiveTheme`, `loadStyles?.()` | no change expected; the theme durability test is extended | 3, 4 |
| `apps/game-client/src/pages/MainContainer.themeDurability.test.tsx` | whole file | - | add the new ids to the live-switch cases | 10-13 |
| `apps/game-client/src/features/hudLayout/themeRegistry.test.ts` | 1-63 | `describe('resolveActiveTheme'` | cases per new id (desktop, narrow, loadStyles, unknown id) | 3, 10-13 |
| `apps/game-client/src/features/hudLayout/hudThemeStore.test.ts` | 1-21 | - | every id round-trips; a removed or corrupt id falls back to `default` | 3 |
| `docs/themes/README.md`, `creating-a-theme.md`, `gotchas.md` | see Phase 14 | - | correct the picker statement, add palette file, tokens, terminal option, new gotchas | 14 |
| `docs/themes/tokens-and-palettes.md` | new | - | developer doc for the token vocabulary, the palette file and the generator | 14 |
| `docs/game/themes.md` | new | - | end-user description of the five themes | 14 |
| `apps/game-client/src/features/hudLayout/.ai-context`, `.annotated`; `src/styles/.ai-context`, `src/styles/hud/.ai-context`; `src/hooks/`, `src/components/`, `src/pages/`, `scripts/` indexes | - | - | index entries for what the folders gained (doc-impact check lists these 7) | 3, 4, 14 |
| `scripts/check-theme-palette-parity.mjs` + `.test.mjs` | new | - | like `check-locator-parity.mjs:11-70`: copy `themePalettes.json` to the phone repo and compare | 15 |
| `shatteredarchive-mobile/dsl-client/features/theme/theme-palettes.json` | new | - | the copy | 15 |
| `.../features/theme/theme-storage.ts`, `theme-provider.tsx`, `use-app-theme.ts`, `make-styles.ts` + tests | new | - | store (load, get, save, subscribe, `AsyncStorage` key `theme:id`), provider with palette and a navigation theme, hook | 15 |
| `.../app/_layout.tsx` | 88, 96 | `ThemeProvider value={DarkTheme}`, `<StatusBar style="auto" />` | provider driven by the stored theme; status bar style from the palette | 15 |
| `.../app/(tabs)/settings.tsx` | 95-98, 313 | `function SectionHeader`, `<SectionHeader title="Vitals Bar"` | a "Theme" section with the picker | 15 |
| `.../constants/Colors.ts`, `hooks/useThemeColor.ts` | 9-26, 9-21 | `export const Colors`, `useThemeColor` | kept for the template components; read from the active palette | 15 |
| `.../app/(tabs)/_layout.tsx` | 148, 257-299 | `tabBarActiveTintColor`, styles | tab bar and overlay colours from the palette | 15 |
| `.../components/PlayContainer.tsx`, `hud/*`, `ConnectModal.tsx`, `Compass.tsx`, `AnsiViewer.tsx`, `AccountSection.tsx`, `BuildInfoSection.tsx`, `EmergencyStopKeyRow.tsx` | - | `StyleSheet.create` | style objects built from the palette (Phase 16 list) | 16 |
| `.../components/chat/*`, `features/chat/chat-channels.ts`, `chat-channel-colors.ts`, `app/(tabs)/chat.tsx` | - | `StyleSheet.create` | Phase 17 list | 17 |
| `.../app/(tabs)/settings.tsx` (rest), `components/autoleveling/*`, `app/autopilot.tsx`, `components/hud/ScreenLayoutSettings.tsx` | - | `StyleSheet.create` | Phase 18 list | 18 |
| `.../components/scripts/*`, `walkable-areas/*`, `world-map/*`, `features/world-map/html.ts`, `app/area-import.tsx` | - | `StyleSheet.create`, HTML strings | Phase 19 list | 19 |
| `.../components/book-editor/*`, `features/book-editor/dsl-renderer.ts`, `organizations/*`, `homepage/*`, `app/(tabs)/explore.tsx`, `reference.tsx`, `directions.tsx`, `more.tsx`, `auth-callback.tsx` | - | `StyleSheet.create` | Phase 20 list | 20 |
| `shatteredarchive-mobile/docs/features/themes.md` | new | - | mobile developer and end-user text | 21 |

Documentation impact (from `node scripts/check-doc-impact.mjs --files ...`, run 2026-12-04): 16 docs name files in the Edit map and 7 folder indexes are unresolved. Each is an Edit-map row above or, for historical documents, a recorded "checked, still accurate": `.ai-code-review/20261017-1350-pr160-crafting-helper/*`, `docs/copilot/client.md`, `docs/game-client.md`, `docs/game/contribute.md`, `plugin-config.md`, `simulacrum-admin.md`, `user-account.md`, `docs/shattered-maps/locating.md` and `surfaces.md`, `docs/standards/javascript.md` (already updated), `docs/superpowers/plans/2026-09-14-custom-hud-layout.md` and its spec (historical, left as written) are decided in Phase 14; `docs/themes/*` are updated in Phase 14.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| TH-01 | TH-01 | Themed modals, lists and the terminal overflow; `Terminal.module.scss:48` sets `scrollbar-color` | scrollbar track and thumb follow the theme through tokens and `color-scheme` | Phases 5-8, 10-13: screenshot of an overflowing list per theme |
| TH-02 | TH-02 | Modals contain `input`, `select`, checkbox, number inputs; 8 stylesheets set `color-scheme: dark` | `color-scheme` becomes a token (`--sa-ui-scheme`, fallback `dark`) so light themes get light native controls | Phase 6 test of the token; Phases 10-13 screenshot with each control and an open select |
| TH-03 | TH-03 | Buttons, menu items, tabs, inputs have hover, focus-visible, active, disabled, invalid states | every state is a token or derives from one; text keeps AA contrast | Phase 2 contrast test; Phases 10-13 state screenshots and a computed-style test per state |
| TH-04 | TH-04 | Command input, filters and text areas with placeholder, selection, caret | tokens for placeholder, selection and caret colour | Phases 5, 6; Phases 10-13 screenshot with focused empty input and selected text |
| TH-05 | TH-05 | Theme changes live with a modal or window open; the xterm instance and any canvas keep their own colours | open surfaces update without reload; the terminal and the map canvas follow | Phase 4 hook test; Phases 9-13 Playwright switch with a modal open |
| TH-06 | TH-06 | New `--sa-ui-*` layer next to `--sa-accent` and friends set by Slate & Amber | separate prefix; a test lists names set per skin and fails on a shared name | Phase 1 `verify-scss-tokens` test; Phase 3 generator test |
| TH-07 | TH-07 | Literals in the 39 stylesheets of `src/styles` and the 5 of `styles/hud` rewritten to variables | fallback equals the original; snapshots equal for Default and Slate & Amber | Phases 1, 5-9 |
| TH-08 | TH-08 | Three light-leaning themes over a dark UI (white-alpha tints, black shadows) | tint, shade and muted-text tokens; each state distinguishable on the lightest theme | Phases 5-8 (tokens), 10, 12 (hover, focus and selected screenshots on the lightest) |
| SETTINGS-01 | SETTINGS-01 | A single stored id, not a defaults-merged object | not applicable: the value is one id, nothing is merged or pruned | - (reason) |
| SETTINGS-02 | SETTINGS-02 | Equality with the default id | not applicable: no equality decision | - (reason) |
| SETTINGS-03 | SETTINGS-03 | A running copy of settings patched by merge | not applicable: the live id is replaced whole by the event | - (reason) |
| SETTINGS-04 | SETTINGS-04 | Routes that write the stored id | one write route per app (`setHudThemeId`; mobile `saveThemeId`); the plan lists them and each has a test | Phases 3, 15 |
| SETTINGS-05 | SETTINGS-05 | A data-rewriting migration | not applicable: no stored data is rewritten; an unknown id is only read as `default` | - (reason) |
| SETTINGS-06..09 | SETTINGS-06 to 09 | Lists, editors, rebuilt rows | not applicable: no list, row or editor is built | - (reason) |
| ANSI-01 | ANSI-01 | Colour code conversion | not applicable: no conversion code changes; `dslToAnsi.ts` is left as is (Phase 9) | - (reason) |
| ANSI-02 | ANSI-02 | BEL stripping | not applicable: no text processing changes | - (reason) |
| RTEST-01 | RTEST-01 | Picker and skin tests under jest, where every `.scss` import is `{}` (`jest.config.cjs:147`) | tests assert the select value, the `data-hud-theme` attribute and token text in the generated file, never a module class name | Phases 3, 10-13 |
| RTEST-02 | RTEST-02 | `MainContainer` tests use a shared harness with `jest.mock` spies | new theme cases go through the harness's exported handle; a handler test fails when unwired | Phases 3, 10 |
| PORT-01 | PORT-01 | Events the web produces that the app lacks | not applicable: the app has its own store and subscription, no web event is ported | - (reason) |
| PORT-02 | PORT-02 | Mobile reads the theme from `AsyncStorage` asynchronously then writes | a save is refused until the load has succeeded; a failed load is retried and is not "nothing saved"; quick saves apply in order | Phase 15 tests (E-M1) |
| PORT-03 | PORT-03 | Identity cached from a login event | not applicable: no identity is used | - (reason) |
| PORT-04 | PORT-04 | The palette file is copied into the phone repo | one file, copied byte for byte, and a check that fails when the copies differ | Phase 15 `check-theme-palette-parity` test; Phase 21 final run |
| PORT-05 | PORT-05 | Changes carried as a patch | not applicable: the mobile work is written by hand, not applied as a diff | - (reason) |
| CLOUDSYNC-01..03 | CLOUDSYNC | A synced record kind | not applicable: the theme choice is local to each device and is not a user-content kind (see Out of scope) | - (reason) |
| TESTENV-01 | TESTENV-01 | Emulator checks of the mobile app default to production | every origin set and printed, dev stack only, before any sign-in; the tool `session.mjs` is used | Phases 15-21 UI checks |
| TESTENV-03 | TESTENV-03 | The app's Connect dialog is pre-filled with the real game | the host and port are replaced with the local ones and read back before Connect | Phase 16 UI check |
| TESTENV-04 | TESTENV-04 | A check needs a state the emulator may not show (landscape, keyboard) | the device is confirmed to produce the state first, else the check is recorded as not run with an owner | Phases 16, 17 |
| E1 | - | A stored theme id that no longer exists or is corrupt | read as `default`, and the picker shows `Default` | Phase 3 `hudThemeStore.test.ts`, `themeRegistry.test.ts` |
| E2 | - | A new theme below the narrow breakpoint (900 px) | the theme's own narrow shell and skin apply, not `default` | Phases 10-13 `resolveActiveTheme(id, 600)` and a 600 px screenshot |
| E3 | - | Skin CSS arrives after the shell, or the shell renders before the attribute | the lazy loader awaits the skin first; a cold load with a saved theme shows no frame in Default colours | Phase 3 loader test; Phases 10-13 cold-load screenshot |
| E4 | - | Terminal colours change before the terminal exists, or after it unmounts | the store's cache seeds a new terminal; the listener is removed on cleanup and nothing fires after | Phase 4 `useTerminal.test.ts` |
| E5 | - | Terminal panel background differs from the terminal fill (gotcha 4) | `.sa-hud-terminal-panel` background is `--sa-terminal-bg`, set from the theme's terminal colour | Phase 4 generator test; Phase 4 live check with a test-only light colour set |
| E6 | - | The 16 ANSI colours on a non-black terminal | the test-only light set proves the option; contrast of each ANSI colour against it is tabulated; the shipped themes stay black | Phase 4 |
| E7 | - | The codemod meets shorthand `border`, gradients, multiple shadows, `!important`, 3/4/6/8-digit and upper-case hex, hex in comments and in `url(...)` or `%23` data URIs | handled or left untouched and listed; the verify script is the judge | Phase 1 tests with a fixture file per case |
| E8 | - | Palette values fail contrast | text and muted text on every surface at least 4.5:1, accent on surface at least 3:1, accent text on accent at least 4.5:1 | Phase 2 `themePalettes.test.ts` |
| E9 | - | The id list, the registry and the palette file disagree | a test fails when `HUD_THEME_IDS` and `THEME_REGISTRY` keys differ, or a registered theme has no palette; palettes still unregistered are listed and must be none after Phase 13 | Phases 3, 13 |
| E10 | - | Slate & Amber or Default changes appearance | computed-style snapshot of every surface equals the baseline | Phases 5-9, 14 |
| E11 | - | A modal's own accessibility options change colours | read `AccessibilitySettingsModal.tsx` and test with each theme if it does | Phase 6 |
| E12 | - | Screenshots hold character names or account data | screenshots are taken on the local stack and the Simulacrum with a test character, or with no game text; scrubbed per `data-classification.md` | every phase with a screenshot |
| E-M1 | - | Mobile store save races the load (see PORT-02) | tests: delayed load then save; failing read; two quick saves | Phase 15 |
| E-M2 | - | Native surfaces on mobile ignore the palette: status bar style, navigation bar, keyboard, alerts, the WebView of the world map (`features/world-map/html.ts`) | status bar style set from the palette; the WebView HTML is built from the palette; native alerts and the keyboard recorded as not themed with the reason | Phases 15, 19 |
| E-M3 | - | A mobile screen builds its `StyleSheet` once at import so a theme change would not reach it | styles are built in the component through `makeStyles(palette)` and memoised by palette id; a test switches theme with the screen mounted | Phases 15-20 |
| E-M4 | - | The app's `app.json` fixes the user interface style to dark (`userInterfaceStyle` at line 12 for Android) | a light theme is drawn by the app itself; the native chrome stays dark, recorded as a limit | Phase 15 |

| E13 | - | An imported or synced theme document is untrusted: prototype keys, extra keys, markup in the name, colour strings that carry CSS (`red; background:url(...)`), a huge document | only known keys are copied into a fresh object, every colour must match a strict pattern, the name is rendered as text, caps apply; nothing from the input reaches a stylesheet unvalidated | Phases 22, 25 `parseCustomThemeDocument` and `customThemeSkin` tests |
| E14 | - | A document with one bad theme among good ones | the good ones import, the bad one is listed by index and reason | Phase 22, 25 |
| E15 | SETTINGS-06 | Never created custom themes vs a deliberately emptied list vs a corrupt stored value | an empty list is valid; a corrupt value reads as empty and the original text is kept under `.broken` | Phase 22 `customThemeStore` test |
| E16 | - | The active theme is a custom id whose theme is deleted (here or by a cloud load) | fall back to `default` and the picker shows `Default` | Phase 22 registry test, 25 load test |
| E17 | - | The custom style element duplicates or lingers across switches | exactly one element, replaced on change, removed on switch-away | Phase 22 `customThemeSkin` test, Phase 23 UI check |
| E18 | - | Editing while typing a hex value, undo and redo past the first edit | the last valid value stays applied; undo depth 50; undo at the start is a no-op | Phase 23 `TokenEditor` test |
| E19 | PORT-04 | The phone preview and the phone app map palette tokens to colours differently | one mapping file, copied byte for byte, parity check fails on a difference, a test fails on a role with no token | Phases 24, 26 |
| E21 | - | A text colour follows the theme over a fill that does not (or the reverse), or a pale literal text colour made for a dark page sits on a light one | no text reads worse than it does in Default on any of the 25 surfaces, and the palettes keep the floors of E8 on every surface text sits on | Phase 10 `theme-check.mjs` all-surfaces audit, `themePalettes.test.ts`; every theme phase |
| E22 | - | Text coloured by the game itself (ANSI) outside the terminal on a light theme | reported as data by the audit; the owner decides whether to darken it for the HUD label and chat | Phase 10 finding, owner decision at sign-off |
| E23 | - | A player has the old Prefer high contrast UI option stored as true | migrated once: the marked CSS block is removed from their applied CSS, High Contrast is selected when their theme is Default, the flag is written back false; nothing else of their saved CSS is touched | Phase 28 migration tests |
| E24 | - | Game colours darkened for light themes | same hue, each pair meets 4.5:1 on every light palette surface, dark themes and the terminal are untouched | Phase 29 mapping tests |
| E20 | - | Previewing a draft changes the live page | the preview is scoped to its wrapper; the page attribute and tokens are unchanged while editing | Phase 24 `WebPreview` test |
| E21 | CLOUDSYNC-03 | An imported theme shares an id with a different local theme | newest `updatedAt` wins with a prompt; different content under the same id keeps both under a fresh id | Phase 25 `ThemeTransfer` test |
| E22 | CLOUDSYNC-01, 02, 04 | The server refuses what the client stores, or a device that never loaded overwrites the cloud, or a newer client's field breaks an older reader | the cap is checked before upload, a save needs a prior load (or a confirm), the phone only reads, unknown palette keys are ignored, a missing key falls back to the starting built-in | Phases 25, 26 |

Classifiers not applicable (with reason): `persisted-settings-and-defaults.md` SETTINGS-01, 02, 03, 05 to 09, `ansi-color-handling.md` ANSI-01 and 02, `web-to-app-port.md` PORT-01, 03, 05, `cloud-synced-user-content.md` CLOUDSYNC (all), `test-environments.md` TESTENV-02 (no certificate or captured fixture is committed) are listed in the table above with their reason. Catalog files not picked and why: `mobile-screen-insets.md` (no header or footer is added or moved), `overlay-layout.md` (no menu or popover geometry changes), `pointer-interaction.md` (no pan, zoom or drag changes), `unread-indicators.md` and `expo-native-upgrade.md` (not touched), `local-only-features.md` (everything ships).

## Verification toolbox

Game client (ShatteredArchive, branch `release/dev`):
- Tests: `pnpm --filter @shatteredarchive/game-client test` (`--runInBand` is in the script); filtered: `pnpm --filter @shatteredarchive/game-client test 2>&1 | grep -E "Tests:|Test Suites:|FAIL|✕"`; coverage of new files: the same script with `--coverage` and `--collectCoverageFrom` set to the new files.
- Type-check: `pnpm --filter @shatteredarchive/game-client exec tsc --noEmit`.
- Lint: `pnpm lint` from the root (warning budget 300).
- Build and chunk check: `pnpm --filter @shatteredarchive/game-client build`; each theme skin must show as its own `dist/assets/*.css` chunk and not in `main-*.css`.
- Script tests: `pnpm run test:guards` (root), which will include the new `.test.mjs` files.
- Generators and checks: `node scripts/generate-theme-skins.mjs --check`, `node scripts/verify-scss-tokens.mjs`, `node scripts/check-theme-palette-parity.mjs`.
- Doc impact: `node scripts/check-doc-impact.mjs .ai-plans/active/2026-12-04_four-new-themes-level-9-and-more` (the folder is in `active/` once `/implement-plan` starts).
- Computed-style snapshot (baseline then compare): `node C:/Projects/Shattered-AI/tools/browser-test/theme-computed-snapshot.mjs --theme default --out <file>` and `--compare <a> <b>`; the stack on `:30080` is the one the owner already runs (never started or stopped by a script).
- Screenshots: Playwright scripts in `C:/Projects/Shattered-AI/tools/browser-test/` using `saveShowcase` for final shots; progress shots to `screenshots/incremental/phase-NN_<name>.png`.
- No API endpoint is added or changed, so there is no API check in any phase.

Mobile (`C:/Projects/shatteredarchive-mobile/dsl-client`):
- Tests: `bash -c 'cd C:/Projects/shatteredarchive-mobile/dsl-client && pnpm test'` (jest; tests in `__tests__/*-test.ts(x)`).
- Lint: `bash -c 'cd C:/Projects/shatteredarchive-mobile/dsl-client && pnpm lint'` (`expo lint`).
- Type-check: the app has no `typecheck` script; use `bash -c 'cd C:/Projects/shatteredarchive-mobile/dsl-client && pnpm exec tsc --noEmit'`.
- Device checks: only through `node C:/Projects/Shattered-AI/tools/mobile-test/session.mjs up --planned-phase | signin | down --reset` on `emulator-5554`, dev stack only, following `docs/claude/emulator-testing.md`; Metro starts only inside a planned `/implement-plan` phase and only if the owner has not started it.

## Phases

### [x] Phase 1 — Token vocabulary and colour tooling (no visible change)
Goal:        The token names, the role rules and the tools that rewrite and verify colours exist and are tested; nothing in the app changes.
Depends on:  nothing
Workflow:    W2

Work
- [x] 1.1 `apps/game-client/src/features/hudLayout/themeTokens.ts` (new): `UI_TOKENS` (name, role, kind: `color` or `scheme`) and `HUD_TOKENS`. First draft from `node scripts/tokenize-scss-colors.mjs --report` over `src/styles` (259 distinct literals, 1369 uses): roles `bg`, `surface1..3`, `border`, `borderStrong`, `text`, `textMuted`, `accent`, `accentText`, `hover`, `shade`, `scrim`, `danger`, `ok`, `scheme`; the report lists every literal it could not place.
- [x] 1.2 `scripts/tokenize-scss-colors.mjs` (new): `--report`, `--dry-run <files>`, `--write <files>`; role by property (`background*`, `color`, `border*`, `outline`, `box-shadow`, `scrollbar-color`) and lightness; saturated values only by exact match in a table; `rgba(0,0,0,a)` becomes `rgb(var(--sa-ui-shade-rgb, 0 0 0) / a)`, `rgba(255,255,255,a)` the tint equivalent; anything else is left and printed (E7).
- [x] 1.3 `scripts/verify-scss-tokens.mjs` (new): for each file, every `var(--sa-ui-*, X)` has `X` equal to the literal at the same position in `git show HEAD:<file>`; fails on an unknown token name and on a token name that is also set by another layer (TH-06).
- [x] 1.4 `C:/Projects/Shattered-AI/tools/browser-test/theme-computed-snapshot.mjs` (new): lists the surfaces (every modal and window reachable from the menu bar, the menu bar and its open submenus, the Default shell, the compact shell wide and narrow), opens each, writes computed `color`, `background-color`, `border-*-color`, `box-shadow`, `outline-color`, `scrollbar-color` per element path to JSON; `--compare a.json b.json` prints the differing paths.
- [x] 1.5 (2026-12-04, the owner allowed the dev game client to be launched) Capture the baseline: snapshots for `default` and `slate-amber` at 1440 px and 600 px, saved under the item's `screenshots/incremental/` as `phase-01_baseline-<theme>-<width>.json` (git-ignored with the folder's incremental rule).
- [x] 1.6 Tests (`scripts/tokenize-scss-colors.test.mjs`, `scripts/verify-scss-tokens.test.mjs`): fixture stylesheets for each of E7's cases (shorthand border, gradient, two shadows, `!important`, 3/4/6/8-digit and upper-case hex, hex in a comment, `url(data:...%23...)`), a re-run that changes nothing (idempotent), a wrong fallback that the verifier rejects, a token name shared by two layers that it rejects (TH-06). Add all three `.test.mjs` to `test:guards` in `package.json:20`.
- [x] 1.7 Docs and indexes: `scripts/.ai-context` entries for the three scripts (changed-together pair: tokenize and verify); no user-visible effect.

Sign-off
- [x] 1.S (2026-12-04; step 1.5 stays open, owned by A3) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all tests of the touched packages · `pnpm run test:guards` green · doc-impact check 0 unresolved · After diagram of W2 matches

State on exit: tools exist and are tested; no stylesheet is changed; baselines are recorded.

### [x] Phase 2 — The four palettes, with an owner approval gate
Goal:        `themePalettes.json` holds all four palettes, validated by tests, and the owner has seen and approved them.
Depends on:  Phase 1
Workflow:    W4

Work
- [x] 2.1 `apps/game-client/src/features/hudLayout/themePalettes.json` (new): for each of `level-9`, `powder-punch`, `sky-high`, `jungle-fever`: `label`, `hud` (the values the skin needs: accent, accent glow, panel background, panel border, shell background, warning, critical), `ui` (every token of `UI_TOKENS`), `terminal` (`background` `#000000`, `foreground` `#e0e0e0` for all four). Design direction as the owner wrote it: Level 9 silvery-white with strong dark accents; Powder Punch soft pinks and peach with strong pink and purple accents, soft on the eyes; Sky High sky blues, fluffy whites and greys; Jungle Fever light-to-dark greens with yellow and orange accents. The Level 9 starting values are read from the owner's reference image: `https://i.ytimg.com/vi/Ybo98VgbCVg/maxresdefault.jpg` (public image; the plan author did not open it, so the sampling is done in this step and shown in 2.4).
- [x] 2.2 `themePalettes.ts` (new): typed loader that returns the palette per id and throws a clear error on a missing key or a malformed hex (`/^#[0-9a-f]{6}$/i`), so a bad edit fails the build.
- [x] 2.3 Tests `themePalettes.test.ts`: every palette has every token (so a new token fails the list until each palette has it); hex format; contrast (E8): `text` and `textMuted` against `bg` and each `surface` at least 4.5:1, `accent` against `surface1` at least 3:1, `accentText` against `accent` at least 4.5:1, `hud` accent against `panelBg` at least 3:1; `terminal.foreground` against `terminal.background` at least 7:1. The test prints the ratios.
- [x] 2.4 (owner approval 2026-12-04: nine palettes after two change rounds, the tenth Lilac Dusk after a third; see A5-A8) UI check: a swatch page (a Playwright script that renders each palette's surfaces, text, accents and the four states as an HTML page in memory, no app change): shots `phase-02_palette-<id>.png`, one per theme, plus a side-by-side. **Owner approval of the four palettes is recorded here** (date and any changes); until it is, the palette values are not final and Phases 10-13 do not start.
- [x] 2.5 Docs and indexes: `.ai-context` entry for `themePalettes.json` (why JSON: one file feeds the generator and the phone copy); no user-visible effect yet.

Sign-off
- [x] 2.S (2026-12-04) Exit gate verified and recorded in test-results.md: build · typecheck · lint · tests · UI check done · owner approval of the palettes recorded · doc-impact 0 unresolved · After diagram of W4 (first half) matches

State on exit: palettes exist and are validated but nothing reads them yet.

### [x] Phase 3 — Registry, picker and skin generation for any theme id
Goal:        A theme is added by writing palette data and one registry entry; the picker, the id list and the skin file follow, and a test fails when any of them disagree.
Depends on:  Phase 2
Workflow:    W1, W4

Work
- [x] 3.1 `hudThemeStore.ts:3,6`: introduce `export const HUD_THEME_IDS = ['default', 'slate-amber'] as const`, derive `HudThemeId` and `VALID` from it. A new id is appended in the same phase that adds its registry entry (Phases 10-13), so `Record<HudThemeId, ThemeDefinition>` never lacks an entry and the build stays green.
- [x] 3.2 `themeRegistry.ts`: add `lazyThemedShell(loadSkin, loadShell)` returning a `React.lazy` that awaits the skin then the shell, so no frame shows the shell without its skin (E3); the registry's `Record<HudThemeId, ThemeDefinition>` keeps the compiler checking that every id has an entry.
- [x] 3.3 `scripts/generate-theme-skins.mjs` (new) and `styles/hud/themes/_hudSkin.scss` (new mixin: the `slateAmber.theme.scss:16-85` rules with `var(--sa-accent)`, `--sa-panel-bg`, `--sa-panel-border`, plus `--sa-terminal-bg` for `.sa-hud-terminal-panel`): the generator writes one `<id>.theme.scss` per palette (all four are written now and stay unused until Phases 10-13 import them) with a "GENERATED, do not edit" header, the `--sa-*` HUD tokens, the `--sa-ui-*` tokens and the mixin include; `--check` exits 1 when a file differs. Root scripts `generate:theme-skins` and `check:theme-skins`.
- [x] 3.4 `GraphicsSettingsModal.tsx:299-300`: options come from `Object.values(THEME_REGISTRY)` labels; the stale statement in `docs/themes/creating-a-theme.md` becomes true.
- [x] 3.5 Tests: `hudThemeStore.test.ts` every id round-trips and a corrupt id reads `default` (E1); `themeRegistry.test.ts` `HUD_THEME_IDS` and the registry keys are the same set, and every registered theme other than `default` and `slate-amber` has a palette; palettes without a registry entry are listed in a `PENDING_PALETTES` constant in the test that Phase 13 empties and asserts empty (E9); `lazyThemedShell` with fake loaders resolves the skin before the shell and surfaces a failing skin import (E3); `GraphicsSettingsModal.test.tsx` lists one option per registered theme and saves each; `generate-theme-skins.test.mjs` output equals expected text for a fixture palette, `--check` detects an edit, the shared-name rule of TH-06 (no skin sets a name outside its own layers), and the generated terminal-panel rule uses `--sa-terminal-bg` (E5).
- [x] 3.6 Docs and indexes: `hudLayout/.ai-context` (id list now derived), `styles/hud/.ai-context` (generated skins, mixin), `scripts/.ai-context` (generator); `docs/themes` is rewritten in Phase 14.

Sign-off
- [x] 3.S (2026-12-04) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all game-client tests · test:guards · doc-impact 0 unresolved · After diagrams of W1 and W4 match as far as built

State on exit: Default and Slate & Amber behave exactly as before; the generated skins exist but nothing imports them; no new theme is selectable yet.

### [x] Phase 4 — Per-theme terminal colours (built, tested, black for all four)
Goal:        The active theme can set the terminal's colours on the live terminal, proven with a test-only light palette; every shipped theme still sets black.
Depends on:  Phase 3
Workflow:    W3

Work
- [x] 4.1 `features/terminal/terminalColors.ts` (new): `getActiveTerminalColors()` (cached module state, default `#000000` / `#e0e0e0`), `setActiveTerminalColors(colors)` which dispatches `shatteredarchive:terminal-colors-changed` through `DispatchEvent`, and `TERMINAL_COLORS_CHANGED_EVENT`.
- [x] 4.2 `themeRegistry.ts`: `ThemeDefinition.terminal?: { background: string; foreground: string }`; each `loadStyles` calls `setActiveTerminalColors(theme.terminal ?? DEFAULT)` after setting the attribute.
- [x] 4.3 `useTerminal.ts:80-83`: build the xterm with `getActiveTerminalColors()`; `:196-217` cleanup: also remove a new `ListenEvent` listener that sets `term.options.theme = { background, foreground }` and refreshes the viewport (xterm `options` are settable at runtime; the docs-hub had no page for `@xterm/xterm` because it is not installed in the workspace, so this is confirmed by the test in 4.5 and the live check in 4.6).
- [x] 4.4 Skin: `.sa-hud-terminal-panel` background is `var(--sa-terminal-bg, #000)` (gotcha 4); the generator writes `--sa-terminal-bg` from the palette's `terminal.background`.
- [x] 4.5 Tests: `terminalColors.test.ts` (default, set, event payload, cache); `useTerminal.test.ts` with xterm mocked: initial colours from the store (E4), a change event updates `options.theme`, and after unmount a further event calls nothing (typescript.md async rule); `themeRegistry.test.ts`: all four shipped palettes' terminal block is black and `foreground` is `#e0e0e0`.
- [x] 4.6 UI check (live, against the owner's stack): a Playwright script dispatches `shatteredarchive:terminal-colors-changed` with a light colour set (test-only, not a palette) and shows the terminal, its panel and a line of each of the 16 ANSI colours; shot `phase-04_terminal-light-test-colors.png`; a table of the contrast of each ANSI colour against that light background is written into `test-results.md` (E6) and then the event restores black (shot `phase-04_terminal-restored.png`); the panel has no seam (a measured `getBoundingClientRect` diff and a magnified screenshot, per `docs/themes/gotchas.md` 4 and 7).
- [x] 4.7 Docs and indexes: `features/terminal/.ai-context` entry; `hooks/.ai-context` (useTerminal now listens to a theme event).

Sign-off
- [x] 4.S (2026-12-04) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all game-client tests · coverage of `terminalColors.ts` and the new `useTerminal` branches · UI check done · doc-impact 0 unresolved · After diagram of W3 matches

State on exit: the option works and is proven; nothing in the shipped themes changes the terminal.

### [x] Phase 5 — Tokenise Group A: shell, panes, menu bar
Goal:        The stylesheets of the always-visible surfaces read their colours from tokens, and Default and Slate & Amber compute exactly the same colours as the baseline.
Depends on:  Phase 1, Phase 3
Workflow:    W2

Work
- [x] 5.1 Run `node scripts/tokenize-scss-colors.mjs --dry-run` then `--write` over: `LayoutShell` (153 literals), `CommandInput` (41), `ChatPane` (39), `BottomPane` (37), `CompassBlock` (13), `EmergencyStopBar` (9), `_FocusBarShared` (8), `EquipmentHotbar` (7), `LazyLoadBoundary` (7), `MainMenuBar` (6), `Terminal` (6), `HelpInfo` (6), `FocusBarVitals` (4), `MainContainer` (2), `Global` (1), `ResizeGrip` (1), `_BorderedPanel` (1) and the five modules in `styles/hud/` (counted by the report). The diff is read file by file; each literal left alone is listed with the reason. `ChatPane.module.scss` is the one file that uses an SCSS colour function (`rgba($...)` or similar): it is converted by hand and verified by the snapshot.
- [x] 5.2 Terminal chrome (`Terminal.module.scss:36-65`): scrollbar colours are tokens (TH-01); the terminal fill itself stays driven by Phase 4.
- [x] 5.3 Inputs (`CommandInput`, `ChatPane` input): placeholder, selection and caret colours are tokens (TH-04).
- [x] 5.4 `node scripts/verify-scss-tokens.mjs` over the changed files passes; then snapshots for `default` and `slate-amber` at 1440 and 600 px are compared with the Phase 1 baseline: zero differing paths (E10).
- [x] 5.5 Tests: the existing suites of the affected components stay green; add one test that renders `LayoutShell` with a token set on `:root` and asserts the computed background of the shell follows it (jsdom computes custom properties only through `getComputedStyle` of inline-declared vars: the test sets the variable inline on the element, and the live check in 5.6 covers the stylesheet path).
- [x] 5.6 UI check: temporarily set `--sa-ui-surface1` and `--sa-ui-text` to extreme values through Playwright `page.addStyleTag` on the real page, screenshot `phase-05_group-a-tokens-reach.png` (shows the menu bar, command input, chat pane and shell recolour; proves the tokens are wired); nothing is committed from this.
- [x] 5.7 Docs and indexes: `styles/.ai-context` (tokens in use, the snapshot rule), `styles/hud/.ai-context`.

Sign-off
- [x] 5.S (2026-12-04) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all game-client tests · snapshot diff empty for Default and Slate & Amber · UI check done · doc-impact 0 unresolved · After diagram of W2 matches as far as built

State on exit: Group A follows tokens; no theme sets them yet except through the temporary check.

### [x] Phase 6 — Tokenise Group B: settings-style modals
Goal:        The settings, account, plugin, connect and styles modals read their colours from tokens with an unchanged look.
Depends on:  Phase 5
Workflow:    W2

Work
- [x] 6.1 Tokenise (dry-run, review, write): `AudioSettingsModal` (54), `PluginConfigModal` (44), `GraphicsSettingsModal` (41), `ConnectModal` (40), `AccessibilitySettingsModal` (36), `PluginsModal` (31), `UserStylesOverrideModal` (23), `AccountModal` (22), `SettingsPane` (10), `ContributeLoreModal` (2), `ContributeIdentifyModal` (1), `EquipmentModal` (1).
- [x] 6.2 amended: see A14 (Group B's one file, ContributeLoreModal, is done; the other color-scheme declarations are in Group C and D files, converted with them, and box 9.6 proves none is left) `color-scheme: dark` in the stylesheets that set it (8 files) becomes `var(--sa-ui-scheme, dark)` (TH-02).
- [x] 6.3 Read `AccessibilitySettingsModal.tsx` for options that change colours (E11); record the finding; if one does, add a test per theme in Phases 10-13.
- [x] 6.4 `verify-scss-tokens` passes; snapshots equal to baseline for both existing themes with each of these modals open (E10).
- [x] 6.5 Tests: existing modal tests stay green; add a case to `GraphicsSettingsModal.test.tsx` that the open modal still renders its theme select after a theme event (TH-05 at component level).
- [x] 6.6 UI check: `phase-06_group-b-tokens-reach.png` with the temporary token override (as 5.6) showing the Graphics settings modal with a select, a checkbox and a scrolled list.
- [x] 6.7 Docs and indexes: `styles/.ai-context`.

Sign-off
- [x] 6.S (2026-12-04) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all game-client tests · snapshot diff empty · UI check done · doc-impact 0 unresolved · After diagram of W2 matches as far as built

State on exit: Group B follows tokens; look unchanged.

### [x] Phase 7 — Tokenise Group C: auto-leveling, library, scripting help and script sandbox
Goal:        Auto-leveling, the library, the scripting help and the script sandbox read their colours from tokens with an unchanged look.
Depends on:  Phase 5
Workflow:    W2

Work
- [x] 7.1 Tokenise: `AutoLevelingModal` (149), `UserScriptSandboxModal` (132), `LibraryModal` (97), `AutoLevelingWizard` (71, 8 `$` variables: the variables are changed in place so the wizard's palette block stays the single place), `ScriptingHelpModal` (65).
- [x] 7.2 `verify-scss-tokens` passes; snapshots equal for both existing themes with each of the five open (E10); the wizard's step screens are each opened.
- [x] 7.3 Tests: existing suites of `AutoLevelingWizard.*.test.tsx`, `LibraryModal.unsaved.test.tsx` stay green.
- [x] 7.4 UI check: `phase-07_group-c-tokens-reach.png` (temporary override) of the library and the wizard.
- [x] 7.5 Docs and indexes: `styles/.ai-context`.

Sign-off
- [x] 7.S (2026-12-04) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all game-client tests · snapshot diff empty · UI check done · doc-impact 0 unresolved · After diagram of W2 matches as far as built

State on exit: Group C follows tokens; look unchanged.

### [x] Phase 8 — Tokenise Group D: windows and map surfaces
Goal:        The Copilot, Simulacrum, room and world-map windows read their colours from tokens with an unchanged look.
Depends on:  Phase 5
Workflow:    W2

Work
- [x] 8.1 Tokenise: `WorldMapWindow` (51), `MapRoomModal` (23), `SimulacrumAdminWindow` (23, 9 `$` variables), `CopilotFocus` (19), `CopilotWindow` (17, 9 `$` variables).
- [x] 8.2 `verify-scss-tokens` passes; snapshots equal for both existing themes with each window open; the Copilot and Simulacrum windows are opened only on the local stack with the owner's running services, and a window that cannot open in the owner's current build is listed as not snapshotted with the reason.
- [x] 8.3 Tests: existing `CopilotWindow.*.test.tsx`, `CopilotFocus.test.tsx`, `MapRoomModal.test.tsx` stay green.
- [x] 8.4 UI check: `phase-08_group-d-tokens-reach.png` (temporary override).
- [x] 8.5 Docs and indexes: `styles/.ai-context`.

Sign-off
- [x] 8.S (2026-12-05) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all game-client tests · snapshot diff empty · UI check done · doc-impact 0 unresolved · After diagram of W2 matches as far as built

State on exit: every stylesheet in `src/styles` follows tokens (the counts of tokenised and left literals are written to `test-results.md`).

### [x] Phase 9 — Colours set in code, not in stylesheets
Goal:        UI colours chosen in TypeScript follow the theme, and colours that are game data are left alone with a recorded reason.
Depends on:  Phase 8
Workflow:    W2

Work
- [x] 9.1 Classify each file with hex literals in code: `MapLegend.tsx`, `WorldMapWindow.tsx`, `UserStyleOverrideModal.tsx`, `userStyleOverrideStore.ts`, `useMainContainer.ts`, `text-to-speech.plugin.ts`, `voice-dictation.plugin.ts`, `renderDslColorPreviewHtml.ts`, `dslToAnsi.ts`, `useTerminal.ts`. UI colours (map legend, map window drawing, editor chrome) become `var(--sa-ui-*, literal)` or read the token at paint time with `getComputedStyle(document.documentElement)`, re-read on the theme event (TH-05, so a canvas repaints on switch); data colours (`dslToAnsi.ts` game colour codes, the DSL colour preview) are left and listed.
- [x] 9.2 Tests: for each file changed, a test that the colour follows a token and that the canvas or SVG repaints after `shatteredarchive:hud-theme-changed`; for each file left, the reason in `test-results.md`.
- [x] 9.3 Snapshots equal to baseline for Default and Slate & Amber including the map window.
- [x] 9.4 UI check: `phase-09_map-follows-token.png` (temporary override on the real map window).
- [x] 9.6 (added by A14) TH-02 proof: a test in `styles/tokenizedStyles.test.ts` that every `color-scheme` declaration in the compiled stylesheets (outside themes/) reads `var(--sa-ui-scheme, ...)`; it fails today for 17 declarations in Group C and D files and passes when Phases 7-8 are done.
- [x] 9.5 Docs and indexes: `components/.ai-context`, `features/.ai-context` entries where a file gained a token read.

Sign-off
- [x] 9.S (2026-12-05) Exit gate verified and recorded in test-results.md: build · typecheck · lint · all game-client tests · snapshot diff empty · UI check done · doc-impact 0 unresolved · After diagram of W2 matches

State on exit: nothing the player sees is outside the token layer except the recorded data colours and the terminal's ANSI palette.

### [x] Phase 10 — Theme: Level 9
Goal:        Level 9 is selectable and complete in the game client at desktop and narrow widths.
Depends on:  Phases 2, 3, 4, 8, 9
Workflow:    W1

Work
- [x] 10.1 `hudThemeStore.ts`: append `'level-9'` to `HUD_THEME_IDS`. `themeRegistry.ts`: entry `level-9` (label "Level 9") with `ShellComponent` and `NarrowShellComponent` from `lazyThemedShell` (the Phase 3 file `level-9.theme.scss`, then `CompactLayoutShell` or `CompactLayoutShellNarrow`), `narrowBreakpoint: 900`, `loadStyles`, `terminal` from the palette; `node scripts/generate-theme-skins.mjs --check` still passes.
- [x] 10.2 Tests: `themeRegistry.test.ts` resolves `level-9` at 1440 and 600 to its own shells (E2), `loadStyles` sets the attribute and the terminal colours; `MainContainer.themeDurability.test.tsx` switches to `level-9` and back with marker content kept; `generate-theme-skins` `--check` passes; the contrast test already covers its palette.
- [x] 10.3 UI check (script `theme-level-9-check.mjs`): cold load with the theme saved (no frame in Default colours, E3), a live switch from Default and from Slate & Amber and back with a modal open (TH-05), desktop and 600 px; surfaces: the HUD, menu bar with a submenu, Graphics settings with every control type and an open select (TH-02), the library modal with an overflowing list (TH-01), command input focused with selected text (TH-04), hover, focus and selected rows (TH-03, TH-08 on a light theme); console and page errors checked; shots `phase-10_level-9-<surface>.png`.
- [x] 10.4 Snapshots of Default and Slate & Amber after the theme exists equal the baseline (E10).
- [x] 10.5 Docs and indexes: `hudLayout/.ai-context` (Level 9 added), `styles/hud/.ai-context`.

Sign-off
- [x] 10.S (2026-12-05) Exit gate verified and recorded in test-results.md: build (the Level 9 skin is its own chunk, not in `main-*`) · typecheck · lint · all game-client tests · test:guards · UI check done · doc-impact 0 unresolved · After diagram of W1 matches as far as built

State on exit: Level 9 works; the other three themes are not yet registered.

### [x] Phase 11 — Theme: Powder Punch
Goal:        Powder Punch is selectable and complete in the game client at desktop and narrow widths.
Depends on:  Phase 10
Workflow:    W1

Work
- [x] 11.1 Append `'powder-punch'` to `HUD_THEME_IDS` and add its registry entry, as 10.1.
- [x] 11.2 Tests: as 10.2 for `powder-punch`.
- [x] 11.3 UI check (`theme-powder-punch-check.mjs`): the same surface list and states as 10.3; additionally a screenshot of the softest surfaces next to the strongest accents to confirm accents stay readable (the contrast test covers the numbers); shots `phase-11_powder-punch-<surface>.png`.
- [x] 11.4 Snapshots of the earlier themes equal their last recorded state.
- [x] 11.5 Docs and indexes: `.ai-context` entries.

Sign-off
- [x] 11.S Exit gate verified and recorded in test-results.md (2026-12-05): build (own chunk) · typecheck · lint · all game-client tests · test:guards · UI check done · doc-impact 0 unresolved · After diagram of W1 matches as far as built

State on exit: Powder Punch works.

### [x] Phase 12 — Theme: Sky High
Goal:        Sky High is selectable and complete in the game client at desktop and narrow widths.
Depends on:  Phase 10
Workflow:    W1

Work
- [x] 12.1 Append `'sky-high'` to `HUD_THEME_IDS` and add its registry entry, as 10.1.
- [x] 12.2 Tests: as 10.2 for `sky-high`.
- [x] 12.3 UI check (`theme-sky-high-check.mjs`): the same list as 10.3; Sky High is the lightest palette with the greys, so hover, focus and selected states on a list, a button row and a menu are checked here for TH-08 (the resting and hover computed colours differ); shots `phase-12_sky-high-<surface>.png`.
- [x] 12.4 Snapshots of earlier themes unchanged.
- [x] 12.5 Docs and indexes: `.ai-context` entries.

Sign-off
- [x] 12.S Exit gate verified and recorded in test-results.md (2026-12-05): build (own chunk) · typecheck · lint · all game-client tests · test:guards · UI check done · doc-impact 0 unresolved · After diagram of W1 matches as far as built

State on exit: Sky High works.

### [x] Phase 13 — Theme: Jungle Fever
Goal:        Jungle Fever is selectable and complete in the game client at desktop and narrow widths, and no id is left pending.
Depends on:  Phase 10
Workflow:    W1

Work
- [x] 13.1 Append `'jungle-fever'` to `HUD_THEME_IDS` and add its registry entry, as 10.1; empty `PENDING_PALETTES` (3.5) and assert it is empty, so the id list, the registry and the palettes are the same set (E9).
- [x] 13.2 Tests: as 10.2 for `jungle-fever`; `PENDING_PALETTES` is empty.
- [x] 13.3 UI check (`theme-jungle-fever-check.mjs`): the same list as 10.3 with the yellow and orange accents on the dark greens; shots `phase-13_jungle-fever-<surface>.png`.
- [x] 13.4 Snapshots of Default and Slate & Amber equal the baseline once more.
- [x] 13.5 Docs and indexes: `.ai-context` entries.

Sign-off
- [x] 13.S Exit gate verified and recorded in test-results.md (2026-12-05): build (own chunk) · typecheck · lint · all game-client tests · test:guards · UI check done · doc-impact 0 unresolved · After diagram of W1 matches

State on exit: all four themes work in the game client.

### [x] Phase 13A — Theme: Dungeon Keep
Goal:        Dungeon Keep is selectable and complete in the game client at desktop and narrow widths.
Depends on:  Phases 2, 3, 4, 8, 9 and the owner-approved palette (A6)
Workflow:    W1

Work
- [x] 13A.1 `hudThemeStore.ts`: append `'dungeon-keep'` to `HUD_THEME_IDS`. `themeRegistry.ts`: entry `dungeon-keep` (label "Dungeon Keep") with `ShellComponent` and `NarrowShellComponent` from `lazyThemedShell` (the Phase 3 file `dungeon-keep.theme.scss`, then `CompactLayoutShell` or `CompactLayoutShellNarrow`), `narrowBreakpoint: 900`, `loadStyles`, `terminal` from the palette; `node scripts/generate-theme-skins.mjs --check` still passes.
- [x] 13A.2 Tests: `themeRegistry.test.ts` resolves `dungeon-keep` at 1440 and 600 to its own shells (E2), `loadStyles` sets the attribute and the terminal colours; `MainContainer.themeDurability.test.tsx` switches to `dungeon-keep` and back with marker content kept; `generate-theme-skins` `--check` passes; the contrast test already covers its palette.
- [x] 13A.3 UI check (script `theme-dungeon-keep-check.mjs`): cold load with the theme saved (no frame in Default colours, E3), a live switch from Default and from Slate & Amber and back with a modal open (TH-05), desktop and 600 px; surfaces: the HUD, menu bar with a submenu, Graphics settings with every control type and an open select (TH-02), the library modal with an overflowing list (TH-01), command input focused with selected text (TH-04), hover, focus and selected rows (TH-03); console and page errors checked; shots `phase-13a_dungeon-keep-<surface>.png`.
- [x] 13A.4 Snapshots of Default and Slate & Amber after the theme exists equal the baseline (E10).
- [x] 13A.5 Docs and indexes: `hudLayout/.ai-context` (Dungeon Keep added), `styles/hud/.ai-context`.

Sign-off
- [x] 13A.S Exit gate verified and recorded in test-results.md (2026-12-05): build (the Dungeon Keep skin is its own chunk, not in `main-*`) · typecheck · lint · all game-client tests · test:guards · UI check done · doc-impact 0 unresolved · After diagram of W1 matches as far as built

State on exit: Dungeon Keep works; any theme of the plan not yet built is not registered.

### [x] Phase 13B — Theme: Level 1
Goal:        Level 1 is selectable and complete in the game client at desktop and narrow widths.
Depends on:  Phases 2, 3, 4, 8, 9 and the owner-approved palette (A6)
Workflow:    W1

Work
- [x] 13B.1 `hudThemeStore.ts`: append `'level-1'` to `HUD_THEME_IDS`. `themeRegistry.ts`: entry `level-1` (label "Level 1") with `ShellComponent` and `NarrowShellComponent` from `lazyThemedShell` (the Phase 3 file `level-1.theme.scss`, then `CompactLayoutShell` or `CompactLayoutShellNarrow`), `narrowBreakpoint: 900`, `loadStyles`, `terminal` from the palette; `node scripts/generate-theme-skins.mjs --check` still passes.
- [x] 13B.2 Tests: `themeRegistry.test.ts` resolves `level-1` at 1440 and 600 to its own shells (E2), `loadStyles` sets the attribute and the terminal colours; `MainContainer.themeDurability.test.tsx` switches to `level-1` and back with marker content kept; `generate-theme-skins` `--check` passes; the contrast test already covers its palette.
- [x] 13B.3 UI check (script `theme-level-1-check.mjs`): cold load with the theme saved (no frame in Default colours, E3), a live switch from Default and from Slate & Amber and back with a modal open (TH-05), desktop and 600 px; surfaces: the HUD, menu bar with a submenu, Graphics settings with every control type and an open select (TH-02), the library modal with an overflowing list (TH-01), command input focused with selected text (TH-04), hover, focus and selected rows (TH-03); console and page errors checked; shots `phase-13b_level-1-<surface>.png`.
- [x] 13B.4 Snapshots of Default and Slate & Amber after the theme exists equal the baseline (E10).
- [x] 13B.5 Docs and indexes: `hudLayout/.ai-context` (Level 1 added), `styles/hud/.ai-context`.

Sign-off
- [x] 13B.S Exit gate verified and recorded in test-results.md (2026-12-05): build (the Level 1 skin is its own chunk, not in `main-*`) · typecheck · lint · all game-client tests · test:guards · UI check done · doc-impact 0 unresolved · After diagram of W1 matches as far as built

State on exit: Level 1 works; any theme of the plan not yet built is not registered.

### [x] Phase 13C — Theme: Level 3
Goal:        Level 3 is selectable and complete in the game client at desktop and narrow widths.
Depends on:  Phases 2, 3, 4, 8, 9 and the owner-approved palette (A6)
Workflow:    W1

Work
- [x] 13C.1 `hudThemeStore.ts`: append `'level-3'` to `HUD_THEME_IDS`. `themeRegistry.ts`: entry `level-3` (label "Level 3") with `ShellComponent` and `NarrowShellComponent` from `lazyThemedShell` (the Phase 3 file `level-3.theme.scss`, then `CompactLayoutShell` or `CompactLayoutShellNarrow`), `narrowBreakpoint: 900`, `loadStyles`, `terminal` from the palette; `node scripts/generate-theme-skins.mjs --check` still passes.
- [x] 13C.2 Tests: `themeRegistry.test.ts` resolves `level-3` at 1440 and 600 to its own shells (E2), `loadStyles` sets the attribute and the terminal colours; `MainContainer.themeDurability.test.tsx` switches to `level-3` and back with marker content kept; `generate-theme-skins` `--check` passes; the contrast test already covers its palette.
- [x] 13C.3 UI check (script `theme-level-3-check.mjs`): cold load with the theme saved (no frame in Default colours, E3), a live switch from Default and from Slate & Amber and back with a modal open (TH-05), desktop and 600 px; surfaces: the HUD, menu bar with a submenu, Graphics settings with every control type and an open select (TH-02), the library modal with an overflowing list (TH-01), command input focused with selected text (TH-04), hover, focus and selected rows (TH-03); console and page errors checked; shots `phase-13c_level-3-<surface>.png`.
- [x] 13C.4 Snapshots of Default and Slate & Amber after the theme exists equal the baseline (E10).
- [x] 13C.5 Docs and indexes: `hudLayout/.ai-context` (Level 3 added), `styles/hud/.ai-context`.

Sign-off
- [x] 13C.S Exit gate verified and recorded in test-results.md (2026-12-05): build (the Level 3 skin is its own chunk, not in `main-*`) · typecheck · lint · all game-client tests · test:guards · UI check done · doc-impact 0 unresolved · After diagram of W1 matches as far as built

State on exit: Level 3 works; any theme of the plan not yet built is not registered.

### [x] Phase 13D — Theme: Overworld
Goal:        Overworld is selectable and complete in the game client at desktop and narrow widths.
Depends on:  Phases 2, 3, 4, 8, 9 and the owner-approved palette (A6)
Workflow:    W1

Work
- [x] 13D.1 `hudThemeStore.ts`: append `'overworld'` to `HUD_THEME_IDS`. `themeRegistry.ts`: entry `overworld` (label "Overworld") with `ShellComponent` and `NarrowShellComponent` from `lazyThemedShell` (the Phase 3 file `overworld.theme.scss`, then `CompactLayoutShell` or `CompactLayoutShellNarrow`), `narrowBreakpoint: 900`, `loadStyles`, `terminal` from the palette; `node scripts/generate-theme-skins.mjs --check` still passes.
- [x] 13D.2 Tests: `themeRegistry.test.ts` resolves `overworld` at 1440 and 600 to its own shells (E2), `loadStyles` sets the attribute and the terminal colours; `MainContainer.themeDurability.test.tsx` switches to `overworld` and back with marker content kept; `generate-theme-skins` `--check` passes; the contrast test already covers its palette.
- [x] 13D.3 UI check (script `theme-overworld-check.mjs`): cold load with the theme saved (no frame in Default colours, E3), a live switch from Default and from Slate & Amber and back with a modal open (TH-05), desktop and 600 px; surfaces: the HUD, menu bar with a submenu, Graphics settings with every control type and an open select (TH-02), the library modal with an overflowing list (TH-01), command input focused with selected text (TH-04), hover, focus and selected rows (TH-03, TH-08 on a light theme); console and page errors checked; shots `phase-13d_overworld-<surface>.png`.
- [x] 13D.4 Snapshots of Default and Slate & Amber after the theme exists equal the baseline (E10).
- [x] 13D.5 Docs and indexes: `hudLayout/.ai-context` (Overworld added), `styles/hud/.ai-context`.

Sign-off
- [x] 13D.S Exit gate verified and recorded in test-results.md (2026-12-05): build (the Overworld skin is its own chunk, not in `main-*`) · typecheck · lint · all game-client tests · test:guards · UI check done · doc-impact 0 unresolved · After diagram of W1 matches as far as built

State on exit: Overworld works; any theme of the plan not yet built is not registered.

### [x] Phase 13E — Theme: Death Mountain
Goal:        Death Mountain is selectable and complete in the game client at desktop and narrow widths.
Depends on:  Phases 2, 3, 4, 8, 9 and the owner-approved palette (A6)
Workflow:    W1

Work
- [x] 13E.1 `hudThemeStore.ts`: append `'death-mountain'` to `HUD_THEME_IDS`. `themeRegistry.ts`: entry `death-mountain` (label "Death Mountain") with `ShellComponent` and `NarrowShellComponent` from `lazyThemedShell` (the Phase 3 file `death-mountain.theme.scss`, then `CompactLayoutShell` or `CompactLayoutShellNarrow`), `narrowBreakpoint: 900`, `loadStyles`, `terminal` from the palette; `node scripts/generate-theme-skins.mjs --check` still passes.
- [x] 13E.2 Tests: `themeRegistry.test.ts` resolves `death-mountain` at 1440 and 600 to its own shells (E2), `loadStyles` sets the attribute and the terminal colours; `MainContainer.themeDurability.test.tsx` switches to `death-mountain` and back with marker content kept; `generate-theme-skins` `--check` passes; the contrast test already covers its palette.
- [x] 13E.3 UI check (script `theme-death-mountain-check.mjs`): cold load with the theme saved (no frame in Default colours, E3), a live switch from Default and from Slate & Amber and back with a modal open (TH-05), desktop and 600 px; surfaces: the HUD, menu bar with a submenu, Graphics settings with every control type and an open select (TH-02), the library modal with an overflowing list (TH-01), command input focused with selected text (TH-04), hover, focus and selected rows (TH-03); console and page errors checked; shots `phase-13e_death-mountain-<surface>.png`.
- [x] 13E.4 Snapshots of Default and Slate & Amber after the theme exists equal the baseline (E10).
- [x] 13E.5 Docs and indexes: `hudLayout/.ai-context` (Death Mountain added), `styles/hud/.ai-context`.

Sign-off
- [x] 13E.S Exit gate verified and recorded in test-results.md (2026-12-05): build (the Death Mountain skin is its own chunk, not in `main-*`) · typecheck · lint · all game-client tests · test:guards · UI check done · doc-impact 0 unresolved · After diagram of W1 matches as far as built

State on exit: Death Mountain works; any theme of the plan not yet built is not registered.

### [x] Phase 13F — Theme: Lilac Dusk
Goal:        Lilac Dusk is selectable and complete in the game client at desktop and narrow widths.
Depends on:  Phases 2, 3, 4, 8, 9 and the owner-approved palette (A6)
Workflow:    W1

Work
- [x] 13F.1 `hudThemeStore.ts`: append `'lilac-dusk'` to `HUD_THEME_IDS`. `themeRegistry.ts`: entry `lilac-dusk` (label "Lilac Dusk") with `ShellComponent` and `NarrowShellComponent` from `lazyThemedShell` (the Phase 3 file `lilac-dusk.theme.scss`, then `CompactLayoutShell` or `CompactLayoutShellNarrow`), `narrowBreakpoint: 900`, `loadStyles`, `terminal` from the palette; `node scripts/generate-theme-skins.mjs --check` still passes.
- [x] 13F.2 Tests: `themeRegistry.test.ts` resolves `lilac-dusk` at 1440 and 600 to its own shells (E2), `loadStyles` sets the attribute and the terminal colours; `MainContainer.themeDurability.test.tsx` switches to `lilac-dusk` and back with marker content kept; `generate-theme-skins` `--check` passes; the contrast test already covers its palette.
- [x] 13F.3 UI check (script `theme-lilac-dusk-check.mjs`): cold load with the theme saved (no frame in Default colours, E3), a live switch from Default and from Slate & Amber and back with a modal open (TH-05), desktop and 600 px; surfaces: the HUD, menu bar with a submenu, Graphics settings with every control type and an open select (TH-02), the library modal with an overflowing list (TH-01), command input focused with selected text (TH-04), hover, focus and selected rows (TH-03, TH-08 on a light theme); console and page errors checked; shots `phase-13f_lilac-dusk-<surface>.png`.
- [x] 13F.4 Snapshots of Default and Slate & Amber after the theme exists equal the baseline (E10).
- [x] 13F.5 Docs and indexes: `hudLayout/.ai-context` (Lilac Dusk added), `styles/hud/.ai-context`.

Sign-off
- [x] 13F.S Exit gate verified and recorded in test-results.md (2026-12-05): build (the Lilac Dusk skin is its own chunk, not in `main-*`) · typecheck · lint · all game-client tests · test:guards · UI check done · doc-impact 0 unresolved · After diagram of W1 matches as far as built

State on exit: Lilac Dusk works; any theme of the plan not yet built is not registered.

### [x] Phase 14 — Game client: documentation, hint and final checks
Goal:        The game client side is documented for developers and players, and every check for it runs once more together.
Depends on:  Phases 10-13
Workflow:    W1, W2, W3, W4

Work
- [x] 14.1 `docs/themes/README.md`, `creating-a-theme.md`, `gotchas.md`: the picker statement is now true and says where the id list lives; the palette file, tokens and generator are described; the terminal option; new gotchas (the `--sa-ui-` prefix reason, TH-06 to TH-08; xterm `options.theme` at runtime; the lazy loader that awaits the skin). The After diagrams of W1 to W4 move into `docs/themes/tokens-and-palettes.md` (new).
- [x] 14.2 `docs/themes/creating-a-theme.md` addendum prompt updated for the data-driven way (add a palette, run the generator, add a registry entry).
- [x] 14.3 `docs/game/themes.md` (new, end-user): what the five themes look like, where to pick (Settings, Layout), that it applies at once, that Default and Slate & Amber are unchanged. `GraphicsSettingsModal.tsx:302` hint text (and a `HelpInfoButton`, the existing component, if the owner wants more than one line) explains it in the app; the wording is shown to the owner first (public-page wording rule).
- [x] 14.4 Other documents the doc-impact check named: `docs/game-client.md` and `docs/superpowers/plans|specs/2026-09-14-custom-hud-layout*.md` (historical, recorded "checked, still accurate"), `docs/copilot/client.md`, `docs/game/contribute.md`, `plugin-config.md`, `simulacrum-admin.md`, `user-account.md`, `docs/shattered-maps/locating.md`, `surfaces.md` (each named only for `MainContainer.tsx`, which this work does not change: recorded "checked, still accurate: MainContainer.tsx unchanged"), `.ai-code-review/...` (unrelated change: that review).
- [x] 14.5 Index files: all seven folders the doc-impact check named have their `.ai-context` or `.annotated` updated (components, hudLayout, hooks, pages, styles, styles/hud, scripts).
- [x] 14.6 Full run: game-client tests with coverage, `tsc`, `pnpm lint`, build with the chunk list recorded, `pnpm run test:guards`, `node scripts/generate-theme-skins.mjs --check`, `node scripts/verify-scss-tokens.mjs`, snapshot comparison for Default and Slate & Amber at both widths.
- [x] 14.7 Final UI check: showcase shots with `saveShowcase`: `showcase_01_theme-picker.png` (Settings, Layout with all six options), `showcase_02_level-9.png`, `showcase_03_powder-punch.png`, `showcase_04_sky-high.png`, `showcase_05_jungle-fever.png` (each with the HUD, an open modal and the menu bar), `showcase_06_narrow-<theme>.png` (one narrow shot of any new theme), copied to `screenshots/showcase/`.

Sign-off
- [x] 14.S Exit gate verified and recorded in test-results.md (2026-12-05): build · typecheck · lint · all game-client tests · coverage · doc-impact 0 unresolved · UI check and showcase done · After diagrams W1 to W4 are in the developer doc and match the built behaviour

State on exit: the game client is complete; mobile has not started.

### [x] Phase 15 — Mobile: theme foundation and picker
Goal:        The phone app stores a theme choice safely, shares the palette file with the game client, and can switch a first set of surfaces live; every screen still looks as today under the default choice.
Depends on:  Phase 14 (game client first, per the owner's standing rule)
Workflow:    W4, W5

Work
- [x] 15.1 `scripts/check-theme-palette-parity.mjs` (new, ShatteredArchive), shaped like `check-locator-parity.mjs:11-70`: copies `themePalettes.json` to `dsl-client/features/theme/theme-palettes.json`, compares byte for byte (line endings not compared), `--write`, and says "nothing to check" when the phone repo is absent. Root script `check:theme-parity`, test in `test:guards`.
- [x] 15.2 Mobile `features/theme/theme-palettes.json` (the copy) and `theme-types.ts`; `theme-storage.ts` with the load / get / save / subscribe shape of `features/hud/hud-settings-storage.ts:1-62`, key `theme:id`: reads fail safe to `default`; a save before the load has succeeded is refused with a notice; a failed load is retried and is not an empty store; saves apply in order (PORT-02, E-M1).
- [x] 15.3 `features/theme/theme-provider.tsx` and `use-app-theme.ts`: palette for the chosen id (the `default` id keeps today's dark colours exactly), a React Navigation theme derived from it for `app/_layout.tsx:88`, status bar style for `:96`; `make-styles.ts` helper that builds `StyleSheet` objects from a palette and memoises by palette id (E-M3).
- [x] 15.4 (amended: see A22) `app/(tabs)/settings.tsx` near `:95-98` and `:313`: a "Theme" section with the picker (the six ids); `hooks/useThemeColor.ts` and `constants/Colors.ts:9-26` read the active palette.
- [x] 15.5 `app/(tabs)/_layout.tsx:148,257-299`: tab bar colours from the palette.
- [x] 15.6 Tests (`__tests__/theme-storage-test.ts`, `theme-provider-test.tsx`, `check-theme-palette-parity.test.mjs`): default id; each id round-trips; corrupt id reads `default`; delayed load then save is refused; failing read is retried and writes nothing; two quick saves keep the last; subscribers notified once per change; a mounted screen using `makeStyles` changes colour when the choice changes; parity script detects a changed copy.
- [x] 15.7 UI check (emulator, dev stack, via `session.mjs`): the origins are printed and checked before sign-in (TESTENV-01); the Settings tab with the Theme section, switch to Level 9 and see the tab bar and settings screen change, then back to Default; shots `phase-15_theme-picker-<theme>.png`; the physical phone is never touched.
- [x] 15.8 Docs and indexes: mobile `features/theme/.ai-context` (new folder; the mobile repo keeps `.ai-context` files, `dsl-client/.ai-context` among them); `docs/features/themes.md` is written in Phase 21.

Sign-off
- [x] 15.S (2026-12-05) Exit gate verified and recorded in test-results.md: mobile tests · lint · `tsc --noEmit` · `check-theme-palette-parity` OK · ShatteredArchive `test:guards` · UI check done · doc-impact 0 unresolved · After diagrams of W4 and W5 match as far as built

State on exit: the picker exists and works for the tab bar, settings and navigation chrome; other screens still use their literals and look as before under any choice (listed as not yet themed).

### [x] Phase 16 — Mobile: play screen and HUD
Goal:        The screen used during play follows the chosen theme.
Depends on:  Phase 15
Workflow:    W5

Work
- [x] 16.1 (amended: see A23) Convert to `makeStyles(palette)`: `components/PlayContainer.tsx` (30 literals), `Compass.tsx` (15), `AnsiViewer.tsx` (12, the terminal colours come from the palette's `terminal` block; ANSI colours untouched), `ConnectModal.tsx` (32), `AccountSection.tsx` (14), `BuildInfoSection.tsx` (5), `EmergencyStopKeyRow.tsx` (7), `AnsiLine.tsx` (1), and in `components/hud/`: `FloatingVitals` (9), `FloatingSpeechStop` (9), `EquipmentHotbar` (9), `VitalsBar` (8), `EmergencyStopBar` (6), `EdgeDock` (6), `DockFlyout` (6), `InputRestoreButton` (5), `CraftingPanel` (5), `PanelModeChips` (4), `TickTimer` (2), `FloatingPanel` (2), `AffectsBar` (1).
- [x] 16.2 (amended: see A23, the mechanical --verify replaces the per-file test) Under the default choice the converted styles equal today's: a test per converted file renders it with the default palette and compares the style object to the pre-change literals recorded in the test (fixture copied from the old values).
- [x] 16.3 Tests: the existing `components/__tests__/*` for these files stay green; add a switch test for `PlayContainer` and `EquipmentHotbar` with the screen mounted (E-M3).
- [x] 16.4 UI check (emulator): connect to the local Simulacrum only (host and port replaced and read back before Connect, TESTENV-03); the play screen under Default and Level 9 and Jungle Fever in portrait and landscape where the emulator can produce it (TESTENV-04); shots `phase-16_play-<theme>.png`; no character name is in a shot (E12).
- [x] 16.5 Docs and indexes: `components/.ai-context`, `components/hud/.ai-context`.

Sign-off
- [x] 16.S (2026-12-05) Exit gate verified and recorded in test-results.md: mobile tests · lint · `tsc` · UI check done · doc-impact 0 unresolved · After diagram of W5 matches as far as built

State on exit: the play screen and HUD are themed; the screens of Phases 17 to 20 are not.

### [x] Phase 17 — Mobile: chat
Goal:        All chat surfaces follow the chosen theme, including channel colours that sit on theme surfaces.
Depends on:  Phase 15
Workflow:    W5

Work
- [x] 17.1 (amended: see A24) Convert: `components/chat/DestinationPicker.tsx` (27), `ChatComposer.tsx` (24), `ChatSettingsSheet.tsx` (20), `LanguageSelector.tsx` (19), `ChannelListSheet.tsx` (13), `ChannelSidebar.tsx` (7), `ChannelActionsSheet.tsx` (7), `ChannelTabStrip.tsx` (5), `ChatRow.tsx` (4), `app/(tabs)/chat.tsx` (11). `features/chat/chat-channels.ts` (10), `chat-channel-colors.ts` (1) and `chat-language.ts` (1) hold per-channel data colours: classified (channel identity colours stay; their label text colour on a themed surface is checked for contrast) and recorded.
- [x] 17.2 Tests: existing chat tests (`ChannelSidebar-test`, `ChatScreen-test` and the others in `components/__tests__`) stay green; default-palette equality tests as 16.2; one switch test for `ChatComposer`.
- [x] 17.3 (partly TESTENV-04: no tab, sidebar entry or message row without a game character; owner of the gap: the owner's live check, the contrast of the tab label is proven by ChannelTabStrip-test) UI check (emulator): the chat tab under Default, Level 9, Powder Punch, Sky High, with a channel list and the keyboard open (TESTENV-04: if the emulator cannot show it, record it as not run with an owner); shots `phase-17_chat-<theme>.png`.
- [x] 17.4 Docs and indexes: `.ai-context` of `components/chat/` and `features/chat/` where the folder has one.

Sign-off
- [x] 17.S Exit gate verified and recorded in test-results.md (2026-12-05): mobile tests · lint · `tsc` · UI check done · doc-impact 0 unresolved · After diagram of W5 matches as far as built

State on exit: chat is themed.

### [x] Phase 18 — Mobile: settings and autopilot
Goal:        The rest of the settings screen and the autopilot screens follow the chosen theme.
Depends on:  Phase 15
Workflow:    W5

Work
- [x] 18.1 (amended: see A25) Convert: `app/(tabs)/settings.tsx` (32, the part not done in Phase 15), `app/autopilot.tsx` (5), `components/autoleveling/ui.tsx` (17), `AutopilotPlayControl.tsx` (10), `TargetsSection`, `RouteSection`, `AutopilotHelp`, `AreaSection` (2 each), `CombatSection`, `AutopilotSettingsCard` (1 each), `components/hud/ScreenLayoutSettings.tsx` (10).
- [x] 18.2 Tests: existing autoleveling and settings tests stay green; default-palette equality tests; one switch test for `ui.tsx` shared controls.
- [x] 18.3 (the running states of the Autopilot need a connected character: TESTENV-04, the owner's live check) UI check (emulator): the settings tab scrolled through every section, and the autopilot screen, under Default and two new themes; shots `phase-18_settings-<theme>.png`, `phase-18_autopilot-<theme>.png`.
- [x] 18.4 Docs and indexes: `.ai-context` of `components/autoleveling/` where the folder has one.

Sign-off
- [x] 18.S Exit gate verified and recorded in test-results.md (2026-12-05): mobile tests · lint · `tsc` · UI check done · doc-impact 0 unresolved · After diagram of W5 matches as far as built

State on exit: settings and autopilot are themed.

### [x] Phase 19 — Mobile: scripts, walkable areas and the world map
Goal:        The script editor, plugin cards, walkable areas, area import and the world map (including its WebView) follow the chosen theme.
Depends on:  Phase 15
Workflow:    W5

Work
- [x] 19.1 Convert: `components/scripts/ScriptEditorModal.tsx` (38), `PluginCard.tsx` (28), `UserScriptsSection.tsx` (23), `GlobalScriptsModal.tsx` (16), `ScriptsScreen.tsx` (8), `components/walkable-areas/WalkableAreaCard.tsx` (12), `app/area-import.tsx` (19), `components/world-map/WorldMapScreen.tsx` (28), `RoomSearch.tsx` (11), `FogPanel.tsx` (7).
- [x] 19.2 (amended: see A26) `features/world-map/html.ts` (22 literals in the HTML given to the WebView): built from the palette by a function that takes the palette and returns the HTML; a theme change reloads the WebView content with the new HTML (E-M2). The existing `features/world-map/__tests__/html-test.ts` is extended: the default palette gives the same HTML as today, and another palette changes only colour values.
- [x] 19.3 Tests: existing scripts and world-map tests stay green; default-palette equality tests; the HTML test above.
- [x] 19.4 UI check (emulator): scripts tab, the script editor, a plugin card, the world map with a visible map under Default and two new themes; shots `phase-19_scripts-<theme>.png`, `phase-19_world-map-<theme>.png`.
- [x] 19.5 Docs and indexes: `.ai-context` of `features/world-map/` and `components/scripts/` where the folder has one.

Sign-off
- [x] 19.S Exit gate verified and recorded in test-results.md (2026-12-05): mobile tests · lint · `tsc` · UI check done · doc-impact 0 unresolved · After diagram of W5 matches as far as built

State on exit: these screens are themed.

### [x] Phase 20 — Mobile: book editor, organisations, home and remaining tabs
Goal:        Every remaining screen follows the chosen theme and no screen is left with a fixed colour that fights it.
Depends on:  Phase 15
Workflow:    W5

Work
- [x] 20.1 Convert: `components/book-editor/BookEditorScreen.tsx` (122), `EditorToolbar.tsx` (27), `EditorSidebar.tsx` (11), `SidebarItem.tsx` (10), `EditorArea.tsx` (7), `SidebarList.tsx` (6), `EditorFooter.tsx` (6); `components/organizations/OrganizationsScreen.tsx` (41); `components/homepage/HomeGrid.tsx` and `HomeCard.tsx` (4 each); `app/(tabs)/explore.tsx` (17), `directions.tsx` (6), `reference.tsx` (4), `more.tsx` (1), `app/auth-callback.tsx` (2); `components/ThemedText.tsx` (1).
- [x] 20.2 (amended: see A27) `features/book-editor/dsl-renderer.ts` (21 literals) renders book text in DSL colours: classified as data colours (left) except its page background and default text colour, which come from the palette; recorded.
- [x] 20.3 A search of `app`, `components`, `features`, `constants`, `hooks` for six-digit hex literals outside `__tests__` lists what remains and why (data colours, third-party views); the list is in `test-results.md`.
- [x] 20.4 Tests: existing tests stay green; default-palette equality tests; a switch test for `BookEditorScreen`.
- [x] 20.5 UI check (emulator): the book editor, organisations, home, explore, reference and directions tabs under Default and Sky High; shots `phase-20_<screen>-<theme>.png`.
- [x] 20.6 Docs and indexes: `.ai-context` of `components/book-editor/` and `components/organizations/` where the folder has one.

Sign-off
- [x] 20.S Exit gate verified and recorded in test-results.md (2026-12-05): mobile tests · lint · `tsc` · UI check done · doc-impact 0 unresolved · After diagram of W5 matches as far as built

State on exit: the whole phone app follows the choice; the only fixed colours are the recorded data colours and native chrome.

### [x] Phase 21 — Mobile: documentation and final checks
Goal:        The mobile side is documented, and every check for the whole work runs together.
Depends on:  Phases 15-20
Workflow:    W4, W5

Work
- [x] 21.1 `shatteredarchive-mobile/docs/features/themes.md` (new): how the theme store, provider and `makeStyles` work, how to add a screen, the parity copy and the command to refresh it, the native-chrome limit (E-M2, E-M4); the end-user part (where to pick, what each theme is). The Settings hint text is shown to the owner first.
- [x] 21.2 `docs/themes/tokens-and-palettes.md` (game client repo) gains the mobile section and the After diagrams of W4 and W5.
- [x] 21.3 Final runs: mobile tests with coverage, lint, `tsc`; ShatteredArchive `check-theme-palette-parity` and `test:guards`; the game-client full run of Phase 14.6 repeated.
- [x] 21.4 (amended: see A28) Final UI check on the emulator through `session.mjs ... down --reset`; showcase shots `showcase_07_mobile-picker.png`, `showcase_08_mobile-play-level-9.png`, `showcase_09_mobile-chat-powder-punch.png`, `showcase_10_mobile-settings-sky-high.png`, `showcase_11_mobile-jungle-fever.png`, copied to `screenshots/showcase/` (a play shot holds no character name).
- [x] 21.5 `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved for the whole work; each finding is updated or recorded.

Sign-off
- [x] 21.S Exit gate verified and recorded in test-results.md (2026-12-05): mobile tests · coverage · lint · `tsc` · parity check · game-client full run · doc-impact 0 unresolved · UI check and showcase done · After diagrams W4 and W5 are in the developer docs and match

State on exit: the work is complete in both apps.

### [x] Phase 22 — Custom themes: data model, validation, runtime skin and JSON format
Goal:        a custom theme exists as validated data, is stored on the device, and can be applied to the game client at run time, with no editor yet.
Depends on:  Phases 2, 3, 4 and 14 (built-in themes, generic registry, terminal colours)
Workflow:    W1 (a custom id resolves like a built-in id), W6

Work
- [x] 22.1 `apps/game-client/src/features/hudLayout/customThemeTypes.ts` (new): `CustomTheme = { id: 'custom-<uuid>', name, palette: ThemePalette, updatedAt }`, the export document `{ format: 'shattered-archive-themes', version: 1, themes: CustomTheme[] }`, the caps (name 40 characters, 30 themes, a document under 256 KiB) as named constants. Ids carry the `custom-` prefix so they never clash with a built-in id (E9).
- [x] 22.2 `themePalettes.ts:~20`: export `validatePalette` (already exported) and add `parseCustomThemeDocument(text)`: `JSON.parse` in a try, then a field-by-field copy of only the known keys into a fresh object (nothing from the input object is spread; `__proto__`, `constructor` and extra keys are dropped), every colour through the strict #rrggbb, rgba and triplet patterns, the name as plain text; returns `{ themes, rejected: [{ index, reason }] }` so one bad theme does not lose the rest (E13, E14).
- [x] 22.3 `customThemeStore.ts` (new, shape of `hudThemeStore.ts`): load, list, upsert, remove, subscribe over one localStorage key; a save before the first load is refused (PORT-02 shape); a corrupt or oversize stored value reads as an empty list and the corrupt text is kept under a `.broken` key, never overwritten silently (E15, SETTINGS-06); `updatedAt` set on every upsert.
- [x] 22.4 `hudThemeStore.ts` and `themeRegistry.ts`: `isKnownThemeId` accepts a `custom-` id that exists in the custom store; `resolveActiveTheme` maps any custom id to the shared compact shells with the generic custom skin; a stored custom id whose theme was deleted falls back to `default` and the picker shows `Default` (E1, E16).
- [x] 22.5 `customThemeSkin.ts` (new): `applyCustomTheme(palette)` writes one `<style id="sa-custom-theme">` with `:root[data-hud-theme='custom'] { --sa-ui-<token>: <value>; ... }` plus the HUD names and `--sa-terminal-bg`, text built only from validated values, and the terminal colours go through the Phase 4 `terminal` path; the style element is replaced, not appended, on every change, and removed when another theme becomes active (E17). The attribute value is the single word `custom` so no skin selector depends on the id.
- [x] 22.6 Tests: `customThemeTypes` caps; `parseCustomThemeDocument`: valid document, wrong `format`, a newer `version` (refused with a clear reason), bad JSON, a theme with a malformed colour (rejected, siblings kept), a `__proto__` key, a name with markup (kept as text), 31 themes (refused), an oversize document (E13, E14, CLOUDSYNC-04); `customThemeStore`: save-before-load refused, corrupt value kept under `.broken`, subscribe and unsubscribe; registry: a custom id resolves at 1440 and 600, a deleted custom id resolves to `default`; `customThemeSkin`: the style text contains every token once, replaces on a second call, is removed on switch-away, and contains no value outside the validated patterns.
- [x] 22.7 Docs and indexes: `hudLayout/.annotated` entries for the four new files, `.ai-context` sentence on the `custom-` id rule and the single attribute value; the format is documented in Phase 27.

Sign-off
- [x] 22.S Exit gate verified and recorded in test-results.md (2026-12-05): build · typecheck · lint · all game-client tests · coverage of the new files · test:guards · doc-impact 0 unresolved · After diagram of W6 (stored and applied) matches as far as built

State on exit: custom themes can be stored and applied from code or the console; there is no menu entry, no editor, no sync.

### [x] Phase 23 — Theme creator window and editor
Goal:        a user can open the creator from the menu bar, make, rename, duplicate and delete custom themes, edit every token, and see the theme applied.
Depends on:  Phase 22
Workflow:    W6

Work
- [x] 23.1 `apps/game-client/src/components/MainMenuBar.tsx:~125-133` (the Graphics…, Audio… and Accessibility… entries under Game → Settings): a new entry `Theme Creator…` beside them; `useThemeCreator.ts` (new, the shape of the other modal hooks) owns the open state.
- [x] 23.2 `components/ThemeCreatorModal.tsx` and `styles/ThemeCreator.module.scss` (new): a window using `useWindowLayer` and `useResizableModal`/`ResizeGrip` (every modal does, see `docs/game/` window-stack notes); a theme list (rows keyed by theme id, never by name, SETTINGS-09) with New (starts as a copy of the active built-in or any built-in the user picks), Duplicate, Rename, Delete (with a confirm) and an Apply button; the active theme is marked; colours of the window itself use `var(--sa-ui-<token>, <literal>)` like every other modal.
- [x] 23.3 `components/themeCreator/TokenEditor.tsx` (new): the tokens grouped as Surfaces, Text, Borders, Accents and states, HUD, Terminal (the grouping comes from `themeTokens.json` roles); a colour input and a hex field per token, the hex field accepting only #rrggbb and showing the last valid value on a bad entry; the rgb tokens are derived from a colour input and stored as triplets; the scheme token is a light/dark toggle; Reset token and Reset theme to the starting copy; edits are applied live to the page (Phase 22 skin) so the real client is the proof, and an Undo/Redo pair holds the last 50 edits (E18). Rows keep their position while a value is typed (SETTINGS-08).
- [x] 23.4 `components/themeCreator/ContrastHints.tsx` (new): the Phase 2 contrast rules (extracted from `themePalettes.test.ts` into `themeContrast.ts`, one source for the test and the UI) shown as warnings next to the offending token with the ratio; warnings never block saving (the user decides).
- [x] 23.5 Tests: `ThemeCreatorModal` opens from the menu entry, creates a theme from a built-in, renames (a 41-character name is cut, an empty name keeps the old one), duplicates, deletes with confirm, applies and the `data-hud-theme` attribute and tokens change; `TokenEditor`: a valid hex updates the store and the page, an invalid hex keeps the last valid value, an rgb token round-trips, the scheme toggle changes `color-scheme`, Reset token and Reset theme, Undo and Redo depth (E18); `themeContrast` ratios equal the values the palette test used; window stack: the creator is above lower windows and Escape closes it first (gotcha from `docs/game/` window notes); no console errors.
- [x] 23.6 UI check (script `theme-creator-check.mjs`): open from Game → Settings, create from Level 9, edit a surface and an accent, undo, apply, reload (the theme persists, E3), switch away and back, at 1440 and 600 px; the modal itself under a dark and a light theme (TH-01 overflowing theme list, TH-02 open select for the start-from list, TH-04 focused hex field with selected text, TH-05 live switch with the window open, TH-08); shots `phase-23_creator-<state>.png`.
- [x] 23.7 Docs and indexes: `components/.annotated` and `.ai-context` entries; `hooks/.annotated`; `styles/.ai-context`.

Sign-off
- [x] 23.S Exit gate verified and recorded in test-results.md (2026-12-05): build · typecheck · lint · all game-client tests · coverage of the new files · UI check done · doc-impact 0 unresolved · After diagram of W6 matches as far as built

State on exit: the creator works locally; no previews, import/export or sync yet.

### [x] Phase 24 — Previewers: web and phone
Goal:        while editing, the user sees what the theme looks like in the game client and in the phone app, before applying it.
Depends on:  Phase 23, and the mobile theme mapping of Phases 15 to 20 (the phone preview mirrors what the phone app does with a palette)
Workflow:    W6

Work
- [x] 24.1 `components/themeCreator/WebPreview.tsx` (new): a framed miniature of the game client rendered inside a wrapper element that carries the draft tokens as inline custom properties (the tokens are inherited CSS variables, so only the wrapper changes and the real page keeps the active theme): the compact shell layout with a menu bar and an open submenu, the HUD panels with vitals and a room, a terminal with sample lines in the terminal colours, a modal with the common control types (button, input, select, checkbox, list row, table row, scrollbar) and the four states (accent, ok, warning, danger); real shared components are used where they take no live game data, and a small fixed fixture otherwise (no game connection needed).
- [x] 24.2 `components/themeCreator/PhonePreview.tsx` (new): a phone-shaped frame (portrait, 390 px wide, a rounded body with a status bar) showing the phone app's screens as the app draws them from a palette: the play screen with the HUD strip and terminal, the chat tab, the settings list, a modal sheet; a screen switcher (Play, Chat, Settings, Sheet); colours come from `paletteToMobileRoles(palette)`, the one mapping from palette tokens to the phone app's colour roles, kept in `themeMobileRoles.json` and copied to the phone repo with the palette file (checked by the parity script) so the preview and the app cannot disagree (E19, PORT-04); the status bar icons follow the scheme.
- [x] 24.3 `ThemeCreatorModal.tsx`: a Preview pane beside the editor with a Web | Phone | Both switch, a light/dark note for the scheme in force, and a Compare-with control (preview the draft beside any built-in or the active theme); the pane updates on every edit without applying the theme to the page; Apply stays a separate button.
- [x] 24.4 Tests: `WebPreview`: the wrapper carries the draft tokens and the page root does not; a changed token changes the wrapper's computed colours; the terminal sample uses the terminal colours; the document element keeps its `data-hud-theme`; `PhonePreview`: each screen renders from a palette, `paletteToMobileRoles` returns every role for all ten built-in palettes, an unknown token in the mapping fails the test (E19), the screen switcher changes the screen; Compare-with shows two panes; the preview never calls the store's apply (E20, observable: the page attribute is unchanged while editing).
- [x] 24.5 UI check (script `theme-creator-preview-check.mjs`): edit while Both is shown at 1440 px and at 900 px (the editor and previews stack), toggle Compare-with a built-in, switch each phone screen; shots `phase-24_preview-<state>.png`; the preview of a built-in theme in the creator is compared by eye with the real phone emulator capture of the same theme from Phase 19 (the owner's decision from A9: both previewers must be trustworthy).
- [x] 24.6 Docs and indexes: `components/themeCreator/.annotated` (new folder index, only the context the code cannot tell: the wrapper-scoped variables and why, the mobile mapping file as the single source).

Sign-off
- [x] 24.S Exit gate verified and recorded in test-results.md (2026-12-05): build · typecheck · lint · all game-client tests · coverage of the new files · UI check done · doc-impact 0 unresolved

State on exit: the creator shows live web and phone previews; export, import and sync are not there yet.

### [x] Phase 25 — Import, export and web sync (game client and C# service)
Goal:        a user can export their themes to a JSON file, import a file or pasted JSON, and sync custom themes through their account.
Depends on:  Phases 22 to 24
Workflow:    W6

Work
- [x] 25.1 `components/themeCreator/ThemeTransfer.tsx` (new): Export selected or all (a file download named `shattered-archive-themes.json` and a Copy button), Import from a file picker or pasted text; the Phase 22 parser's `rejected` list is shown by index and reason; an imported theme whose id already exists is merged by newest `updatedAt` (last-writer-wins, shown to the user before it is applied) and an id clash with different content keeps both by giving the import a fresh id and `(imported)` after the name (E21); a document over the caps is refused with the cap named.
- [x] 25.2 `apps/game-client/src/features/auth/cloudSync.ts:~89-99` (the autoleveling pair is the shape to copy): `loadCustomThemes` and `saveCustomThemes` against `/api/user-content/themes`, with `CUSTOM_THEMES_MAX = 30` checked before any upload so a refusal changes nothing in the cloud (CLOUDSYNC-01); `hooks/useAccountModal.ts:~113, ~183, ~242`: the Save to cloud and Load from cloud buttons carry the themes with the other content, load merges with the Phase 25.1 rule and never deletes a local theme the cloud lacks (CLOUDSYNC-02: a device that never loaded does not overwrite: the save is refused until a load has happened in this session, or the user confirms).
- [x] 25.3 C# (sibling repo `C:/Projects/DSL`, `Server/Server.Web.Public/Controllers/UserContentController.cs:~175-215`, copy of the autoleveling block): `GET/PUT/DELETE api/user-content/themes`; `MaxCustomThemes = 30`; `CustomThemeRecords.TryValidate` (new, beside `AutolevelUserRecords`) validates each item: an object with `id` matching `custom-<uuid>`, a name of at most 40 characters, a palette with every token as the same strict patterns, a numeric `updatedAt`, and rejects unknown fields (a strict reader, CLOUDSYNC-04: the client sends only the fields it knows; the plan names this the compatibility rule for future token additions: a new token is optional on read and defaults from the built-in it started from); `Constants.TABLE_CUSTOM_THEMES`, `CustomThemesModel` beside `AutolevelUserDataModel.cs`; C# tests beside the existing controller tests.
- [x] 25.4 API check, local service, local test account only (never production): `PUT /api/user-content/themes` with one valid theme answers 200 `{ count: 1 }`; the same with a malformed colour answers 400 naming the item; 31 themes answers 400; no session answers 401; `GET` returns the stored array; `DELETE` answers 204; run through the real Save and Load buttons as well, token never printed. C# changes are deployed with `Server/deploy-local.ps1` by this skill before the live check (owner rule: production deploys are the owner's).
- [x] 25.5 Tests: `ThemeTransfer`: export text equals the parser round trip, a file with one bad theme imports the rest and lists the bad one, a newer `version` is refused, an id clash keeps both, the cap is refused, a paste with BOM and CRLF imports (E13, E21); `cloudSync.themes.test.ts`: URLs, 401 clears the token and returns `unauthenticated`, the 30 cap refuses before any request (E22), a save before a load is refused (CLOUDSYNC-02); `useAccountModal` carries themes on Save and merges on Load; C# tests: valid, each invalid field, cap, unknown field, empty collection.
- [x] 25.6 UI check (script `theme-creator-transfer-check.mjs`): export, delete locally, import the file, see the theme return; import a file with one bad theme; sign in with the local test account, save to the cloud, clear local data, load from the cloud (E22 observable); shots `phase-25_transfer-<state>.png`.
- [x] 25.7 Docs and indexes: `features/auth/.annotated`; DSL repo `Server.Web.Public/Controllers` index if one exists.

Sign-off
- [x] 25.S Exit gate verified and recorded in test-results.md (2026-12-05): game-client build · typecheck · lint · all tests · C# build and tests · API check done (request, status, body shape) · UI check done · doc-impact 0 unresolved

State on exit: the game client creates, previews, exports, imports and syncs custom themes; the phone does not see them yet.

### [x] Phase 26 — Phone: apply synced custom themes, with a preview
Goal:        a custom theme made in the game client appears in the phone app's theme list after sync or paste, can be previewed there, and can be applied.
Depends on:  Phases 15 to 21 and Phase 25 (repository: `shatteredarchive-mobile`; the owner names the branch, see Risks)
Workflow:    W6

Work
- [x] 26.1 `dsl-client/features/auth/cloud-sync.ts` (read first; it already syncs the autoleveling blob): `loadCustomThemes` against `/api/user-content/themes`; the phone never writes the collection (read-only, so a phone that never loaded cannot overwrite, CLOUDSYNC-02), and ignores a theme that fails the shared validation (a record added by a newer game client must not crash an older phone: unknown palette keys are ignored, a missing key falls back to the starting built-in).
- [x] 26.2 `dsl-client/features/theme/` (the Phase 15 store): custom themes stored beside the built-in selection, `custom-<uuid>` ids; a deleted or unknown custom id falls back to the default (E1 on the phone); paste-import of exported JSON in the theme screen using the copied parser.
- [x] 26.3 `dsl-client/features/theme/ThemePreviewCard.tsx` (new) and the picker screen: each theme row, built-in or custom, opens a preview sheet (the same four mock screens as the web phone preview, drawn from `themeMobileRoles.json`) with Apply and Back, so a theme is seen before it is chosen; the mapping file is the one copied from the game client (parity check, PORT-04).
- [x] 26.4 Tests (`pnpm test --runInBand` in `dsl-client`): load maps the cloud array to themes and drops invalid ones, an unknown key is ignored, a deleted id falls back, paste import accepts a valid document and lists a bad theme, the preview sheet renders every role from the mapping, Apply persists and live-switches, the parity check passes (and fails when the copy differs); coverage of the new files.
- [x] 26.5 UI check on `emulator-5554` only, dev stack only, the one reusable local test account, per `docs/claude/emulator-testing.md`: sign in through the real flow, load a theme made on the web, preview it, apply it, restart the app (the theme persists); shots `phase-26_<state>.png`; no credential photographed.
- [x] 26.6 Docs and indexes in the phone repo: `features/theme/.annotated`, `docs/features/themes.md` gains the custom-theme section.
- [x] 26.7 (added by A30, owner instruction 2026-12-05) `dsl-client/components/theme/ThemePicker.tsx` and `features/theme/theme-types.ts`: the theme choice in Settings becomes two lists side by side, **Light themes** and **Dark themes** (by each palette's `scheme`; Default is dark), the list that holds the chosen theme marked on its header (accent fill and a "Current" word) and the chosen row ticked; custom themes loaded in 26.2 join the list of their own scheme; tests for the grouping, the marker moving between lists, and a pick from each list (the existing ThemePicker tests move to the new rows); UI check on the emulator in 26.5 photographs it.

Sign-off
- [x] 26.S Exit gate verified and recorded in test-results.md (2026-12-05): mobile tests · coverage · lint · tsc · parity check · emulator UI check done · doc-impact 0 unresolved

State on exit: the phone lists, previews and applies custom themes made on the web; it has no editor, by owner decision.

### [x] Phase 27 — Theme creator: documentation, showcase and final checks
Goal:        the creator is documented for developers and users, photographed, and the whole set passes its final checks.
Depends on:  Phases 22 to 26

Work
- [x] 27.1 `docs/game/theme-creator.md` (new, developer): files and flow, the `custom-` id rule, the single `custom` attribute value, the export format with version rules and the caps, the sync endpoint and its record rules, the preview wrapper idea, the mobile role mapping, gotchas, tests; the W6 After diagram copied in; `docs/game/.ai-context` entry. `docs/themes/` gets a link from its index.
- [x] 27.2 End-user documentation (wording shown to the owner first): the in-app hint line in the creator and `docs/game/themes.md` gains a Custom themes section (make, preview, export, import, sync, what the phone does); `docs/features/themes.md` in the phone repo likewise.
- [x] 27.3 Showcase shots with `saveShowcase`: the creator with the web preview, the creator with the phone preview, import with a rejected theme, the phone preview sheet on the emulator; each looked at; copied to `screenshots/showcase/`.
- [x] 27.4 Full runs for every touched package (game-client with coverage of the new files, the C# solution, `dsl-client`), `test:guards`, and `node scripts/check-doc-impact.mjs <item folder>` at 0 unresolved.

Sign-off
- [x] 27.S Exit gate verified and recorded in test-results.md (2026-12-05): all of 27.1 to 27.4 · the incremental and showcase lists in test-results.md · the Final state block

State on exit: the creator ships behind no flag; the plan sign-off question can be asked.

### [ ] Phase 28 — High Contrast as an official theme (replaces the Accessibility checkbox)
Goal:        "High Contrast" is a dark theme in the picker on the web and on the phone, and the old checkbox and its injected CSS are gone.
Depends on:  Phases 1 to 27
Workflow:    W1 (a theme id resolves like the others), W5 (phone choice)

Work
- [x] 28.1 Palette: `high-contrast` in themePalettes.json (black page, white text, yellow accent, bright green ok, strong white borders, scheme dark; contrast floors of 7:1 for text and muted text on every surface and 4.5 for the accent, asserted by a new test), its id in PALETTE_THEME_IDS and HUD_THEME_IDS, the generated skin, one THEME_REGISTRY line, the id in the registry and durability test lists.
- [x] 28.2 Remove the old mechanism: the checkbox in AccessibilitySettingsModal.tsx and its setHighContrastEnabled call, the highContrastCss block of buildAccessibilityCss in useMainContainer.ts, DEFAULT_HIGH_CONTRAST_CSS and setHighContrastEnabled in userStyleOverrideStore.ts (the strip function stays for the migration).
- [x] 28.3 Migration (E23): on start, a stored preferHighContrast of true removes the marked block from the player's applied CSS, selects High Contrast when the current theme is Default, and writes the flag back as false, once. Tests for each branch (flag off, on with Default, on with another theme, storage unreadable).
- [x] 28.4 Phone: the palette copy (parity script), the id in BuiltInThemeId and the id lists of its tests, the picker shows it in the Dark list.
- [x] 28.5 Tests: palette floors, registry and durability for the new id, the migration, the modal without the checkbox, phone theme-types and picker tests; edge cases E23.
- [x] 28.6 UI check (web part; amended: see A35): `theme-check.mjs --theme high-contrast` (25 surfaces, both widths), a shot of the picker with the new entry and of the Accessibility window without the checkbox, a phone emulator shot of the picker and an applied screen (rules of docs/claude/emulator-testing.md).
- [x] 28.8 the phone emulator shot of High Contrast named in 28.6, done in Phase 30 (2026-12-05, see A35)
- [x] 28.7 Docs and indexes: docs/game/themes.md (the table and the count), docs/themes/tokens-and-palettes.md and README, docs/game/theme-creator.md (the count), the phone docs/features/themes.md, the Accessibility doc if one names the checkbox (found by check-doc-impact), the touched .ai-context and .annotated files.

Sign-off
- [x] 28.S Exit gate verified and recorded in test-results.md (2026-12-05, except 28.8): build · typecheck · lint · all tests of game-client and the phone · coverage of new code · UI checks done · doc-impact 0 unresolved

State on exit: High Contrast is selectable on both clients; no code path reads preferHighContrast except the one-time migration.

### [x] Phase 29 — Game-coloured text on light themes is readable (E22)
Goal:        the HUD labels and chat lines that carry the game's own colours are darkened on the light themes so they meet the same floor as the rest of the page, with the terminal and the dark themes unchanged.
Depends on:  Phase 28

Work
- [x] 29.1 Find where the HUD opponent label and the chat lines take the game's ANSI colours (inline styles or classes) and how they know the theme; record the sites with path and line in an amendment (A35) before editing.
- [x] 29.2 One mapping of the 16 ANSI colours to light-theme variants (same hue, darker, each meeting 4.5:1 on every light palette's surface), used only when the active theme's scheme is light, only for the HUD label and the chat; a test asserts the ratio for every pair and that the dark themes and the terminal are not given the mapping (E24).
- [x] 29.3 Tests: the mapping floors, the scheme switch, the chat line and the label render the mapped colour on a light theme and the original on a dark one.
- [x] 29.4 UI check: `theme-ansi-color-check.mjs` (exists in browser-test) on every light theme and one dark one; shots of the HUD label and a coloured chat line on Level 9 and Powder Punch.
- [x] 29.5 Docs: docs/game/themes.md "Good to know" (the sentence about paler game colours changes), docs/themes/tokens-and-palettes.md, the touched indexes; check-doc-impact 0 unresolved.

Sign-off
- [x] 29.S Exit gate verified and recorded in test-results.md (2026-12-05): build · typecheck · lint · all game-client tests · coverage of new code · UI check done · doc-impact 0 unresolved

State on exit: the plan sign-off question is asked again.

### [x] Phase 30 — Deferred: High Contrast on the phone, photographed (owns 28.8)
Goal:        High Contrast is seen on the phone emulator, applied, in the Dark list.
Depends on:  Phase 28

Work
- [x] 30.1 With the owner's go for an emulator session (docs/claude/emulator-testing.md: emulator-5554, dev stack, the one registered test account, `session.mjs up --planned-phase | signin | down --reset`): pick High Contrast in the Settings picker, shot of the picker (Dark list marked Current, row ticked) and of Home and one more screen in the theme; look at each; save as phase-30_*.png in screenshots/incremental; one showcase copy if clean.
- [x] 30.2 Record in test-results.md; tick 28.8.

Sign-off
- [x] 30.S Exit gate verified and recorded in test-results.md (2026-12-05): the shots exist and were looked at · session torn down with `down --reset` · no credential printed or photographed

State on exit: nothing in the plan is deferred.

## Risks and rollback

- **The mobile repo is on a feature branch** (`feature/responsive-channel-chat` @ 3a52657) with other work. Phases 15-21 need the owner to say which branch they land on; nothing is committed by any skill. Until then they are blocked, not skipped.
- **Tokenising 1369 literals is the widest change.** Rollback per phase: each of Phases 5-9 touches a disjoint set of stylesheets and the snapshot gate decides it; a stylesheet whose snapshot differs is reverted file by file. The script keeps the original literal, so reverting a file is mechanical.
- **jsdom cannot prove stylesheet colours.** Tests assert tokens and attributes; the computed-style snapshots and screenshots (against the owner's running stack) are the proof. If the stack on `:30080` is down, the phase is not signed off.
- **The Level 9 reference image was not opened by the plan author.** The palette starts from sampling in Phase 2 and nothing is final until the owner approves it (2.4).
- **xterm runtime theme change is not confirmed from documentation** (the docs lookup found no xterm page). Phase 4 proves it with a mocked test and a live check; if it fails live, the fallback is to rebuild the xterm theme through its `options` setter on each key, or to leave the terminal fixed and drop the option, a decision for the owner.
- **A light theme over native dark chrome on mobile** (keyboard, alerts, Android `userInterfaceStyle` dark): recorded as a limit, not hidden.
- **Time-ordered dependencies:** the new theme phases (10-13) need the owner's palette approval (2.4); mobile needs Phase 14 first.
- **Rollback of the whole work:** the new ids are removed from `HUD_THEME_IDS`; a stored id that is not in the list reads as `default` (E1), so players on a removed theme fall back safely.

## Plan amendments

### A1 — Token vocabulary lives in a JSON file (2026-12-04, minor)
Phase 1, steps 1.1 and 1.2. Original: `themeTokens.ts` holds the token list. Built: `apps/game-client/src/features/hudLayout/themeTokens.json` holds it (the colour scripts are `.mjs` and cannot read TypeScript) and `themeTokens.ts` is a typed view plus `uiVar(name, fallback)` and `uiPropertyName(name)`. `apps/game-client/tsconfig.json` `include` gains `src/features/hudLayout/*.json` (a bare `src` does not pick up JSON, and `tsc` failed with TS6307 without it); Phase 2's `themePalettes.json` relies on the same line. The first token list also gains `strong`, `textDim`, `textInverse`, `borderSubtle`, `borderStrong`, `danger`, `ok` and `accent-rgb` beyond the roles named in 1.1, found by running the report over the real stylesheets. Wider impact: Phase 2 (each palette needs a value for every token) and Phase 3 (the skin generator reads the same JSON); the Edit map row for `themeTokens.ts` is amended: see A1.

### A2 — Red baseline owned by the autopilot work (2026-12-04, approved by user)
Phase 0 and every exit gate. The baseline game-client run had 4 failing tests in `autoleveling-engine.castwindow.test.ts` (untracked, beside uncommitted autopilot edits); a second run showed different failures because the files were still being edited. The owner chose: skip for now while the other session works on autopilot. Gate for every phase until told otherwise: no suite fails outside `features/autoleveling/` and `components/wizard/`, the failing set is listed in `test-results.md`, and one full green run happens before sign-off.

### A3 — Snapshot baselines are taken just before each rewrite, not once (2026-12-04, minor)
Phases 1, 5-9. Original: one baseline in Phase 1.5 compared after Phases 5-9. The autopilot surfaces (modal and wizard) are being changed by the other session, so a baseline weeks old would differ for reasons that are not colours. Revised: `theme-computed-snapshot.mjs` is built in Phase 1 (done, with its comparison tested); the baseline for a group is captured immediately before that group's rewrite (steps 5.4, 6.4, 7.2, 8.2, 9.3) and compared immediately after, for `default` and `slate-amber` at 1440 and 600 px. Step 1.5 stays open as a first baseline to prove the tool runs against the real stack. The tool records, per surface, only the elements that differ from the shell page, and opens each surface from the real menu bar in a fresh page.

### A4 — Pre-existing red guard test (2026-12-04, minor)
Phase 1 exit gate. `pnpm run test:guards` has 1 failure that is not from this item: the L2 test in `scripts/check-local-only.test.mjs:223` reads the experimental compose file with a regex that expects `\n`, and the file has `\r\n` on this checkout. Recorded in the baseline; not fixed here (another item's guard). The gate for `test:guards` is: 183 pass and that one is the only failure.

### A5 — Palette notes from the owner review; no accentText token (2026-12-04, minor, owner-directed)
Phase 2, steps 2.1 and 2.3, and Phases 10-13 by consequence. (a) The plan names an accentText token in the contrast test; none exists in themeTokens.json. The test checks textInverse against strong and accent instead (textInverse is the text on a filled control). (b) Owner review of the first swatches: Level 9 should feel more dungeon-like, drawn from more NES Level 9 screenshots; Powder Punch more feminine and punchy; Sky High should read as sky; Jungle Fever stays. Revised: Level 9 is now a DARK stone palette (black voids, shadowed stone greys, silver strong fill and borders, white-silver text, HUD blue accent, life-red danger) with scheme dark, where the first draft was light; Powder Punch is pinker with hot-pink accent, vivid-purple strong fill and a peach surface; Sky High has a saturated sky-blue page with cloud-white panels and cloud-grey undersides. Wider impact: Level 9 is a dark theme, so its skin and the mobile status bar and WebView follow the dark path (Phases 10 and 19), and the original design line of silvery-white with dark accents is carried by the silver text, strong fill and borders. Awaiting owner approval of the revised swatches.

### A6 — Eight themes, not four: Death Mountain, Level 1, Level 3 and Overworld added (2026-12-04, owner-directed)
Scope and phase structure. The owner reviewed the second swatches and decided: (a) Level 9 is historically white, so it stays a light silver theme (`level-9`); the dark stone palette becomes its own theme, **Death Mountain** (`death-mountain`, the dungeon's subtitle on the NES map), name still open to veto at approval; (b) three more themes are added from the NES maps: **Level 1** (`level-1`, teal walls with cyan and blue, from `nesmaps.com/maps/Zelda/Level1Q1.png`), **Level 3** (`level-3`, NES greens with mint, from the raft map image) and **Overworld** (`overworld`, sand, brown rock, water blue and tree green, from the zeldadungeon.net map), all sampled in Phase 2. Every theme: game client and mobile, same pipeline. Built so far: `themePalettes.json` and `PALETTE_THEME_IDS` hold all eight (25 tests green, contrast floors included). Plan changes: new Phases 13A (Death Mountain), 13B (Level 1), 13C (Level 3) and 13D (Overworld) are inserted after Phase 13, cloned from Phase 10 (a numbering with letters keeps every later phase number and cross-reference valid). Phase 2 step 2.1 now covers eight palettes. Phase 14 documents and photographs all eight themes; the showcase set grows to eight; Phases 15 and 19-21 (mobile) carry all eight ids through the shared palette file, the picker, the status bar and the WebView page; the parity check covers eight entries. Generator, registry, picker and the terminal phase are theme-id generic and unchanged. Light themes now: Level 9, Overworld, Powder Punch, Sky High (the TH-08 light-theme checks apply to those four); dark: Death Mountain, Level 1, Level 3, Jungle Fever. Wider impact: the theme picker lists eight entries beside Default and Slate & Amber, so its select needs a long-list check at 600 px in Phase 3; the 'four' in the item title and the plan title is now historical.

### A7 — A ninth theme: Death Mountain from Ocarina of Time; the dark NES stone theme is Dungeon Keep (2026-12-04, owner-directed)
Same scope change as A6, one more theme. The owner asked for an N64-inspired **Death Mountain**, a burnished-red theme, from `The-Legend-of-Zelda-Ocarina-of-Time-Death-Mountain-2-2.webp` on the games.davenportz.com site (sampled in Phase 2: reds #200000 to #601800, ember orange, tan platform). That name was already used in A6 for the dark NES stone palette, so the stone palette is renamed **Dungeon Keep** (`dungeon-keep`; name open to veto at approval) and `death-mountain` is the burnished-red theme. Plan changes: Phase 13A is now Dungeon Keep; new Phase 13E is Death Mountain (burnished red, dark scheme); Phase 2 step 2.1 and every "eight" in A6 read **nine**. Built: `themePalettes.json` and `PALETTE_THEME_IDS` hold nine (dark: Dungeon Keep, Level 1, Level 3, Death Mountain, Jungle Fever; light: Level 9, Overworld, Powder Punch, Sky High). Wider impact: three dark themes now sit in the green-teal-red range, so the swatch review checks they are told apart at a glance; the picker lists nine entries beside Default and Slate & Amber.

### A8 — A tenth theme, Lilac Dusk, and approval of the first nine palettes (2026-12-04, owner-directed)
The owner approved the nine palettes of A6 and A7 ("Yes", 2026-12-04, with Dungeon Keep as the name of the dark stone theme) and asked for one more balanced theme, different from the others, that rounds the set out. Chosen: **Lilac Dusk** (`lilac-dusk`), a cool light lilac with deep indigo and a violet accent. Why: the nine cover grey, teal, green, sand, red, pink, blue and green again, with no violet; the set was four light and five dark, so a light one makes five and five. The owner is told this choice and can veto the name or colours at the next review. New Phase 13F (cloned from Phase 13D, light scheme so the TH-08 checks apply). Phase 2 step 2.1 and the "nine" of A7 read **ten**; light themes now: Level 9, Overworld, Powder Punch, Sky High, Lilac Dusk. Wider impact: as A6 and A7: the picker lists ten entries, the showcase set is ten, the mobile palette file and parity check carry ten ids.

### A9 — Custom theme creator added at the end, with web and phone previewers (2026-12-04, owner-directed)
Owner request: at the end of this work, plan a custom theme creator as a menu selection that lets users create their own themes from the new tokens, save them, import and export them as JSON, and sync them through the web; then, mid-planning: it must offer a previewer for both web and phone so users understand what they are creating. Owner decision (asked): the creator lives in the game client; the phone applies synced themes and imports JSON but has no editor. Plan changes: new Phases 22 (data model, validation, run-time skin, JSON format), 23 (creator window and editor), 24 (web and phone previewers), 25 (import, export and web sync, including a new `/api/user-content/themes` endpoint in the C# service in the sibling repo `C:/Projects/DSL`), 26 (phone: apply synced themes, with a preview sheet) and 27 (documentation, showcase and final checks); new workflow W6; edge-case rows E13-E22 (catalog classifiers SETTINGS-06, CLOUDSYNC-01 to 04 and PORT-04 applied). Interpretation of the previewer request, stated so the owner can correct it: the web creator shows two previews, a miniature of the game client and a phone-shaped frame of the phone app's screens, both drawn from the draft without applying it; the phone app shows a preview sheet for any theme before applying it. Wider impact: the C# service gains an endpoint, a model and a table constant (deploy by `Server/deploy-local.ps1`, production is the owner's); a new shared file `themeMobileRoles.json` joins `themePalettes.json` in the parity check; Phases 15 to 20 must expose the palette-to-role mapping as data so Phase 24 can mirror it. Unknowns to settle in the phases: whether the table needs creating by script or is made from the model attribute (Phase 25.3); the phone repo branch (Risks).

### A10 — Phase 3 generator details (2026-12-04, minor)
Original: 3.3 describes the mixin as slateAmber.theme.scss's rules with tokens, and the generator as writing the skins. Built as planned, with these details the plan did not state: (1) the generated file also sets `color-scheme` from the palette's scheme, so native scrollbars and form controls follow a light or dark theme (TH-01); (2) the HP-warning glow, a fixed `rgba(220, 60, 60, 0.5)` in Slate & Amber, is `color-mix(in srgb, var(--sa-critical) 50%, transparent)` in the mixin, so it follows each palette; (3) the generator validates every palette value against the same patterns as themePalettes.ts before writing it into CSS (it cannot import the TypeScript loader), so a malformed or hostile value fails with the palette and key named; (4) `--check` also reports a generated file whose palette no longer exists; (5) added `styles/hud/themes/themeSkins.test.ts`, which compiles every generated skin with sass-embedded (the build never compiles an unimported file) and checks the mixin covers every selector of the hand-written Slate & Amber skin; the file is in the Edit map by this amendment. Wider impact: none on other phases; Phase 4 only changes the fallback of `--sa-terminal-bg` handling (already in the mixin) and 4.4 is therefore done for the generated skins here, and remains for slateAmber.theme.scss itself.

### A11 — Phase 4 details (2026-12-04, minor)
Original: 4.2 has each loadStyles call setActiveTerminalColors; 4.4 puts the fallback on the skin's terminal panel. Built as planned with these differences: (1) `ThemeDefinition.terminal` is read by one helper, `applyTheme(id)`, that every loadStyles calls, so a theme's colours have one source (its definition); (2) setActiveTerminalColors announces nothing when the colours are unchanged, so switching between black themes sends no event; (3) 4.4 is already done for every generated skin by Phase 3 (the shared mixin), and is applied here to the two hand-written places: `slateAmber.theme.scss` (`.sa-hud-terminal-panel`) and `LayoutShell.module.scss` `.playArea` (the Default shell's terminal surround, which is a literal #000 that Phase 5 would otherwise have left, since the tokenizer never converts pure black); both read `var(--sa-terminal-bg, #000)`, which computes to the same black as before (proved by the restored-black measurement; Phase 5 re-proves with the snapshots); (4) `scripts/verify-scss-tokens.mjs` resolves `var(--sa-terminal-bg, X)` to X like a ui token, with a test, otherwise the colour sequence of LayoutShell shifted by one; (5) the root `tsconfig.jest.client.json` lib gained `DOM.Iterable`, which the app's own tsconfig already has: the first test to import useTerminal.ts failed to type-check `document.fonts.add` under the narrower test lib (a test-tooling file outside the Edit map, no behaviour change). Wider impact: Phase 5 must not tokenise `.playArea`'s background again (it already reads a token), and the ANSI finding above matters to any later light-terminal theme.

### A12 — Phase 5 details (2026-12-04, minor)
Original: 5.3 makes placeholder, selection and caret colours tokens (TH-04); 5.5 renders LayoutShell with a token on :root. Built differently: (1) the Group A stylesheets had no ::placeholder, ::selection or caret rule: the caret follows the text colour, the selection is the browser's, and the placeholder is the browser's fixed #757575, which is only 2.5:1 on the bg token of Level 9 and Sky High (the command input sits on bg; computed for all ten palettes). So one rule was added, `.commandInput::placeholder { color: var(--sa-ui-textDim, #757575) }`, whose default equals the browser's colour (measured live: rgb(117, 117, 117) before and after). The verifier would count it as a changed colour sequence, so it learned a `theme-added:` comment marker (a line carrying it is left out of the sequence), with a test. (2) 5.5: jsdom does not load a CSS module, so a render test of LayoutShell with a variable set would only test jsdom; replaced by `styles/tokenizedStyles.test.ts`, which compiles the real stylesheets with Sass and checks what the browser receives; the cascade itself is proven by the live check in 5.6. (3) The "before" snapshots for the group were captured immediately before the rewrite, as A3 says. Wider impact: later groups follow the same marker rule; the `.playArea` background already reads --sa-terminal-bg (A11).

### A13 — High contrast option ignores themes (2026-12-04, finding, needs an owner decision before Phases 10-13 sign off)
Phase 6 step 6.3 (E11). `AccessibilitySettingsModal.tsx:162` "Prefer high contrast UI" injects `DEFAULT_HIGH_CONTRAST_CSS` (`userStyleOverrideStore.ts:56`): `body * { color: #00ff66 !important }` and yellow buttons with a magenta border, with no background. Over a dark theme it is readable; over a light theme about 1.3:1. This work does not change it and it is not caused by it, but adding five light themes makes it reachable. Options for the owner: (a) the block uses the theme's own text and strong tokens, so it follows each theme; (b) the block also sets a dark background, so it is the same on every theme; (c) leave it, and document that it is a dark-theme option. Until decided, Phases 10-13 each include the check described in test-results.md and record the result; the plan's sign-off asks the owner. Wider impact: none on Phases 7-9.

### A14 — Phase 6 details (2026-12-04, minor)
The plan's counts in 6.1 were an earlier estimate (for example ContributeLoreModal 2); the tool counted what it found (12 files, 351 literals). Two modals in the plan's list (PluginConfigModal, EquipmentModal) are not opened by the snapshot's menu path, so they are covered by the verifier and the compile test; a menu-open case can be added to the snapshot tool if the owner wants them in the computed comparison. Step 6.2 covered Group B's one file only (the other color-scheme declarations are in Group C and D stylesheets, which the tool converts with them): ticked as amended, and box 9.6 was added to Phase 9 to prove none is left. The Phase 1 baselines are now also compared with the after state of Groups A and B together (all four equal).

### A15 — The world map window is a dark island and is not tokenised (2026-12-05, minor, with a decision recorded for the owner)
Phase 8 step 8.1 lists WorldMapWindow (51). Not done, and why: the picture's surface colour must equal the renderer's label halo (#17191d, `WorldMapWindow.module.scss:5` and `:827`, see the file header and styles/.annotated), and all the controls and panels sit on that picture with light text and the dark scrollbar mixin added after the owner reported light scrollbars (TH-01). Tokens for a light theme would give dark text on the dark picture. The window's frame already follows the HUD tokens. So the file is left whole, its four `color-scheme: dark` stay, and box 9.6's test exempts it. Phase 9's map code colours (`MapLegend.tsx`, `WorldMapWindow.tsx` colours chosen in code) are classified with the same rule: colours drawn over the dark picture stay. If the owner wants a light map picture under light themes, that is a renderer change (the picture colours and the halo move together) and a later item. Also: the tokenizer gained a `theme-keep: <reason>` same-line comment marker (with a test) so a single declaration can be pinned; used twice, in MapRoomModal's terminal-look text area.

### A16 — Phase 9 classification (2026-12-05, minor)
The search for colour literals in TypeScript (not only the ten files named in 9.1) found three more: UserScriptSandboxModal.tsx (changed to tokens, with a test), AutoLevelingModal.tsx (the retired modal, left) and roller.plugin.ts (injected CSS, left like the other two plugins). Classification and reasons are in test-results.md Phase 9. The plugins' injected CSS was left rather than exporting their CSS constants to test them; if the owner wants those floating controls themed, that is a small later item with that seam. 9.4's map shot is replaced (the map is not tokenised, A15) by the sandbox shot. The snapshot tool's creature-lore settle was lengthened after the flake showed in both directions.

### A17 — Phase 10 findings: readability, semantic text tokens, island variables, one checking script (2026-12-05, approved in advance: the owner asked for readable themes, no behaviour of Default or Slate & Amber changes)
Original plan: 10.3 a per-theme script `theme-level-9-check.mjs` with a hand-picked surface list; E8 palette floors of 4.5 for text and muted text on four surfaces and 3 for textDim and accent; the token layer finished in Phases 5 to 9.
What the first real-browser run of a light theme found (details in test-results.md Phase 10): a selected-row hover bug, pale literal text colours that are unreadable on a light page (332 elements in one modal), text that follows the theme over a fill that does not, the map window's HUD-named frame, and palette floors that were too lax. Changes:
- 10.3: one script for every theme, `theme-check.mjs --theme <id> --out <folder> --prefix <phase>_<id>`, replaces the per-theme scripts named in Phases 11, 12, 13 and 13A to 13F (their 11.3, 12.3 and 13x.3 steps run it with their own id); it opens every surface of the snapshot tool's list (now shared as lib/theme-surfaces.mjs), measures text against its effective background, compares each surface with Default (a pair no worse than Default passes; game-coloured inline text is reported as data) and fails on anything the theme makes worse. `theme-shot.mjs` takes one shot of one surface. Both are in Shattered-AI/tools/browser-test.
- New token `warn` (amber text) in themeTokens.json and all ten palettes; 76 pale text declarations in 15 stylesheets map to accent, ok, danger or warn with the old literal as fallback; primary buttons are accent fill with textInverse; text beside a fixed fill keeps its literal colour (theme-keep) and a new declaration is marked theme-added.
- New HUD names `--sa-island-bg`, `--sa-island-border`, `--sa-island-accent` set by every generated skin (the dark Default pair for a light palette); WorldMapWindow.module.scss reads them (A15 is unchanged in intent: the map stays dark).
- E8 floors raised in themePalettes.test.ts, ten palettes re-fitted by lightness only.
- `themeLabel` prop on HudShellBaseProps so the compact shells name the active theme in their footer.
Wider impact: every later theme phase now runs the same all-surfaces audit, so a palette that is unreadable somewhere fails in its own phase; Phase 14 documents the floors, the island variables and theme-check.mjs; the mobile palette (Phases 15 to 21) takes the new `warn` token and the re-fitted values from the same JSON file.
New edge-case rows: E21 and E22 (table above). Open finding for the owner, no change made: E22.

### A18 — Phase 11 findings: the HUD names and the tint colour are text too (2026-12-05, approved in advance: same intent as A17, no behaviour of Default or Slate & Amber changes)
Original plan: 11.3 a per-theme script and E8 floors as raised by A17 (superseded by theme-check.mjs, see A17).
What the first Powder Punch run found: the character name in the terminal panel title (hud.accent) measured 4.0, the WIP badge in the Plugins modal 4.4 and the lore panel title 3.1, because three colours that the floors did not cover are used as text: the HUD names (accent, warning, critical on the HUD panel) and the tint colour (white-with-alpha text became rgb(tint / 0.92)).
- themePalettes.test.ts floors: hud accent, warning and critical 4.5 on the HUD panel, hud accent 3 on the shell; tint-rgb 4.5 on bg, surface1, surface2 and the HUD panel.
- Palettes re-fitted by HSL lightness only: powder-punch hud.accent #c61973 and hud.warning #a65117; level-9 hud.warning #854f00; lilac-dusk hud.warning #905900 and hud.critical #bc382a; sky-high hud.accent #1655a3. tint-rgb became the text triplet for powder-punch, lilac-dusk, overworld and sky-high.
- PluginsModal.module.scss .wipBadge text is the text token (it sits on a tinted box), the fallback being the old literal.
Wider impact: the floors cover all ten palettes, so the remaining theme phases meet them in their own phase, before the live check. Indexes: hudLayout/.ai-context records the rule.
New edge-case rows: none.

### A19 — Phases 13A to 13F verified as one batch (2026-12-05, minor: no behaviour or scope change)
Original plan: each of the six theme phases runs its own snapshots and its own full exit gate.
What was done: the six registrations are the same one-line change (generatedTheme) over palettes that already pass the floors in themePalettes.test.ts, so each theme got its own theme-check.mjs run (23 of 23 for all six), and the Default and Slate & Amber snapshots (against phase-13_after-*) and the full gate ran once after all six were registered; the one red it found (hudThemeStore.test.ts used dungeon-keep as an unregistered id) was fixed and the gate re-run green: 304 suites, 4978 tests.
Wider impact: none; the per-theme evidence is the same, only the repetition of identical gates was dropped. Phase 14 and later phases are unchanged.
New edge-case rows: none.

### A20 — Phase 14: ten-theme docs and showcase, the in-app hint as a Help (i), picker order (2026-12-05, 14.3 approved by the owner through AskUserQuestion; the rest minor)
Original plan: 14.3 a one-line hint (and optionally a HelpInfoButton, wording shown to the owner first); 14.7 showcase shots named for four themes plus the picker and one narrow shot; 14.4 and 14.5 as listed.
What was done:
- 14.3: the owner chose the Help (i) button. New `components/ThemeHelp.tsx` (+ test) opens from a `HelpInfoButton` in Graphics, Layout, in place of the picker, which stays mounted but hidden on a wrapper div (the `.field` label sets display: flex, which beats `hidden`); `GraphicsSettingsModal.module.scss` gains a `.helpRow`. These three files and `GraphicsSettingsModal.test.tsx` were not in the Edit map; the wording (three short lines: what a theme recolours, the terminal stays black, game-coloured text keeps the game's colours) is shown in test-results.md and showcase_13.
- 14.7: the set is ten themes, not four (A6 to A8): showcase_01 picker (shown as a list for the shot), 02 to 11 one per theme (HUD, menu bar and the Graphics window), 12 a narrow Powder Punch, 13 the themes help. Made by the new `Shattered-AI/tools/browser-test/theme-showcase.mjs` (through `saveShowcase`, folder `new-themes`).
- The picker order was the order the themes were added (Powder Punch, Sky High, Jungle Fever before the NES themes); it is now Default, Slate & Amber, then the ten in the order of the palette file and the docs (HUD_THEME_IDS, the registry and both test lists were reordered together).
- 14.1: the W1 to W4 After diagrams are in `docs/themes/tokens-and-palettes.md`; W4 is drawn as built (palette to generator to skin to registry); its mobile half (the parity check and the phone copy) is added in Phase 15 to the mobile repo's `docs/features/themes.md` and to this page.
- 14.4: the fourteen documents the doc-impact check names (named only for files this work touched in passing, such as MainContainer.tsx, ChatPane.module.scss or autoleveling-engine.ts) were checked and are still accurate; recorded in test-results.md.
Wider impact: `docs/game/.ai-context` and `.annotated` list themes.md; `components/.annotated` records ThemeHelp and the hidden-wrapper rule. No behaviour of Default or Slate & Amber changes (snapshots in test-results.md).
New edge-case rows: none (a gotcha is documented as gotchas.md entry 16 and the hidden-attribute rule in the index).

### A21 — Mobile branch: work starts on main of shatteredarchive-mobile (2026-12-05, decided by the owner)
Original plan: Risks (the mobile repo is on feature/responsive-channel-chat @ 3a52657; Phases 15 to 21 are blocked until the owner says which branch they land on).
Decision: the owner switched the mobile repo to `main` (clean, @ aa3da2b) and said to start the work there; the owner cuts a branch later. Nothing is committed or pushed by any skill. Phases 15 to 21 are unblocked. The mobile changes land as uncommitted edits on main.
Wider impact: none on the plan; the doc-impact check for the mobile repo and its git status baseline are taken from main @ aa3da2b.
New edge-case rows: none.

### A22 — Phase 15: the picker has eleven ids, the navigator moved to its own file, Colors.ts untouched (2026-12-05, minor)
Original plan: 15.3 puts the navigation theme and status bar in `app/_layout.tsx`; 15.4 says "the six ids" and edits `constants/Colors.ts:9-26`.
Built: (1) the picker lists Default plus the ten palettes (eleven ids); `slate-amber` stays web-only (A18 and the design note). (2) `features/theme/themed-navigation.tsx` holds the navigator, its theme and the status bar; `app/_layout.tsx` only mounts `AppThemeProvider` and `ThemedNavigation`. `app/_layout.tsx` runs the connection manager and push registration at import, so a test of it would need the whole app mocked; the small file is tested on its own. (3) `constants/Colors.ts` is not edited: `useThemeColor` reads the palette first (`paletteColorFor`) and falls back to the template's colours under Default, so the template file keeps its values. (4) `swatchColors(id)` in `app-theme.ts` draws the picker swatch; Default's four colours are fixed there because Default is not a palette. (5) `components/theme/ThemePicker.tsx` is the picker; Settings mounts it above the Vitals Bar section. (6) The tab bar's inactive tint is set only under a palette (Default leaves it to the navigator, so nothing moves); the unread dot takes the palette danger colour; the More sheet is built with `makeStyles`.
Wider impact: the rest of Settings, Home and the other screens keep their literals until Phases 16 to 20, so the picker's own card and the tab bar change under a theme and the pages around them do not yet (the Phase 15 shots show this; it is the plan's "State on exit"). E-M4 observed: the status-bar icons follow the theme (dark icons on a light theme) but the system navigation bar at the foot of the screen stays the system's own colour; recorded as the limit E-M4 named.
New edge-case rows: none. Test-harness finding worth knowing: the async-storage jest mock is made of `jest.fn()`s, so a spy on it (and a permanent `mockRejectedValue`) survives `restoreAllMocks`; the three theme test files restore the real implementations in `beforeEach`.

### A23 — Phases 16 to 20: the phone's stylesheets are converted with a codemod and checked by a Default-equality verifier (2026-12-05, minor; the owner's standing decision "new scripts follow scripts/*.mjs plus a sibling test")
Original plan: Phases 16 to 20 convert about 50 files by hand ("Convert to `makeStyles(palette)`", with a hand-written default-equality test per file).
Built: `scripts/tokenize-mobile-styles.mjs` (+ `.test.mjs`, in `test:guards`), the phone counterpart of `tokenize-scss-colors.mjs` and reusing its lightness-role classifier. `--write` turns a module-level `StyleSheet.create` into `makeStyles((t) => ({...}))`, each colour into `t.c('<token>', '<old literal>')` (black or white with an alpha into `t.a('shade'|'tint', alpha, literal)`), inline colours of a component (JSX colour attributes, inline style objects, a Switch's `trackColor`) into `theme.c(...)` with `useAppTheme()`, adds the hook to every component that reads a sheet, and fixes the imports. It never decides a role it cannot read: a saturated colour not in its `SATURATED` table, a colour in an identifier or constant, a helper function or class that reads a sheet, a module-level object are LEFT and listed (`MANUAL`, `left`) for a person. Two rules guard the classes of mistake the web client taught: text over a fill that is left as it is stays as it is (a fixed dark panel keeps its light text), and a fixed saturated text colour over a themed fill is reported for a contrast check (`CHECK`). `--verify [--base <ref>]` is the Default-equality proof of 16.2: it evaluates the style objects of the converted file (every `t.c`/`t.a`/`theme.c` call replaced by its fallback) and compares them key by key with the same file at the base (the mobile repo's HEAD, `main @ aa3da2b`), so the per-file hand-written equality test is replaced by one mechanical check run for every converted file and recorded in `test-results.md`. A component-level switch test (16.3, 17.2 and the like) is still written by hand where the plan names one.
Wider impact: none on behaviour; the owner's rule that Default looks exactly as before is now checked mechanically for all converted files rather than for a sample. Data colours (health bars, the red of the emergency stop, a tile's identity colour) stay as they are on purpose and are listed per phase in `test-results.md`.
New edge-case rows: none (the two pairing rules are the web client's proposed classifiers (b) and (a) applied to the phone; they are part of the proposal to the owner at the final sign-off).

### A24 — Phase 17: channel-label text takes the theme's surface and text colour; the fixed hint colours become theme tokens (2026-12-05, minor)
Original plan: chat-channels.ts, chat-channel-colors.ts and chat-language.ts hold channel identity colours that "stay; their label text colour on a themed surface is checked for contrast".
Built: the identity colours stay data. `channelTextColor(color, background, neutral)` in `features/chat/chat-channels.ts` gained an optional third argument, the colour a pale or missing channel colour is mixed toward (default `NEUTRAL_TEXT`, so every existing call is unchanged); every chat surface now passes the theme's surface as `background` (`theme.c('surface1' | 'surface2', old literal)`) and the theme's text as `neutral`, so on a light theme a pale cyan darkens instead of mixing toward #D0D0D0 (E22 for the chat). The hand-kept constants `UNAVAILABLE_TEXT`, `LOCKED_HINT_TEXT`, `BOX_REASON_TEXT` stay exported as the Default fallback of `theme.c('textMuted' | 'textDim', ...)`; the message field's `cursorColor` follows `text` and the language strip's border follows `border`. `sendLabelColor` (white or the dark surface, chosen by contrast against the channel colour) stays fixed on purpose: it is text over a fixed channel-colour fill.
Wider impact: none on Default (`--verify` equal for all ten files); the badge colour in ChatRow is recomputed when the theme changes.
New edge-case rows: none (E22 is the existing row for game-coloured text on light themes; the owner question about it stays for the final sign-off).

### A25 — Phase 18: the codemod learns the Autopilot colour constants, accent-tinted fills and state-named styles (2026-12-05, minor)
Original plan: Phase 18 converts the settings and Autopilot files with the codemod of A23.
Built: `scripts/tokenize-mobile-styles.mjs` now (1) decides a known constant (`COLORS.text` and the rest of `tokenize-mobile-styles.constants.json`) by its value and writes `t.c('<token>', COLORS.text)`, the constant staying the Default fallback; (2) treats `#12332d` and `#1f5a4e` as translucent accent (`t.a('accent', 0.2 | 0.4, literal)`), `#3a1f1f` as a 12% shade, `#4ec9b0` and `#ce9178` as accent and warn, and two cool greys as `textMuted`; (3) turns black text on an accent, danger, ok or warn fill into `textInverse`; (4) themes the remaining colours of a sheet that is already a `makeStyles` factory, with that factory's own parameter name; (5) pairs a colour-only style named for a state (`textSelected`) with the fill style of the same state (`chipSelected`), which the emulator showed was missing (dark text on the accent of a selected chip on Level 9). Five new tests in `scripts/tokenize-mobile-styles.test.mjs` (29 in all). Hand edits: `RunButtons.tsx` and `AutopilotPlayControl.tsx` read `useAutopilotColors()` (the run-state dot colour is `statusColor(status, colors, idle)`), the Scrollback chip's small tag takes `textInverse` on the selected chip.
Wider impact: none on Default (`--verify` equal for all 44 files converted so far); the earlier phases' files were re-run through the codemod to pick up rule (5) and stayed equal.
New edge-case rows: none (rule (5) is the web client's proposed classifier (b), text paired with its fill, applied to a naming pattern the first rules missed).

### A26 — Phase 19: the map page takes its chrome from the theme and is restyled in place; the codemod learns the map's greys (2026-12-05, minor)
Original plan: 19.2 builds the HTML from the palette by a function and reloads the WebView on a theme change; the HTML test is extended in `html-test.ts`.
Built: (1) NEW `features/world-map/map-chrome.ts`: `MapChrome` (page, text, buttons, message, box, tip, scheme), `DEFAULT_CHROME` (the old literals, so Default is the page of before, proven against a verbatim copy of the old CSS), `mapChromeFor(theme)` and `safeChrome()` (only plain hex/rgb colours and a light/dark scheme reach the page CSS). (2) `html.ts`: the page CSS has placeholders; `buildMapHtml(bundle, chrome = DEFAULT_CHROME)`; NEW `restyleMapHtml(html, chrome)` swaps only the first style block, so a theme change does not read or check the renderer again. (3) `WorldMapScreen`: on a theme change while a map is open the html is restyled and the page loads again, says ready again and gets the area again (E-M2); with no map open nothing is built. The `#map` surface and the renderer's drawing stay dark in every theme on purpose (it paints for a dark ground; the emulator shots show the dark map inside a themed screen). (4) The codemod learns the map screen's chrome greys (text, border, fill by kind), the golds as warn, `#ff4488` as danger, and `#rrggbbaa` black/white backdrops as `t.a('shade'|'tint', alpha)`; 31 tests. The new tests are in `map-chrome-test.ts` (not `html-test.ts`, which stays as it was and green), `WorldMapScreen-test.tsx` and `PluginCard-test.tsx`.
Wider impact: none on Default (`--verify` equal for the 10 converted files; Default chrome equals the old CSS). A map page built by an older stored renderer is unaffected: only the style block changes.
New edge-case rows: none (E-M2 is the existing row).

### A27 — Phase 20: the DSL preview is a dark island, the home grid owns the status bar, module-level components need a hand fix (2026-12-05, minor)
Original plan: 20.2 takes the page background and default text colour of the DSL renderer from the palette; 20.1 converts the listed files with the codemod.
Built: (1) 20.2 amended: the {r {g ... colours are the game's, made for a dark ground, so the preview is a dark island like the terminal and the map surface: `DSL_PREVIEW_BG` / `DSL_PREVIEW_TEXT` are exported from `features/book-editor/dsl-renderer.ts` and used by the three preview surfaces (EditorArea, BookEditorScreen full preview and colours tab) and the reverse-video span; the screen around them follows the theme. This is the same answer the owner question E22 asks for light themes, applied where the plan had a choice. (2) The codemod learns `#1e2a36` and `#334155` (surface3), `#7a7a8a` and `#a0a0b0` (textMuted) and `#0a7ea4` (accent); 32 tests. (3) The codemod does not rewrite a module-level arrow component that reads the sheet (`const CodeBlock = () => (...)` in explore.tsx) or a sheet exported for another file (`sidebarRowStyles`): tsc found six sites and they were fixed by hand (`useStyles()` inside the component, `useSidebarRowStyles()` in SidebarItem and SidebarList). (4) Found on the emulator under Sky High: HomeGrid mounts a React Native `StatusBar` with `barStyle="light-content"` that stays mounted with the Home tab and wins over the app-level one, so on every light theme the clock was white on a pale page, on every tab (Level 9 included, since Phase 15). `HomeGrid` now uses `homeBarStyle(statusBarStyleFor(theme))`; Default stays light-content. (5) The Reference tab frames the website (dark page of its own): the WebView and its container stay dark, only the strip behind the status bar follows the theme. (6) `ConnectModal` connected banner: a fixed dark-green fill under ok-coloured text was unreadable on a light theme; the fill is now `t.a('shade', 0.2, '#1A2E1A')` and the border `t.c('border', '#2E4A2E')`. (7) The remaining fixed colours are listed in test-results.md (the hex search of 20.3): fixed pairs (fill and text both fixed) are deliberate; none is a themed text over a fixed fill or the reverse.
Wider impact: none on Default (`--verify` equal for the 16 converted files; the hand edits keep the old literals as fallbacks).
New edge-case rows: none. Evidence for the owner's proposed classifier (theme-following text over a fixed fill is a defect) from this phase: the ConnectModal banner (found by the hex search, not by a test) and the HomeGrid status bar (found only on the emulator).

### A28 — Phase 21: showcase numbering, no phone hint, root lint fix (2026-12-05, minor)
Original plan: 21.4 names the phone showcase shots `showcase_07` to `showcase_11`; 21.1 says the Settings hint text is shown to the owner first.
Built: the web showcase shots already use 01-13 (07-11 included), so the phone shots are `showcase_14_mobile-picker`, `showcase_15_mobile-play-level-9`, `showcase_16_mobile-chat-powder-punch`, `showcase_17_mobile-settings-sky-high`, `showcase_18_mobile-jungle-fever` (one unique sequence for the PR). The phone has no theme hint text: the picker's swatches show each theme and there is no Help (i) on the phone, so there was no wording to show; the in-app hint of the owner's decision is the web client's Help (i) button. The root lint run of 21.3 found four `no-regex-spaces` errors in `scripts/tokenize-mobile-styles.test.mjs` (mine, Phase 18-20); fixed, root lint 0 errors.
Wider impact: none.
New edge-case rows: none.

### A29 — Phase 22: where the parser lives, the id type, and how a custom theme re-applies after an edit (2026-12-05, minor)
Original plan: 22.2 puts `parseCustomThemeDocument` in `themePalettes.ts`; 22.4 says `isKnownThemeId` accepts a stored custom id; 22.5 writes the style from `applyCustomTheme`; the files named are the four new ones plus the two stores.
Built: the parser (`parseCustomThemeDocument`, `sanitizeCustomTheme`, `serializeCustomThemeDocument`) is in the new `customThemeDocument.ts`, so `themePalettes.ts` stays the built-in loader and does not import the custom types. `hudThemeStore.ts` exports `ActiveThemeId = HudThemeId | CustomThemeId`; `getHudThemeId()` returns a built-in id or an existing custom id, else `default`, and `setHudThemeId` ignores an unknown id. `ThemeDefinition` gained `revision?` (the custom theme's `updatedAt`) and `resolveActiveTheme` keeps one definition per custom theme and edit, so `MainContainer` re-runs `loadStyles` after an edit; `MainContainer` listens to `CUSTOM_THEMES_CHANGED_EVENT` to re-read the stored id (a deleted active theme becomes Default at once, E16). The rules are the static `styles/hud/themes/custom.theme.scss` (`hudSkin.skin` under the single value `custom`); only the variables are written at run time. Built-in look-ups use `hasOwnProperty` (a first draft used `in`, and an id such as `toString` resolved to a function; now covered by a test). The size cap on a stored theme cannot be hit once names are capped, so the unreachable `too-large` refusal was removed. `GraphicsSettingsModal.tsx` was touched for the type only.
Wider impact: `MainContainer.tsx`, `GraphicsSettingsModal.tsx` and `themeRegistry.ts` are in the Phase 22 edit set now; the picker lists custom themes in Phase 23, as planned.
New edge-case rows: none (E9, E13-E17 are covered by the new tests; the prototype-name case sits under E9).

### A30 — Phase 23: two-list theme picker (owner instruction), and how the creator was built (2026-12-05, approved by user)
Original plan: 23.1 a `useThemeCreator.ts` hook; 23.2 New, Duplicate, Rename, Delete and Apply, the window's colours as theme tokens; the Graphics picker is a `<select>`.
Owner instruction (2026-12-05, "let's have the selections grouped into two menu groups, 'light themes' and 'dark themes', side by side, with a clear indicator of which list is currently being pulled from"): every theme choice is two lists side by side, Light themes and Dark themes, and the list that holds the chosen theme is marked. Built as one component, `components/themeCreator/ThemeGroupPicker.tsx`, with the grouping in `features/hudLayout/themeGroups.ts` (palette themes and custom themes by their own `scheme`; Default and Slate & Amber have no palette and are dark). It replaces the `<select>` in `GraphicsSettingsModal.tsx` (its tests were rewritten for the new rows) and is the theme list of the creator. The marker is the accent header with the word Current (Graphics) or Selected (creator); the creator also tags the applied theme. The phone picker gets the same two lists in a new box, 26.7. The in-app help (`ThemeHelp.tsx`), `docs/game/themes.md` and `docs/themes/README.md` say so.
Built differently from the plan: (1) the open state lives in `useMainMenuBar` with the other modal flags, not in a new `useThemeCreator.ts`; (2) Duplicate is "New from selected" with a custom theme selected (the same action), so there is one button; (3) Default and Slate & Amber have no palette to copy, so a copy of either starts from Dungeon Keep and the window says so; (4) the creator window keeps FIXED colours (`components/themeCreator/creatorChrome.ts`, inline `--sa-ui-*` values on the window) instead of following the theme: the first screenshots showed a dark page colour with dark text making the editor's own labels unreadable, so the plan's "colours of the window itself use the tokens" was dropped for this one window (the page behind it still shows the edited theme); (5) the contrast rules moved to `themeContrast.ts` as planned and `themePalettes.test.ts` now reads them from there; (6) an edit is stored at once and a new copy is applied at once, selecting an existing custom theme does not apply it (the window says so and Apply does); (7) at 900 px and below the window stacks the list above the editor (the first 600 px shot squeezed the editor into a narrow strip).
Wider impact: `MainMenuBar.tsx`, `useMainMenuBar.ts` (+ its test), `GraphicsSettingsModal.tsx` (+ its test), `ThemeHelp.tsx` (+ its test) are now in the Phase 23 edit set; Phase 24's previews sit beside the same editor and must not read the window's chrome; Phase 26 gains 26.7.
New edge-case rows: none new; the unreadable-editor case is a new category (a window that edits a theme must not be drawn in it), recorded under the classifier proposals at the final sign-off.

### A31 — Phase 24: how the previewers were built (2026-12-05, minor)
Original plan: 24.1 a framed miniature of the game client, using real shared components where they take no live data; 24.2 a phone frame drawn from `paletteToMobileRoles`; 24.3 a Preview pane with Web | Phone | Both and Compare with.
Built differently: (1) both previews are fixed miniature markup, not the live components (those read the page's theme and need game data); the web one carries the draft as inline custom properties on its own element (`customThemeVariables`, exported from `customThemeSkin.ts`, so the page, the custom style element and the stored id are untouched); (2) the phone preview draws only from `themeMobileRoles.json`, which lists the palette key behind each phone colour role (page = ui.bg, tab bar and header = ui.surface1, card = ui.surface2, scrim = ui.shade-rgb at 0.6, selection = ui.tint-rgb at 0.12, accent fill = ui.accent-rgb at 0.16 ...), a table of what the phone app already reads; (3) `scripts/check-theme-palette-parity.mjs` now compares that file as well as the palettes (a second source/target pair, `--write` copies both) and the roles file sits in the phone repo as `features/theme/theme-mobile-roles.json`; (4) the creator window is 1400 px wide with three panes (list, editor, preview) and stacks at 1100 px and below; (5) Compare with offers every theme that has a palette (Default and Slate & Amber have none) and a built-in with no palette shows a note instead of a picture; (6) the phone's tabs in the preview are the app's six (Home, Play, Chat, Library, Scripts, More), found by comparing with the emulator capture; (7) the picker headers (Graphics and creator) wrap so the marker no longer cuts the list title.
Wider impact: `customThemeSkin.ts` (new export, `customThemeCss` uses it), `check-theme-palette-parity.mjs` and its test, `shatteredarchive-mobile/dsl-client/features/theme/theme-mobile-roles.json` (new, uncommitted on main), `ThemeGroupPicker.module.scss`, `ThemeCreator.module.scss`. Phase 26 reads the roles file for the phone's own preview sheet.
New edge-case rows: none.

### A32 — Phase 25: how import and sync were built (2026-12-05, minor)
Original plan: 25.1 an id clash merges by newest `updatedAt` AND keeps both with a fresh id; 25.2 a save before a load is refused in this session, or the user confirms (CLOUDSYNC-02); 25.3 C# strict reader; 25.4 API check; 25.5 tests.
Built differently: (1) the two import rules in 25.1 are one rule set in `customThemeMerge.ts` (same id: identical is skipped, a NEWER incoming copy replaces, an older or equally old different copy is kept as a second theme with a fresh id and "(imported)" after its name); sync mode is the same except that the local copy is kept when the cloud's is not newer, so repeated syncs never multiply copies; the plan is computed and shown (review list) before anything is written; (2) CLOUDSYNC-02 is met by merging, not by refusing: the Account window's Save already reads the cloud first (as it does for the Autopilot records), so it folds the cloud themes into this device and uploads the union; a device that never loaded therefore cannot wipe another device's themes (proved live with three profiles); Save stops before any upload when the cloud holds a theme this client cannot read, when the union is over 30 or when a cloud theme cannot be stored here, and leaves the themes out when this browser will not let the client read its saved themes; (3) the merge lives in `features/hudLayout/customThemeMerge.ts` and `customThemeSync.ts` (the hook only calls them); (4) the C# side is `CustomThemeRecords.cs` (Server.Dsl/AgentApi), `CustomThemesModel.cs` (Server.Datastore/Models), `Constants.TABLE_CUSTOM_THEMES`, the table added to AppManager's list, three actions in `UserContentController.cs` and `CustomThemeRecordsTests.cs`; (5) two reader fixes found while building: a name with a C1 control character (U+0080 to U+009F) is cleaned by the client because the server refuses every control character, and the parser strips a leading byte order mark (E13); (6) the Account window's help text gained one sentence about themes; (7) two layout defects found in the screenshots and fixed: the import review sat below the fold of the scrolling list (it scrolls into view) and list titles and custom names were cut by their tags (the tags wrap under the name).
Wider impact: `ThemeCreatorModal.tsx` (Share panel under the list), `useAccountModal.ts` and its test (mock of cloudSync extended), `AccountModal.tsx`, `customThemeDocument.ts`, `customThemeTypes.ts`, `ThemeGroupPicker.module.scss`, `ThemeCreator.module.scss`, `docs/game/user-account.md`, the DSL repo (new files above, uncommitted, deployed to the LOCAL stack with `Server/deploy-local.ps1`; production deploys are the owner's: the `custom_themes` table is created on start by AppManager). Phase 26 reads `/api/user-content/themes` read-only and must treat the answer as untrusted data.
New edge-case rows: none.

### A33 — Phase 26: how the phone side was built (2026-12-05, minor)
Original plan: 26.1 `loadCustomThemes` in cloud-sync.ts, read-only; 26.2 custom themes stored beside the built-in selection, unknown id falls back, paste import with the copied parser; 26.3 `features/theme/ThemePreviewCard.tsx` with four mock screens from `themeMobileRoles.json`, Apply and Back; 26.7 the picker in two lists.
Built differently: (1) the account read is `loadCustomThemesFromAccount` (the name `loadCustomThemes` belongs to the phone's own list loader in `custom-theme-storage.ts`); it only GETs, validates every entry through `themesFromAccount` and treats an answer that is not a list as an error, never as an empty list; (2) the game client's parser is a PORT, not a copy (the phone cannot import the workspace): `features/theme/custom-theme-types.ts` holds the file format, strict reader, document parser, account reader and the same merge rules (add / same / newer replaces / older kept as "(imported)" / limit 30); (3) the list on the phone has a `source` per theme, `account` (mirrored from the account, dropped when the account drops it, except that nothing is dropped when part of the answer was unreadable, because that entry may be a theme a newer game client saved) or `paste` (kept until the player removes it, only these can be removed here); the account copy of an id replaces a pasted copy; (4) the account pull is its own button in the picker ("Get my themes from my account"), not part of Load, so `LoadSummary` and the autopilot/library Load paths are untouched; (5) a stored choice that names a custom theme is good only while that theme is in the list: `loadThemeId` reads the custom list first (an unreadable list is "not loaded" and retried, never "the theme is gone"), a missing theme reads as Default with the stored value left alone, and a theme in use that leaves the list falls back to Default for the session (E1, proved live); (6) `buildPalette` now also checks the hud colours (#rrggbb, `accentGlow` as rgba()), because a palette can come from outside now (the ten built-ins already passed); `buildTheme` caches by id AND palette object and `makeStyles` caches per theme object, so an edited custom theme is rebuilt; (7) the preview sheet is `components/theme/ThemePreviewCard.tsx` (components live there), drawing the four screens through `features/theme/theme-roles.ts` `resolveRoles` from `theme-mobile-roles.json`; Default is not a palette, so the sheet draws `DEFAULT_LOOK`, a picture of it that no screen reads; (8) the picker's list order and the hook that keeps it current are `features/theme/theme-catalog.ts`; (9) the two Settings-screen tests that render the picker now mock `account-themes` (it reaches cloud-sync, which loads every plugin and their native modules); (10) for the emulator check the owner's harness flows (`Shattered-AI/tools/mobile-test/flows/tap-login.yaml`, `assert-logged-in.yaml`, `assert-logged-out.yaml`) needed 20 swipes to the top and a 90 s scroll timeout because the Settings page grew with the picker, and `Shattered-AI/tools/browser-test/theme-phone-seed.mjs` (new) puts three test themes in the test account's cloud and removes them; the documented emulator-only DNAT fix for the damaged-bundle problem was applied once (it is lost at the emulator's next reboot).
Wider impact: `dsl-client/features/theme/*` (new: custom-theme-types, custom-theme-storage, account-themes, theme-catalog, theme-roles; changed: theme-types, theme-storage, theme-provider, app-theme, make-styles, theme-test-utils), `components/theme/*`, `features/auth/cloud-sync.ts`, `components/__tests__/SettingsScreen-chat-row-test.tsx` and `-hardware-keyboard-test.tsx` (one mock line each), `docs/features/themes.md`, `features/theme/.ai-context`, `features/auth/.annotated`; all uncommitted on `main` of shatteredarchive-mobile. Settings has no remaining reference to the old single list.
New edge-case rows: none (E1 on the phone and CLOUDSYNC-02 are existing rows).

### A34 — Final sign-off answers: high contrast becomes a theme, game colours are darkened on light themes, four classifiers added (2026-12-05, approved by user through AskUserQuestion)
Owner answers at the final question: (1) A13: "Let's move the high contrast theme into an official theme", and, asked what happens to the old option, "Replace it with the theme"; (2) E22: "Darken for HUD label and chat on light themes"; (3) classifiers: all four proposals approved.
Done now: TH-09 (all-surfaces audit against Default), TH-10 (theme text over a fixed fill, on the phone too), TH-11 (islands are listed and keep their own variables) and TH-12 (a window that edits a theme is not drawn in it) were added to docs/standards/edge-cases/theming-dark-mode.md with this item as Origin.
New phases (the plan is not signed off until they are green): Phase 28, a High Contrast theme in both clients that replaces the Accessibility checkbox "Prefer high contrast UI" and the two blocks of CSS it injects (the green-text block in userStyleOverrideStore.ts and the --sa-hc block in useMainContainer.ts); a player who had the checkbox on is moved once to the High Contrast theme if their theme is still Default. Phase 29, game-coloured (ANSI) text in the HUD labels and chat is darkened on light themes. Wider impact: the theme count goes from ten to eleven built-in palettes (twelve choices on the web with Default and Slate and Amber), every doc and test that lists the ids, the phone's palette copy and its built-in id list, and the Accessibility window; the stored accessibility value preferHighContrast stops being read.
New edge-case rows: E23 (a stored preferHighContrast is migrated once and never leaves the player on a plain Default with no contrast help) and E24 (darkened game colours keep their hue, meet the floor on every light theme and change nothing on the dark ones and the terminal).

### A35 — Phase 28: how High Contrast was built, and one step deferred (2026-12-05, minor; the deferral is owned by Phase 30)
Original plan: 28.1 to 28.7 as written; 28.6 includes a phone emulator shot.
Built: (1) palette `high-contrast` (dark scheme, black page, white text and borders, yellow accent, green ok, terminal black with the same light text as every theme, owner rule); its test asserts 7 (AAA) on every row whose floor is 4.5 and 4.5 on every row whose floor is 3; (2) the migration is `features/accessibility/highContrastMigration.ts`, called from `main.tsx` before the first render (not from a hook, so the theme event cannot arrive before the listener exists); `preferHighContrast` is no longer part of `AccessibilitySettings` (an old file that holds it reads without it) and the settings file loses it at the next save; (3) the Accessibility window has no checkbox; in its place one line of text says where it went ("For a high contrast look, choose the High Contrast theme: Game, Settings, Graphics, Layout."), written without being shown to the owner first (it replaces a control the owner's players may look for): change or remove it if it is not wanted; (4) the `--sa-hc` block of `useMainContainer.ts` and `DEFAULT_HIGH_CONTRAST_CSS` and `setHighContrastEnabled` of `userStyleOverrideStore.ts` are removed, `removeHighContrastBlock` stays for the migration; (5) `theme-check.mjs` (Shattered-AI, browser-test) was stale since Phase 23 (it drove the old `<select>` of the Graphics window and the removed checkbox) and now drives the two-list picker and checks that the Accessibility window has no checkbox and points to the theme; (6) phone: palette copy by the parity script, `high-contrast` in `PALETTE_IDS`, the picker, label and id-count tests updated.
Deferred: 28.6's phone emulator shot (applied High Contrast, the picker with the new row). Reason: it needs a full emulator session with the registered test account (docs/claude/emulator-testing.md); the phone change is a palette and an id in the same registry every other theme uses, covered by unit tests for the id list, the label, the scheme and the Dark list. Owner: Phase 30 below.
Wider impact: `MainContainer.themeDurability.test.tsx`, `themeRegistry.test.ts`, `themePalettes.test.ts`, `docs/game/themes.md`, `docs/themes/README.md`, `tokens-and-palettes.md`, `gotchas.md` (#19), mobile `docs/features/themes.md`, the accessibility indexes.
New edge-case rows: none beyond E23.

### A36 — Phase 29: how the game colours are darkened on light themes (2026-12-05, minor)
Original plan: 29.1 find the sites; 29.2 one mapping used only on a light scheme for the HUD label and the chat; 29.4 run `theme-ansi-color-check.mjs`.
Sites found (29.1): the opponent label is `ansiToHtml(enemyUi.label)` in `components/hud/CompactVitalsRow.tsx` (span `enemyLabel`) and `components/RightSidebar.tsx` (span `barLabel`); a chat line is `ansiToHtml(stripChatDisplayText(rawText))` stored by `features/chat/chat-store.ts` and shown by `components/ChatPane.tsx` (div `chatBubble`). ansi-to-html writes the colour inline (`style="color:#cc0000"`), the html is stored at arrival, so a theme change after arrival must still recolour: the mapping is CSS, not a re-render.
Built: (1) `features/hudLayout/themeAnsiLight.json` (the 16 colours the converter writes and the darker colour of the same hue for each, found by lowering HSL lightness until every surface of every light palette is at least 4.5; the near-greys have no hue to keep); (2) every light generated skin sets `--sa-ansi-0` to `15` (the generator reads the JSON; `customThemeVariables` does the same for a light custom theme); a dark skin sets none, so the variable falls back to the game's colour and nothing changes; (3) `styles/hud/themes/_hudSkin.scss` (the shared mixin) holds 16 rules, two selectors each (colour at the START of the inline style or after a `;`, never inside `background-color`) with `!important` over the inline style and the variable with the game's colour as fallback; (4) the three elements carry `data-ansi="themed"`; (5) `themeTokens.json` gained a third list `ansi`, accepted by `skinNameProblems` (TH-06: a skin may set ui, HUD and ansi names, nothing else); (6) the tests that compared the generated skin with the hand-written Slate and Amber rule set now ignore the 32 ansi selectors and assert that they exist; (7) the live check is a new script, `theme-ansi-light-check.mjs` (Shattered-AI browser-test), because `theme-ansi-color-check.mjs` verifies the older probe fix: it sends all 16 colours through the real opponent event and chat-line event, reads the computed colours and contrasts for the five light themes and four dark ones, and checks the terminal stays black.
Not covered, said plainly: 256-colour and true-colour text (`38;5;n`, `38;2;r;g;b`) is not mapped; the terminal is unchanged by design; the phone's own ANSI viewer is a separate code path and is not part of this phase.
Wider impact: `ChatPane.tsx`, `CompactVitalsRow.tsx`, `RightSidebar.tsx` (one attribute each), `generate-theme-skins.mjs` and its test, `verify-scss-tokens.mjs`, `themeTokens.json` and test, `customThemeSkin.ts`, five regenerated skins, `themeSkins.test.ts`, `docs/game/themes.md`, `docs/themes/gotchas.md` 19 and `tokens-and-palettes.md`.
New edge-case rows: none beyond E24.

## Progress log

- 2026-12-04: item moved to active/ by /implement-plan (work begins).
- 2026-12-04: Phase 1 gate green (tsc, eslint, build, 36 script tests, 5 snapshot-lib tests, themeTokens 5/5, test:guards 183/184 with the pre-existing CRLF failure A4, full game-client run 297/297 suites and 4789/4789 tests). Step 1.5 (baseline snapshots) deferred: the game client on localhost:30080 answered once, then refused connections, and a first capture found every menu surface unavailable; that file was discarded so it cannot pass as a baseline. Heading box stays unticked until 1.5 is done.
- 2026-12-04: Phase 2 built (themePalettes.json/.ts, 16 tests, swatch script, five shots in screenshots/incremental). Owner answered the palette approval with Change some but gave no detail yet; 2.4 and 2.S stay open and Phases 3+ wait for the requested changes.
- 2026-12-04: owner review round 2: Level 9 stays light and white-silver; the dark stone palette is renamed Death Mountain; Level 1, Level 3 and Overworld added from the NES maps (A6, phases 13A-13D). Eight palettes built and tested (25 tests); revised swatches shot; awaiting approval of the eight palettes and the Death Mountain name. Round 3 the same day: an N64 Death Mountain (burnished red) is added as a ninth theme and the stone one renamed Dungeon Keep (A7, Phase 13E); nine palettes approved by the owner; a tenth (Lilac Dusk) was requested and added (A8, Phase 13F); awaiting approval of Lilac Dusk to close Phase 2 (approved the same day). Custom theme creator added at the end (A9, Phases 22-27) with web and phone previewers.
- 2026-12-04: Phase 2 signed off: ten palettes approved by the owner, 29 palette tests, full game-client run 298/298 suites and 4828/4828 tests, build, tsc, eslint and doc-impact clean. The palette count and the creator (Phases 22-27) changed through A5-A9.
- 2026-12-04: Phase 1 step 1.5 done: the owner allowed the dev game client to be launched; baselines for default and slate-amber at 1440 and 600 px captured (22 surfaces, 3082 recorded elements at 1440 for default). The snapshot tool needed three fixes found against the real stack (menu entries are divs that also hold their submenu, open menus must be kept whole, a network-idle settle for surfaces that load a list); after them two captures of Default at 1440 are equal and Default against Slate & Amber reports 1267 differences, so the tool detects a change. Copilot and Simulacrum admin are not reachable on this stack and are recorded as unavailable. Phase 1 heading ticked.
- 2026-12-04: Phase 3 signed off: HUD_THEME_IDS drives the type and the stored-value check, lazyThemedShell loads the skin before the shell, the Theme picker lists the registry, scripts/generate-theme-skins.mjs writes ten generated skins from the palettes with a shared mixin (check, tests and a real Sass compile test), full game-client run 300/300 suites and 4852/4852 tests, build, tsc, eslint, verify-scss-tokens and doc-impact clean. See A10. test:guards still has the one pre-existing red case from the Baseline.
- 2026-12-04: Phase 4 signed off: terminalColors store and event, applyTheme in the registry, useTerminal builds with and repaints to the active colours, the panel and the Default shell surround read --sa-terminal-bg; live check in both shells shows no seam in light or restored black; ANSI contrast finding recorded; full run 302/302 suites and 4863/4863 tests, build, tsc, eslint, verify-scss-tokens and doc-impact clean. See A11.
- 2026-12-04: Phase 5 signed off: Group A tokenised (22 files, 330 literals, 93 left with reasons), verifier OK, computed colours equal before and after for both themes at both widths (the one Default 1440 difference is a structural creature-lore flake, shown equal to the Phase 1 baseline), placeholder token added, loud-token live check shows the surfaces recolour, full run 303/303 suites and 4915/4915 tests, build, tsc, eslint and doc-impact clean. See A12.
- 2026-12-04: Phase 6 signed off: Group B tokenised (12 files, 351 literals, 93 left with reasons), verifier OK, computed colours equal to the Phase 1 baselines for both themes at both widths after Groups A and B, loud-token shots show the Graphics modal recolouring, full run 303/303 suites and 4916/4916 tests, build, tsc, eslint and doc-impact clean. Finding A13: the high contrast option ignores themes (owner decision needed before the light themes ship). See A13, A14.
- 2026-12-04: Phase 7 signed off: Group C tokenised (5 files, 441 literals, 123 left with reasons), verifier OK, computed colours equal before and after for both themes at both widths over 28 surfaces including the wizard's steps, loud-token shots for the library, wizard, sandbox and scripting help, full run 303/303 suites and 4916/4916 tests, build, tsc and doc-impact clean.
- 2026-12-05: Phase 8 signed off: Group D tokenised (4 files, 79 literals; the world map window deliberately left as a dark island, A15), the theme-keep marker added with a test, computed colours equal before and after at both widths and cumulatively since Groups A and B, full run 303/303 suites and 4916/4916 tests, build, tsc and doc-impact clean. Totals for Groups A-D: 1201 literals tokenised, 332 left with reasons.
- 2026-12-05: Phase 10 signed off: Level 9 registered (generatedTheme, themeLabel), live check 23 of 23 at both widths with the live switch from the picker, every one of 25 surfaces no worse than Default after fixing five classes the first real-browser run of a light theme found (selected-row hover, pale text on a light page, text over a fixed fill, the map window frame, lax palette floors; A17), Default and Slate & Amber computed colours equal to Phase 9, 304/304 suites and 4927/4927 tests, build with the skin in its own chunk, tsc, doc-impact clean. Proposed classifiers (3) to ask at sign-off. E22 is an open owner decision.
- 2026-12-05: Phase 9 signed off: colours in code classified (one file tokenised with a test, the rest left with reasons, A16), TH-02 proved by a compile test over every stylesheet with the map window as the one recorded dark island, computed colours equal to the Phase 1 baselines for both themes at both widths (apart from the six new wizard-step surfaces), full run 304/304 suites and 4919/4919 tests, build, tsc and doc-impact clean. The token layer is complete; the theme phases (3 done, 10-13F next) can now use it.
- 2026-12-05: Phase 11 signed off: Powder Punch registered with one generatedTheme line; live check 23 of 23 at both widths, all 25 reachable surfaces no worse than Default; Default and Slate & Amber snapshots differ from Phase 10 only by the new picker option; full game-client run 304 of 304 suites, 4933 of 4933 tests. Deviation: A18 (HUD-name and tint floors, six palette re-fits, WIP badge text token).
- 2026-12-04: plan written against ShatteredArchive `release/dev` @ 36a603ea and shatteredarchive-mobile @ 3a52657.
- 2026-12-05: Phase 12 signed off: Sky High registered with one generatedTheme line; theme-check 23 of 23, all reachable surfaces no worse than Default; Default and Slate & Amber snapshots differ from the previous capture only by the new picker option; full game-client run 304 suites, 4938 tests.
- 2026-12-05: Phase 13 signed off: Jungle Fever registered with one generatedTheme line; theme-check 23 of 23, all reachable surfaces no worse than Default; Default and Slate & Amber snapshots differ from the previous capture only by the new picker option; full game-client run 304 suites, 4948 tests. Gate follow-up: shell tests added for the class-icon title (both shells) and the return to the Chat tab (narrow shell), and the durability test now asserts MainContainer passes the palette label to the compact and narrow shells as themeLabel.
- 2026-12-05: Phase 13A signed off: Dungeon Keep registered with one generatedTheme line; theme-check 23 of 23, all reachable surfaces no worse than Default; Default and Slate & Amber snapshots differ from the previous capture only by the new picker option; full game-client run 304 suites, 4978 tests. Verified in one batch with 13A to 13F (A19): own live check, then one snapshot set and one gate.
- 2026-12-05: Phase 13B signed off: Level 1 registered with one generatedTheme line; theme-check 23 of 23, all reachable surfaces no worse than Default; Default and Slate & Amber snapshots differ from the previous capture only by the new picker option; full game-client run 304 suites, 4978 tests. Verified in one batch with 13A to 13F (A19): own live check, then one snapshot set and one gate.
- 2026-12-05: Phase 13C signed off: Level 3 registered with one generatedTheme line; theme-check 23 of 23, all reachable surfaces no worse than Default; Default and Slate & Amber snapshots differ from the previous capture only by the new picker option; full game-client run 304 suites, 4978 tests. Verified in one batch with 13A to 13F (A19): own live check, then one snapshot set and one gate.
- 2026-12-05: Phase 13D signed off: Overworld registered with one generatedTheme line; theme-check 23 of 23, all reachable surfaces no worse than Default; Default and Slate & Amber snapshots differ from the previous capture only by the new picker option; full game-client run 304 suites, 4978 tests. Verified in one batch with 13A to 13F (A19): own live check, then one snapshot set and one gate.
- 2026-12-05: Phase 13E signed off: Death Mountain registered with one generatedTheme line; theme-check 23 of 23, all reachable surfaces no worse than Default; Default and Slate & Amber snapshots differ from the previous capture only by the new picker option; full game-client run 304 suites, 4978 tests. Verified in one batch with 13A to 13F (A19): own live check, then one snapshot set and one gate.
- 2026-12-05: Phase 13F signed off: Lilac Dusk registered with one generatedTheme line; theme-check 23 of 23, all reachable surfaces no worse than Default; Default and Slate & Amber snapshots differ from the previous capture only by the new picker option; full game-client run 304 suites, 4978 tests. Verified in one batch with 13A to 13F (A19): own live check, then one snapshot set and one gate. PENDING_PALETTES is gone: themeRegistry.test.ts asserts that every palette has a registry entry and that the id list is the ten palettes plus default and slate-amber (E9); hudThemeStore.test.ts uses a nonexistent id for its fallback case, since dungeon-keep is registered now.
- 2026-12-05: Phase 14 signed off: docs/themes (README, tokens-and-palettes new, creating-a-theme, gotchas 11 to 19) and docs/game/themes.md written; the in-app hint is a Help (i) with ThemeHelp (owner's choice); picker order tidied; thirteen showcase shots; full game-client run 305 of 305 suites, 4982 of 4982 tests; coverage of the new code 100 percent. Deviation: A20.
- 2026-12-05: owner answer: mobile work starts on main of shatteredarchive-mobile (clean @ aa3da2b), the owner cuts a branch later (A21). Phases 15 to 21 unblocked.
- 2026-12-05: Phase 15 signed off (mobile, on main, uncommitted): palette copy with a parity check, theme types, a storage that refuses saves before a successful read and writes in order, provider, makeStyles, navigation theme and status bar (themed-navigation.tsx), Theme picker in Settings with swatches, tab bar and More sheet, useThemeColor. Mobile run 235 of 235 suites, 3933 of 3933 tests (baseline 228 and 3853), lint 0 errors (374 warnings, baseline 375), tsc clean, coverage of the new code 100 percent statements and lines, branches 99 percent; test:guards 206 of 207 (the pre-existing L2); emulator check on the dev stack: picker, live switch and relaunch persistence. Deviations: A22.
- 2026-12-05: Phase 16 signed off (mobile): the play screen and HUD are on the theme: 21 files plus the Autopilot colour set (components/autoleveling/ui.tsx themedColors, used by CraftingPanel), converted with the new codemod scripts/tokenize-mobile-styles.mjs and checked with its --verify (every converted sheet equals the original under Default). The first emulator shot showed two defects the unit tests did not: the terminal took the theme's light surface (the owner's rule is a black terminal in every theme) and button text sat dark on the dark accent; both fixed and the codemod's rules extended (text on a coloured fill is textInverse, text beside a fill that stays fixed stays fixed, a very dark grey is textDim). Mobile run 236 of 236 suites, 3941 of 3941 tests, tsc clean, lint 0 errors. See A23.
- 2026-12-05: Phase 17 signed off (mobile): chat is on the theme: 10 files converted with the codemod (139 sites) plus the manual ones (channel-label text takes the theme surface and text colour, hint/reason constants are theme tokens with their old literal as fallback, cursor and strip border), `--verify` equal under Default for all ten. Emulator: chat tab, destination picker and channel list under Default, Level 9, Powder Punch and Sky High; the tab strip, sidebar and message rows need a game character and were not shown (TESTENV-04). See A24.
- 2026-12-05: Phase 18 signed off (mobile): settings (rest), the Autopilot page and its sections, the shared controls, the play-screen control and the screen-layout card are on the theme: 126 sites by the codemod, extended for the COLORS constants, accent-tint fills and state-named styles (A25), plus the run-state dot and the run buttons by hand. `--verify` equal for all 44 converted files; emulator shots of the settings tab, the Autopilot page (Default, Level 9, Powder Punch, Jungle Fever) and the play-screen strip. The first Level 9 shot showed dark text on the accent of selected chips (a naming pattern the codemod did not pair); fixed in the codemod and re-run over the earlier phases' files. Mobile 237 suites, 3948 tests, tsc clean, lint 0 errors. See A25.
- 2026-12-05: Phase 24 signed off: web and phone previews in the creator (Web | Phone | Both, Compare with, four phone screens), drawn from fixed miniatures; the web one scoped to its own element, the phone one from themeMobileRoles.json which the parity script now checks against the phone repo copy; the page is never touched while previewing. Full game-client run 320 suites, 5168 tests; coverage 100 percent on the new files; build, tsc, lint (298 warnings), verify-scss-tokens, parity and doc-impact clean; UI check 22 of 22 at 1440 and 900 px, phone preview compared by eye with the Phase 16 emulator capture. Deviations: A31.
- 2026-12-05: Phase 25 signed off: Share panel in the creator (export to shattered-archive-themes.json or the clipboard, import from a file or pasted text with a review before anything is written), merge rules in customThemeMerge.ts, Save and Load merge themes by newest edit and never delete (useAccountModal), C# api/user-content/themes with a strict validator, deployed to the LOCAL stack; API check (204, 200, 401, 400 for a malformed colour, an unknown token and 31 themes), real Save and Load across three browser profiles including a device that never loaded; game-client 323 suites, 5229 tests, C# 1556 + 132 tests, coverage 100 percent on the new files, build, tsc, lint (298 warnings), verify-scss-tokens, parity and doc-impact clean (test:guards 240 of 241, the pre-existing L2). Deviations: A32.
- 2026-12-05: Phase 26 signed off: the phone lists the themes in two side-by-side lists (Light themes / Dark themes, the list holding the theme in use has an accent header with "Current" and the row is ticked), a tap opens a preview sheet with four mock screens in the theme's colours (Apply / Back, Remove for pasted ones), custom themes come from the account ("Get my themes from my account", read-only GET of api/user-content/themes) or from pasted text (reviewed before anything is added), a custom choice whose theme is gone shows Default; phone 249 suites, 4061 tests, coverage 100 percent on the new files, tsc and lint (0 errors) clean, parity OK, doc-impact 0 unresolved; emulator check on emulator-5554 against the local dev stack with the registered test account (real sign-in, pull, preview of all four screens, apply, a refused pasted text, the account's themes deleted then pulled: Default came back, force-stop and relaunch: the theme persisted), session reset and the test account's cloud themes removed. Deviations: A33.
- 2026-12-05: Phase 27 signed off: developer doc docs/game/theme-creator.md (with the W6 After diagram), the end-user text approved by the owner (hint line in the creator, Custom themes section of docs/game/themes.md, the phone page), five showcase shots (creator with web preview, with phone preview, import review with a refused theme, phone picker and preview sheet from the emulator), direct tests for customThemeSync, ContrastHints, the account blurb and the unreadable-storage read; final runs: game-client 325 suites 5249/5249, C# 1583 and 132, phone 4061, guards 241/241 (one pre-existing red guard fixed: CRLF in the compose file, test reader normalises line endings), tsc and lint clean, doc-impact 0 unresolved. Open for the final question: A13, E22 and the classifier proposals.
- 2026-12-05: Final question answered: high contrast becomes an official theme (Phase 28, replaces the checkbox), game colours are darkened on light themes (Phase 29), the four classifiers TH-09 to TH-12 were added. A34. Plan sign-off reopened until Phases 28 and 29 are green.
- 2026-12-05: Phase 28 signed off except the deferred emulator shot (28.8, Phase 30): High Contrast is a dark theme on both clients, the Accessibility checkbox and its two injected CSS blocks are gone, a stored flag is migrated once before the first render; game-client 327 suites 5271/5271, phone 249 suites 4065/4065, theme-check 25 of 25 at both widths, guards 241/241, tsc and lint clean. A35.
- 2026-12-05: Phase 29 signed off: game-coloured text in the opponent label and the chat is darkened on the five light themes (16 colours, same hue, at least 4.5 on every light surface) and untouched on the dark ones and in the terminal; live check 100 percent on 9 themes; game-client 328 suites 5284/5284, guards 241/241, tsc and lint clean. A36. Open: Phase 30 (deferred emulator shot of High Contrast on the phone).
- 2026-12-05: Phase 30 signed off: with the owner's go, the emulator session (emulator-5554, dev origins only, Metro started and stopped by the session) showed High Contrast in the phone's Dark list, its preview sheet, the picker with the Dark list marked Current and the row ticked, and Home in the theme; down --reset left nothing on the account. 28.8 ticked. Everything is ticked; the owner sign-off is the one box left.

## Plan sign-off

- [x] Every phase above is ticked (work, sign-off and heading boxes) (2026-12-05, Phase 30 done)
- [x] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved (2026-12-05, 18 already recorded)
- [x] The After diagrams are in the developer doc(s) (docs/themes/, mobile docs/features/) and match the built behaviour
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
- 2026-12-05: Phase 19 signed off (mobile): scripts, plugin cards, walkable areas, area import and the world map screen are on the theme; the map page chrome comes from the theme (map-chrome.ts) and is restyled in place when the theme changes (restyleMapHtml), the map surface stays dark by design. Emulator shots: Scripts and the trigger editor (Level 9), the world map list and the map (Level 9, Jungle Fever). Mobile 238 suites, 3957 tests, tsc clean, lint 0 errors (385 warnings, unchanged), codemod 31/31, doc-impact 0 unresolved. A Default map shot was not taken: Default equals the old page CSS byte for byte in a unit test. See A26.
- 2026-12-05: Phase 20 signed off (mobile): the book editor, organisations, home grid and cards, explore, directions, reference, more, auth callback and the themed text are on the theme: 255 sites by the codemod (extended, A27) plus hand fixes; the DSL preview is a dark island by design; the home grid status bar now follows the theme (every light theme had an unreadable clock). Emulator shots under Default and Sky High (home, book editor, more, organisations, directions, reference). Mobile 242 suites, 3968 tests, tsc clean, lint 0 errors (385 warnings, unchanged), codemod 32/32, doc-impact 0 unresolved. See A27.
- 2026-12-05: Phase 21 signed off: mobile docs/features/themes.md written (store, provider, makeStyles, codemod, palette copy and parity command, native chrome limits, dark islands, W4 and W5), the phone section and diagrams added to ShatteredArchive docs/themes/tokens-and-palettes.md; final runs green for both apps; five phone showcase shots. See A28. Phases 22-27 (the custom theme creator) remain.
- 2026-12-05: Phase 22 signed off: custom themes exist as validated data (customThemeTypes, customThemeDocument, customThemeStore, customThemeSkin, static custom.theme.scss), resolve through the registry like a built-in id and apply at run time; no picker entry, editor or sync yet. Deviations in A29 (parser in its own file, ActiveThemeId, revision on ThemeDefinition, MainContainer listener). Found and fixed on the way: an `in` look-up that let `toString` resolve to a function.
- 2026-12-05: Phase 23 signed off: Game > Settings > Theme Creator... opens the creator (themes in two lists, New from selected, Apply, Rename, Delete with confirm, token editor with undo/redo 50, contrast warnings that never block, live on the page when the theme is applied); the Graphics picker is now the same two-list component (owner instruction, A30). Found and fixed on the way: the editor window followed the theme it edited and became unreadable, so its chrome is fixed; the 600 px layout squeezed the editor. Deviations in A30; Phase 26 gains 26.7 (phone picker in two lists).
