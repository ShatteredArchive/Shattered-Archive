# Tokens and palettes

How a colour gets from one data file to every surface of the game client, and the checks that keep it
readable. Read [README.md](./README.md) first for the registry engine; this page is the colour layer on top of it.

Ten themes are built this way: Level 9, Dungeon Keep, Level 1, Level 3, Overworld, Death Mountain, Powder Punch,
Sky High, Lilac Dusk and Jungle Fever. Default and Slate & Amber are not generated and look exactly as they did before.

## The pieces

| File | What it is |
|---|---|
| `features/hudLayout/themePalettes.json` | One entry per generated theme: `label`, `terminal`, `hud` (7 keys), `ui` (every token). The single source of colour. |
| `features/hudLayout/themePalettes.ts` | Types, `PALETTE_THEME_IDS`, `getPalette(id)` and `validatePalette` (a missing key or a malformed colour throws, naming the palette and the key). |
| `features/hudLayout/themeTokens.json` | The vocabulary: the `ui` token names with their roles, and the `hud` variable names. Read by the scripts below and by `themeTokens.ts`. |
| `scripts/generate-theme-skins.mjs` | Writes `styles/hud/themes/<id>.theme.scss` from a palette. `pnpm generate:theme-skins` writes, `pnpm check:theme-skins` fails on a stale or missing file. |
| `styles/hud/themes/_hudSkin.scss` | The shared mixin with every HUD rule; a generated skin sets variables and includes it. |
| `scripts/tokenize-scss-colors.mjs` | Rewrites a stylesheet's colours into `var(--sa-ui-<token>, <old literal>)` (`--report`, `--dry-run`, `--write`). |
| `scripts/verify-scss-tokens.mjs` | Proves that tokenising changed no colour: every file, read with the fallbacks, equals the same file at `HEAD`. |

A generated skin is a gated block of custom properties and nothing else:

```scss
:root[data-hud-theme='level-9'] {
  color-scheme: light;
  --sa-accent: #1a2bb8;            // HUD names
  --sa-ui-bg: #c0c0c6;             // UI tokens
  --sa-ui-scheme: light;
  @include hudSkin.skin;
}
```

Importing it has no effect until `data-hud-theme` is set, and a stylesheet reads a colour as
`var(--sa-ui-surface2, #181818)`, so with no theme (or Default, or Slate & Amber) the fallback, the old literal, is used.

## Two name layers, never mixed

- **`--sa-ui-<token>`** is for every modal, menu and window. The tokens are `bg`, `surface1` to `surface3`, `strong`, `text`,
  `textMuted`, `textDim`, `textInverse`, `borderSubtle`, `border`, `borderStrong`, `accent`, `danger`, `ok`, `warn`, the three RGB
  triplets `shade-rgb`, `tint-rgb`, `accent-rgb` (used as `rgb(var(--sa-ui-tint-rgb, 255 255 255) / 0.12)`) and `scheme`.
- **`--sa-accent`, `--sa-accent-glow`, `--sa-panel-bg`, `--sa-panel-border`, `--sa-shell-bg`, `--sa-warning`, `--sa-critical`,
  `--sa-terminal-bg`** belong to the HUD shell skin. A new UI token never reuses one of them (edge case TH-06: Slate & Amber already
  sets them, so a reused name would repaint it).
- **`--sa-island-bg`, `--sa-island-border`, `--sa-island-accent`** are for a window that sits over a picture whose colours are fixed
  (the world map). A dark theme passes its own panel colours; a light theme passes the dark Default pair (`#121212`, `#2b2b2b`) and an
  amber accent, so the map stays dark and legible. Other windows over fixed pictures should read these too.

## What a stylesheet may do with a colour

- Neutral backgrounds and text map to `surface*`, `strong`, `text*`, `border*` by lightness (the roles in `themeTokens.json`).
- Pale text made for a dark page maps to a **semantic** token, never a neutral one: pale blue to `accent`, green to `ok`, red to
  `danger`, amber to `warn`. On a light theme the old literal (`#88ccff`) would be 1.1 to 1.9 to 1 on the page.
- Text on a **fixed** fill (a dark red danger button, a badge, a callout) keeps its literal colour: mark the line
  `// theme-keep: <why>` so the tokeniser leaves it. Text on a fill that follows the theme uses the theme's token; a primary button is
  the `accent` fill with `textInverse`.
- A line added for a theme that did not exist before carries `// theme-added`, so `verify-scss-tokens` skips it when it compares colours
  with `HEAD`.
- A component stylesheet never **sets** a `--sa-ui-*` variable (only a skin does), and a name that is not in `themeTokens.json` fails
  `verify-scss-tokens`.

## Contrast floors

`themePalettes.test.ts` computes WCAG contrast for every palette and fails the build below these floors, because a real-browser audit of
Level 9 found text at 1.05 to 3.6 where the first floors did not look:

| Colour | On | Floor |
|---|---|---|
| `text`, `textMuted`, `textDim` | `bg`, `surface1` to `surface3`, HUD `shellBg` and `panelBg` | 4.5 |
| `accent`, `danger`, `ok`, `warn` | `bg`, `surface1`, `surface2`, HUD `panelBg` | 4.5 |
| the same four | `surface3`, HUD `shellBg` (fills and large text) | 3 |
| `textInverse` | `strong` and `accent` | 4.5 |
| HUD `accent`, `warning`, `critical` | HUD `panelBg` | 4.5 |
| HUD `accent` | HUD `shellBg` | 3 |
| `tint-rgb` (it is used as text at 0.92 alpha) | `bg`, `surface1`, `surface2`, HUD `panelBg` | 4.5 |
| terminal foreground | terminal background | 7 |

**High Contrast** goes further: its test asserts 7 (AAA) wherever the table says 4.5 and 4.5 wherever it says 3, and its borders are white. It is the theme that replaced the Accessibility checkbox "Prefer high contrast UI" (plan amendment A34); `features/accessibility/highContrastMigration.ts` moves a player who had the old flag on, once, before the first render.

When a colour fails, move its HSL **lightness** only (keep hue and saturation) so the theme keeps its identity; for a failing `tint-rgb`
use the `text` triplet. A new token needs a value in every palette (the first test of the file asserts it).

## Game colours on a light theme

The opponent label and the chat show the game's own ANSI colours on the page. `features/hudLayout/themeAnsiLight.json` maps the 16 colours ansi-to-html writes to darker ones of the same hue; every **light** skin sets them as `--sa-ansi-0` to `15` (the generator writes them, a custom theme gets them from `customThemeVariables`) and the shared mixin in `_hudSkin.scss` applies them inside `[data-ansi='themed']`. `themeAnsiLight.test.ts` holds each to 4.5 on every surface of every light palette; `theme-ansi-light-check.mjs` (browser-test) reads the computed colours in the live client for all light and four dark themes. The terminal is not touched. See gotchas.md 19.

## The terminal

Every shipped theme sets the terminal to black (`#000000`) on light grey (`#e0e0e0`), an owner decision; the field exists in the palette so
a theme could differ. `loadStyles` calls `setActiveTerminalColors` (`features/terminal/terminalColors.ts`); the store announces
`shatteredarchive:terminal-colors-changed` only when the colours really change, and `useTerminal` sets `term.options.theme`, so an open terminal
repaints without losing its scrollback. The ANSI colour palette is not themeable on purpose; game-coloured text keeps the colours the game
sent, so on a light page it is data, not a theme defect.

## Adding a theme from a palette

1. Add an entry to `themePalettes.json` (copy the nearest palette; every `ui` token and `hud` key is required) and its id to
   `PALETTE_THEME_IDS` in `themePalettes.ts`.
2. `pnpm generate:theme-skins` writes `styles/hud/themes/<id>.theme.scss`.
3. Append the id to `HUD_THEME_IDS` in `hudThemeStore.ts` and add one line to `THEME_REGISTRY`:
   `'<id>': generatedTheme('<id>', () => import('../../styles/hud/themes/<id>.theme.scss'))`. The label and terminal colours come from the
   palette and the shells are the compact pair; the Theme picker lists the registry, so nothing else is needed.
4. Add the id to `GENERATED_THEMES` in `themeRegistry.test.ts` and in `MainContainer.themeDurability.test.tsx`.
5. `pnpm --filter @shatteredarchive/game-client test`: the palette floors, the registry agreeing with the id list and the palettes (E9) and
   the durability cases run for the new id.
6. Live: with the dev client up, `node C:/Projects/Shattered-AI/tools/browser-test/theme-check.mjs --theme <id> --out <folder> --prefix <name>`.
   It checks a cold load (no frame shows the shell before the theme's tokens), a live switch from the picker with the Graphics modal open,
   both widths, the footer label, a select's `color-scheme`, text contrast on the HUD and three windows, and then opens 25 surfaces
   (menus, modals, the six Autopilot steps, Scripting Help) and fails any text the theme makes harder to read than Default. It exits 1 on a
   console or page error. `theme-computed-snapshot.mjs --theme default|slate-amber --width 1440|600 --out <file>` records every computed colour
   so `--compare a.json b.json` proves the two older themes did not move.

## The workflows as built

### W1: choosing a theme

```mermaid
flowchart TD
  A["Settings, Layout: Theme select, options from THEME_REGISTRY"] --> B["setHudThemeId(next), valid ids from HUD_THEME_IDS"]
  B --> C["event shatteredarchive:hud-theme-changed"]
  C --> D["MainContainer: resolveActiveTheme(id, width)"]
  D --> E["lazy loader awaits the theme skin, then the compact shell"]
  E --> F["loadStyles sets data-hud-theme and the terminal colours"]
```

### W2: the colour of a modal or menu

```mermaid
flowchart LR
  A["Modal stylesheet"] --> B["var(--sa-ui-token, old literal)"]
  B --> C{"data-hud-theme skin sets the token?"}
  C -- "no (Default, Slate and Amber)" --> D["fallback: identical to before"]
  C -- "yes (generated themes)" --> E["palette value"]
```

### W3: terminal colours when the theme changes

```mermaid
flowchart TD
  A["loadStyles for the active theme"] --> B["setActiveTerminalColors"]
  B --> C["event shatteredarchive:terminal-colors-changed"]
  C --> D["useTerminal listener sets term.options.theme"]
  E["useTerminal creates the xterm"] --> F["initial colours read from the store"]
  D --> G["panel background follows --sa-terminal-bg"]
```

### W4: where a palette goes

```mermaid
flowchart LR
  A["themePalettes.json"] --> B["generate-theme-skins.mjs"]
  B --> C["styles/hud/themes/id.theme.scss"]
  C --> D["game client, loaded before the shell"]
  A --> E["getPalette: label and terminal colours"]
  E --> F["THEME_REGISTRY via generatedTheme"]
```

## The phone

The phone app (`shatteredarchive-mobile`, `dsl-client`) shows the same eleven themes plus Default. It cannot import this workspace, so it carries a **copy** of `themePalettes.json` at `features/theme/theme-palettes.json`, written and checked by `scripts/check-theme-palette-parity.mjs`:

```
node scripts/check-theme-palette-parity.mjs --write   # copy the file into ../shatteredarchive-mobile/dsl-client
node scripts/check-theme-palette-parity.mjs           # check only, exit 1 on a difference (run by pnpm test:guards)
```

Change a palette here, run `--write`, and the phone has it; the phone validates every palette when it loads (a missing key or a colour that is not `#rrggbb` throws naming the palette and key). The phone's tokens are the same names as the `--sa-ui-*` tokens, asked for with the old literal as the fallback (`t.c('surface2', '#252526')`), so Default is unchanged there too. `scripts/tokenize-mobile-styles.mjs` converts a phone screen to tokens mechanically and `--verify`s that Default did not move; its tests run in `pnpm test:guards`. The terminal is black on the phone in every theme, as on the web. How the phone store, provider, `makeStyles`, the native chrome limits and the dark islands (terminal, world map surface, DSL preview, the website frame) work is in the mobile repository's `docs/features/themes.md`.

### W4 on the phone: where a palette goes

```mermaid
flowchart LR
  A["themePalettes.json"] --> E["check-theme-palette-parity.mjs --write"]
  E --> F["mobile features/theme/theme-palettes.json copy"]
  F --> G["buildPalette validates, PALETTES"]
  G --> H["AppThemeProvider and makeStyles"]
```

### W5: choosing a theme on the phone

```mermaid
flowchart TD
  A["App starts"] --> B["loadThemeIdWithRetry from AsyncStorage"]
  B --> C["AppThemeProvider: Default until the read succeeds"]
  C --> D["screens call useStyles and useAppTheme"]
  E["Settings: Theme picker"] --> F["saveThemeId: refused until loaded, then stored in order"]
  F --> C
  C --> G["ThemedNavigation: navigation theme and status bar from the palette"]
```

## Where the tests are

`themePalettes.test.ts` (shape and floors), `themeRegistry.test.ts` (shells, boundary at 900 and 901, terminal colours, label, registry
equals id list equals palettes), `MainContainer.themeDurability.test.tsx` (a live switch keeps the connection and passes the label),
`hudThemeStore.test.ts` (ids round-trip, an unknown id falls back to Default), `themeSkins.test.ts` (every skin is gated),
`scripts/generate-theme-skins.test.mjs`, `tokenize-scss-colors.test.mjs` and `verify-scss-tokens.test.mjs` (run by `pnpm test:guards`).
