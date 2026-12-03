---
topic: "Estimates and calculators that run over more than one stage (a reclass, a level band, a phase of a build)"
prefix: STAGED
applies-when: "estimate, calculator, simulator, reclass, base class, per-level gain, hit points, mana, projection, stage, phase, typed override"
---

### STAGED-01 A figure that spans two stages uses one stage's inputs for the other
- Applies when: a total is the sum of stages that differ in a rule or an input (a base class and the class it is reclassed into, early and late level bands), or the user can state a value for a stage.
- Edge case: the inputs of the stage the user picked (its attributes, its range, a typed average, a bonus estimated for it) are applied to the earlier stage as well, or a blank stage choice silently extends the later stage's rule over every level. The total looks plausible and is wrong.
- Required behaviour: every input that depends on the stage is taken per stage; a typed value belongs to one stage only; a missing stage choice (no reclass level, no base class) gives no total and says what is missing; the handover point (an odd reclass level, which rounds the level down) is computed once and pinned by a test.
- Verify: a test with two stages whose inputs differ asserts each stage's share of the total and that changing one stage's input leaves the other's share unchanged; a request with the stage choice missing is asserted to give no total.
- Origin: 2026-11-18_csharp-items-simulator-and-comparison
