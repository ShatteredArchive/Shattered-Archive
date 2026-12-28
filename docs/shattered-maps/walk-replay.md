# Replaying the logs against the route (walk replay)

The game-server logs hold every move the owner's characters made and what the game answered. The walk replay plays them through the **real locator**
(where the player stood), the **real route search** (what the route would have sent) and, in the game client's tests, the **real route service and
walker** (what the client does when the game contradicts the map). It is the check that a change to the route code, the map or the walker still gets
there. It reads logs and the published map and writes only the files it is told to.

## The pieces

| File | Role |
|---|---|
| `services/shattered-maps-core/src/locate/replay.ts` | reads the jsonl logs through the locator; hands out each view with the `move` that led to it (`ReplayView`) and each refused move with its kind (`ReplayFailure`: `no-exit` = "Alas, you cannot go that way.", `shut` = "The <thing> is closed.", `other` = the rest of its list) |
| `services/shattered-maps-core/src/route/walkReplay.ts` | pure: `createWalkRecorder` (walks from views and failures), `routeGraphOfMap`, `scoreWalks`/`scoreLines` (the counts), `buildScenarios` (walks lifted into small worlds), `baselineOf`/`compareToBaseline` |
| `services/shattered-maps-core/scripts/replay-walks.mjs` | the command line over the three; reads `--logs` and `--map` (default: the folder the site publishes from) |
| `services/shattered-maps-core/scripts/walk-replay-baseline.json` | the shares of the replay of 2026-12-18 to 2026-12-25: counts only |
| `apps/game-client/src/features/worldmap/route/walkScenarios.json` | the scenarios lifted from those logs: room ids, sectors, directions and the exits the game refused or shut; no titles, no text, no names |
| `apps/game-client/src/features/worldmap/route/walkScenarios.test.ts` | plays every scenario through `createRouteService` and `createRouteWalker` against a small game that does what the logs showed |

## Using it

```
pnpm --filter @shatteredarchive/shattered-maps-core build
# the counts, with up to 12 notable moves of each kind (room ids and directions only)
node services/shattered-maps-core/scripts/replay-walks.mjs --logs <game-server log folder> --from 2026-12-18 --to 2026-12-25 --examples
# after a change to the route search, its costs, the map or the locator: did anything get worse? (exit code 1 and a WORSE line for each share that fell by a point)
node services/shattered-maps-core/scripts/replay-walks.mjs --logs <game-server log folder> --from 2026-12-18 --to 2026-12-25 \
  --check-baseline services/shattered-maps-core/scripts/walk-replay-baseline.json
# new scenarios from newer logs (then run the client test)
node services/shattered-maps-core/scripts/replay-walks.mjs --logs <...> --per-kind 6 \
  --write-scenarios apps/game-client/src/features/worldmap/route/walkScenarios.json
pnpm --filter game-client test        # includes walkScenarios.test.ts
```

The log folder is the owner's: a pass over it needs their go (`docs/standards/data-classification.md`). The baseline and the scenarios may be committed because
they hold ids, shares and directions only (`node scripts/check-private-names.mjs` after writing them).

## What the counts mean (2026-12-18 to 2026-12-25)

- **As mapped** (93.3% of 6,977 moves from and into a room the locator was sure of): the map's exit led where the player arrived. The rest (153 exits the
  map lacks, 315 that lead elsewhere) is a mix of map errors and the locator being "sure" of a wrong room among look-alikes; the replay cannot tell them apart.
- **The next move**: over the moves that went as mapped, the route from the room to the walk's last sure room sent the move that was made first 80.6% of the
  time, and the move was on some cheapest way 85.4% of the time. The rest are the player's own detours (hunting, looking round, stepping back) and are not
  errors of the route: a walk in the logs is where the player went, not always where they meant to be. Trips of eight moves or more: 79.5% and 84.6%.
- **Refused moves**: 213 "no such exit", of which the map offered the exit in 31 (a phantom exit); in 28 of those the walk never reached an end past the
  refusal. 10 "is closed", all on exits the map has **without** a door. The game's own exit list leaves a shut door out as well, so a walker that judged a
  step by that list would have called those ten a map error. The walker therefore sends the move and lets the game's answer decide.

## What the scenarios check

`walkScenarios.test.ts` plays each scenario from its start to its goal:

- a **trip** (a walk the player made by the cheapest way) arrives with exactly the moves of the cheapest route and no refusal;
- a **phantom** (an exit the map has and the game refuses, on the cheapest way) is met, the walker searches again without it and arrives, or ends with a
  `Walk stopped:` line when the map has no other way; it never meets more refusals than `MAX_REPLANS` + 1;
- a **shut** exit (an exit with no door in the map, shut until opened) is opened once and the walk goes on, and is not taken for a map error. The simulated
  game publishes the exit list the way the real one does (shut and refused exits left out), so a walker that judges a step by it fails these.

Each of these was proved by breaking the code: with `MAX_REPLANS` at 0, with the route skeleton left out (the forest phantom then ends on a line instead of arriving), and with the exit-list check put back into the walker, the scenario test fails.

## Gotchas

- The scenario `optimalMoves` is the cheapest route with the refused exits known and **no avoid options**; the client searches with the character's
  settings (mazes avoided by default). A scenario whose way round crosses a maze would fail there; the scenarios hold no subzone kinds, so none does today.
- A way round a refused exit can cross many areas: in the scenario of the forest phantom the mapped way is one hop and the way round is 45 moves
  through ten areas. The page-based search cannot find it: measured on the map of 2026-12 it would load 182 area pages for that one, and a goal with no
  way round at all loads 356 to 359; its corridor (two area hops of margin) and its cap (60 pages) end both, so it gives up on a line. No wider guess
  fixes that (a margin of 12 area hops is a corridor of 342 areas). The route skeleton does: once the map is held, the search runs over it with no
  page, so the scenario test plays every phantom twice, with the map held (must arrive) and with only the pages loaded for the search (arrives, or
  ends on a "Walk stopped:" line and never walks on after the refusals). See route-guide.md, "The route skeleton".
- The locator is the one in `locate/`; its "sure" claims are checked by `replay-locator.mjs` (`sureContradicted`). A walk starts from a sure room only.
- The replay reads the `server.log-<day>.jsonl` files at any depth below `--logs`; the same day can sit in two folders (rotation), and each file is read.
