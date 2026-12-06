---
topic: "React component tests under jest and jsdom: asserting state and reaching stubs"
prefix: RTEST
applies-when: "React component test, Testing Library, jest.mock stub, shared test harness, CSS module class names under jest, open or selected state, menu test, modal test, a test that clicks an item and checks what it opened"
---

### RTEST-01 An open or selected state is asserted through a CSS-module class name, which jest maps to an empty object
- Applies when: a component test checks an open, active or selected state that the component expresses only through a CSS-module class (`styles.menuOpen`).
- Edge case: the jest config maps every `.css` and `.scss` import to `jest.style-mock.js`, which exports `{}`, so every class is `undefined`. A menu that is always in the DOM and shown only by a class looks identical open and closed, and an assertion on the class name passes or fails for no reason.
- Required behaviour: assert the state through something the component renders (an attribute, text, a role), or give that one test file an identity style mock (every class name returns its own key) and prove the check is real by removing the class from the production code and seeing the test fail.
- Verify: the named mutation (the open class dropped from the component) fails the test; a test that still passes with the class removed is not asserting the state.
- Origin: 2026-11-07_mainmenubar-maincontainer-untested-handlers

### RTEST-02 A shared test stub builds its spies inside the mock factory, so no test can reach them
- Applies when: a harness or test file stubs a hook or module with `jest.mock` and the factory returns `jest.fn()` values (open handlers, setters, callbacks) that a test would need to assert on.
- Edge case: the factory runs again for every render and creates new spies each time, so the test holds no handle to any of them. The only assertion left is that some text exists ("still opens Autopilot" checks that the menu item is present), and a handler that is no longer wired passes.
- Required behaviour: the harness exports one mutable handle object (as `mockConn` already does), the factory returns its stable spies and current flags, and the tests reset it in `beforeEach`. A handler test asserts that the handle's spy was called, and a flag it flips (a modal open state) changes what renders.
- Verify: unwire the handler in the production code (pass a no-op) and the test fails; a test that only asserts text presence is not enough.
- Origin: 2026-11-07_mainmenubar-maincontainer-untested-handlers
