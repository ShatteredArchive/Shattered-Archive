# Placing the player on the map

How the game client decides which room the player is in, and how sure it is. The game's room data carries a title, a sector and an exit list, and no
room number; many rooms print the same text.

## Workflow

This is the workflow as built (W5 of the work item `2026-12-05_goal-route-navigation-on-the-map`, Phases 9 to 13):

```mermaid
flowchart TD
  A["Arrival: title, exits, move, printed description"] --> A2["A different description counts as a changed view"]
  A2 --> B["Rooms with that title, each with a fingerprint and its learned exit and description variants"]
  B --> C["Keep rooms whose description or a trusted variant of it matches, else all of them"]
  C --> D{"One room left?"}
  D -->|"yes"| E["Unique: sure when the exits equal the map or a trusted variant, a new variant is counted"]
  D -->|"no"| F["Follow links from the previous candidates"]
  F --> G["Weights x exit fit with variants, tail below the prune weight dropped"]
  G --> H{"Top room at 0.95 or more?"}
  H -->|"yes"| S["Sure, quick answer published"]
  H -->|"no"| T["Re-anchor over the trail of the last arrivals, capped steps, candidates and work, only when nothing waits"]
  T --> U["Refined answer replaces the quick one when it is more certain"]
  S --> V["Trail step pushed, ring of at most 20, cut after a move with no direction"]
  U --> V
  V --> W["Links, exit lists and descriptions learned from every trail-confirmed room, with counts and last-seen days that fade"]
```

Around it, unchanged: `game:room-data` -> the movement tracker emits `shatteredarchive:room-arrival` with the move that led there; the text buffer holds
what was printed; the position service is the only caller of the session and hands it one arrival at a time; the answer goes to the window (a dot per
candidate), to the fog recorder (a visit when sure) and to the route service. "I am here" and a disconnect go through the position service too.

## Files

| File | Role |
|---|---|
| `services/shattered-maps-core/src/locate/locator.ts` | the rules (pure) |
| `services/shattered-maps-core/src/locate/fingerprint.ts`, `variants.ts`, `trail.ts` | the small numbers that stand for a view (`normalizeDescription`, `hashText`, `exitMask`), the variant counting and fade, and the trail and its re-anchoring (all pure) |
| `services/shattered-maps-core/src/locate/roomText.ts` | title, description and exits line out of the printed text; shared with the Copilot log reader |
| `services/shattered-maps-core/src/locate/replay.ts`, `scripts/replay-locator.mjs` | measures the rules on the game-server logs; `replay.ts` also hands out the move behind each view and each refused move, which the walk replay uses ([walk-replay.md](walk-replay.md)) |
| `apps/game-client/src/features/movement/movementTracker.ts` | `shatteredarchive:room-arrival {room, move, changed}` |
| `apps/game-client/src/features/worldmap/position/` | the position service, the text buffer, the learned links (`learnedLinks.ts`) and the room variants (`roomVariants.ts`) |
| `apps/game-client/src/features/worldmap/session.ts` | rooms of the arriving title, the locator, what is learned from a sure position, `forget()`, the area to show |
| `scripts/check-locator-parity.mjs` | keeps the phone's generated copies equal to the core's: `locate/` (`fingerprint.ts`, `locator.ts`, `roomText.ts`, `trail.ts`, `cases.json`) and `route/` (`findRoute.ts`, `graph.ts`, `steps.ts`, `cases.json`, landing in the phone's `route/shared/`) |
| `apps/game-client/src/features/worldmap/roomDots.ts` (`polygonDot`) | the dot's size, opacity and place |

## The rules

**Which rooms have the title.** A room is found by its `title` and by each of its older titles (`altTitles`, `schema.md`): the replay, `matchRoom` and the discovery classifier
index every title a room answers to (`roomTitleKeys`). The game client's session does the same once its reader knows the field (the site's search answers it).

Input per arrival: the previous candidates (with weights) and a trust figure; the title, exits and printed description of the room; the move, if one
is known; whether the room data differs from the previous one; and, optionally, the trail (below). All numbers are `DEFAULT_RULES` in `locator.ts`; the
replay takes others from a rules file.

1. **Exit fit.** 1 when the room has exactly the exits shown, 0.35 when one set contains the other (a hidden or closed door, an out-of-date map),
   else 0.1. A list the room has shown on enough days counts as the room's own (rule 9).
2. **Description.** When one was printed and some rooms of the title carry it (whole, else its first 100 characters), only those are kept. A text the
   room has printed on enough days (rule 9) counts as the room's own text. A printed text no room has leaves the pool alone.
3. No room: the position is lost. One room: it is the answer (trust 1, or 0.6 when the exits differ).
4. **Follow.** With a move, each previous candidate follows the player's learned link for that direction, else the map's link; a destination among the
   matching rooms gains `weight x link trust` (learned 1, confirmed 1, walked or imported once 0.9, in conflict 0.5). When the view did not change,
   the previous room is also kept at a fifth of its weight. Without a move, a changed view spreads each weight over the linked matching rooms.
5. Followed rooms are weighted by their exit fit. Trust rises by 0.2 up to 1, is cut to 0.7 of itself over a link in conflict, and is capped at 0.8
   without a move. Candidates under `pruneWeight` (0.02) are dropped.
6. **Not sure from a link** (trust capped at 0.8) when the view did not change after the move, or when 6 or more matching rooms have exactly the
   exits shown.
7. Nothing to follow: the best-fitting rooms, equally likely (trust 0.6 when a move led nowhere that fits).
8. Confidence = weight x trust (x 0.6 when the exits differ). **Sure** = the top room at 0.95 or more (`sureConfidence`); a small tail of other rooms
   may stay listed, so the position is sure and still shows the doubt.
9. **Variants** (`locate/variants.ts`, counted by the client in `position/roomVariants.ts` and by the replay with `--variants`). A room is the only one
   that fits in a **unique** answer; the exit list shown is another list than the map's and holds the map's exits or is held by them (`isExitVariant`): it
   is counted. A description that differs from the map's is counted the same way, only for a room that has a description of its own. A variant counts
   (`variantTrust` 2) once it has been seen on that many **distinct days**; a burst on one day counts once. Its weight halves for each 45 days (whole
   steps) without a sighting; five variants per room are kept, the lightest dropped, ten days kept per variant. Nothing is written into the published map.
10. **The trail** (`locate/trail.ts`). The last arrivals (at most 20, `TRAIL_MAX`) are kept with the rooms that fitted each; when the quick answer is
    not sure or was contradicted, the walk is re-anchored: the candidates are followed through the trail by the same link rules, where a step that matches nothing is
    allowed as a miss costing `missCost` (0.01), no more often than once in `missEvery` (6) steps, over the last 4, 8 or 16 steps (`trailDepth`, by the
    share of the area's rooms that look alike: under 5% 4, under 25% 8, else 16). The refined answer is believed only when it covers at least
    `trailConfirm` (3) steps and does not end on a miss. Bounds: `maxWork` 4000 units and `maxBeam` 64 candidates; over a bound
    there is **no refined answer** (never a cut list) and the quick answer stands. A step with more than 64 fitting rooms keeps none. The refined answer
    replaces the quick one only when it is more certain, and never over an unchanged (`stay`) view. The trail is cut after a move with no direction and
    in parts of an area that shuffle (maze, teleport, loop). It runs only when the caller gives `lookups.depthFor`: the game client does, the phone does
    not (it keeps no trail), and the phone's answers are those of rules 1 to 9.
11. **While arrivals are queued** the trail is kept but not followed (`hurried`): the quick answer is published for each arrival in order, and the
    refinement runs on the last of a burst. `position/burst.test.ts` holds a budget of 5 ms per arrival over a 350-room look-alike maze (measured 0.26
    ms in a burst, 0.87 ms paced) and shows that the caps only cost sureness, never the room.
12. **What is learned, and how it fades.** When a position becomes sure after unsure ones, the session walks the trail back (`pinBack`): each room only
    that walk can have passed teaches where an exit leads (for links the map does not call confirmed) and what the room showed (rule 9). A refined weight
    alone teaches nothing. Learned links are rows `learned2|<world>|<room>|<dir>` with the days seen, the days something disproved them and the last day:
    the weight is the days seen (cap 60) halved for each disproof day and each 180 days unseen (the 180 is chosen, not measured); trusted from 1,
    dropped under 0.1, three targets per exit; the older `learned|` rows are still read as one sighting and never rewritten, and an empty `learned2|` row
    stops an older one coming back. **Forget what the map learned** in the map gear (`session.forget()`) clears links, exit lists, descriptions and the
    position of that world, and nothing else.

The numbers are choices checked by replaying logs, not measurements against truth: neither the game nor the map has room numbers. Change a rule only with
a before and after replay (`docs/standards/edge-cases/world-map-identity.md`, MAPID-02, MAPID-03 and MAPID-08/09), judged by the wrong "sure" share as
well as by the sure share, odd and even log days apart:

```
pnpm --filter @shatteredarchive/shattered-maps-core build
node services/shattered-maps-core/scripts/replay-locator.mjs --logs <game-server log folder> --map <published map folder> [--from YYYY-MM-DD] \
  [--per-area --areas az-a228,az-a185,az-a383,az-a401] [--variants] [--description-changes] [--trail] [--rules <file.json>] \
  [--titles "eclipse,repose"]
node services/shattered-maps-core/scripts/measure-sameness.mjs --map <published map folder>
```

`--variants` counts the exit lists and descriptions rooms show as the client does, `--description-changes` treats a different printed description as a
changed view, `--trail` follows the trail. `--titles` takes words and prints, for each room title that contains one, the arrivals off the map, sure and on
the map but not sure, the exit lists shown, and the runs of arrivals off the map that held such a title with the title of the room that ended each (a
stretch of rooms the map lacks, and where the position came back); it prints the connection and file count first. The replay prints counts only. Measured on the owner's 83,728 arrivals on the map (the share of sure
arrivals / the share of checkable sure claims a later one-title room proved wrong): before 64.1% / 0.43%; with the exit and description rules 73.1% /
0.36%; with the weight-based sure 74.6% / 0.38%; with the trail 76.9% / 0.40%; with self-healing 77.2% / 0.39%. The areas used to judge it:
Gahboom Hill 50.3% sure (from 28%), Verminasia 94.9%, Algoron Threadworks 75.9%, the Spirit World 24.0% (262 arrivals only).

## What the player sees

| Position | Status line | Dot |
|---|---|---|
| sure | You are here | small, solid; below the middle of a tile with stairs |
| one room, not sure | You are probably here | wider, fainter |
| several | One of N rooms (the biggest chance is the tightest dot) | one per room; tighter means likelier |
| no room of that title on the map | Not on the map yet · last seen in the area (or `"<title>" is not on the map yet.` with no area) | stays on the last room found |

Dot radius is `tile x (0.12 + 0.30 x (1 - c))`, opacity `0.35 + 0.65 x c`, for confidence `c`. Rooms under 0.02 get no dot, and at most 200 dots are
drawn. Dots lie under the labels layer so stair arrows stay on top. When the likeliest room changes floor the view follows, whatever floor had been
picked.

**I am here:** select a room, press the button. It is accepted when the room has the title of the room the player is in; the walk continues from it.

## A walk through rooms the map lacks

A title the map does not have is `unmapped`: the session forgets the walk, the window says "Not on the map yet", the red dot stays on the last room found, and a route or
quest walk from there ends. Nothing is guessed from the room before. The position comes back at the first room the map has (a title the map knows is placed by title and exits alone,
and sure when it is the only one of that title). A room is found by its title **and by its older titles** (`altTitles`, `schema.md`): when the game renames a place the map keeps one
room under both names, so neither name loses the player. The site's `/search` answers a room by either title and names the older one in `matchedTitle`; the client keeps a hit whose
`title` or `matchedTitle` is the printed one (a site from before the field sends none, and an older title then stays "not on the map", as before).

```mermaid
flowchart TD
  A["The player steps into a room: room-arrival raised"] --> B["session.observe: a room with this title or an older title in the last area?"]
  B -->|"none"| D["Ask the site: search by the printed title"]
  D -->|"a hit whose title or matchedTitle is the printed one"| E["Placed in that area: sure where the title is unique, so the window shows the room and the dot moves"]
  D -->|"no such room"| U["unmapped: Not on the map yet, the red dot stays, a route from here ends"]
  U --> N["The next arrival is matched by its own title and exits, not by the room before the gap"]
  N --> E
  E --> T["A typed arrival (enter mirror, enter orb) has no move: placed by title and exits, in the area the site names"]
```

`positionService.ts` calls its `onPlaced` listeners with a third argument, `observed` (`{ title, exits, move }`), only for an arrival the game reported (never for `setHere`): the route service reads the title for what it reports, and `report/unknownRooms.ts` notices the single step off the map from a sure room (local builds only, off by default; see [route-guide.md](route-guide.md)).

Tests: `session.eclipseTower.test.ts` with the fixture `__fixtures__/eclipseTowerWalk.json` (the real titles, exits and links of the way into the Eclipse Tower: placed with the rooms on the
map, the older titles, and unmapped for exactly those titles when the rooms are removed).

## Following a route through rooms that look alike

A route walk used to end the first time the position was not sure ("the map is not sure which room you are in"): a forest of rooms that print one title (Deep Within The Forest, on the
way to a quest in Icewall) never gives the locator a sure answer, although the walker knows exactly which room it means to be in. The route service now follows its own route there
(`routeService.ts` `onArrival`): an arrival that is **not sure**, that came with the **move the route's next step sent** (`observed.move`, so never a typed step, a shortcut or a view with no
move), and whose rooms that fit the view **include the route's next room**, moves the marker to that room instead of searching again; at the last room of the route it arrives (sure).
The count is kept in `reckoned` and is at most `MAX_RECKONED` (24) in a row: a sure arrival or a new search resets it, and the 25th unsure arrival is searched again, so a walk that
has drifted is found out. An unsure arrival that does not fit (another move, the next room not among the rooms that fit) searches again as before, and a search from an unsure room is still
`tentative`. The arrival says which room it reached (`arrived.room`, so `QuestWalk.here()` can answer while the locator is unsure), and `reckonedRoom` keeps that room while the view
still fits it and the locator is not sure: the next search (the quest bot narrowing a step's rooms to the ones it has not looked in, the three Ice Crystal Caverns of 2026-12-26) starts there and
shows a route, not a `tentative` guess. The arrival at a goal clears the destination, so `QuestWalk` keeps the destination of the walk (`goal()`, `narrow()`) for as long as the route says it arrived
there. Tests: `route/routeService.test.ts` ("in rooms that look alike"), `questWalk.test.ts`.

## An arrival by a typed command

`enter tempest` is not a compass move, so the movement tracker raises the arrival with no move (`move: null`, `changed: true`) and the locator matches the new room by its
title, exits and text alone, in the area it asks the site for when the last area has no room of that title. The position service does not read typed links:
a room of look-alikes (the same title and the same exit set) is never called sure on that match, so inside a maze the position stays a guess (the route
shown from it is `tentative` and the walker ends with "the map is not sure which room you are in") until a walk or a text tells the rooms apart. Tests: `session.test.ts`
("an arrival by a typed command into look-alike rooms"), `position/burst.test.ts` (the burst in a 350-room look-alike area).
Because such a landing stays `tentative`, the route service does not count it as a portal that led elsewhere: only a sure arrival does (`route-guide.md` "Your own portals").

## On the phone

```mermaid
flowchart TD
  A["Game sends room data"] --> P["position service places the player"]
  P --> V["record the visit for the account and character"]
  P --> T["dot on the map tab"]
  C["Player opens an area"] --> F{"fog on and not peeking"}
  F -->|"yes"| G["draw visited rooms only"]
  F -->|"no"| D["draw the whole area"]
```

The phone app places the player the same way (`shatteredarchive-mobile/dsl-client/features/world-map/position/`, ports of this client's `session.ts` and `positionService.ts`). Its
`locate/` folder holds generated copies of the core locator: after changing `services/shattered-maps-core/src/locate/`, run `node scripts/check-locator-parity.mjs --write`. The
shared `cases.json` is run by the core, the game client (dot sizes) and the phone. The route search is copied the same way (`route/` group of the same script, into `features/world-map/route/shared/`), with its own `route/cases.json` run by the core and the phone. The phone has one world (the DSL's) and no hand-added rooms.

## Gotchas

- Only the position service may call the session: a second caller counts a move twice.
- "I am here" is given the whole area, never the fogged copy the window draws.
- A learned link is written only from a position that is sure and, for a walk, from the rooms the trail pinned; little is learned inside runs of look-alikes.
- Do not delete an empty `learned2|` row: it is what keeps an older `learned|` row from coming back.
- Two characters seeing different exits (a power that shows hidden ones) both become trusted lists: intended.
- The replay learns descriptions only from a room that is the only one of its title, where they cannot change an answer; the seasonal repair is proven in the unit tests, not in the log replay.
- The half-lives (45 days for variants, 180 for learned links) are chosen, not measured; watch a real seasonal change before trusting them.
- The movement rules are copied in `locate/replay.ts`; change them together.

Tests sit beside each file (the shared walks are `locate/cases.json`); the window behaviour is in `components/WorldMapWindow.test.tsx`.
