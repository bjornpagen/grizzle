/**
 * A deleteEach (sql/ast.ts PlStatement `deleteEach`): the rows of a table its cursor's query reaches, each deleted at its
 * tuple id by DELETE WHERE CURRENT OF, the one Tid Scan PostgreSQL plans of it. The binding resolves the alias the
 * cursor locks to the one item of its query's top level that reads the table, a fenced LATERAL derived table of its
 * probe here, as the bound query names it; the block's print declares the cursor FOR UPDATE OF that alias and its row,
 * then loops, deleting WHERE CURRENT OF the cursor. A query that reads the table at two items of its top level is an
 * internal compiler error, its lock naming neither.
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
import type { PlBlock, Select } from "#compiler/sql/ast.ts"
import { bindBlock, keyedReads } from "#compiler/sql/bind.ts"
import { col, derived, eq, keyedSet, objectName, operandSelect, select, table, target } from "#compiler/sql/build.ts"
import { AdviceScope } from "#compiler/sql/naming.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { fenced } from "#compiler/sql/pull-up.ts"
import { throwsDefect } from "#test/support/assert.ts"
import { catalog } from "#test/unit/sql/bind.fixtures.ts"

type Situation = "the probe locked" | "the table read twice"

const situations = ["the probe locked", "the table read twice"] as const satisfies ReadonlyArray<
	Reached<Situation>
>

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

const queryOf: { readonly [S in Situation]: Select } = {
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

const blockOf = (query: Select): PlBlock => ({
	declare: [],
	body: [{ kind: "deleteEach", cursor: "c", query, lockOf: "p", table: t }]
})

export const aDeleteEachLocksTheOneItemReadingItsTableAndDeletesWhereCurrentOf = property.exhaust(
	finite((source) => source.draw(element(situations))),
	{
		needs: {},
		situations,
		check: (_, c: Case<Situation>) => (situation) =>
			Effect.sync(() => {
				c.note(situation)
				const bind = () => bindBlock(blockOf(queryOf[situation]), new AdviceScope(), catalog, keyedReads)
				if (situation === "the table read twice") {
					throwsDefect(bind, situation)
					return
				}
				const [statement] = bind().block.body
				assert.ok(statement.kind === "deleteEach", "the block's one statement, its deleteEach")
				const printed = printStatement({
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
				assert.ok(
					Str.includes(`"c" CURSOR FOR `)(printed) &&
						Str.includes(`FOR UPDATE OF "${statement.lockOf}";`)(printed) &&
						Str.includes(`DELETE FROM "app"."t" WHERE CURRENT OF "c";`)(printed),
					printed
				)
				assert.notEqual(statement.lockOf, "p", "the lock names the bound alias of the probe")
			}),
		oracle: { kind: "specification", name: "L2's item 206: a deleteEach locks its table's one read and deletes WHERE CURRENT OF" },
		box: "S with T's row at its key in a fenced LATERAL, or T read twice",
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
			}
		]
	}
)
