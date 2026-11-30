# Scope: Remove Google advertising and website analytics from every site and app

Item: item.md · Type: proposal · Scoped against: ShatteredArchive `release/dev` @ a2d812d (with uncommitted work from
other items) · Date: 2026-11-28

Data classification of this work: **internal** (rules: `docs/standards/data-classification.md`, **DRAFT**).

## What the work is

All Google advertising (AdSense, the planned AdMob, `ads.txt`) and Google Analytics on the websites are removed, the
security policies that allowed them are tightened, and the notices say so. Page layouts change where an ad block was.

## Affected areas

| Area | Role | Kind | Evidence |
|---|---|---|---|
| Scrum Poker client | Ad slot and analytics | remove | `apps/scrum-poker-client/src/features/shared/{AdSlot.tsx,AdSlot.test.tsx,ad-config.ts,analytics.ts}`, `App.tsx:65`, `App.css`, `main.tsx:12`, `vite.config.ts:26-29` |
| Soulsteel client | Analytics | remove | `apps/soulsteel-client/src/features/shared/analytics.ts`, `main.tsx:11`, `vite.config.ts:26` |
| `.dev` landing page | Ad band, analytics, content security policy, footer text | change | `deploy/index.html:84,403-427,688-692,778`, `deploy/site.js:31-137` |
| Build and compose | Ad and analytics values, policy choice | remove | `deploy/scrum-poker-client.Dockerfile:44-65`, `deploy/soulsteel-client.Dockerfile:51`, both compose files |
| Repo nginx | Ad-permitting and analytics policies, `ads.txt`, crawler rules | change, remove | `deploy/nginx/edge-subdomains.conf:624,726,782`, `includes/{security-headers-ads,security-headers-analytics,landing-page,robots-scrum-poker}.conf` |
| Host edge (DSL repo) | `ads.txt` on **both** `.com` and `.dev`; `.dev` ad policy and crawler rules | change | DSL `nginx/shattered_archive.site:436,493,515,1187`, `nginx/TRAFFIC-FLOW.md:215-238` |
| `.com` site (DSL repo) | A robots comment that mentions the `.dev` ads | change | DSL `Server/Server.Web.Public/wwwroot/robots.txt` |
| Notices and docs | Describe ads and analytics today | change | `deploy/privacy.html:291-444` and later sections, `docs/scrum-poker.md:132-155` |
| Mobile app | No ad code | none | AdMob appears only in the `.dev` notice |

## Stakeholders

Visitors (no ad or analytics requests; pages look different), the owner (ad revenue and traffic figures end; account and
deploy steps), search engines (robots and `ads.txt` change).

## Data touched

| Data | Class | Use | Change in handling |
|---|---|---|---|
| Visitor identifiers set by Google ads and analytics | Personal | Sent to Google today | **No longer collected** |

## Inputs for sizing

Not sized: that is for a human.

- Repositories: 2. Websites affected: 3 (`.dev` landing, Scrum Poker, Soulsteel), plus `ads.txt` on `.com`.
- Files in this repository with ad references: 20 (`git grep -lIiE 'adsense|admob|adsbygoogle|googlesyndication|...'`).
- Client source files to delete: 5. Existing tests deleted: 1. Policy include files that become unused: 2.
- No schema, stored data or API change.

## Dependencies and order

- The privacy notice keeps describing ads and analytics until the removal is deployed.
- Owner only: close or pause ad units in the AdSense account, check Search Console verification, deploy.
- Uncommitted work from other items touches `deploy/docker-compose.shattered-archive-experimental.yml` and
  `deploy/nginx/.annotated`.
- `2026-11-28_mobile-repo-public-readiness` edits the same `.dev` notice.

## Risks and unknowns

- How Search Console verifies the sites is unknown (no verification tag in either repository). If it uses the Analytics
  tag, a second method is needed first.
- Whether analytics figures are used anywhere else (reports, dashboards) is unknown.
- Production host values (environment overrides, files copied to the web root) were not read.
- Switching to the strict policy must not block anything the pages need (sign-in calls, websockets).

## Out of scope

Firebase Crashlytics, Performance and push in the mobile app (and Firebase Analytics there, which the mobile item removes).
Any other analytics or advertising provider. Redesigning pages beyond closing the gap left by the ad block.

## Decisions for the human

Answered 2026-11-28: analytics removed as well as ads; layout changes are fine.
