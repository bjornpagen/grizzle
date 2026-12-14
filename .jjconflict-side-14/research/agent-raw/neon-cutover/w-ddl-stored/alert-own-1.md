# ALERT w-ddl-stored#own-1 [data]

**Title:** TRUNCATE of a mutable table bypasses every judged law and stored-relation upkeep over it; a data step can commit stale derived rows and unmet containments.

**Where:** packages/engine/src/physical/ddl/rules.ts :: addCapture, addRowProbes; physical/ddl/immutable.ts :: addImmutableGuards; physical/ddl/recheck.ts :: addDataStepRecheck; sql/ast.ts :: transitionEvents.

**Trigger:** a custom migration's data step (runs as the owner, who holds TRUNCATE; immutable.ts dataStepBracket) runs `TRUNCATE "P"` where P is mutable and is (a) a holder of a stored derived relation D, or (b) the target of a containment held by row probes (plan.ts targetDischarge, holder `rows`) or read by a judge-held rule. The transaction commits; D's table keeps every derived row of the truncated rows (reads return them), and (b)'s source rows stand unmet.

**Evidence:** transitionEvents = insert/update/delete only, so no TRUNCATE capture; row-probe constraint triggers fire on insert/update/delete only; the only BEFORE TRUNCATE guard is the closed relations' (skips `relation.mutable`); the recheck refills only stored relations over closed relations and checks only rules reading a closed relation. PostgreSQL fires no INSERT/UPDATE/DELETE trigger on TRUNCATE, and judged laws install no FK that would make TRUNCATE refuse. docs/schema.md:1079-1081 accepts this for "a direct writer" because "no role may" truncate, but the owner's data step is a writer the docs say every law holds against, and grizzle already refuses the owner's TRUNCATE of a closed relation by construction.

**Fix (hard cutover):** every table a capture, row probe or upkeep reads, and every stored derived table, carries the closed relations' BEFORE TRUNCATE FOR EACH STATEMENT refusal; a data step empties such a table by DELETE, which is captured. Delete the docs caveat.

**Witness sketch:** stored derived D over mutable P plus a rows-held containment C into mutable P; as owner, dataStepBracket before, `TRUNCATE P`, checks, after, COMMIT. Expect D empty and COMMIT refused 23503 for C. Red at fb02f4a4: D keeps P's derived rows and COMMIT succeeds.
