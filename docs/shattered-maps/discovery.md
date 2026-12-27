# Shattered-Maps discovery: is this room on the map? (Developer Notes)

How Copilot (and any other walker) tells a room the map knows from the edge of something unmapped. The code is `services/shattered-maps-core/src/discover/`
(pure: a view and a map index in, a finding out; no I/O, no world named). The plan is Phases 57 to 65 of
`../DSL/.ai-plans/active/2026-11-05_copilot-ai-training-sibling-to-autopilot` (amendment A67). Later phases add the explorer, the "maybe" rooms, the submission to
the C# site and the approval job; this page grows with them.

## One world at a time

`classifyView` is handed one world's map. It never knows which world that is, so a DSL room can never be matched to a Simulacrum view or the other way
round: the caller (the game client or the Copilot server) chooses the map by the connection, as in [worlds.md](worlds.md).

## The findings

| Finding | Meaning | Confidence |
|---|---|---|
| `known` | the room the map holds: matched by the link taken (title agrees), else by a unique title whose exits nest with the view (a room's title is its own or one of its older titles, `altTitles`) | 0.9 by link, 0.6 by title |
| `new-exit` | a known room whose view shows exits the map does not have (the first case the owner wants: simple new exits) | as `known` |
| `mismatch` | the map says the exit taken leads to a room with another title than the one shown: a changed or wrong link, never trusted | 0.9 |
| `edge` | arrived from a known room by an exit the map has no target for (a stub, or no slot at all) onto a title no room of the map has | 0.85 |
| `unknown` | a title no room has, and no known room to anchor it (a first view, a recall, a portal) | 0.4 |
| `ambiguous` | several rooms fit, or the title is known but its exits do not nest: never guessed as new (a title repeats across the world) | 0 |
| `dark` | no title was read (dark room, brief mode): no finding | 0 |

```mermaid
flowchart TD
  V["View: title, exits"] --> T{"Title read?"}
  T -->|"no"| DARK["dark"]
  T -->|"yes"| L{"Exit taken has a link to a live room?"}
  L -->|"yes, same title"| KN["known or new-exit, by link"]
  L -->|"yes, other title"| MM["mismatch"]
  L -->|"no"| C{"Rooms of the map with the title and nested exits"}
  C -->|"one"| KT["known or new-exit, by title"]
  C -->|"several, or the title exists but exits do not nest"| AM["ambiguous"]
  C -->|"none"| A{"Anchor: the room left is in the map?"}
  A -->|"yes"| ED["edge"]
  A -->|"no"| UK["unknown"]
```

`areaEvidence.ts` turns a run of findings into "this is probably a new area": two or more `edge` or `unknown` findings in a row, or one next to a quest
that names an area the map does not have (`areaKnown` compares names ignoring case and spacing). The answer carries its reasons and a confidence capped at
0.95; it is evidence, never a fact. `frontierExits(index, roomId, seen)` lists the exits of a known room the map cannot resolve: where the mapped world
ends and an explorer starts.

## Measured on real data (2026-12-10)

The published DSL map (391 areas, 24,358 rooms) and the walk of the evening of 2026-12-10 from the game-server log, from the Taskmaster's room in
Verminasia to The Lesser Impact: every room of the Lesser Impact (`Skirting the Devastation`, `Approaching the Devastation`, `Amidst the Ruin`, `In the
Shadow of the Moonshard`) is classed `unknown`, the quest's area is reported unmapped, and the known road before it is classed `known`. Titles that
repeat across the world (`Royal Avenue`, `Back Alley`) come out `ambiguous` without the game client's position service to anchor them, which is why the
live runs hand the detector the room the locator is sure of.

## Copilot's rooms are "maybe" (Phase 59)

What Copilot finds is filed in the player's own layer (`mine/layer.ts`, `addRoomToLayer` with `source: 'copilot'`) and nowhere else. `SOURCE_KINDS` has a new
value, `copilot`: the lowest confidence. Its exits are links of confidence 0.3 (`COPILOT_LINK_CONFIDENCE`; a single walked traversal is 0.6), and the room gets a
fresh id like any other, so `mergeLayer` can never replace an audited room with it.

`isMaybeRoom(room)` (`maybe.ts`) is true while **every** source of the room is `copilot`; the moment the community map, the Builder, the player's own walking or
typing, or the archive also names it, it is an ordinary room. The renderer (`render.ts`) draws a maybe room with diagonal amber stripes over the plain tile colour
and an amber dashed outline, adds "(maybe: found by Copilot, not confirmed)" to its hover title and marks it `data-maybe="true"`; the stripe pattern is written once
per picture and only when a maybe tile is drawn, so every other picture is unchanged byte for byte. Photographs: light and dark, `screenshots/incremental/phase-59_maybe-room-*.png` of the Copilot plan.

A reader from before the value refuses a file that carries it (the strict reader rejects unknown fields and values), so a file with `copilot` sources is published only
after the readers are built, the rule [schema.md](schema.md) already gives for doors.

## Submitting and integrating a finding (Phase 60)

Copilot sends what it found to the C# site ([contribute.md](../game/contribute.md#map-discovery-copilot)), and a local-build client that was allowed to share unknown rooms sends the same shape with `source: "player"` (one room, the step off the map; the validator accepts `copilot` or `player`, and the integrated rooms are "maybe" rooms either way); a person (or Claude, in the owner's place, in
`/copilot-train`) approves it at the console. The approved file is data, not a map: the map is rebuilt by tooling, so the file is folded in as a step of that tooling.

- `validateMapDiscovery(input, world)` (`src/discover/submission.ts`): the strict check before sending. The world is the connection's, never typed; an anchor room whose
  id does not belong to that world's layer (`az` for the DSL, `mr` for the Simulacrum) is refused; unknown fields are refused; every problem is listed.
- `integrateDiscovery(map, contribution, world)` (`src/discover/integrate.ts`): adds the rooms as a NEW area (`ma-found-<hash>`, `az-found-<hash>`) under the continent
  `found-by-copilot`, every room, link and the area sourced `copilot` only, so they are maybe rooms and replace nothing. An exit whose `toTitle` is the anchor's title leads to
  the anchor, and the anchor gets the opposite exit only on a free slot (an audited exit is never replaced). A Simulacrum file must carry its stamp and a DSL file must
  not (`verify`): a stamped finding is never DSL data. Another world, an unknown anchor, a bad id or a full map adds nothing and says why; integrating the same file twice
  changes nothing.
- `scripts/integrate-discoveries.mjs --world sandbox --in <audited-map.json> --discoveries <folder> --out <audited-map.json>`: folds every file of the folder in, after
  `import-merc.mjs` (which rebuilds the map from the area files and so has none of them) and before `publish-audited.mjs`. The DSL's map is not folded here: that is the
  owner's audited pipeline, and a Simulacrum finding never becomes DSL data.

## Tests

`src/discover/integrate.test.ts` (the validator, the contribution file and the integration: the stamp, both worlds, the anchor, a repeated file, a taken slot, a collision,
a full map; 100% of statements) and `scripts/integrate-discoveries.test.mjs`.

`src/maybe.test.ts` (10 cases: the rule, the layer entry and its confidence, never replacing a published room, the stripe pattern and its absence, light and dark),
`src/discover/discover.test.ts` (22 cases; each finding, the repeated title, the conflict link, the merged-away room, the prepared title index, the
frontier, every rule of the area evidence), 100% of statements and branches.
