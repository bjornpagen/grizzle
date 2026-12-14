# Verdicts: r-bind-4

Status: exhausted (Neon v2 out of output on thinking; no answer used) | Cost: $0.00

Reviewer and verifier: NCUT-b11, against the read-only tree at fb02f4a4 (packages/engine/src/sql/bind.ts read whole for the r-bind slices).

## Questions

| Q | Answer | Mechanism / finding |
|---|--------|---------------------|
| 1 | Holds | The binding never introduces a tuple id: Binder.written and tableEntry bind a ctid only where the statement already states `ctid = v` (bindingOf column `ctid`), and a TID read of that equality returns exactly the rows the equality admits; writtenNeeds only adds ctid to the scan's needed columns (no index-only scan). Whether a stated ctid survives a concurrent update (EvalPlanQual rechecks `ctid = v` and skips a moved row) is the statement writer's (physical/ddl/rules.ts, write/delete/unit.ts), outside this slice. A driven write target is read through its index at its bindings, its own conditions kept. |
| 2 | Holds | As r-bind-1 Q1. Here: the OR split (#armed) reads arm i beside NOT(arm_j IS TRUE) for j < i, so each admitted row is read once; arms hold only the read and enclosing values (ownRead); besideArm restates the access's conditions at the arm's identity fixes only. A point split's seeks are pairwise disjoint; a split's per-seek LIMIT (seekTake) applies only on a simple one-entry core of no membership whose ORDER BY reads the read alone, every condition reading the read moved into each seek. |
| 3 | Holds | Every alias is minted once from the advice scope (#alias, AdviceScope); a probe's plan level is named by its alias and its item by the inner alias it prints; a whole view read twice at a level is fenced under its written alias (#apart); a world view's body re-bound under its ViewScope mints its installation's names, a mismatch an ICE. Advice only constrains plan choice, so a wrong name would cost a plan, never a row. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---------|---------|----------|------------------|-------------|
| own-1 | A write target read at a tuple id can miss a row a concurrent transaction moved between the probe and the write | DISPROVED | data | `packages/engine/src/sql/bind.ts :: Binder.written (atTid) / tableEntry (atTid)`: The binding converts only a stated `<target>.ctid = <value>` into a TID read (bindingOf over the statement's own conjuncts; grep shows tupleId used only in writtenNeeds and the two atTid finds). The statement's rows are those of its own ctid equality whatever path reads them, so the binding changes no row; the concurrency soundness of a ctid-keyed write belongs to the code that writes it (physical/ddl/rules.ts removal loops, write/delete/unit.ts) under the unit lock the header names, not to this pass. | Drop |
