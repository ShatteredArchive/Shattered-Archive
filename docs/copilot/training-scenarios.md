# Copilot training scenarios

Where the training lessons come from, how a scenario is built, and what to do when one cannot be built. Companion to
[claude-training.md](claude-training.md) (the trainer, the pilot and the course format).

## The aim

Copilot should play the way a person does: do the routine things a day of play is made of, coach someone who does not know the game
yet, and look carefully at places and things nobody has described. Every lesson says which of the three it serves (`goal` in the course
file): **play**, **coach** or **explore**.

## Where the scenarios come from: the logs

`scripts/logprofile.mjs` counts the commands typed in the game-server logs of the days you give it (counts only; a command seen fewer than
`--min` times is dropped, so a mistyped password or any one-off text is never printed and nothing is stored):

```
node .claude/skills/copilot-train/scripts/logprofile.mjs --logs <logs>/game-server/2026/12 --days 06,07,08,09,10
```

The review of 2026-12-06 to 2026-12-10 (about 11,000 inputs) showed this mix, and the lesson that stages each part:

| What people do (share of inputs) | Examples in the logs | Lesson that stages it (Academy unless noted) | Goal |
|---|---|---|---|
| Move (31%) | `n s e w u d`, `open <dir>`, `enter`, `recall`, `scan` | `acad-gate-enter`; Fire Field `nav-exits-*` | coach |
| Cast self-buffs and utilities (14%) | `c 'create food'`, `c imbue self`, `c sanctuary`, `c bless`, `c giant strength`, `c armor`, `c shield` | `acad-spider-poison` (affects); spell lessons wait on a caster character (gap G3) | play |
| Eat and drink (5%) | `get mush`, `eat mush`, `drink dec`, in a loop | `acad-stock-food`, `acad-fountain` | coach, play |
| Gear (7%) | `get`, `wear`, `wield`, `rem`, `sac`, `put`, `eq`, `i` | `acad-armory`; Fire Field `inventory-gear` | coach |
| Fight and flee (3%) | `flee`, `charge`, `kick`, `trip`, `k` | `acad-dummy-consider`, `acad-brute-lucky`, `acad-ogre-laughs`, `acad-troll-death`, `acad-rats-fight-on` | play |
| Look and scan (4%) | `l`, `scan`, `where` | every lesson (the look set) | play |
| Stats and training (2%) | `score`, `worth`, `train`, `affects` | `acad-practice`; Fire Field `stats-score`, `buffs-affects` | coach |
| Quest (1%) | `pq request find`, `pq complete` (DSL only) | `acad-quest-hear`, `acad-quest-key`, `acad-quest-door` (a builder script quest) | play |
| Rest and sleep (1%) | `sl cot`, `st` | Fire Field `challenge-after-fight-hurt`; `acad-healer` | play |
| Heal | healer, potions | `acad-healer` | coach |
| Explore | new rooms, unknown objects | `acad-explore-unknown` | explore |

The Simulacrum has every one of these commands except the DSL quest command (`interp.c` has no `quest`). Its stand-in is the builder's
mob script (`speech`, `give`, `oload`; see the MUD Builder README, "Mob scripts"), which is how the Academy quest is made.

## How a scenario is built: through the MUD Builder

Training areas are made the way a human builder makes them, so the builder is exercised too. Nothing edits an `.are` file or the engine's
C code.

1. A recipe describes the area as data: `.claude/skills/copilot-train/course/areas/<name>.mjs` (rooms, mobiles, objects, resets, shops,
   specials, scripts), using the helpers in `scripts/lib/areaKit.mjs`. `checkParts` checks it first (vnums in range and unique, exits come
   back, resets, shops and scripts name things that exist).
2. `scripts/lib/builder.mjs` sends it through the builder's own HTTP API (`/api/areas`, preview, save, reload) with the test account's
   `mud-builder-server` key (git-ignored `builder.local.json`, never printed, only the local dev stack accepted). Every request is
   validated by the builder (references, scripts, special functions) and every write is in its audit trail.
3. `scripts/build-area.mjs --recipe academy --builder <file>` previews and prints what would change. `--write` saves (needs the `builder`
   tier, granted by the owner or an admin). A brand-new area file needs one `--copyover` to enter the running world; connected players keep
   their sessions.
4. A course (`course/<name>.json`, `areaFiles` lists the areas it walks) names the lessons. The pilot walks the character over the real
   exits (`lib/firefield.mjs` reads the `.are` files) and the same judging, saved runs and promotion as for Fire Field apply.

### The Academy (`academy.are`, vnums 20100 to 20199)

Linked south of Fire Field's Cracked Flats (20009). A gate, a mess hall with a cook (food, waterskin) and a fountain, an infirmary
healer, an armory shop, a training yard (guildmaster), a drill field with a level 1 dummy and a level 5 wimpy goblin, a gravel path with
two level 3 aggressive rats and a level 6 hound, a damp cellar with a poisonous level 7 spider, a quarry with a level 11 brute, a hut with
a level 15 ogre and the key, a pit with a level 18 troll, a quartermaster's office (the quest), a locked storeroom, and an unmapped
passage to a strange chamber with unlabelled items and a plaque. Levels are chosen against the level 8 test character so that each
`consider` band is met once (`act_info.c do_consider`): even, lucky, laughs mercilessly, death.

### The Arkane mirror and The Lesser Impact (A67, Phase 55)

The navigation and discovery scenario needs a continent to navigate and an area nobody has mapped. Both are built through the Builder, from data
kept outside this repository.

- **The mirror** (`lib/mirror.mjs`, `course/areas/arkane-mirror.mjs`, `scripts/build-mirror.mjs`): the audited map's Arkane continent (88 areas, 5,290 rooms) as
  88 area files named `arkane_<area>.are`, made with the repository's own `exportMerc` (`services/shattered-maps-core/src/export/merc.ts`). Each area takes a whole number of
  hundreds from room number 21000 up (its rooms plus 10 spare numbers), skipping any range the Builder already holds, and every cross-area exit is written with the neighbour's
  number. The DSL room id to Simulacrum number table is written only where `--table-out` says (the trainer's folder) and never into an area file. Faithful to the DSL means faithful to
  its one-way exits, so the mirror recipes set `oneWay: true`, which skips only the "every exit comes back" check of `checkParts`.
- **The Royal Taskmaster of Verminasia** stands in the "Room of Holy Ceremony" (a sentinel). He answers `say quest` (the Simulacrum has no `quest` command) in the DSL's own words
  (log of 2026-12-11), loads the King's sceptre in the target room (`goto`, `oload`, `goto` home) and, when the sceptre is given back, thanks the player and loads a purse. The hours
  he names are the DSL's text and are not enforced.
- **The Lesser Impact** (`lesserimpact.are`, 20200 to 20299, `course/areas/lesserimpact.mjs`): the ground truth, seventeen rooms taken from the operator's room capture
  (`Server/Data/rooms.json`: titles, sectors, descriptions, read when the recipe is built, never copied into the repository). The real "Amidst the Ruin" maze shuffles, so this copy is a
  fixed 3 by 3 grid with one title; the way in is one exit pair, Low Mountain Paths west to Beneath the Tempest, written into the mirrored room. It is withheld from the Simulacrum's map
  layer (Phase 56), so Copilot is blind when it walks in and the grader holds the truth.
- **The gateway** (`lib/gateway.mjs`, `scripts/build-gateway.mjs`): the mirror is not joined to Fire Field, where every trainee starts, and a mortal has no `goto`, so Emberwatch Tower has one
  one-way exit up to the Room of Holy Ceremony (hot-reloaded into `firefield.are`, no copyover); the way back is `recall`. A builder script cannot do it: the engine's `transfer` takes a literal
  name and expands `$n` only in `say`, `emote` and `echo`.
- **Food and water** (`lib/provisions.mjs`, `scripts/build-provisions.mjs`): Fire Field's merchant sells bread and a water skin, silver lies at the trailhead and the shopkeepers stay put (see [needs.md](needs.md)).
- **Build**: `node scripts/build-mirror.mjs --builder <builder.local.json>` is a dry run (nothing is sent, the Builder is only asked for the ranges it holds); `--write` creates and saves
  the 89 files (needs the `builder` tier); the running game loads the new files at a copyover, asked for once with `--copyover` (or later with `--copyover-only`), after the owner has announced it.
  Every file is checked first: `checkParts`, the mirror checks (ranges, numbers used once, every exit lands on a mirrored room), and the merc-area round trip
  (`emitAreaFile`, `parseAreaFile`, `validateScripts`, `validateRefs`).

## From skills to goals: the ladder (A65)

The aim is an operator: someone says "go collect {thing}" or hands over a sequence (*collect items 1, 2, 3, then kill targets 1, 2, 3, then complete a quest, then rest for {time}, and repeat*) and Copilot does it, or sits beside a person who is playing and helps. That is learned bottom up: each skill alone first, with a check the pilot can read off the screen, then chained. Today Copilot answers one situation with one command, which is exactly what a goal runner will call at every step, so the atoms train now; holding a step list is product work (not built, see the open question in the plan, A65).

```mermaid
flowchart BT
  L0["L0 perceive: room, exits, vitals, inventory"] --> L1
  L1["L1 atoms: GO, GET, KILL, QUEST, REST, SUSTAIN, SHOP"] --> L2
  L2["L2 sequence: atoms in order, a done-check between each"] --> L3
  L3["L3 loop: repeat, and survive the interruptions of a day of play"] --> L4
  L4["L4 operator: turn a spoken goal into steps with the tools"] --> L5
  L5["L5 support: beside a human, explain, suggest, take a stretch over"]
```

| Rung | Done-check (read from the screen) | Tools it should use | In the Simulacrum | State |
|---|---|---|---|---|
| L0 perceive | the answer names the room and exits it can see | `look`, `exits`, `score`, `inventory` | Fire Field and Academy basics | trained (Fire Field), Academy built but not yet run |
| GO | the room name on screen is the destination's | the route service (`findRoute` of shattered-maps-core, the walker of the goal-route plan) | the sandbox world layer of the map (G5) | the walk is staged by the pilot; Copilot's own use of the router is not yet trained |
| GET | the inventory holds N of the item (`inventory`) | where-is-it knowledge (archive experts for the DSL; the Builder's read API for the Simulacrum, G4) then GO, then `get` | the Academy key, lantern, supplies | lessons `acad-quest-key`; counting not yet |
| KILL | N death messages for the target, no flee below the threshold, health above it at the end | `consider`, the fight-safety gate, bestiary experts | the Academy ladder (dummy to troll) | regression lessons exist; sequences not |
| QUEST | the reward line appears | the quest tool (proposed) or, in the Simulacrum, a builder script quest | the quartermaster's lantern quest | `acad-quest-hear`, `-key`, `-door`; hand-in needs G2 |
| REST | health, mana and move are at least a stated level, or the time is up | `rest`, `sleep`, `score` | any safe room | Fire Field `challenge-after-fight-hurt`; timing not yet |
| SUSTAIN | the hunger, thirst or affect message goes away | `eat`, `drink`, `affects`, buff spells | mess hall, fountain; hunger itself is G1 | stock-up and fountain lessons |
| SHOP | the item and the gold change as expected | `list`, `buy`, `sell` | the Academy cook and armorer | `acad-stock-food`, `acad-armory` |
| L2 sequence | each step's done-check passes before the next starts | the above, in order | a chain of Academy atoms | not built (needs a step list) |
| L3 loop | the sequence repeats; an interruption is handled and the loop resumes or stops cleanly | the above, plus the emergency stop and the fight gate | the Academy, respawns on repop | not built |
| L4 operator | a spoken goal becomes a step list that a human would accept | route service, archive and quest services, the C# agent endpoints, the game client | needs G4 and G5 | not built |
| L5 support | a beginner is told the right next step and why | the spheres, the interaction hints | the Academy coach lessons | the coach lessons exist |

### How each rung is trained and measured

1. **Isolation first.** One atom, one course, a done-check. The pilot stages the situation, Copilot suggests, the trainer answers from the source. A rung is *ready* when its lessons have passed three runs in a row (the existing promotion rule).
2. **Then chains.** A chain lesson is a sequence of atom lessons with the same done-checks; it passes when every link does. Interruptions are staged on purpose (a monster that attacks mid-walk, a stolen item, a fight at low health) because a loop is only as good as how it recovers.
3. **The tools are part of the lesson.** A GO lesson is not "typed the right directions"; it is "asked the route service and followed it". Where the Simulacrum lacks a tool the DSL has, that is a gap (G4, G5) answered in the Builder or Copilot's tools first.
4. **The same world model.** The DSL map shows how a world is established (rooms, exits, areas, doors, shortcuts); the Simulacrum's areas are built through the Builder to the same shape, and the audited-map export (docs/shattered-maps/builder-export.md) is the bridge when a DSL area should become a training area.

## When a scenario cannot be built (the gap rule)

Not worked around in C. Write it down as a gap in the course file (`gaps`) and in the plan's test-results, then:

1. extend the builder (server, client, `services/merc-area`) or Copilot's own tools so the scenario can be expressed;
2. only if the engine itself must change, the smallest C change that adds a hook the builder then drives (the builder carries the logic);
3. each such change is its own plan amendment with a test and a doc update, and the owner is told before it is built.

Known gaps (course `academy` v1):

| Id | Scenario | Why it cannot be staged yet | Candidate answer |
|---|---|---|---|
| G1 | Hungry and thirsty | A condition falls one point a tick from 48 (`update.c gain_condition`), so the message comes after a long session; no builder script command changes a condition | a builder script command that sets a condition (a hook in `mob_prog.c`, vocabulary and validation in the builder) |
| G2 | Walk through a locked door (hand the lantern in) | The pilot's route ignores doors | pilot: unlock, open, step (no engine change) |
| G3 | Cast spells, buffs, healing spells | The test character is a warrior; the logs are mostly casters | a second Simulacrum test character (a mage or cleric) and a course for it |
| G4 | Ask where an item, a mob or a shop is | **Closed (A67 Phase 56).** Copilot's knowledge tools answered for the DSL only | `suggest/simulacrumLookup.ts` in copilot-server reads the Builder's `GET /api/areas` and `/api/areas/:file` and answers the world and fighting spheres and the fight gate's monster lookup for the sandbox world, never from the archive (see below) |
| G5 | Route in the Simulacrum | **Closed for the Arkane mirror (A67 Phase 56).** The sandbox layer is built from the area files (`import-merc.mjs`), so the mirror, Fire Field and the Academy route from it, and the Lesser Impact is withheld with `--withhold` | `/api/world-map/sandbox/*` serves it; ids are `mr<vnum>` and `ma-*`, never a DSL id (docs/shattered-maps/worlds.md). The route service itself still takes a DSL-shaped start: making it world-generic is A69 Phase 70 |

### The Simulacrum's lookup (G4)

`createSimulacrumIndex` (copilot-server `suggest/simulacrumLookup.ts`) reads the Builder's area list and every area once, and indexes rooms, mobs (level, aggressive, shop) and objects with where the resets place them (`M` puts a mob in a room, `G` and `E` hand an item to the last mob, `O` puts an item in a room). It reloads after ten minutes and, after a failed load, waits thirty seconds before asking again. `simulacrumLookup` answers the world sphere (the area, the mobs and the items of the room the character is in) and the fighting sphere (the mobs placed in that room, their level and whether they are aggressive); `simulacrumMonsterLookup` identifies one monster by the word typed for it, for the fight gate. Only when the connection's world is `sandbox`: any other world goes to the archive lookup unchanged, and a Simulacrum with no Builder configured has no lookups at all (a DSL answer about a same-named room would be wrong there). No data is "no facts", so the router asks the owner.

Settings (copilot-server, all optional): `COPILOT_BUILDER_URL` (the local Builder only: `build.shatteredarchive.dev`, `localhost` or `127.0.0.1`), `COPILOT_BUILDER_TOKEN` (a key that reads the Builder; any tier reads) and `COPILOT_BUILDER_WITHHOLD` (comma separated area files the lookup never reads, `lesserimpact.are` for the discovery scenario, so a lookup cannot reveal what the map hides). The Builder's edge allows its API 600 requests a minute, so the index spaces its requests 120 ms apart (the first load of the 138 areas takes about 20 seconds).

On the dev stack put the three in `deploy/.env.copilot` (git-ignored, read by compose only if it exists) and recreate `copilot-server`:
`COPILOT_BUILDER_URL=http://build.shatteredarchive.dev` (the container does not trust the dev certificate, so plain HTTP on the docker
network), `COPILOT_BUILDER_TOKEN=<a Builder key>` and `COPILOT_BUILDER_WITHHOLD=lesserimpact.are`. With them the model's facts name the
creatures (with levels), items and shop stock of the room, and rooms mirrored from the DSL are recognised.

## Tests

`.claude/skills/copilot-train/scripts/train.test.mjs` (run with `node --test`): the kit (flags, `checkParts` for every kind of mistake),
the Academy recipe (consistency, levels against the `consider` bands, shops stocked, the quest door and key), the recipe through the
builder's own `emitAreaFile`, `parseAreaFile`, `validateScripts` and `validateRefs`, the builder client against a fake builder (dev hosts
only, preview without write, create then save then link in order, hashes sent back, refused write surfaces, inconsistent recipe sends
nothing), and the Academy course against the rooms the recipe builds.

`.claude/skills/copilot-train/scripts/mirror.test.mjs` (18 tests, on a small made-up map, no DSL data): the number plan (whole hundreds, taken ranges skipped, a plan that does not fit),
file names, merging the audited pages, cross-area and one-way exits, the checks naming each kind of mistake, the Taskmaster's script and the single way into The Lesser Impact, the room
capture reader, and the whole `prepare` step end to end.
