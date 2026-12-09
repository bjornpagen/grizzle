# Neon review: the laws model and the law IR (call 2 of 4)

Call `laws.2`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/engine/src/laws/model/model.ts (lines 1079 to 2251; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Silent law loss and immediate/deferred split-brain when merging `ForeignKey` plans (`packages/engine/src/laws/model/model.ts`: `Specializer.run`, `Specializer.#firstLaws`)**
   - **Why it matters:** `#name` names

> **Verdict: REJECTED**. Each plan pushes its law onto the merged FK entry (laws/model/model.ts:1284-1302, #firstLaws at :1534), so no law is lost. Deferral of rule and cycle FKs depends only on relation, target and columns. Explicitly deferred or immediate FKs come from family axes, whose containments ride the axis FK (laws/model/plan.ts:2585-2588), and what remains of the identity question is laws.1 finding 4. At `packages/engine/src/laws/model/model.ts:1284`.

> **Status:** wrong — each plan pushes its law onto the merged foreign key's entry (laws/model/model.ts Specializer.run; #firstLaws seeds a family axis's laws), so no law is lost, and a rule or cycle foreign key's deferral is read off its relation, target and columns alone, so two plans of one key never split it immediate and deferred; what remains of its identity is laws.1 #4.
