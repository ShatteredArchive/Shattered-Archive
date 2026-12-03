---
topic: "What public pages say: wording, hints, links and what of the Archive's own bookkeeping they show"
prefix: PUBPAGE
applies-when: "Razor view, public page, page text, note, hint, tooltip, help text, label, link, changes page, history, audit, Server.Web.Public/Views"
---

### PUBPAGE-01 A public page gains explanatory text or internal bookkeeping the owner has not seen
- Applies when: work adds or rewords a blurb, hint, tooltip, label, heading or link on a public page, or shows data the Archive keeps about its own work (what changed between runs, when it was fetched or reconciled).
- Edge case: wording or a view the owner never saw ships as "end-user documentation" or as a by-product of recording something; picking it from an option list does not show how it reads on the page.
- Required behaviour: show the exact wording (or a screenshot) and get a yes before adding it; no explanatory text by default; change tracking stays in git or the agent API unless a public view of it is asked for.
- Verify: the plan names every new string and view with the owner's yes; a screenshot of each changed page is shown to the owner.
- Origin: 2026-11-30_dsl-item-search-new-fields-and-keywords
