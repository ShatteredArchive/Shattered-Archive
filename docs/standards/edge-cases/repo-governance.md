---
topic: Repository governance on GitHub (branch rulesets, required checks, promotion between branches, publishing a repository)
prefix: GOV
applies-when: GitHub rulesets, branch protection, required status checks, CI branch filters, release or promotion branches, merge methods, CODEOWNERS, approvals, making a repository public, publishing source
---

### GOV-01 A required status check is enforced on a branch whose pull requests never run it
- Applies when: work adds or renames a protected branch, changes a workflow's branch filters or job names, or changes which checks a ruleset requires.
- Edge case: the ruleset requires a check on a branch the workflow does not trigger for, or under a name no job reports, so every pull request into that branch waits for ever or is merged by bypass.
- Required behaviour: every branch that requires a check is in that workflow's pull request filter, and the check name matches the job name exactly.
- Verify: for each protected branch, list its required checks from the API and open (or inspect) a pull request into it that shows each of them reporting.
- Origin: 2026-11-28_mobile-repo-public-readiness

### GOV-02 Merge-commit promotion with "branch must be up to date" blocks the next promotion
- Applies when: changes move between long-lived branches by merge commit and the target requires status checks.
- Edge case: the merge commit exists only on the target, so the source counts as behind it, and the next promotion cannot merge until someone merges back.
- Required behaviour: promotion targets do not require the source to be up to date (strict status checks off), and linear history is not required there.
- Verify: two promotions in a row from the same source succeed with no back-merge.
- Origin: 2026-11-28_mobile-repo-public-readiness

### GOV-03 Publishing a repository from a working folder or its old history
- Applies when: a private repository's code is made public, or a repository is recreated from a snapshot.
- Edge case: copying a working folder publishes ignored secrets; changing visibility publishes old history; re-cloning loses ignored local files (signing keys, service configuration) that exist nowhere else.
- Required behaviour: publish an export of tracked files at an approved commit into a new repository; list and back up ignored local files before the old clone is replaced.
- Verify: the exported file list equals the tracked list minus the agreed exclusions; a secret scan of the export is clean; each listed local file is present again afterwards.
- Origin: 2026-11-28_mobile-repo-public-readiness

### GOV-04 Approval rules that nobody is able to satisfy
- Applies when: a branch requires approval from a specific team, last-push approval or code owner review.
- Edge case: the team has one member who is also the author or the last pusher, so the pull request cannot be approved and the rule gets bypassed or removed.
- Required behaviour: each required approver team has at least two members able to approve, or the rule set states who approves that member's changes.
- Verify: count the members of every required team; open a pull request authored by one member and show another can approve it.
- Origin: 2026-11-28_mobile-repo-public-readiness
