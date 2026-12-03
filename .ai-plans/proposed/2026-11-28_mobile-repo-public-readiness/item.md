---
type: proposal
title: Make the mobile app repository public, and bring both repositories' GitHub settings to best practice
slug: 2026-11-28_mobile-repo-public-readiness
created: 2026-11-28
state: proposed
data-classification: restricted
---

# Make the mobile app repository public, and bring both repositories' GitHub settings to best practice

## Problem or opportunity

The mobile app repository (`ShatteredArchive/ShatteredArchive-Mobile-Apps`, local folder `shatteredarchive-mobile`) is
private. The owner would like to make it public. Before that it needs reviews so that publishing it is safe, correctly
licensed, clearly owned and well governed.

The project is **source available, not open source**. It has a non-commercial source available license and a separate
commercial license.

## Proposed work

Reviews of the mobile repository, using the ShatteredArchive repository (`ShatteredArchive/Shattered-Archive`) as the
baseline:

1. **Security review.**
2. **License review.**
3. **Best practices review.**
4. **Ownership review.**
5. **GitHub settings review.**

Review ShatteredArchive's own GitHub settings as well, so that the baseline itself follows best practice.

Target GitHub model (owner's answers, 2026-11-28):

- **Mainline branches:** `release/dev`, `release/staging`, `release/main`. `release/main` is the production branch.
- **Pre-release gate:** a `pre-release/dev` branch in front of the mainline branches. Contributors open feature branches
  for testing and bring them to `pre-release/dev`; its purpose is a permission gate on who can promote into the mainline
  release branches.
- **Pull requests:** only the Contributor team can open pull requests. Anybody outside it can fork and hand the change over
  to a contributor who acts as the pull request handler.
- **Merging to mainline release branches:** only the Admin team can approve, on all three.
- **Issues and the issues project:** managed only by the ShatteredArchive organization's triage team.

Added by the owner on 2026-11-28:

6. **Compliance review** (see `compliance-review.md`): COPPA, GDPR and the newer age signal laws, and what they mean for
   submissions to Google Play and the Apple App Store.
   - Adults only: 18+, obeying store age signals.
   - Firebase Analytics removed. Crashlytics and Performance Monitoring stay, off until the user opts in. Push stays.
   - Website download for now; worldwide store submission when the release is ready.
   - `shatteredarchive.com` governs the C# web application. `shatteredarchive.dev` covers the TypeScript projects
     (everything under `apps/`), and the mobile app and later the Windows store app follow the same pattern. The Windows
     store app is planned after this work.
7. **Service addresses:** every `shatteredarchive.com` address in the app comes from environment variables. Without them
   the app points at loopback, so a builder runs their own stack; the C# service is not part of that stack, so features
   that need it do not work unless the builder provides their own. Keeping unapproved builds off the hosted service is a
   separate item in the DSL repository (`2026-11-28_mobile-client-attestation`).

## Who benefits

- The owner and the licensor: the code can be published without leaking anything or weakening the license.
- Outside readers and would-be contributors: they can see the code and know how to hand over a change.
- Contributor, triage and admin teams: clear roles.
- Both repositories: matching, documented settings.

## Constraints and known unknowns

### The license, as it reads today

`LICENSE` (version 1.1), `LICENSE-COMMERCIAL` (version 1.4) and `LICENSING.md` are in both repositories and are identical
apart from line endings.

- Free: viewing, studying, modifying, running, forking, submitting pull requests, non-commercial redistribution with the
  license included, and use inside a larger service where the Software itself is not monetized.
- Needs the commercial license: monetizing the Software, Derivative Works or modifications; selling plugins, extensions,
  modules or themes built for it; including it in a paid product.
- Not commercial use: interoperating or integrating with it, revenue from unrelated services, and donations not tied to
  access or use.
- The commercial license is granted only on request and carries a 10% royalty on gross revenue directly derived from
  commercial use.

### Facts checked on 2026-11-28

- ShatteredArchive is public with default branch `release/dev`. The mobile repository does not answer anonymous requests.
- On GitHub, ShatteredArchive has `release/dev` and `release/main`. `release/staging` exists only as a local branch
  (corrected during scoping). Its `CONTRIBUTING.md`, CI workflow and release workflow name `release/production`, so they
  disagree with the chosen name `release/main`.
- The mobile repository has `main` and `release/develop`, and none of the three target branch names.
- The mobile repository's `.github/` holds only `FUNDING.yml`. It has no `CODEOWNERS`, workflows, issue or pull request
  templates, or Dependabot file, and no `SECURITY.md`, `CONTRIBUTING.md` or `CODE_OF_CONDUCT.md`. ShatteredArchive has
  all of these.
- Live GitHub settings (teams, rulesets, branch protection, security features, project permissions) were **not** read: the
  GitHub CLI is not installed on this machine. Scoping needs it, or an export or screenshots from the owner.

### Questions for scoping

- `LICENSE` and `LICENSING.md` grant everyone the right to fork and **submit pull requests**. The chosen model lets only
  the Contributor team open them. Does the license text, or only `CONTRIBUTING.md`, need to change to describe the handover?
- How is an outside contributor's authorship and license agreement carried through a handover?
- `CONTRIBUTING.md` licenses contributions under the source available license "unless otherwise agreed in writing". Does
  that give the licensor the right to offer contributed code under the commercial license?
- `LICENSE` names "ShatteredArchive.com" as copyright holder and defines the Software around the MUD Client. Is the holder
  the right person or entity, and does the definition clearly cover the mobile apps?
- Are third-party dependencies, assets and game data in the mobile repository compatible with source available
  distribution and with app store distribution?
- Does "only the Admin team can approve" apply to all three release branches or only to `release/main`?
- Do the Admin, Contributor and triage teams already exist under those names? ShatteredArchive's `CODEOWNERS` names a
  `code-reviewers` team and two individuals.
- Should the mobile repository be published with its full history and branches, or from a cleaned history?

### Constraints

- The visibility change is the owner's action and comes after the reviews pass. It cannot be fully undone once the code
  has been copied.
- Work item folders in ShatteredArchive are committed to a public repository. Security findings that are not yet fixed
  must not be written into them in exploitable detail.
- No secret or personal values in any review document.

## Related

- Baseline files in ShatteredArchive: `LICENSE`, `LICENSE-COMMERCIAL`, `LICENSING.md`, `CONTRIBUTING.md`,
  `SECURITY.md`, `CODE_OF_CONDUCT.md`, `.github/`.
- `docs/standards/data-classification.md` (still marked draft).
