/**
 * A migration compiles and runs a rule's check over every row exactly where a table the check starts from may hold a
 * row (deploy/diff/diff.ts ruleChecks, physical/ddl/rules.ts EveryRowStarts): a check whose every row starts at a row
 * of a table the migration itself creates, which no data step writes, finds none, so it is neither drafted nor
 * compiled, each rule's check compiled only where a draft first reads it (EveryRowCheck `query`). A first migration of
 * k rules over its own new tables compiles none of their checks, where it compiled and ran every one; a migration that
 * adds k rules over tables an earlier one created compiles and runs k.
 *
 * The count is work, never time: V8's precise coverage counts each call of physical/ddl/rules.ts judgedStatement, the
 * judge's one compile of a statement, while the second version is drafted from the first's snapshot, its installation
 * compiled before the count (kernel/calls.ts everyCallCount). The box is exhausted.
 *
 * Oracle: the specification, read off the shape: k checks drafted and k compiled over held tables, none over created
 * ones.
 *
 * Features: checks over held tables; no check over created tables.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { type Reached, secondDraft, shapeGen } from "#test/unit/deploy/created-checks.fixtures.ts"

/** A migration compiles and runs a rule's check over every row exactly where a table it starts from may hold a row. */
export const aMigrationCompilesARulesCheckOnlyWhereATableItStartsFromMayHoldARow = property.exhaust(
	finite(shapeGen),
	{
		needs: {},
		situations: ["checks over held tables", "no check over created tables"] satisfies ReadonlyArray<
			ReachedOf<Reached>
		>,
		check: (_, c: Case<Reached>) => (shape) =>
			Effect.gen(function* () {
				const at = yield* secondDraft(shape)
				const owed = shape.tables === "held" ? shape.copies : 0
				assert.equal(at.checked, owed, "the draft checks each rule over tables that may hold rows")
				assert.equal(at.compiles, owed, "the draft compiles exactly the checks it runs")
				c.note(shape.tables === "held" ? "checks over held tables" : "no check over created tables")
			}),
		oracle: {
			kind: "specification",
			name: "k checks drafted and compiled over held tables, none over tables the migration creates"
		},
		box: "one to three derived relations over T, each with a probed containment of S, check or key, over tables created by the first version or by the second",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original:
					'\t\t\t\t!(c.check.starts.kind === "tables" && c.check.starts.tables.every(created))\n',
				replacement: "\t\t\t\ttrue\n",
				why: "A migration checks every rule it adds over every row, the tables it creates and holds no row of among them: a first migration compiles and runs each rule's check, and the created cases draft k."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\tconst query = once(\n",
				replacement:
					"\t\tconst query = ((f: () => OperandSelect) => {\n\t\t\tconst q = f()\n\t\t\treturn () => q\n\t\t})(\n",
				why: "Each rule's check compiled with the installation, whether or not a draft reads it: the draft's count holds them compiled before it, so where it runs k the counted compiles are 0, not k."
			}
		]
	}
)
