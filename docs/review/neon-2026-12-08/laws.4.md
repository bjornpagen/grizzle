# Neon review: the laws model and the law IR (call 4 of 4)

Call `laws.4`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer cut off at the output limit (finish_reason length); the findings below are those it wrote before the cut.

## Scope

- `packages/engine/src/laws/model/restate.ts`
- `packages/engine/src/laws/model/uniques.ts`

## Findings (verbatim)

1. **Broken, duplicated, untyped `variant` restatement (`packages/engine/src/laws/model/restate.ts`: `Scope`, `descRoster`, `rosterIn`, `restatedType`, `restatedExpr` case `"variant"`, `restatedArms`)**
   - **Why it matters:** `Scope` and `rosterIn` track only a flat `string | undefined` roster name (for `closedId`/`bit`), discarding variant structure (`descRoster` and `rosterIn` both return `undefined` for `"variant"`). That single weak representation causes four real bugs and violates *one implementation per concept*, *parse don't validate*, *no fallbacks*, and *exhaustive dispatch*:
     1. In `restatedExpr` (`case "variant"`), `if (e.op.kind !== "make") return { ...e, args }` skips restating `e.op.handle` on every non-`"make"` variant operation (arm tests, arm field projections) inside law selections and domain predicates.
     2. In `restatedExpr` (`case "variant"`), `each(e.args, own)` never passes arm field rosters into `"make"` arguments, and `rosterIn` returns `undefined` for `"variant"`, so untyped handle/set literals passed into `"make"` or compared against a projected arm field are left un-restated.
     3. Because `restatedExpr` could not restate variant ops, `restatedType` (`case "variant"`) invented a second `ExprDesc` walker, `restatedArms`, which erases `ExprDesc` to `unknown`, mutates via `Reflect.get(op, "handle")`, and re-parses with `decodeDesc("expr", ...)`. It has three bugs of its own: (a) `handle(own) ?? own` silently falls back to `own` for a brand-new handle instead of returning `undefined` (causing false matches when a renamed handle's old spelling is reused); (b) it rewrites `op.handle` on *every* nested `kind: "variant"` node with the outer variant's `t.roster

> **Verdict: ACCEPTED** (S-PLAN, small, P2). restatedExpr restates a variant op's handle only for `make` (laws/model/restate.ts:358-371), so a `field` op, which also names an arm handle (ir/desc.ts:495-499), keeps the old roster's handle. restatedArms (restate.ts:721-745) falls back to `handle(own) ?? own` for a new handle and applies the outer roster's mapping to nested variant ops. A draft can then judge a changed domain or law check unchanged, or churn one that did not change. At `packages/engine/src/laws/model/restate.ts:358`.
