---
type: proposal
title: Smaller archive expert answers with the same or better quality
slug: 2026-12-19_leaner-archive-expert-answers
created: 2026-12-19
state: active
data-classification: personal
---

# Smaller archive expert answers with the same or better quality

## Problem or opportunity

The Shattered Archive experts already do the computing in scripts (lookups, ranking, pricing, budget fitting), so the model computes
nothing and a repeat run takes about 250 ms. What an agent pays for is the text sent back, and it is large for a local model with a 32k
window.

Measured 2026-12-19 against the local site, in characters of JSON. "Full" is what `archive_ask` returns; "direct" is what an expert's
own tool returns (`leanResult` in `tools/archive-mcp/src/server.mjs`). At about 2.5 characters a token (the rate recorded in
`qwen-cli/src/history.ts`), the largest is about 7,200 tokens full and 5,300 direct.

| Question | Full | Direct | Guides in full | Facts in full |
|---|---|---|---|---|
| Best cleric gear for 60 eggs | 17,904 | 13,287 | 3,924 | 11,630 |
| What classes get Sanctuary | 8,194 | 5,107 | 3,572 | 3,774 |
| Orc shaman hp at 51 | 4,994 | 2,623 | 2,679 | 1,352 |
| Where to train at 15 as evil | 6,077 | 4,167 | 2,927 | 1,898 |
| Swords at level 30 or below | 5,216 | 3,796 | 1,798 | 2,602 |

- `archive_ask` still returns the route ranking, the trace and the guides. The comment above `leanResult` (2026-10-19) records that these
  made a model doubt its own call and helped fill the window.
- `compactResult` targets 18,000 characters and returns an answer over the target when its last shrink level does not fit.
- The live check (`scripts/live-check.mjs`) measures the full form, not what a direct tool sends.

## Proposed work

Maintain or improve the quality of responses, while reducing how much prompt the agent needs.

## Who benefits

Players asking game questions through an agent, and the owner running local models: more of the window stays free for the conversation.

## Constraints and known unknowns

Constraints:
- Quality must not drop. It is judged on the existing benchmark (`tools/model-bench`).
- Models run locally only, and GPU runs need the owner's go.

Known unknowns (open questions, nothing decided):
- How much of each answer does a model actually use? Not measured.
- Real token counts per answer for the models in use. Only characters were measured.
- Could `archive_ask` return the same lean form as a direct tool without losing quality?
- Could guidance be sent once per session instead of with each answer?
- Could a large plan answer give a short result first and the detail on request?
- Should each common question shape have a size limit that a test enforces?

## Related

- `Shattered-AI/.ai-plans/20261021-1816-dsl-context-tool-cost.md`: the cost of tool definitions and routing. This item is about the size
  of tool results. Its step 3 (a stable tool set) is still open.
- `Shattered-AI/tools/archive-mcp/src/runtime.mjs` (`compactResult`, shrink budgets) and `src/server.mjs` (`leanResult`, `MAX_CHARS`).
- On 2026-12-19 the best-gear answer had grown past the live check's 20,000 limit. Stating shared rules once and shortening the trace
  brought it back under; that was a fix for the limit, not this work.
