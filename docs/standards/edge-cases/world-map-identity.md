---
topic: "Building a room, area and world map from observations: identity, fixtures and transient contents"
prefix: MAPID
applies-when: "world map, room identity, room graph, fixtures, transient contents, baseline, subzone, area, mapper, Shattered-Maps, observations, off-page link, fog of war, peek, room search"
---

### MAPID-01 Transient presence is baselined as a fixture, or two places are merged on a repeated title
- Applies when: observed rooms or room contents become map facts.
- Edge case: a player, charmed creature or dropped item seen once becomes "what is in the room"; two rooms with the same title and exits merge; one room with a newly found hidden exit splits in two.
- Required behaviour: contents become fixtures only after repeated, consistent sightings across separate visits, and anything below that stays transient; merges and splits follow a stated confidence rule and always keep the prior baseline ("what was there before"), so a wrong decision can be reversed.
- Verify: tests with a one-off sighting, a fixture that vanishes for N visits, a repeated title in two areas, and a hidden exit appearing; each asserts the baseline and the history kept.
- Origin: 2026-11-05_copilot-ai-training-sibling-to-autopilot

### MAPID-02 One surviving candidate is shown or recorded as certain
- Applies when: a location or identity is inferred by elimination (candidate sets, followed links, matching).
- Edge case: a wrong or missing link leaves a single wrong candidate, which is then displayed, stored or synced as fact.
- Required behaviour: confidence is tracked apart from the number of candidates, and a contradiction lowers it and widens the candidates again.
- Verify: a test with a deliberately wrong link that asserts the lowered confidence, that nothing is stored as certain, and that the next contradicting view recovers.
- Origin: 2026-11-18_world-map-extensions-round-2

### MAPID-03 A tracking rule that looks better on average is confidently wrong among look-alike rooms
- Applies when: choosing or changing a rule or constant that infers where the player is (following links, keeping candidates, calling a position certain).
- Edge case: a change raises the share of single candidates overall while, in an area whose rooms print alike, most of those single candidates are wrong.
- Required behaviour: rules are judged on real play in a look-alike area as well as on general play, and by the wrong "certain" calls they make, not only by candidate counts; what a rule costs on general play is stated beside what it gains.
- Verify: a log replay that reports, per rule, certain calls and how many a later view disproved, for a look-alike area and for all play.
- Origin: 2026-11-18_world-map-extensions-round-2

### MAPID-04 Looking at a room is recorded as having been there
- Applies when: a view shows content the player has not reached (a peek, a preview, a search result, a "show everything" mode) beside a record of what they have reached.
- Edge case: opening, centring on or selecting a revealed room writes it into the visit history, which then lifts the fog for good and is synced to every device.
- Required behaviour: a view-only reveal writes nothing to the visit or position stores and nothing to their backup; only the game's own arrivals do.
- Verify: a test that peeks, moves around the revealed rooms and opens one, then asserts the visit store and the backup document are unchanged and the fog hides them again.
- Origin: 2026-11-18_world-map-extensions-round-2

### MAPID-05 A client filter over a paged result hides the matches on later pages
- Applies when: results come from a server a page at a time and the client removes some of them (fog, permissions, a local setting).
- Edge case: every match on the first page is filtered out and the player is told there are none, although later pages hold some; or counts per group are wrong.
- Required behaviour: the client follows further pages up to a stated cap, counts only what it kept, and says when results were cut off.
- Verify: a test whose only visible match is on the second page, and one past the cap that asserts the "more not shown" line.
- Origin: 2026-11-18_world-map-extensions-round-2

### MAPID-06 A computed route is trusted past a link the map marks unknown or in conflict
- Applies when: a path is computed over a map built from observations (a route, a distance, a reachability check).
- Edge case: a link whose target is unknown or that two views disagree about is used as if it were confirmed, so the shortest path crosses a gap and sends the player into a wall or the wrong room.
- Required behaviour: only confirmed and candidate links are traversed; unknown-target and conflict links are never part of a path, and the result says when the only way would have used one.
- Verify: a test with an unknown-target link and a conflict link on the otherwise shortest path, asserting the path goes round them or reports no route.
- Origin: 2026-12-05_goal-route-navigation-on-the-map

### MAPID-07 A shortcut that does not start where the player stands is searched from every room
- Applies when: a teleport-like edge (a gate, portal or nexus cast at a creature, a recall) is added to a path search.
- Edge case: the shortcut is offered as an edge out of every room, so the route says "cast gate" in the middle of a walk, the search explodes, and the cost of getting to the shortcut is hidden.
- Required behaviour: such an edge leaves only the search's start rooms and costs what it costs to use; reaching it from elsewhere is a new search from the new position.
- Verify: a test with a shortcut and a long route asserting the shortcut appears only as the first step, and a test that moves the start and sees it offered again.
- Origin: 2026-12-05_goal-route-navigation-on-the-map

### MAPID-08 A fact learned from play is stored as certain and never fades, or is deleted by one contradiction
- Applies when: the client keeps what the player's own walking showed about the map (an exit list a room prints, a description a room prints, a link between rooms) and uses it to tell rooms apart.
- Edge case: a variant seen once, or only during an event, is kept for good and later makes a right room look wrong; or one mis-placed arrival deletes a fact seen a hundred times; or a permanent change to the world (a rebuilt room) never wins because the old fact has no way to lose weight.
- Required behaviour: every learned fact carries a count and the last days it was seen, and counts only when the identity behind it was certain (a unique match or a trail-confirmed room); a contradiction lowers its weight and never deletes or overwrites it in one step; weight fades with the days since it was last seen, so a seasonal variant fades and a permanent change wins after repeated sightings on separate days; the number kept per room is capped and the lightest is dropped first.
- Verify: tests with a variant seen once, a seasonal variant that stops being seen, a permanent change seen on three separate days, and one contradiction against a well-seen fact; each asserts the weight and that the base map data is never rewritten.
- Origin: 2026-12-05_goal-route-navigation-on-the-map

### MAPID-09 Locator work grows with movement history and makes the dot lag
- Applies when: the position rules keep a trail, re-run over earlier arrivals, or compare many candidates per arrival.
- Edge case: a look-alike area (a maze, a street of identical rooms) makes every arrival walk the whole trail through every candidate, so quick movement queues up and the dot trails the player.
- Required behaviour: the extra work has hard caps on steps, candidates and time; it runs only when the quick answer is not sure; the quick answer is published first and a refinement replaces it; work over budget is abandoned and the quick answer stands; nothing in the quick path allocates per room of the area.
- Verify: a burst test of many arrivals in a look-alike area against a time budget, a test that the caps are reached and the quick answer still stands, and a test that a sure arrival runs none of the extra work.
- Origin: 2026-12-05_goal-route-navigation-on-the-map

### MAPID-10 A "what blocked it" diagnosis lifts one cause at a time and goes silent when two together block
- Applies when: a failed route search is explained by running it again with a cause removed (an avoid option, a locked-door rule, a sector).
- Edge case: two options together block the only way and neither alone opens it, so every single lift fails and the player is told "no way was found" with no cause; or the first option that helps is named although a second is also needed.
- Required behaviour: when no single lift opens a way, the combination is tried and the smallest set that does is named; when lifting every option still leaves no way, the answer says that no option helps, never a silent null.
- Verify: a test with two options each necessary (both named), one with a single sufficient option (only that one named), and one with every option lifted and still no way (the "no option helps" answer).
- Origin: 2026-12-17_router-explains-blocked-routes-and-neighbouring-zone-gates

### MAPID-11 A game rule learned from logs is served or worded as fact
- Applies when: a rule built from the owner's logs (where a gate may be cast from, what cannot be gated to) is shipped to a client and used to suggest or forbid something.
- Edge case: the game owner changes the rule, or the logs held only one sighting, and the client states "you cannot" or "start from X" as certain; a client built before a field existed reads its absence as "no".
- Required behaviour: every rule carries how many sightings confirmed it and the month last seen; thin evidence is worded as "has worked", never as "cannot"; a missing rule or field means unknown and makes no claim.
- Verify: tests with one sighting (hedged wording), many sightings (plain wording), and a missing field (no claim, route unchanged).
- Origin: 2026-12-17_router-explains-blocked-routes-and-neighbouring-zone-gates

### MAPID-12 The first room placed after an action is taken as the room the action led to
- Applies when: the client waits for "the next arrival" after a command (recall, a gate, a portal, a bind) to learn where it led.
- Edge case: the game sends the current room again after almost any command, and a command still queued ahead can place its own room first; the repeat or the early arrival is taken as the destination, so the player's starting room is learned as where recall leads.
- Required behaviour: remember the room the player stood in when the command was sent; a placement in that room does not end the wait; only a placement in another room that the locator is sure of counts, and the wait still ends with its time window.
- Verify: a test that sends the command, places the same room, and checks nothing is learned and the wait goes on; then places a different sure room and checks it is learned; and one that lets the window pass.
- Origin: 2026-12-17_quest-tool-new-quest-types-and-difficulties-with-the-router

### MAPID-13 An exit taken by a typed command is dropped by a stage that only knows compass directions
- Applies when: a place is entered by `enter <thing>`, `climb`, a portal word or any other non-compass command, and a log, importer, schema, publisher or route search sits between the game and the route.
- Edge case: a stage has no slot for the exit, so the rooms behind it become an island or the link is silently lost (the Azah import counts and discards exits of type 10; the log replay's `commandDirection` never records `enter portal` as a link).
- Required behaviour: every stage between the log and the route says what it does with a typed exit (carry, count or refuse), and the published map never hides a place that only a typed command reaches.
- Verify: a test that follows one `enter` command from a sample log to a route step and asserts the step sends that command.
- Origin: 2026-12-18_map-and-router-for-the-tempest-moonshard-region

### MAPID-14 An area added by flooding from one start room swallows its neighbours
- Applies when: rooms are added to a map by following every connected room the map lacks (`add-area`).
- Edge case: neighbouring places the map also lacks (a quest room, a clan area, another region) come along, and the list the owner reads is hundreds of rooms with the real area buried in it.
- Required behaviour: a stop list bounds the flood, and the report says how many rooms it skipped and which titles stopped it; the room count is printed for the owner to compare with what they expect before anything is published.
- Verify: a test whose second unmapped cluster hangs off the start area and is excluded by the stop list, asserting the cluster's rooms are absent and listed as skipped.
- Origin: 2026-12-18_map-and-router-for-the-tempest-moonshard-region

### MAPID-15 A destination described by a rule is handled by code that expects a list of rooms
- Applies when: a destination, target or selection can be described by a rule (a continent, an area, a category) instead of listed room ids.
- Edge case: code that reads the room list sees an empty or cut list: arrival never fires, nothing is marked on the picture, or the site is asked about only the first rooms.
- Required behaviour: every reader of the room list handles the rule form explicitly, and no list is cut to a cap without the result saying so.
- Verify: tests with a rule destination holding more members than any list cap, asserting arrival, the mark on the picture and the question sent to the site.
- Origin: 2026-12-19_route-to-continents-areas-and-subzones.

### MAPID-16 A reviewed change to a generated map is lost at the next rebuild or publish
- Applies when: a change a person reviewed (a split, a name, a kind, an added link) is applied to map files that an importer, builder or publisher can generate again.
- Edge case: the map is generated again without the change and the feature that depends on it disappears with no error.
- Required behaviour: the change lives in a reviewed file that a script applies, applying it again changes nothing, and the script fails, writing nothing, when it names something the map no longer has.
- Verify: a test that applies the file twice and compares the results, and one against a map lacking a listed room that asserts the refusal and no output.
- Origin: 2026-12-19_route-to-continents-areas-and-subzones.

### MAPID-17 A server question built from the player's private history discloses it
- Applies when: the client asks a server about a set derived from data that stays on the device (visit history, own rooms, recorded gates).
- Edge case: the convenient request lists the ids (the unvisited rooms to route to), so the server learns what the player has and has not seen, without the player ever pressing a sync button.
- Required behaviour: the request names the coarsest thing that answers (an area, not its unvisited rooms) and the comparison with the history happens on the device.
- Verify: a test that builds the target from the history and asserts the request holds no id taken from it.
- Origin: 2026-12-19_router-explore-the-unknown-modes

### MAPID-18 An automatically chosen goal walks into an area the player told the route to avoid
- Applies when: code, not the player, chooses a route destination: an explorer, a quest or tale guide, a suggestion.
- Edge case: the route search exempts the destination's areas from the avoid rules so a chosen goal is always reachable, so an automatic pick inside a dangerous or avoided area leads straight in.
- Required behaviour: the picker drops targets inside areas the route options avoid (the area the player stands in excepted).
- Verify: a test with the only nearer target in an avoided area that asserts the farther one is chosen, and with the option off the nearer one.
- Origin: 2026-12-19_router-explore-the-unknown-modes

### MAPID-19 A shortlist of areas walks through a passage the room search refuses
- Applies when: something narrows what is loaded or searched by a coarser graph (an area-level shortlist, the site's choice of areas) and the room search has rules about what it may cross.
- Edge case: the shortlist takes the short passage the search then refuses, so the real longer way is never loaded and the player is told there is none.
- Required behaviour: every narrowing stage applies the same closures as the search, and lifting a closure to explain a failure also lifts it from the narrowing.
- Verify: a test with a closed short passage and a longer way through other areas that asserts the longer way is found, both with the site's shortlist and with the client's own.
- Origin: 2026-12-20_router-affiliation-locked-paths

### MAPID-20 A way that needs a membership is offered because the map records only that it exists
- Applies when: a passage is open only to some characters (clan, kingdom, alignment, god, class) and the game shows no message naming the requirement.
- Edge case: the route sends a character somewhere they cannot go, or joins the passages of two factions that no one character can use together.
- Required behaviour: such a passage is closed unless the character's own membership is known to open it (unknown means closed), and the answer says it is closed to them.
- Verify: tests for each membership, for none and for not yet known, each asserting which passages are used.
- Origin: 2026-12-20_router-affiliation-locked-paths

### MAPID-21 A player's home or starting point is taken from one source and used as certain
- Applies when: a feature starts from "the player's home" (a kingdom, a clan, the room recall leads to) and the source can be missing, stale or a guess: a clan or kingdom field from a once-per-login message, a recall room learned from play, a loner with no affiliation.
- Edge case: the home is taken from the recall room when the character belongs to another city, or from an old login after the character left a clan, or guessed for a loner and then treated like a known fact, so the route walks the wrong city's streets with no sign of why.
- Required behaviour: the home is resolved in a fixed order (the player's choice, then the known affiliation, then a guess from a sure recall room, then a default, then none); a guess never overrides a choice or a known affiliation and is shown as a guess; an unknown value is "none" and the feature refuses to start with one line; what was learned from a login is forgotten when the session ends.
- Verify: a table test over every source present and absent, asserting the home, the named source and that a guess is marked; a test that a quit, a drop and a new login clear the affiliation.
- Origin: 2026-12-23_quest-tool-window-and-shadow-route-fixes

### MAPID-22 An area added to the map leaves the rooms that join it to the mapped world off the map
- Applies when: a region, area or room set is added to the published map from walks, and players reach it from a published room through more than one room.
- Edge case: the new area's own rooms are added, but the few rooms between the nearest published room and the area (a gateway, a staircase, a door room) are not. Every walk into the area then crosses an unmapped stretch: the position is lost, the window says "not on the map yet", a route walk stops, and the position comes back only at the first room the map has (Umbrus Caelum was published and the tower rooms before it were not).
- Required behaviour: the proposal for a new area lists the walked path from the nearest published room into the area and back, room by room, and marks each title as on the map, added, or a named gap with the owner's decision; a title on that path that is none of these is a finding, never a silent omission.
- Verify: a replay or title report over the days the area was walked, for the titles of that path, asserting 0 arrivals off the map (or only the named gaps) before the area is published.
- Origin: 2026-12-23_map-breaks-at-the-base-of-the-eclipse-tower

### MAPID-23 Data attached to a room id is orphaned by a merge, or goes stale when the room's text changes
- Applies when: anything is stored against a map room id outside the map file (images, notes, marks, learned facts).
- Edge case: two rooms are merged and the absorbed id's data is never found again, or the room's title, description or exits change and old data is shown as current.
- Required behaviour: a lookup or release follows `aliasOf` to the surviving room; data made from the room's text records a hash of that text and is marked stale when it differs, never silently deleted.
- Verify: a test that attaches data to a room, merges it into another and finds it under the survivor (including a chain of merges); one that edits the description and asserts the stale mark.
- Origin: 2026-12-27_room-image-pipeline-and-viewer

### MAPID-24 A player's on-device map additions are kept in, or missed by, a route cache keyed only by the published map's version
- Applies when: data that lives on the player's device is laid over the published map and something keeps the result (a route cache, a memo, a persisted index).
- Edge case: a removed addition is still routed through because the cache holds it, or a new one is ignored because the cache already holds the published copy, since neither changes the published version.
- Required behaviour: a shared cache holds published data only and the player's additions are applied when it is read, or the cache entry is dropped whenever the additions for it change.
- Verify: a test that fills the cache, adds an entry and finds a route using it, then removes it and finds the route gone, with a new cache instance over the same store as well.
- Origin: 2026-12-28_fixed-portals-and-personal-map-editor

### MAPID-25 A teleport that does not land where the map says is planned and taken again
- Applies when: a path holds a step whose landing is a claim (a typed exit, a portal, a shortcut) and the route is searched again from wherever the player ends up.
- Edge case: the step does nothing or lands elsewhere, the new search picks the same step, and a walker repeats it without end.
- Required behaviour: a step that did not land where the map said is left out for that destination, the player is told which one, and an automatic walk cannot send it again.
- Verify: tests where the step gets no arrival and where it lands in another room, each asserting it is not in the next route and is sent once.
- Origin: 2026-12-28_fixed-portals-and-personal-map-editor

### MAPID-26 A server's "no way" or list of areas is trusted while the device holds links the server does not know
- Applies when: a server narrows or answers a search whose graph differs from the client's (private rooms, private links, locally blocked or added exits).
- Edge case: the server answers "no route" or names only the long way's areas, so the client never loads or never tries the player's shorter or only way.
- Required behaviour: with local additions, "no way" counts as "cannot say", the areas loaded include those the local links lead through, and no local data is sent to the server.
- Verify: a test with a server answer that omits the local way, asserting the route uses it and that the request holds none of the local ids.
- Origin: 2026-12-28_fixed-portals-and-personal-map-editor
