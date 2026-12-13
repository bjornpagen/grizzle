/**
 * The one delete of a stored relation's rows, a served upkeep's (physical/ddl/rules.ts upkeepBlock) and a load's
 * refill's (physical/ddl/refill.ts keyedRefillOf) alike: an installed function of the relation's, `tidDeleterOf`, that
 * takes the rows to delete and deletes each where a cursor over its keyed read stands.
 *
 * @module
 */
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import type { Call, Expr, ObjectName, PlFunction } from "#compiler/sql/ast.ts"
import {
	and,
	call,
	col,
	derived,
	eq,
	objectName,
	qualifiedCall,
	select,
	simpleSelect,
	provedCore,
	target
} from "#compiler/sql/build.ts"
import { namedQuery } from "#compiler/sql/naming.ts"

/** The deleter of stored relation `relation` as its installation names it (identity.storedUpkeep, part `deleted`). */
export const tidDeleterIdentity = (relation: string) =>
	identity.storedUpkeep(relation, "deleted", [])

/** The deleter of stored relation `relation`, in its installation's schema `schema`. */
export const tidDeleterOf = (schema: string, relation: string): ObjectName =>
	objectName(schema, identifierOf(tidDeleterIdentity(relation)))

/** The deleter's one parameter: the rows to delete, of S's row type. */
const rowsParam = "rows"

/** The deleter's cursor, its block's own. */
const cursorName = "__c"

/**
 * The deleter `fn` of the stored table `table`, whose rows are of the row type `row` and keyed by `key`:
 *
 *   CREATE FUNCTION <fn>(rows <S>[]) RETURNS void … AS $$
 *   DECLARE __c CURSOR FOR SELECT p.c1, … FROM unnest(rows) AS g CROSS JOIN LATERAL
 *       (SELECT s.<k>, … FROM <S> AS s WHERE s.<k> = g.<k> AND … OFFSET 0) AS p (c1, …) FOR UPDATE OF p;
 *     __c_row record;
 *   BEGIN FOR __c_row IN __c LOOP DELETE FROM <S> WHERE CURRENT OF __c; END LOOP; END $$
 *
 * The DELETE's target is read only where the cursor stands: PostgreSQL plans `WHERE CURRENT OF` as a Tid Scan and no
 * other path (PostgreSQL 19, allpaths.c set_plain_rel_pathlist: "a TID scan path is forced … we return without adding
 * any other paths"; tidpath.c create_tidscan_paths), at every size of S, a plan made while S was empty included, so no
 * statement deletes S's rows by reading S whole. The cursor reads S by its key at each row given, a LATERAL read fenced
 * by OFFSET 0 so PostgreSQL plans it only as a probe parameterized by that row (sql/bind.ts deleteEach locks it through
 * the fence, PostgreSQL propagating the row mark). A row given that S no longer holds is no row of the cursor's.
 */
export const tidDeleterFunction = (
	fn: ObjectName,
	table: ObjectName,
	row: Extract<TypeRef, { readonly kind: "named" }>,
	key: NonEmptyReadonlyArray<string>
): PlFunction => {
	const given = "g"
	const stored = "s"
	const probe = "p"
	const probed = namedQuery(
		{
			...simpleSelect(
				key.map((k) => target(col(stored, k))),
				[{ kind: "table", table, alias: stored }],
				[and(mapNonEmpty(key, (k) => eq(col(stored, k), col(given, k))))]
			),
			fence: "barrier"
		},
		key.map((_, i) => `c${i + 1}`)
	)
	return {
		kind: "createFunction",
		advice: noAdvice,
		language: "plpgsql",
		runsUnder: "closedPath",
		name: fn,
		params: [{ name: rowsParam, type: { ...row, array: true } }],
		returns: "void",
		volatility: "VOLATILE",
		parallel: "UNSAFE",
		security: "DEFINER",
		body: {
			declare: [],
			body: [
				{
					kind: "deleteEach",
					cursor: cursorName,
					query: select(
						provedCore(
							"keyed",
							key.map((_, i) => target(col(probe, `c${i + 1}`))),
							[
								{
									kind: "joins",
									first: {
										kind: "function",
										call: call("unnest", [{ kind: "plVar", name: rowsParam }]),
										alias: given,
										columns: { kind: "named", names: [], ordinality: false },
										lateral: false,
										rows: "operand"
									},
									steps: [{ kind: "cross", source: derived(probed, probe, true) }]
								}
							],
							[]
						)
					),
					lockOf: probe,
					table
				}
			]
		}
	}
}

/** The call of the deleter `fn` over the rows `rows`, an array of S's row type: `<fn>(<rows>)`. */
export const tidDeleted = (fn: ObjectName, rows: Expr): Call =>
	qualifiedCall({ kind: "qualified", schema: fn.schema, name: fn.name, volatility: "VOLATILE" }, [
		rows
	])
