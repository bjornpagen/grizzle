/**
 * A served write of a stored derived relation's holder keeps the stored relation at its COMMIT (D11 2b): the judge
 * captures each table a rule over a query reads and each a stored relation's upkeep reads, Doc among them
 * (physical/ddl/rules.ts judgedTables), so a served write of Doc logs its rows and the judge runs Counted's upkeep over
 * them, its session making nothing first.
 *
 * Over the box of borrows.fixtures.ts, Doc(shelf, doc, at) in the unit Shelf(shelf) and Counted, each document's places,
 * a stored derived relation over it kept at its document, narrower than the shelf: each case's seed gives the
 * documents 1 and 2 of the shelf none, one or two places (schedules/rig.ts replace, which empties Counted's table with
 * the rest), and two writers of the role `writer`, each a Db of its own over a DbLayer of its own, put one place each
 * in turn, A at 10 and B at 11 of a document of their own, B after A's call has committed.
 *
 * Properties, per case: each call is accepted, and Counted holds each document's places after both, seeded and put
 * alike. Oracle: Counted's definition stated over the seed and the two calls (borrows.fixtures.ts countedAfter). Kill:
 * a stored relation's holders left out of the tables the judge captures, so a served write of Doc logs nothing for
 * Counted's upkeep.
 *
 * Features: one document or two, and each document's places before the calls.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { openServed } from "#adapter/db/served.ts"
import {
	countedAfter,
	Doc,
	seededTuples,
	shelf,
	stored,
	storedCaseGen,
	storedRig
} from "#test/schedules/stored/borrows.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { triedUntilAnswered } from "#test/support/schedules/grizzle.ts"
import { rigIn } from "#test/support/schedules/rig.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

type ServedFeature =
	| "one document"
	| "two documents"
	| "a document over no place"
	| "a document over one place"
	| "a document over two places"

/** A served write of a stored relation's holder stands the judge up and keeps the stored relation at its COMMIT. */
export const aServedWriteOfAStoredRelationsHolderStandsTheJudgeUpAndKeepsTheStoredRelationAtItsCommit =
	property.exhaust(finite(storedCaseGen), {
		box: "none to two rows seeded under each of two shelves, the writes at either shelf",
		needs: { rigged: Substrate.fresh(storedRig) },
		situations: [
			"one document",
			"two documents",
			"a document over no place",
			"a document over one place",
			"a document over two places"
		],
		check:
			({ rigged }, k: Case<ServedFeature>) =>
			(c) =>
				rigged.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const s = yield* Substrate
								const rig = yield* rigIn(taken, stored)
								const names = namesOf(rig.installed)
								const countedTable = names.table(rig.worlds.Counted)
								const open = (context: Parameters<Parameters<typeof rig.servedWriter>[1]>[0]) =>
									openServed(rig.served.roles.writer, {}).pipe(Effect.provideContext(context))
								const a = yield* rig.servedWriter("a", open, (db) =>
									writeAnswerOf(
										db.workload.put.once({ params: {}, facts: { insert: { Doc: [] } } })
									).pipe(bounded)
								)
								const b = yield* rig.servedWriter("b", open, (db) =>
									writeAnswerOf(
										db.workload.put.once({ params: {}, facts: { insert: { Doc: [] } } })
									).pipe(bounded)
								)
								const seeded = seededTuples(c)
								yield* rig.replace(
									seeded.length === 0
										? []
										: [
												`INSERT INTO ${names.table(Doc)} (${names.column(Doc, "shelf")}, ${names.column(Doc, "doc")}, ${names.column(Doc, "at")}) VALUES ${Arr.join(seeded, ", ")}`
											]
								)
								const answeredA = yield* a.db.workload.put
									.once({ params: {}, facts: { insert: { Doc: [{ shelf, doc: c.a, at: 10 }] } } })
									.pipe(writeAnswerOf, triedUntilAnswered)
								const answeredB = yield* b.db.workload.put
									.once({ params: {}, facts: { insert: { Doc: [{ shelf, doc: c.b, at: 11 }] } } })
									.pipe(writeAnswerOf, triedUntilAnswered)
								const label = Formatter.format(c)
								for (const [who, answered] of [
									["A", answeredA],
									["B", answeredB]
								] as const) {
									assert.ok(
										Result.isSuccess(answered.ran) && answered.ran.success._tag === "accepted",
										`${label}: ${who} is accepted, ${Formatter.format(answered.ran)}`
									)
								}
								const countedRows = yield* s.admin.queryValues(
									`SELECT ${names.column(rig.worlds.Counted, "doc")}::text || ':' || ${names.column(rig.worlds.Counted, "places")}::text FROM ${countedTable} ORDER BY 1`,
									[]
								)
								const counted = Arr.map(countedRows, (row) => String(row[0]))
								assertThat(
									counted,
									setOf(countedAfter(c)),
									`${label}: Counted holds what its definition gives`
								)
								k.note(c.a === c.b ? "one document" : "two documents")
								for (const doc of [1, 2] as const) {
									k.note(
										c.seeded[doc] === 0
											? "a document over no place"
											: c.seeded[doc] === 1
												? "a document over one place"
												: "a document over two places"
									)
								}
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped,
					bounded
				),
		oracle: {
			kind: "specification",
			name: "Counted's definition over the seed and the two calls (borrows.fixtures.ts countedAfter)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					"\tfor (const upkeep of b.model.theory.upkeeps) {\n\t\tfor (const s of upkeep.sides) {\n",
				replacement: "\tfor (const upkeep of []) {\n\t\tfor (const s of upkeep.sides) {\n",
				why: "A stored relation's holders left out of the tables the judge captures: a served write of Doc logs nothing for Counted's upkeep, which never runs, so Counted keeps the rows it held before the calls."
			}
		]
	})
