# DSL log viewer

`apps/dsl-log-viewer` (package `@shatteredarchive/dsl-log-viewer`) is a browser app that reads a Shattered Archive / DSL game log, plays it back with its
colours, tallies damage and avoided attacks per round and per fight, and exports the result as plain text, BBCode, HTML or an image. It began as its own
repository (`DslLogViewer`, same author); on 2026-12-16 it moved here as one import commit with no history. The old repository was left as it was.
The app runs entirely in the browser: it has no server, no storage and no account. A log never leaves the page unless the user types a URL to load it from.

For players, what to click: [user-guide.md](user-guide.md). Record shapes for agents: [../agent/dsl-log-viewer-log-formats.md](../agent/dsl-log-viewer-log-formats.md).

## Files

| File | What it holds |
|---|---|
| `apps/dsl-log-viewer/src/App.tsx` | The two tabs, **JSONL Playback** and **Paste / Text Log**. Nothing else. |
| `apps/dsl-log-viewer/src/components/LogPlayback.tsx` | The jsonl reader (`parseLog`), the xterm terminal, timed playback, the URL loader, the exports (`collectAnsiLines`, `recordLines`, `ansiToBBCode`). |
| `apps/dsl-log-viewer/src/components/LogPasteViewer.tsx` | The text reader: format detection, the on-screen render, "Show Whole Log" popup, the exports including "Copy as Image". |
| `apps/dsl-log-viewer/src/components/toolbarStyles.ts` | The one look of the toolbar buttons and options (`btnStyle`, `optionLabelStyle`, `optionGroupStyle`), used by both tabs. The corner radius and font come from the template defaults in `src/index.css`; a new toolbar button takes `btnStyle` so the two tabs stay alike. |
| `services/combat-text/src/damageParser.ts` | The shared parser (package `@shatteredarchive/combat-text`, re-exported by `apps/dsl-log-viewer/src/damageParser.ts`): damage verbs and bands, defence rules, per-round and per-fight summaries, ANSI to HTML. Pure functions, no DOM. Both tabs use it. |
| `apps/dsl-log-viewer/scripts/build-clean-jsonl.mjs` | `clean-jsonl`: builds a small jsonl from a raw log plus a hand-cleaned text copy of it. |
| `apps/dsl-log-viewer/scripts/corpus-hp-rounds.mjs`, `corpus-hp-analyse.mjs` | Reproduce the damage-band measurements (below). They need the private game-server log corpus. |
| `apps/dsl-log-viewer/test/*.test.mjs`, `test/fixtures/*.txt` | The tests and their invented logs (below). |
| `deploy/dsl-log-viewer.Dockerfile`, `deploy/nginx/dsl-log-viewer.conf` | The image: Vite build served by nginx on 5900 (see Deploy). |

## How a log becomes a screen

- **JSONL Playback** reads one JSON object per line. `parseLog` keeps the records that carry game text, sorts them by `timestamp` (stable) and the
  terminal writes each record as it is. Playback steps through the records by their timestamps; the pause, resume, seek and exit buttons move that cursor.
- **Paste / Text Log** reads text. It detects the format (DSL raw log with `¤TS=…¤` prefixes, Mudlet timestamped, plain text with `HH:MM:SSa|p`, plain
  text, plain text with ANSI colours), shows the name and line count, and renders through the same path the exports use.
- **Damage and defences.** Each combat line goes through `parseDmgLine` / `parseDefenceEvent` in `damageParser.ts`. Rounds are split on a gap of 4 seconds
  where the format has timestamps, otherwise on a blank line or a prompt line; a paste is always one fight. `buildRoundSummaryLines` and
  `buildFightSummaryLines` produce the summary blocks, with the defence rows from `computeDefenceStats` and `buildDefenceLines`.
- **Exports match the screen.** Copy and Download for plain text, BBCode and HTML, and the PNG, are built through the same render path as the terminal, so
  they carry the inline damage numbers, the round and fight summaries and the Defences block. The three **Skip** checkboxes (damage summaries, round
  summaries, inline summaries) apply to them; Skip damage summaries gives the source text line for line.
- **Blank lines.** The terminal view writes each record as it is; the exports split a record with `recordLines()`, where a trailing newline ends the last
  line and does not start an empty one. The details, and why `clean-jsonl` has `--legacy-export`, are in the agent page.

## Defence tracking

Both tabs tally avoided attacks next to the damage in every round and fight summary: dodge, parry, shield block, danger sense, slip and pit guard (a
second-forearm deflection counts as its own pit guard defence, shown as `N 2nd arm`). An example of the block, with invented names:

```
Defences · rate = defended ÷ (defended + hit); misses shown apart
  You vs Aria: 4/9 defended (44.4%)  5 hit · 1 missed  dodge 2 (22.2%) · parry 1 (11.1%) · danger sense 1 (11.1%)
  Aria vs You: 3/8 defended (37.5%)  5 hit · 0 missed  slip 1 (12.5%) · pit guard 2 (25.0%) (1 2nd arm)
  All defenders: 7/17 defended (41.2%)  ...
```

- **Rows are defender-versus-attacker pairs.** The game only shows a defence to the people in the fight, so only pairs where You are the defender or the
  attacker (or where a defence was actually seen) are reported. Pooling every damage line aimed at a mob (weapon procs, a steed, other players) inflates the
  denominator with attacks whose defences are never shown.
- **Rate = defended ÷ (defended + hit).** Outright misses are listed beside it, not inside it. Hits are every damage line from that attacker, spells
  included, so a mixed spell and melee fight reads accordingly.
- A defence that names no attacker (danger sense) goes to the defender's only attacker when there is exactly one (a duel); otherwise to an
  `unnamed attacker` row.
- Defence lines are not damage. "X senses they're about to be hit and deflects the blow" contains the word "hit" and was once tallied as a 10.5 hit.
- The wording lives in `DEFENCE_RULES` in `damageParser.ts`. Dodge, parry, shield block, "senses your attack coming" and the bystander pit guard line were
  counted in the server log corpus; slip, "You sense you're about to be hit…" and the other pit guard lines are the owner's wording and have no corpus
  evidence yet. Third-person dodge, parry and block lines never appear in the corpus, so they are not parsed.
- The attacked-with word may be a skill ("parries your jab", "dodges your uppercut", "blocks your jab with a shield") and counts like the plain "attack"
  forms.
- A trailing one-letter marker after two or more spaces ("Your pierce hits Ilvane.  V") is ignored; it used to make the target and the target plus marker two
  different targets.
- "You get hit by <name>'s concealed dagger!" is damage that name dealt to You. Item procs ("A flash of holy power erupts from <item> and hits X!") are one
  `Weapon effect` actor, listed in the damage totals and never in a defence row.

### Change together

The web client's `combat-compression` plugin and the phone app's copy of it squelch the same defence lines (one toggle per defence, Avoidance group). The
three places hold one wording and change as one set:

- `services/combat-text/src/damageParser.ts` (`DEFENCE_RULES`);
- `apps/game-client/src/features/plugins/core-plugins/combat-compression.plugin.ts`;
- the phone app copy, `dsl-client/features/scripts/plugins/combat-compression.plugin.ts` in the sibling repository `shatteredarchive-mobile`.

The viewer and the web plugin are now in one repository, so one change set covers both; the phone app is still a second repository.

```mermaid
flowchart TD
  A["Change a defence wording in the web plugin"] --> B["Change services/combat-text/src/damageParser.ts in the same change set"]
  A --> C["Change the phone app plugin in the sibling repository"]
  B --> D["Notes in both plugins and the viewer docs point at apps/dsl-log-viewer"]
```

## Damage tiers and weapon flags

Measured from the server log corpus on 2026-12-02.

`DAMAGE_VALUES` holds one number per verb: the **midpoint of a band** (`DAMAGE_RANGES` has the bands). Scratches 1-4, grazes 5-8, hits 9-12, injures
13-16, wounds 17-20, mauls 21-24, decimates 25-28, devastates 29-32, maims 33-36, MUTILATES 37-40 … MANGLES 53-56, DEMOLISHES 57-60, DEVASTATES 61-75,
then 25 wide: OBLITERATES 76-100, ANNIHILATES 101-125, ERADICATES 126-150, GHASTLY 151-175 … INDESCRIBABLE 251-275, UNSPEAKABLE 276 and up. It is not a
median or an average of observed damage.

The bands were checked on 797,955 combat rounds (HP from the `char_data` before each prompt), looking at rounds where exactly one damage line was aimed at
You, with no flag, heal, tick or bleed line. The **upper edge of every band holds exactly** (the most HP ever lost for one line: scratches 4, grazes 8,
hits 12, injures 16, wounds 20, mauls 24, decimates 28, devastates 32, maims 36, MUTILATES 40, DISEMBOWELS 44, DISMEMBERS 48, MASSACRES 52, MANGLES 56,
DEMOLISHES 60, ANNIHILATES 125). The **lower edge does not**: the HP actually lost is spread from 0 up to the band's top, so a midpoint overstates real HP
loss for the low tiers.

| verb | typical HP lost per line (least squares) | as a share of the midpoint |
|---|---|---|
| hits (9-12) | 5.0 | 48% |
| injures (13-16) | 10.5 | 72% |
| wounds / mauls | 16.5 / 19.7 | 89% / 88% |
| decimates .. DISMEMBERS | 24.5 .. 44.0 | 92-95% |

So `dmg` totals are "damage the messages imply", and a fight of mostly low tiers reads about twice the HP it really cost.

Weapon flags: only the "A flash of holy/unholy power erupts from <item> and hits X!" lines carry a damage word, so they were being scored as a 10.5 "hit".
They are now a flat `WEAPON_EFFECT_DAMAGE` (5, the owner's figure) under one `Weapon effect` actor. Vampiric drains are counted too (below); the
other flag echoes ("freezes", "is burned by", "You are shocked by" …) have no damage word and are not counted. HP lost by You per flag line, from the same rounds (least squares, a
tier hit plus the flag line): shocked 3.3, burned 4.2, frost 3.8, vampiric ("drawing your life away") 3.2, holy wrath 4.4, unholy wrath about 1, mana drain
about 1 (it drains mana; HP is noise). Damage in the game is a whole number, so the working values in `WEAPON_FLAG_DAMAGE` are whole: **shocked 3, burned 4,
frost 4, vampiric 4, holy and unholy 5 (the flash) and 4 (the wrath)**, and mana drain 1 (it drains mana, so the HP figure is noise; the old project notes said 0, the code says 1 and is left as it is). Holy and unholy do the same damage by design; the corpus reading of
about 1 for unholy wrath is treated as misleading and is not used. The measured numbers are HP after any reduction, so the nominal value is probably a
little higher, which fits "about 5". The flash lines never land on You in the corpus, so their 5 is the owner's figure, not a measurement.

**Vampiric drains** (`CombatReader`, shared with the opponent card). "(weapon) draws life from X." and "You feel (weapon) drawing your life away." take
4 from the victim and give the wielder 2 (`VAMPIRIC_DAMAGE`, `VAMPIRIC_HEAL`; both averages, see [the opponent card](../game/opponent-card.md)). A drain
adds to damage totals but is not a hit or an attack, so hit, miss and defence counts do not move. The line does not name the wielder: it is whoever just
swung at the victim, or the weapon's usual owner in that log (`DrainLedger`). When neither fits, the damage is listed under `?` and nobody is credited with
the healing. Round and fight summaries list each pair under "Vampiric" with the damage and healing. Tests: `apps/dsl-log-viewer/test/drains.test.mjs`.

Reproduce, with the private corpus folder at hand: `node apps/dsl-log-viewer/scripts/corpus-hp-rounds.mjs "<corpus folder>" out.tsv` (a long run), then
`node apps/dsl-log-viewer/scripts/corpus-hp-analyse.mjs out.tsv by-verb.json`. Without arguments the first script prints its usage and exits with 2.

## Loading a log from a URL

On the JSONL Playback tab the **Load URL** button fetches a log from an address the user types (`loadFromUrl` in `LogPlayback.tsx`). It first rewrites an
address that starts with `https://shatteredarchive.com` to `http://shatteredarchive-csharp:5000`, a container name that only resolves inside the old
development network, and tries that; when it fails (it always does in a normal browser) it fetches the address as typed. So in practice the typed address
is fetched directly, and the rewrite is dead weight kept from the old repository. Two limits follow:

- the address must allow cross-origin reads from the viewer's origin (the viewer sends a plain `fetch`, no credentials);
- on the production site the edge's content security policy (`deploy/nginx/includes/security-headers.conf`) allows `connect-src 'self'` plus the auth
  origin and the page's own websocket, so a URL on another origin is refused by the browser there. Loading a file from disk or pasting text works anywhere.

The rewrite was left as it was (a move changes no behaviour); removing it is a separate decision.

## Ports

The dev server and the container both use **5900** (`vite.config.ts` fixes the dev port; the image's nginx listens on 5900, see `docs/ports.md`). The edge
container of both compose files also publishes host port 5900 (a publish that predates this move; the edge has no listener on 5900, the proxy to the viewer
goes by container name on `sa-shared`), so a machine that runs either compose stack already has something on host port 5900 while the edge is up. `vite.config.ts` does not set `strictPort`, so
`pnpm dev` then serves on the next free port and prints it; the allowed host names do not depend on the port.

## Tests

`pnpm --filter @shatteredarchive/dsl-log-viewer test` runs Node's built-in runner over `test/*.test.mjs`. The files import `services/combat-text/src/damageParser.ts` directly (Node
strips the types; the Node floor in `CLAUDE.md` is enough). `test:coverage` adds Node's coverage report.

| Test file | What it checks |
|---|---|
| `damage-ranges.test.mjs` | Each verb value is the midpoint of its band, the bands tile 1 to 275 without gap or overlap, and the flag values are whole numbers. |
| `defences.test.mjs` | Each defence rule, skill-named defences, the marker, concealed dagger, weapon effect lines. |
| `non-combat-lines.test.mjs` | Lines that look like combat but are not (the wimpy and hit-points lines, speech, dark-heal wording) stay out of the tally. |
| `duel-a.test.mjs`, `duel-b.test.mjs`, `duel-c.test.mjs` | A whole invented duel from `test/fixtures/duel-*-plain.txt`: the tally must equal independent line counts taken from the file itself. |
| `pov-vs-arena-view.test.mjs` | The same invented fight seen from the fighter and from the arena (`arena-fight-pov.txt`, `arena-fight-arena-view.txt`). |

The fixtures are invented: codenames and made-up fights, never real log text. They were rewritten when the project moved so that no player or character
name from a real log is in the repository (`docs/standards/edge-cases/game-data-privacy.md`, PRIVNAME-02). A new fixture follows the same rule; the count
checks in the duel tests are computed from the fixture, so editing a fixture line makes the matching test fail until the expected numbers are checked again.

## Cleaning a raw jsonl

A raw game log holds prompts, GMCP and repeated text. To get a small jsonl that keeps only what a hand-cleaned plain-text copy keeps (colours and timestamps
included):

```
pnpm --filter @shatteredarchive/dsl-log-viewer clean-jsonl -- "<raw>.jsonl" "<clean>.txt" ["<out>.jsonl"] [--legacy-export]
```

- `<out>.jsonl` defaults to the clean text's path with a `.jsonl` extension; an existing file is overwritten.
- Every non-blank line of the clean text must exist in the raw log (the colours come from there); the script stops and lists any line that does not.
- It replays the viewer over its own output (the text export and, by default, the terminal view) and exits with an error unless the result equals the
  clean text.
- Load the result on the **JSONL Playback** tab and tick **Skip damage summaries** before using the Copy and Download buttons.
- **Blank lines:** by default they are written as real blank lines, which needs a viewer build with `recordLines()` in `LogPlayback.tsx`. Older builds add
  an extra blank line after every record in the exports; for those pass `--legacy-export`, whose exports are right but whose on-screen terminal shows no
  blank lines between messages.

The record shape is described in the header of `apps/dsl-log-viewer/scripts/build-clean-jsonl.mjs` and in the agent page.

## Deploy

The live site, https://dsl-log-viewer.shatteredarchive.com/, is a static single-page app served by nginx inside a container named `dsl-log-viewer`
(port 5900, network `sa-shared`). The edge proxies that host name to `dsl-log-viewer:5900` (`deploy/nginx/edge-subdomains.conf`); that route did not change
with the move. The container is still the one built from the old DslLogViewer repository until the owner switches it.

**Local stack and HSTS.** Production answers `shatteredarchive.com` and its subdomains with `Strict-Transport-Security: ...; includeSubDomains`, so a browser that has
visited production will not use plain `http://` for `dsl-log-viewer.shatteredarchive.com`, even when the hosts file points it at `127.0.0.1`. The local edge therefore
serves the host over HTTPS too: a block in `deploy/nginx/includes/tls-dev.conf` with its own mkcert certificate, `deploy/nginx/certs/dsl-log-viewer.shatteredarchive.com.pem`
(issued by `deploy/scripts/setup-certs.ps1` / `.sh`; the `.dev` certificate does not cover a `.com` name). Without it the browser shows an HSTS error with no way to proceed.
After issuing or replacing the certificate: `docker exec shatteredarchive-nginx nginx -t`, then `docker exec shatteredarchive-nginx nginx -s reload`.

- **Image:** `deploy/dsl-log-viewer.Dockerfile` builds from the repository root with the shared lockfile (`pnpm install --frozen-lockfile`, then
  `pnpm --filter @shatteredarchive/dsl-log-viewer... build`) and serves `dist/` with `deploy/nginx/dsl-log-viewer.conf` (listen 5900, unknown paths answer
  `index.html`). The pins and the Corepack and apk lines are the ones of the other images (`docs/claude/docker-pinning.md`).
- **Compose:** a service `dsl-log-viewer` in `deploy/docker-compose.yml` and in `deploy/docker-compose.shattered-archive-experimental.yml`, with the same
  container name, image name `shatteredarchive-dsl-log-viewer`, `expose: 5900` and `sa-shared` as the old one. It has `profiles: ["dsl-log-viewer"]`, so a plain
  `up` of either stack does not start it, does not collide with the old container (same name), and leaves the resolved configuration of the stack exactly as it
  was. `docker compose -f deploy/docker-compose.yml config --services` does not list it; with `--profile dsl-log-viewer` it does.
- **Proof before the switch:** build the image, run it under another name on a loopback port, and check `/`, an unknown path (the fallback) and the asset names
  against `apps/dsl-log-viewer/dist`; `dsl-log-viewer-check.mjs` in the browser-test tool (Shattered-AI `tools/browser-test`) pastes an invented log, opens
  playback and fails on any Content-Security-Policy violation when the edge's header is added. Nothing running is touched.
- **The switch is the owner's step.** It stops and removes the old project's container (same name) and starts this service only
  (`deploy/docker notes.md`, the DslLogViewer block). Production deploys are the owner's; nothing here runs them.
- **Afterwards:** remove the `profiles` line from both compose files, stop using the old repository's compose files, and archive the old repository.

```mermaid
flowchart TD
  A["Code lives in apps/dsl-log-viewer in the main repository"] --> B["Image built from the repository root with the shared lockfile, deploy/dsl-log-viewer.Dockerfile"]
  B --> C["Compose service dsl-log-viewer in the main compose files, behind a profile until the switch"]
  C --> D["Owner stops the old standalone project and starts the profile service"]
  D --> E["Container dsl-log-viewer on sa-shared, port 5900, unchanged name"]
  E --> F["Edge route unchanged: proxies to dsl-log-viewer:5900"]
```

## Switching the live container

The owner's steps; nothing in the repository runs them. State on 2026-12-16, read from the running container (`docker inspect dsl-log-viewer`, read only):
compose project `dsl-log-viewer`, service `dsl-log-viewer`, working directory `C:\Projects\DslLogViewer`, file `docker-compose.yml` there, image
`dsl-log-viewer-dsl-log-viewer`, restart policy `unless-stopped`, on the network `sa-shared` only with the alias `dsl-log-viewer`, no published port. The new
service has the same container name, network, alias and port 5900, so the edge route needs no change.

1. **Build the new image without starting anything** (from the repository root; use the `-p` and `-f` you normally use for that stack):

   ```
   docker compose -f deploy/docker-compose.yml --profile dsl-log-viewer build dsl-log-viewer
   ```

2. **Optional proof under another name**, on a loopback port, before touching the live one:

   ```
   docker run -d --name dsl-log-viewer-proof -p 127.0.0.1:22990:5900 shatteredarchive-dsl-log-viewer
   curl -s http://127.0.0.1:22990/ | grep -o "assets/[A-Za-z0-9_.-]*" | sort -u
   docker rm -f dsl-log-viewer-proof
   ```

   The asset names must equal the files in `apps/dsl-log-viewer/dist/assets` of the same checkout. The Playwright check `dsl-log-viewer-check.mjs` in
   `tools/browser-test` (Shattered-AI) can be pointed at that address.
3. **Switch.** Stop and remove the old project's container, then start the new service only. The viewer is unavailable between the two commands; the edge
   resolves the name at request time, so it answers again as soon as the new container is up.

   ```
   docker compose -f C:\Projects\DslLogViewer\docker-compose.yml down
   docker compose -f deploy/docker-compose.yml --profile dsl-log-viewer up -d --no-deps dsl-log-viewer
   ```

   `down` leaves `sa-shared` alone (the old file declares it external). The old image stays in the local cache.
4. **Check through the edge** with the production host name, on the machine that runs the edge:

   ```
   curl -s -H "Host: dsl-log-viewer.shatteredarchive.com" http://127.0.0.1/ | grep -o "assets/[A-Za-z0-9_.-]*" | sort -u
   ```

   The page must come back with the same asset names as step 2. Then open https://dsl-log-viewer.shatteredarchive.com/ and load an invented log. This
   command was written from the edge configuration (`deploy/nginx/edge-subdomains.conf`, that host listens on 80 behind the TLS front); the first real run
   after the switch is its proof.
5. **Roll back** if the page is wrong: remove the new container and bring the old project back from its folder, which this move does not touch:

   ```
   docker compose -f deploy/docker-compose.yml --profile dsl-log-viewer rm -sf dsl-log-viewer
   docker compose -f C:\Projects\DslLogViewer\docker-compose.yml up -d
   ```

   Add `--build` to the second command if the old image was pruned.
6. **Tidy up** once the owner is satisfied: remove the `profiles` line from the service in both compose files, stop using the old repository's compose files,
   and archive the old repository on GitHub. Until then do not delete `C:\Projects\DslLogViewer`.

The same service exists in `deploy/docker-compose.shattered-archive-experimental.yml` for the dev stack; the steps are the same with that file.

## Known limits

- The two `react-hooks/set-state-in-effect` warnings in the playback component are suppressed with a one-line reason, not restructured; restructuring would
  change playback behaviour and a move changes none.
- The URL loader behaviour above.
- Paste / Text Log has a file picker that accepts `.jsonl`, but it does not parse JSON; jsonl belongs on the JSONL Playback tab.
