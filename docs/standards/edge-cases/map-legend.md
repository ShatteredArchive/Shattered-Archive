---
topic: "A map legend that lists only the keys for the marks in the picture"
prefix: LEGEND
applies-when: "map legend, key, what the marks mean, MapLegend, wm2-legend, SliceView legend, a mark added to the shared map renderer, data-marks, filtering a list of keys by what is drawn"
---

### LEGEND-01 A mark can be drawn that no key explains, or a key can name a mark nothing draws
- Applies when: a legend is filtered by the marks a picture holds, or a new mark is added to the renderer.
- Edge case: the renderer gains a mark with no id in the shared list, so every legend leaves it out and the reader meets an unexplained mark. Or a legend row names an id the renderer never writes, so the row can never show.
- Required behaviour: each mark has one id in one list; every legend row names ids from that list; a test fails when a mark is drawn without an id or a row names an id that is not in the list.
- Verify: a test that draws a picture holding every mark and asserts each id of the list is present in its mark attribute; a test per legend that asserts every row's ids are in the list.
- Origin: 2026-12-18_map-legend-shows-only-what-is-on-screen

### LEGEND-02 A legend follows the wrong picture, or ignores a mark a viewer adds after drawing
- Applies when: a legend changes with the picture, or a viewer draws extra marks (a route, a "you are here" dot, a selection ring) over the renderer's picture.
- Edge case: the keys are worked out once and stay after a floor, area, fog or theme change, so a key outlives its mark or a new mark has none. Or the marks a viewer adds are not in the picture's own list, so their keys never show.
- Required behaviour: the keys are worked out again from every picture that is shown, before it is painted or in the same update. A mark a viewer adds gets its key from that viewer's own state, and the key goes when the mark does.
- Verify: a test that redraws from a picture with a mark to one without and asserts the key is gone, and one that turns each viewer-added mark on and off and asserts its key follows.
- Origin: 2026-12-18_map-legend-shows-only-what-is-on-screen
