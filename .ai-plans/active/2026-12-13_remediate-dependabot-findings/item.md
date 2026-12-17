---
type: proposal
title: Remediate the open Dependabot findings, highest severity first, in one PR
slug: 2026-12-13_remediate-dependabot-findings
created: 2026-12-13
state: active
data-classification: restricted
---

# Remediate the open Dependabot findings, highest severity first, in one PR

## Problem or opportunity

The repository has many open Dependabot findings. On 2026-12-13 there are **110 open alerts across 19 npm packages**:
1 critical, 50 high, 51 medium and 8 low. Source: the repository's Dependabot alerts, computed against `release/dev`.

## Proposed work

In the owner's words: categorize the findings and fix them through the standard phased work so they can be remediated,
highest severities first, with the intent to fix them in a single PR.

### Findings by severity

A package sits in the group of its worst alert. "Fixed in" is the lowest version that clears every alert on the installed
version. "Reached through" is the immediate parent in `pnpm-lock.yaml`, not the workspace package that started the chain.
**Major** means the fixed version is a new major version.

#### A. Critical: 1 package, 3 alerts (1 critical, 2 high)

| Package | Installed | Fixed in | Jump | Reached through | Alerts |
|---|---|---|---|---|---|
| `cross-spawn` | 7.0.6 | 7.1.1 | minor | `cross-env`, `eslint`, `execa`, `foreground-child` (development) | 187, 203, 205 |

All three are command or argument injection on Windows (CVE-2026-137197, -137198, -137199).

#### B. High: 12 packages, 93 alerts

| Package | Alerts (C/H/M/L) | Installed | Fixed in | Jump | Reached through | Alerts |
|---|---|---|---|---|---|---|
| `nodemailer` | 0/3/21/0 | 9.0.3 | 10.1.4 | **major** | direct: `apps/auth-server` | 89-92, 97, 98, 110, 111, 113, 114, 135-140, 143, 151, 158-160, 165-167 |
| `tar` | 0/20/1/0 | 7.5.22 | 8.0.2 | **major** | `onnxruntime-node` | 179-185, 190-202, 206 |
| `undici` | 0/6/9/3 | 7.29.0 | 7.30.1 | minor | `cheerio` | 96, 99-107, 161-163, 169-173 |
| `fast-uri` | 0/5/3/2 | 3.1.5 | 3.1.9 | patch | `ajv` | 83, 84, 86, 87, 144, 149, 154-157 |
| `vite` | 0/1/3/1 | 8.0.16, 8.1.5 | 8.1.6 | minor | `@vitejs/plugin-react-swc` and others | 127, 129, 130, 133, 134 |
| `ag-psd` | 0/4/0/0 | 30.2.0 | 31.0.1 | **major** | direct: `apps/psd-viewer-server` | 141, 142, 176, 177 |
| `markdown-it` | 0/2/1/1 | 14.3.0 | 14.3.3 | patch | `@vscode/vsce` | 108, 128, 131, 132 |
| `sharp` | 0/2/0/0 | 0.35.3 | 0.35.5 | patch | `@huggingface/transformers` | 93, 150 |
| `js-yaml` | 0/2/0/0 | 3.15.1, 4.3.1 | 3.15.2, 4.3.2 | patch | jest and eslint toolchains (development) | 94, 95 |
| `@azure/msal-node` | 0/1/0/0 | 5.5.0 | 7.1.0 | **major** (two) | `@azure/identity` | 164 |
| `body-parser` | 0/1/0/0 | 2.3.0 | 2.4.0 | minor | `express` | 153 |
| `source-map-js` | 0/1/0/0 | 1.2.1 | 1.2.2 | patch | `postcss`, `sass` | 120 |

#### C. Medium: 6 packages, 14 alerts

| Package | Alerts (C/H/M/L) | Installed | Fixed in | Jump | Reached through | Alerts |
|---|---|---|---|---|---|---|
| `glob` | 0/0/3/0 | 7.2.3, 10.5.0, 13.0.6 | 14.0.6 | **major** | jest, `test-exclude`, `@vscode/vsce` | 178, 186, 204 |
| `minimatch` | 0/0/2/0 | 9.0.9, 10.2.5 | 11.0.8 | **major** | `glob`, `typescript-estree`, `@vscode/vsce` | 175, 188 |
| `qs` | 0/0/3/0 | 6.15.2 | 6.16.1 | minor | `express`, `body-parser`, `typed-rest-client` | 85, 88, 168 |
| `brace-expansion` | 0/0/3/0 | 1.1.18, 2.1.4, 5.0.9 | 1.1.21, 2.1.7, 5.0.12 | patch | `minimatch` | 117, 124, 148 |
| `protobufjs` | 0/0/1/1 | 7.6.5 | 7.6.6 | patch | `onnxruntime-web` | 207, 208 |
| `moment` | 0/0/1/0 | 2.30.1 | 2.31.0 | minor | `file-stream-rotator` | 109 |

No package has low alerts only; all 8 low alerts are cleared by the fixes above.

### Findings by kind of fix

| Kind | Packages | Alerts |
|---|---|---|
| Stays within the installed major | `cross-spawn`, `undici`, `fast-uri`, `vite`, `markdown-it`, `sharp`, `js-yaml`, `body-parser`, `source-map-js`, `qs`, `brace-expansion`, `protobufjs`, `moment` | 55 |
| Major bump of a direct dependency | `nodemailer`, `ag-psd` | 28 |
| Major bump of a transitive dependency | `tar`, `@azure/msal-node`, `glob`, `minimatch` | 27 |

## Who benefits

The owner and the services that ship these packages, including `auth-server` (mail) and `psd-viewer-server` (PSD
parsing). Developers on Windows for the `cross-spawn` findings.

## Constraints and known unknowns

Constraints:
- Highest severities first; the intent is a single PR; standard phased work, so no phase ends unbuildable or red.
- pnpm via Corepack only, `minimumReleaseAge: 1440`, registry sources only (`CLAUDE.md`).
- `pnpm-workspace.yaml` already has `overrides` that pin `js-yaml` (3.15.1, 4.3.1), `tar` (7.5.22) and `sharp` (0.35.3).
  All four pinned versions are now flagged, so the overrides themselves have to move.

Known unknowns:
- Which findings are reachable in a running service, and which sit only in build, lint or test tooling.
- Whether the four transitive major bumps work under their parents, or need a newer parent, or an alert dismissed with a
  reason.
- Whether `nodemailer` 10 and `ag-psd` 31 need code changes.
- Whether "fixed" means all 110 alerts closed, or whether some may be dismissed with a reason.
- Which branch the single PR starts from. The alerts are against `release/dev`.

## Related

- Alerts: https://github.com/ShatteredArchive/Shattered-Archive/security/dependabot
- Open Dependabot PRs against `release/dev` that overlap, which the single PR would supersede: #171 (`@azure/msal-node`),
  #174 (`moment`), #175 (`body-parser`), #176 (`nodemailer`), #178 (`markdown-it`), #179 (`vite`), #180 (`ag-psd`),
  #181 (`fast-uri`), #196 (`source-map-js`), #198 (`cross-spawn`), #204 (`undici`), #205 (`qs`), #206 (`protobufjs`).
  Grouped PRs #172 and #207 may overlap too; their contents were not checked.
- #171 proposes `@azure/msal-node` 5.6.0, but alert 164 says the first fixed version is 7.1.0, so on that data it would
  not close the alert.
- `docs/claude/dependencies-and-pnpm.md`
