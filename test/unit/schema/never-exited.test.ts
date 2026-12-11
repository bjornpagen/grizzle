/**
 * empty(name, exited(R)) at the schema door and at every write (schema/own.ts closedTransition, rangeTransition;
 * write/frontend/compile.ts refuseClosedChange): exited(R) is a transition of an open relation keyed by scalars, so a
 * schema stating it over a closed relation, or over one whose primary key holds a range, is refused naming the
 * relation; and no write of a schema stating it removes a row of R at a key it leaves holding none, so a delete of R, a
 * deleteWhere of R, and a delete of an owner whose counted family R is, which removes R's rows with it, are refused by
 * keptDeleteRefusal when the ChangeSet compiles, where a put of R, which replaces its row at its key, compiles, and the
 * same writes of the schema that does not state it compile.
 *
 * The box: Sign (child, at | last) and Mark (child, at), a counted member of Sitting (child | n), all mutable in the
 * unit Learner over child, under a schema that keeps Sign and Mark (empty("SignsKept", exited(Sign)) and
 * empty("MarksKept", exited(Mark))) or does not, written by a put of Sign, a delete of Sign, a deleteWhere of Sign or a
 * delete of Sitting, which removes its Marks with it; and the two schemas refused at their door, empty(...) over the
 * closed Note and over the range-keyed Lease. The oracle is the rule itself.
 *
 * Features: each write refused or compiled, each schema refused.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { keptDeleteRefusal } from "#compiler/core/refusals.ts"
import { mutable, schema } from "#compiler/public/schema.ts"
import { schemaBuilder } from "#compiler/schema/schema.ts"
import { emptyBuilder, transitionBuilder } from "#compiler/schema/statements.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { checkedIn, checking } from "#test/support/policy.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"
import {
	caseGen,
	changeSetOf,
	Kept,
	Lease,
	learner,
	Note,
	Open,
	refusedByRule,
	type Situation,
	transitionGen,
	writes
} from "#test/unit/schema/never-exited.fixtures.ts"

/** A schema that keeps a relation refuses every write that removes its rows, a delete of an owner nesting them among them, and compiles a put of it and every write of a schema that does not keep it. */
export const aSchemaThatKeepsARelationRefusesEveryWriteThatRemovesItsRowsAndCompilesAPutOfIt =
	property.exhaust(finite(caseGen), {
		needs: {},
		situations: Arr.flatMap(writes, (w): ReadonlyArray<Situation> =>
			w === "put" ? [`${w} compiled`] : [`${w} refused`, `${w} compiled`]
		) satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, k: Case<Situation>) => (c) =>
			Effect.sync(() => {
				const value = changeSetOf(c)
				const over = c.schema === "kept" ? Kept : Open
				const compiled = compileWrite(
					checking(over),
					descOf(value),
					writeOver(succeeded(testArtifacts(over, testCompile)))
				)
				if (refusedByRule(c)) {
					assert.equal(
						refused(compiled, "Refused", "a write removing a kept relation's rows").reason.refusal,
						keptDeleteRefusal,
						"refused by the kept relation's rule"
					)
					k.note(`${c.write} refused`)
					return
				}
				succeeded(compiled, "a write that removes no kept row compiles")
				k.note(`${c.write} compiled`)
			}),
		oracle: {
			kind: "specification",
			name: "no write of a schema keeping R removes a row of R; a put replaces its row at its key"
		},
		box: "a put, a delete, a deleteWhere of Sign and a delete of Sitting, which nests Mark, over the schema that keeps Sign and Mark and the one that does not",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original:
					'\t\tif (op === "delete" && kept.has(name)) {\n\t\t\tthrow new Refusal(ruleRefused(loc, keptDeleteRefusal))\n\t\t}\n',
				replacement: "",
				why: "A delete of a kept relation compiles, so a later insert at its key starts the key's life again and its step laws hold across nothing."
			}
		]
	})

/** A schema stating empty(name, exited(R)) over a closed relation or a range-keyed one is refused at its door, naming the relation. */
export const aTransitionIsAnOpenScalarKeyedRelationsAndAnyOtherIsRefusedAtTheSchemaDoor =
	property.exhaust(finite(transitionGen), {
		needs: {},
		situations: ["closed refused", "range refused"],
		check: (_, k) => (which) =>
			Effect.sync(() => {
				const stated =
					which === "closed"
						? schemaBuilder(
								"Closed",
								[Note],
								[learner, emptyBuilder("NotesKept", transitionBuilder("exited", Note, []), [])],
								[]
							)
						: schema(
								"Ranged",
								[Lease],
								[
									learner,
									mutable(Lease),
									emptyBuilder("LeasesKept", transitionBuilder("exited", Lease, []), [])
								]
							)
				const fault = refused(
					checkedIn(stated),
					"MalformedDescription",
					"a transition of no open scalar-keyed relation"
				).reason.what
				assert.deepEqual(
					fault,
					{
						kind: "schema",
						fault: {
							kind: which === "closed" ? "closedTransition" : "rangeTransition",
							statement:
								which === "closed"
									? "empty NotesKept over exited(Note)"
									: "empty LeasesKept over exited(Lease)",
							relation: which === "closed" ? "Note" : "Lease"
						}
					},
					"the statement and the relation"
				)
				k.note(`${which} refused`)
			}),
		oracle: { kind: "specification", name: "a transition is an open relation's, keyed by scalars" },
		box: "empty(name, exited(R)) over the closed Note and over the mutable Lease keyed by a range",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/own.ts",
				original: "\t\t\t\tif (!this.#mutable.has(t.relation)) {\n",
				replacement: '\t\t\t\tif (this.#mutable.has("")) {\n',
				why: "A closed relation's transition is admitted, a law over rows no write changes."
			}
		]
	})
