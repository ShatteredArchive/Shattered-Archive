# Scope: Custom, detachable game panels in the web client

Item: item.md · Type: proposal · Scoped against: enhancement/routing-questing @ b37f9e59 (working tree had uncommitted changes) ·
Date: 2026-12-19
Data classification of this work: personal (rules: docs/standards/data-classification.md, DRAFT)

## What the work is

Players of the web client create their own panels (add, edit, disable, remove), each with a task: inventory and equipment, abilities,
critical buffs, or detrimental effects. A panel can float in the page or leave it for another monitor, and never blocks game input or
other windows. The inventory panel shows what is carried against what is worn and drops consumables as they are used.

## The finding that shapes the rest

The game's structured feed (GMCP) has seven message types: `login_data`, `char_data`, `room_data`, `tick`, `add_affect`,
`remove_affect`, `affect_data` (`apps/game-client/src/features/simulacrumAdmin/dslGmcpSchema.ts:71-158`, built from live traffic up to
2026-11-07).

| Panel | Where its data would come from today |
|---|---|
| Critical buffs, negative effects | GMCP affect messages: structured, already consumed by the client |
| Equipment (worn) | Game text: `eq` output and wear/remove messages, already parsed by the client |
| Inventory (carried) | Game text. Nothing general parses it |
| Abilities the character has | Game text. Nothing parses it. A class catalog lists what each class learns, not what this character has |
| Ability costs | Not in the client catalog or the Archive ability data. Game text is the only candidate seen, and its format is not confirmed |

## Affected areas

Paths are under `apps/game-client/src/` unless stated.

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| Panel definitions and management (add, edit, disable, remove) | The user's list of panels and the control that creates one | new | no panel registry or panel API found, including in `features/userScripts/` |
| App shell and menu | Where the add control lives and where panels mount; the game hooks are started here | change | `pages/MainContainer.tsx:283-303`, `components/MainMenuBar.tsx:95` |
| In-page window behaviour | Z-order, Escape, drag, resize | change | `hooks/useWindowLayer.ts:24-44`, `hooks/useFloatingPanel.ts:24-31` (keeps a panel inside the viewport), `hooks/useResizableModal.ts` |
| Detaching to another monitor | A panel outside the game's browser window | new | the one `window.open` found is the sign-in popup (`features/auth/gameSso.ts:71`); no `BroadcastChannel` or picture-in-picture use found |
| Equipment tracking | Worn side of the inventory panel | change | `features/equipment/equipment-types.ts:27-52`, `features/equipment/equipment-store.ts:338-389`, `hooks/useEquipmentCapture.ts:120`, `hooks/useEquipmentDeltas.ts:182-193` |
| Carried-item tracking | Contents, quantities, use of consumables, movement to and from worn | new | only potion gourds are tracked (`features/plugins/core-plugins/gourd.plugin.ts:8`) |
| Affects | Source for both affect panels | change | `hooks/useAffectsBlock.ts:72-158`, `components/AffectsBlock.tsx:61`, `features/affects/affectsStore.ts`, `features/userScripts/userScriptRuntime.ts:44-45` |
| Judging an effect as detrimental | Negative panel | new | one existing rule of thumb, stat modifiers only: sign of the modifier, inverted for armor class (`features/plugins/core-plugins/text-to-speech.plugin.ts:954-959`); stuns and charms carry no sign |
| Ability data | Names, type (skill/spell/song), level, groups per class | change | `features/autoleveling/autoleveling-content-types.ts:92-115`, `features/autoleveling/autoleveling-classes.ts:18` (`/api/web/maps/autoleveling/classes`, cached 7 days) |
| Saving panels and choices | Kept across reloads | new | existing equipment data is kept in localStorage and IndexedDB (`features/equipment/equipment-store.ts:14-24`) |
| Appearance | HUD themes and user CSS should reach panels, detached ones included | change | `pages/MainContainer.tsx:17-19`, `hooks/useMainContainer.ts:28` |
| Documentation | Player guide for panels | new | `docs/game/user-equipment.md` covers equipment; no guide found for panels |
| `DSL` repository (server) | Only if costs or a detrimental classification are to come from the ability catalog | change (conditional) | class catalog is served by the C# service (`features/autoleveling/autoleveling-classes.ts:7-9`) |

## Stakeholders

- **Players using the web client** (end users): new controls, new saved data, a player guide.
- **The owner:** decides the choices below, and supplies or approves real game captures for inventory, ability and item-use text.
- **Players with custom themes or user CSS:** panels should follow their styling.
- **Users of equipment tracking** (hotbar, equipment modal, and anything listening for its wear/wield/disarm events; those listeners
  were not traced): changes to the tracking reach them.
- **Mobile client:** not in this item; it may want the same later.
- **DSL repository:** only if catalog data has to be added.
- **Ops/deploy:** the web client is redeployed. No new service identified.

## Data touched

| Data | Class | Read/Write/Store/Send/Log | Change in handling |
|---|---|---|---|
| Worn equipment (item names) | Personal (gameplay data) | Read, Store | Already stored in the browser, per connection |
| Carried items and quantities | Personal | Read, Store | **New:** not stored as structured data today (potion gourds excepted) |
| Active affects | Personal | Read | Shown in more places; no change if not persisted |
| Character's abilities and costs | Personal | Read, Store | **New** |
| Panel list, layout, show/hide and "critical" choices | Personal (contains item and ability names) | Read, Write, Store | **New**, local to the browser (no sync, decision 5) |
| Character name (from `login_data`) | Personal | Read | **New use:** keys each character's panels and items |
| Class ability catalog | Public | Read | None |

## Inputs for sizing

Not sized: that is for a human.

- Repositories: 1 (`ShatteredArchive`); 2 if catalog data must come from `DSL`.
- Panel tasks named in the item: 4 (inventory with equipment, abilities, critical buffs, negative effects).
- Game-text sources needing new parsing: at least 3 (carried items, item gain/use/loss messages, ability listing with costs). None
  is parsed today (searches: `You are carrying|\binventory\b`, `parse(Skill|Spell|Abilit|Practice)` in `apps/game-client/src`).
- Real captures of those formats found this session: 0.
- Component files calling `useWindowLayer`: 23 (`git grep -lE "useWindowLayer\(" -- apps/game-client/src/components`, tests excluded).
- Non-test files referencing the affect events: 15. Non-test files referencing the equipment store: 7.
- New kinds of stored data: 4 (panel definitions and choices, carried items, abilities, costs).
- Existing test files: window behaviour 4, affects hook 1, GMCP 3, equipment parsing/store/hooks 0 dedicated (one test,
  `pages/MainContainer.themeDurability.test.tsx`, references them).
- Data migration: implied for existing equipment records, which are per server today and become per character (decision 2).
- Deploy artifacts: none identified.

## Dependencies and order

- Real captures of carried-item listings, item-use and item-movement messages, and skill/spell listings with costs, before their
  parsing can be written.
- The `eq` and delta parsing has no dedicated tests; changing it safely depends on having them.
- The completion gate applies to `apps/game-client/src/`: tests and fresh UI screenshots.
- Related backlog, not blockers:
  - `2026-11-27_class-mechanics-live-tracker` (proposed) also shows timed states and resources in the client, with per-item show/hide.
    Its HUD placement is undecided, so the two overlap in where and how things are shown.
  - `2026-11-26_class-buff-plugin-with-buff-commands` (proposed) defines per-class buff sets, a possible source of default "critical"
    lists.
  - `2026-12-15_manage-local-indexeddb-assets-ui` (active) covers browser-stored data.

## Risks and unknowns

- **Carried items cannot be known exactly from text.** Items change through looting, giving, selling, containers, theft, decay and
  other players. A list built from messages can drift until the game lists the inventory again. A wrong list could mislead a player
  about what they hold.
- **`dirty` does not cover the whole of equipment.** Only wielded, secondary, shield and sheathed carry the flag; changes to other
  slots update the `eq` snapshot with no mark (`hooks/useEquipmentDeltas.ts:182-193`).
- **Equipment is kept per server, not per character.** The game and the not-yet-connected state share one id
  (`pages/MainContainer.tsx:281-286`), so a player with several characters shares one record.
- **Keyboard focus in a detached window.** The game input handles its own keys (`components/CommandInput.tsx:147`). Clicking a
  separate window moves the keyboard to it, so typing there would not reach the game without extra work. Panels would not block the
  game, but they would take focus when clicked.
- **Browser limits** (general platform behaviour, not verified this session): pop-up blockers allow a new window only after a click,
  so detached panels may not reopen by themselves after a reload; a minimised or hidden game tab is throttled; an always-on-top
  picture-in-picture window is limited to some browsers and one per tab; phone browsers cannot do either.
- **Response headers:** one nginx profile allows popups (`deploy/nginx/includes/security-headers-ads.conf:133`). Which headers the
  production game client actually receives was not determined.
- **Escape** closes the top window, so an always-open panel would be closed by it unless treated differently.
- **Effects from items and creatures** may not appear in any class catalog, so a built-in detrimental list could miss them.
- **Ability text formats** (skills, spells, songs, other resources such as class mechanics or consumables) were not confirmed.
- **Narrow and compact layouts:** how panels behave there was not examined.
- No data moves up a class: panel data stays in the browser (decision 5). New Personal data is stored there (carried items,
  abilities, choices).

## Out of scope

Not asked for by the item: the mobile client, sharing panels between players, user-written panel types or a scripting API for panels,
automating actions (auto-rebuff, auto-wear), live values for the new class resources (stubs only, decision 7), and new server-side
storage.

## Decisions taken (the owner, 2026-12-19)

1. **First version:** all four panel tasks in this one item (inventory with equipment, abilities, critical buffs, negative effects).
2. **Ownership:** panels and their choices are kept per character. Consequence: carried items and equipment have to be told apart
   per character, which equipment data is not today, so existing equipment records need a migration or a fresh start.
3. **Display only:** panels never send commands.
4. **Negative effects are judged by built-in rules only**, with no per-user editing. In the owner's words: things that apply an affect
   that turns a normally good change for the character into a bad status, for example +AC (-AC is good), or cursed, poisoned or
   plagued. These usually carry stat debuffs or affect the ability to use skills or spells (for example blind, silence).

What decision 4 has to cover:

- Stat direction: a modifier in the bad direction for its location, with armor class inverted.
- Named conditions, including those with no stat modifier. `blindness`, `poison`, `curse`, `weaken` and `plague` were seen as
  `add_affect` names in game-server logs for 2026-10 to 2026-12. No name containing `silence` was seen there, so how silence
  reaches the client is unknown.

5. **No account sync.** Asked whether the setup stays in the browser or syncs, the owner answered "Keep it in modal on page only":
   panels are set up and kept in the page, in this browser.
6. **Detached panels are normal browser windows** for desktop browsers. They do not have to stay on top.
7. **New class resources are stubbed on the panels.** In the owner's words: "The new resources can be stubbed out to be included
   on the panels, but the alternative resources aren't actually available yet". No live values, and nothing parses them. The
   resource names are listed in `2026-11-27_class-mechanics-live-tracker`; its timed states and marks on foes stay with that item.

## Decisions for the human (open)

None.
