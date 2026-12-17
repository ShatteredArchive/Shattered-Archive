# Tech plan: Simulacrum mounts and riding skills

Item: item.md · Scope: scope.md · Date: 2026-11-29
Planned against: merc-mud `main` @ `1524d9c`; ShatteredArchive `release/dev` @ `a2d812d`; shatteredarchive-mobile `main` @ `206e63f`
Standards: `docs/standards/c.md` (created for this plan); the `.mjs` scripts follow the files they sit beside  ·  Data classification: internal
Edge-case catalog: test-environments, connection-lifecycle, command-templates, local-only-features, game-data-privacy
·  Classifiers added (user-approved): RUNLOOP-11 (found in Phase 7)

Paths are under `C:/Projects/merc-mud/` unless they say otherwise.

## Goal

On the Simulacrum a character can ride a horse from a small stable, charge with a polearm or spear only while mounted, and be refused
`trip` and `dirt` while mounted; the server reports `is_riding` truthfully. An autopilot run on the phone and on the web, with `charge`
set to only riding and `kick` to only walking, sends `charge` while mounted and `kick` on foot.

## Out of scope

Dragons and the dragon `mount` command; summoning a steed (`heel`); mounted flight and swimming; saving a mount across logins or a
copyover; refusing `kick`, `bash`, `backstab`, rest or sleep while mounted; DSL's random "Your mount cannot flee!" (its cause is not
established); any change to the web client, the phone app, DSL or production (a bug found in a client is raised, not silently fixed).

## Behaviour this plan builds

Messages are DSL's own where its logs show them (scope.md); those marked * are not established and are our wording.

| Command or event | Behaviour |
|---|---|
| `ride <mob>` | Needs the riding skill*, a rideable mob here, nobody on it, not flying, not fighting*. `You mount <name>.` Refusals: `Your already riding a mount!` · `You can't ride that.` · `You can not ride anything while flying.` |
| `dismount` | `You dismount.` On foot: `You aren't riding anything.` Allowed mid-fight. |
| Moving | The mount comes with the rider, flee included. Water without a boat: `Your mount can't swim!` Air rooms: `Your mount can't fly.` |
| Any other relocation | Recall, teleport, transfer, goto, portal, death, quit: the rider is on foot and the mount stays or is freed. |
| `charge` | `charge` (in a fight), `charge <target>` (starts one), `charge <direction> <target>` (open exit, target there: ride in and hit; otherwise nobody moves). Needs: mounted (`You can only charge when riding a mount.`), a wielded polearm or spear (`You can only charge when wielding a polearm or a spear.`), the skill*. Damage lines use the engine's noun `charge`. |
| `trip`, `dirt` while mounted | `You can't do that while mounted.` |
| `cast fly` while mounted | `You can not fly while mounted.` |
| Thrown | A successful `bash` or `trip` against a rider*: `You are thrown off your mount and hit the ground with a hard THUMP!` |
| A ridden mount | Cannot be attacked and does not wander. |
| GMCP | `char_data.is_riding` is true exactly while mounted. |

Skills: `riding` for every class from level 1; `charge` for warriors from level 5.

## Workflows (before and after)

### W1 — A rider changes room        changed by: Phase 1
Before (`2.4/src/act_move.c:54` `move_char`):
```mermaid
flowchart TD
  M["move_char"] --> C["checks: exit, door, room, stamina"]
  C --> R["char_from_room, char_to_room"]
  R --> F["followers walk after"]
```
After:
```mermaid
flowchart TD
  M["move_char"] --> C["CHANGED checks also refuse water or air for a mounted walker"]
  C --> Q{"NEW riding"}
  Q -->|"yes"| B["NEW move mount and rider together, link kept"]
  Q -->|"no"| R["char_from_room, char_to_room"]
  B --> F["followers walk after"]
  R --> F
  X["recall, teleport, death, quit, extract"] --> H["CHANGED char_from_room breaks any rider link"]
```

### W2 — charge        changed by: Phase 2
Before: no such command (`Huh?`).
After:
```mermaid
flowchart TD
  C["NEW charge"] --> S{"NEW skill"}
  S -->|"no"| N["refusal"]
  S -->|"yes"| M{"NEW mounted"}
  M -->|"no"| N
  M -->|"yes"| W{"NEW polearm or spear wielded"}
  W -->|"no"| N
  W -->|"yes"| D{"NEW direction given"}
  D -->|"yes"| T{"NEW open exit and target there"}
  T -->|"no"| N
  T -->|"yes"| G["NEW ride in"]
  D -->|"no"| V{"NEW target here or already fighting"}
  V -->|"no"| N
  V -->|"yes"| H["NEW safety checks, hit or miss, wait state"]
  G --> H
```

## Standards applied

- C (`docs/standards/c.md`): new module `2.4/src/mount.c` + `mount.h`; `do_<command>` and `gsn_<skill>` names; both `rom --mount-test` and a
  `scripts/mount-check` harness; `.clang-format` on new files and touched regions (not the whole tree); `gcc -Wall` with no new warnings.
- `merc-mud/.ai-rules.md`: ENG-1 (Makefile), ENG-5 (self-tests), LIVE-1 (live data), GIT-1 (no commits).

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `2.4/src/mount.c`, `mount.h` | new | | link/unlink, `mount_is_riding`, `mount_carry`, `do_ride`, `do_dismount`, self-test | 1 |
| `2.4/src/merc.h` | 1359, 566 | `CHAR_DATA *pet;`, `ACT_IS_CHANGER` | `mount`, `rider` fields; `ACT_MOUNT (ee)` (area letter `e`, unused today) | 1 |
| `2.4/src/tables.c` | 74 | `{"changer", dd` | act flag `mount` | 1 |
| `2.4/src/handler.c` | 1481, 2048 | `char_from_room`, `extract_char` | break the link | 1 |
| `2.4/src/act_move.c` | 54-175 | `move_char`, `char_from_room(ch);` | water/air refusals; move together | 1 |
| `2.4/src/fight.c` | 960 | `bool is_safe` | a ridden mount is safe | 1 |
| `2.4/src/update.c` | 444 | `ACT_SENTINEL` | a ridden mount does not wander | 1 |
| `2.4/src/magic.c` | 2627 | `spell_fly` | refused while mounted | 1 |
| `2.4/src/gmcp_compose.c` | 140 | `"is_riding\":false` | live value | 1 |
| `2.4/src/interp.c`, `interp.h` | 260; 116-118 | `{"follow"`, `DECLARE_DO_FUN` | `ride`, `dismount` (P1), `charge` (P2) | 1, 2 |
| `2.4/src/comm.c` | 388 | `--state-test` | `--mount-test` | 1 |
| `2.4/src/Makefile` | 10 | `special.o` | `mount.o` | 1 |
| `2.4/src/const.c` | 2666 (table end) | `"recall",` | skills `riding`, `charge` (136 entries today, `MAX_SKILL` 150) | 2 |
| `2.4/src/db.c`, `merc.h` | 100, 1731 | `gsn_kick` | `gsn_riding`, `gsn_charge` | 2 |
| `2.4/src/fight.c` | 2235, 2352, 2499 | `do_bash`, `do_dirt`, `do_trip` | thrown; refusals | 2 |
| `2.4/src/mount.c` | | | `do_charge` | 2 |
| `scripts/mount-check/run.mjs`, `test_mount.c` | new | | harness, shape of `gmcp-compose-check` | 1, 2, 3 |
| `2.4/area/stable.are` | new | vnums 6700-6709 (free) | stable room (safe), horse (sentinel, mount), spear and lance, resets, `#HELPS` for ride, dismount, charge | 3 |
| `2.4/area/area.lst` | before `$` | | `stable.are` | 3 |
| `2.4/area/smurf.are` | room `#101` | `Dimly Lit Path~` | one exit west (`D3`) to the stable | 3 |
| `2.4/doc/README.md` | Engine extensions | | a Mounts section (developer doc) | 1-3 |
| `scripts/simulacrum-test-characters.mjs`, `.test.mjs` | 274-290 | `ensure`, `abilitiesAt` | warriors also get `riding`, `charge`, `spear`, `polearm` | 4 |
| `scripts/mount-check/live.mjs` | new | | telnet smoke test of the running server | 5 |
| ShatteredArchive item folder `playwright/` | new | | TCP logging proxy, web run script | 6, 7 |

Documentation impact: `check-doc-impact` against `merc-mud` reports no document naming these files. End-user documentation is the in-game
help (`#HELPS` in the new area file); developer documentation is `2.4/doc/README.md`.

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| E1 | - | The mount dies or is purged while ridden | Rider on foot, no dangling pointer | P1 self-test |
| E2 | - | Rider recalls, is teleported, transferred, enters a portal | On foot; the mount stays | P1 self-test |
| E3 | - | Rider quits or dies | Mount freed, rideable by the next | P1 self-test |
| E4 | - | Second rider takes a ridden mount | `You can't ride that.` | P1 harness |
| E5 | - | Non-player or mob script calls ride | Refused | P1 self-test |
| E6 | - | Someone attacks a ridden mount | Refused; unridden mount in the stable is in a safe room | P1, P3 harness |
| E7 | - | Flying and riding either way round | Both refused | P1 harness |
| E8 | - | Water or air while mounted | Neither walks; messages above | P1 harness |
| E9 | - | `charge` with no skill, on foot, wrong or no weapon, absent target, no exit, closed door, target not in that room, safe or self target | A refusal each; nobody moves, no fight | P2 harness |
| E10 | - | Bad or extra arguments (long strings) | No overflow; ordinary refusal | P2 harness |
| E11 | CONNLIFE-02 | Rider's link drops and returns | Still riding, and `is_riding` says so; a reboot leaves everyone on foot | P1 self-test, P5 live |
| E12 | CMDTPL-01 | Fight row `charge` and an opener with `{name}` | The commands reach the game as typed; no literal `{name}` | P6, P7 command log |
| E13 | TESTENV-01 | Phone or browser run | Every origin local, printed before any sign-in | P6, P7 |
| E14 | TESTENV-03 | The app pre-fills the real game's host | Replaced and read back before connecting | P6, P7 |
| E15 | LOCAL-05 | Addresses in scripts and docs | Loopback and the emulator alias only | P5-P7 review |
| E16 | PRIVNAME-01 | DSL messages and run logs copied into the repo | Game wording and invented names only; no passwords in logs | P5-P7 review |
| E17 | - | Area file with a mistake stops the whole server booting | Boot proven in a throwaway container before the live one | P3 harness |
| E18 | - | A ridden mount outside its own area (the stock tick sends such mobiles home) | Never removed while ridden | P5 harness |
| E19 | - | The "you moved" message is handled before the room's text | The creature is still fought in that room | P7 engine test, GMCP check |

Classifiers not applicable:

| Id | Reason |
|---|---|
| RUNLOOP-01 to RUNLOOP-10 | No automation or client code changes |
| CONNLIFE-01, CONNLIFE-03 | No socket or per-connection store change |
| TESTENV-02 | No certificate or capture fixtures |
| TESTENV-04 | No device state (keyboard, notch) is being checked |
| LOCAL-01 to LOCAL-04 | No build flag, shared config or new workspace project |

## Verification toolbox

From `C:/Projects/merc-mud` (Docker needed; none of these touches the live `player/` or `area/`):
- `node scripts/mount-check/run.mjs` (new): builds the server in a scratch image; runs `rom --mount-test`, `--mp-test`, `--skills-test`,
  `--state-test` and the harness. `--coverage` builds with `--coverage` and prints `gcov` for `mount.c`.
- `node scripts/gmcp-compose-check/run.mjs` · `node scripts/command-stack-check/run.mjs` · `node --test scripts/*.test.mjs`
- Format: `clang-format` inside the harness image on `mount.c`, `mount.h`, `test_mount.c` (not installed on this machine).
- Live: `docker compose -f docker-compose.yml up -d --build` (**only with the owner's go**), then `node scripts/mount-check/live.mjs`.

No HTTP endpoint changes, so no API checks. UI checks are the live runs.

## Phases

### [x] Phase 1 — Riding: state, ride, dismount, movement, GMCP
Goal:        a character can ride a rideable mob, move with it and get off, and the server says so.
Depends on:  nothing
Workflow:    W1

Work
- [x] 1.1 `merc.h`, `tables.c`: fields and `ACT_MOUNT`.
- [x] 1.2 `mount.c`/`.h`: link, unlink, carry, `do_ride`, `do_dismount`; `Makefile`, `interp.c`, `interp.h`.
- [x] 1.3 Hooks: `handler.c`, `act_move.c`, `fight.c` (`is_safe`), `update.c`, `magic.c`, `gmcp_compose.c`.
- [x] 1.4 Tests: `rom --mount-test` and `scripts/mount-check` (E1-E8, E11); a mob flagged rideable at run time, so no area change yet.
- [x] 1.5 Docs: `2.4/doc/README.md` Mounts section; index notes if the folder has them.

Sign-off
- [x] 1.S Exit gate verified and recorded in test-results.md (2026-11-29): build without new warnings · all self-tests · the three existing checks ·
      format · coverage of `mount.c`

State on exit: riding works for a mob flagged by a test; no horse in the world; no charge. The live server is untouched.

### [x] Phase 2 — Skills, charge and mounted rules
Goal:        `charge` works as described, `trip` and `dirt` are refused while mounted, and a rider can be thrown.
Depends on:  Phase 1
Workflow:    W2

Work
- [x] 2.1 `const.c`, `db.c`, `merc.h`: skills `riding`, `charge`; `do_ride` now needs the skill.
- [x] 2.2 `mount.c` `do_charge`, adjacent room included; command table.
- [x] 2.3 `fight.c`: refusals in `do_trip`, `do_dirt`; thrown on a successful `bash` or `trip`.
- [x] 2.4 Tests: harness cases for every refusal and outcome (E9, E10), thrown, skills overlay still passes.
- [x] 2.5 Docs: README section.

Sign-off
- [x] 2.S Exit gate verified and recorded in test-results.md (2026-11-29): as 1.S

State on exit: the rules are complete; still no horse in the world.

### [x] Phase 3 — The stable
Goal:        the world has a stable west of the smurf path with a horse, a spear and a lance, and in-game help.
Depends on:  Phase 2
Workflow:    none

Work
- [x] 3.1 **Ask the owner before touching live area files**; copy `smurf.are` and `area.lst` aside first.
- [x] (amended: see A3) 3.2 `stable.are`, `area.lst`, the one exit in `smurf.are` room `#101`.
- [x] 3.3 Tests: harness boots with the real area files and asserts the horse, the weapons, the exit both ways, the safe room and the help
      entries (E6, E17); no new boot warnings.
- [x] 3.4 Docs: help entries; README section.

Sign-off
- [x] 3.S Exit gate verified and recorded in test-results.md (2026-11-29): as 1.S, boot proven in the throwaway image

State on exit: files ready; the running server still has the old program until Phase 5.

### [x] Phase 4 — Test characters
Goal:        the two warrior test characters can ride and charge.
Depends on:  Phase 2
Workflow:    none

Work
- [x] (amended: see A3) 4.1 `simulacrum-test-characters.mjs`: warriors also get `riding`, `charge`, `spear`, `polearm`, whatever the generated catalog holds.
- [x] 4.2 Tests: `.test.mjs` cases (warriors get them, other classes do not, a second run changes nothing).
- [x] 4.3 Docs: the script's header comment.

Sign-off
- [x] 4.S Exit gate verified and recorded in test-results.md (2026-11-29): `node --test scripts/*.test.mjs`

State on exit: script ready; it is run against the live player files in Phase 5.

### [x] Phase 5 — Deploy and smoke test
Goal:        the running Simulacrum has the change, proven over a real connection.
Depends on:  Phases 3, 4
Workflow:    none

Work
- [x] 5.1 **Ask the owner** (it drops anyone connected); keep the old image under a tag; `up -d --build`.
- [x] 5.2 Run the test-character script for the warriors.
- [x] 5.3 `live.mjs`: log in, go to the stable, take the spear, `ride horse`, `trip` refused, charge a smurf, `dismount`, `charge` refused,
      relog; read `is_riding` from GMCP at each step (E11). Passwords never printed.

Sign-off
- [x] 5.S Exit gate verified and recorded in test-results.md (2026-11-29): live script output, server log without errors

State on exit: mounts live on this machine.

### [x] Phase 6 — Live autopilot run on the phone
Goal:        the app's autopilot sends `charge` while mounted and `kick` on foot against the real server.
Depends on:  Phase 5
Workflow:    none

Work
- [x] 6.1 Emulator session per `docs/claude/emulator-testing.md`, Metro with `EXPO_PUBLIC_AUTOPILOT_WORLD=sandbox`; origins printed (E13).
- [x] 6.2 Connect through a local logging proxy that records the commands sent, never the login lines (E14-E16); log in as a warrior test
      character; wield, ride.
- [x] 6.3 Autopilot on the smurf area with `charge` (only riding) and `kick` (only walking): observe a fight mounted, `dismount` mid-run, a
      fight on foot. Assert from the command log: `charge` and no `kick` while mounted, the reverse on foot, no "only charge when riding"
      refusal after the flag changed (E12).
- [x] 6.4 Screenshots `phase-06_*.png` and `showcase_01_phone-live.png`; `down --reset`.

Sign-off
- [x] 6.S Exit gate verified and recorded in test-results.md (2026-11-29)

State on exit: the phone behaviour is proven live.

### [x] Phase 7 — Live autopilot run on the web, final checks
Goal:        the same proof for the web client, and the whole change verified.
Depends on:  Phase 6
Workflow:    none

Work
- [x] 7.1 Sign in with the one local test account through the real flow and get an access code. If the account is not `trusted`, **ask the
      owner** before any grant, and remove a grant afterwards.
- [x] (amended: see A7, A8) 7.2 The web client connects to the Simulacrum through the relay (local `.dev` origins only); autopilot with a hand-set route and the
      smurf targets (the web has no Simulacrum catalog); the same assertions as 6.3, commands read from the browser's socket frames.
- [x] 7.3 Screenshots `phase-07_*.png`, `showcase_02_web-live.png`.
- [x] 7.4 All merc checks again; doc-impact for merc-mud; test characters left as they are unless the owner wants them removed.

Sign-off
- [x] 7.S Exit gate verified and recorded in test-results.md (2026-11-29)

State on exit: ready for the owner's own testing.

## Risks and rollback

- A dangling rider or mount pointer crashes the server: every relocation goes through `char_from_room`, which breaks the link (W1), and
  the self-test extracts both sides.
- A bad area file stops the boot: proven in a throwaway image first.
- The new flag letter must not clash with area files written by the MUD Builder; `e` is unused today.
- The web run depends on the web wizard accepting a hand-set route; if it cannot, stop and ask (the phone run already proves the shared
  logic).
- The autopilot run may show a client bug. It is reported and fixed only with the owner's word.
- Rollback: run the tagged old image; remove the line from `area.lst`, delete `stable.are`, restore `smurf.are` from the copy. Player files
  gain only skill lines the old program ignores or drops.

## Plan amendments

- **A1** (2026-11-29, Phase 1, minor). (a) `ride` something absent says `They're not here.`, not the engine's usual wording: the clients' route step
  wait already matches DSL's. (b) Mid-fight `ride` is refused by the interpreter's own position check (`No way!  You are still fighting!`);
  the module keeps its guard for callers that skip it. (c) The room sees a rider `leaves <dir>, riding on <mount>.` and `has arrived,
  riding on <mount>.`, DSL's shape. (d) Area spells also leave a ridden mount alone (`is_safe_spell`).
- **A2** (2026-11-29, Phase 2, minor). Wording the plan did not fix, ours: `You don't know how to ride.`, `You don't know how to charge.`,
  `Charge whom?`, `Charge which way?`, `You can't charge yourself.`. Charging into the next room is refused mid-fight with the engine's
  `No way!  You are still fighting!`. Without the `trip` skill the engine's `Tripping?  What's that?` still comes before the mounted
  refusal.
- **A3** (2026-11-29, Phase 3, significant, owner's choice 2026-11-29). Original: the stable west of the smurf path (`smurf.are` room
  #101). The owner: "Put it near fyre field". New: `stable.are` hangs west off the Smoldering Field (`firefield.are` room 20001), the
  start room of Fire Field in the autopilot catalog; `smurf.are` is unchanged. No other area leads into Fire Field, so in Phase 4 the level
  8 warrior test character moves from Smurfville to Fire Field, and Phases 6 and 7 run there.
- **A4** (2026-11-29, Phase 3, minor, a bug found by a flaky check). A successful `charge` by a weak character could roll zero or less and
  read as a miss. A hit now always does at least 1, as stock melee does.
- **A5** (2026-11-29, Phase 3, minor). `mount-check/run.mjs` ran the harness twice and took the exit status from the silent second run; it
  now reports the run it judged. Checks that need a blow to land retry it: skill is capped at 100 and a blow needs skill > 1..100.
- **A6** (2026-11-29, Phase 5, minor: a fault in Phase 1, within the planned behaviour "a ridden mount does not wander"). Found in the live
  check: the stock tick removes a mobile outside its own area ("wanders on home", 5% a tick), a ridden horse included, which silently left
  the rider on foot. A ridden mount is now exempt (`update.c`); the harness runs the tick and fails without the line. Redeployed.
- **A7** (2026-11-29, Phase 7, minor). Step 7.2 planned a hand-set route. Instead the test browser answers the web client's catalog
  requests with the Simulacrum's catalog (`playwright/web-host.mjs`), so the web run uses the same area and targets as the phone. No client
  change; Fire Field, not Smurfville (A3).
- **A8** (2026-11-29, Phase 7, significant, approved by user 2026-11-29: "Both"). The web run walked one room past each creature: the
  Simulacrum sent `room_data` before the room's text, and the web engine looked for a queued fight only at that instant. Files outside the
  Edit map: `apps/game-client` `autoleveling-engine.ts` (runs the queue again after the pause that follows a move), its test, index and
  `docs/game/autopilot.md`; `merc-mud` `comm.c` (GMCP state sent after the text, DSL's order) and `scripts/gmcp-compose-check`. The phone
  engine is unchanged: its live run engaged correctly.

## Progress log

- 2026-11-29: plan written.
- 2026-11-29: work started; item moved to `active/`.
- 2026-11-29: Phase 1 done: riding, ride and dismount, movement, GMCP. Self-test and harness green. Deviations: A1.
- 2026-11-29: Phase 2 done: skills, charge, mounted refusals, thrown. Deviations: A2.
- 2026-11-29: Phase 3 done: the stable off Fire Field, help entries. The owner chose the place. Deviations: A3, A4, A5.
- 2026-11-29: Phase 4 done: warrior test characters get riding, charge, spear, polearm (script only; run against the live game in Phase 5).
- 2026-11-29: Phase 5 done: owner approved the rebuild; live check 19/19. Found and fixed A6, redeployed. Old image: merc-mud-mercmud24:pre-mounts.
- 2026-11-29: Phase 6 done: live autopilot run on the phone. Mounted: charge only. On foot: kick only.
- 2026-11-29: Phase 7 done: web live run after A8; charge mounted, kick on foot, switched mid-fight. Plan complete; waiting on the owner's
  testing and sign-off.
- 2026-11-29: classifier RUNLOOP-11 approved and added. Owner: "not testing yet"; the item stays in active/.
- 2026-12-04: Signed off by the user on 2026-12-04 (testing complete). doc-impact 0 unresolved for ShatteredArchive and merc-mud.

## Plan sign-off
- [x] Every phase above is ticked (work, sign-off and heading boxes)
- [x] `node scripts/check-doc-impact.mjs <item folder> C:/Projects/merc-mud` reports 0 unresolved
- [x] The After diagrams are in the developer doc (`merc-mud/2.4/doc/README.md`) and match the built behaviour
- [x] Owner sign-off recorded: Signed off by the user on 2026-12-04
