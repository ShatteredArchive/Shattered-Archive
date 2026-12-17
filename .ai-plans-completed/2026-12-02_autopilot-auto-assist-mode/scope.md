# Scope: Auto assist mode for the web and mobile autopilot (ride-along companion in someone else's leveling party)

Item: item.md · Type: proposal · Scoped against: feature/2026-11-29_Autopilot-work @ f1ccd33 (ShatteredArchive) and feature/2026-11-29_Autopilot-work @ 012c4e4 (shatteredarchive-mobile) · Date: 2026-12-02
Data classification of this work: internal (rules: docs/standards/data-classification.md, DRAFT: the file is marked "owner to confirm"; this scope follows it as written)

## What the work is

Add an **auto assist** mode to the autopilot in the web game client and in the mobile app. The character is a ride-along in a leveling party led
by someone else: it keeps its defined buffs up while the service runs, engages the selected targets when it sees them (or just assists when it
sees none), performs the combat abilities it already has rules for while GMCP says it is fighting, and does nothing while out of combat. In
the requester's example the leader and the ride-along are two different players.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| Web engine, `apps/game-client/src/features/autoleveling/autoleveling-engine.ts` (3337 lines) | Runs rounds, buffs, encounter detection and the fight; has the pieces a ride-along would reuse (buff recheck, GMCP fighting signal, target match, fight triplet) and the only branches on run mode | change | mode branches `autoleveling-engine.ts:1484`, `:1590`, `:3043`, `:3058`, `:3063`; encounter detection `:3041-3088`; `engageTarget` `:2973`; fight triplet in `flushInjected` `:3107-3190`; buff recheck `:2844` |
| Web types, `autoleveling-types.ts` | `AutoLevelMode` is a closed union of four values; the config carries `mode` | change | `autoleveling-types.ts:252`, `:324` |
| Web config load, `autoleveling-normalize.ts`, `autoleveling-user-paths.ts`, `autoleveling-wizard-config.ts` | Validate and migrate a stored `mode` (unknown values fall back to the default) | change | `autoleveling-normalize.ts:100-127` (`VALID_MODES`) |
| Web UI: `AutoLevelingModal.tsx`, `AutoLevelingWizard.tsx`, `wizard/ReviewStep.tsx`, `wizard/useWizardDraft.ts`, `CommandInput.tsx`, `LayoutShell.tsx`, HUD shells, `pages/MainContainer.tsx` | Where the run mode is chosen, shown and passed down | change | mode radio list `AutoLevelingModal.tsx:1825-1855`; run-mode group `AutoLevelingWizard.tsx:774`; 16 files reference `auto_level`, 14 reference `sightsee` (listed by `grep -rln` under `apps/game-client/src`) |
| Web help text: `ScriptingHelpModal.tsx`, `wizard/CombatHelp.tsx`, `wizard/TargetsHelp.tsx` | End-user explanation of the run modes and steps | change | `ScriptingHelpModal.tsx` references `sightsee`; the other two are the Combat and Targets step help |
| Mobile engine, `shatteredarchive-mobile/dsl-client/features/autoleveling/autoleveling-engine.ts` (3214 lines) | A separate copy of the engine with the same mode branches and the same fight signal | change | `autoleveling-engine.ts:1485`, `:1591`, `:2921`, `:2936`, `:2941`; `isFighting` `:403`, `:696` |
| Mobile types, draft, status, config, user paths: `autoleveling-types.ts`, `autoleveling-draft.ts`, `autoleveling-status.ts`, `autoleveling-wizard-config.ts`, `autoleveling-user-paths.ts` | Mode union, the screen's own `DraftMode` (three values), the status text that names a mode | change | `autoleveling-draft.ts:44`; `autoleveling-status.ts:18`, `:48` |
| Mobile screens: `app/autopilot.tsx`, `components/autoleveling/AutopilotHelp.tsx`, `AutopilotSettingsCard.tsx`, `AutopilotPlayControl.tsx` | Where the mode is picked and explained on the phone | change | mode list `app/autopilot.tsx:30`; Help names the run modes (`docs/features/autopilot.md:193`) |
| Docs: `docs/game/autopilot.md` (595 lines), `shatteredarchive-mobile/docs/features/autopilot.md` (294 lines), folder `.annotated` / `.ai-context` indexes in both autoleveling folders | Developer docs for the engine's behavior; the web one has per-feature sections and Workflows | change | headings listed from both docs this session |
| Copilot link, `apps/game-client/src/features/copilot/autopilotLink.ts` and `hooks/useAutopilotSignals.ts` | Reads autopilot state; may need to know a new mode exists | Unknown: not read | `autopilot-signals.ts` (29 lines) exists; callers not opened |

## Stakeholders

- **Players running a ride-along character** (web and mobile): the people the mode is for. The leader's player is affected indirectly (the
  companion fights what they fight).
- **The owner**: decides the product rules in the Unknowns below; signs off the data-classification draft.
- **Docs**: web developer doc, mobile developer doc, and end-user help in both clients (players are the audience).
- **Mobile repo** (`shatteredarchive-mobile`): a second repository on its own branch; its engine is a separate copy, not a shared package.
- **Other open autopilot items** that edit the same engine and screens (see Dependencies).

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| GMCP `char_data` fighting flag (`is_fighting`) and vitals | Internal | Read | Already read as the combat signal (`autoleveling-engine.ts:710-732`, `:1154-1160`); no change if the mode uses the same signal |
| Autopilot config incl. `mode` | Internal | Store (per-connection localStorage / mobile storage) | One more allowed value; older stored configs keep working through the normalizer |
| Selected targets (look name, keywords) | Internal (game data) | Read | Reused |
| Commands sent to the game (buff casts, engage, combat abilities) | Internal | Send | Same rule rows; new trigger conditions |
| A leader's identity, if the mode needs one (a character name) | **Personal** (character names, per the classification file) | Would be stored in config if added | New, and only if the design needs a leader name. If stored, it must not be committed in docs or tests as a real name; check whether config or its records are cloud-synced before storing it |
| Terminal text lines seen while assisting (room lines, leader's actions) | Personal when they carry names | Read in memory | Debug logging (`dbg`) would need care not to log other players' names |

Flag: nothing moves data up a class unless a leader name is stored or logged; that decision is open (see Decisions).

## Inputs for sizing

Counted facts, not sized: that is for a human.

- Repositories touched: 2 (this repo and `shatteredarchive-mobile`).
- Engine files: 2 (3337 and 3214 lines), each with 5 or more places that branch on `mode` (listed above).
- Files that reference the existing mode values: web `sightsee` 14, `auto_level` 24, `dry_run` 10; mobile `sightsee` 11, `auto_level` 22, `dry_run` 8
  (`grep -rln <value>` over `apps/game-client/src` and `dsl-client`, tests included, `node_modules` and `coverage` excluded).
- Existing tests in the area: web 33 test files in `features/autoleveling/` plus 16 in `components/wizard` and the modal; mobile 42 files in
  `features/autoleveling/__tests__/` plus `components/__tests__/AutopilotScreen-test.tsx`.
- Docs: 2 developer docs plus end-user help text in 2 clients.
- Storage keys, endpoints, schemas, migrations: none known to be needed (config `mode` already exists and has a migration path); cloud sync
  carries records, not the run mode (`docs/game/autopilot.md:124-138`), unconfirmed for a new setting.
- Deploy artifacts: none identified (client-side only). Mobile needs its own build.
- Unknowns: 11 (below).

## Dependencies and order

- The project's rule is to finish a web feature before porting it to mobile (owner decision recorded in memory), so the order is web first, mobile after.
- Other open items edit the same engine and screens and may conflict or share work: `2026-11-27_autopilot-buff-duration-and-chained-conditions`
  (buff recast and chained conditions: the "defined buffs" the mode keeps up), `2026-11-13_editable-autopilot-targets-synced` (the "selected
  targets"), `2026-11-27_automation-emergency-stop`, `2026-11-18_autopilot-live-test-findings`, `2026-09-12_autoleveling-mobile-port`.
- Verifying it against a real party needs two clients logged in at once; the Simulacrum is the dev-stack place to try it (see the open
  Simulacrum items), not the production game.

## Risks and unknowns

1. **Who is the leader, and how does the character know?** Answered: no leader is identified (GMCP only, see Decisions); the rest of this
   entry is kept as first written. Not in the request. Options in the game's terms (a named character, whoever
   the character follows, the group leader) were not researched against the game's group commands. A wrong assumption changes the data stored.
2. **What "assist" means in game terms.** Whether it is the MUD's assist command, attacking the leader's target, or a joined fight. Not verified
   against the game; `archive_ask` was not used here. The existing engage command is the configurable `initiationCommand` (default `kill {name}`),
   `autoleveling-engine.ts:2976`.
3. **Fights started by someone else.** The existing fight handling is built around an encounter the engine started: the death and condition
   handlers return early when no encounter match is tracked (`autoleveling-engine.ts:690`, `:897`). Whether combat that begins without the
   engine engaging is handled the same was not tested.
4. **Out of combat does nothing.** The existing engine always walks its route; the request says the ride-along stops while out of combat. Answered:
   the character does not move itself, it follows its leader through the game's group follow. Still open: how the engine behaves while the
   character is carried between rooms by following (for example the room-scan and encounter detection that run on room arrival, and whether the
   run needs a path or an area at all).
5. **"Selected targets when they are seen"** reuses the target list and the look-name match (`tryDetectEncounter`, `:3041-3088`); whether the
   list in this mode is the same list, and whether "seen" means a room line or the leader's target, is open.
6. **Same defined rules.** The fight rules are `steps.fight.pre/exec/post` plus row options and conditions; which buff and fight rows apply in
   this mode (the same ones, or a separate set) was not decided.
7. **Interaction with the automation emergency stop and with pause/stop** (`autoleveling-engine.emergencyStop.test.ts` exists; behavior in a
   new mode not examined).
8. **Mobile background behavior**: the mobile engine's run survives remounts and background through the connection manager and a foreground
   service (per project memory); how a long idle "waiting" mode interacts with that was not checked.
9. **Copilot link and status**: `autopilotLink.ts`, `useAutopilotSignals.ts` and the status text may switch on mode; callers not read.
10. **Incidental matches**: a search for assist/follow/group in the autoleveling folder hit six files (engine, class defaults, classes, content
    types, content, a test); none were opened, so there may already be related concepts.
11. **Data-classification file is DRAFT**; stored leader names depend on it.

## Out of scope

- Any change to the leader's client or a server-side party feature; the request is about the ride-along's autopilot.
- Changes to the existing modes (Disabled, Dry Run, Auto Level, Sightsee) beyond what adding a fifth value requires.
- New combat rules, new ability conditions or buff-recast logic; the request says to use the defined rules.
- Production deployment (the owner handles it).

## Decisions for the human

**Answered by the requester on 2026-12-02:**

1. Leader: **no leader, GMCP only.** The mode fights whenever GMCP says fighting; no leader name is stored, so the Personal-data row above does
   not apply. Consequence (open question 1 and 3 remain as a design detail): the mode cannot tell the leader's fight from any other fight.
2. Movement: **the character does not move itself.** It is used while grouped, so it follows its leader automatically through the game. The mode
   drives no movement. The requester added that it could in theory be used as a self-buff-maintainer, but that is not the purpose.
3. Rows: **the same buff and fight rows as Auto Level.**
4. Platforms: **web first, then mobile.**

The options as first put to the requester:

1. **How the leader is identified.**
   - A name the player enters: simple to state, but stores a character name (Personal data) and needs a place in the config and the screens.
   - Whoever the character follows or whoever the group's leader is, read from the game: stores no name, depends on what the game reports.
   - No leader at all, just "fight when GMCP says fighting": nothing stored, but the mode cannot tell a leader's fight from any other.
2. **Does the ride-along move?**
   - Stays put and assists only (nothing to route; the area and path pickers do not apply).
   - Follows the leader through the game's own follow, with the mode not driving movement.
   - Walks the autopilot route as today with the fight rules replaced (not what the request describes).
3. **Which rows apply.** The same buff and fight rows as Auto Level, or a separate set for assisting. Same rows keep one setup; a separate set adds a
   second editor on both clients.
4. **Platforms in the first release.** Web and mobile together (the request), or web first and mobile after (the project's usual order).
