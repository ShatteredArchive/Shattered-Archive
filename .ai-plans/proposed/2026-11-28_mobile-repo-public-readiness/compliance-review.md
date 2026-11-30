# Compliance review: privacy, children and age rules, and the app stores

Item: item.md · Scope: scope.md · Researched: 2026-11-28 · Class: internal

**This is a research summary, not legal advice.** Much of it comes from law firm and trade summaries rather than the
enacted texts, and these rules have changed several times in 2026. Anything marked *unconfirmed* must be checked against
the primary source before it is relied on. A lawyer should confirm the legal positions.

Gaps found in the current app and notices are in `private/compliance-gaps.md` (git-ignored).

## Owner's decisions (2026-11-28)

| Subject | Decision |
|---|---|
| Audience | Adults: declare 18+, obey a store signal that says minor or supervised, require in the terms that the user is an adult where they live. Website builds ask for a one-time confirmation. The threshold is one setting, so it can change later. |
| Analytics, crash and performance data | Firebase Analytics removed. Crashlytics and Performance Monitoring off until the user opts in, with a switch in Settings. Push kept. Advertising ID permission removed. No Google advertising anywhere. |
| Distribution | Worldwide store submission later; website download only while it is prepared. |
| Privacy page | Updated inside this plan. |
| Which notice governs what | `shatteredarchive.com`: the C# web application. `shatteredarchive.dev`: the TypeScript projects (everything under `apps/`), the mobile app and, later, the Windows store app. Data a client sends to the C# service is covered by the `.com` notice, and the `.dev` notice points there. |

On changing the audience later: the Play target audience and Apple age rating are store forms that a later submission can
update. Widening to teens adds parental consent and teen data handling. Narrowing means handling people already admitted.

## What applies to a website download today, and what only to stores

| Subject | Website download | Google Play / Apple |
|---|---|---|
| GDPR and UK GDPR | Applies | Applies |
| COPPA | Applies if there is actual knowledge of a child under 13 | Applies the same way; a store age signal can supply that knowledge |
| US app store age laws | Written around stores (*unconfirmed* for direct downloads) | Apply |
| Store privacy forms, ratings, account deletion rules | Do not apply | Apply |
| Android developer verification | Applies to certified devices where enforced | Applies |

## The rules

### COPPA (United States, under 13)
- Covers services directed to children under 13, and operators with actual knowledge that they collect from one
  ([FTC](https://www.ftc.gov/legal-library/browse/rules/childrens-online-privacy-protection-rule-coppa)).
- Amended rule: effective 2025-06-23, compliance date 2026-04-22
  ([Federal Register](https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule)).
- For this app: it must not be directed at children, and when a signal or message shows a user is under 13, collection
  stops and what was collected is deleted.

### GDPR and UK GDPR
- Consent for a child to an online service: 16, which member states may lower to no less than 13
  ([Article 8](https://gdpr-info.eu/art-8-gdpr/)). An 18+ audience is stricter than this.
- Work it implies (from the regulation generally, not re-verified in this research): a named controller; a notice with
  purposes, legal bases, recipients, transfers, retention and rights; opt-in consent for analytics; access, export and
  deletion requests; processor terms with Google for Firebase; a record of processing; a breach process; and, if the
  controller is outside the EU or UK, whether a representative is needed.
- Open: who the controller is. A site name may not be enough.

### Age assurance and app store accountability laws

| Where | State on 2026-11-28 | What a developer does |
|---|---|---|
| Texas (SB 2420) | Enforceable; the appeals court lifted the block on 2026-06-04 and the Supreme Court refused to restore it on 2026-07-06. Merits undecided ([SCOTUSblog](https://www.scotusblog.com/2026/07/supreme-court-allows-texas-to-enforce-law-requiring-age-verification-and-parental-consent-on-app/)) | Rate the app and in-app purchases, tell stores of significant changes, use store age and consent data, then delete it |
| Utah | Developer duties from 2027-05-06 (one source says 05-07) ([Wiley](https://www.wiley.law/alert-Key-Developments-With-State-App-Store-Accountability-Acts-as-Texas-Act-Takes-Effect)) | Similar; private right of action |
| Louisiana | Delayed to 2027-07-01 ([Alston & Bird](https://www.alstonprivacy.com/louisiana-delays-app-store-accountability-effective-date-to-july-2027/)) | Act on store signals |
| Alabama | 2027-01-01; a court challenge is reported (*unconfirmed*) | Similar |
| California (AB 1043, amended by AB 1856) | Takes effect **2027-01-01**. The amendment is reported signed 2026-09-10 (*unconfirmed*; [bill text](https://leginfo.legislature.ca.gov/faces/billTextClient.xhtml?bill_id=202520260AB1856)) | Request the age signal (new downloads from 2027-01-01, earlier installs by 2027-07-01), treat it as actual knowledge, do not pass it on |
| Brazil | Digital child protection law in force 2026-03-17 | Use store age signals; Apple blocks unconfirmed users from 18+ apps |
| Australia, Singapore | Apple blocks unconfirmed users from 18+ apps ([Apple](https://developer.apple.com/news/?id=f5zj08ey)) | A developer may still have its own duty to confirm adults |

### Android developer verification
First enforced 2026-09-30 in Brazil, Indonesia, Singapore and Thailand, with global rollout planned for 2027: apps
installed on certified devices, website downloads included, must come from a verified developer
([Android Developers Blog](https://android-developers.googleblog.com/2026/06/android-developer-verification.html)).
This is an owner action that affects the current download.

## Store submission

### Google Play
- A privacy policy linked on the listing **and inside the app**, public and not a PDF
  ([policy](https://support.google.com/googleplay/android-developer/answer/9859455)).
- Data safety form that includes what third-party SDKs collect, Firebase installation ID among them
  ([policy](https://support.google.com/googleplay/android-developer/answer/10787469)).
- If accounts can be created: deletion from inside the app and a web link for requesting it
  ([policy](https://support.google.com/googleplay/android-developer/answer/13327111)).
- Advertising ID permission present only if intended
  ([policy](https://support.google.com/googleplay/android-developer/answer/6048248)).
- Target audience 18+, content rating questionnaire, foreground service declaration, sensitive permission justification.
- Play Age Signals API (beta, rolling out by region): use only for age-appropriate behaviour; reported not to be stored,
  profiled on or shared ([documentation](https://developer.android.com/google/play/age-signals/v3/use-age-signals-api),
  limits partly from secondary sources).

### Apple App Store
- Privacy policy link in App Store Connect **and in the app**; account deletion in the app if accounts can be created
  ([Guideline 5.1.1](https://developer.apple.com/app-store/review/guidelines/)).
- Privacy labels and the app's privacy manifest listing collected data.
- Declared Age Range API for age categories, and the significant change API for parental permission
  ([Apple](https://developer.apple.com/news/?id=f5zj08ey)).
- Age rating questionnaire (tiers 4+, 9+, 13+, 16+, 18+). A social media question and new descriptors are reported, the
  latter due by 2027-01-12 (*unconfirmed*, single source).
- Guideline 1.2: apps with user-generated content need filtering, reporting, blocking and published contact details.
  Whether game server chat shown by a client counts is a question to settle before submission.

### Both
- Trader status for EU distribution, export compliance for encryption, and current target API and SDK requirements were
  **not researched**.

## What this means for contributions

A change that adds or alters any of these updates the data inventory, the notices and the store answers in the same pull
request: data collected, stored or sent; a third-party SDK; a permission; a new address contacted; content shown from
other users; advertising. The pull request template asks, and a test compares the shipped SDK and permission lists with
the inventory. Contributor agreement records are personal data and are covered by the owner's notice.

## Not covered

US state consumer privacy laws such as California's CCPA (whether thresholds are met was not checked), accessibility
laws, advertising rules for the planned AdMob use, and tax or payment rules.
