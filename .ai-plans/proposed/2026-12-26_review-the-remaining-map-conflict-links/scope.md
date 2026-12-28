# Scope: Review the 47 conflict links left in the published world map

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ 522b0ef2 · Date: 2026-12-26
Data classification of this work: Internal (rules: docs/standards/data-classification.md, DRAFT: the owner has not yet confirmed it)

## What the work is

The published (audited) DSL world map holds 47 links in the `conflict` state. The route planner never crosses such a link, so each one can
force a detour or hide a path. The work is to look at each link against the game logs and the room data, and confirm it, correct it or
remove it, then publish the audited map locally. The production publish stays the owner's.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| Local published map folder (`.../DSL/GameLogs/ShatteredArchive/Docker/copilot-server/world-map/audited`, outside the repo) | The data being reviewed and rewritten: 47 conflict links among its `links` | change | counted with `readPublishedFolder` (`services/shattered-maps-core/scripts/published-folder.mjs`); see Inputs for sizing |
| `services/shattered-maps-core/scripts` (`publish-audited.mjs`, `build-audited.mjs`, `apply-audit.mjs`, `replay-walks.mjs`) | The pipeline that writes the audited map and replays logged walks onto it | possible change (reused, perhaps extended for a report) | `scripts/` listing; `build-audited.mjs:11` |
| `services/shattered-maps-core/src/identity.ts` | Where a link becomes `conflict` (a later walk arrives elsewhere, `:200-207`) and returns to `candidate` when walked again to the first target (`:200-203`) | read only, unless the rule itself proves wrong | `identity.ts:14`, `:200-207` |
| `services/shattered-maps-core/src/route/graph.ts` | Refuses `conflict` and `unknown-target` links when planning | read only | `graph.ts:5` |
| Map editor server and its API (`docs/shattered-maps/map-editor-server.md`) | A trusted tier can edit an existing link, a builder can resolve flags; a possible route to apply decisions instead of editing the files | none unless chosen | `map-editor-server.md:14-15`, `:173-178` |
| Game logs (`C:\Projects\DSL\GameLogs\...`, outside the repo) | The evidence for each link: what the walks actually showed | read | used for the Thieves Row decision on 2026-12-26 |
| Docs: `docs/shattered-maps/log-audit.md`, `schema.md`, `route-guide.md` | Describe the conflict state and the refusal to cross it | possible update | `schema.md:83,119-120`, `route-guide.md:49` |

## Stakeholders

- The owner: reviews the decisions and does the production publish.
- Players using route guidance and the quest bot: the walks the planner chooses depend on these links.
- Builder and trusted map editors, if the decisions are to be applied through the editor instead of the files.
- Whoever maintains `shattered-maps-core` if a repeatable report is built.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Published map links (ids, directions, states, confidence, sources) | Public (game map data) | Read, Write | `state`, `confidence` and `conflictTo` of up to 47 links change; some may be removed |
| Game logs (movement lines, room titles) | Personal (gameplay logs, may name characters) | Read | Read locally only; the item folder holds counts and link ids, never log lines or names |
| Backups of the published folder | Public | Store | One backup is kept before each change, as done on 2026-12-26 |
| `sources` entries on links (kind, ref, credit, date) | Internal | Read, Write | A decision may add a source entry; `credit` values must not be copied into the item folder |

## Inputs for sizing

Not sized: that is for a human. Counted facts (published folder, `readPublishedFolder`, 2026-12-26):

- 47 links are `conflict`; all 47 have been walked at least once; 4 have been walked 5 or more times; 43 have been walked 1 to 4 times.
- Every one of the 47 lists `conflictTo` targets: 29 list 1 other target, 4 list 2, 1 lists 3, 2 list 4, 1 lists 5, 5 list 6, 1 lists 7, 4 list 8 (8 is the stored maximum, so those links may have more).
- 6 of the 47 are off-page links.
- 0 of the 47 are typed links, and none has `reverse` set.
- Each link carries 2 source entries (94 across the 47), of two shapes: kind with ref, credit and date, and kind with date.
- Repos touched: 1 (ShatteredArchive), plus data folders outside the repo (the DSL published folder and the DSL game logs). The DSL C# repo is not changed.
- Existing scripts that already do part of this: `replay-walks.mjs`, `fixconf.mjs`-style one-off scripts exist only in a session scratchpad, not in the repo.
- Tests next to the pipeline scripts: `publish-audited` has no test file in `scripts/`; `apply-audit.test.mjs`, `build-audited.test.mjs`, `replay-locator.test.mjs` exist.
- Count of Unknowns: 5.

## Dependencies and order

- The published folder must be backed up before any change (the practice used on 2026-12-26).
- The review needs the game logs of the period the walks came from; the logs are on the owner's machine.
- If decisions are made through the editor, the editor host must be running; this scope does not assume it.
- The production publish is the owner's and comes after the local result is accepted.

## Risks and unknowns

- Which of the 47 are real broken or one-way exits, and which are two rooms wrongly merged under one id. The first kind is fixed by the link; the second needs a room split (`splitRoom` / `undoMerge`, `identity.ts:8`), which is a larger change than a link edit. Not counted.
- `conflictTo` is capped at 8 targets, so the 4 links at the cap may hide further targets.
- Confirming a link on a single log sample can be wrong: a link that moves the character to different rooms may be a random-destination exit (a gate or portal), where no single target is correct. The 2026-12-26 case was decided on 186 and 203 walks; most of the 47 have 1 to 4.
- The decisions are only as good as the logs available: a link never walked again after the conflict has no evidence for either target.
- A fix applied in the published folder is overwritten by the next `build-audited` run unless the decision is also kept somewhere the build reads. Where the pipeline would keep such a decision was not determined.
- Whether a repeatable report (walked-but-conflict links, ranked by walks) is wanted was left open by the item.
- Whether the 6 off-page links belong to this review or to the area-linking work was not determined.
- The area of each conflict link was not counted: the room lookup used did not match the folder's structure.

## Out of scope

- The production publish of the map.
- Changing the rule that makes a link a conflict, or the planner's refusal to cross one, unless the review shows the rule itself is wrong (then a new item).
- New map content (new rooms or areas) and layout changes.
- The 2026-12-25 map-findings reporting work (refused exits and unknown rooms reported by clients).

## Decisions for the human

1. **How decisions are applied.**
   - Directly in the published folder with a script, keeping a backup: matches what was done on 2026-12-26; a later rebuild may overwrite them.
   - Through the map editor with its link edit and flag tiers: decisions are recorded and credited, but the editor host must be running and the tiers apply.
   - Through the build inputs, so a rebuild keeps them: lasting, but it needs a place in the pipeline that was not found in this scope.
2. **Whether to keep a repeatable report.** Yes: a script in `services/shattered-maps-core/scripts` that lists conflict links with their walk counts and targets; or no: a one-off review whose result is only the published map.
3. **Which links are reviewed.**
   - The 4 walked 5 or more times first, then the rest as logs allow.
   - All 47.
   - Only links whose conflict changes a route the planner is asked for.
