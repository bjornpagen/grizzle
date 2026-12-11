/**
 * A write's outcome counts a relation only insertions write by their number alone (runtime/write/outcome.ts
 * interpretRows, insertedCounts): each fact its INSERT made present is one, no fact repeats another and none is made
 * absent, so its insert returns its count, one row of one cell for each execution (write/program/counted.ts), and the
 * relation's counts are their sum, added. A relation any other statement writes is netted by its facts' identities
 * across the strata, as before.
 *
 * The box: Note(id, n, m), keyed by id or by (id, n), inserted alone by one ChangeSet, its insert one plain write step,
 * and its executions each answering its count, from none to 257 facts over up to three executions. The oracle is the
 * rule: the insert is counted (its result's rows `count`, its heading one column), and the counts are the sum of its
 * executions' counts, added.
 *
 * Features: each key, no execution answered, one, several.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Number as Num, Option } from "effect"
import { StoredRelationName } from "#compiler/core/ids.ts"
import type { OutputText } from "#compiler/core/wire.ts"
import { int8 } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { interpretRows } from "#compiler/runtime/write/outcome.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { flightOf, servableWrite } from "#compiler/write/program/served.ts"
import { succeeded } from "#test/support/assert.ts"
import { unitBracket } from "#test/support/bracket.ts"
import { writeOver, testArtifacts, testCompile } from "#test/support/compile.ts"
import { Id } from "#test/support/ids.ts"
import { checking } from "#test/support/policy.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"
import { outputText } from "#test/support/wire.ts"

/** The keys a case declares Note by, the id first in each, so a returned row's first cell is its id. */
const keys = { "id alone": ["id"], "id and n": ["id", "n"] } as const

type KeyName = keyof typeof keys

/** A case of the box: Note's key, and the count each execution of its insert answers. */
interface Box {
	readonly key: KeyName
	readonly executions: ReadonlyArray<number>
}

type Situation =
	| `keyed by ${KeyName}`
	| "no execution answered"
	| "one execution"
	| "several executions"

const boxGen: Gen<Box> = (source) => ({
	key: source.draw(element(["id alone", "id and n"] as const)),
	executions: source.draw(element([[], [0], [1], [257], [2, 17], [1, 0, 256]] as const))
})

/** An insertion-only relation's insert answers its count for each execution, and its counts are their sum. */
export const anInsertionOnlyRelationsInsertAnswersItsCountForEachExecutionAndItsCountsAreTheirSum =
	property.exhaust(finite(boxGen), {
		box: "Note keyed by id or by id and n, inserted alone, its insert's executions answering 0 to 257 facts",
		needs: {},
		situations: [
			"keyed by id alone",
			"keyed by id and n",
			"no execution answered",
			"one execution",
			"several executions"
		] satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (box) =>
			Effect.sync(() => {
				const Note = relation("Note", { id: Id, n: int8, m: int8 }, keys[box.key])
				const Notes = schema("Notes", [Note], [])
				const value = ChangeSet.empty(Notes).insert(Note, [
					{ id: "00000000-0000-7000-8000-000000000001", n: 1n, m: 1n }
				])
				const program = succeeded(
					compileWrite(
						checking(Notes),
						descOf(value),
						writeOver(succeeded(testArtifacts(Notes, testCompile)))
					),
					"an insert of Note compiles"
				)
				const flight = flightOf(
					servableWrite(program, unitBracket),
					program.frontend.codes,
					noAdvice
				)
				const insert = Arr.findFirst(
					flight.statements,
					(s) => s.step.kind === "write" && s.step.relation === StoredRelationName("Note")
				)
				assert.ok(Option.isSome(insert), "Note's insert is a write step of its own")
				const step = insert.value.step
				assert.ok(
					step.kind === "write" && step.result.kind === "insert" && step.result.rows === "count",
					"Note's insert, its relation's only writer, answers its count"
				)
				const counts = interpretRows(flight.outcome, flight.statements, (i) =>
					i === insert.value.index
						? Arr.map(box.executions, (n): ReadonlyArray<OutputText> => [outputText(String(n))])
						: []
				).counts
				c.note(`keyed by ${box.key}`)
				c.note(
					box.executions.length === 0
						? "no execution answered"
						: box.executions.length === 1
							? "one execution"
							: "several executions"
				)
				assert.deepEqual(
					counts,
					{
						Note: {
							added: BigInt(Num.sumAll(box.executions)),
							deleted: 0n,
							put: 0n
						}
					},
					"the counts are the sum of its executions' counts, added"
				)
			}),
		oracle: {
			kind: "specification",
			name: "an INSERT of a relation its write only inserts answers how many facts it made present, so the sum of its executions' answers is its relation's count"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/write/outcome.ts",
				original:
					'\t\tsteps.every((w) => w.step.relation !== relation || w.step.result.kind === "insert")',
				replacement: "\t\tsteps.length < 0",
				why: "Every relation is netted by its facts' identities, each returned row decoded as a fact, where an insertion-only relation's insert answers its count."
			},
			{
				file: "packages/engine/src/runtime/write/outcome.ts",
				original:
					'\tcount: (rows) => rows.reduce((sum, row) => sum + BigInt(defined(row[0], "an insert\'s count")), 0n)',
				replacement: "\tcount: (rows) => BigInt(rows.length)",
				why: "A counted insert's executions are counted as facts, one each, where each answers how many facts it added."
			}
		]
	})
