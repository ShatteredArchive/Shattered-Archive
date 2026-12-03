# Tech plan: Make the mobile app repository public, and bring both repositories' GitHub settings to best practice

Item: item.md · Scope: scope.md · Compliance: compliance-review.md · Planned against: ShatteredArchive `release/dev` @
a2d812d, mobile `main` @ 206e63f · Date: 2026-11-28
Standards: `docs/standards/` typescript, javascript, kotlin, swift  ·  Data classification: restricted
Edge-case catalog: repo-governance, privacy-compliance, optional-services, expo-native-upgrade, test-environments,
game-data-privacy, persisted-settings-and-defaults, mobile-screen-insets, local-only-features, work-item-folders  ·
Classifiers added (user-approved): GOV-01..04, PRIVACY-01..03, OPTSVC-02

"Mobile" below means `C:\Projects\shatteredarchive-mobile`. "Baseline" means `C:\Projects\ShatteredArchive`.

## Goal

A new public repository holds a clean snapshot of the mobile app that an outsider can build without any private file and
that reaches no hosted service unless told to; both repositories enforce the same branch, approval, license and
contribution model, shown by reading it back from GitHub; and the app's notices, consent and age handling match what it
does.

## Out of scope

- Making either project open source, or changing commercial terms or the royalty rate.
- Publishing `prototype/` or the old mobile history.
- Adding Firebase to iOS. iOS already leaves it out.
- Performing a store submission. App attestation on the hosted service (separate DSL item).
- The Windows store app: to be planned after this work. The data inventory and notices are written so it can be added
  under the same `.dev` notice.
- Other repositories, except `DSL` for the privacy page and any account deletion page.

## Rules for this work

- **Commits, merges and visibility are the owner's.** Boxes marked `(owner)` are done by the owner.
- **Every GitHub write is confirmed first.** The exact command and its effect are shown before it runs.
- **Security findings stay private** until fixed: they go in `<item>/private/`, which is git-ignored.
- No secret, address, account or character name appears in any committed document.

## Workflows (before and after)

### W1 — How a change reaches production        changed by: Phases 4, 5, 12

Before (baseline: `.github/workflows/ci-test-coverage.yml:5`, `.github/workflows/cut-release.yml:7-9`, ruleset `releases`)

```mermaid
flowchart LR
  A["anyone opens a pull request"] --> D["release/dev (squash, team approval)"]
  D --> M["release/main (no CI trigger, no release tag)"]
  D -.-> S["release/staging (does not exist)"]
```

After

```mermaid
flowchart LR
  X["outside fork"] -->|"NEW handover to a contributor"| F["feature branch"]
  C["Contributor"] --> F
  F -->|"NEW squash, code-reviewers approval, checks"| P["NEW pre-release/dev (default)"]
  P -->|"CHANGED merge commit, Admin approves and merges"| D["release/dev"]
  D -->|"CHANGED merge commit, Admin"| S["NEW release/staging"]
  S -->|"CHANGED merge commit, Admin"| M["release/main"]
```

### W2 — Android build and Firebase        changed by: Phase 6

Before (`dsl-client/android/app/build.gradle:4-7`)

```mermaid
flowchart TD
  B["Android build"] --> A["apply google-services, Crashlytics, Performance"]
  A --> Q{"google-services.json present?"}
  Q -->|"no"| E["build fails"]
  Q -->|"yes"| O["app with Firebase"]
```

After

```mermaid
flowchart TD
  B["Android build"] --> Q{"CHANGED google-services.json present?"}
  Q -->|"yes"| O["app with Firebase, as today"]
  Q -->|"no"| N["NEW no Gradle plugins, no native Firebase modules, JS stubs"]
  N --> U["NEW build log and Settings About say Firebase is off"]
```

### W3 — Publishing the mobile code        changed by: Phases 11, 12

Before: no publishing workflow; the one repository is private.

After

```mermaid
flowchart TD
  R["approved commit on the private repository"] --> E["NEW export of tracked files minus the exclusion list"]
  E --> S["NEW secret scan and clean-clone build"]
  S --> N["NEW repository with one commit, still private"]
  N --> G["NEW rulesets, teams, security settings"]
  G --> P["NEW owner makes it public"]
```

### W4 — App start: age, consent and collection        changed by: Phases 7, 9

Before (`dsl-client/app/_layout.tsx:24,67,90`)

```mermaid
flowchart TD
  S["app starts"] --> C["Firebase collects automatically"]
  S --> P["push registration when signed in"]
  S --> U["app is usable"]
```

After

```mermaid
flowchart TD
  S["app starts"] --> A{"NEW store age signal?"}
  A -->|"minor or supervised"| B["NEW blocked, nothing collected"]
  A -->|"none"| Q{"NEW already confirmed adult?"}
  Q -->|"no"| K["NEW ask once, declining blocks"]
  A -->|"adult"| C{"NEW consent given?"}
  Q -->|"yes"| C
  K -->|"confirms"| C
  C -->|"never asked"| R["NEW consent prompt"]
  C -->|"yes"| F["CHANGED collection on"]
  C -->|"no"| N["NEW collection stays off"]
  R --> F
  R --> N
```

### W5 — Which service the app talks to        changed by: Phase 8

Before (`dsl-client/features/auth/site-api.ts:14,40`)

```mermaid
flowchart LR
  B["build"] --> Q{"address set?"}
  Q -->|"yes"| C["that address"]
  Q -->|"no"| H["shatteredarchive.com"]
```

After

```mermaid
flowchart LR
  B["build"] --> Q{"variable set?"}
  Q -->|"yes"| C["that address"]
  Q -->|"no"| L["NEW loopback, features say not configured"]
  B --> P["NEW publish refuses unset or local addresses"]
```

## Standards applied

- Kotlin and Swift (`docs/standards/kotlin.md`, `swift.md`): the `modules/age-signals/` module.
- C# repository view text only (`Privacy.cshtml`); no C# logic is planned.
- TypeScript (mobile section of `docs/standards/typescript.md`): kebab-case modules in `features/<area>/`, tests in
  `__tests__/*-test.ts(x)`, no new `any`, assert concrete behaviour.
- JavaScript (`docs/standards/javascript.md`): CommonJS for config plugins, Metro and scripts; each changed config plugin
  keeps a unit test including "a second run changes nothing"; `expo prebuild --clean` in a scratch copy; scripts and build
  config are verified by running them.
- Gradle text is produced by the config plugin; the committed file must equal what the plugin produces.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| both `LICENSE` | 2, 19, 51 | `Version 1.1`, `Fork the repository and submit pull requests`, `“Software” means` | Version 1.2: contribution route; mobile apps named | 3 |
| both `LICENSING.md` | 20-36, 55-63 | `What Is the`, `Submitting pull requests` | Same changes in plain words | 3 |
| both `CLA.md` | new | | Contributor agreement | 3 |
| `CONTRIBUTING.md` | 29-55, 57-74, 165-181 | `Branching and Release Model`, `Pull Request Review Process`, `Licensing of Contributions` | New flow, handover, agreement | 3, 4 |
| `.github/PULL_REQUEST_TEMPLATE.md` | 53 | `targets \`release/dev\`` | Target `pre-release/dev`; agreement recorded | 3, 4 |
| `.github/workflows/ci-test-coverage.yml` | 5, 7 | `branches: [ release/dev` | `pre-release/dev`, `release/dev`, `release/staging`, `release/main` | 4 |
| `.github/workflows/cut-release.yml` | 7-9, 92 | `- release/production`, `!= "production"` | `release/main`; only `main` is not a prerelease | 4 |
| `SECURITY.md` | 44-46 | `release/dev` list | `release/main` | 4 |
| `.github/copilot-instructions.md` | 27-37 | `Branching and PR flow` | New flow and merge methods | 4 |
| `.claude/skills/pr-package/SKILL.md` | 44, 46, 64, 84 | `base branch \`release/dev\`` | Base `pre-release/dev` | 4 |
| `.claude/skills/pr-review/SKILL.md` | 16 | `base \`origin/release/dev\`` | Base `pre-release/dev` | 4 |
| `README.md` | 229-259 | `CONRIBUTING.md` (254) | Fix the broken link; contribution route; license 1.2 | 4 |
| `.github/CODEOWNERS` | all | `* @` | Match the teams confirmed in Phase 1 | 4 |
| `docs/github/governance.md` | new | | Developer doc: branches, rules, teams, how to apply and check | 4 |
| `docs/github/rulesets/{pre-release,release,release-merge-gate}.json` | new | | Settings as files | 4 |
| mobile `dsl-client/android/app/build.gradle` | 4-7 | `apply plugin: "com.google.gms.google-services"` | Apply only when the file exists | 6 |
| mobile `dsl-client/plugins/withAndroidGradleCustomizations.js` | 44-48, 170-177 | `FIREBASE_APPLY_PLUGINS`, `addFirebaseApplyPlugins` | Emit the guarded block | 6 |
| mobile `dsl-client/plugins/__tests__/withAndroidGradleCustomizations-test.js` | 121-130 | `applies the Firebase plugins after` | Assert the guard | 6 |
| mobile `dsl-client/config/firebase-config.js` | new | | One test of "is Firebase configured" | 6 |
| mobile `dsl-client/react-native.config.js` | 4 | `const firebase =` | `android: null` when not configured | 6 |
| mobile `dsl-client/metro.config.js` | 45 | `resolveRequest = (context` | Android without config resolves the `.ios` stubs | 6 |
| mobile `dsl-client/features/firebase/firebase-status{,.ios}.ts` | new | | `firebaseAvailable` true / false | 6 |
| mobile `dsl-client/features/diagnostics/build-info.ts` | 67, 96-109 | `interface BuildInfo`, `buildInfoRows` | `Firebase` row | 6 |
| mobile `dsl-client/features/diagnostics/build-info-native.ts` | 78 | `return {` | Fill the new field | 6 |
| mobile `dsl-client/app/(tabs)/settings.tsx` | 618 | `__DEV__ &&` | Hide the test-crash card when Firebase is off | 6 |
| mobile `scripts/build-android.js` | 39 | `const variant =` | Print whether Firebase is on | 6 |
| mobile `docs/firebase.md`, `docs/development.md`, `CLAUDE.md` | new, 99-195 | `Project Setup`, `Building the App` | Build with and without Firebase | 6 |
| mobile `scripts/generate-third-party-notices.js`, `THIRD_PARTY_NOTICES.md` | new | | Notices from the dependency list | 10 |
| mobile `DISCLAIMER.md`, `PRIVACY.md`, `SECURITY.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SUPPORT.md` | new | | Community and policy files | 11 |
| mobile `.github/{CODEOWNERS,dependabot.yml,PULL_REQUEST_TEMPLATE.md,ISSUE_TEMPLATE/*}` | new | | Match the baseline | 11 |
| mobile `.github/workflows/{ci,cut-release}.yml` | new | | Tests, type check, lint, Android build without Firebase; release tags | 11 |
| mobile `README.md` | all | `# Pre-Req` | Rewrite: what it is, license, build, contribute | 11 |
| `<item>/snapshot-exclusions.txt` | new | | Paths left out of the snapshot | 11 |
| mobile `docs/privacy/data-inventory.md`, `docs/appstore/release-prep.md` | new | | Inventory and Apple drafts | 2 |
| mobile `docs/playstore/release-prep.md` | 38-91 | `Store listing`, `Data safety`, `Target audience` | Answers from the inventory | 2 |
| DSL `Server/Server.Web.Public/Views/Home/Privacy.cshtml` | 70-130 | `Data Collection` | C# service only; link to `.dev` for the app | 2 |
| `deploy/privacy.html` | 445-556, 695, 734, 749 | `The Shattered Archive mobile app` | Match the inventory | 2, 7, 9 |
| `PRIVACY.md` | 12-23 | `Scope` | Check the split is stated | 2 |
| mobile `dsl-client/firebase.json` | new | | Automatic collection off | 7 |
| mobile `dsl-client/features/privacy/{consent-storage,apply-consent}.ts` | new | | Consent | 7 |
| mobile `dsl-client/app/_layout.tsx` | 24, 52-90 | `recordError`, `AnalyticsScreenTracker` | Consent and age gates | 7, 9 |
| mobile `dsl-client/app/(tabs)/settings.tsx` | 561-615 | `Timing Diagnostics`, `About` | Privacy section; service address | 7, 8 |
| mobile `dsl-client/plugins/withAndroidManifestEntries.js`, `android/app/src/main/AndroidManifest.xml` | 9 | `SYSTEM_ALERT_WINDOW` | Remove permissions | 7 |
| mobile `dsl-client/ios/ShatteredArchive/PrivacyInfo.xcprivacy` | whole | `NSPrivacyCollectedDataTypes` | List data types | 7 |
| mobile `scripts/check-merged-permissions.js` | new | | Release manifest check | 7 |
| mobile `dsl-client/features/config/service-origins.ts` | new | | One source of addresses | 8 |
| mobile `dsl-client/features/auth/site-api.ts` | 14, 40 | `DEFAULT_SITE_ORIGIN`, `SITE_ORIGIN` | Loopback default | 8 |
| mobile `dsl-client/features/world-map/api.ts`, `features/walkable-areas/api.ts` | 16, 5 | `API_BASE` | Use the module | 8 |
| mobile `dsl-client/features/autoleveling/autoleveling-content-api.ts`, `app/(tabs)/reference.tsx` | 66, 10 | `10.0.2.2:5000`, `shatteredarchive.com` | Use the module | 8 |
| mobile `scripts/publish-client-archive.js` | to be read in 8.4 | | Refuse unset or local addresses | 8 |
| mobile `docs/self-hosting.md`, `docs/features/{privacy,age}.md` | new | | Developer and user docs | 7, 8, 9 |
| mobile `dsl-client/features/age/age-policy.ts`, `dsl-client/modules/age-signals/` | new | | Age policy and store signals | 9 |

Doc-impact pre-check on the baseline files listed one doc hit (`README.md` names `LICENSE`, covered above) and index gaps
for `./` and `.github/` (box 4.8).

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| G1 | GOV-01 | `release/main` requires `Test + Coverage`; CI never runs there | Every protected branch is in the CI filter; check names match | 4.1, 5.8, 12.6 |
| G2 | GOV-02 | Merge-commit promotion into `release/*` | Strict status checks and linear history off on `release/*` | 4.7, 5.8 |
| G3 | GOV-03 | New repository from the private one | Export tracked files only; back up ignored local files | 11.7, 12.1 |
| G4 | GOV-04 | Admin or code-reviewers team has one usable approver | At least two, or the owner chooses the rule | 1.5 |
| O1 | OPTSVC-01 | Build with no `google-services.json` | Builds, runs, says what is off, sends nothing to Firebase | 6.9, 6.10 |
| X1 | EXPO-01 | Committed `android/` edited; prebuild regenerates it | Plugin produces the same text; local files restored | 6.2, 6.8 |
| T1 | TESTENV-01 | Emulator run of a build that defaults to production | `session.mjs` preflight; dev origins only | 6.10 |
| P1 | PRIVNAME-01 | Screenshots and fixtures become public | No real character name or account in any | 10.6 |
| L1 | LOCAL-05 | Developer-machine addresses in docs, code or tests | Replaced by placeholders or documented as generic | 10.3 |
| W1e | WORKITEM-02 | Plan closed with owner steps not run | Unticked boxes carry a disposition | Plan sign-off |
| E1 | - | Autolinking output is cached; the config file is added or removed | The next build reflects it, with no manual cleaning | 6.9 |
| E2 | - | Some file imports `@react-native-firebase/*` outside the stubbed modules | Impossible without failing a test | 6.7 |
| E3 | - | `release/main` has 1 commit that `release/dev` lacks | Merged back before the first promotion | 5.2 |
| E4 | - | A ruleset bypass skips every rule in that ruleset | Merge restriction sits in its own ruleset | 4.7, 5.8 |
| E5 | - | `delete_branch_on_merge` would delete `pre-release/dev` | Deletion rule covers it | 5.8 |
| E6 | - | Creation rules block making the new branches | Create branches before applying rulesets | 5.3 |
| E7 | - | Outside code reaches CI through a contributor's branch | Handler reviews first, workflow and build files above all; read-only default token; no secrets | 3.4, 5.6 |
| E8 | - | Open pull requests still target `release/dev` | Retargeted to `pre-release/dev` | 5.9 |
| E9 | - | "Collaborators only" counts every write-access holder | Write access only for intended teams; triage cannot open pull requests | 5.4 |
| E10 | - | Findings written into a public repository | Private folder, proven ignored | 1.2 |
| E11 | - | `gradlew` loses its executable bit when committed from Windows | Mode is 100755 in the new repository | 12.2 |
| E12 | - | License files drift between the repositories | Byte-identical apart from line endings | 3.7, 13.2 |
| E13 | - | Snapshot commit publishes a private address | Committed with the GitHub no-reply address | 12.2 |
| E14 | - | Docs and tools name the old repository | Searched and updated | 12.7 |
| E15 | - | A live secret is found in the tree or history | Rotated, not only removed | 10.1 |
| PV1 | PRIVACY-01 | Notices and store drafts describe the app | Agree with one inventory; a test guards the lists | 2.2, 2.3, 7.8, 7.10 |
| PV2 | PRIVACY-02 | Firebase merges advertising permissions | Removed; release manifest checked | 7.6, 7.8, 11.3 |
| PV3 | PRIVACY-03 | Native SDKs start before JavaScript | Auto collection off natively | 7.1, 7.9 |
| S1 | OPTSVC-02 | Service address from a build variable | Bundle rebuilt; publish refuses unset or local | 8.4, 8.7 |
| SG1 | SETTINGS-06 | Consent never asked against declined | Distinct; only "never asked" prompts | 7.2, 7.8 |
| IN1 | INSET-01 | New prompt, gate and settings screens | Buttons inside the safe area | 7.9, 9.7 |
| C1 | - | Crash recorded before consent is sent later | Unsent reports deleted before enabling | 7.2, 7.8 |
| C2 | - | Consent storage cannot be read | Treated as not agreed | 7.2, 7.8 |
| A1 | - | No age signal, API error or offline | Ask for confirmation; never treat a known minor as unknown | 9.5, 9.6 |
| A2 | - | The signal changes between launches | Checked every launch, never cached | 9.3, 9.6 |
| A3 | - | Blocked after consent and sign-in already existed | Collection off, consent cleared, push unregistered | 9.4, 9.6 |

Classifiers not applicable: EXPO-02 (no library upgrade); EXPO-03 (no new npm package; if the age library needs one, it
is checked against the release age first); EXPO-04 (no tab route added); EXPO-05 (no React upgrade); EXPO-06 (no
stored-data update test); TESTENV-02 (fixtures are synthetic); LOCAL-01..04 (no local-only feature or workspace project);
WORKITEM-01 (no plan folder or file is moved); SETTINGS-01..05 and -07 (consent is a new single value with no defaults to
merge, no second write route and no migration); theming (one dark style, new screens reuse the settings card styles);
push-notifications (no send behaviour changes).

## Verification toolbox

```
# mobile
pnpm --dir C:/Projects/shatteredarchive-mobile/dsl-client install --frozen-lockfile
pnpm --dir C:/Projects/shatteredarchive-mobile/dsl-client test --runInBand
pnpm --dir C:/Projects/shatteredarchive-mobile/dsl-client test --runInBand --coverage --collectCoverageFrom=<changed files>
pnpm --dir C:/Projects/shatteredarchive-mobile/dsl-client exec tsc --noEmit
pnpm --dir C:/Projects/shatteredarchive-mobile/dsl-client lint
C:/Projects/shatteredarchive-mobile/dsl-client/android/gradlew.bat -p C:/Projects/shatteredarchive-mobile/dsl-client/android assembleDebug
pnpm --dir C:/Projects/shatteredarchive-mobile/dsl-client licenses list --prod --json
pnpm --dir C:/Projects/shatteredarchive-mobile/dsl-client audit --prod
# emulator: read docs/claude/emulator-testing.md first
node C:/Projects/Shattered-AI/tools/mobile-test/session.mjs up --planned-phase   (then signin, down --reset)
# baseline
node C:/Projects/ShatteredArchive/scripts/check-jest-workers.mjs
node C:/Projects/ShatteredArchive/scripts/check-doc-impact.mjs C:/Projects/ShatteredArchive/.ai-plans/active/2026-11-28_mobile-repo-public-readiness
node C:/Projects/Shattered-AI/tools/gates/run.mjs --repo <repo> --all
# GitHub, read
gh api repos/<owner>/<repo>
gh api repos/<owner>/<repo>/rulesets            (then /rulesets/<id>)
gh api repos/<owner>/<repo>/rules/branches/<branch>
gh api repos/<owner>/<repo>/teams
```

Baseline phases change no source code, so their gate is: workflows and docs consistent, the pull request's checks green,
doc-impact resolved. Mobile phases run the full mobile test, type check and lint.

## Phases

### [ ] Phase 1 — Access and inventory

Goal: the real current settings of both repositories and the organization are known, and nothing has been changed.
Depends on: nothing
Workflow: none

Work
- [ ] 1.1 (owner) Install the GitHub CLI and run `gh auth login` with repository, organization read and project scopes.
- [ ] 1.2 Create `<item>/private/.gitignore` containing `*`; prove with `git check-ignore` that a file there is ignored. (E10)
- [ ] 1.3 Save to `<item>/private/`: both repositories' settings, rulesets with bypass actors, teams and roles, security
      features, Actions permissions; organization base permission, two-factor requirement, plan; project access.
- [ ] 1.4 Record the non-sensitive summary in `test-results.md`.
- [ ] 1.5 Find the Admin, Contributor, triage and `code-reviewers` teams and count who can approve. A missing team, or a
      required team with fewer than two usable approvers, goes to the owner (AskUserQuestion). Record the answers as
      amendments. (G4)
- [ ] 1.6 Mobile: list open pull requests, issues, dependency alerts and branches. Run test, type check and lint on `main`
      as it stands and record the results as the starting point.
- [ ] 1.7 Docs and indexes: None - read-only phase.

Sign-off
- [ ] 1.S Exit gate: inventory recorded in test-results.md with the date; no setting or tracked file changed apart from the
      item folder

State on exit: facts known; nothing changed.

### [ ] Phase 2 — Privacy notices, data inventory and store declarations

Goal: one inventory says what the app does with data, every published notice agrees with it, and the store answers are
drafted from it.
Depends on: nothing; it does not need the GitHub CLI and may run before Phase 1. It concerns the build already offered
for download, so it goes before the license and branch work.
Workflow: none

Work
- [ ] 2.1 (owner decides) The retention period for each kind of server-side data. Record as amendments. Already decided
      (2026-11-28): `shatteredarchive.com` governs the C# web application; `shatteredarchive.dev` governs the TypeScript
      projects (everything under `apps/`), the mobile app and, later, the Windows store app. The notices name the data
      controller as "ShatteredArchive" for now; the lawyer review (2.8) says whether that name is enough.
- [ ] 2.2 New mobile `docs/privacy/data-inventory.md`: each kind of data, purpose, destination, retention, deletion route;
      the SDKs and the permissions of the merged release manifest. It describes the build as it is now. Establish where
      mobile accounts live and whether sign-up and deletion exist. (PV1, PV2)
- [ ] 2.3 DSL `Server/Server.Web.Public/Views/Home/Privacy.cshtml` covers the C# web application only: replace its mobile
      app sections with a link to `https://shatteredarchive.dev/privacy`, and describe what its API receives and keeps from
      any client, the app included (account, synced content, push token and device id, map visits, retention, deletion).
      Run `Server/deploy-local.ps1`, check the local page; the owner deploys production. (PV1)
- [ ] 2.4 `deploy/privacy.html` (the app's governing notice): add microphone and speech, deletion, children and age. Its
      advertising, AdMob and web analytics text belongs to `2026-11-28_remove-google-ads`; leave it to that item. Check
      its sign-in and retention statements against 2.2. It keeps pointing to the `.com` notice for data the C# service
      holds. `PRIVACY.md`: check it states the same split.
- [ ] 2.5 Terms: the user must be an adult where they live. New short terms text on `shatteredarchive.dev`, linked from its
      notice.
- [ ] 2.6 Store drafts: rewrite the Data safety, content rating, target audience and privacy URL
      (`https://shatteredarchive.dev/privacy`) parts of `docs/playstore/release-prep.md`; new `docs/appstore/release-prep.md` (privacy labels, age rating questionnaire, age
      range API, account deletion, whether game chat counts as user-generated content).
- [ ] 2.7 (owner) Register for Android developer verification, which covers website downloads where enforced.
- [ ] 2.8 (owner) Lawyer review of the notices and terms; whether an EU or UK representative is needed; accept Google's
      data processing terms for Firebase.
- [ ] 2.9 Check every item `compliance-review.md` marks unconfirmed or not researched against primary sources and update it.
- [ ] 2.10 Docs and indexes: indexes of `docs/privacy/`, `docs/playstore/`, `docs/appstore/`. End-user: the notices.

Sign-off
- [ ] 2.S Exit gate: local page matches the inventory; each claim in the three notices traced to an inventory line;
      doc-impact resolved; recorded in test-results.md

State on exit: notices describe the current build. The app's behaviour is unchanged until Phases 7 to 9.

### [ ] Phase 3 — License 1.2 and contributor agreement

Goal: both repositories carry the same license text that matches the contribution route, and an agreement that lets the
licensor offer contributions commercially.
Depends on: Phase 1
Workflow: none

Work
- [ ] 3.1 `LICENSE:2,19,51`: version 1.2; replace "submit pull requests" with "fork the repository and propose changes by
      the process in CONTRIBUTING.md"; name the mobile applications in the definition of Software.
- [ ] 3.2 `LICENSING.md`: the same in plain words, in the definition list and the free-use list.
- [ ] 3.3 New `CLA.md`, rights holder ShatteredArchive.com: the contributor keeps copyright; grants a perpetual,
      worldwide, non-exclusive, royalty-free copyright and patent license with the right to sublicense, including under the
      commercial license; states they have the right to grant it.
- [ ] 3.4 `CONTRIBUTING.md`: outside handover (fork, then hand the change to a contributor), handler duties (review before
      pushing, above all workflow, build and script changes; confirm every author's agreement; keep authorship in the
      commit), and the recorded sign-off. The signed records are kept by the owner, never in a repository. (E7)
- [ ] 3.5 `.github/PULL_REQUEST_TEMPLATE.md`: box "every author has a recorded contributor agreement".
- [ ] 3.6 (owner) Lawyer review of `LICENSE`, `LICENSING.md` and `CLA.md`; confirm that "ShatteredArchive.com" can hold
      rights; obtain agreement from past authors.
- [ ] 3.7 Copy `LICENSE`, `LICENSING.md`, `CLA.md` to mobile; `diff` ignoring line endings shows no difference. (E12)
- [ ] 3.8 Docs and indexes: root `.ai-context` / `.annotated` entries in both repositories where meaning changed.

Sign-off
- [ ] 3.S Exit gate: files identical across repositories; doc-impact resolved; recorded in test-results.md

State on exit: text ready. Publication (Phase 12) stays blocked until 3.6 is ticked.

### [ ] Phase 4 — Baseline: the new branch model in files

Goal: the baseline's workflows, documents and ruleset files describe the new model.
Depends on: Phase 1
Workflow: W1

Work
- [ ] 4.1 `ci-test-coverage.yml:5,7`: `[ pre-release/dev, release/dev, release/staging, release/main ]`. (G1)
- [ ] 4.2 `cut-release.yml:7-9,92`: `release/main` replaces `release/production`; prerelease unless the environment is
      `main`; no release for `pre-release/dev`.
- [ ] 4.3 `CONTRIBUTING.md`, `SECURITY.md:44-46`, `copilot-instructions.md:27-37`, `PULL_REQUEST_TEMPLATE.md:53`: new
      branches, squash into `pre-release/dev`, merge commits afterwards, who approves.
- [ ] 4.4 `.claude/skills/pr-package` and `pr-review`: base `pre-release/dev`.
- [ ] 4.5 `README.md:229-259`: fix the `CONRIBUTING.md` link; contribution route.
- [ ] 4.6 `.github/CODEOWNERS`: match the teams from 1.5. Check whether the root entry in `dependabot.yml` covers every
      workspace package and record the answer; add directories only if it does not.
- [ ] 4.7 New `docs/github/rulesets/`:
      `pre-release.json` (`refs/heads/pre-release/dev`: no deletion, no force push, no creation, linear history, pull
      request with `code-reviewers` approval, last-push approval, resolved threads, squash only, `Test + Coverage` strict,
      code scanning);
      `release.json` (`refs/heads/release/**/*`: no deletion, no force push, no creation, pull request with Admin team
      approval, resolved threads, merge commits only, `Test + Coverage` not strict, code scanning; no bypass);
      `release-merge-gate.json` (same refs: restrict updates, bypass Admin team in pull-request mode only). (G2, E4)
      Code quality and Copilot review rules are carried over from the current ruleset where the plan of 1.3 shows them
      available.
- [ ] 4.8 Docs and indexes: new `docs/github/governance.md` holding the After diagram of W1, the rules, the team roles and
      the check commands; `.ai-context` / `.annotated` for root, `.github/`, `docs/github/`.
- [ ] 4.9 (owner) Commit and merge into `release/dev`.

Sign-off
- [ ] 4.S Exit gate: `check-jest-workers` passes; each JSON file parses; no tracked file outside `.ai-plans*` still names
      `release/production`; the merge pull request's checks are green; doc-impact resolved

State on exit: files describe the model; GitHub does not enforce it yet.

### [ ] Phase 5 — Baseline: GitHub settings

Goal: the baseline enforces the model, shown by reading it back.
Depends on: Phase 4
Workflow: W1

Work
- [ ] 5.1 Save the current ruleset JSON to `<item>/private/` as the rollback.
- [ ] 5.2 (owner) Merge the one `release/main`-only commit back into `release/dev`. (E3)
- [ ] 5.3 Create `pre-release/dev` from `release/dev` and `release/staging` from `release/main`. (E6)
- [ ] 5.4 Team roles: Admin = admin; Contributor and `code-reviewers` = write; triage = triage. Remove any other write
      grant the owner does not want. (E9)
- [ ] 5.5 Repository settings: pull requests "collaborators only" (confirm the API value against GitHub's documentation
      first); squash and merge commits on, rebase off; default branch `pre-release/dev`.
- [ ] 5.6 Security and Actions: secret scanning with push protection, dependency alerts and security updates, private
      vulnerability reporting (ask first), code scanning on; default workflow token read-only; approval required for
      outside workflow runs; actions pinned by commit. (E7)
- [ ] 5.7 Issues project: base role Read, triage team Write, Admin team Admin. Opening issues stays open to the public;
      GitHub offers no team restriction.
- [ ] 5.8 Apply the three ruleset files; disable the old `releases` ruleset; read each protected branch's effective rules
      back and compare. Show that a pull request into `pre-release/dev` runs the required check, that a non-Admin cannot
      merge into `release/dev`, and that two promotions in a row need no back-merge (the second may wait for the first real
      change; leave this box open until then). (G1, G2, E5)
- [ ] 5.9 Retarget open pull requests to `pre-release/dev`. (E8)
- [ ] 5.10 Docs and indexes: update `docs/github/governance.md` where GitHub behaved differently from the plan.

Sign-off
- [ ] 5.S Exit gate: read-back output recorded in test-results.md; doc-impact resolved

State on exit: baseline governed. Mobile unchanged.

### [ ] Phase 6 — Mobile: Firebase is optional

Goal: the app builds and runs on Android with or without `google-services.json`; iOS stays without Firebase.
Depends on: Phase 1
Workflow: W2

Work
- [ ] 6.1 New `config/firebase-config.js` (CommonJS): `isAndroidFirebaseConfigured(projectRoot)` is true only when
      `android/app/google-services.json` exists.
- [ ] 6.2 `build.gradle:4-7` and `withAndroidGradleCustomizations.js:44-48,170-177`: apply the three plugins inside
      `if (file("google-services.json").exists())`, otherwise log "Firebase: off - android/app/google-services.json not
      found. See docs/firebase.md". (X1)
- [ ] 6.3 `react-native.config.js:4`: the five Firebase packages get `android: null` when not configured.
- [ ] 6.4 `metro.config.js:45`: for Android when not configured, resolve `crashlytics`, `analytics-tracking`,
      `timing-diagnostics-firebase`, `push-token-registration` and `firebase-status` from their `.ios` files, matching both
      alias and relative requests. The fengari rule is unchanged.
- [ ] 6.5 New `features/firebase/firebase-status.ts` (`true`) and `.ios.ts` (`false`); add a `Firebase` row to
      `buildInfoRows` ("On", or "Off - no Firebase configuration in this build"), filled by `build-info-native.ts:78`.
- [ ] 6.6 `settings.tsx:618`: the test-crash card shows only in dev builds with Firebase available.
      `scripts/build-android.js:39`: print the state.
- [ ] 6.7 Tests: `config/__tests__/firebase-config-test.js` (present, absent, path is a missing folder); Metro resolution
      test through an exported helper (each module redirected only for unconfigured Android, never for iOS or configured
      Android); `react-native.config.js` in both states; plugin test asserts the guard and that a second run changes
      nothing; `build-info-test.ts` and `BuildInfoSection-test.tsx` for both rows; a test that lists every source file
      importing `@react-native-firebase/` and fails on any outside the stubbed modules. (E2)
- [ ] 6.8 `expo prebuild --clean` in a scratch copy: the guarded block is present and the diff against the committed
      `android/` shows only accounted differences. (X1)
- [ ] 6.9 Build both ways without cleaning between: absent, present (synthetic file with placeholder values), absent. Each
      time the packaged native modules match the state; if autolinking output is stale, make the build script clear
      `android/build/generated/autolinking` and repeat. With the file absent the APK holds no Firebase classes. (O1, E1)
- [ ] 6.10 UI check on `emulator-5554` with the unconfigured build: preflight prints dev origins, app starts, Settings →
      About shows Firebase off, no test-crash card, device log has no request to a Firebase host. Shot
      `phase-05_about-firebase-off.png`. (O1, T1)
- [ ] 6.11 Docs and indexes: new `docs/firebase.md` (what turns off, how to turn it on); `docs/development.md`,
      `CLAUDE.md`; indexes of `config/`, `features/firebase/`, `features/diagnostics/`, `plugins/`, `scripts/`.
      End-user: the About row.

Sign-off
- [ ] 6.S Exit gate: mobile tests, type check, lint green; coverage of new lines and branches; both Android builds done;
      UI check done; doc-impact resolved; the After diagram of W2 matches

State on exit: the app builds without private files on Android. iOS build not re-run (no iOS file changed).

### [ ] Phase 7 — Mobile: consent and privacy controls

Goal: Firebase Analytics is gone, crash and performance tools collect nothing until the user agrees, and the app offers
the privacy controls both stores require. Crashlytics, Performance Monitoring and push stay (owner, 2026-11-28).
Depends on: Phases 2, 6
Workflow: W4

Work
- [ ] 7.1 Disable automatic collection natively (React Native Firebase `firebase.json` and manifest entries; confirm the key
      names in the library's current documentation first). (PV3)
- [ ] 7.2 New `features/privacy/consent-storage.ts` (load, get, save, subscribe; "never asked" distinct from "declined";
      unreadable storage counts as not agreed) and `apply-consent.ts` (the only code that turns collection on or off).
      Unsent crash reports from before consent are deleted, not sent. (C1, C2, SG1)
- [ ] 7.3 Remove Firebase Analytics: the `@react-native-firebase/analytics` package (lockfile refreshed),
      `features/analytics/analytics-tracking{,.ios}.tsx`, its mount (`app/_layout.tsx:52,90`) and its entries in
      `react-native.config.js` and the Metro list. Gate `crashlytics` recording (`app/_layout.tsx:24`) and
      `timing-diagnostics-firebase` on consent. Crash reports lose their breadcrumb trail; say so in `docs/firebase.md`.
- [ ] 7.4 First-run prompt (agree or decline, equal weight) and a Settings → Privacy section: the switch, the privacy
      policy link from `EXPO_PUBLIC_PRIVACY_URL`, and "Delete account". (IN1)
- [ ] 7.5 Account deletion: the Settings entry opens the deletion page and a public web link exists. If 2.2 found no
      deletion function, write an amendment with the design for the account service and page before building it.
- [ ] 7.6 Build the release manifest after 7.3: `AD_ID`, `ACCESS_ADSERVICES_AD_ID`, `ACCESS_ADSERVICES_ATTRIBUTION` and
      the install referrer permission are expected to be gone with Analytics; remove any that remain in
      `withAndroidManifestEntries.js` and the committed manifest. Remove `SYSTEM_ALERT_WINDOW` from the main manifest
      unless a use is found, in which case it goes in the inventory. (PV2, X1)
- [ ] 7.7 iOS `PrivacyInfo.xcprivacy`: list the collected data types from the inventory.
- [ ] 7.8 Tests: consent storage and apply (agree, decline, withdraw, unreadable, never asked); prompt and Settings section;
      plugin test for the removed permissions; `features/privacy/__tests__/inventory-test.ts` fails when the SDK or
      permission lists differ from the inventory; new `scripts/check-merged-permissions.js` for the release manifest.
- [ ] 7.9 Emulator check: fresh install, declined, watch the Firebase debug log: nothing sent; agree: crash and
      performance reports appear; withdraw and restart: nothing. Shots `phase-07_consent-prompt.png`, `phase-07_privacy-settings.png`. (PV3, T1, IN1)
- [ ] 7.10 Docs and indexes: update the inventory, the three notices and the store drafts to the new behaviour;
      `docs/features/privacy.md`; indexes of touched folders. (PV1)

Sign-off
- [ ] 7.S Exit gate: mobile tests, type check, lint green; coverage of new code; release merged manifest checked; emulator
      check done; doc-impact resolved; the After diagram of W4 matches

State on exit: opt-in works. No age handling yet.

### [ ] Phase 8 — Mobile: service addresses from environment variables

Goal: no build reaches the owner's hosted service unless its builder set the address.
Depends on: Phase 6
Workflow: W5

Work
- [ ] 8.1 New `features/config/service-origins.ts`: `EXPO_PUBLIC_SITE_API`, `EXPO_PUBLIC_WORLD_MAP_API`,
      `EXPO_PUBLIC_AUTOPILOT_API`, `EXPO_PUBLIC_PRIVACY_URL` (and the existing `extra.siteApi`). With nothing set, the
      service address is loopback: `http://10.0.2.2:5000` on Android, `http://localhost:5000` on iOS; no privacy link.
      Official builds set the privacy link to `https://shatteredarchive.dev/privacy`.
- [ ] 8.2 Use it in `features/auth/site-api.ts:14,40`, `features/world-map/api.ts:16`,
      `features/autoleveling/autoleveling-content-api.ts:66`, `features/walkable-areas/api.ts:5`,
      `app/(tabs)/reference.tsx:10`.
- [ ] 8.3 Where a feature cannot reach its service on the default address, say it is not configured and name the variable.
      Settings → About gains a "Service address" row.
- [ ] 8.4 `scripts/build-android.js` prints the addresses; `scripts/publish-client-archive.js` refuses to publish when an
      address is unset, loopback or not `https`. The release command passes the values; no committed or `.env` file holds
      them, so test runs cannot pick them up. (S1)
- [ ] 8.5 Check that `Shattered-AI/tools/mobile-test` sets all four variables for test runs. (T1)
- [ ] 8.6 Tests: precedence and defaults per platform; each consumer uses the module; a test that fails on any
      `shatteredarchive.com` or `.dev` literal in app source; the publish refusal for each bad value.
- [ ] 8.7 Two builds with different addresses and no cleaning between: only the second value is in the bundle. (S1)
- [ ] 8.8 Emulator check of an unconfigured build: no request leaves for a hosted domain; the not-configured messages show.
      Shot `phase-08_not-configured.png`. (O1)
- [ ] 8.9 Docs and indexes: new `docs/self-hosting.md` (the variables, what the local docker stack provides, that the C#
      service is not part of it, so sync, push, sign-in and server world maps need the builder's own implementation);
      `docs/development.md`, `docs/reference/server-api.md`.

Sign-off
- [ ] 8.S Exit gate: mobile tests, type check, lint green; coverage of new code; both bundle checks and the emulator check
      done; doc-impact resolved; the After diagram of W5 matches

State on exit: outside builds are self-contained. The owner's releases need the variables set.

### [ ] Phase 9 — Mobile: adult-only age handling

Goal: a store signal that says minor or supervised blocks the app, and builds without a signal ask for confirmation.
Depends on: Phase 7
Workflow: W4

Work
- [ ] 9.1 New `features/age/age-policy.ts`: one `ADULT_AGE = 18`; a pure decision from (store signal, stored
      confirmation) to allow, block or ask.
- [ ] 9.2 New local module `modules/age-signals/` with a TypeScript contract, following `kotlin.md` and `swift.md`:
      Android uses Play Age Signals, iOS the Declared Age Range API. Read both vendors' current documentation and terms
      first; write an amendment if the contract below does not fit them.
- [ ] 9.3 Gate at app start, before consent, push registration, sign-in and connecting. Checked on each launch; the signal
      is not stored, logged or sent anywhere. (A2)
- [ ] 9.4 Blocked: a plain screen with the reason; collection off, stored consent cleared, push token unregistered. (A3)
- [ ] 9.5 No signal (website build, uncovered region, error, offline): ask once "I am an adult where I live"; store only
      that yes. (A1, IN1)
- [ ] 9.6 Tests: every policy branch; wrapper with the module missing and failing; the gate's order; Kotlin unit tests;
      Swift unit tests.
- [ ] 9.7 Emulator: confirmation, decline and a faked minor signal. Shots `phase-09_confirm.png`, `phase-09_blocked.png`.
      iOS on the owner's Mac (owner). (T1)
- [ ] 9.8 Docs and indexes: `docs/features/age.md`; notices, inventory, store drafts (rating 18+); significant change
      notices that Texas and Apple expect are written up as a release step.

Sign-off
- [ ] 9.S Exit gate: mobile tests, type check, lint green; coverage; native tests; emulator check; doc-impact resolved; the
      After diagram of W4 matches

State on exit: ready for store submission as far as age handling goes. iOS stays unticked until run on a Mac.

### [ ] Phase 10 — Mobile: security, license, practice and ownership reviews

Goal: every finding of the four reviews is fixed, or accepted by the owner in writing, before any export.
Depends on: Phases 1, 6, 7, 8 (Phase 9 does not block publication; it blocks store submission)
Workflow: none

Work
- [ ] 10.1 Secrets: scan the tracked tree and all history with gitleaks in Docker (image pinned by digest). A live value is
      rotated by the owner. (E15)
- [ ] 10.2 Run the shared gates and `pnpm audit --prod`; record and fix or accept each.
- [ ] 10.3 Docs, scripts and config: build host, signing and store identifiers, machine addresses and local paths, including
      `docs/mac-build-server.md`, `docs/run-ios.md`, `docs/store-submission.md`, `docs/playstore/`, `app.json`. (L1)
- [ ] 10.4 App review: Android permissions, exported components, deep links, cleartext traffic; iOS transport settings;
      credential storage; logging of credentials; what user scripts (Lua, Python, JavaScript) can reach, with
      `features/scripts/http-guard.ts`.
- [ ] 10.5 Licenses: classify every direct and transitive production dependency; list each image, font, jar and bundled
      data file with its origin, confirmed by the owner. Anything without a right to redistribute is removed or replaced.
- [ ] 10.6 Open each of the 43 screenshots and scan test fixtures for character names and accounts; retake or replace. (P1)
- [ ] 10.7 New `scripts/generate-third-party-notices.js` and its output `THIRD_PARTY_NOTICES.md`.
- [ ] 10.8 Ownership: list history authors (private), match each to a recorded agreement; check copyright statements and
      `FUNDING.yml`.
- [ ] 10.9 Practices: AI and editor files (`CLAUDE.md`, `.ai-*`, `.claude/`, `.vscode/`, `.idea/`): keep or exclude each,
      recorded for the exclusion list; the `main` build's open release notes are reviewed for what they reveal.
- [ ] 10.10 Tests: any code changed by a finding gets a test of the fixed behaviour.
- [ ] 10.11 Docs and indexes: indexes of touched folders. Findings in `<item>/private/`; only their count and closed state
      in `test-results.md`.

Sign-off
- [ ] 10.S Exit gate: no open finding without the owner's written acceptance; mobile tests, type check, lint green;
      doc-impact resolved

State on exit: the tree is safe to export. Community files and CI not yet added.

### [ ] Phase 11 — Mobile: community files, CI and the export

Goal: a verified export exists that builds from nothing.
Depends on: Phases 3, 4, 10
Workflow: W3

Work
- [ ] 11.1 Add `DISCLAIMER.md`, `PRIVACY.md` (microphone, speech, accounts, and Firebase when configured), `SECURITY.md`,
      `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SUPPORT.md`, adapted from the baseline.
- [ ] 11.2 Add `.github/CODEOWNERS`, `dependabot.yml` (actions, `/`, `/dsl-client`), pull request and issue templates.
- [ ] 11.3 `.github/workflows/ci.yml`: job named `Test + Coverage` (frozen install, jest `--runInBand` with coverage, type
      check, lint) and job `Android build without Firebase`; four protected branches; actions pinned by commit; Node
      24.22.1; no secrets; `contents: read`. The Android job also builds the release manifest and runs
      `check-merged-permissions.js`; the pull request template asks whether data, permissions or SDKs changed. (G1, PV2)
- [ ] 11.4 `.github/workflows/cut-release.yml` as in 4.2.
- [ ] 11.5 Rewrite `README.md` (what it is, source available, build with and without Firebase, contribute).
- [ ] 11.6 (owner) Commit, finish or drop in-flight mobile work, and name the commit to publish.
- [ ] 11.7 Write `snapshot-exclusions.txt` (`prototype/`, `.idea/`, and the paths decided in 10.9). Export with
      `git archive` of that commit into an empty folder in the scratchpad, remove the excluded paths, and compare the file
      list with the tracked list. (G3)
- [ ] 11.8 In the export: secret scan; frozen install, tests, type check, lint, Android debug build with no private file.
- [ ] 11.9 Docs and indexes: indexes in the export name no removed folder.

Sign-off
- [ ] 11.S Exit gate: every command of 11.8 green in the export; lists match; doc-impact resolved

State on exit: a publishable folder; nothing public.

### [ ] Phase 12 — The new public repository

Goal: the code is public in a new repository that enforces the model.
Depends on: Phases 5, 11, and box 3.6
Workflow: W1, W3

Work
- [ ] 12.1 List ignored local files of the old clone (`git status --ignored`) and have the owner back them up, signing key
      and service configuration first. (G3)
- [ ] 12.2 (owner names the repository) Create it private; one commit with the GitHub no-reply address; `gradlew` and other
      scripts mode 100755; branches `pre-release/dev`, `release/dev`, `release/staging`, `release/main` at that commit.
      (E11, E13)
- [ ] 12.3 Apply roles, repository, security, Actions and project settings as in 5.4 to 5.7, and the ruleset files with the
      mobile check names. Where a rule is unavailable while private, record it and apply it in 12.5.
- [ ] 12.4 CI green on the new repository.
- [ ] 12.5 (owner) Make it public. Then apply what waited, and read every branch's effective rules back. (G1)
- [ ] 12.6 Open a trial pull request into `pre-release/dev`: both checks report; approval and merge restrictions behave.
- [ ] 12.7 Search both repositories and `Shattered-AI` for the old repository name and remote; update. (E14)
- [ ] 12.8 Rename the old local clone, clone the new repository into `C:\Projects\shatteredarchive-mobile`, restore the
      ignored files, confirm a build. Mark the old GitHub repository archived (owner).
- [ ] 12.9 Docs and indexes: `docs/github/governance.md` names the new repository.

Sign-off
- [ ] 12.S Exit gate: anonymous request returns the public repository; read-back matches the ruleset files; local build
      works; doc-impact resolved; the After diagrams of W1 and W3 match

State on exit: published and governed.

### [ ] Phase 13 — Final verification

Goal: both repositories are proven to match and the documents describe what exists.
Depends on: Phase 12
Workflow: none

Work
- [ ] 13.1 Full mobile tests with coverage, type check, lint, both Android builds, from a fresh clone of the public
      repository.
- [ ] 13.2 Side-by-side read-back of both repositories' settings and rulesets; license files identical. (E12)
- [ ] 13.3 Final shot `showcase_01_about-firebase-off.png`.
- [ ] 13.4 Docs and indexes: developer doc and README of both repositories re-read against the result.

Sign-off
- [ ] 13.S Exit gate recorded in test-results.md

State on exit: done, awaiting the owner's sign-off.

## Risks and rollback

- **Publication cannot be taken back.** Everything before 12.5 is reversible.
- **Lockout by ruleset.** Rollback: re-enable the saved `releases` ruleset (5.1); an organization owner can always edit
  rulesets.
- **Not read yet:** teams, bypass lists, organization plan. Phase 1 may force amendments, especially to 4.7 and 5.4.
- **Unverified:** the exact API value for "collaborators only"; whether autolinking notices the config file; whether
  Metro picks the `.ios` files when asked for that platform from an Android bundle; whether a clean clone builds today.
  Each has a box that tests it.
- **Admin-only promotion with one admin** can block every release (G4).
- **A single snapshot drops per-commit credit** for past authors.
- **iOS build** is not covered by the new CI.
- The license and agreement wording needs a lawyer; this plan is not legal advice.
- **Prototype stage:** the owner treats the current app as a prototype in which requirements, testing, deployment and
  workflows are being formalised. The iOS identifiers in use are `dslclient` and `dslclient2` under
  `shatteredarchive.dev` (not `.com`), owned by developers (owner's statement, 2026-11-28). App identifiers change before
  the official release and are not changed by this plan. They must be final before a first App Store submission.
- **Google advertising** is removed under its own item, `2026-11-28_remove-google-ads`.
- **Dates:** California's and Alabama's laws start 2027-01-01. They concern store distribution as far as researched; a
  store submission before Phase 9 is complete would not meet them.
- **Compliance research is partly from summaries** and some items are unconfirmed (see `compliance-review.md`).
- **Play Age Signals is in beta** and both age APIs have changed during 2026.
- **Account deletion** may need server work that is not designed yet (7.5).
- **An 18+ rating** makes Apple block unconfirmed users from downloading in some countries.
- **Unapproved builds** can still call the hosted service until the separate DSL attestation item is done.

## Plan amendments

None.

## Progress log

- 2026-11-28: plan written. Edge-case file `repo-governance.md` added with the owner's approval.
- 2026-11-28: revised before implementation at the owner's request: compliance review added; new Phases 2, 7, 8 and 9;
  later phases renumbered. Added with approval: `privacy-compliance.md` (PRIVACY-01..03), OPTSVC-02, `swift.md`. Client
  attestation captured in the DSL repository.

## Plan sign-off

- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [ ] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [ ] The After diagrams are in the developer doc(s) (`docs/github/governance.md`, mobile `docs/firebase.md`,
      `docs/features/privacy.md`, `docs/self-hosting.md`) and match
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
