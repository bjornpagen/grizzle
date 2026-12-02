/**
 * A borrow statement's guard refuses a moved lookup naming the relation the lookup reads, stored or derived
 * (write/borrow/statement.ts buildGuard, write/refusal.ts ArmRefusal `lookupMoved`): its arm raises LookupMoved under
 * 40Z01, the relation as the DETAIL's and as the constraint field, which names no constraint, as a derived relation has
 * no primary key to name. metis's student workload looks up a SittingTest, a stored derived relation held under the
 * unit of its holders, and its compile died at program start on "physical: SittingTest has no primary key" where the
 * guard named the relation's primary key.
 *
 * The box, exhausted: Doc (shelf, doc, at) under unit Shelf(shelf), Counted each document's places, stored derived and
 * kept under Shelf, and Seen (tally, n) under unit Tally(tally); the call inserts a Seen at the tally it looks up at the
 * shelf and document it names, in Counted or in Doc, a row held under Shelf, which every write of Doc borrows.
 *
 * Property, per case: the write compiles; its flight holds one guard, whose arm raises LookupMoved under 40Z01 naming
 * the looked-up relation as its constraint field and in its DETAIL at no key. Oracle: specification, write/refusal.ts's
 * header: a guard raises LookupMoved at no key, the relation whose row moved as the DETAIL's relation and the
 * constraint name. Kill: the guard's arm raising the relation's primary key's name, as a put's conflict does, so the
 * compile over Counted dies, a derived relation having no primary key, and the guard over Doc names Doc's key.
 *
 * Features: a lookup of a stored derived relation; a lookup of a stored one.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { changeSetDesc } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"
import { changeOf, Shelved, type Via, viaGen } from "#test/unit/write/guarded-lookups.fixtures.ts"

type Feature = `a lookup of ${Via}`

/** A text literal as the guard's SQL prints it. */
const textLiteral = (text: string): string => `'${text}'::"pg_catalog"."text"`

const checked = checking(Shelved)
const artifacts = succeeded(testArtifacts(Shelved, testCompile))

/** A borrow statement's guard refuses a moved lookup naming the relation it reads, stored or derived. */
export const aGuardRefusesAMovedLookupNamingTheRelationItReads = property.exhaust(finite(viaGen), {
	needs: {},
	situations: ["a lookup of Counted", "a lookup of Doc"] satisfies ReadonlyArray<Feature>,
	check: (_, k: Case<Feature>) => (via) =>
		Effect.sync(() => {
			k.note(`a lookup of ${via}`)
			const program = succeeded(
				compileWrite(
					checked,
					defined(changeSetDesc(changeOf(via)), "a ChangeSet"),
					writeOver(artifacts)
				),
				"the write compiles"
			)
			const guards = Arr.filter(
				program.artifact.statements,
				(s) => s.step.kind === "borrow" && s.step.statement === "guard"
			)
			assert.equal(guards.length, 1, "the flight holds one guard")
			const sql = defined(guards[0], "the guard").spec.sql
			assert.ok(
				Str.includes(
					Arr.join(Arr.map(["40Z01", via, `a["LookupMoved","${via}",[],[]]`], textLiteral), ", ")
				)(sql),
				`the guard raises LookupMoved under 40Z01 naming ${via} as its constraint field and in its DETAIL: ${sql}`
			)
		}),
	box: "Doc under unit Shelf, Counted its documents' places stored derived under Shelf, Seen under unit Tally; the call inserts a Seen at the tally it looks up in Counted or in Doc",
	oracle: {
		kind: "specification",
		name: "a guard raises LookupMoved at no key, the relation whose row moved as the DETAIL's relation and the constraint name (write/refusal.ts header)"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/write/borrow/statement.ts",
			original: 'refusal: { kind: "lookupMoved", relation: a.relation }',
			replacement:
				'refusal: { kind: "putTargetConflict", relation: a.relation, constraint: w.names.primaryKey(a.relation), key: [] }',
			why: "The guard's arm raising the looked-up relation's primary key's name, as a put's conflict does: the compile over Counted dies on its missing primary key, as metis's over SittingTest did, and the guard over Doc names Doc's key."
		}
	]
})
