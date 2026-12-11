/**
 * A write's borrow statement names the one borrow function its compile fixes (write/borrow/statement.ts BorrowCall,
 * write/borrow/plan.ts borrowStatements): the plain `__borrow` where no unit it borrows in flight is declared "bulk",
 * so its text names no other function and a session's first call plans no other's body; `__borrow_escalating` where
 * one is, which takes the unit's own lock in place of its keys past the call's budget.
 *
 * The box, exhausted: Mark (box, id) under unit Box(box), declared "keyed" or "bulk"; the call inserts the marks its
 * caller draws, a member slot's facts at one box.
 *
 * Property, per case: the write compiles; the functions its borrow statements call are exactly `__borrow` under a
 * keyed Box and exactly `__borrow_escalating` under a bulk one. Oracle: specification, a call borrowing no bulk unit
 * pays nothing for escalation (docs/schema.md units). Kill: every flight borrow calling the escalating function, the
 * student hot path planning its body on every session's first call.
 *
 * Features: each declaration of Box.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { finite, element } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { int4 } from "#compiler/public/fields.ts"
import { relation, schema, unit } from "#compiler/public/schema.ts"
import { identityHooks, transformStatement } from "#compiler/sql/transform.ts"
import { changeSetDesc, changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"

type Declared = "keyed" | "bulk"

const Mark = relation("Mark", { box: int4, id: int4 }, ["box", "id"])

/** The schema of Mark under Box, declared `borrows`. */
const marked = (borrows: Declared) =>
	schema(`BorrowFunction_${borrows}`, [Mark], [unit("Box", { box: int4 }, borrows)])

const schemas = Object.freeze({ keyed: marked("keyed"), bulk: marked("bulk") })

/** A write's borrow statements call `__borrow` alone under a keyed unit and `__borrow_escalating` alone under a bulk one. */
export const aBorrowStatementCallsThePlainFunctionUnderKeyedUnitsAndTheEscalatingOneUnderABulkUnit =
	property.exhaust(
		finite((source): Declared => source.draw(element(["keyed", "bulk"] as const))),
		{
			needs: {},
			situations: ["keyed", "bulk"] satisfies ReadonlyArray<Declared>,
			check: (_, k: Case<Declared>) => (declared) =>
				Effect.sync(() => {
					k.note(declared)
					const s = schemas[declared]
					const program = succeeded(
						compileWrite(
							checking(s),
							defined(
								changeSetDesc(
									ChangeSet.empty(s).insert(Mark, [
										{ box: 1, id: 1 },
										{ box: 1, id: 2 }
									])
								),
								"a ChangeSet"
							),
							writeOver(succeeded(testArtifacts(s, testCompile)))
						),
						"the write compiles"
					)
					const called = new Set<string>()
					for (const statement of Arr.filter(
						program.artifact.statements,
						(st) => st.step.kind === "borrow"
					)) {
						transformStatement(statement.ast, {
							...identityHooks,
							functionRef: (fn) => {
								called.add(fn.name)
								return fn
							}
						})
					}
					assert.deepEqual(
						Arr.filter([...called], Str.startsWith("__borrow")),
						[declared === "bulk" ? "__borrow_escalating" : "__borrow"],
						`under a ${declared} Box the borrow statement calls one function`
					)
				}),
			box: "Mark under unit Box, declared keyed or bulk, two drawn marks inserted",
			oracle: {
				kind: "specification",
				name: "a call borrowing no bulk unit pays nothing for escalation; one borrowing a bulk unit calls the escalating function"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/write/borrow/plan.ts",
					original:
						"\t\t\tflight.filter((b) => bindings.bulk(b.lock)).map((b) => [lockName(b.lock), b.lock])\n",
					replacement: "\t\t\tflight.map((b) => [lockName(b.lock), b.lock])\n",
					why: "Every flight borrow calls the escalating function: each student write's first call plans __borrow_escalating's body, +7 plans and +1 compile on the cold path."
				}
			]
		}
	)
