/**
 * The queries PL/pgSQL hands the planner of a routine with an integer FOR (sql/bind.ts plannedOf) read the loop's
 * variable as an integer placeholder inside its body: the variable is the loop's own, which no DECLARE holds
 * (sql/ast.ts PlStatement `forRange`), so a walk that knew only the function's parameters and declarations met a name of
 * no declaration, an internal compiler error, at the plain borrow function (write/borrow/function.ts borrowFunctionDdl),
 * which walks its arrays by one: red at 355c6540, where test/pg/derived/upkeep-flat.test.ts died on "the declaration
 * of at in __borrow" as its plan laws planned the installation's routines (test/support/advice.ts routineScopes).
 *
 * The box: the plain borrow function, in a schema of either name.
 *
 * Oracle: the specification, PL/pgSQL's own (pl_comp.c make_datum_param; PostgreSQL 19 documentation, "FOR (Integer
 * Variant)"): the loop's bounds, then the lock's one expression, which reads each array at the loop's variable, an
 * integer placeholder beside the arrays'.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, String as Str } from "effect"
import { plannedOf } from "#compiler/sql/bind.ts"
import { borrowFunctionDdl } from "#compiler/write/borrow/function.ts"

/** An integer FOR's body reads its variable as an integer placeholder. */
export const anIntegerForsBodyReadsItsVariableAsAnIntegerPlaceholder = property.exhaust(
	finite((s) => s.draw(element(["borrows", "learner"] as const))),
	{
		box: "the plain borrow function, in a schema of either name",
		needs: {},
		situations: [],
		check: () => (schema) =>
			Effect.sync(() => {
				const [fn] = borrowFunctionDdl(schema)
				const planned = plannedOf(fn, undefined)
				assert.equal(planned.length, 3, "the loop's two bounds, then the lock's one expression")
				const lock = defined(planned.at(-1), "the lock's expression")
				assert.ok(
					Str.includes("::integer")(lock.sql),
					`the lock reads the loop's variable as an integer placeholder: ${lock.sql}`
				)
				assert.equal(lock.params, 3, "the lock binds the ids, the modes and the loop's variable")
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
				why: "The loop's variable is no declaration the walk knows: planning the borrow function's lock dies on the declaration of at in __borrow, an internal compiler error."
			}
		]
	}
)
