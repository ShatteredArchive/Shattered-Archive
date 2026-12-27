# Scope: Opponent card, a local-only estimate of an opponent's life range

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ 522b0ef2 (with uncommitted changes) · Date: 2026-12-26
Data classification of this work: personal (rules: docs/standards/data-classification.md, DRAFT)

## What the work is

A local-only tool that takes an opponent's name, finds the fights in the game logs where that opponent was defeated, walks each one back
to its start and turns the damage seen into a life range. The result is stored as one lookup value per opponent. A local-only entry under
the Game menu runs the job on demand and shows the card.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| Damage line parsing (`apps/dsl-log-viewer`) | Turns a log line into attacker, target and a damage band (min and max per verb) | change or reuse | `src/damageParser.ts:45` (`DAMAGE_RANGES`), `:150` (`parseDmgLine`), `:204` (`dmgSource`), `:235` (`dmgTarget`), `:325` (`canonActor`) |
| Game client damage values | A second copy of the verb values, ported into the viewer | reuse | `apps/game-client/src/features/combat/damage/damage-map.ts` |
| Opponent condition phrases | Seven phrases that give an opponent's health percentage band during a fight; a second signal beside summed damage | reuse | `apps/game-client/src/features/combat/opponent-buckets.ts:2` |
| Fight boundaries | Existing fight monitor that reacts to death lines | reuse or reference | `services/copilot-core/src/fight/monitor.ts:224` |
| Server-side job | A browser cannot read the log folders, so something local must run the search and hold the results | new (host undecided, see Decisions) | log mounts: `deploy/docker-compose.shattered-archive-experimental.yml` (game-server and copilot-server `volumes`) |
| Game menu entry and card window | Local-only entry that triggers the job and shows the result | new | `apps/game-client/src/components/MainMenuBar.tsx:274` (the Copilot entry) |
| Local-only build switch | Keeps the feature out of production builds | new or reuse | `apps/game-client/vite.config.ts:45-46`, `deploy/game-client.Dockerfile:52-66`, experimental compose lines 158-160 |

## Stakeholders

- **Owner:** the only user; runs the local stack, holds the logs and decides which logs are read.
- **Other players:** the logs and cards identify them. Nothing about them may reach the repository, a PR or a production build.
- **Production game client users:** must see no change. The shared Dockerfile and menu are the places where it could leak.
- **DSL log viewer and combat-compression users (web and mobile):** affected only if the shared parser changes. The viewer's
  `.ai-context` requires the parser and both compression plugins to change wordings together.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Game logs (character names, gameplay) | Personal | Read | A new reader of existing logs |
| Opponent cards (name, life range, fight evidence) | Personal | Write, Store | **New:** a per-person profile derived from logs, which did not exist before |
| Opponent name entered in the UI | Personal | Send (browser to the local job) | New; local stack only |
| Job diagnostics | Internal | Log | Must not contain names or log lines |

## Inputs for sizing

Not sized: that is for a human.

- Apps touched: `game-client`, plus one server-side host (new or existing); `dsl-log-viewer` if its parser changes.
- Log material under the DSL repository's `GameLogs` folder: 12 GB in total. File counts by extension: 480 `.jsonl` (452 of them under the
  Docker game-server folder), 980 `.txt` (738 at the top level), 5785 `.gz` plus 19 `.gzip` (`find` piped to `sort | uniq -c`).
- The `DSL-Logs` repository has no commits, so it is not a source.
- Damage verb tables: 2 copies in this repository (viewer and client).
- Complications named in the item: 3 (withstanding death, copies, shadows).
- Abilities found that bear on them (`archive_abilities`, searches `death`, `image`, `shadow`): Withstand Death (Necromancer 30), Mirror
  Image (Illusionist 30), False Image (Illusionist 22), Summon Shadow (Illusionist 39, Shadowmage 39).
- New surfaces: 1 menu entry, 1 window, at least 1 job endpoint, 1 result store.
- Existing tests: 7 test files in `apps/dsl-log-viewer/test`; 1 in `features/combat` (the condition probe).
- Docs: `docs/dsl-log-viewer/` has a developer doc and a user guide. No doc exists for this feature.

## Dependencies and order

- The log folders live in the DSL repository, outside this one, and reach containers through bind mounts.
- The job must exist before the menu entry has anything to trigger.
- The mana proposal (`2026-12-26_opponent-card-mana-estimate`) depends on this one.

## Risks and unknowns

- **Range width.** A damage line gives a verb, not a number. Each verb is a band (4 HP wide up to `MANGLES`, 15 to 25 above it), and the
  top verb has no upper limit, so a long fight adds up to a wide range.
- **Damage that is not a verb line:** weapon flag procs, damage over time, and healing or regeneration during the fight.
- **A log sees only what its owner saw.** A fight joined or left part way through gives only a lower bound.
- **Withstand death:** the wording it leaves in a log was not searched. Which races have a similar ability was not found; the ability
  search does not cover racial traits.
- **Copies and shadows:** the wording and naming of their damage and death lines was not searched. If a copy's death line matches the
  real opponent's, the estimate would be far too low.
- **Temporary health changes:** at least one spell (Enhanced Constitution, Battlemage) raises the damage a target can take, so two fights
  against the same player can give different totals.
- **Name matching:** `canonActor` strips leading articles, so a creature and a player could share a name. How disguised or unseen
  opponents appear in damage lines was not checked.
- **Log formats:** the parser reads text lines. `.jsonl` logs hold raw, unaligned stream chunks that must be rebuilt into lines first
  (`apps/dsl-log-viewer/scripts/corpus-hp-rounds.mjs` does this). The `.gz` archive contents were not opened.
- **Overlap between sources:** the same fight may appear in both a text log and a server log, and be counted twice.
- **Run time:** a search of the whole corpus on demand has not been timed. The header of the existing corpus script states about 10
  minutes over a 4 GB server-log corpus.
- **New Personal data store.** The cards are a new profile of real players. They must sit in git-ignored storage, and tests, screenshots
  and docs must use invented names (`docs/standards/edge-cases/game-data-privacy.md`).

## Out of scope

- Mana estimation and the mapping of scrambled spells (separate proposal).
- Any production or mobile client feature, and any hosted or shared database of opponents.
- Exact HP values: the output is a best-effort range.
- Automating anything in the game from a card.

## Decisions for the human

Both decided by the owner on 2026-12-26.

1. **Which logs are searched?** The server `.jsonl` logs and the `.txt` logs. The compressed archive is not searched. The same fight can
   appear in both sources, so duplicates must be detected.
2. **Where does the job run?** In a new local-only service, separate from the production services. It adds one container, image and route,
   and needs read-only access to both log folders.
