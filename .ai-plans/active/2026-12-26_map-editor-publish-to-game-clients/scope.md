# Scope: Map editor: publish the saved map so the web game client and mobile client show it

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-26
Data classification of this work: internal (rules: docs/standards/data-classification.md, DRAFT: owner to confirm)

## What the work is

The map editor saves to its own working copy and publishes nothing. The web game client and the mobile client read the DSL site's published
slices (one gzip file per area plus a manifest), which the owner produces by running `publish-audited.mjs` and then commits to the DSL
repository. The item asks for a way, from the editor, to take a saved change to where those clients show it.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `apps/shattered-maps-server` | Holds the working copy per world; today mounts the DSL folder read-only and has no publish route or permission | change | `src/config.ts:25-26` (`dslWorldMapDir`, "a read-only mount"), `src/permissions.ts:20-30` (actions: flag, review-flags, accept, create, load, replace, delete; no publish) |
| `apps/shattered-maps-client` | A control for it in the editor header (Save to server exists, publish does not) | change | `src/neutral/service/serviceState.tsx` (save, reload, replace) |
| `services/shattered-maps-core` | Owns the publish step (strict read, slicing, manifest, refusal of a `candidates` folder) | change or reuse | `scripts/publish-audited.mjs:1-16` |
| `deploy/docker-compose.shattered-archive-experimental.yml` | The DSL folder is mounted `:ro` into the maps server | config | compose line 854 (`/world-map:ro`) |
| DSL repository (sibling) | The published folder lives in its `Server.Web.Public/wwwroot/data/world-map`; the owner commits it there | cross-repo | `publish-audited.mjs` `DEFAULT_OUT`; `docs/shattered-maps/app.md:328` |
| C# site, web game client, mobile client | Consumers of the published slices and `versionId` | consumer | `docs/shattered-maps/world-map-api.md` |
| Simulacrum world (`sandbox`) | Second world; its map reaches clients only on the local shape of the routes, with no production route | change or none | `docs/shattered-maps/world-map-api.md:351-355` |

## Stakeholders

- The owner: publishing is described in the docs as the owner's step, and production deploys are the owner's.
- Map editors (builder, manager, admin tiers): the people who would press it, if it is allowed for them.
- Players of the web game client and the mobile app: they see whatever is published.
- DSL repository maintainers: the folder is committed there and the data is private to that repository.
- Docs readers: `map-editor-server.md`, `world-map-api.md`, `continent-layout.md` and `user-guide.md` describe saving as publishing nothing.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| The working copy of the DSL map (private to the DSL repository) | Internal; private to the DSL repository, never committed here | Read, then written out as slices | New write path out of the editor's server into the DSL folder |
| Published slices and manifest | Public once deployed | Write | Written by the editor's server instead of by hand |
| Audit file (account ids and names) | Personal | Write | A publish would presumably be an audited action (not decided) |
| Room history and player records | Internal | Left out by the publish step | The editor's copy is reassembled from the published folder, so whether it holds what the private audited map holds is unknown |

## Inputs for sizing

Not sized: that is for a human. Counts: 2 publish scripts under `services/shattered-maps-core/scripts`; 12 files under `docs` and 20 under
`.ai-plans`/`.ai-plans-completed` name `publish-audited` (`grep -rl publish-audited`); 7 server actions in `permissions.ts`, none for
publishing; 1 read-only mount of the DSL folder; 2 worlds; 2 consumers (web game client, mobile client) plus the C# site; 1 sibling repository
touched; 6 unknowns below.

## Dependencies and order

- A decision on where a publish may reach (dev folder only, or production) and who may do it, before any design.
- A writable path from the maps server to the DSL folder, which is a deploy change (the mount is read-only on purpose).
- The existing `publish-audited.mjs` rules (audited layer only, strict check first, nothing written on failure) would have to hold.

## Risks and unknowns

- Whether the editor's working copy for the DSL (seeded from the published slices) is the same as the private audited map; publishing the
  editor's copy could drop data that only the private file holds.
- Whether the owner's layout and kind steps (`layout-continent`, `mark-kinds`) that run between import and publish are lost or kept.
- How the clients pick up a new `versionId` (the site caches `worldmap2.js` for a day; the cache of the mobile app is not looked at here).
- Production: the published folder ships with a production build; whether an editor-triggered publish can or should reach it is the owner's call.
- The Simulacrum has no production route for its map; what "publish" means for it is unknown.
- Concurrency: a publish while another editor saves, or two publishes at once, is not defined.

## Out of scope

Saving to the Builder's files, new map features, changing the published format, and deploying to production.

## Decisions for the human

1. **Where a publish may reach.** (a) Dev folder only: low blast radius, the owner still copies to production; (b) the folder the production build ships: the editor can change what players see, which needs a permission, an audit entry and a confirm.
2. **Who may publish.** (a) Manager or higher, like Replace; (b) owner only; (c) a new tier-gated action set separately.
3. **Which world(s).** (a) DSL only; (b) both, with the Simulacrum following its own local route shape.

## Decisions recorded (2026-12-26, by the owner)

1. Where a publish may reach: **the folder the production build ships** (not dev only). Consequence: an editor publish can change what players see after the next production build; needs a permission, an audit entry and a confirm. Production deploys themselves stay the owner's.
2. Who may publish: **builder and higher** (a lower bar than Replace, which is manager). Consequence: builders can change the published map; the confirm and the audit entry matter more.
3. Which world(s): not asked; planned as the DSL first, the Simulacrum following its own local route shape only if the plan finds it applies.
