/**
 * The queries PL/pgSQL hands the planner of a routine with an integer FOR (sql/bind.ts plannedOf) read the loop's
 * variable as an integer placeholder inside its body: the variable is the loop's own, which no DECLARE holds
 * (sql/ast.ts PlStatement `forRange`), so a walk that knew only the function's parameters and declarations met a name of
 * no declaration, an internal compiler error, at the plain borrow function (write/borrow/function.ts borrowFunctionDdl),
 * which walks its arrays by one: red at 355c6540, where test/pg/derived/upkeep-flat.test.ts died on "the declaration
 * of at in __borrow" as its plan laws planned the installation's routines (test/support/advice.ts routineScopes).
 *
 * The box: the borrow function, which walks its ids and its kinds by integer FORs, in a schema of either name.
 *
 * Oracle: the specification, PL/pgSQL's own (pl_comp.c make_datum_param; PostgreSQL 19 documentation, "FOR (Integer
 * Variant)"): each expression of a walk's body that reads an array at the loop's variable binds that variable as an
 * integer placeholder; planning the function meets no name of no declaration.
 */
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { plannedOf } from "#compiler/sql/bind.ts"
import { borrowFunctionDdl } from "#compiler/write/borrow/function.ts"

/** An integer FOR's body reads its variable as an integer placeholder. */
export const anIntegerForsBodyReadsItsVariableAsAnIntegerPlaceholder = property.exhaust(
	finite((s) => s.draw(element(["borrows", "learner"] as const))),
	{
		box: "the borrow function, in a schema of either name",
		needs: {},
		situations: [],
		check: () => (schema) =>
			Effect.sync(() => {
				const [fn] = borrowFunctionDdl(schema)
				const planned = plannedOf(fn, undefined)
				const walked = Arr.filter(planned, (p) => Str.includes("::integer")(p.sql))
				assert.ok(
					walked.length > 0,
					`the walks' bodies read their loop's variable as an integer placeholder: ${Arr.join(
						Arr.map(planned, (p) => p.sql),
						"; "
					)}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "PL/pgSQL's integer FOR declares its variable an integer of the loop's own"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/bind.ts",
				original: "\t\t\t\t\tdeclared = new Map([...outer, [s.variable, types.integer]])\n",
				replacement: "\t\t\t\t\tdeclared = outer\n",
				why: "The loop's variable is no declaration the walk knows: planning the borrow function's walks dies on the declaration of its loop variable in __borrow, an internal compiler error."
			}
		]
	}
)
