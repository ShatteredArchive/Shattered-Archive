---
topic: "State kept from the game's text: what a character carries, knows or has, built from listings and event messages"
prefix: GAMETEXT
applies-when: "parsing game text into stored state, inventory, equipment, ability or skill listings, vault or shop contents, counters kept from messages, a tracker updated by You get/drop/give/quaff lines"
---

### GAMETEXT-01 State tracked from game messages drifts and is shown as certain
- Applies when: stored state is changed by event messages between the listings that state it in full.
- Edge case: a message is missed, worded differently, or names an item by another form (a plural, a shared short name), so the stored list no longer matches the game and the player trusts it.
- Required behaviour: anything changed from a message is marked unconfirmed until the game lists it again, the way the equipment hotbar's `dirty` mark works. A message that matches no entry, or more than one, never changes a quantity; it only marks the list unconfirmed.
- Verify: tests with an unknown item, an ambiguous name and a plural form: counts stay, the unconfirmed mark is set; a later full listing replaces the state and clears the mark.
- Origin: 2026-12-19_detachable-custom-game-panels

### GAMETEXT-02 A partial or refused listing overwrites good state
- Applies when: a full listing captured from game text replaces stored state.
- Edge case: the capture ends early (a pause prompt, a dropped connection, unrelated text in the middle), the game refuses (the character cannot see), or the listing belongs to someone else (a look or peek), and the stored state is replaced by a fragment or by nothing.
- Required behaviour: a listing replaces stored state only when its own header was seen and it ended at a prompt; a refused, cut-off or other person's listing changes nothing.
- Verify: a test per case asserting the stored state is unchanged, and one that a listing split across chunks is captured whole.
- Origin: 2026-12-19_detachable-custom-game-panels
