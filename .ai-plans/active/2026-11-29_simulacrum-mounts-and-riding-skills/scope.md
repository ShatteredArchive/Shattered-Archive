# Scope: Simulacrum mounts and riding skills

Item: item.md · Type: proposal · Scoped against: merc-mud `main` @ `1524d9c`; ShatteredArchive `release/dev` @ `a2d812d` · Date: 2026-11-29
Data classification of this work: internal (rules: docs/standards/data-classification.md)

## What the work is

Add riding to the Simulacrum's game server (`merc-mud`) closely enough to DSL that the clients' riding behaviour can be run for real:
mounts, `ride` and `dismount`, riding and charge skills, refusals while mounted, the live `is_riding` flag, a small stable, then an
autopilot run with riding-only and walking-only attacks.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| `merc-mud/2.4/src` engine | riding state, commands, skills, combat and movement rules, self-test | change | `act_move.c` `move_char`; `fight.c` `do_kick`, `do_trip`, `do_dirt`, `do_flee`; `handler.c` `extract_char`; `interp.c` command table; `const.c` `skill_table` |
| `merc-mud/2.4/src/gmcp_compose.c` | `is_riding` is a constant today | change | `gmcp_compose.c:140` |
| `merc-mud/2.4/area` (live data) | new stable area and its line in `area.lst` | new | `area/area.lst` |
| `merc-mud/scripts` | test characters with the new skills and a polearm; GMCP check | change | `simulacrum-test-characters.mjs`, `gmcp-compose-check/run.mjs` |
| Running `merc-mud2.4` container | must be rebuilt to run the change | config | `docker-compose.yml`, `2.4/Dockerfile` |
| Web client and phone app | the thing under test; no code change expected | none | the riding setting from item `2026-11-27_autopilot-buff-duration-and-chained-conditions` |
| DSL repo sandbox autopilot catalog | lists the Simulacrum's areas and class skills for autopilot | none unless regenerated | `Server/Data/simulacrum-autopilot/` |

## What DSL does (from the local game logs, 407 files; messages only)

| Case | DSL's words |
|---|---|
| mount | `You mount <name>.` |
| dismount | `You dismount.` |
| ride when mounted | `Your already riding a mount!` |
| ride something that cannot be ridden | `You can't ride that.` |
| ride while flying | `You can not ride anything while flying.` |
| dismount on foot | `You aren't riding anything.` |
| charge on foot | `You can only charge when riding a mount.` |
| charge without the weapon | `You can only charge when wielding a polearm or a spear.` |
| charge | damage lines worded `Your charge ... <target>`, miss `You miss your charge at <target>.` |
| skill refused while mounted | `You can't do that while mounted.` (seen after `trip`, `dig`, `pick`) |
| mount lost | `You are thrown off your mount and hit the ground with a hard THUMP!` |
| other | `Your mount cannot flee!`, `Your mount can't swim!` |

Charge from the next room is `charge <direction> <target>` (game help). The riding flag changes within 1 ms of the mount, dismount or
thrown line.

## Stakeholders

- Owner: the only person who runs the Simulacrum; approves the rebuild and any change to live area files.
- Anyone connected to the Simulacrum: dropped by the rebuild.
- Developers of both clients: gain a way to test riding behaviour.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Test characters' player files | internal (invented names) | Read, Write | new skills and a weapon; passwords stay in the git-ignored private file |
| New area file | internal | Write | new world content |
| DSL game logs | personal (other players' names) | Read, counts and message texts only | nothing copied but the game's own wording |

## Inputs for sizing

Not sized: that is for a human.

- Repositories: `merc-mud` (changed), ShatteredArchive (plan and evidence only).
- New commands: `ride`, `dismount`, `charge`. New skills: `riding`, `charge` (the skill table has room under `MAX_SKILL`).
- Existing combat commands that may need a mounted refusal: a decision below.
- Existing self-tests: `rom --mp-test`, `--skills-test`, `--state-test`; GMCP composer check in `scripts/`.
- Throwaway test characters: 8 exist in the script, two of them warriors.

## Dependencies and order

The engine change and its self-test come before the rebuild; the rebuild (owner's go) before the live run. The live run also exercises
the riding setting of the other open item, which is built but not signed off.

## Risks and unknowns

- Every pointer to a mount or rider must be cleared on death, quit, link loss, recall and area reset, or the server can crash.
- Not determined: which combat skills DSL refuses while mounted beyond `trip` (players also name legsweep and impale, which Merc lacks).
- Not determined: what throws a rider in DSL (the logs show the message, not the cause).
- The web client has no Simulacrum autopilot catalog (its wizard lists DSL areas), and reaches the Simulacrum only through the relay,
  which needs an access code from a trusted account. The phone app can read the Simulacrum's catalog and connect directly on this
  machine.
- `merc-mud/2.4/area` is bind-mounted live data.

## Out of scope

Dragon mounts and `mount` as a dragon command, summoning a steed (`heel`), mounted flying and swimming, mounted weapons other than
charge, saving the mount across logins, any change to DSL or to the production services.

## Decisions for the human

1. Which skills are refused while mounted. **Decided 2026-11-29: `trip` and `dirt` only.** `kick` works mounted, so on the Simulacrum only
   the client's setting keeps it for walking.
2. Which client the live run must cover. **Decided 2026-11-29: web and phone.** The owner: "you sign in yourself because you have rules for
   how to do so" (`docs/claude/emulator-testing.md`: the real sign-in flow, the one reusable local test account, no credential shown).
3. How new C code is laid out and tested. **Decided 2026-11-29:** own module; both a built-in self-test and a harness check
   (`docs/standards/c.md`).
