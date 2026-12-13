/**
 * The one DELETE of a stored relation's rows by their tuple ids, a served upkeep's (physical/ddl/rules.ts upkeepBlock)
 * and a load's refill's (physical/ddl/refill.ts keyedRefillOf) alike.
 *
 * @module
 */
import type { Delete, ObjectName, OperandSelect } from "#compiler/sql/ast.ts"
import { col, derived, eq } from "#compiler/sql/build.ts"

/** The target's alias in a tuple-id DELETE. */
const targetAlias = "r1"

/**
 * The DELETE of `table`'s rows at the tuple ids `tids` delivers (its one column `c1`), read under `ids`:
 *
 *   DELETE FROM <S> AS r1 USING (<tids>) AS <ids> (c1) WHERE r1.ctid = <ids>.c1
 *
 * `tids` finds each id by a keyed probe of S at a row of its source, so its estimate is its source's, and its target's
 * one read is a Tid Scan nested in it (TID Cond: ctid = <ids>.c1), each row fetched by its id: no plan reads S whole,
 * whatever S holds. Every installed upkeep's DELETE plans so with advice absent (lane BULK-D's measure of the 11 on
 * real13's installation, 2026-12-13); a source of no such estimate, an array of ids the planner guesses at 10
 * (selfuncs.c estimate_array_length), is what a Seq Scan beside a Hash Join may take, and no caller states one.
 */
export const tidDelete = (table: ObjectName, tids: OperandSelect, ids: string): Delete => ({
	kind: "delete",
	with: { kind: "none" },
	table,
	alias: targetAlias,
	using: [derived(tids, ids, false)],
	where: [eq(col(targetAlias, "ctid"), col(ids, "c1"))],
	returning: []
})
