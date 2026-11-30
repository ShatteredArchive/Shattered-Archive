---
type: proposal
title: Remove Google advertising and website analytics from every site and app
slug: 2026-11-28_remove-google-ads
created: 2026-11-28
state: proposed
data-classification: internal
---

# Remove Google AdSense, AdMob and all other Google advertising from every site and app

## Problem or opportunity

The owner is no longer pursuing the Google advertising relationship.

## Proposed work

Owner's words (2026-11-28): "I would like to remove all references to google admob, and all references to google ads
through all the sites."

## Who benefits

The owner; visitors (no ad requests or ad identifiers); the privacy notices and store answers get simpler.

## Constraints and known unknowns

Where references were found on 2026-11-28 (a text search, not a review):

- Scrum Poker client: the ad slot component, its test and config, styles, its mount in the app.
- `deploy/`: the landing page and its script, `privacy.html`, both compose files (ad build arguments), nginx edge and
  include files (including `security-headers-ads.conf` and robots files), folder indexes, `docs/scrum-poker.md`.
- DSL repository `nginx/shattered_archive.site` (the host rules for `shatteredarchive.dev`, with `ads.txt` and the ad
  content security policy) and `nginx/TRAFFIC-FLOW.md`. Other matches in that repository are game text.
- Mobile repository: no ad code. AdMob appears only as "planned" in the `.dev` privacy notice.

Decided 2026-11-28:

- **Website analytics goes too.** Owner's words: "I don't really need analytics unless it has serious downsides to my site
  SEO". No ranking downside was found: Google has said Analytics is not a ranking signal
  ([Search Engine Roundtable](https://www.seroundtable.com/google-analytics-implementations-does-not-affect-seo-32926.html)).
  This matters also because the European consent message is delivered by the AdSense tag.
- **Layout changes are fine.**
- Crashlytics and Firebase push in the mobile app are not affected.

Things to settle:
- The privacy notice must keep describing ads until the removal is deployed.
- Content security policies should get narrower when the ad origins go.
- Owner-only steps: close or pause the ad units in the AdSense account, remove ad values from environment files, deploy.
- Whether the word "ads" in `PRIVACY.md` ("no advertising") needs any change.

## Related

`2026-11-28_mobile-repo-public-readiness` (its Phase 2 updates the same `.dev` privacy notice, and its Phase 7 removes
the advertising ID permission from the app).
