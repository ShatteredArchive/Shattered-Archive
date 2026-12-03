# Scope: Make the mobile app repository public, and bring both repositories' GitHub settings to best practice

Item: item.md · Type: proposal · Scoped against: ShatteredArchive `release/dev` @ a2d812d; mobile `main` @ 206e63f (with
39 uncommitted or untracked entries) · Date: 2026-11-28

Data classification of this work: **restricted** (rules: `docs/standards/data-classification.md`, **DRAFT**). The reviews
read history that holds author identities and touch signing and service configuration. No such values appear here.

This document is committed to a public repository. It names areas to review, not exploitable detail.

## What the work is

Security, license, best practices, ownership and GitHub settings reviews of
`ShatteredArchive/ShatteredArchive-Mobile-Apps` so it can be made public, using `ShatteredArchive/Shattered-Archive` as the
baseline, plus a settings review of the baseline itself. Both repositories end with the GitHub model in `item.md`:
`release/dev`, `release/staging`, `release/main`, with a `pre-release/dev` gate in front of them; pull requests opened
only by the Contributor team; mainline merges approved only by the Admin team; issues and the issues project managed by
the triage team.

## Affected areas

| Area | Role in the work | Kind | Evidence |
|---|---|---|---|
| Mobile history and branches | Replaced by one clean snapshot | change | 128 commits, 11 remote branches, 1 tag, 8.50 MiB packed |
| Mobile `dsl-client/` | The app: code, assets, native projects, tests | review | 685 tracked files, 217 test files |
| Mobile `prototype/` | Two old prototype apps | review, possibly remove | 239 files (`prototype/dsl`, `prototype/tactics`) |
| Mobile `docs/` | Includes build machine, signing, store release notes and screenshots | review | 73 files; `docs/mac-build-server.md`, `docs/store-submission.md`, `docs/playstore/`, 43 screenshots |
| Mobile build and signing | Must be safe to publish and buildable by outsiders | review, change | `dsl-client/android/app/build.gradle`, `ios-build.config.example.json`, `scripts/` |
| Mobile AI and editor files | Written for the owner's machine and sibling repos | review | `CLAUDE.md`, `.ai-rules.md`, `.ai-plans/`, `.claude/`, `.idea/`, `.vscode/` |
| Mobile community files | Mostly missing | new | `.github/` holds only `FUNDING.yml`; `README.md` describes an older setup and does not mention the license |
| Mobile CI and dependency updates | None today | new | no `.github/workflows/`, no `dependabot.yml` |
| License files (both repos) | Wording may need to change | review, possibly change | `LICENSE` v1.1, `LICENSE-COMMERCIAL` v1.4, `LICENSING.md` |
| Baseline policy docs | Name the wrong production branch and the old contribution flow | change | `CONTRIBUTING.md:20-53`, `SECURITY.md:45-46`, `.github/copilot-instructions.md:29-32` |
| Baseline workflows | Do not run for `release/main` | change | `.github/workflows/ci-test-coverage.yml:5-7`, `.github/workflows/cut-release.yml:7-9` |
| Baseline ownership and updates | Approval and update coverage | change | `.github/CODEOWNERS`, `.github/dependabot.yml` |
| GitHub settings (both repos, organization) | Teams, rulesets, roles, project access, security features | config | see below |

### Findings so far

These come from scoping, not from the full reviews.

**Baseline settings, read anonymously from GitHub's public API**

- One active ruleset, `releases`, covers `release/dev`, `release/staging`, `release/prod` and `release/**/*`, so all
  release branches get the same rules.
- Its rules: restrict creation, update and deletion; no force push; linear history; pull request with one named team's
  approval, code owner review, last-push approval and resolved threads; squash merge only; the `Test + Coverage` status
  check; CodeQL and code quality gates; Copilot review.
- The status check is required on `release/main`, but the CI workflow does not trigger for that branch. Release tagging
  does not trigger for it either.
- `release/staging` does not exist on GitHub.
- Pull request creation is open to all. Issues, projects and discussions are on, the wiki is off, forking is allowed, web
  commit sign-off is required.
- `dependabot.yml` lists 14 workspace directories plus the root; the repository tracks 32 package manifests under
  `apps/`, `services/`, `sdks/`, `types/`, `utils/` and similar folders.

**What GitHub can and cannot enforce** (GitHub documentation, read 2026-11-28)

- "Collaborators only" for pull requests means anyone with write, maintain or admin. It cannot single out one team.
  To get the chosen model, only the intended teams may hold write access.
- With that setting, outside people cannot open pull requests at all.
- No documented way was found to restrict opening issues to a team. The triage role manages issues. Organization project
  access is set separately from repository roles.
- A ruleset can require a specific team's approval; the team needs write access. Different branches can have different
  rulesets.
- Under the GitHub Terms of Service (D.5, D.6), publishing grants others the right to view and fork, and contributions
  are licensed under the repository's license unless a separate agreement says otherwise.
- On publication, Actions history and logs become visible, private forks are detached, and advanced security features
  become available.

**Mobile repository**

- The three license files match the baseline.
- A pattern scan of tracked files found no private keys or cloud access keys. One Google-key-shaped value appears in the
  history of a non-main branch; the code comment says it is a deliberate placeholder. This was a pattern scan only, not a
  security review.
- The Android build on `main` applies Firebase plugins unconditionally, and the configuration file they need is not
  committed. An outside clone is not expected to build as it stands (not tried). A switch that builds without Firebase
  exists on the unmerged branch `origin/feature/keyboard-and-fullscreen`.
- `docs/playstore/remediations.md` has 3 pending release items that would be published with the repository.
- On iOS, Firebase is already left out: `dsl-client/react-native.config.js` skips its native linking and `*.ios.ts`
  stubs keep it out of the bundle. The gap is Android.
- No third-party notices file was found. Bundled third-party material includes a font, Gradle wrapper jars and the npm
  dependencies (50 runtime, 11 development, direct).
- No `DISCLAIMER.md` or `PRIVACY.md`; the baseline has both, including a statement of no ownership of game content.

**`prototype/` contents** (read at the owner's request, 2026-11-28)

| | `prototype/dsl` | `prototype/tactics` |
|---|---|---|
| What it is | First attempt at the client: terminal view, compass, a WebSocket to a local server | A chess and checkers board game, not part of the MUD client |
| Size | 110 files, 472 lines of TypeScript | 129 files, 896 lines of TypeScript |
| History | 3 commits, 2024-12-04 to 2026-11-26 | 3 commits, 2024-12-04 to 2026-11-26 |
| Stack | React Native 0.75.4, npm lockfile | React Native 0.75.4, npm lockfile |

No file outside the folder refers to a `prototype/` path; the root `README.md` still tells readers to run `tactics`.
Neither has image or font assets beyond launcher icons. The address strings found are private network or loopback
addresses and Ruby version ranges. Both carry generated Android and iOS projects, including a debug keystore. Their npm
lockfiles contradict the pnpm-only rule, and a Dependabot branch is open for `tactics`.

## Stakeholders

| Who | Why |
|---|---|
| Owner and licensor | Decides visibility, license wording, history, team membership; owns commercial licensing |
| Authors in history | Their rights affect commercial licensing and their agreement is needed. Mobile history has 3 human author names and a bot (some may be the same person) |
| Admin, Contributor and triage team members | Gain or lose access and duties |
| Current `code-reviewers` team and code owners | Their approval role may change |
| Outside contributors | Would hand changes over through a contributor |
| App users | App security and privacy statements become inspectable |
| Third-party rights holders | Game content, assets, libraries |
| Anyone with open branches or uncommitted work | A history rewrite or branch rename affects them |

## Data touched

| Data | Class | Use | Change in handling |
|---|---|---|---|
| Source, docs, assets | Internal today | Read, publish | **Moves to Public** |
| Commit author names and addresses | Personal | Read | Old history stays private (decision 1) |
| Screenshots and test fixtures with possible game character names | Personal (if present) | Review, publish | **Becomes world-readable**; must be checked |
| Build host, signing and store identifiers in docs and config | Internal to Restricted | Review | Must not be published where it grants or aids access |
| Signing keys, service configuration, credentials | Restricted | Verify absence | Any found must be rotated, not only deleted |
| Team membership and GitHub settings | Internal | Read, change | Access changes |
| Issues, pull requests, discussions, Actions logs of the mobile repo | Internal today | None | Stay with the private repository (decision 1) |

## Inputs for sizing

Not sized: that is for a human.

- Repositories: 2, plus organization-level settings.
- Mobile: 1043 tracked files; 128 commits; 11 remote branches; 81 PNG, 15 WebP, 1 font and 3 jar files tracked.
- Target branches missing: 3 in mobile (`release/dev`, `release/staging`, `release/main`), 1 in the baseline
  (`release/staging`). Mobile also has `main` and `release/develop`.
- Baseline files naming `release/production`: 6 (`git grep -lI 'release/production'`, plans excluded). Files naming
  `release/main`: 0.
- Mobile community and policy files present in the baseline and absent in mobile: `CODEOWNERS`, workflows (2),
  `dependabot.yml`, issue templates (2), pull request template, `SECURITY.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`,
  `SUPPORT.md`, `PRIVACY.md`, `DISCLAIMER.md`.
- Review streams asked for: 5, plus the baseline settings review.
- Teams named: 3 (Admin, Contributor, triage); existence not confirmed.
- No migration, endpoint, schema or deploy artifact is implied.
- Unknowns listed below: 9.

## Dependencies and order

- Read access to GitHub settings (GitHub CLI signed in, or an export) before the settings review.
- Teams must exist with write access before rulesets and `CODEOWNERS` can name them.
- `release/main` must be covered by CI before a pull request into it can pass the required check.
- The public repository starts from one clean snapshot (decision 1), so in-flight mobile work should be committed and
  merged before the snapshot is taken, and the other branches moved or dropped. Related open items touching mobile include `2026-11-26_mobile-crafting-helper-port-and-hud-docks`,
  `2026-09-12_autoleveling-mobile-port`, `2026-11-20_chat-unread-dots-word-wrap-and-bell-cleanup` and
  `2026-11-18_world-map-extensions-round-2`.
- `2026-11-28_discord-calendar-and-game-status-alerts` plans Firebase work in the app and shares the "must build without
  Firebase" concern.
- The visibility change is the owner's action and comes last.

## Risks and unknowns

1. Live settings not read: teams, ruleset bypass list, organization plan and base permissions, two-factor requirement,
   Actions permissions, secret scanning, project access.
2. Mobile pull requests, issues, discussions, Dependabot alerts and Actions logs were not read.
3. With a clean snapshot, it is open what happens to the old private repository (kept, renamed, archived), which
   repository gets the current name, and what moves across (issues, secrets, settings).
4. Dependency licenses were not audited.
5. Provenance of images, icons and bundled game data is unknown.
6. Whether any screenshot or fixture shows a real character name or account was not checked.
7. Whether every past author agrees to commercial licensing of their contribution is unknown.
8. Whether rulesets are enforced on a private repository under the organization's plan is unclear from the documentation.
9. Whether a clean clone builds for Android or iOS without private files was not tried.

Classification flags: this work moves source, history and possibly Personal data to Public and widens who can read them.
That cannot be fully undone once copied.

Legal note: the license findings are a reading of the files, not legal advice.

## Added 2026-11-28: compliance and service addresses

Requirements and sources: `compliance-review.md`. This widens the scope as follows.

| Area | Role | Kind | Evidence |
|---|---|---|---|
| Privacy notices | Must describe what the app does | change | DSL `Server/Server.Web.Public/Views/Home/Privacy.cshtml`; `deploy/privacy.html`; `PRIVACY.md` |
| Store submission documents | Declarations and ratings | change | mobile `docs/playstore/release-prep.md`, `docs/store-submission.md` |
| Firebase and permissions | Consent, advertising ID | change | mobile `features/{analytics,crash,diagnostics,push}`, `android/app/src/main/AndroidManifest.xml` |
| Settings screen | Privacy link, consent switch, account deletion path | new | mobile `app/(tabs)/settings.tsx` |
| Age handling | Store signals and website confirmation | new | none today |
| Service addresses | Environment variables, loopback default | change | mobile `features/auth/site-api.ts:14`, `features/world-map/api.ts:16`, `features/autoleveling/autoleveling-content-api.ts:66`, `features/walkable-areas/api.ts:5`, `app/(tabs)/reference.tsx:10` |

Stakeholders added: app users (consent, deletion, age), people under 18, Google and Apple review, the owner as data
controller, Google as a processor.

Data added: consent choice (Personal, stored on the device); age category from a store (Personal, used and not kept);
account deletion requests (Personal).

Dependencies added: where mobile accounts live and whether sign-up exists; who the data controller is; Android developer
verification (owner); current store API documentation.

Unknowns added: whether game chat counts as user-generated content for store review; the items `compliance-review.md`
marks unconfirmed or not researched.

Answered: 18+ obeying store signals; Firebase Analytics removed, Crashlytics and Performance Monitoring opt-in, push kept; website download now, worldwide later; privacy page updated in this
plan; loopback default for unconfigured builds; client attestation is a separate DSL item. `shatteredarchive.com`'s notice
governs the C# web application; `shatteredarchive.dev`'s governs everything under `apps/`, the mobile app and the later
Windows store app (to be planned after this work). The data controller is named "ShatteredArchive" for now. All Google
advertising is being removed (separate item `2026-11-28_remove-google-ads`); AdMob will not be added. The owner treats
the current app as a prototype; identifiers are finalised before the official release.

## Out of scope

- Performing the visibility change.
- Changing the royalty rate or the commercial terms.
- Making either project open source.
- Performing a store submission.
- App attestation on the hosted service (separate item).
- Other repositories (`Shattered-AI`, `DslScripts`, `Shattered-Story` and so on). `DSL` is touched only for the privacy
  page and any account deletion page.
- App features beyond those the compliance and publication work needs.

## Decisions for the human

Answered by the owner on 2026-11-28:

1. **History:** a clean single snapshot. A new repository with one starting commit; old history and per-commit authorship
   are not published.
2. **Commercial rights in contributions:** add a contributor agreement, for both repositories. Past authors would need to
   agree separately; a lawyer should check the text.
3. **Admin approval:** required on all three release branches.
4. **Pull request wording:** a new `LICENSE` version, with `LICENSING.md` and `CONTRIBUTING.md` to match.
5. **Firebase:** a clean feature degradation on both Android and iOS. Without the configuration files, Firebase is not
   built, and neither it nor its features are required. Required before publication.
6. **Promotion:** squash into `release/dev`; merge commits to promote to `release/staging` and `release/main`. This needs
   separate rulesets, without the linear history rule on the two promotion targets.

7. **`prototype/`:** leave both apps out of the public snapshot (reviewed first; see the table under Affected areas).
8. **Pre-release gate:** add `pre-release/dev`. Contributors work in feature branches and bring them there; only people
   permitted to promote can move work on into `release/dev` and the other mainline branches.

   ```mermaid
   flowchart LR
     F["feature branch (Contributor)"] -->|"squash"| P["pre-release/dev"]
     P -->|"merge commit, Admin approval"| D["release/dev"]
     D -->|"merge commit, Admin approval"| G["release/staging"]
     G -->|"merge commit, Admin approval"| M["release/main"]
   ```

What decision 8 adds to the work, in both repositories:

- One more branch with its own ruleset. Its name falls outside the existing `release/**/*` pattern.
- CI and required checks must run on it; contribution docs and templates that say to target `release/dev` change.
- Code from outside contributors would run in CI there before an Admin sees it, so its workflows must not be given
  secrets.
- Open: who approves a pull request into `pre-release/dev`.
- Squash point (answered 2026-11-28, replacing the first half of decision 6): squash into `pre-release/dev`; every later
  promotion, including into `release/dev`, is a merge commit. The linear history rule can then apply to
  `pre-release/dev` only.
