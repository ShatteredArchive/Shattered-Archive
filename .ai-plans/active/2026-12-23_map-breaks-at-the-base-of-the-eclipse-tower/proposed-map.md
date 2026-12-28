# Proposed map: the Eclipse tower base, one room under the new name

Date: 2026-12-23 · Plan: tech-plan.md Phase 3C.5 (amendment A4) · Built on the published folder with versionId `abcb8abc9b3b30de` (395 areas, 24,441 rooms) · Data class: titles, ids and counts only.

Nothing is published. The commands below write only private working files. The earlier two-room proposal is kept as `proposed-map-two-rooms.md` (its path table and the logs' counts are the evidence for this one).

## What the owner decided (2026-12-23)

- The newest titles and text are the accurate ones, and the older titles must keep working in case the game brings them back.
- **One room per place, under the new name**, answering to the old name as well, with the same ways out. (Not two rooms, and not a merge: a merged-away room stops placing the player.)
- The tower holds an orb and a mirror. The orb leads back to the old keep (Chamber of Rest). The mirror is a shortcut to the new hall (Chamber of Repose). Going up and north from the tower reaches the same hall.

## What changes on the map

No room is added, no area is added, no link is added or removed. Two published rooms of Storm Keep are renamed in place, and three typed exits are added.

| Room (id) | Title before | Title after | Kept as an older title | Text | Exits |
|---|---|---|---|---|---|
| az17899 | Tower Gateway | **Eclipse Tower Gateway** | Tower Gateway | replaced by the newest the logs show | unchanged: E (door, to A Trail in the Forest), U (to the tower) |
| az17898 | Common Room of Eclipse Tower | **Eclipse Tower** | Common Room of Eclipse Tower | replaced by the newest the logs show | unchanged: D (to the gateway), U (to Darkmoor Ascent) |

Checked on a dry run over the published folder: 24,441 rooms before and after, 395 areas before and after, 77,632 links before and after, exactly 2 rooms differ (fields `title`, `description`, `altTitles`; their exits are identical), typed links 3 before and 6 after. The result passes the strict reader.

A player who stands in the tower and the game prints **either** name is placed on the same room, with the same exits. The trail's W exit and Darkmoor Ascent's D exit already lead to these rooms, so nothing is left leading to "the old room" any more: the gap of the two-room proposal is gone.

## The path, room by room

Each room is one the walk from the recall trail into the hall passes, and the way back. "Evidence" is from the owner's logs (the region trace, then the replay).

| # | Room (as the game prints it now) | Exits | State on the map | Evidence |
|---|---|---|---|---|
| 1 | A Trail in the Forest (az11086) | N, NE, S, W | on the map | published; W leads to the gateway |
| 2 | Eclipse Tower Gateway (az17899) | E (door), U | **renamed**, old title kept | 246 arrivals, all off the map before; traced 5 walks W from the trail, 7 U to the tower |
| 3 | Eclipse Tower (az17898) | D, U | **renamed**, old title kept | 268 arrivals, all off the map before; traced 1 D to the gateway, 5 U to Darkmoor Ascent |
| 4 | Darkmoor Ascent (umbrus-caelum-r6) | U, D | on the map | traced 11 D to the tower, 6 U |
| 5 | The Dusk Firmament (umbrus-caelum-r3) | U, D | on the map | 11 D, 2 U |
| 6 | Umbrus Caelum (umbrus-caelum-r1) | N, D | on the map | 2 N, 7 D |
| 7 | Nightfall Courtyard (umbrus-caelum-r2) | N, S, U | on the map | |
| 8 | Outer Ward (umbrus-caelum-r4) | N, S, W | on the map | |
| 9 | Outer Ward (umbrus-caelum-r7) | N, S | on the map | |
| 10 | Whispering Archway (umbrus-caelum-r10) | N, S | on the map | |
| 11 | Chamber of Repose (umbrus-caelum-r12) | N, E, S, W, U, D | on the map | up and north from the tower reaches it |

The hall-side trace found 24 links; 22 already have a published link with the same direction and the same two titles. The 2 that differ are the moves into and out of the renamed tower, which now resolve to the same published links because the rooms answer to both names. The tower-side trace found 7 links; all 7 now match a published link (2 by the old names, 5 by the new).

Chamber of Rest (az17887, S, W, D) is the orb hall of the old keep; its D exit has no known target, which is out of scope here.

## Typed exits

The owner confirmed both passages exist. The map has no field for who may use them, so a route offers them to every character (MAPID-20); the owner chose to publish them. The counts are from the owner's logs. The tower is now one room, so the old and the new name's sightings of `enter orb` are added together.

| From | Command | To | Sightings | Days | First day |
|---|---|---|---|---|---|
| Eclipse Tower (az17898) | `enter orb` | Chamber of Rest (az17887) | 12 (9 under the new name, 3 under the old) | 3 | 2025-12-31 |
| Eclipse Tower (az17898) | `enter mirror` | Chamber of Repose (umbrus-caelum-r12) | 5 | 2 | 2026-06-01 |
| Chamber of Rest (az17887) | `enter orb` | Eclipse Tower (az17898) | 3 | 2 | 2026-06-01 |

All three meet the threshold (at least 3 sightings on at least 2 days, MAPID-11). Days is the larger of the two periods, since the union was not computed. Not published: `enter mir` from the trail or from the old common room (1 each), `enter o` with a trailing space (1). The reviewed list is `typed-links.json` in this folder.

```mermaid
flowchart TD
  T["A Trail in the Forest (az11086)"]
  G["Eclipse Tower Gateway (az17899), also answers to Tower Gateway"]
  W["Eclipse Tower (az17898), also answers to Common Room of Eclipse Tower"]
  DA["Darkmoor Ascent (umbrus-caelum-r6)"]
  UC["Umbrus Caelum up to Outer Ward and Whispering Archway"]
  CR["Chamber of Repose (umbrus-caelum-r12)"]
  CRest["Chamber of Rest (az17887), the old keep's orb hall"]
  T -->|"W (door)"| G
  G -->|"E (door)"| T
  G -->|"U"| W
  W -->|"D"| G
  W -->|"U"| DA
  DA -->|"D"| W
  DA --> UC
  UC -->|"N"| CR
  W -.->|"enter mirror (shortcut)"| CR
  W -.->|"enter orb"| CRest
  CRest -.->|"enter orb"| W
```

## The commands (private files outside the repo)

```text
node services/shattered-maps-core/scripts/retitle-rooms.mjs --published <audited folder> --renames <private>/world/eclipse-tower-renames.json --out <private>/world/eclipse-tower-retitled.json
node services/shattered-maps-core/scripts/add-typed-links.mjs --in <private>/world/eclipse-tower-retitled.json --links <this folder>/typed-links.json --prefix eclipse-tower --out <private>/world/eclipse-tower-onemap.json
```

`eclipse-tower-renames.json` holds the two titles and the newest texts (the texts are game text from the logs and stay in the private folder). The output was checked with the names scan: OK.

## Order of the rollout

The map file now carries a field (`altTitles`). Nothing that reads the published map refuses it (the site reads plain JSON objects, the clients check only the fields they use; only this package's own strict reader is strict, and it is updated), so no reader breaks in any order. But the **older** title only places the player when the site and the client both know the field, so the readers go first:

1. The site (`WorldMapApi.cs`: `/search` finds a room by an older title and answers it with `matchedTitle`) is deployed by the owner, then the game client and the mobile app are built with the session change.
2. Only then the data is published (locally first, Phase 4; to production by the owner).

A client without the session change that reads the new data keeps working as today: the older title is "not on the map" until it is updated, and the new title places the player at once.

## Named gaps

- The orb and the mirror carry no information about who may use them (MAPID-20).
- The older **text** of the two rooms is not kept on the map (only the older titles are): a player who sees the old text under the new title is placed by title, and the locator reads a text that differs as a changed view of the same room.
- Chamber of Rest's D exit has an unknown target (out of scope).
- The credits for Umbrus Caelum and the info icon are a separate item (A3).
