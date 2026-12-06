# Scope: Four new themes Level 9, Powder Punch, Sky High and Jungle Fever

Item: item.md · Type: proposal · Scoped against: release/dev @ 36a603ea · Date: 2026-12-04
Data classification of this work: internal (rules: docs/standards/data-classification.md, DRAFT — owner to confirm)

## What the work is

Add four new selectable themes (Level 9, Powder Punch, Sky High, Jungle Fever), each defined by a mood and a colour family given in
`item.md`. The request ended mid-sentence ("I want to consider if there is a way"), so one part of the intent is unrecorded.
Owner decisions of 2026-12-04 (recorded under Decisions): the themes apply to the game client AND the mobile app; the game client reuses
the compact shell; a theme's colours reach HUD panels, modals and menus; the engine gains a per-theme terminal-colour option, which is
built and tested first, and these four themes then use black.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client` theme registry | One `THEME_REGISTRY` entry per theme (id, label, shell, optional narrow shell, `loadStyles`, `onActivate`) | change | `src/features/hudLayout/themeRegistry.ts:53-69` (two entries today: `default`, `slate-amber`) |
| `apps/game-client` theme id store | `HudThemeId` union and the `VALID` list each hold the two current ids and must list the new ones | change | `src/features/hudLayout/hudThemeStore.ts:3` and `:6` |
| `apps/game-client` Settings UI | The Theme `<select>` has its two `<option>` elements hard-coded, not read from the registry | change | `src/components/GraphicsSettingsModal.tsx:299-300` |
| `apps/game-client` theme skins | One skin file per theme, gated behind `:root[data-hud-theme='<id>']`; the only existing skin is 86 lines with 4 colour tokens | new | `src/styles/hud/themes/slateAmber.theme.scss:9-14` |
| `apps/game-client` shells | A shell is needed per theme: reuse an existing one or build new ones | new or reuse | `src/components/hud/` holds `DefaultThemeShell.tsx`, `CompactLayoutShell.tsx`, `CompactLayoutShellNarrow.tsx` |
| `apps/game-client` terminal | xterm colours are set in code and independent of any theme: background `#000000`, foreground `#e0e0e0` | possibly change | `src/hooks/useTerminal.ts:80-83` |
| `docs/themes/` | Developer docs for the theme engine; they would gain or change entries | change | `docs/themes/README.md`, `creating-a-theme.md`, `gotchas.md` |
| `apps/game-client` AI indexes | `.ai-context` for `features/hudLayout` states the id union is `'default' \| 'slate-amber'` | change | `src/features/hudLayout/.ai-context:1` |
| `apps/game-client` modals and menus | Owner wants theme colours to reach modals and menus; their colours are hard-coded per `.module.scss` file and have no theme hook today | change | 45 `.scss` files under `src/`, 1369 hex literals; 11 CSS custom property declarations |
| Mobile app (`shatteredarchive-mobile/dsl-client`) | Owner wants the themes there too. It has light and dark colour sets only, no selectable theme, no theme setting in the settings tab | new (a theme concept, a setting, the four palettes) and change (screens' hard-coded colours) | `constants/Colors.ts:9-26` (two sets, 6 keys each); `hooks/useThemeColor.ts:9-21` (picks by light or dark); no `theme` match in `app/(tabs)/settings.tsx` |

Not found to be affected (checked, no theme-engine reference): `apps/web-client/src` has no match for the HUD theme names.
`apps/scrum-poker-client` has its own `ThemeToggle.tsx`; not opened, and not part of the request.

## Stakeholders

- **Players using the game client:** pick a theme in Settings, Layout. They see the result live, no reload.
- **Owner:** names, palettes and the unfinished question.
- **Developers adding themes later:** `docs/themes/` is the guide they follow; it has one statement that the code contradicts (see Risks).
- **Mobile app users and owner of the mobile repo:** only if the themes are also meant for mobile (unknown).
- **Documentation:** developer docs exist (`docs/themes/`, 3 files). End-user help text for themes was not searched for; whether one exists is unknown.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Selected theme id, in browser `localStorage` under `shatteredArchive.hudTheme.id.v1` | Internal (a UI preference, no personal data) | Read, Write, Store | Four more accepted values. An id not in `VALID` falls back to `default` (`hudThemeStore.ts:14-21`), so ids must be added there or a saved choice is silently ignored |
| Colour values in skins | Public | none at runtime | none |
| Level 9 reference image link | Public | none | Used only as a design reference |

No account, character, log or credential data is involved.

## Inputs for sizing

Not sized: that is for a human. Countable facts:

- New themes requested: 4. Existing themes: 2 (`default`, `slate-amber`). Existing skin files: 1.
- Places that list the theme ids by hand: 3 (`hudThemeStore.ts:3`, `hudThemeStore.ts:6`, `GraphicsSettingsModal.tsx:299-300`), plus the registry itself.
- Existing theme-related test files: 4 — `themeRegistry.test.ts` (63 lines), `hudThemeStore.test.ts` (21), `GraphicsSettingsModal.test.tsx` (uses theme store), `MainContainer.themeDurability.test.tsx` (278). Command: `Glob` on `features/hudLayout/**` plus `Grep` for `hudTheme`.
- Existing shells: 3 components (default, compact, compact narrow). `slate-amber`'s skin targets 15 `sa-hud-*` class mentions.
- Colour literals in the game client's stylesheets: 1369 hex values across 45 `.scss` files (`grep -rhoE "#[0-9a-fA-F]{3,8}\b" --include=*.scss`), against 11 CSS custom property declarations. A theme skin can only override what has a stable `sa-hud-*` hook or a `--sa-*` variable.
- Theme-engine docs: 3 files in `docs/themes/`.
- Mobile (`dsl-client`): 540 `.ts`/`.tsx` files; 877 six-digit hex literals across 86 files in `app`, `components`, `features`, `constants`, `hooks` (`grep -rhoE "#[0-9a-fA-F]{6}\b"`); only 7 files use `useColorScheme` (`grep -rl`); 2 colour sets in `Colors.ts`. A separate repo, with its own pnpm, jest and emulator-test rules (`docs/claude/emulator-testing.md`).
- Terminal colours: 2 values set in code (`useTerminal.ts:80-83`); the ANSI 16-colour palette is not set there, so it is xterm's default. The terminal instance is created once and kept across theme switches (`gotchas.md` #1), so a per-theme change has to be applied to the live instance.
- Unknowns: 7 (see below).
- Deploy surface: none beyond the normal game-client build; no Dockerfile, nginx, port, migration or env change identified.

## Dependencies and order

- Owner's stated order for the terminal: build the per-theme terminal-colour option, test it, then give all four themes black.
- Mobile follows the finish-web-first rule in the owner's working notes: the game-client themes are done before they are ported to mobile. This is a standing preference, not re-asked here.
- The theme engine (`.ai-plans-completed/completed/20260920-0005-hud-theme-engine.md`) is already built and in use.
- Palette values for Level 9 depend on the reference image, which I did not open (see Unknowns).
- If the unfinished sentence means a shared-palette or data-driven way to define themes, that decision comes before any of the four themes, because it changes how each one is built.
- A theme that auto-enables a plugin needs the plugin registered first; no new theme is described as needing one.

## Risks and unknowns

1. **The unfinished sentence.** What the owner wanted to consider is not recorded.
2. **Doc and code disagree.** `docs/themes/creating-a-theme.md` says the Settings Theme `<select>` "already iterates whatever's in `THEME_REGISTRY`" and no second place needs editing. The code has the options typed by hand (`GraphicsSettingsModal.tsx:299-300`), and `hudThemeStore.ts` keeps its own `VALID` list. Someone following the doc would add a registry entry and see no new choice.
3. **Terminal colours.** xterm's background and foreground are fixed in code (`useTerminal.ts:80-83`), and `gotchas.md` #4 ties the terminal panel's background to the terminal's fill, so a themed terminal colour also changes that panel rule. The owner wants the option built and tested, with these four themes then using black. What "tested" includes (readability of the game's ANSI colours on a non-black background) is not defined, and the option has no theme using it afterwards, so its test would use a test-only palette.
4. **Reach of a skin.** The existing skin covers the compact HUD panels, vitals, room row, chat, affects, the command input focus and widget slots. The owner wants modals and menus too, which today are styled with hard-coded colours (1369 hex values across 45 files). Which modals and menus count as "reached", and whether the legacy Default shell is included, is not stated. A modal opened while a theme is active would need to follow the theme, and every modal's own background, text and border colours are currently independent of it.
5. **Level 9 palette.** The reference is one image URL I did not fetch or open. The exact colours, and whether the owner wants pixel-sampled values or an interpretation, are unknown.
6. **Mobile design.** Mobile has no theme concept beyond light and dark and no mobile equivalent of the compact shell was identified. How a selected theme maps onto mobile screens (each of the 86 files with hard-coded colours, or a shared palette layer) is not known. Mobile also needs a place to choose the theme; none exists today.
7. **Accessibility.** Contrast of the soft Powder Punch palette and the light themes was not assessed. An accessibility settings modal exists (`AccessibilitySettingsModal.module.scss`); its interaction with themes is unknown.
8. **Narrow viewport.** A theme without its own narrow shell reverts to `default` below 900px (`themeRegistry.ts:90-96`; `gotchas.md` #10), so a theme with real identity needs a narrow variant or accepts that.

A wrong assumption on item 3 or 4 changes the amount of styling and possibly shell work; a wrong assumption on item 6 adds a second codebase.

## Out of scope

- Changes to the `default` or `slate-amber` look, `MainContainer.tsx`'s shell selection, or the terminal's emulation. (Theme reach into modals and menus is requested, so it can touch shared styles; whether `default` and `slate-amber` change appearance because of it is a question for the plan: an unthemed modal should keep its current look.)
- Player-created themes or a theme editor (not requested, unless the unfinished sentence turns out to mean it).
- Apps other than the game client and the mobile app (web-client, scrum-poker, mud-builder and the rest).
- Sound, music, imagery or icons for Level 9 beyond colours (the game's music is mentioned as inspiration only).

## Decisions for the human

Answered by the owner on 2026-12-04:

1. **Where do the themes apply?** Game client and the mobile app. Consequence: a second repo and a second theming system are involved.
2. **What is the layout basis?** Reuse the Slate & Amber compact shell (colours only) in the game client. Consequence: the new themes differ by skin only and inherit its layout and its narrow variant.
3. **How far does a theme reach?** HUD panels plus modals and menus. Consequence: needs a way to override the hard-coded colours that currently have no hook.
4. **Light themes and the terminal.** The engine gains a per-theme terminal-colour option, which is built and tested; these four themes then use black. Consequence: a change to terminal setup that applies to the live terminal on a theme switch.

Answered during `/tech-plan`, 2026-12-04:

5. **The unfinished sentence.** One shared palette file: each theme's colours live in one data file that feeds the game-client skin and the mobile palette, with a parity check that the two copies match. Palettes are data, so a later theme editor stays possible but is not part of this work.
6. **Mobile reach.** The whole app, in phases by screen group, each phase shippable and verified on the emulator; the owner can stop after any phase.
7. **How modals and menus follow a theme.** Colour tokens with fallbacks: each hard-coded colour becomes `var(--sa-ui-<token>, <original literal>)` through a reviewed script, so the Default look is unchanged.
8. **End-user documentation.** An in-app hint in each app plus `docs/game/themes.md` (game client) and `docs/features/themes.md` (mobile repo).
