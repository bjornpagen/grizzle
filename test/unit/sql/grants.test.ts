/**
 * The grants law (sql/grants.ts ungrantedColumns): a statement served under a role reads and writes only what the
 * role's grants cover (physical/ddl/roles.ts RoleGrants), column grants included, so a statement PostgreSQL would refuse
 * with 42501 is an internal compiler error where it is emitted (sql/emit.ts Emitting `served`), never a refusal in
 * production: test/pg/live/errors' edit of a held note was refused "permission denied for table note" when the binding
 * read a column-granted writer's target at its tuple id, a system column PostgreSQL checks against the table's SELECT
 * alone.
 *
 * The box: T(a, b) and V, a view of the role's over it; the role holding each of SELECT, INSERT, UPDATE and DELETE on T
 * not at all, by a column grant (SELECT and INSERT of a, UPDATE of b; DELETE has none, a table privilege alone) or on the
 * table; and one served statement: a read of a, b or T's tuple id, an UPDATE setting a or b, a DELETE, an INSERT of a or
 * b, or a read of V's column or tuple id. Every case, 810.
 *
 * Oracle: PostgreSQL's privilege rules restated (grants.fixtures.ts refusedOf): a column needs its privilege on the
 * table or the column, a tuple id the table's SELECT, a DELETE the table's DELETE, and a view's column nothing of the
 * role's, read with the view owner's rights.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { ungrantedColumns } from "#compiler/sql/grants.ts"
import {
	catalog,
	type GrantsCase,
	grantsCaseGen,
	grantsOf,
	refusedOf,
	statementOf
} from "#test/unit/sql/grants.fixtures.ts"

type Feature = "refused" | "held" | "a tuple id refused" | "a view's column"

/** A served statement's columns outside its role's grants are exactly those PostgreSQL would refuse. */
export const aServedStatementReadsAndWritesOnlyWhatItsRolesGrantsCover = property.exhaust(
	finite(grantsCaseGen),
	{
		box: "T(a, b) and its view V, each privilege on T held not at all, by a column grant or on the table, and a read of a, b or the tuple id, an UPDATE or INSERT of a or b, a DELETE, or a read of V",
		needs: {},
		situations: ["refused", "held", "a tuple id refused", "a view's column"],
		check: (_, k: Case<Feature>) => (c: GrantsCase) =>
			Effect.sync(() => {
				const expected = refusedOf(c)
				k.note(expected.length > 0 ? "refused" : "held")
				if (c.shape.kind === "read" && c.shape.column === "ctid" && expected.length > 0) {
					k.note("a tuple id refused")
				}
				if (c.shape.kind === "view") {
					k.note("a view's column")
				}
				assert.deepEqual(
					ungrantedColumns(statementOf(c.shape), catalog, grantsOf(c)),
					expected,
					`${Formatter.format(c)}: the law refuses exactly what PostgreSQL would`
				)
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's privilege rules restated: a column needs its privilege on the table or the column, a tuple id the table's SELECT, a DELETE the table's DELETE, a view's column nothing of the role's"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/roles.ts",
				original: '\theld !== undefined && (held.kind === "table" || held.columns.has(column))\n',
				replacement: "\theld !== undefined\n",
				why: "A column grant read as covering every column, its tuple id among them: the binding's tid read of a column-granted writer's target, which PostgreSQL refuses 42501, passes the law."
			},
			{
				file: "packages/engine/src/sql/grants.ts",
				original: '\t\t\t\tif (held?.get("DELETE")?.kind !== "table") {\n',
				replacement: "\t\t\t\tif (held === undefined) {\n",
				why: "A DELETE judged by whether the role holds anything of the table: a role holding no DELETE of it, but SELECT, deletes past the law."
			},
			{
				file: "packages/engine/src/sql/grants.ts",
				original: "\t\tif (table === undefined || catalog.view(key) !== undefined) {\n",
				replacement: "\t\tif (table === undefined) {\n",
				why: "A view's column judged as its table's: a role reading its own view, with the view owner's rights, is refused where SELECT of the table is none of its."
			}
		]
	}
)
