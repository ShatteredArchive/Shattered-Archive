# Tech plan: Remove Google advertising and website analytics

Item: item.md · Scope: scope.md · Planned against: `release/dev` @ a2d812d · Date: 2026-11-28
Standards: `docs/standards/{typescript,javascript,scss}.md`  ·  Data classification: internal
Edge-case catalog: privacy-compliance, local-only-features  ·  Classifiers added (user-approved): none

## Goal

No page or app of the project requests anything from Google's advertising or analytics services, no file configures it,
and the published notices say so.

## Out of scope

Mobile Firebase (the mobile item handles it). Another analytics or ad provider. Page redesign beyond closing the gap.

## Workflows (before and after)

### W1 — Loading a public `.dev` page        changed by: Phases 1, 2

Before (`deploy/site.js:79-137`, `apps/scrum-poker-client/src/main.tsx:12`, `App.tsx:65`)

```mermaid
flowchart TD
  P["page loads"] --> A{"ad values configured?"}
  A -->|"yes"| G["Google ad script and consent message"]
  P --> M{"analytics id set?"}
  M -->|"yes"| T["Google Analytics tag"]
  P --> C["content"]
```

After

```mermaid
flowchart TD
  P["page loads"] --> C["CHANGED content only"]
  C --> S["CHANGED strict security policy, no Google origins"]
```

## Standards applied

TypeScript and JavaScript: no new code beyond removals; existing formatting kept; package tests run through the package
script. CSS: delete rules whose only user is removed.

## Edit map

| File | Line(s) | Anchor | Change | Phase |
|---|---|---|---|---|
| `apps/scrum-poker-client/src/features/shared/{AdSlot.tsx,AdSlot.test.tsx,ad-config.ts,analytics.ts}` | whole | | Delete | 1 |
| `apps/scrum-poker-client/src/App.tsx` | 3, 65, 68-72 | `AdSlot`, `this page carries a Google ad unit` | Remove import, mount, comment | 1 |
| `apps/scrum-poker-client/src/App.css` | 515-569 | `.sp-ad` | Delete rules | 1 |
| `apps/scrum-poker-client/src/main.tsx` | 5, 12 | `initAnalytics` | Remove | 1 |
| `apps/scrum-poker-client/vite.config.ts` | 26-36 | `__SP_AD_CLIENT__`, `__SP_GA_ID__`, `__SP_DEV__` | Remove the unused defines | 1 |
| `apps/soulsteel-client/src/features/shared/analytics.ts`, `main.tsx` | whole; 5, 11 | `initAnalytics` | Delete and remove | 1 |
| `apps/soulsteel-client/vite.config.ts` | 26 | `__SS_GA_ID__` | Remove | 1 |
| `deploy/scrum-poker-client.Dockerfile` | 44-65 | `ARG VITE_AD_CLIENT` | Remove build arguments | 1 |
| `deploy/soulsteel-client.Dockerfile` | 42-52 | `ARG VITE_GA_ID` | Remove build argument | 1 |
| `deploy/docker-compose.yml` | 45-68, 456-475, 532-537 | `NGINX_CSP_SCRUM_FILE`, `VITE_AD_CLIENT` | Remove values and variables | 1, 2 |
| `deploy/docker-compose.shattered-archive-experimental.yml` | 55-69, 747-766, 852-856 | `NGINX_CSP_SCRUM_FILE`, `SCRUM_AD_CLIENT` | Same | 1, 2 |
| `deploy/nginx/edge-subdomains.conf` | 607-624, 705-726, 774-782 | `${NGINX_CSP_SCRUM_FILE}` | Include `security-headers.conf` directly; update comments | 2 |
| `deploy/nginx/includes/security-headers-{ads,analytics}.conf` | whole | | Delete | 2 |
| `deploy/nginx/includes/{landing-page,robots-scrum-poker,robots-disallow-all,security-headers,tls-dev}.conf` | landing-page 5-38 | `ads.txt`, `Mediapartners-Google` | Remove `ads.txt` and ad crawler rules; fix comments | 2 |
| `deploy/index.html` | 60-100, 366-445, 540-542, 682-695, 774-800 | `Content-Security-Policy`, `.sa-ad-band`, `Ads by Google` | Strict policy; remove band, styles, text | 2 |
| `deploy/site.js` | 1-137 | `AD_CONFIG`, `GA_ID` | Keep only the WebMCP block and a header that describes it | 2 |
| DSL `nginx/shattered_archive.site` | 40-56, 357-545, 1171-1190 | `ads.txt`, `Content-Security-Policy` | Remove `ads.txt` on both domains; strict `.dev` policy; ad crawler rules | 2 |
| DSL `nginx/TRAFFIC-FLOW.md` | 180-238 | `### ads.txt` | Remove | 2 |
| DSL `Server/Server.Web.Public/wwwroot/robots.txt` | 25-27 | `Mediapartners-Google` | Update comment | 2 |
| `deploy/privacy.html` | 291-444, 445-556, 635-745 | `Advertising and analytics`, `Google AdMob`, `Your choices` | Remove ad and web analytics text; keep mobile Firebase rows true to the build | 3 |
| `docs/scrum-poker.md` | 132-160 | `## The ad slot` | Remove | 3 |
| `PRIVACY.md` | 85-110 | `advertising` | Check it still reads true | 3 |
| `.ai-context`, `.annotated` | | | Entries for touched folders | 1, 2, 3 |

## Edge cases

| Id | Classifier | Condition | Required behaviour | Covered by |
|---|---|---|---|---|
| PV1 | PRIVACY-01 | Notice text changes with the removal | Ad text removed only after the removal is live | 4.3 |
| L2 | LOCAL-02 | Compose and nginx files shared by both stacks | Both compose files render a valid configuration | 2.8 |
| E1 | - | A host environment file still names a deleted policy | The include is fixed in the config, so old variables do nothing | 2.1, 2.8 |
| E2 | - | The strict policy blocks sign-in calls or websockets | Scrum Poker rooms and Soulsteel sign-in still work | 2.9 |
| E3 | - | Search Console verified through the Analytics tag | A second method exists before the tag goes | 4.1 |
| E4 | - | `site.js` is shared with the agent tools | The WebMCP tools still register | 2.7 |
| E5 | - | The same landing files are served by more than one host from a web root | All copied files are listed for the owner's deploy | 4.2 |
| E6 | - | A removed ad block leaves a gap or a broken band | Layout closes up on desktop and phone widths | 1.4, 2.9 |

Classifiers not applicable: PRIVACY-02, PRIVACY-03 (no native app change here); LOCAL-01, -03, -04, -05 (no local-only
feature, project or developer address).

## Verification toolbox

```
pnpm --filter @shatteredarchive/scrum-poker-client test
pnpm --filter @shatteredarchive/scrum-poker-client build
pnpm --filter @shatteredarchive/soulsteel-client test
pnpm --filter @shatteredarchive/soulsteel-client build
pnpm typecheck
node scripts/check-jest-workers.mjs
git grep -nIiE "adsense|admob|adsbygoogle|googlesyndication|doubleclick|googletagmanager|google-analytics|gtag\(|ads\.txt|Mediapartners" -- . ":!.ai-plans*" ":!.pr*" ":!*lock*"
docker compose -f deploy/docker-compose.yml config --quiet
docker compose -f deploy/docker-compose.shattered-archive-experimental.yml config --quiet
node scripts/check-doc-impact.mjs <item folder>
```

## Phases

### [ ] Phase 1 — Scrum Poker and Soulsteel clients

Goal: neither client contains or can be configured with ad or analytics code.
Depends on: nothing
Workflow: W1

Work
- [ ] 1.1 Delete the four Scrum Poker modules and remove their import, mount, comment, styles and `initAnalytics` call.
- [ ] 1.2 Delete Soulsteel `analytics.ts` and its call.
- [ ] 1.3 Remove the defines in both `vite.config.ts` files and the build arguments in both Dockerfiles and compose files.
- [ ] 1.4 UI check: Scrum Poker landing page at 1280 px and 390 px wide; shots `phase-01_scrum-landing.png`,
      `phase-01_scrum-landing-phone.png`. (E6)
- [ ] 1.5 Tests: the deleted component's test goes with it; the existing tests of both packages stay green. No new test:
      removal only, proven by the search of 1.S.
- [ ] 1.6 Docs and indexes: entries of `features/shared/` and both app roots.

Sign-off
- [ ] 1.S Exit gate: build, typecheck and tests of both packages; no match for the search terms under `apps/`; the built
      bundles contain no Google ad or analytics host; recorded in test-results.md

State on exit: clients clean. Servers still send the permissive policies.

### [ ] Phase 2 — Landing page and edge configuration

Goal: no server configuration allows or serves anything for Google ads or analytics.
Depends on: Phase 1
Workflow: W1

Work
- [ ] 2.1 `edge-subdomains.conf`: include `security-headers.conf` directly where the three variables were; remove the
      variables from both compose files. (E1)
- [ ] 2.2 Delete the two permissive policy includes.
- [ ] 2.3 Remove `ads.txt` and the ad crawler rules in the repo includes; fix comments that name the removed files.
- [ ] 2.4 `index.html`: policy meta tag limited to `'self'`; remove the band, its styles and the footer sentence.
- [ ] 2.5 `site.js`: keep the WebMCP block only.
- [ ] 2.6 DSL host edge: remove `ads.txt` from both domains, make the `.dev` policy strict, remove ad crawler rules;
      `TRAFFIC-FLOW.md` and the `.com` `robots.txt` comment.
- [ ] 2.7 Open the landing page and confirm the two WebMCP tools register and no script error appears. (E4)
- [ ] 2.8 Both compose files pass `config --quiet`; `nginx -t` in the running edge container passes. (L2, E1)
- [ ] 2.9 UI and behaviour check on the local stack: landing page (`phase-02_landing.png`), a Scrum Poker room joins and
      votes, Soulsteel signs in; no policy violation in the console and no request to a Google host. (E2, E6)
- [ ] 2.10 Docs and indexes: `deploy/`, `deploy/nginx/`, `includes/` entries.

Sign-off
- [ ] 2.S Exit gate: 2.7 to 2.9 recorded; the repository search is clean apart from notices and docs left for Phase 3;
      doc-impact resolved; the After diagram of W1 matches

State on exit: code and configuration clean. Notices still describe ads.

### [ ] Phase 3 — Notices and documents

Goal: no notice or document describes advertising or website analytics that no longer exists.
Depends on: Phase 2
Workflow: none

Work
- [ ] 3.1 `deploy/privacy.html`: remove the AdSense, web analytics, blocking and AdMob text, the table of sites, related
      cookie rows and choices. Mobile Firebase rows stay as the shipped app behaves. Update the date.
- [ ] 3.2 `docs/scrum-poker.md`: remove the ad slot section. Check `PRIVACY.md`.
- [ ] 3.3 UI check of the notice at both widths; shot `showcase_01_privacy.png`.
- [ ] 3.4 Final shots `showcase_02_landing.png`, `showcase_03_scrum-poker.png`.
- [ ] 3.5 Docs and indexes: as touched.

Sign-off
- [ ] 3.S Exit gate: the repository search of the toolbox returns nothing in both repositories (game text aside);
      doc-impact resolved

State on exit: ready to deploy.

### [ ] Phase 4 — Deployment and account steps

Goal: production no longer serves or requests anything for ads or analytics.
Depends on: Phase 3
Workflow: none

Work
- [ ] 4.1 (owner) In Search Console, confirm ownership does not depend on the Analytics tag; add a DNS record first if it
      does. (E3)
- [ ] 4.2 (owner) Deploy images, nginx configuration, and `index.html`, `site.js`, `privacy.html` to the web root; remove
      ad and analytics values from the production environment. (E5)
- [ ] 4.3 Deploy the notice in the same release as the removal, not before it. (PV1)
- [ ] 4.4 (owner) Close or pause the ad units in the AdSense account; remove the Analytics property if unwanted.
- [ ] 4.5 With the owner's go, read the public pages and `ads.txt` addresses: no ad or analytics host, `ads.txt` gone.
- [ ] 4.6 Docs and indexes: None - deployment only.

Sign-off
- [ ] 4.S Exit gate: production read-back recorded in test-results.md

State on exit: done, awaiting the owner's sign-off.

## Risks and rollback

- Ad revenue and traffic figures stop. Reversible only by restoring the code and redoing the account setup.
- A deleted policy file that production configuration still names would stop nginx starting; E1 avoids it.
- Uncommitted work from other items shares the experimental compose file: edit surgically.
- The mobile item edits the same notice; whichever ships second rereads it.

## Plan amendments

None.

## Progress log

- 2026-11-28: plan written.

## Plan sign-off

- [ ] Every phase above is ticked (work, sign-off and heading boxes)
- [ ] `node scripts/check-doc-impact.mjs <item folder>` reports 0 unresolved
- [ ] The After diagram matches; it is recorded in the `deploy/` index notes, as no developer doc covers page loading
- [ ] Owner sign-off recorded: Signed off by the user on <yyyy-mm-dd>
