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
