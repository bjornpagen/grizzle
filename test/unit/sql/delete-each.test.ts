/**
 * A deleteEach (sql/ast.ts PlStatement `deleteEach`): the rows of a table its cursor's query reaches, each deleted at its
 * tuple id by DELETE WHERE CURRENT OF, the one Tid Scan PostgreSQL plans of it. The binding resolves the alias the
 * cursor locks to the one item of its query's top level that reads the table, a fenced LATERAL derived table of its
 * probe here, as the bound query names it; the block's print declares the cursor FOR UPDATE OF that alias and its row,
 * then loops, deleting WHERE CURRENT OF the cursor. A query that reads the table at two items of its top level is an
 * internal compiler error, its lock naming neither. A deleteEach in a `guarded` of the block's top level is the block's
 * level, its cursor declared by the block, and the guard printed BEGIN … EXCEPTION WHEN SQLSTATE … THEN … END; one in
 * a guarded nested in an IF is an internal error, no block declaring its cursor.
 *
 * Over the binding's catalog (bind.fixtures.ts): S's rows, each probing T at its key in a fenced LATERAL derived table,
 * or T read beside that probe again.
 *
 * Oracle: L2's item 206, C's and A's agreed shape (PostgreSQL 19 allpaths.c, a CurrentOfExpr's relation by its tid).
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import type { PlBlock, PlStatement, Select } from "#compiler/sql/ast.ts"
import { bindBlock, keyedReads } from "#compiler/sql/bind.ts"
import { col, derived, eq, keyedSet, lit, objectName, operandSelect, select, table, target } from "#compiler/sql/build.ts"
import { AdviceScope } from "#compiler/sql/naming.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { fenced } from "#compiler/sql/pull-up.ts"
import { throwsDefect } from "#test/support/assert.ts"
import { catalog } from "#test/unit/sql/bind.fixtures.ts"

type Situation = "the probe locked" | "the table read twice" | "guarded" | "guarded in an IF"

const situations = [
	"the probe locked",
	"the table read twice",
	"guarded",
	"guarded in an IF"
] as const satisfies ReadonlyArray<Reached<Situation>>

const t = objectName("app", "t")

/** T's row at S's key, fenced, as a LATERAL derived table `p`. */
const probe = derived(
	fenced(
		operandSelect(keyedSet([target(col("t", "a"))], [table("app", "t", "t")], [eq(col("t", "a"), col("s", "k"))], "T at S's key")),
		"barrier"
	),
	"p",
	true
)

const queryOf: { readonly [S in "the probe locked" | "the table read twice"]: Select } = {
	"the probe locked": select(
		keyedSet([target(col("s", "k")), target(col("p", "a"))], [table("app", "s", "s"), probe], [], "S beside its T row")
	),
	"the table read twice": select(
		keyedSet(
			[target(col("s", "k")), target(col("p", "a")), target(col("u", "b"))],
			[table("app", "s", "s"), probe, table("app", "t", "u")],
			[eq(col("u", "a"), col("s", "k"))],
			"S beside its T row and T again"
		)
	)
}

const deleteEachOf = (query: Select): PlStatement => ({ kind: "deleteEach", cursor: "c", query, lockOf: "p", table: t })

/** The deleteEach guarded, its handler a raise. */
const guardedOf = (query: Select): PlStatement => ({
	kind: "guarded",
	body: [deleteEachOf(query)],
	sqlstate: sqlstates.grizzleLoadRefused,
	handler: [{ kind: "raise", message: "refused", using: [] }]
})

const blockOf = (situation: Situation): PlBlock => {
	const query = queryOf[situation === "the table read twice" ? situation : "the probe locked"]
	switch (situation) {
		case "the probe locked":
		case "the table read twice":
			return { declare: [], body: [deleteEachOf(query)] }
		case "guarded":
			return { declare: [], body: [guardedOf(query)] }
		case "guarded in an IF":
			return {
				declare: [],
				body: [{ kind: "if", branches: [{ condition: lit.bool(true), body: [guardedOf(query)] }], else: [] }]
			}
	}
}

/** The block's deleteEach, at its top level or in its top level's guard. */
const deleteEachIn = (block: PlBlock): PlStatement => {
	const [statement] = block.body
	return statement.kind === "guarded" ? statement.body[0] : statement
}

export const aDeleteEachLocksTheOneItemReadingItsTableAndDeletesWhereCurrentOf = property.exhaust(
	finite((source) => source.draw(element(situations))),
	{
		needs: {},
		situations,
		check: (_, c: Case<Situation>) => (situation) =>
			Effect.sync(() => {
				c.note(situation)
				const bind = () => bindBlock(blockOf(situation), new AdviceScope(), catalog, keyedReads)
				if (situation === "the table read twice") {
					throwsDefect(bind, situation)
					return
				}
				const print = () =>
					printStatement({
					kind: "createFunction",
					advice: noAdvice,
					language: "plpgsql",
					runsUnder: "closedPath",
					name: { schema: "app", name: "tid_delete" },
					volatility: "VOLATILE",
					parallel: "UNSAFE",
					security: "DEFINER",
					returns: "void",
					params: [],
					body: bind().block
				})
				if (situation === "guarded in an IF") {
					throwsDefect(print, situation)
					return
				}
				const statement = deleteEachIn(bind().block)
				assert.ok(statement.kind === "deleteEach", "the block's deleteEach")
				const printed = print()
				assert.ok(
					situation !== "guarded" ||
						Str.includes(`BEGIN FOR "c_row" IN "c" LOOP`)(printed) &&
							Str.includes(`EXCEPTION WHEN SQLSTATE '23Z02' THEN RAISE`)(printed),
					printed
				)
				assert.ok(
					Str.includes(`"c" CURSOR FOR `)(printed) &&
						Str.includes(`FOR UPDATE OF "${statement.lockOf}";`)(printed) &&
						Str.includes(`DELETE FROM "app"."t" WHERE CURRENT OF "c";`)(printed),
					printed
				)
				assert.notEqual(statement.lockOf, "p", "the lock names the bound alias of the probe")
			}),
		oracle: { kind: "specification", name: "L2's item 206: a deleteEach locks its table's one read and deletes WHERE CURRENT OF" },
		box: "S with T's row at its key in a fenced LATERAL, or T read twice; at the top level, guarded, or guarded in an IF",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "				return { ...s, query: bound, lockOf: lockedAlias(bound, s.table) }",
				replacement: "				return { ...s, query: bound }",
				why: "The lock left naming the written alias, which the bound query no longer has: PostgreSQL refuses FOR UPDATE OF a relation the query does not name."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "	return alias !== undefined && others.length === 0",
				replacement: "	return alias !== undefined",
				why: "A query reading the table twice locked at its first read: a cursor whose rows CURRENT OF deletes are not the rows it reached."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: "\t\t\t\t? [...levelCursors(s.body), ...levelCursors(s.handler)]",
				replacement: "\t\t\t\t? []",
				why: "A guard's deleteEach left undeclared: PL/pgSQL refuses the block, its loop over a cursor no DECLARE names."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: "\t\tif (levelCursors([statement]).length > 0) {",
				replacement: "\t\tif (statement.kind === \"deleteEach\") {",
				why: "A guard nested in an IF printed its deleteEach, whose cursor no block declares."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: "EXCEPTION WHEN SQLSTATE ",
				replacement: "EXCEPTION WHEN integrity_constraint_violation OR SQLSTATE ",
				why: "A guard widened to class 23 catches a native key or CHECK violation, which must abort the apply as it aborts a per-call write."
			}
		]
	}
)
