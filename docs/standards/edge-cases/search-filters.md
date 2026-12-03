---
topic: "Search filter forms: fields on the page, the query they send and the server that applies them"
prefix: FILTER
applies-when: "search filter, suggestion box, type-ahead, pick list, filter field, query parameter, FilterViewModel, ApplyFilters, item search, minimum and maximum fields, sort option, model binding"
---

### FILTER-01 A filter field is on the page but the server never applies it
- Applies when: a filter form gains, renames or keeps a field that is sent to a server that narrows results.
- Edge case: the field is in the view, in the script's list of ids and in the view model, but the function that applies the filters never reads it, so a search on that field alone returns everything. Nothing fails, so it goes unnoticed (the item search's Material field).
- Required behaviour: every field the page sends has a server rule that excludes something, and a test that proves it.
- Verify: one test per field over a small data set where that field alone must remove at least one item and keep at least one; a script test that every id in the script's list exists in the view.
- Origin: 2026-11-18_csharp-items-simulator-and-comparison

### FILTER-02 An unreadable number binds to null and is silently ignored
- Applies when: a numeric filter or option comes from a text box and is bound by the framework (`int?`, `double?`).
- Edge case: text that is not a number binds to null, so the filter is dropped and the page shows results that do not match what the user typed, with no message.
- Required behaviour: the server refuses the request with a message naming the field, or the page says the value was not used; a number outside the allowed range is handled the same way.
- Verify: a request with non-numeric text and one out of range for each numeric field, asserting the refusal or the notice.
- Origin: 2026-11-18_csharp-items-simulator-and-comparison

### FILTER-03 A suggestion box matches only a name and cuts its list without saying so
- Applies when: a type-ahead or pick-list box finds items by what the person types and lists a bounded number of them (the compare name box).
- Edge case: the box matches only the item's name or keywords and stops at a small cap, so typing the name of a kind ("axe", a slot such as "wield") lists a few of that kind and never the ones whose name lacks the word (a hatchet), and nothing says the list was cut. The person types much more than they should have to, or concludes the data holds nothing.
- Required behaviour: the box also matches the item's kind (slot, type, and the words the game uses for them); the limit holds the whole of the commonest kind, and when a list is still cut the answer carries the true total and the page says how many are shown of how many.
- Verify: for every kind in the data, typing it lists every item of that kind, or the note gives the true total (a test over the real data or a made-up set with one item whose name lacks the word, plus a case over the limit asserting the total).
- Origin: 2026-11-18_csharp-items-simulator-and-comparison
