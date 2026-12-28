---
topic: "Markup injected into a React component (dangerouslySetInnerHTML) that renders again for other reasons"
prefix: MARKUP
applies-when: "dangerouslySetInnerHTML, injected svg or html markup, a drawing set as a string, a component that renders often, pan, zoom, drag, hover, selection marks set on injected elements"
---

### MARKUP-01 Injected markup is handed to React as a new object on every render
- Applies when: a component sets `dangerouslySetInnerHTML={{ __html: text }}` and renders again for reasons other than the markup (a pan or zoom pose, a drag, hover, a selection, a counter beside it).
- Edge case: React sets the markup again whenever it is given a new `{ __html }` object, even for an equal string. Every state update re-parses and lays out the whole drawing (a 352-room svg on every mouse move of a pan), and anything added to it by hand (selection marks, a drag outline) is lost.
- Required behaviour: one `{ __html }` object per distinct string (memoise it on the string), and keep what changes often (a CSS transform, a pose) on a wrapper element, not on the injected one.
- Verify: a test keeps a reference to the injected element, causes a render that does not change the string (a pan, a button press), and asserts it is the same element afterwards; it fails with the object built inline.
- Origin: 2026-12-25_map-editor-viewer-features-pan-zoom-find
