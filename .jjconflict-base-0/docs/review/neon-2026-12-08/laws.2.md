# Neon review: the laws model and the law IR (call 2 of 4)

Call `laws.2`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/engine/src/laws/model/model.ts (lines 1079 to 2251; the rest of the file is reviewed in another call)`

## Findings (verbatim)

1. **Silent law loss and immediate/deferred split-brain when merging `ForeignKey` plans (`packages/engine/src/laws/model/model.ts`: `Specializer.run`, `Specializer.#firstLaws`)**
   - **Why it matters:** `#name` names

> **Verdict: REJECTED**. Each plan pushes its law onto the merged FK entry (laws/model/model.ts:1284-1302, #firstLaws at :1534), so no law is lost. Deferral of rule and cycle FKs depends only on relation, target and columns. Explicitly deferred or immediate FKs come from family axes, whose containments ride the axis FK (laws/model/plan.ts:2585-2588), and what remains of the identity question is laws.1 finding 4. At `packages/engine/src/laws/model/model.ts:1284`.

> **Status:** fixed 88d92d78 (the split half; the rejection was wrong there) — no law is lost: each plan pushes its law onto the merged foreign key's entry (laws/model/model.ts Specializer.run; #firstLaws seeds a family axis's laws). But two plans of one key did split it: a stated containment into a target whose every field it references is immediate under the schema-wide rule, while a rule over a query whose part is that very key, routed to its parts' foreign keys, plans it deferred, two merge entries of one name, and the compile stopped on a Defect. partsKey now keys a foreign key by its columns and its target's, never its deferral, the merged one immediate where any plan of it is (laws.1 #4).
