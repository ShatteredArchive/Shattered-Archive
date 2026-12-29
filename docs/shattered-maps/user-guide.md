# Shattered Maps: user guide

Shattered Maps shows the map of the game as a set of places you can zoom into, and helps you decide which of the places a program found are
good enough to keep. It runs in your browser; nothing you do here changes the game.

Open it at **https://maps.shatteredarchive.dev/** (or http://127.0.0.1:22081/ on the machine that runs it). The older classic map editor has been retired. If you used it in this browser, a notice at the top offers **Download my old classic document**: a file of what it had saved, which you can open here with **Open candidates…**. Dismiss the notice with **×**; the saved document stays in your browser either way.

## Opening a map

- **Open candidates…** opens a map file to look at and review: the places Copilot has walked, the community map imported from Azah, or a map
  made with the older editor. Files ending in `.json` and `.json.gz` both work. If a file is not a map, or is damaged, you are told why.
- **Open audited…** opens the file of places you have already accepted (the one you downloaded last time).
- **Showing** switches between the audited map and the candidates.

A map from the older editor is converted when you open it, and you are shown what the new format has no place for (for example doors, one-way
exits, room flags). Nothing is dropped without being listed.

## Zooming

The row under the title has four levels, from large to small: **Continent**, **Area**, **Subzone**, **Room**. Each button shows the name at that level. A map with more than one continent has a **World** button in front of them, with the picture of where the continents lie.

- Press a level to go to it, or **Zoom out** to go up one.
- On a continent, pick an area from the list. Areas nobody has mapped yet are behind "Areas with no rooms yet".
- An area with several subzones asks which one you want; each subzone is drawn on its own.
- In a subzone, click a room in the picture, or pick it from the list below the picture. Double-click, or press the arrow button next to its name, to zoom
  in to it. A room is shown with the rooms its exits lead to.
- A subzone with several floors has a button for each floor.
- With the keyboard: Tab to the zoom row once, then the left and right arrow keys, Home and End move between levels, and Enter opens the one you are on.

### Moving around the picture

The picture is dark, like the game's map window, so the same map looks the same in both places; the outlines that show a room you point at, a room you have selected and a flag's state are bright enough to see on it.

The picture can also be moved and magnified without changing the level. This is a different zoom from the row of levels above it: it only changes how close you look at what is on screen.

- **Drag** the empty part of the picture to move it. **Scroll** the mouse wheel over it to zoom in or out where the pointer is. On a touch screen, one finger moves it.
- The **+**, **−** and **Fit** buttons above the picture zoom in, zoom out, and show the whole picture again. **Fit** is also the **Home** key.
- Click the picture once, or Tab to it, and the keys work: the **arrow keys** move it, **+** and **-** zoom, **Home** fits. The keys do nothing while you type in a box or hold Ctrl, Alt or Cmd, so the browser's own zoom still works.
- Opening another place fits it to the window. Moving or zooming the picture never changes the map.

### Floors

An area or a subzone with several floors has a button for each floor; the floor you are looking at is outlined in green. **Page Up** and **Page Down** (with the picture selected) go to the floor above and below, and stop at the top and the bottom. Floors that hold no rooms are skipped.

- **Other floors** (the choice beside the floor buttons): *This floor only*, *Nearby floors (2 up and down)* (the default) or *All floors*. The other floors are drawn faintly behind the one you are on, a little to the side, and fainter the further away they are. Your choice is kept in this browser; choosing the default again forgets it.
- **Click a faint room** to go to its floor. Changing floor does not move or zoom the picture.
- A floor with a great many rooms is not drawn behind the others, and a note says so; choose it from the floor buttons to look at it.

### Finding a room

The **Find** box under the breadcrumb looks for part of a room's name (at least 2 letters), and also for areas and continents. The results are grouped by continent and area, with the number of matching rooms in each.

- **Click a room** to go to it: the right floor opens and the room is selected. **Click an area** to open it on the floor with the most matches, with the matching rooms ringed in yellow. **Click a place** (a continent or area in the first list) to open it.
- Matching rooms are **ringed in yellow** on the floor you are looking at; the key under the picture says so. Press **Esc** (with the picture clicked or chosen) to take the rings off.
- **Back to start** appears after your first choice and takes you back to where you were looking before it. Following an exit that leaves the picture you are working on (a chip on the picture, the "Leaving this page" list, or a linked room in the room panel) counts as a choice too, so you can get back from the other area. Following stairs, or a link to a room in the same picture, does not count.
- If there are more than 500 matching rooms the list stops at 500 and says how many there are; type more of the name to narrow it. Typing in the box never moves the picture.

### Finding an area

The **Areas** button next to the Find box opens a panel of every area in the map, two ways:

- **List** shows each continent as a heading with its areas under it and how many rooms each has. Areas with no rooms yet come last.
- **Map** shows a picture of one continent (choose which in the box beside the switch; **World** shows the continents together when there are several). Click a box to open that area, and click a continent on the world picture to look at it. The area you are in is outlined in green. A continent nobody has placed on the map yet cannot be drawn: the panel says so and lists its areas instead.

Pressing **List** or **Map** is remembered in this browser. Moving or zooming the panel's picture does not move the map. Choosing an area closes the panel, and **Back to start** (beside the Find box) takes you back to where you were before.

## Reading the picture

| You see | It means |
|---|---|
| a solid line | the exit has been walked both ways |
| a dashed line | seen once, or taken from an imported map |
| a red dotted line | two sightings disagree about where the exit goes |
| a short line ending in **?** | the exit exists but where it goes is not known (a **gap**) |
| a short line ending in **→** | the exit leads to a room outside this picture (it **leaves the page**) |
| ▲ or ▼ on a tile | the room has an exit up or down: click it to go to the room it leads to, on its floor |
| a coloured curve with an arrow, ending in a ringed room | with a room selected, where each of its tangled exits (one that does not lead straight on, or lands far away) really goes |
| a tile with diagonal amber stripes and a dashed outline | a **maybe** room: Copilot found it while exploring and nobody has confirmed it yet. It is yours alone until it is approved, and a room the map already knows is never replaced by one |

Under the picture, the counts tell you how many gaps, conflicts and exits leaving the page there are, and "Gaps and conflicts" lists them: pick one
to see its room. **Click a short line ending in →**, or pick it from **Leaving this page**, to open the room it leads to, in its own area and on its own floor, with that room selected. If the room is not in this map, a message says so and nothing moves.

Select a room whose exits do not lead straight on and the curves are drawn when it is on the floor you are looking at, and the key under the picture explains them. Select another room and they go.

## A room

Select a room to see everything known about it:

- its name, number, terrain, position and description;
- its **exits**, each with how sure the map is, how often it was walked, and where it leads. Pick an exit to look at it or, in review, to decide on it;
- **What this room usually holds**: *Always here* is what has been seen on nearly every visit; *Seen, not part of the room* is what turned up
  once or twice (a wandering monster is not part of a room); *Used to be here* is what used to count and stopped being seen;
- **Where it comes from**: which map or walk the record came from, who made it (the Azah map is credited to Azah) and when.

## Reviewing candidates

Open a candidates file, zoom to an area, a subzone or a room, and the **Candidate review** panel lists what is waiting there. Rooms are listed
first, then exits.

1. Optionally write a short note: why, or what you checked in the game.
2. Pick an item from the list, or click it in the picture.
3. **Accept** puts it in the audited map. **Reject** removes it from the queue. **Accept with these changes** lets you correct the title, terrain
   and description of a room, or where an exit goes and whether you vouch for it, and then accepts it.
4. **Accept all N in this view** accepts everything waiting in what you are looking at. Items that cannot be accepted are skipped and the message says why.
5. A rejected item can be **put back in the queue** at any time.

Accepted rooms are outlined green on the picture, changed ones orange, rejected ones red and dashed. Accepting an exit also accepts the room it starts at.
An exit to a room you have not accepted yet is kept, and shown as leaving the page until that room is accepted too.

Everything you accept keeps where it came from and gets your review added with the date. Your notes are kept in the review log.

## Keeping your work

Your audited map and review log are kept in this browser automatically. To hand them on, use:

- **Download audited file**: the accepted map, ready for the next step;
- **Download review log**: each decision with your note and the date.

**Empty audited file** starts again (it asks first; download first if you want to keep it). If the browser ever cannot keep your work, a red message says so:
download the files then.

## The shared map editor (map-editor.shatteredarchive.dev)

On the editor address the Mapper shows the shared map that everyone works on, not a copy in your browser. There are two shared maps, one for each world: **The DSL** and **The Simulacrum**. The top right says which world and which revision of it you are looking at, and who you are.

### Opening a world

Both maps are put on the server for you when it starts, from where they come from (the DSL's published map files for The DSL, the MUD Builder's area files for The Simulacrum), so they are there without signing in. When the page opens it shows the world you used last, or the first world that has a map. If a world has no map yet (its source was not ready when the server started: it keeps trying, so reload in a minute), or when you press **Open a map…** (on a world that is empty), you see **Open a map**: a card for each world with what it holds (its revision, how many areas and rooms, when it was last saved) and what you can do with it.

- **Open** shows the world's shared map.
- **Load from source** (builders and above) fills a world that is still empty, the same way the server does at start. It works only while the world is empty, and it takes a little while for a big world: the button says it is loading. If somebody else filled the world first, you are taken to their map instead. A note tells you how many areas and rooms came in, and how many files were left out on purpose (some areas are not mirrored).
- **Start with an empty map instead** (builders and above) opens the world empty, so you can create the first entries by hand.

A button that is switched off always says why next to it: you are not signed in, you are not a builder, or this server has no source set up for that world.

### Switching world

With two worlds, the top right has a **World** menu. Each choice shows the revision, or "empty" for a world with no map. Choosing another world keeps your unsaved work on this one as a draft in this browser (it comes back when you return to that world) and opens the other; choosing a world that is empty takes you to **Open a map**. Unsaved work of one world is never offered in the other. You cannot switch while a save or a load is running. If this browser could not keep your draft, the page asks before you leave.

If you used the editor before there were two worlds, a message says the browser still holds unsaved work from then. It cannot be put back into either world, so it only offers **Download it** and **Hide this message** (hiding does not delete it).

### Replacing a world from its source (managers and above)

If the source has changed since a world was loaded, a manager can press **Replace from source…** (top right). The page reads the source again and shows what would happen before anything is asked: how many things would be **added from the source**, **set back to the source** (things edited here that differ from it) and **lost** (made here and not in the source), the first few of each by name, the positions you placed by hand that would reset, how many review decisions stay on record, and which open flags stay open and which would close. Flags whose room or exit is still in the new map stay open; the others are closed as dismissed with the note "replaced from source". The map as it is now is kept once as the previous copy on the server.

**Replace the shared map** does it; **Cancel** (or Escape) changes nothing. If somebody saved the map while you were looking, nothing is replaced and the page says so: press **Review again** to see the new numbers. Unsaved changes on your page are kept as a draft that can only be downloaded, because they were made on the map that has just been replaced.

- **Anyone** can look: zoom, read rooms, open a candidates file to compare. Arranging, editing and saving are switched off, with the reason written next to them. **Sign in** (top right) takes you to the Shattered Archive sign-in and back.
- **Trusted accounts** can arrange the map, edit rooms and exits, and press **Save to server**.
- **Builders and above** can also accept or reject candidates, add new rooms and exits, fill an empty world from its source, and, where the server has it switched on, publish The DSL (below).
- **Managers and above** can also replace a filled world from its source.
- Nothing can be removed from the shared map. There is no **Open audited…** or **Empty audited file** here for that reason.

**Save to server** first asks you to confirm: it says which revision it would make, counts what you changed (rooms, links, areas, ...) and says that saving does not publish. **Save revision N** stores it; **Cancel** or Escape stores nothing, and a click outside the box does nothing. Then it sends your changes with the revision you started from. If somebody saved in between, the save is refused and nothing is overwritten: your changes stay on the page and in a draft in this browser. **Reload from server** loads the newest copy (it asks first if you have unsaved changes).

Unsaved work is kept as a draft in this browser while you work, separately for each world. Only what you changed is kept, so even the largest map fits. If you come back later (or the sign-in ran out and you signed in again), a banner offers it: **Restore my unsaved work** when the shared map has not changed since, otherwise only **Download it** or **Discard it**, because putting old work over somebody else's is never done for you.

### Publishing The DSL to the game (builders and above, where switched on)

Saving puts your changes in the shared map and nothing else: the web game client, the mobile app and the site keep showing the older map. **Publish…** (top right, next to the world's name; builders and above, on The DSL only, and only on a server where it has been switched on) writes the saved map where those clients read it. Before it asks, it says which revision is going and how many areas and rooms it holds. **Publish** does it; **Cancel** (or Escape) changes nothing.

- It publishes the **saved** map, so it is switched off while you have unsaved changes (it says "Save to server first"). Save, then publish.
- After it, the top right shows **Published r<number>**. A revision that is already published cannot be published again; save a change first.
- If somebody saved or published while you were looking, the page tells you and nothing is written: reload, look, and publish again.
- On the developer's machine it writes two places: the folder the local site serves (the local web game client shows it at once) and the DSL repository's own map folder. Publishing does not put anything live on the real game by itself: the owner reviews and commits that repository and deploys it; only then do players see the change.
- **It never replaces newer data.** If the published map is newer than the copy you are editing (a script published since, or the copy was never checked against it), **Publish…** stays closed and the top right says why: "The published map is newer than this copy ..." or "This copy has not been checked against the published map ...". A manager then uses **Replace from source…** once to bring the copy up to date (the page keeps your unsaved work as a draft first), and **Publish…** opens again.
- The published map is the shared map as it is now. Changes made to the private audited file outside this editor are not in it, so the owner folds an editor change back before the next scripted publish.

### Flagging something for a builder

If a room or an exit looks wrong, a trusted account can flag it. Select the room (or one of its exits), say what looks wrong in a few words (at most 500 characters) and press **Flag for review**. **Your flags** lists what you flagged and what became of it: open, resolved or dismissed, with the builder's note. You can have a limited number of flags open at once; the page tells you when you are at the limit.

### The review queue (builders and above)

The **Review queue** lists the open flags with the place, the note, who raised it and when. **Go to it** takes you to the room or exit. Add a note if you like and press **Resolved** (it was a real problem and you dealt with it) or **Dismiss** (nothing to do). The flag leaves the open list and stays on record.

### Creating entries (builders and above)

The **Create** panel adds things to the shared map: a continent, an area (in a continent), a subzone (in an area, of a kind: consistent, maze, teleport or loop), a room (in a subzone, with an optional terrain, room number and position) and an exit (from the selected room, in a free direction, to another room of the same area or to "not known yet"). A new area or room has no position until you place it with **Arrange**. The panel says why it cannot make something (a name already used, a room number already taken, an empty title). What you create is part of the shared map once you press **Save to server**.

The address `maps.shatteredarchive.dev` is the plain Mapper with no shared map and no sign-in; it works as described in the rest of this guide.

### Portals (trusted and above)

A fixed portal is a way you take by typing something, such as `enter mirror`. The room panel lists the portals that start in the selected room and where each comes out.

- **Add one (builders and above):** select the room, choose **A portal** in **Create**, type what is entered, search for the room it comes out in (anywhere in the map) and press **Create**. A room that is not in the map is created first. A portal only some characters can use does not belong on the shared map: add it to your own map in the game client.
- **Switch a wrong one off:** **Switch off** keeps it on the map, but routes no longer use it. **Switch on** brings it back.

### Deleting what you added (builders and above)

**Delete** appears on a room, exit or portal that your account added, and under **Create** for an empty continent, area or subzone of yours. It asks once before it deletes. A room cannot be deleted while somebody else's exit or portal still leads from or to it, and a continent, area or subzone only when it is empty. Entries that were there before the server began recording who added them, or that came from a source, cannot be deleted here: switch a wrong portal off instead. The entry leaves the shared map when you press **Save to server**, and the save dialog says how many are deleted.

### Player submissions (builders and above, where switched on)

Players can send rooms, portals and named routes from their own maps. They wait in **Player submissions**, on the right, under the review
queue. Each one shows everything the player wrote, where it sits, and, for a correction, what is published now beside what was sent. The
sender is shown only as a code.

1. Read the text. A yellow note says when something may be a members-only way, or may name a player; edit the text or untick the item.
2. Tick what to take. The ticked items go in together: if one of them cannot (a room it needs is neither published nor ticked), nothing
   does, and the reason is shown.
3. **Accept ticked** puts them in the saved map at once, under your name. **Reject all** needs a reason, which the player sees.
4. Accepting does not make anything public: press **Publish** when you are ready. Named routes are published with the map.

Save or discard your own unsaved changes first; accepting loads the new saved map.

## Exporting to the Builder

Once places are in the audited map, you can turn an area or a subzone into a file for MUD Builder, the tool that edits the game's world files.

1. Show the **Audited** map and zoom to the area or subzone you want. (At the continent or room level the panel only asks you to zoom.)
2. In **Export to the Builder**, check the file name (it must end in `.are`) and give the **first** and **last room number** the area may use. Pick a
   range no area in the Builder already has: the Builder tells you when you import if it overlaps.
3. Press **Make the Builder file**. You see how many rooms and exits it has, and **What the file leaves out**: positions on the map, where records came
   from, what a room usually holds, exits whose target is not known or in dispute, and text the file cannot hold. Nothing is left out without being counted. If the
   range is too small, or the name is not accepted, the reason is shown and no file is made.
4. **Download the .are file** (or **Download as an import request**, for tools).
5. In MUD Builder, use **Import .are file**, then **Validate**. The Builder checks the file again and shows its own report. **Commit is a separate step you take
   there**; a new area is loaded by the game at the next copyover. This page never sends anything to the Builder or changes the game.

A room that already has a room number keeps it when it fits your range; the others are given the lowest free numbers.

## Layout files from the Builder

MUD Builder's Map tab lets a builder drag rooms where they want them and **Export layout** as a small `.layout.json` file. The **Layout files** panel puts those
positions on the audited map, and sends an area's positions back the other way.

1. Press **Load a layout file** and choose the file. Nothing changes yet: you see which area it is for, how many rooms it names, how many **would move** and how many
   are already there, and any room numbers the audited map does not have (they are left alone and listed). A file that is not a Builder layout, is a newer version
   than this page reads, or has a position that is not a whole cell shows why and offers nothing to apply.
2. **Apply to the audited map** moves those rooms. Rooms are found by their room number; the floor a room is on is kept, and no room or exit is added or removed. Each room
   that moved is written to the review log as an edit of its position. **Cancel** drops the file.
3. To send positions to the Builder, show the **Audited** map and zoom to an area, check the **Builder file the layout is for** (for example `tiny.are`), and press
   **Export layout**. The file has the rooms that have both a room number and a position; the page says how many it left out and how many positions it rounded to a whole
   cell. In the Builder, use **Import layout** on the Map tab.

This page never sends anything to the Builder. What the game's own world map shows from a layout is set by the owner when the map is published.

## Arranging the map by hand

You can move things on the audited map yourself, for example to give a place a shape you have in mind. The pre-generated positions are never lost: you can look at them, or put things back.

Next to the buttons a small pill says what a drag does right now: **✋ Pan mode** (a drag moves the picture), **✥ Arrange mode** (a drag on a continent, area, subzone or room moves it) or **✋ Pan only** when arranging is not offered, with the reason beside it: you are not signed in, you are looking at the candidates, or you are zoomed in to a single room. While you are arranging, the picture's edge turns green and the things you can move show a four-way arrow when the pointer is over them.

1. Show the **Audited** map, sign in if the page asks you to, zoom to a level that has something to move, and press **Arrange** above the picture.
2. **Drag** what you want to move. On the World picture it is a continent, on a continent an area, on an area one room (or, if you press **Whole subzone** in the bar, the whole subzone that room is in), on a subzone a single room. A drop **snaps to the nearest whole cell** (the bar says **Snaps to whole cells** while you arrange). If this server allows it, the bar also has **A drop lands: Snap to cells / Free**: press **Free** and a drop lands exactly where you let go, between cells (to two decimals), and the bar says **Lands between cells**. The choice is remembered in this browser. While **Snap to cells** is chosen, hold **Alt** when you let go to land that one drop between cells. Two rooms on the same floor must stay at least half a cell apart.
   A dashed outline shows the cell it will land on; let go to drop it. **Esc** lets go without moving anything. While Arrange is on, dragging the **empty** part of the picture still moves the picture itself, and a drag that starts on something movable only moves that thing.
3. A drop that would put a room on the same spot as another room of the area, closer than half a cell to it, or outside the map, is refused and the message says so; nothing changes.
4. Something with no place yet is listed under the picture: press **Place** to put it next to the others, then drag it where it belongs.
5. **Undo** takes back the last move (up to 50 in a session). **Show seed** draws the pre-generated positions for comparison (you cannot move anything while it is on). **Put this level back** puts everything shown at this level back where the seed had it.

Each room that moves is written to the review log as an edit of its position. The new positions are part of the audited file: **Download audited file** to keep them.

### Saving what you moved as a layout file

The **Map layout** panel (below the layout files) saves everything you moved as a small file the owner can apply to the published map, and reads one back.

1. Choose the world the layout is for (**dsl** or **sandbox**) and press **Export map layout**. The file lists only what you moved, by id; it says how many entries it holds. It holds what was moved since this audited file was opened in this browser.
2. To load one, press **Load a map layout file** and choose it. You see how many entries would move before anything changes; a file that names something this map does not have is refused whole and the reasons are listed.
3. **Apply to the audited map** moves those things like any other move: each room is written to the review log, and **Undo** takes the whole file back in one step. Applying the same file again moves nothing.

## Changing something already accepted

Switch to **Audited**, select a room or one of its exits, and use the form: it changes the title, terrain or description of a room, or where an exit goes. Each
change is dated and noted in the room's history.

## The map on the Shattered Archive site

The map you have accepted is also shown to everyone on the Shattered Archive site, at **/maps/world-v2**, linked as **World Map** under **Tools** in the menu. It replaced the
older beta map: the old address (/maps/world-map) now sends you to the new page.
Until you publish an accepted map there, the page says that the new map has not been published yet.

On the **Directions** page, the map icon beside an area that is on this map opens it there. In the phone app, a saved Directions area that is on the map has a **Map** button.

- Choose a **continent** to see its areas, then an **area** (from the list or by clicking it on the picture) to see its rooms. The lists are in alphabetical order, and **Find an area…** opens
  every area of every continent with a box to find one by name. The **i** button explains the page. On a continent, each area is a box sized by how
  many rooms it has (small to start with, in proportion), none on top of another, placed beside the areas its exits join it to, in the direction the exits point. A **line with an arrow** joins
  two areas an exit leads between, arrowheads at the end the exits go in at (both ends when you can go both ways); hover a line to read which way and how many exits, faint lines run a long way.
  The whole continent opens inside the window; zoom in to read the names. An area's name is written in the box when it fits; hover for the name and the room count.
- **Find an area…** can show the areas as a **List** or as a **Map**: choose with the two buttons at its top. The map is one continent's picture (pick the continent beside the buttons);
  click a box to open that area. If the map's owner has arranged where the continents lie, **World** is the first choice beside the buttons: it shows the continents
  as boxes, and clicking one opens that continent. The page remembers which you chose.
- **Find a room…** takes part of a room's name (at least two letters). The matches are listed by continent and area with a count for each area. Choose an **area** to open it with every
  matching room **ringed in blue**, or choose **one room** to go straight to it. **Esc** clears the rings. When more than 500 rooms match, only the first 500 are listed: type more of the name.
- **Back to start** appears once you have gone browsing or searching, and takes you back to what you were looking at before.
- **Floor** has **Up** and **Down** buttons with the name of the floor between them (for example *Up 2 (3 of 5)*); Page Up and Page Down do the same.
- **Move the map** by dragging it, **zoom** with the mouse wheel (it zooms where the pointer is) or the **-**, **Fit** and **+** buttons. With the map selected (click it, or Tab to it) the arrow
  keys move it, **+** and **-** zoom, **0** fits, and **Esc** clears the selected room. An area opens a little zoomed out.
- Click a **room** for its description, terrain, exits, what is usually there and where the record came from. The room stays **ringed in gold** for as long as its details are shown; click it
  again to let it go. **Description** in those details opens what the room says in a box like the game's, in the game's colours when they have been recorded (otherwise plain text from the
  map, and the box says so).
- **Floors near the one shown** are drawn faintly behind it; click a faint room to go to its floor.
- **Stairs.** A green **▲** on the left half of a room is a way up, an orange **▼** on the right half is a way down. Hover it to read the name of the room it leads to; click it to go there
  (the floor changes and the room it reaches is selected).
- **Exits that leave the area** are a small circle with an arrow on the edge of the room, on the side the exit points. Hover it to read the name of the area it leads to; click it to open
  that area with the room you arrive in selected. Past the arrow, where there is room, a faded room shows where you would arrive, with its name and area, and a little of the way on.
- **Tips.** The first time a map with tangled exits is shown, a small card says what to do. **Got it** (or clicking a room) puts it away; **Show the tips again** in the help brings it back.
- **Terrain.** A room is coloured by its terrain (the key above the legend lists the terrains on the floor). Grey means the terrain is not known yet: the map's source did not record it, and
  it is filled in from the game's own room messages (see [terrain.md](terrain.md)).
- **Mazes and tangled exits.** An exit that does not lead to the room next to it is not drawn as a line across the other rooms. It is a small **chip on the edge of the room, on the side the exit
  points**: round when the exit does not lead straight on, square and orange when it lands far away. Hover a chip to read where it goes, click it to jump there. **Click a room** in a maze and a
  line is drawn out of each of its exits, leaving square to the edge and swooping to the room it lands in. Each line has its own colour and the room it reaches is tinted and ringed in the same
  colour (a dashed line is a teleport), with an arrow half way along it and one where it meets the room, and it is routed round the other rooms where there is a way, so the many tangled exits stay out of the way until you ask where one goes, and the real path through the maze (the plain lines) stays easy to follow.
  A **small arrow on a plain line** marks a one-way join: you can go that way but not back. Maze rooms are amber octagons (every room is an octagon: the game has eight compass directions, N NE E SE S SW W NW, plus up and down). Small labels under a maze room's name: **IN** a way in from
  outside, **OUT** an exit to another area, **END** a dead end, **1-WAY** a room you can land in but not leave back the way you came.
- **Every room is an octagon.** The game's exits are the eight compass directions (N, NE, E, SE, S, SW, W, NW) plus up and down, so a room is drawn with eight sides: a chip on a side is the exit that way, and up and down are the two halves inside the tile. There is no hexagon (six-way) layout: it would not match how you move in the game.
- The legend explains the lines and marks, and lists only the ones on the floor or continent you are looking at: a solid line is an exit someone walked, a dashed one is recorded but not yet walked, a red dotted one is where
  sources disagree. A **?** is a gap, an exit nobody has followed. Choose another floor, area or continent and the list changes with it; panning and zooming do not change it. A floor with none of these marks shows an empty legend.
- The line under the title credits the people whose map data is shown (for example the community map by Azah).

Publishing is a step you take: turn the audited file into the site's files with `publish-audited.mjs` (see [world-map-api.md](world-map-api.md)), commit them, and deploy.
Room history and any record of a player are never published.

## The map in the phone app

**More > World map**. While you are connected to the game the app follows your walk, and the map opens on your area with a red dot on each room you could be in (the smaller the dot,
the surer). Drag the map to look around; **Reset view** brings you back. Tap a room and press **I am here** if it shows the wrong one of several rooms with the same name.

**Fog** (top of the map) hides what has not been visited: **Off**, **My account** or **This character**. The same panel has **Back up now**, which saves the ids of the rooms you explored
on your Shattered Archive account (sign in under Settings) and brings in what your other devices saved, and **Erase backup…**. Nothing is sent until you press a button.

**Find a room** takes part of a room's name and lists the matches by continent and area: choose an area to open it with every match ringed in blue, or one room to go to it (**Clear** removes
the rings). It also finds continents, areas and the named parts of areas (**Places**), each with **Go**, which shows the way to the closest room there that you can reach. The areas can be browsed as a **List** (with **Go** on each continent, area and part) or as a **Map**, a continent's picture where a tap opens an area (when the map's owner has arranged where the continents lie, a **World** chip shows them as boxes, and a tap opens that continent); the phone remembers which you chose. While fog is on, **Peek** shows what
fog hides, faded and with a broken outline, and records nothing; a room search still lists only visited rooms.

## The map in the game client

Choose **Game > Map…** to open the map window. It floats over the game (you can still play), opens in the empty black space beside the terminal, and you can **drag its
title bar to move it** and **drag its bottom-right corner to resize it**; it remembers where you put it. Close it with the × or the Esc key.

- It shows the area you are standing in, with your room outlined in gold, and follows you as you walk. The map follows your walk (the room you came
  from, the way you moved, the exits and the description printed), also while it is closed, so rooms with the same name are narrowed as you go.
  **You are here** means one room, and the map is confident; **You are probably here** means one room, less certain; **One of N rooms** marks every room
  you could be in.
- **The red dot** sits on each room you could be in. The smaller and more solid the dot, the surer the map; a wide faint dot is a weak guess. On a room
  with stairs a confident dot sits a little low so the up and down arrows stay readable.
- **Wrong room?** Click the room you are really in and press **I am here**. The map takes your word and follows on from there. The room must have the same
  name as the one you are in.
- **Move the map** by dragging it; **zoom** with the mouse wheel (it zooms where the pointer is) or the **+** and **−** buttons. **⤢** fits the whole floor and **⌖** centres on you again. The button under it, with a red dot, shows or hides the **red "you are here" dot** (on by default, and only drawn when the map knows where you are). The choice is kept.
  The arrow keys also move the map, **+** and **−** zoom, and **Home** goes back to you.
- **Floors.** The strip at the left lists the floors of the area (the top floor first, **G** is the ground floor). Click one to look at it; when you change floor yourself, the map shows yours again. The floors just above and below are drawn faintly
  behind it, a little to the side, and fainter the further away they are; click a faint room to go to its floor. PageUp and PageDown also change floor.
- **Other areas.** An arrow at the edge of the map is an exit into another area, pointing the way the exit goes. Click it to look at that area (the header says **Looking at …**). Click **Reset view** to come back to where you are.
  Past the arrow, where there is room, a faded room shows where you would arrive, with its name and its area (and continent, when that changes),
  and a little of the way on; click it like the arrow. With fog of war on, only a place you have visited is named.
- **Browse areas** (☰ in the title bar) has two views. **List** names every area of the map, continent by continent in alphabetical order: type in the box to find one, and click it to look
  at it. An area with named parts (a factory inside a hill) lists them under it. **Map** shows one continent's picture (pick the continent above it): drag to move it, scroll or use + and − to zoom, and press a box to look at that area. The window remembers which
  view you used.
- **Reset view** brings you back to your own room and floor and follows you again; it also closes searching and browsing and ends peeking. If the map does not know where you are yet, it
  says so and leaves the picture as it is.
- **Find a room** (the magnifier in the title bar) takes part of a room's name (at least two letters) and lists the matches by continent and area, with a count for each area. Choose an **area** to
  open it with every matching room **ringed and filled in blue**, or one **room** to go straight to it. **Esc** clears the rings; **Reset view** comes back to you. Rooms you added yourself are
  found too. With fog of war on, only rooms you have visited are listed. When there are more than 500 matches, type more of the name. Continents, areas and parts of areas with that in
  their name are listed first, under **Places**, whether or not fog is on; up to 20 are shown.
- **Selecting a room.** Click a room: it gets a yellow ring, its name and exits show below, and any exits that do not lead straight on are drawn out. Click it again to let it go.
- **A room's description.** With a room selected, press **Description** to read it in a box that looks like the game, in the game's colours when
  play has recorded the room; otherwise as plain text from the map, and the box says so. A room you added yourself shows what this browser knows
  about it. Close it with **✕** or Escape; drag its corner to resize it.
- **Legend.** The button at the bottom right of the picture shows what the lines, marks, doors and terrain colours mean, only those on the floor you are looking at. It changes when you change floor, and the route and "you" keys appear while a route, your dot or a selected room is on the picture. A floor with nothing to explain shows the title and an empty list.
- **Tips.** The first time a map with tangled exits is on screen, a small card says what to do. **Got it** (or clicking a room) puts it away for good; **Show the tips again** in the gear brings it back.
- A newly opened area starts a little zoomed out, and the picture is dark to match the game.
- **Settings** (the gear): show *this floor only*, the *nearby floors* (the default) or *all floors*; room names on or off.
- **Fog of war** (the gear, off by default). Turn it on to see only the places you have actually been, as your own map of your own exploration: choose **Rooms my account has visited**
  (every character of your account) or **Rooms this character has visited**. Rooms you have not entered, their names, and where an exit out of a room you have seen would lead are hidden; an exit
  you have not followed shows as a small **?**. Your own room is always shown. A small eye in the title bar tells you fog is on and opens the settings; choose **Off** to see everything again.
  The window keeps count of the rooms you enter whether fog is on or not, so switching it on shows what you have already explored. It is kept in this browser only.
- **Peek through the fog.** While fog is on, a **Peek** button is in the title bar. It shows what the fog hides, with the unvisited rooms faded and outlined with a broken line, and a note
  **Peeking: not recorded**. You can read a peeked room's description. Peeking records and syncs nothing: the rooms stay unvisited. It ends when you press it again, press Reset view, change
  the fog setting or close the map. A room search still lists only visited rooms.
  When the map is not sure which of several rooms you were in, it remembers each of them as less sure and draws them **fainter** (the less sure, the
  fainter). A faint room turns solid once the map is sure you were there.
- **Rooms the map does not have.** When the line says **"… is not on the map yet"**, click **Add this room…** at the bottom. The window fills in what your own play knows about the room
  (the exits, the sector and where each exit led, from your Copilot history when that is on, otherwise from the rooms this browser has seen) and you choose the continent, the area and the subzone
  it belongs to, or give a new one a name. For each exit you can pick the room it leads to, search for one, or leave it as "I don't know". **Save room** keeps it in this browser (for the game
  you are connected to) and puts you on the map at once. It is only yours: it is not added to the published map. **Add a room by hand…** in the gear does the same with nothing filled in, and
  **Rooms I added** at the bottom of the panel lists your rooms with a **Remove** button for each.
- **Your own portals.** Some rooms have a fixed portal you step into by typing `enter <something>`. When the map is sure you are in the room, or after you click a room, press
  **Add fixture…** at the bottom. Type the word you `enter`, choose the area and then the exact room you come out in, and press **Add portal**. The lists hold the published rooms and the rooms you
  added; if the room is in neither, press **Add a room…** first. The same popup edits and removes that room's portals. Routes then go through them, on to other continents too.
  **My portals…** in the gear lists all of them, marks one that stands in for a published portal and one whose room is no longer on the map, and lets you **Edit** or **Delete** each. They are
  kept in this browser only. Removing a room you added removes its portals with it. If a portal does not take you where you said, the route stops using it until you choose another destination.
- **Your own routes.** **My routes…** under the gear saves the route shown on the map, or records a walk, under a name. **Follow** shows it in the route
  window, leading to where it starts and then along it; nothing moves until you press **Walk**. Choose **Exactly the saved steps** or **Any way through its
  marked rooms** (mark them under **Edit**). You can rename a route, record it again or delete it. A route whose rooms are no longer on the map says so, and a
  saved step that is gone stops the route and names it. Recording ends by itself when the map is no longer sure where you are. Routes are kept in this browser only.
- **Sharing what you mapped.** **Send for review…** in the gear lists your rooms, portals and routes. Tick what you want others to have, check the list of
  what will be sent, and press **Send**. You need to be signed in to your Shattered Archive account; nothing is sent until you press it. A reviewer checks every submission before anything is
  published, and may change the text. The same panel shows what you sent and whether it is waiting, being reviewed, accepted or not accepted (with the reason). You can withdraw one that
  nobody has started on. Once a submission is accepted you can remove your own copies, as the published map now holds them.
- **Shared routes.** **My routes…** also lists the routes published for everyone. **Follow** uses one as it is. **Copy** makes it one of your own, which you can change and send back as a
  correction.
- **Cloud backup** (the gear, last section). Your explored rooms and the rooms you added are kept in this browser. To carry them to another browser or device, sign in to your Shattered
  Archive account and press **Sync now**: the ids of the rooms you explored (for each of your characters) and the ids of the rooms you added are saved on your account, and whatever your
  other devices saved comes back in. Nothing is sent until you press it: there is no automatic sync. Only you can read your backup, and it holds ids only, never room names or descriptions.
  A room you added keeps its details in the browser that added it, so another device only learns that it exists (the line says how many are on other devices). The backup is the same list
  for each world the client knows, and syncing never removes anything: if a device is behind, it only adds. **Erase my backup…** (it asks first) removes your account's copy and leaves
  the rooms in your browsers alone. Without a sign-in the window says so and sends nothing. The Android app's map screen does not have the sync command yet.
- **Mazes and tangled exits.** Where an exit does not lead to the room next to it (a maze, a teleport, a one-way trick) the map does not draw a long line across the other rooms. It marks the exit with a **small chip on the edge of the room, on the side the exit points** (round: it does not lead straight on; square: it lands far away), and selecting the room draws a line from each chip to where it lands. Maze rooms are **amber octagons** (blue for a loop, a smaller purple one for a teleport run) and a room in an ordinary area that has such an exit is a **purple octagon**. Small labels under a maze room: IN, OUT, END and 1-WAY. The help (the **(i)**) lists them.
- **The continent picture** shows each area as a box, none on top of another, with an arrow line between areas an exit joins. The boxes are sized by how many rooms the area has, and sit where the map's author put them as far as that allows, the rest placed by the direction of the exits between areas (on Arkane: the city in the middle, Verminasia to the north, the port to the west, the Arkania Roadway to the east, the Marauders to the south).
- Click a room to see its name and exits at the bottom. The line at the bottom also says **"… is not on the map yet"**, **The map is offline** or **No map has been published yet** when that is so;
  it never stops the game. The credit line names the people whose map data it is.

### Get me there: the route guide

Pick a place and the map draws the fastest way to it from the room you are in. Nothing moves your character unless you press **Walk**.

- **Choose a destination.** Select a room on the map and press **Route** in the route window, or press **Go** beside a match in **Find a room** (beside an area, it goes to the nearest of its
  matches), beside a name under **Places**, or in the area list beside a continent, an area or a part of one. The way is drawn in orange and the destination is ringed in pink; the rest of the
  picture is dimmed so the way stands out.
- **Going to a continent, an area or a part of one** ends at the nearest of its rooms that can be reached under your route options. What you asked to go round is kept on the way there;
  the room you arrive in may be one of those (going to a continent across the ocean crosses it only if the ocean is allowed). The room is ringed once a way is found.
- **The route window** is a window of its own (the route button on the map, or **Game > Route…**): drag it by its title, resize it by its corner; it stays open when the map is closed. It shows the next
  step in large text and **Steps** unfolds the rest. **Clear** forgets the destination, and arriving clears it too. A destination is not kept across a reload.
- **Options** (the gear in the route window): go round water, the ocean, the air, mazes (on to begin with), dangerous areas and kingdoms you choose; go through locked doors. When no way exists the window
  names the option that is in the way (or the options that are in the way together), says which areas the way would go through if you allowed it, and offers an **Allow** button that turns those options off for you. If none of the options you have on would open a way, it says so. Under it, when the site can say, it lists up to five areas near the destination (in the same or the next zones) from which a way does exist with your options, nearest first, and the kind of room that way starts in (for example "starting in ocean"). That list is a suggestion for where to start from, for example by sailing there first; it is not a route. Where the site has counted gates to one of those areas (or to the destination's area) from game logs, the line says what was seen, for example "a gate has worked here once, cast from the ocean". That is something that happened, not a rule of the game: a gate can still fail, and nothing is cast for you.
- **Exits you type.** Some ways on are not a compass move but a command, such as `enter tempest` into the storm or `enter crack` into the Moonshard. When the way uses one, that step shows the command to type instead of a direction. A step that has only been seen to work in play, not confirmed, says so (`has worked before, not confirmed`). Inside the Tempest the rooms look alike and a flier is thrown to random ones, so the map sends you to the room the walk from the entrance was seen to land in, and the path from the altars to the Eye of the Storm is the one raid groups were seen to take.
- **It follows you.** It finds a new way if you leave the route. When the map cannot tell which room you are in it says so and shows the way from the likeliest one; select your room and press **I am here**.
- **Walk** moves your character along the route one room at a time. **Stop**, the emergency stop, or closing the route window ends it. It also stops by itself, saying why, before a door (open it, then press Walk again), when a move fails,
  when a fight starts, when you move yourself, or when the map is no longer sure where you are.
- **Quests.** Turn on **Guide me for quests** (off to begin with) and when a quest master says where to look, or you type **pq info**, that room becomes the destination and the route window opens. When you pick the quest item up, the route window shows the way back to the quest master: the one the game named if you typed **pq info** (it prints "Return to …"), otherwise the nearest one you know of: the rooms where quest masters gave you quests, and the room the quest bot's walk from recall leads to (type **recall** once, or bind at a bind stone, so it can find that one). If it knows none, a line in the terminal tells you what is missing. Giving a quest up (**pq clear**) or being given a new one drops the old quest's route. An Elite quest is followed step by step: the route window shows the room of each step the game names ("Question the … at …", then "Look for the cache at …"), and when you reach the spot the quest's yellow hint line shows in the room, the route says once what to type (for example **pq lift plank**) and adds it to the destination's name. It only tells you: nothing is typed for you. It only shows the way; press **Walk** to follow it. The quest bot (**pq start**) can play Elite Find quests for you: set its **Quest difficulty** to Elite (it needs **Guide me for quests** on), and it walks each step through the route and sends the command the game shows in yellow. It stops with a line in the terminal when anything is unclear, and it plays no other quest type.
- **Tales.** The route options list the tales that have their places written down, with **Follow** for each. A followed tale makes its first step the destination; at each step press **Next step**, or turn on **Go on to the
  next tale step when I arrive**. Tales that are not mapped yet are counted, not listed.
- **Gate shortcuts.** Cast gate, portal or nexus at a creature and arrive there, and the client remembers it (in this browser only). **Use them as shortcuts** lets a route start with one; **Forget** removes one. A Gate is
  only offered for a creature at most three levels above you, and not across an ocean to another continent.
- **Forget what the map learned** (the gear in the map window, it asks first). The map learns from your walking which exits lead where and which other exit lists and descriptions a room shows (a season, a changed room);
  this throws it away for this game. Your visited rooms and the rooms you added stay.

The map window also has a small blue **(i)** in its title bar: it opens a short help for the map (where you are, moving around, the settings, fog of war and your own rooms) over the picture; **← Back to the map**, the (i) again or Escape closes it.
