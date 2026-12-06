# Theme Creator (custom themes)

Developer note on the custom colour themes: the window that makes them, how they are stored, applied, exported, imported and synced, and how the phone app reads them.
Work item `2026-12-04_four-new-themes-level-9-and-more` (Phases 22 to 27). The built-in themes and the token layer are in `docs/themes/tokens-and-palettes.md`; the end-user page is `docs/game/themes.md`; the phone side is `docs/features/themes.md` in `shatteredarchive-mobile`.

## What it is

A player makes a colour theme in the game client (Game, Settings, Theme Creator), sees it in two previews (a miniature of the game client and a phone-shaped frame of the phone app) before applying it, and can export it as text, import text from a friend, and keep it in their account so it follows them to other browsers and to the phone.

- The **game client** is the only editor. The **phone** loads the account's themes read-only, previews them and applies them; it can also add pasted text, and has no editor.
- A custom theme is a palette of exactly the same shape as a built-in one (`label`, `hud`, `ui`, `terminal`), so one validator (`validatePalette` in `themePalettes.ts`) and one skin writer serve both.

## Files (game-client, `apps/game-client/src/`)

| File | Holds |
|---|---|
| `features/hudLayout/customThemeTypes.ts` | `CustomTheme`, the `custom-<uuid>` id rule (`isCustomThemeId`, `makeCustomThemeId`), `cleanThemeName`, the file format constants and the caps |
| `features/hudLayout/customThemeDocument.ts` | the strict reader (`sanitizeCustomTheme`), the file parser (`parseCustomThemeDocument`, with a reason for every refusal) and `serializeCustomThemeDocument` |
| `features/hudLayout/customThemeStore.ts` | the local list (`shatteredArchive.customThemes.v1`), the not-loaded rule, `upsertCustomTheme`, `removeCustomTheme`, `subscribeCustomThemes`, `CUSTOM_THEMES_CHANGED_EVENT` |
| `features/hudLayout/customThemeMerge.ts` | `planMerge` (the import and sync rules), `applyMergePlan`, `themesFromCloud` |
| `features/hudLayout/customThemeSync.ts` | `prepareThemesForSave` and `loadThemesFromCloud`, called by the Account window (`useAccountModal.ts`) |
| `features/hudLayout/customThemeSkin.ts` | `customThemeVariables`, `customThemeCss`, `applyCustomTheme` (one `<style id="sa-custom-theme">` with the palette's `--sa-ui-*` variables) |
| `features/hudLayout/hudThemeStore.ts` | `ActiveThemeId = HudThemeId or CustomThemeId`; `getHudThemeId` returns an existing custom id or `default` |
| `features/hudLayout/themeRegistry.ts` | `resolveActiveTheme` keeps one definition per custom theme and edit (`revision` = `updatedAt`) so an edit re-applies |
| `features/hudLayout/themeGroups.ts` | the Light themes and Dark themes grouping, by each palette's `ui.scheme` |
| `features/hudLayout/themeEditorModel.ts`, `themeEditHistory.ts`, `themeContrast.ts` | the editor's token list, undo and redo (50 steps), the contrast rules (shared with `themePalettes.test.ts`) |
| `features/hudLayout/themeMobileRoles.json` and `.ts` | which palette key is behind each phone colour role (the phone preview and the phone's own sheet read the same table) |
| `components/ThemeCreatorModal.tsx`, `components/themeCreator/*` | the window: `ThemeGroupPicker`, `TokenEditor`, `ContrastHints`, `PreviewPane` (`WebPreview`, `PhonePreview`), `ThemeTransfer` (Share), `creatorChrome.ts` |
| `styles/hud/themes/custom.theme.scss` | the static rules under `hudSkin.skin = 'custom'` |

Server (sibling repo `DSL`): `Server.Dsl/AgentApi/CustomThemeRecords.cs` (strict validation), `Server.Datastore/Models/CustomThemesModel.cs`, `Constants.TABLE_CUSTOM_THEMES`, three actions in `UserContentController.cs`.

## Rules worth knowing before you change anything

- **The id.** A custom id is `custom-` plus a lower-case UUID. No built-in id starts with `custom-`, so the two can never clash (E9). Built-in look-ups use `hasOwnProperty`, never `in` (an id such as `toString` once resolved to a function).
- **One attribute value.** Every custom theme shares the single `hudSkin.skin` value `custom`. The SCSS is static (`custom.theme.scss`); only the variables are written at run time, into one style element. A new custom theme therefore needs no new stylesheet and no build.
- **Not loaded is not empty.** If the browser refuses to read the saved list (private mode, quota), the store reports "not loaded" and refuses every change, instead of treating it as an empty list and overwriting it later. A corrupt value is copied once to `...v1.broken` before it is replaced.
- **A deleted active theme becomes Default at once** (E16): `MainContainer` listens to `CUSTOM_THEMES_CHANGED_EVENT` and re-reads the stored id. The stored choice is left alone when the list could not be read.
- **Untrusted data.** Pasted text, a file and the account's answer all go through `sanitizeCustomTheme`: a fresh object is built from the known keys only (`__proto__`, `constructor` and extra keys are dropped), every colour is checked, the name loses control characters (C0 and C1) and is cut to 40 characters. A leading byte order mark is stripped. One bad theme is refused with a reason and its siblings are kept (E13).
- **The creator window is not drawn in the theme it edits.** `creatorChrome.ts` gives the window fixed `--sa-ui-*` values, because a theme with a dark page and dark text made the editor's own labels unreadable. The page behind the window still shows the edited theme. Any new window that edits a theme must do the same.
- **The previews are fixed miniature markup**, not the live components (those read the page's theme and need game data). The web preview carries the draft as inline custom properties on its own element (`customThemeVariables`), so the page, the style element and the stored id are untouched. The phone preview draws only from `themeMobileRoles.json`.
- **Default and Slate & Amber have no palette**, so "New from selected" on either starts from Dungeon Keep, and "Compare with" lists only themes that have a palette.

## The file format and its caps

```json
{ "format": "shattered-archive-themes", "version": 1, "themes": [ { "id": "custom-...", "name": "...", "palette": { "label": "...", "hud": {}, "ui": {}, "terminal": {} }, "updatedAt": 0 } ] }
```

- `format` must match; a `version` newer than this client knows is refused whole (the file is not guessed at); a file with more than 30 themes, no list, bad JSON or over 256 KiB is refused whole, with its own message. Add a version by adding a reader for the old one, never by loosening the strict reader.
- Caps, in `customThemeTypes.ts`: 30 themes, 40 characters per name, 256 KiB (262,144 characters) for the whole text. The server enforces 30 and 40 as well.
- Colours: `#rrggbb` (and `accentGlow` as `rgba()`), `r g b` triplets for `shade-rgb`, `tint-rgb`, `accent-rgb`, and `scheme` of `dark` or `light`. The token lists are a contract with `themeTokens.json` and `HUD_PALETTE_KEYS`; the C# lists (`HudKeys`, `UiHexKeys`, `UiTripletKeys`, `TerminalKeys`) are a third copy, so a token added in the client must be added to the server first or the whole upload fails with a 400.

## Merge rules (import, and account Save and Load)

`planMerge` computes the plan and the window shows it before anything is written. Per incoming theme:

| Case | Import | Account sync |
|---|---|---|
| id not here | added | added |
| same id, same content | skipped (already here) | skipped |
| same id, newer `updatedAt` | replaces | replaces |
| same id, older or equally old, different | kept as a second theme named `<name> (imported)` with a fresh id | the local copy is kept (so repeated syncs never multiply copies) |
| over 30 | skipped with the reason | skipped |

Nothing is ever deleted by a merge. Account Save reads the cloud first, folds the cloud themes into this device and uploads the union, so a device that never loaded cannot wipe another device's themes (CLOUDSYNC-02). Save stops before uploading when the cloud holds a theme this client cannot read, when the union is over 30, or when this browser will not let the client read its saved themes.

## The sync endpoint

`GET`, `PUT` and `DELETE` on `/api/user-content/themes`, whole collection like the other user-content collections, authenticated by the account token. `PUT` takes a JSON array of themes and replaces the collection; it answers 400 with the first reason when the array is over 30 or any entry fails `CustomThemeRecords.TryValidate` (an unknown field, a bad colour, a bad id, a name over 40 characters or with a control character). The table `custom_themes` is created at start by AppManager. The phone only ever issues `GET`.

## The phone

`shatteredarchive-mobile/dsl-client/features/theme/` holds a port (not a copy; the phone cannot import the workspace) of the parser and merge rules in `custom-theme-types.ts`, the stored list in `custom-theme-storage.ts` (`theme:custom`, each theme with a `source` of `account` or `paste`), the read in `account-themes.ts` over `cloud-sync.ts` `loadCustomThemesFromAccount`, and `theme-roles.ts` (`resolveRoles` over `theme-mobile-roles.json`). A change to the game client's palette keys must be made in the client, the phone's reader and the server's `CustomThemeRecords`. `scripts/check-theme-palette-parity.mjs` checks the palettes file and the roles file against their phone copies (`--write` copies them).

## Workflow (W6, as built)

```mermaid
flowchart TD
  M["Game, Settings, Theme Creator"] --> E["Token editor with contrast hints"]
  E --> P["Web and phone previewers, drawn from the draft"]
  E --> S["Custom theme store, custom-uuid ids"]
  S --> K["Run-time skin: one style element, skin value custom"]
  S --> X["Export and import text, strictly validated, merge plan shown first"]
  S --> U["Account Save: cloud read first, union uploaded"]
  U --> API["PUT api/user-content/themes, validated and capped"]
  API --> L["Account Load: merged by updatedAt"]
  L --> S
  API --> MB["Phone: Get my themes, read-only GET"]
  X --> MB2["Phone: pasted text, reviewed before Add"]
  MB --> PV["Phone preview sheet, then Apply"]
  MB2 --> PV
```

## Tests

Game client: `customThemeTypes`, `customThemeDocument`, `customThemeStore`, `customThemeMerge`, `customThemeSkin`, `themeEditorModel`, `themeEditHistory`, `themeContrast`, `themeGroups`, `themeMobileRoles`, `themeRegistry.custom` (each `*.test.ts` beside its file), `components/ThemeCreatorModal.test.tsx` and `components/themeCreator/*.test.tsx`, `useAccountModal` (the theme steps of Save and Load). Server: `CustomThemeRecordsTests.cs`. Phone: see `docs/features/themes.md`. Run the game client's with `pnpm --filter game-client test`.
