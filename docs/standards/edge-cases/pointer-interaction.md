---
topic: "Pointer interaction on a draggable, zoomable surface: pan, zoom, drag, click targets inside it"
prefix: POINTER
applies-when: "pan, zoom, drag, keyboard shortcut, arrow keys, pan versus arrange, drag to move, resize handle, pointer events, setPointerCapture, wheel, canvas or SVG viewer, map viewer, clickable elements inside a draggable surface, floating window, text selected while dragging, redraw of a panned or scrolled picture, filter, fog of war, peek"
---

### POINTER-01 Capturing the pointer on press makes the click go to the surface instead of the element that was clicked
- Applies when: a surface (map, canvas, image viewer, floating window body) both pans on drag and has clickable children (rooms, markers, links, buttons drawn inside it).
- Edge case: `setPointerCapture` is called in the pointer-down handler. In a real browser the click that ends a plain press is then retargeted to the capturing element, so `event.target.closest(...)` never finds the child that was clicked and every click on a child does nothing. jsdom has no pointer capture, so unit tests that fire clicks on the children pass.
- Required behaviour: the pointer is captured only once the press becomes a drag (past a small slop of a few pixels), and released only if it was captured. A plain press and release leaves the click on the element under the pointer. The click that ends a drag is swallowed once, and a new press clears that guard, so a drag that ended without a click cannot swallow the next real one.
- Verify: a unit test that the capture call is not made for a press under the slop and is made once for a drag, and one where a drag ends with no click followed by a plain click that is handled; plus a real-browser run (Playwright) that clicks a child of the surface after a drag and after a plain press and sees the child's action happen.
- Origin: 2026-11-05_copilot-ai-training-sibling-to-autopilot (the map window, Phase 28).

### POINTER-02 A drag delta is read inside a state updater that runs after the position has moved on
- Applies when: a pointer-move handler updates view state with a functional updater (`setPose((p) => pan(p, event.clientX - last.x, ...))`) and then stores the new last position.
- Edge case: the updater runs later, during render, after `last` was overwritten, so the delta is zero and the surface does not move at all (or moves one step behind).
- Required behaviour: the delta is computed into local constants before the last position is stored and before the updater is created; the updater closes over the constants.
- Verify: a test that drags by a known distance and asserts the exact resulting offset (not only that something changed).
- Origin: 2026-11-05_copilot-ai-training-sibling-to-autopilot (the map window, Phase 28).

### POINTER-03 The wheel handler cannot stop the page from scrolling
- Applies when: a surface zooms or scrolls with the mouse wheel inside a page that scrolls.
- Edge case: React's `onWheel` is registered as a passive listener, so `preventDefault()` does nothing (and warns): the wheel both zooms the surface and scrolls the page behind it.
- Required behaviour: the wheel listener is added with `addEventListener('wheel', handler, { passive: false })` on the surface and removed on unmount; it zooms around the pointer, so the point under the pointer stays under it. Overlay controls that sit outside the surface do not receive the wheel and need no handling.
- Verify: a test that dispatches a wheel event on the surface and asserts the zoom changed and the point under the pointer did not move; in a real browser, a wheel over the surface does not scroll the page.
- Origin: 2026-11-05_copilot-ai-training-sibling-to-autopilot (the map window, Phase 28).

### POINTER-04 Redrawing a panned picture from different content moves what the user was looking at
- Applies when: a picture the user can pan, zoom or scroll is redrawn from a different set of items while it stays open (fog of war, peek, a filter, a newly discovered item, a data refresh), and its origin or size is worked out from the items drawn.
- Edge case: the new picture has a different origin, so the same scroll position or transform shows a different place. The view jumps although the user did not move it, and what they were looking at can leave the screen. A check in which no item is visible before the change does not show it.
- Required behaviour: an item present in both pictures stays at the same screen point, at the same zoom. A picture that was empty before is placed as a new one is. A move the user asked for (reset view, follow, picking a result) still moves.
- Verify: a test that redraws with content that moves the origin and asserts the screen position of an item present in both is unchanged; a real-browser or emulator capture with some items already visible before the change and after it.
- Origin: 2026-11-18_world-map-extensions-round-2 (turning Peek on in a fogged map, in the game client and the phone app)

### POINTER-05 A drag that places something is accepted without checking the drop point
- Applies when: a drag moves or places an item on a grid or canvas (map, board, layout editor), with or without a snap.
- Edge case: the drop lands on an occupied cell, overlaps a neighbour, is out of bounds, or is the cell the item started in. The item silently stacks on another, disappears off the picture, or stages a change that moves nothing.
- Required behaviour: every drop is checked for occupied, overlapping, out-of-bounds and unchanged. A rejected drop puts the item back where it started and says why in words the user can see; an unchanged drop stages nothing.
- Verify: one test per rejection kind (occupied, overlap, bounds, same place) asserting the item's position afterwards, the visible reason, and that no change was staged; a real-browser run that drops onto a taken cell.
- Origin: 2026-12-24_mud-builder-add-room-on-map-drag-snap-and-back-button

### POINTER-06 Dragging on a surface selects the text of what is under the pointer
- Applies when: a surface drawn with text (map rooms and labels, board cards, canvas overlays, sortable lists) is dragged or panned with the pointer.
- Edge case: the browser treats the drag as a text selection, so the label of the dragged item (and its neighbours) turns blue while it moves and stays highlighted after the drop. jsdom has no selection UI, so unit tests never see it.
- Required behaviour: the draggable surface sets user-select none (the surface, not the whole page, so text elsewhere stays selectable), and still allows the keyboard and screen readers to reach the same items.
- Verify: a real-browser run that performs a drag on the surface and asserts the page selection is empty afterwards (getSelection toString), plus a look at a screenshot taken mid-drag.
- Origin: 2026-12-24_mud-builder-add-room-on-map-drag-snap-and-back-button (found at the Phase 10 UI check on the MUD Builder map).

### POINTER-07 A pannable surface where a drag on an item moves the item routes the gesture wrongly
- Applies when: a surface pans on drag and also lets items be dragged (arrange, place, reorder), in a mode that can be switched on and off.
- Edge case: every press starts a pan, so arranging never happens; or a press on an item that is not movable in the current mode starts a drag and the plain click that should select it is lost; or the pan and the item's drag both run for one gesture and the picture slides under the dragged item.
- Required behaviour: what a press will do is decided once, at press. A press on a movable item in a mode that allows it belongs to the item's drag; any other press belongs to the pan. One gesture never does both, a plain click still reaches the element under the pointer, and drop cells are counted at the current zoom and pan.
- Verify: a four-press matrix (empty sheet and item, mode on and off) asserting which one moved and that no change was staged by the other; a drop while zoomed and panned landing on the cell under the pointer; a real-browser drag of each.
- Origin: 2026-12-25_map-editor-viewer-features-pan-zoom-find

### POINTER-08 Shortcut keys on a surface fire while typing in a field or with a modifier held
- Applies when: a pannable or zoomable surface, or the window that holds it, handles keys (arrows, plus, minus, Home, PageUp, PageDown, Escape).
- Edge case: the handler sits on the window or on a container that also holds a text field, so arrow keys typed in a search box pan the picture and plus and minus never reach the field; or Ctrl plus (browser zoom) or Alt Left (back) is swallowed because `preventDefault` ran for every key.
- Required behaviour: surface keys act only when the focus is on the surface or its own controls, never while the target is an input, textarea, select or contenteditable element. A key with Ctrl, Alt or Meta is left to the browser, and `preventDefault` is called only for a key that was acted on.
- Verify: tests with the focus in an input and in a select and with each modifier asserting no action and no `preventDefault`, and one with the focus on the surface asserting both.
- Origin: 2026-12-25_map-editor-viewer-features-pan-zoom-find

### POINTER-09 A CSS-transformed pan and zoom stage keeps its first raster scale
- Applies when: a picture (svg, canvas, image) is panned or zoomed by a CSS transform on a stage element, so that a pan or zoom does not draw it again.
- Edge case: `will-change: transform` on the stage makes Chrome keep the layer at the scale it first drew it, so the picture zoomed in is that first bitmap enlarged and its text and lines go soft. Unit tests (jsdom has no raster) and a screenshot taken at the fitted scale never show it.
- Required behaviour: no `will-change: transform` on a stage whose scale changes; let the browser draw the picture again at the new scale. Check that a burst of wheel turns on the largest picture is still responsive without it.
- Verify: a real-browser shot taken after zooming in several steps (wheel and buttons), looked at for sharp text and lines, plus a timing of a burst of wheel and drag steps on the largest picture.
- Origin: 2026-12-25_map-editor-viewer-features-pan-zoom-find (found at the Phase 8 showcase shots: zoomed area finder and continent pictures).
