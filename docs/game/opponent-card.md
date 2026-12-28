# Opponent card

A local-only estimate of how much life an opponent has, worked out from past fights in the game logs. It exists only on the owner's dev
stack; production builds and compose files carry none of it.

## Using it

The menu has **Opponent card…** on a local build only. Drag the window by its header, and resize it by its corner. Type a character name and press **Look up**.
Choosing the menu item again opens another window, so players can be compared side by side; Escape or Close shuts one at a time.

- **Likely base HP** is the best single guess at their health, and **Likely band** the range the middle half of the evidence falls in.
  Both come from watching their condition change ("quite a few wounds", "pretty hurt"), so healing inflates them much less.
- **Theoretical max** (only for an exported player with a known race, class and level) is what a perfect-roll character of their race
  and class should have in the crafted set they likely wear, with no other gear. Other HP gear adds up to 400 on top.
- **Gear and damage** lists the dragon skin they have been seen with, the damage they have been seen using, and their weapons.
  Which weapon an effect came from is inferred from the swing next to it, so treat it as a hint in group fights.
- **Tiny readings left out**: an illusion or decoy breaks after a hit or two and would read as a life of a few hundred HP. Readings
  under 500 are dropped when at least 3 larger ones exist. Damage spent on images between two real condition changes still counts,
  so the figures of an illusionist lean high.
- **With healing: 9 in 10 fights under** and **Most ever absorbed** are how much damage it has taken to put them down.
- **Life: about 1500 to 1900** appears instead when no condition change was ever seen; it comes from whole fights and may include healing.
  A fight far above the others is then left out and listed.
- **Condition readings** say how much the numbers rest on. With only a few, treat them as a hint.
- A character you never saw defeated still gets a card once a whole condition band was seen ("Never seen defeated").
- **No record** means no log shows that character being defeated or losing a whole condition band.
- **Rescan logs** reads new and changed logs; look the name up again afterwards.

It is a best guess: damage words only give ranges, and gear, level, healing and unseen damage all move it.

## For developers

### Pieces

| Piece | Where |
|---|---|
| Damage line parser | `services/combat-text` (shared with the DSL log viewer) |
| Log listing and line cleaning | `apps/opponent-card-server/src/sources/` |
| Fight extraction and combining | `apps/opponent-card-server/src/fights/` |
| Stored index and cards | `apps/opponent-card-server/src/store.ts` |
| Window and service client | `apps/game-client/src/components/OpponentCardWindow.tsx`, `apps/game-client/src/features/opponentCard/` |

### Looking up a name

```mermaid
sequenceDiagram
  participant W as Opponent card window
  participant S as opponent-card-server
  participant L as Log folders read only
  W->>S: POST /cards/lookup with the name
  S-->>W: stored card, or no record
  W->>S: POST /scan when the player presses Rescan
  S->>L: read new and changed log files
  W->>S: GET /scan for progress
  W->>S: POST /cards/lookup again
  S-->>W: card with low, high, fights and flags
```

A hit that ends with a damage note, "(50.5 damage)", has the note removed. Lines in the `¤TS=…¤M=…¤` event-log format are not read.

### What is read

`.txt` logs at the top of the text log folder and everything under its `Archived`, `Funny PK` and `Mudlet` folders, and the game server's
`.jsonl` logs. Not the compressed archive, not the Simulacrum's logs.

### How a fight is bounded

A fight ends at `<name> is DEAD!!`, where the name is one capitalised word. The walk back stops at an earlier death of that name, at
`<name> is in excellent condition.`, or after 400 lines that do not mention the name.

- The lower bound is the sum of the band minimum of every hit before the killing one, plus 1.
- The upper bound is the sum of the band maximum of every hit. It is unknown when no hit is seen in the 5 lines before the death, or a
  hit has no upper limit.
- A weapon flag adds 1 to the lower bound and twice its usual damage to the upper.
- A segment that reaches `<name> shudders and rises to … feet.` is the life after a withstand-death revival and is not used.
- A shadow is `<name>'s shadow`, two words, so it never counts for its owner.
- A segment whose prompts switch between two max HP values and back is two players' sessions written into one server log; every line is
  in it twice, so it is not used.

### Condition bands and the base life

The game reports a target's condition, and each report covers a share of their life: a few scratches 90-99%, small wounds 75-89%, quite a
few wounds 50-74%, big nasty wounds 30-49%, pretty hurt 15-29%. The damage (the middle of each word's range, plus weapon flags) between
entering a band from the one above and leaving it for the one below, divided by the band's share, is one **reading** of the whole life
(`fights/bands.ts`). A condition that improves was healed, and the stretch it interrupts is not measured. The awful band ends in death, so it
is never measured.

Condition reports are also followed forward (`fights/stretches.ts`), so a fight nobody lost gives readings. Such a stretch ends at full
health, after 400 lines without the name, or with the log; one ending in a defeat is read once, by the walk back. It gives no bounds, and
damage done while the log owner was elsewhere is missed, which lowers that reading.

The card's base is the weighted middle (25%, 50%, 75%) of every reading for the name. Healing is rarer while barely hurt, so readings from
the three highest bands weigh 4, big nasty wounds 2 and pretty hurt 1.

Checked against the log owner's own character, whose prompts give the true maximum, readings came out 4-10% high at the median, with the
middle half about 0.9 to 1.3 times the truth.

**Absorbed** is all the damage seen in a fight, healed or not: the card shows the value nine defeats in ten are under, and the largest of
any fight.

### Arena name colours

Arena logs show no condition lines, but each fighter's name is bold white, then yellow, then red. These read as thirds of the whole life
(inferred: at the two changes, fighters with good cards had about 64% and 28% left, measured over 134 fights). The damage it takes to get
through a colour, times three, is one reading, mixed into "likely base HP" like a condition band: white to yellow counts 4, yellow to red 2
(people heal by then). A fighter first seen already yellow or red, a colour that was healed back, and everything before "GO!!!" are not
measured. A fighter seen only in the arena gets a card with no defeat bounds. Only the arena server logs carry the colours; the saved
text fights have none that were checked. Code: `fights/arena.ts`, tests beside it.

### Vampiric weapons

A drain takes about 4 HP from its victim and gives its wielder back about 2, taken off their band readings and defeat bounds (not off
"absorbed", which counts healing). Neither is flat; both were measured on the log owner's prompts, between two prompts where nothing else
moved their HP: the same single hit with and without a drain line differs by 3.4 to 4.7 HP (about 80,000 gaps without, 1,000 with), and
the owner's own drains gained 0 to 5, mostly 1 to 3, average 1.9. The log viewer uses the same two figures and the same rule for who was
healed (`services/combat-text`: `VAMPIRIC_DAMAGE`, `VAMPIRIC_HEAL`, `DrainLedger`). The game's line names only the victim: the wielder is whoever hit or missed the victim in the 3 lines before, or else the one
the weapon has belonged to (3 sightings, 90%) in that log, if they attacked the victim in the last 20 lines. Many drains cannot be tied to
anyone and are ignored. A reading in which drains give back more than half the damage is left out.

### How fights become a card

Both bounds are the highest seen. A fight seen only in part, or a mirror copy that dies quickly, is small and raises neither (copies
print nothing that tells them apart; they only lower the median). Healing inflates a fight, so one whose lower bound is over 1.5 times the
median and over 2500, or whose upper bound is over 1.5 times the median and over 3000, is set aside and listed, unless another such fight
agrees with it within 15%. With fewer than 3 fights nothing is set aside. When the lower bound is above every known upper one (a fight
with no upper bound proved more life), the card has no upper bound. The numbers are in `fights/limits.ts`.

### Stored files

The data folder holds `index.json` (what each log file gave, so a scan reads only new and changed files) and `cards.json`. Both name
players. Raising `RULES_VERSION` makes the next scan read everything again.

### Running it

It is in the experimental compose file only, behind the `opponent-card` profile:

```
docker compose -f deploy/docker-compose.shattered-archive-experimental.yml --profile opponent-card up -d --build opponent-card-server
```

The browser reaches it as `https://opponent-card.shatteredarchive.dev` through the edge nginx (port 65120 is not published). Add
`127.0.0.1 opponent-card.shatteredarchive.dev` to the hosts file; the dev certificate covers the name. Recreate the `nginx` service after
changing its template.

The game client includes the window only when its build has `OPPONENT_CARD_LOCAL=true` (experimental compose; `__OPPONENT_CARD_LOCAL__`). One
browser can point it elsewhere with the `opponent-card.api.base` localStorage key (this machine, a private network or the dev domain).

### Routes

| Route | Body | Answers |
|---|---|---|
| `GET /health` | | 200 `{"ok":true}` |
| `POST /cards/lookup` | `{"name":"<one name>"}` | 200 the card, 404 no record, 400 bad body |
| `POST /scan` | `{}` | 202 the scan status; a running scan is reported, not restarted |
| `GET /scan` | | 200 `{state, done, total, finishedAt, result}` |

A card is `{name, low, high, fights, used, flagged: [{lo, hi, reason}], fewFights, base: {low, likely, high, readings}, absorbed: {typical, most}, updatedAt}`; `low`, `high`, `base` and `absorbed.typical` are `null` when unknown. A browser
from an origin that is not listed gets 403, a body over 1 KB gets 413.

### Configuration

| Variable | Meaning |
|---|---|
| `OPPONENT_CARD_ENABLED` | the service starts only when `true` |
| `OPPONENT_CARD_PORT` | 65120 by default |
| `OPPONENT_CARD_LISTEN_HOST` | `127.0.0.1` by default |
| `OPPONENT_CARD_DATA_DIR` | where `index.json` and `cards.json` are written |
| `OPPONENT_CARD_TEXT_LOG_DIR`, `OPPONENT_CARD_JSONL_LOG_DIR` | the two log folders, mounted read-only |
| `OPPONENT_CARD_ARENA_LOG_DIR` | optional: coloured arena server logs, mounted read-only |
| `OPPONENT_CARD_ALLOWED_ORIGINS` | the browser origins admitted |

### Privacy

Names and everything derived from them stay on the owner's machine, in the data folder, which is git-ignored in the repository that holds
it. Names travel only in request bodies, the service logs method, route and status only, and the vhost keeps no access log.

### Tests

`pnpm --filter @shatteredarchive/opponent-card-server test`. All names in them are invented.

## Who the player is

Under the name the window shows level, race, class and clan or kingdom from the player export (`player` on the lookup response). Someone
known only from the export (a roster stub) gets a card with that line and "No fight data" instead of "No record".

The window shows everything `card.md` lists. A new line in `card.md` (`export-players.mjs`, the assessment or the gear section) needs
its place in `OpponentCardWindow.tsx` too, and in `PlayerInfo` when it comes from `player.json`.

## Name suggestions

From the second letter the window offers up to ten names that start with what is typed (`POST /cards/names` with `{"prefix": ...}`:
everyone with a card or a player folder). Arrow keys and Enter, or a press, take one and look it up. Any other text can still be sent,
and Escape closes the list without closing the window.

## Exporting player cards

`apps/opponent-card-server/scripts/export-players.mjs` writes a folder per player in the People plugin's list, holding `player.json` (what
the plugin stored), `opponent-card.json` (only where there is a card) and `card.md` (both, readable).

The list lives in the browser's local storage, so save it first. In the game client's tab, open the developer console and run:

```js
(() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([localStorage.getItem('shatteredarchive.plugins.people.db') || '[]'], { type: 'application/json' })); a.download = 'people-export.json'; a.click(); })();
```

Then run the script (it reads the server's `cards.json` directly, so the service need not be running):

```
node apps/opponent-card-server/scripts/export-players.mjs <Downloads>/people-export.json <output folder>
```

The output names real players: keep it out of public repositories. Each client and address (dev, production, phone) has its own list.

## Auditing against the rosters

The game site publishes a roster for each kingdom and most clans (name, race, class, sex, level, last login).

```
node apps/opponent-card-server/scripts/fetch-rosters.mjs <Player-Data>    # one request a second, writes rosters.json
node apps/opponent-card-server/scripts/audit-rosters.mjs <Player-Data> <people-export.json>    # build first; writes Roster-Audit.md
```

With `rosters.json` in the output folder, the export takes each player's level, race, class, sex, clan or kingdom and last login from
the roster, and makes a folder for every roster member who is not in the export (`src/assess/roster.ts`). An exported player whose
clan or kingdom has a roster they are not on is marked "not on any roster"; nothing is deleted. The sex goes to the calculator,
which counts women about 100 HP lower at 51.

The download is kept for a week (`--refresh` forces it). An exported name on no roster that is a known title is left out of the export.
`Server.Jobs --rosters` in the DSL repository runs the whole update (download, export, assessment, gear); its full run includes it.

`Roster-Audit.md` lists exported names that are on no roster (often a title stored as a name, or someone who left), players whose
affiliation, race, class or level differs, and level 51 players seen in the last 30 days who are missing from the export. Loners,
renegades and clans without a roster cannot be checked. Both files name real players.

The People plugin picks the name out of a who line in `core-plugins/who-name.ts`: titles are skipped, and a name heard on an
out-of-character channel or an arena result wins. `delete person <name>` in the game client removes a wrong entry.

## Assessing exported players

`apps/opponent-card-server/scripts/assess-players.mjs <Player-Data> <output folder> [<calculator address>]` runs after the export (build the package first; the calculator is the local game server at `http://localhost:5000`). It writes:

- `## Assessment` in each player's `card.md`, `- Theoretical max:` under `- Likely base HP:`, and `assessment.json` beside it;
- `Out-Of-Range.md` in the Player-Data folder: level 51 players with 4 or more readings, as red flags, unusual and watch;
- `Race-Data` and `Class-Data` in the output folder (deleted and made again each run), with no player names.

It is the owner's own list of likely tough targets: it favours visibility over proof, but good rolls alone must not show.

**Theoretical max** is a perfect-roll character of that race and class with every training session on HP, the crafted set their class
likely wears and no other gear:

- From the calculator: its level-up figure with the Constitution bonus (the better of a reclass at 11 or 51, through each base
  class), plus training (3 sessions a level at 5 HP, halved by a reclass: 15 HP a level), plus six crafted pieces.
- The calculator can be a few hundred HP off for some race and class pairs.
- Crafted sets: +25 a piece, or +40 for casters and healers; Paladin, Anti-Paladin, Crusader, Monk and Shadowknight wear +25.

**Flags.** Other HP gear adds up to 400 and many wear far less.

| Flag | When |
| --- | --- |
| Red flag | 10 or more readings, and the likely figure is over max + 400, or even the low estimate is over max |
| Unusual | the likely figure is over max, or a red case on fewer readings |
| Watch (shown as Unusual: swings high) | only the high estimate is more than 400 over max |

The section is five lines: the flag and why; LOW, MID or HIGH for their level (needs 5 others); the same against players of the same
level, race and class, with how many; the reading count; the theoretical max, and with other HP gear. Only players with 5 or more
readings count as others.

The race and class files leave out red-flagged players and far outliers. A race or class is flagged for review only when its distance
from the calculator differs from everyone's usual distance by 300 or more, with two thirds of at least 5 players on that side.

The service shows the assessment on a looked-up card when `OPPONENT_CARD_PLAYER_DIR` names the Player-Data folder (the experimental
compose mounts it read-only at `/players`). It is read on each lookup, so a new run needs no restart.

## Gear and damage of exported players

`apps/opponent-card-server/scripts/kit-players.mjs <Player-Data> [<text logs> <jsonl logs> <arena logs>] [<item list address>]` runs after the
assessment (the export rewrites `card.md`). It reads every log and writes a `## Gear and damage` section in each `card.md`, with `kit.json`
beside it:

- dragon skin seen worn or carried, one line per colour with its slots (only items named "<colour> dragonskin ...", not other dragon scale loot);
- damage types and other attack words from the player's own hits;
- weapon effects, and the weapons seen wielded or worn, each with its damage type (from the item list at
  `http://localhost:5000/data/items.json`) and the effects tied to it.

An effect is tied to the weapon by the last swing at the victim within three lines of it, so it can be wrong when several players hit the same
target. It is listed only after it has been seen several times. The window shows the same data (`kit` on the lookup response), also for a
player who has no HP card.
