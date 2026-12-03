# Placing the player on the map

How the game client decides which room the player is in, and how sure it is. The game's room data carries a title, a sector and an exit list, and no
room number; many rooms print the same text.

## Workflow

```mermaid
flowchart TD
  G["game:room-data"] --> M["movement tracker emits room-arrival with the move that led there"]
  T["buffer of the room text"] --> P
  M --> P["position service, the only caller of the session, one arrival at a time"]
  P --> S["session finds the rooms with that title, search answers cached"]
  S --> L["locator follows learned and map links from the previous candidates"]
  L --> C["candidates, each with a confidence"]
  C --> W["window draws a dot per candidate by confidence"]
  C --> F["fog recorder stores a visit when sure"]
  H["I am here"] --> P
  X["disconnect"] -->|"reset"| P
```

## Files

| File | Role |
|---|---|
| `services/shattered-maps-core/src/locate/locator.ts` | the rules (pure) |
| `services/shattered-maps-core/src/locate/roomText.ts` | title, description and exits line out of the printed text; shared with the Copilot log reader |
| `services/shattered-maps-core/src/locate/replay.ts`, `scripts/replay-locator.mjs` | measures the rules on the game-server logs |
| `apps/game-client/src/features/movement/movementTracker.ts` | `shatteredarchive:room-arrival {room, move, changed}` |
| `apps/game-client/src/features/worldmap/position/` | the position service, the text buffer, the learned links |
| `apps/game-client/src/features/worldmap/session.ts` | rooms of the arriving title, the locator, the area to show |
| `apps/game-client/src/features/worldmap/viewport.ts` (`polygonDot`) | the dot's size, opacity and place |

## The rules

Input per arrival: the previous candidates (with weights) and a trust figure; the title, exits and printed description of the room; the move, if one
is known; whether the room data differs from the previous one.

1. **Exit fit.** 1 when the room has exactly the exits shown, 0.35 when one set contains the other (a hidden or closed door, an out-of-date map),
   else 0.1.
2. **Description.** When one was printed and some rooms of the title carry it (whole, else its first 100 characters), only those are kept.
3. No room: the position is lost. One room: it is the answer (trust 1, or 0.6 when the exits differ).
4. **Follow.** With a move, each previous candidate follows the player's learned link for that direction, else the map's link; a destination among the
   matching rooms gains `weight x link trust` (learned 1, confirmed 1, walked or imported once 0.9, in conflict 0.5). When the view did not change,
   the previous room is also kept at a fifth of its weight. Without a move, a changed view spreads each weight over the linked matching rooms.
5. Followed rooms are weighted by their exit fit. Trust rises by 0.2 up to 1, is cut to 0.7 of itself over a link in conflict, and is capped at 0.8
   without a move.
6. **Not sure from a link** (trust capped at 0.8) when the view did not change after the move, or when 6 or more matching rooms have exactly the
   exits shown.
7. Nothing to follow: the best-fitting rooms, equally likely (trust 0.6 when a move led nowhere that fits).
8. Confidence = weight x trust (x 0.6 when the exits differ). **Sure** = exactly one room at 0.95 or more.

The numbers are choices checked by replaying logs, not measurements against truth: neither the game nor the map has room numbers. The two cases in
rule 6 were chosen from a replay of all logs; change a rule only with a before and after replay (`docs/standards/edge-cases/world-map-identity.md`,
MAPID-02 and MAPID-03):

```
pnpm --filter @shatteredarchive/shattered-maps-core build
node services/shattered-maps-core/scripts/replay-locator.mjs --logs <game-server log folder> --map <published map folder> [--from YYYY-MM-DD]
```

It prints counts only.

## What the player sees

| Position | Status line | Dot |
|---|---|---|
| sure | You are here | small, solid; below the middle of a tile with stairs |
| one room, not sure | You are probably here | wider, fainter |
| several | One of N rooms (the biggest chance is the tightest dot) | one per room; tighter means likelier |

Dot radius is `tile x (0.12 + 0.30 x (1 - c))`, opacity `0.35 + 0.65 x c`, for confidence `c`. Rooms under 0.02 get no dot, and at most 200 dots are
drawn. Dots lie under the labels layer so stair arrows stay on top. When the likeliest room changes floor the view follows, whatever floor had been
picked.

**I am here:** select a room, press the button. It is accepted when the room has the title of the room the player is in; the walk continues from it.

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
shared `cases.json` is run by the core, the game client (dot sizes) and the phone. The phone has one world (the DSL's) and no hand-added rooms.

## Gotchas

- Only the position service may call the session: a second caller counts a move twice.
- "I am here" is given the whole area, never the fogged copy the window draws.
- A learned link is written only between two sure positions, so little is learned inside runs of look-alikes.
- The movement rules are copied in `locate/replay.ts`; change them together.

Tests sit beside each file; the window behaviour is in `components/WorldMapWindow.test.tsx`.
