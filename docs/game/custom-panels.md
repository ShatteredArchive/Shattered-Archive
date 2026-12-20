# Custom panels

Your own small windows in the web client, each with one job, kept on screen while you play. Panels only show things: they never send a
command to the game.

## Using panels

Open **Game, Panels…** to manage them. Panels belong to the character that is playing, so the window offers them once the game has said
who you are (log in with GMCP on, or type `score` once you are in).

- **Add:** choose what the panel is for, give it a title if you like, then **+ New panel**.
- **Move and size:** drag a panel by its title bar; drag its bottom-right corner to resize. It stays where you left it.
- **Header buttons:** ✎ rename or manage it, ⏸ switch it off (switch it on again in Game, Panels), × remove it (you are asked first).
- **Typing:** clicking a panel leaves the keyboard with the command box, and Escape does not close panels. After you choose from
  a list, tick a box or add a name in a panel, the keyboard goes back to the command box.
- **When you leave the game** panels keep showing your last character, marked "not in game".

### A panel in its own window

⇱ moves a panel into its own browser window, which you can put anywhere, on another screen too. ⇲ in that window, or closing
the window, brings the panel back into the page.

- **Pop-up blockers:** if your browser blocks the window, the panel stays in the page and says so. Allow pop-ups for the page and
  choose **Try again**.
- **Typing:** the window only shows things. Typing in it does nothing in the game, so click back into the game first.
- **Closing or reloading the game** closes these windows. Afterwards the panels are in the page again; detach the ones you want.
  Each window opens where it was.

Panels are kept in this browser only. They are not sent anywhere and not synced between devices.

| Panel | For |
|---|---|
| Inventory | carried items and worn equipment |
| Abilities | skills, spells and songs, with costs |
| Critical buffs | the buffs you choose to watch, and which are missing |
| Negative effects | harmful effects on your character |

### Inventory

Shows what you carry and what you have on. The client learns both from the game's text:

- type `inventory` to list what you carry, and `eq` to list what you wear;
- after that, picking things up, using them, giving them away, wearing and removing keeps the lists current;
- **new** beside a worn item means it changed since your last `eq`;
- **May be out of date** means something happened that the panel could not be sure of, such as your death or several of
  something it had not listed. Type `inventory` again.

× beside an item hides it, in both lists, until you show it again from **Hidden**. Lists are kept for each character.

### Abilities

Shows your spells and skills with what they cost. The client learns them from the game's listings:

- type `spells` and `skills` to list them; a later listing replaces what that command listed before;
- **not learned** marks one you have not practised;
- **By type** shows spells, skills and songs; **By class group** shows the groups used by the class pages. Where an ability is
  in several groups the broadest is shown, and one in no group is under **Other**;
- **Layout** chooses, for each group, whether it shows and whether its mana cost shows, and moves it up or down;
- **Class resources** (also under Layout) keeps a place for Applause, Entropy, Grace, Malice, Reckoning, Temporal debt and
  Threads. Each says **not available yet**: the client cannot read them.

### Critical buffs

Pick the buffs you care about, from the effects you have now or by typing a name (the name as the affects list shows it; capitals
do not matter). Each one then shows the ticks it has left, **permanent** if it has no end, or **missing** when you do not have it.
× beside a name stops watching it. Each panel keeps its own list. When the connection closes, every effect is missing until the
game sends your effects again.

### Negative effects

Lists what is working against you, what it takes away and how long it has left. There is nothing to set up.

- **Always listed:** blindness, charm person, choke, curse, deafen, drown, entwine, plague, poison, silence, sleep, strangle,
  suffocate, weaken.
- **Also listed:** any other effect that lowers your hit roll, damage roll, strength, dexterity, intelligence, wisdom,
  constitution, hp, mana, moves or level, or raises your armor class or saves.
- **Never listed:** berserk, dragonskin setbonus, frenzy and "we come, we come": buffs that cost something.

## For developers

Paths are under `apps/game-client/src/`.

| Part | File |
|---|---|
| Who is playing | `features/character/characterStore.ts` |
| Panel types, titles, setting defaults | `features/gamePanels/panelTypes.ts` |
| Saved panels | `features/gamePanels/panelStore.ts` |
| Drawing the panels | `components/gamePanels/PanelHost.tsx`, `PanelFrame.tsx`, `PanelChrome.tsx` |
| A panel in its own window | `hooks/usePopoutWindow.ts`, `components/gamePanels/DetachedPanel.tsx` |
| Active effects | `features/affects/affectsStore.ts` |
| Critical buffs | `components/gamePanels/CriticalAffectsPanel.tsx`, `affectTime.ts` |
| Negative effects | `features/affects/harmfulAffects.ts`, `components/gamePanels/NegativeAffectsPanel.tsx` |
| Inventory panel | `components/gamePanels/InventoryPanel.tsx`; worn list in `features/equipment/worn.ts` |
| Carried items | `features/inventory/` (`inventoryCapture`, `inventoryListing`, `itemMessages`, `itemLine`, `inventoryStore`) |
| Per-character storage | `features/character/characterRecords.ts` |
| Spells and skills | `features/abilities/` (`abilityCapture`, `abilityListing`, `abilityStore`) |
| Abilities panel | `components/gamePanels/AbilityPanel.tsx`; `features/abilities/abilityGroups.ts`, `classResources.ts` |
| Listings from the game | `features/character/listingCapture.ts`, `features/terminal/blockReader.ts` |
| Game, Panels window | `components/gamePanels/PanelManager.tsx` |
| Styles | `styles/GamePanels.module.scss` |

- **Storage:** `shatteredArchive.panels.v1` holds `{ characters: { <connectionId>::<name>: PanelDefinition[] } }`; each panel's place is
  `shatteredArchive.panels.geometry.<panelId>`. `savePanels` is the only write path. It stores only settings that differ from
  `PANEL_DEFAULTS`, keeps fields and panel types it does not know, and re-reads before writing so another tab's characters survive.
- **A new panel type:** add it to `PANEL_TYPES`, its label, hint and defaults in `panelTypes.ts`, then a body component taking
  `PanelBodyProps` in `BODIES` in `PanelHost.tsx`.
- **Stacking and focus:** panels use `useWindowLayer({ escape: false })`, so Escape passes them by and they open below any open window.
  `keepGameFocus` and `returnGameFocus` in `components/gamePanels/panelFocus.ts` keep the keyboard with the command input.
- **Detached windows:** `usePopoutWindow` must be opened from a click. It writes a standards-mode page into the new window,
  mirrors the page's stylesheets and `<html>` attributes (so theme changes follow), and closes the window when either page is left
  or the panel is removed, switched off or belongs to a character no longer shown. Which panels are detached is not stored; each
  window's place is, under `shatteredArchive.panels.geometry.<panelId>.popout`.
  Code drawn in a panel body must use its element's `ownerDocument`, not `document`, and must set what it would otherwise inherit
  from the page's root (font, colour).
- **Effects:** `affectsStore` is the only listener for the effect events (`game:affects-trueup`, `-added`, `-removed`,
  `game:tick`); views read it with `useSyncExternalStore(subscribeAffects, getAffects)`, and `MainContainer` starts it so it
  counts with nothing showing. A negative duration is permanent and is not counted down; the list empties when the connection
  closes.
- **Carried items:** `shatteredArchive.inventory.v1` holds `{ characters: { <key>: { items, unconfirmed, listedAt } } }`. The text read,
  as the game-server logs show it:
  - the listing: `You are carrying:`, then items indented five spaces or prefixed `( N) `, flags in leading `(...)`;
    `     Nothing.` when empty; a blank line, another line or the prompt ends it. A pager prompt keeps it open unless a command
    is typed there.
  - added: `You get X.` / `You get N Xs from Y.`, `You buy (N) X for N silver.`, `<name> gives you X.`, stopping wearing;
  - removed: drop, give, put, sell, quaff, eat, recite, `Your X explodes into fragments.`, `... blazes bright and is gone.`,
    wearing and wielding;
  - not a change: coins, `You zap`, `You drink`.

  A message that cannot be applied (unknown or plural name, death) sets `unconfirmed` and leaves the counts. Drawing a card,
  emptying a bag, depositing and sacrificing are not read; the next `inventory` corrects them.
- **Abilities:** `shatteredArchive.abilities.v1` holds `{ characters: { <key>: { costed, uncosted, listedAt } } }`. A listing is
  `Level N:` blocks, two entries a line (`<name>  <cost> mana,  <percent>%`, no cost for skills, `n/a` when not learned), later
  lines indented, ended by a blank line or the prompt. A listing with costs replaces `costed`, one without replaces
  `uncosted`.
- **Ability groups:** types and groups come from the class ability catalog (`getClassCatalog`, fetched from
  `/api/web/maps/autoleveling/classes` and cached); without it abilities are still listed, typed by whether they have a cost,
  and every one is under **Other** by class group.
- **A new listing from the game:** give `createListingCapture` a `createBlockReader` and a save function, and start it from
  `MainContainer`.
- **Tests:** beside each file above, plus `pages/MainContainer.panels.test.tsx`. Browser check:
  `Shattered-AI/tools/browser-test/game-panels-check.mjs`.

## Flows

Equipment record:

```mermaid
flowchart LR
  A["login data"] --> B["character key from connectionId and name"]
  B --> C["equipment record keyed by character"]
  D["First login, no record yet"] --> E["copy the old record once"]
  E --> C
  F["eq output or wear message"] --> C
  C --> G["worn list keeps both rings, necks and wrists, each with a dirty mark"]
```

Effects:

```mermaid
flowchart LR
  A["GMCP affect messages and ticks"] --> B["app-lifetime affects store"]
  B --> C["Affects summary block"]
  B --> D["critical buffs panel"]
  B --> E["harmful rules"]
  E --> F["negative effects panel"]
  G["Connection closes"] --> H["store is cleared"]
  H --> B
```

A panel:

```mermaid
flowchart TD
  A["Game menu, Panels"] --> B["panel manager"]
  B -->|"add, edit, disable, remove"| C["stored panel list per character"]
  C --> D["panel in the page"]
  D -->|"Detach button"| E{"did the browser open a window"}
  E -->|"yes"| F["panel drawn in a separate window"]
  E -->|"no"| G["stays in the page and says why"]
  F -->|"window closed"| D
```

Carried items:

```mermaid
flowchart TD
  A["Game text"] --> B["line assembler"]
  B --> C{"kind of line"}
  C -->|"complete carried listing"| D["replace the list, all confirmed"]
  C -->|"item message"| E{"can it be applied"}
  E -->|"yes"| F["change the list"]
  E -->|"no"| H["keep the list and mark it unconfirmed"]
  C -->|"cut off, refused or not ours"| I["change nothing"]
  D --> G["inventory panel"]
  F --> G
  H --> G
```

Spells and skills:

```mermaid
flowchart LR
  A["spells or skills output"] --> B["listing capture"]
  B --> C["ability record per character"]
  D["Class ability catalog"] --> E["type and group by name"]
  C --> E
  E --> F["ability panel"]
```
