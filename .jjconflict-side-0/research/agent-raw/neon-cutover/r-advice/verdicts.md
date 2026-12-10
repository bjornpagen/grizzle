# Verdicts: r-advice

Status: exhausted (Neon v2 out of output on thinking; no answer used) | Cost: $0.00

Reviewer and verifier: NCUT-b11, against the read-only tree at fb02f4a4 (packages/engine/src/sql/bind.ts read whole for the r-bind slices).

## Questions

| Q | Answer | Mechanism / finding |
|---|--------|---------------------|
| 1 | Holds | Advice (sql/advice.ts printAdvice) is printed from the bound plan whose aliases the same pass printed into the SQL; identifiers are quoted as pgpa_scanner reads them (ident: bare only lowercase non-tag names). pg_plan_advice only constrains path choice, so a target it cannot match costs a plan, never a row or an error; transactionAdvice resolves every index request against the installation or refuses at compile (UninstalledIndex). Atoms of unsent statements name aliases the scope minted once, so they target no relation of another statement. |
| 2 | Holds | print-once inlines a CTE exactly where PostgreSQL would (printableInPlace: NOT MATERIALIZED, or read once and planner-materialized; a SELECT; no VOLATILE call; never in a recursive WITH or one read by name through a met-rows/enclosing source), copying the query per reference as inline_cte does. pull-up flattens only a plain FROM-list item, not LATERAL, not a join-chain source, of one core with no WITH/ORDER/LIMIT/OFFSET/DISTINCT/GROUP/HAVING and no aggregate/window/SRF/VOLATILE target, each placeholder or sublink target read exactly once, hygienic names, and aggregates over outer-only targets kept (anchored). |
| 3 | Holds | Advice and fences never change a statement's meaning, so a generic plan is valid for every parameter value; the binding's value-dependent folds (foldedConstant, contradictoryClass, outsideRange, gates) fold only constants and leave a parameter `open`, never a fact decided at one value; the empty-arm rewrite keeps each placeholder read (foldedText, beneathEmpty). |

## Findings

No finding: every question holds (mechanisms above).
