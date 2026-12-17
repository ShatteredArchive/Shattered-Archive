---
topic: "Fixing flagged dependencies: version overrides, leftover copies in the lockfile, libraries that move their runtime files"
prefix: DEPS
applies-when: "Dependabot, security advisory, vulnerability remediation, dependency upgrade, removing a library or feature, pnpm overrides, pnpm-lock.yaml, major version bump, WASM or model files loaded at run time, content security policy"
---

### DEPS-01 A version override outlives its fix and keeps a newly flagged version pinned
- Applies when: the repo has version overrides and work touches dependency versions or advisories.
- Edge case: an override added to force a fixed version stays after a later advisory covers that version, so every update resolves the flagged one again and the pin looks like a fix.
- Required behaviour: every override is compared with the current advisories and is raised, or removed when the parents resolve a fixed version without it.
- Verify: a check that reads the overrides and fails on any whose version is inside a flagged range.
- Origin: 2026-12-13_remediate-dependabot-findings

### DEPS-02 A bumped parent leaves another flagged copy of the package in the lockfile
- Applies when: work fixes an advisory by upgrading a package or its parent.
- Edge case: a second parent, another major line or an override still resolves a flagged copy, so the `package.json` change looks like a fix while the alert stays open.
- Required behaviour: "fixed" is judged from every resolved version in the lockfile, against every advisory range.
- Verify: a script compares all resolved versions of each flagged package with each range and names the copies still inside one.
- Origin: 2026-12-13_remediate-dependabot-findings

### DEPS-03 A library upgrade moves its runtime files and the content security policy blocks them
- Applies when: a browser dependency that fetches code, WASM or data at run time (a CDN path, a `blob:` loader, a model host) is upgraded in a page served with a content security policy.
- Edge case: the new version loads from another address or scheme. Unit tests and the dev server, which send no policy, pass, and the feature fails only behind the web server.
- Required behaviour: the built bundle is exercised under the production policy, and every violation is fixed or recorded with its owner.
- Verify: a browser run of the built app with the real `Content-Security-Policy` header that lists each violation, and the feature's own success message without it.
- Origin: 2026-12-13_remediate-dependabot-findings

### DEPS-04 Removing a library or feature leaves behind the allowances and data that existed only for it
- Applies when: work removes a feature or a dependency.
- Edge case: content security policy exceptions, build-script approvals, version overrides, browser caches and storage keys stay after their only user is gone. Nobody later knows why they are there, so they are never removed.
- Required behaviour: list every allowance and stored item that existed only for the removed thing, then remove each one or record why it stays.
- Verify: a repository search for the library and its allowances finds no live use, and a browser run shows the old stored data gone.
- Origin: 2026-12-13_speech-engine-blocked-by-content-security-policy
