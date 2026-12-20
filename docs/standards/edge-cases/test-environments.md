---
topic: "Tests that drive a client (browser, emulator, device) against an environment: which servers it really talks to"
prefix: TESTENV
applies-when: "emulator test, device test, Playwright or Maestro run, a client with a production default address, sign-in or cloud sync during a test, test accounts, adb, expo run, EXPO_PUBLIC settings, dev stack versus production"
---

### TESTENV-01 A client under test defaults to production when its environment settings are missing
- Applies when: a script or tool drives a browser, emulator or device test of a client that has a production default address (sign-in, cloud sync, an API base), or builds that client for the test.
- Edge case: the client is built or started without the dev settings, so a sign-in or a save in the test reaches a production account, while the features that default to the dev machine (maps, catalogs) appear to work against the dev server and hide the mistake.
- Required behaviour: the tool sets every origin the client will use explicitly, prints them, and refuses any that is not loopback, the emulator's alias for the host, or a dev name, before the first sign-in or write; a missing setting is a refusal, never a fallback to the client's default; writes and resets run only in the same session as a passing check.
- Verify: a unit test that resolves the origins from an empty environment and expects a refusal, and one with look-alike hosts (a production name inside a dev name, userinfo before a production host); and the dev server's own log showing the run's sign-in request while nothing reached production.
- Origin: 2026-11-20_mobile-emulator-test-harness

### TESTENV-02 A real certificate, key or capture copied into a test fixture carries the machine's names
- Applies when: a test needs a certificate, a hosts entry, a captured response or any other file taken from the local dev stack or the developer's machine, and the fixture is committed.
- Edge case: the fixture is copied from the local stack and holds the Windows account name and host name (mkcert writes both into every certificate it issues), a LAN address, or a key.
- Required behaviour: fixtures are synthetic: a certificate fixture is generated with a neutral subject and no key is kept; a captured response is rebuilt with placeholders. A known-answer value (a pin, a hash) is computed independently of the code under test.
- Verify: a test that parses every certificate fixture and asserts its subject and issuer hold no `user@host` pattern, no machine or tool-generated name, and that the file holds no private key.
- Origin: 2026-11-20_mobile-emulator-test-harness

### TESTENV-03 The app's own pre-filled connection points at the real game
- Applies when: a device or browser check of a client connects to a game or other server whose host the user types or confirms inside the app.
- Edge case: the dialog is pre-filled with the production host, which no environment setting or preflight of configured origins covers, so one tap on Connect puts the test, and any automation under test, on the real game.
- Required behaviour: before Connect, the test replaces the host and port with the local ones and reads both fields back; it stops if they are not what it set. The game it connects to is local (a fake server that records what is sent, or the Simulacrum).
- Verify: the run's record shows the fields read back before connecting, and the local server's log shows the connection and every line the client sent.
- Origin: 2026-11-27_automation-emergency-stop

### TESTENV-04 The test device cannot show the state the check needs
- Applies when: a plan asks for a capture or check of a device state: the on-screen keyboard open, a notch, a fold, a hardware button, a permission prompt, an orientation.
- Edge case: the chosen emulator cannot produce it (one with a hardware keyboard never shows the on-screen keyboard to an app that hides it then), and this is found only mid-run, or a capture without the state is taken for one with it.
- Required behaviour: before planning or taking the check, confirm the device can produce the state; if it cannot, name a device that can, or record the check as not run with the reason and give it an owner. The device's configuration is not changed without the owner's word.
- Verify: the test record names the device and shows the state in the capture, or lists the check as not run and where it moved.
- Origin: 2026-11-27_automation-emergency-stop

### TESTENV-05 Request interception stalls the stylesheets of a window the page opens
- Applies when: a Playwright check blocks or rewrites requests (`context.route`) and the page under test opens windows and draws into them.
- Edge case: stylesheet links in the new window neither load nor fail, so the check shows an unstyled window that players never see.
- Required behaviour: block hosts at the browser (`--host-resolver-rules`) and report attempts with a `request` listener, not with interception.
- Verify: the computed style of an element in the second window equals the same element's in the opener.
- Origin: 2026-12-19_detachable-custom-game-panels
