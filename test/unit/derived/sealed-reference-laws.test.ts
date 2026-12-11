/**
 * A law over a relation that reads a sealed unit by reference is judged at its own unit's writes, the reference read as
 * founded, and the relation is no table: a relation only laws reach is stored for them in no class a reference makes
 * (analysis/derived/storage.ts), the law's whole rule reads the reference as a closed relation, no holder of its unit
 * and no side its judge reads (analysis/theory/unit.ts wholeRule `references`), and the borrow rules let no write of the
 * reference break a witness of it and hold its occurrences (analysis/isolation/borrows.ts lawFaults, TriggerLaw
 * `readByReference`). Stored, such a relation holds a row per pair its definition joins, qti-pie's ClosedSnapshot a row
 * per prior snapshot of an item at every attempt, so an attempt wrote O(history) rows.
 *
 * Box: qti-pie's ClosedSnapshot in small (sealed-reference-laws.fixtures.ts): a package's content under a sealed unit,
 * a learner's snapshots and attempts under the learner's unit, each held to an item by a containment, Closed pairing
 * each snapshot of an item with its attempt beside the item, and a check over Closed no served read reaches; one login
 * whose one member is the content's founding write, a learner's snapshot or a learner's attempt.
 *
 * Oracle (specification): Closed is live, holding no table, and the member compiles with no borrow fault: the
 * founding write owes no borrow of a learner's rows, and a learner's write owes none of the content's.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { compiledMembers } from "#test/support/change-login.ts"
import {
	closedName,
	memberOf,
	sealedLogin,
	type Write,
	writeGen
} from "#test/unit/derived/sealed-reference-laws.fixtures.ts"

/** A law over a relation that reads sealed content by reference is judged at its unit's writes, and stores no table. */
export const aLawOverASealedReferenceIsJudgedAtItsOwnUnitsWritesAndStoresNoTable = property.exhaust(
	finite(writeGen),
	{
		box: "a check over a snapshot-and-attempt pairing that reads a sealed package's content by reference, no served read reaching it; one role making the content's founding, a learner's snapshot and attempt, a case each member's",
		needs: {},
		situations: [
			"the content's founding",
			"a learner's snapshot",
			"a learner's attempt"
		] satisfies ReadonlyArray<Reached<Write>>,
		check: (_, c: Case<Write>) => (write: Write) =>
			Effect.sync(() => {
				c.note(write)
				const login = sealedLogin()
				const holding = defined(login.artifacts.checked.holding(closedName), "Closed's holding")
				assert.equal(holding.kind, "live", `${write}: Closed holds no table`)
				const members = compiledMembers(login).filter((m) => m.member === memberOf(write))
				assert.ok(members.length > 0, `${write}: the member compiles a variant`)
				assert.deepEqual(
					Arr.flatMap(members, ({ entry }) =>
						Arr.map(entry.compiled.locks.faults, (f) => `${f.statement} ${f.relation} ${f.kind}`)
					),
					[],
					`${write}: the member's faults`
				)
			}),
		oracle: {
			kind: "specification",
			name: "Closed live, and every write of the content or of a learner owing no borrow of the other's rows"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original:
					"\tconst [first, ...rest] = stored.filter((r) => !references.has(r.name))\n\tif (first === undefined) {\n\t\treturn undefined\n\t}\n\tif (unreachedReference(violation, references, facts.units, relations) !== undefined) {",
				replacement:
					"\tconst [first, ...rest] = stored\n\tif (first === undefined) {\n\t\treturn undefined\n\t}\n\tif (unreachedReference(violation, references, facts.units, relations) !== undefined) {",
				why: "A whole rule reads the sealed content as a holder of its unit: no unit holds the content and the learner's rows alike, so the rule is probed, the content's founding judges it there, joined to learners' rows no borrow of the founding holds; the founding faults."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\t\t\t\t\t!law.readByReference.includes(w.relation) && breaksAt(made, witness, w.relation)\n",
				replacement: "\t\t\t\t\t\t\tbreaksAt(made, witness, w.relation)\n",
				why: "A founding write of the sealed content read as one that can break the law's witness: the founding faults on the learners' rows it would join."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\t\t\t\t\t\tlaw.readByReference.includes(n.occurrence.relation) ||\n",
				replacement: "",
				why: "The content a learner's row reaches read as rows another call can make true unseen: a learner's snapshot and attempt fault on Member."
			}
		]
	}
)
