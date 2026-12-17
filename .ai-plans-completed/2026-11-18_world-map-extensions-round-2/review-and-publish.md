# Review and publish: world map extensions, round 2

Prepared 2026-11-28. **All of it is built**: items 1 to 26 and the room audit (Phases 1 to 21). **Nothing is committed, nothing is in production, and the
log audit is staged, not published.**

## 1. What to look at

| Where | What to try |
|---|---|
| `http://localhost:5000/maps/world-v2` | dark theme, opening zoom, floors above and below shown faint, rooms past the area's edge with their area names, "Find an area", click and click again, Description popup, Earlier descriptions, the help (i) button, doors and locks, Umbrus Caelum |
| `http://localhost:5000/directions/althainia` | the map icon on a row opens that area on the new map |
| `https://game-client.shatteredarchive.dev` → Game → Map | area list, legend, first-time tip, past the edge, room Description (Now and History tabs) |
| The game client while playing | the red dot narrows to your room as you walk, dot size shows how sure it is, "I am here", fog draws unsure rooms fainter |
| The phone app (dev build) | dark map, floors, past the edge, second tap deselects, tip and help, area search, Map button on a saved area |
| `screenshots/showcase/` | 01-05 game client, 06-10 website and Directions, 11-14 phone, 15-21 search and browsing (website, game client), 22-26 phone position, fog, peek, search and Map view. In 08 the "Earlier descriptions" button is local only |

**Items 24 to 26, to try**

| Where | What to try |
|---|---|
| Website map | **Find a room…** (part of a name), choose an area or one room, `Esc` clears the rings; **Find an area…** → **List** / **Map**; **Back to start** |
| Game client map | the magnifier; ☰ → **List** / **Map** (drag, wheel, press a box); with fog on: **Peek**; **Reset view** |
| Phone app | while connected: the red dot, drag then **Reset view**, tap a room → **I am here**; **Fog** panel (three choices, **Back up now**, **Erase backup**); **Find a room**; **List** / **Map**; **Peek**; landscape |

**The red dot has not been tried against the live game, and the phone not on a real phone.** The web client's dot was measured by replaying your logs and
checked by walking the Simulacrum; the phone was checked on the emulator against a small stand-in server walking public Althainia rooms
(`playwright/fake-game-server.mjs`), whose data is cleaner than the real game's. Your own play is the first real test; the Spirit World and Gahboom are
the hard cases. Fog by **This character** on the phone was only unit tested (the stand-in sends no login data).

## 2. Choices to confirm or change

- The website opens an area on its busiest floor; the game client opens a picked area on the ground floor (your choice on 2026-11-27).
- Doors on up and down exits (365 of them) are not drawn: there is no line between the two tiles to put them on.
- Some oddly shaped areas open showing only a few rooms until you drag or press Fit (also so before this work).
- The side panel under the map still breaks the plain description where the source data does (also so before). The popup reads as the game prints it.
- The phone app has no description popup and no hand-added rooms. It does now have fog and the account backup.
- **The phone now follows your walk whether or not you open the map**, so it sends the room name you are in to the site's room search. Say if it should
  only start once the map has been opened.
- Peek lets you read an unvisited room's description (the planning choice to confirm); it does not offer **I am here** on one.
- The phone's compass sends words ("north"); the map now counts them as moves. What the game receives is unchanged.
- At phone width the website's own header and footer reach 8px past the screen on every page; not changed.

## 3. The staged log audit

256 days of logs, 3,210 rooms reached. Against the map your local site serves now: **18 titles, 93 descriptions, 15 new exits**. No room or link is
removed. No text was withheld for holding a test-character name.

**Read the before and after sheet** (private, holds game text, not in git):
`C:\Projects\DSL\GameLogs\ShatteredArchive\Docker\copilot-server\world-map\staged-2026-11-27\review.md`

It lists 25 rooms to **look at first**:

| Rooms | Why |
|---|---|
| `az25077` | the newest text is a night description |
| `az1910` (East Main Street) | may be a passing event in the sky, not the room |
| `az1914` | two texts have been alternating |
| the other 22 flagged | the new text has night, dawn or evening wording; some had it before too |

"Newest entry wins" takes a night, weather or event variant if that was the last one seen. Hold any room you would rather keep as it is now.

**Title changes** are mostly your logs showing housing numbers the old map lacks (`[100]` and so on, Verminasia and Marauders), `#7 Kayen Lane`,
`#4 Faith Way`, a capital-letter fix, and "Down into the Crypt" becoming "Down into the Tomb".

## 4. Publishing, after you sign off

Run in PowerShell. Each step stands alone; stop after any of them.

```powershell
$R  = 'C:\Projects\ShatteredArchive\services\shattered-maps-core\scripts'
$WM = 'C:\Projects\DSL\GameLogs\ShatteredArchive\Docker\copilot-server\world-map'
$S  = "$WM\staged-2026-11-27"
pnpm --dir C:\Projects\ShatteredArchive --filter "@shatteredarchive/shattered-maps-core" build
```

### 4.1 Only if you want to hold rooms back

Write the room ids into `$S\hold.txt`, one per line (`#` starts a comment). A held room keeps its published title and text.

```powershell
notepad "$S\hold.txt"
node "$R\apply-audit.mjs" --in "$WM\audited-build\2026-11-27\with-umbrus.json" --audit "$S\audit.json" --out "$S\map.json" --history "$S\history" --report "$S\report.json" --hold "$S\hold.txt"
node "$R\publish-audited.mjs" --in "$S\map.json" --out "$S\published" --date 2026-11-27
```

`publish-audited` prints the new `versionId`. With nothing held it is `be08a564b735d28b` (replayed on 2026-11-28: identical result).

### 4.2 Local site first

```powershell
Copy-Item "$WM\audited" "$WM\audited-before-log-audit" -Recurse
node "$R\publish-audited.mjs" --in "$S\map.json" --out "$WM\audited" --date 2026-11-27
Copy-Item "$S\history\*" "$WM\history" -Force
(Invoke-RestMethod http://localhost:5000/api/world-map/index).versionId
```

The last line must print the `versionId` from the publish. To undo, copy `audited-before-log-audit` back over `audited`.

### 4.3 Production (yours to run)

1. Publish the data into the site repository, with the same input and date so the `versionId` matches:

   ```powershell
   node "$R\publish-audited.mjs" --in "$S\map.json" --out C:\Projects\DSL\Server\Server.Web.Public\wwwroot\data\world-map --date 2026-11-27
   node C:\Projects\DSL\Server\scripts\verify-prod-output.mjs
   dotnet test C:\Projects\DSL\Server\Server.Dsl.Tests -c Release
   ```

   `verify-prod-output` must say OK with **392** areas (it says 391 today). This publish also carries the doors and Umbrus Caelum.
2. Commit (see section 5 first).
3. **Deploy the site first.** It accepts the new backup field, sends the cross-origin header on cached answers (production does not today), serves the
   new map page and routes, and the renderer script that can apply fog. A new game client against the old site cannot back up its unsure rooms, and a
   new phone app against the old site refuses to draw with fog on (it says it needs newer drawing code).
4. Deploy the game client.
5. Build and release the phone app. Before committing it, check the generated locator copy is current:
   `node C:\Projects\ShatteredArchive\scripts\check-locator-parity.mjs`.
6. Check `https://shatteredarchive.com/api/world-map/index` shows the new `versionId`, then open the map from the game client: it must not say
   "The map is offline", also on a second load.

The description history stays on this machine: it is compiled out of production builds, and `verify-prod-output.mjs` and `check-local-only.mjs` fail if
it gets in.

## 5. Before you commit

The three working trees also hold changes that are **not** part of this work. A site or client deploy ships whatever is in the tree.

| Repository | Not part of this work |
|---|---|
| ShatteredArchive | the failed-chunk recovery (`LazyLoadBoundary`, the `MainContainer` chunk and layout failure tests, `deploy/nginx/game-client.conf`), the class snapshot for the new classes, the automation emergency-stop, buff-duration and class-mechanics work items, the `*.stackdump` ignore |
| DSL | the new classes and ability data, `Constants.cs`, `AgentProjections.cs`, sitemaps, books and historical notes, game logs |
| shatteredarchive-mobile | the Gradle lock files under `plugins/__tests__/fixtures` and `modules/system-ui/android/.gradle/` |

`apps/game-client/src/pages/MainContainer.tsx` and its `.annotated` hold both this work (the position service) and the chunk recovery;
DSL `Server/Server.Dsl.Tests/ClassSiteDataCacheTests.cs` holds both the flaky-test fix and your own edits. The files that **are** this work are listed
at the end of `test-results.md`.

## 6. Fixed along the way, worth knowing

- Production's cached map answers lose the cross-origin header today; the fix goes out with the site deploy.
- Turning **Peek** on (or a newly visited room appearing) jumped the view elsewhere in the area, in the game client and on the phone; both now keep
  what you were looking at in place.
- In landscape the phone's keyboard covered the whole room search; fixed.
- Your hand-added rooms would have been listed once per result page in the new search; they are listed once.
- An intermittent site test (`ClassSiteDataCacheTests`) and three intermittent Copilot server tests were fixed.
- On 2026-11-28 the website's area dropdown ran its text under the arrow at phone width; fixed and redeployed locally.

## 7. Sign-off

When you are done testing: say it is signed off, or describe what is wrong. Problems become new phases.

**One thing about my testing:** the emulator test tool's sign-in could not scroll this slow emulator to the **Log in** button in time, twice. I scrolled
and tapped it with `adb` and ran the tool's own browser sign-in code for the rest, with the same test account. The shared tool was not changed. The test
account's cloud records were emptied afterwards. Details of every phase: `test-results.md`; every
change from the plan: "Plan amendments" in `tech-plan.md`.
