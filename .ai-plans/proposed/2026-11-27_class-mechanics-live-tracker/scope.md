# Scope: Live tracker for class resources, timed states and marks on foes (stubs first)

Item: item.md · Type: proposal · Scoped against: release/dev @ a2d812d (working tree has other uncommitted work) · Date: 2026-11-27
Data classification of this work: personal (it reads the character class captured from gameplay; rules: docs/standards/data-classification.md, DRAFT)

## What the work is

The web game client gets a place for each class mechanic (numbered resources, timed states, marks on foes). They are
stubs: nothing reads game output for them and no value, format or message is assumed. The player can show or hide them.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/game-client` HUD shells | Where items would appear. The compact theme shells (wide and narrow) render vitals, two plugin widget slots and the affects block | change | `apps/game-client/src/components/hud/CompactLayoutShell.tsx:54-82`, `CompactLayoutShellNarrow.tsx:63-109` |
| `apps/game-client` default layout | The default theme has no widget slots; its affects block sits in the right sidebar | change or out of scope (decision 2) | `apps/game-client/src/components/RightSidebar.tsx:442` |
| HUD widget slots | Two slots, one owner each, content is one `{label, value, variant}`. Too narrow for a list of items as they are | change or not used | `features/hudLayout/hudWidgetRegistry.ts:12`, `types/types-client/src/plugins/plugin-base.ts:249-253` |
| Character identity | The class is known only from the player's own `score` output (`className`); GMCP `login_data` has no class field | consume | `features/plugins/core-plugins/world-time-and-identity.plugin.ts:24-27`, `hooks/useCharacterIdentity.ts:26` |
| Visibility settings | Two existing patterns: a per-block `localStorage` record, and plugin config (schema with boolean fields, saved with the installed plugins) | change | `components/AffectsBlock.tsx:8-14`, `hooks/usePlugins.ts:28-30`, `types-client .../plugin-base.ts:8-53` |
| Mechanic definitions | Served by the DSL app at `GET /api/agent/mechanics`. Nothing in this repository reads it | new (decision 1) | DSL `Server/Server.Dsl/Mechanics/ClassMechanics.cs` |
| `apps/web-server` | Only if the definitions are fetched: the class catalog reaches the client through a proxy route with cache and offline snapshot | new (decision 1) | `apps/web-server/src/index.ts:539-556`, `apps/game-client/scripts/extract-autoleveling-classes.mjs` |
| `shatteredarchive-mobile` | Not in this item (web first) | none | item.md |

## Stakeholders

- Players of the Chaos Weaver, Avenger, Jongleur, Pugilist, Gravebinder, Barbarian, Battlerager and Shadowknight
  classes and the Angel, Demon and Balanx forms: they see the items.
- Every other player: must not have unwanted items on screen.
- The owner: deploys production, including the DSL endpoint if the client depends on it.
- DSL app: source of the definitions.
- End-user documentation readers: no document for HUD items was found under `docs/themes/` (it covers writing themes)
  and `docs/plugins/` is empty.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Mechanic definitions (public game rules) | Public | Read (and cached if fetched) | none |
| Character class name from the score sheet | Personal (gameplay) | Read in the browser | already captured today; no new storage or sending asked for |
| Show / hide choices | Internal | Write, Store in the browser; sent with account sync if kept in plugin config | no character names needed |

## Inputs for sizing

Not sized: that is for a human.

- Mechanics to give a place: 17 (11 holders: 8 classes, 3 forms).
- Packages in this repository: `game-client`; also `web-server` if definitions are fetched, and `types-client` if the
  widget contract changes.
- Other repositories: DSL (already built, not deployed to production), none else.
- HUD shells that could show items: 2 compact shells, plus the default layout.
- Parsers, GMCP handlers or game-output matching: none.
- New endpoints: 0 or 1 (a web-server proxy). Migrations, ports, secrets, Dockerfiles: none found to change.
- Existing tests near the area: shell tests under `components/hud/` (`CompactLayoutShell*.test.tsx`, 3 files),
  `hudWidgetRegistry.test.ts`, `hudThemeStore.test.ts`, `themeRegistry.test.ts`, `characterIcon.test.ts`,
  `useCharacterIdentity.test.ts`.
- Completion gate applies (`apps/game-client/src/`): tests and fresh UI screenshots.

## Dependencies and order

- DSL phases 1-2 (definitions and endpoint) exist locally. Production does not serve them until the owner deploys.
- The world-map round-2 item is active with uncommitted changes in `apps/game-client`; this item should not be mixed
  into that work.
- Real parsing later depends on captured game output, which nobody has yet (not part of this item).

## Risks and unknowns

- The class is empty until the player types `score` or `sc`. Anything that chooses items by class shows nothing, or
  must offer all items, until then.
- Whether the score sheet prints `Angel`, `Demon` or `Balanx` as the class for those forms was not verified.
- A stub with no value can read as "zero" or as broken. What a stub displays is not yet decided.
- Hiding by default means players may never find the items; showing by default puts empty items on screen.
- `%A` and `%F` mean different things per holder; irrelevant to stubs, binding on later parsers.
- Whether plugin config is included in account cloud sync was read from a comment (`usePlugins.ts:28`), not traced.
- Related proposal `2026-11-26_class-buff-plugin-with-buff-commands` also works with active affects; not the same work.

## Out of scope

- Reading values from game output, prompt codes, GMCP affects or messages.
- Collecting samples or a capture mode.
- Warnings, sounds, automation.
- The mobile client.
- Changes to the definitions themselves.

## Decisions for the human

1. **Where the client gets its list of mechanics.**
   - From the DSL definitions through a web-server route with an offline snapshot: one source, but adds a route, and
     needs the DSL deploy (or the snapshot) in production.
   - A list written into the client: no server change, but it restates the definitions and can drift.
2. **Which layouts show them.**
   - All layouts, default included.
   - Compact themes only: default-layout players see nothing.
3. **What is shown before the player chooses.**
   - Only the current class's items, once the class is known, each hideable.
   - Nothing until the player switches items on.

## Decided (the owner, 2026-11-27)

1. Source: the DSL definitions, through a `web-server` route with a cache and an offline snapshot.
2. Layouts: all of them, the default layout included.
3. Before any choice: the current class's items appear once the class is known; each can be hidden, and any item can be
   switched on.

So `web-server` is affected (one new route and snapshot), and the default layout needs a place for the items.
The owner will size the item before a technical plan is made.
