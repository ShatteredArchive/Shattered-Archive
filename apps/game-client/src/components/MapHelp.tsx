// apps/game-client/src/components/MapHelp.tsx
//
// The map window's help: what it shows and how to use it. It replaces the window's body while the blue (i) is on. Production feature, like the
// window. The same text is in docs/shattered-maps/user-guide.md ("The map in the game client").
import React from 'react';
import styles from '../styles/HelpInfo.module.scss';

export interface MapHelpProps {
  onBack: () => void;
}

const MapHelp: React.FC<MapHelpProps> = ({ onBack }) => (
  <article className={styles.help} aria-label="Map help">
    <button type="button" className={styles.helpBack} onClick={onBack}>
      ← Back to the map
    </button>
    <h3>About the map</h3>
    <p>
      The map shows the area you are standing in, with your room outlined in gold, and follows you as you walk. You can still play while it is open: it
      floats over the game, and you can drag its title bar to move it and its corner to resize it.
    </p>

    <h4>Where you are</h4>
    <ul>
      <li>
        The map follows your walk, also while it is closed: the way you moved, the exits and the description tell rooms with the same name apart.{' '}
        <strong>You are here</strong>: one room, and the map is confident. <strong>You are probably here</strong>: one room, less certain.{' '}
        <strong>One of N rooms</strong>: every room you could be in is marked.
      </li>
      <li>
        A <strong>red dot</strong> sits on each of those rooms: the smaller and more solid the dot, the surer the map. The button with the red dot under ⌖ turns it off and
        on; it is on until you turn it off, and only shows when the map knows where you are.
      </li>
      <li>
        Wrong room? Click the right one and press <strong>I am here</strong>. It must have the same name as the room you are in.
      </li>
      <li>When you change floor the map shows your floor again, even if you had picked another one to look at.</li>
      <li>
        <strong>… is not on the map yet</strong>: the room is not in the published map. Use <em>Add this room…</em> at the bottom to put it on your own map.
      </li>
    </ul>

    <h4>Your own routes</h4>
    <ul>
      <li>
        <strong>My routes…</strong> under the gear saves the route shown, or records a walk you make, under a name. <strong>Follow</strong> makes it the
        route: it leads you to where the route starts and then along it. Nothing moves until you press Walk.
      </li>
      <li>
        Choose <strong>Exactly the saved steps</strong>, or <strong>Any way through its marked rooms</strong> and mark those rooms under <strong>Edit</strong>.
        A saved step the map no longer has stops the route and names it.
      </li>
    </ul>

    <h4>Your own portals</h4>
    <ul>
      <li>
        Fixed portals you enter by name can be added: with the room clicked, or while you stand in it, press <strong>Add fixture…</strong> at the bottom, type
        the word you <code>enter</code>, and choose the area and the exact room you come out in. A room on neither map has to be added first. Routes then use
        the portal. <strong>My portals…</strong> under the gear lists them all.
      </li>
      <li>They are saved in this browser only. If one does not take you where it says, the route leaves it out until you pick another destination.</li>
    </ul>

    <h4>Sharing what you mapped</h4>
    <ul>
      <li>
        <strong>Send for review…</strong> under the gear: tick rooms, portals or routes of yours and press <strong>Send</strong>. You need to be signed in,
        nothing is sent before the press, and a reviewer checks it before anyone else sees it. The panel shows what became of it.
      </li>
      <li><strong>My routes…</strong> also lists shared routes: follow one, or copy it to change it.</li>
    </ul>

    <h4>Moving around</h4>
    <ul>
      <li>Drag to move the map, scroll or use + and − to zoom, ⤢ to fit the whole floor, ⌖ to centre on yourself again.</li>
      <li>
        Arrow keys move, <kbd>+</kbd> and <kbd>−</kbd> zoom, <kbd>PageUp</kbd> and <kbd>PageDown</kbd> change floor, <kbd>Home</kbd> returns to you.
      </li>
      <li>The strip at the left lists the floors. The floors just above and below show faintly behind the one you look at; click a faint room to go there.</li>
      <li>
        An arrow at the edge is an exit into another area: it points the way the exit goes. Click it to look there, and Reset view to come back. A
        faded room past it, where there is space, names where you would arrive and its area; click it the same way.
      </li>
      <li>
        <strong>Browse areas</strong> (☰ at the top) has a <strong>List</strong> of every area by continent, with a box to find one by name, and a{' '}
        <strong>Map</strong>: a continent&apos;s picture where you press a box to open that area. Looking somewhere else does not move you. Some areas list
        their parts under them, such as a factory inside a hill.
      </li>
      <li>
        <strong>Find a room</strong> (the magnifier) takes part of a room&apos;s name and lists the matches by continent and area. Choose an area to see
        them all marked in blue, or one room to go to it. <kbd>Esc</kbd> clears the marks. Continents, areas and parts of areas with that in their name
        are listed first, under <strong>Places</strong>.
      </li>
      <li>
        <strong>Reset view</strong> brings you back to your own room and floor, follows you again, and ends searching, browsing and peeking.
      </li>
      <li>
        Click a room to select it (a yellow ring, its name and exits below, and any exits that do not lead straight on drawn out). Click it again to
        let it go.
      </li>
      <li>
        With a room selected, <strong>Description</strong> shows what the room says, in the game&apos;s colours when play has recorded them.
      </li>
      <li>
        The <strong>legend</strong> button at the bottom right says what the lines, marks, doors and colours mean.
      </li>
    </ul>

    <h4>Going somewhere (Route)</h4>
    <ul>
      <li>
        Choose a destination: select a room on the map, then press <strong>Route</strong> in the route window. Or press <strong>Go</strong> beside a match
        in the room search (or beside an area, to go to the nearest of its matches), beside a name under <strong>Places</strong>, or in the area list
        beside a continent, an area or a part of one. A place takes you to the nearest of its rooms that your route options allow you to reach. The map
        then draws the fastest way it knows from where you are, in orange, and the destination is ringed in pink.
      </li>
      <li>
        The <strong>route window</strong> is its own window, not part of the map: the <strong>route</strong> button on the map, or Game &gt; Route…, opens
        it. Drag it by its title to move it anywhere in the client, and drag its corner to resize it; it stays open when the map is closed. It shows what to
        do next in large text, and <strong>Steps</strong> unfolds the rest. <strong>Clear</strong> forgets the destination. Arriving clears it too.
      </li>
      <li>
        While a route is on the map, its rooms are coloured orange and everything else is dimmed, so the way stands out; the dimming goes when the route does.
        Past an area&apos;s edge the route&apos;s own path is kept, named, in the same orange, and the other faded rooms there reach a few rooms further.
      </li>
      <li>
        The gear in the route window sets what to go round (water, the ocean, the air, mazes, dangerous areas, kingdoms you choose) and whether to go through
        locked doors. With fog of war on, a room you have not seen is not named in the steps: only the direction is.
      </li>
      <li>
        The route follows you as you walk, and finds a new way if you leave it. If it cannot tell which room you are in it says so, and shows the way
        from the likeliest one. It moves nothing unless you press <strong>Walk</strong>.
      </li>
      <li>
        <strong>Walk</strong>, in the route window, moves your character along the route one room at a time. <strong>Stop</strong>, the emergency stop or
        closing the route window ends it. It also stops by itself, saying why, before a door (open it, then press Walk again), when a move fails, when a
        fight starts, when you move yourself, or when it is no longer sure where you are.
      </li>
      <li>
        <strong>Guide me for quests</strong>, in the route options (off to begin with): when a quest master says where to look, or you type{' '}
        <strong>pq info</strong>, that room becomes the destination and the route window opens. Nothing walks.
      </li>
      <li>
        <strong>Tales</strong>, in the route options: a tale that has its places written down can be followed. <strong>Follow</strong> makes its first
        step the destination; arriving at a step makes the next one the destination when{' '}
        <strong>Go on to the next tale step when I arrive</strong> is on, otherwise press <strong>Next step</strong>. Choosing another destination ends the
        following. Tales that are not mapped yet are counted, not listed, and nothing walks.
      </li>
      <li>
        <strong>Gateposts I have used</strong>, in the route options: when you cast gate, portal or nexus at a creature and arrive there, the client
        remembers it, in this browser only, and a route may start with it (<strong>Use them as shortcuts</strong>). A Gate is only offered for a creature at most
        three levels above you and not across an ocean to another continent. <strong>Forget</strong> removes one.
      </li>
    </ul>

    <h4>Mazes and tangled exits</h4>
    <p>
      An exit that does not lead to the room next to it is not drawn as a long line across the map. It is a small chip on the edge of the room, on the side
      the exit points: a round chip means the exit does not lead straight on, a square one means it lands far away (a teleport). Select the room and a
      line is drawn out of each exit to the room it lands in, each in its own colour with the room it reaches tinted and ringed in the same colour, so the many
      exits of a maze stay out of the way until you ask where one goes. A small arrow on a plain line marks a one-way join. Maze rooms are
      amber octagons (like every room: the game has eight compass directions); a room with such an exit in an ordinary area is a purple octagon.
    </p>
    <p>
      Small labels on the rooms of a maze: IN is a way into the maze from outside, OUT is an exit to another area, END is a dead end, and 1-WAY is a room you
      can land in but cannot leave back the way you came.
    </p>

    <h4>Settings (the gear)</h4>
    <ul>
      <li>Other floors, room names on or off.</li>
      <li>
        <strong>Forget what the map learned</strong> (it asks first): the map learns from your walking which exits lead where, and which other exit lists and
        descriptions a room shows (a season, a changed room). This throws that away for this game, so the map finds you from the published map alone again.
        Your visited rooms and the rooms you added stay.
      </li>
      <li>
        <strong>Fog of war</strong> (off by default): show only the rooms your account, or the character you play, has actually visited. A small eye in the
        title bar shows it is on. You can switch it off at any time. A room the map is less sure you were in is drawn fainter; it turns solid once the
        map is sure of it. A room search then lists only rooms you have visited.
      </li>
      <li>
        <strong>Peek</strong> (at the top, while fog is on) shows what the fog hides, with unvisited rooms faded and outlined with a broken line.
        Nothing is recorded: the rooms stay unvisited. Press it again, or Reset view, to stop.
      </li>
      <li>
        <strong>Add a room by hand…</strong> opens the same form as <em>Add this room…</em> with nothing filled in.
      </li>
      <li>
        <strong>Cloud backup</strong>: sign in to your Shattered Archive account and press <em>Sync now</em> to save the ids of the rooms you explored and
        added on your account, and to bring in what your other devices saved. Nothing is sent until you press it, only you can read it, and it holds ids
        only. <em>Erase my backup…</em> removes your account&apos;s copy.
      </li>
    </ul>

    <h4>Your own rooms</h4>
    <p>
      A room you add is filed under a continent, an area and a subzone you choose (or name), with the room each exit leads to if you know it. It is kept in
      this browser, for the game you are connected to, on top of the published map; it never changes the published map. The form is filled in from what
      your own play already knows about the room when it can be, and <em>Rooms I added</em> lets you take one back.
    </p>
  </article>
);

export default MapHelp;
