---
topic: Privacy notices, store privacy declarations, third-party SDK data collection, consent and age checks
prefix: PRIVACY
applies-when: privacy policy, data safety form, nutrition labels, privacy manifest, consent, analytics, crash reporting, advertising, permissions, third-party SDK, age gate, age signals, COPPA, GDPR, app store submission
---

### PRIVACY-01 Notices and store declarations drift from what the shipped build does
- Applies when: work adds, removes or changes a third-party SDK, a permission, stored or transmitted data, or a notice or store form.
- Edge case: the privacy page, the in-app text and the store forms keep describing an earlier build, or leave out what third-party SDKs collect, so the published statement is false.
- Required behaviour: one data inventory lists what is collected, why, where it goes and how long it is kept; every notice and store form agrees with it, and the same change updates all of them.
- Verify: a test that fails when the shipped SDK and permission lists differ from the inventory; each published page read against the inventory after deployment.
- Origin: 2026-11-28_mobile-repo-public-readiness

### PRIVACY-02 A dependency adds permissions to the built app that no source file shows
- Applies when: work adds or upgrades a native dependency, or declares permissions to a store.
- Edge case: manifest merging adds permissions such as the advertising ID that reviewers never see in the repository, and the store declaration is wrong.
- Required behaviour: the merged release manifest is the source of truth; unwanted permissions are removed explicitly and the rest are listed in the data inventory.
- Verify: build the release variant and compare the merged manifest's permissions with the inventory's list.
- Origin: 2026-11-28_mobile-repo-public-readiness

### PRIVACY-03 A native SDK collects before consent or the age check has run
- Applies when: work adds consent, an age gate or an opt-out for something a native SDK collects.
- Edge case: the SDK starts at process launch, before any JavaScript, so data leaves the device although the user has not agreed or must not be tracked.
- Required behaviour: automatic collection is disabled in the native configuration and enabled only by code after consent; withdrawing it stops collection.
- Verify: a fresh install with no consent, watched on the network or the SDK's debug log, sends nothing; the same after consent is withdrawn and the app restarted.
- Origin: 2026-11-28_mobile-repo-public-readiness
