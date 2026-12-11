/**
 * A member's measure counts its whole call, COMMIT's deferred work included, and commits nothing: it sends the call's
 * statements as its once sends them, fires every trigger the transaction deferred to COMMIT, and answers what the
 * transaction did to each table and index as PostgreSQL's cumulative statistics count it, the difference of its reads
 * before the call and after the deferred triggers, then rolls back (adapter/served/measure.ts). A write of graded
 * attempts, whose containment in the mutable Attempt grizzle judges at COMMIT, is held to that check's cost bound: at
 * most one search of Attempt's key per Graded row and at least one,
 * none of it a sequential scan; the measured insert stores none of its rows; and a read of a learner's grades by its
 * key's first field searches Graded's key once and touches no other table.
 *
 * Box: the call grades one, two or three of learner 1's five attempts, measured twice over one session, then read.
 *
 * Oracle: PostgreSQL's cumulative statistics, which count each relation's scans, searches and rows as the executor and
 * the referential checks run them, and the containment's bound: one probe of the referenced key per referencing row.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Number as Num, Option, Result } from "effect"
import { memberCalls, memberExplains } from "#adapter/db/handles.ts"
import type { CallMeasure, TableMeasure } from "#adapter/types/db.ts"
import { identity, parseDeclaredName } from "#compiler/core/identity.ts"
import {
	factsOf,
	graded,
	gradeOf,
	gradesOf,
	measureTemplate,
	programsOf,
	worldOf
} from "#test/pg/served/measure.fixtures.ts"
import { readOnce } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { loadMigrated } from "#test/support/install-migrate.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** The table the installation stores `relation` in, by the name the naming door mints it (core/identity.ts). */
const installedName = (relation: string): string => {
	const parsed = parseDeclaredName(relation)
	return parsed.ok
		? identity.table(parsed.value).identifier
		: assert.fail(`${relation} is a declared name`)
}

/** The measure's table installed for `relation`, or none where the call never touched it. */
const tableOf = (measure: CallMeasure, relation: string): TableMeasure | undefined =>
	Option.getOrUndefined(Arr.findFirst(measure.tables, (t) => t.table === installedName(relation)))

/** The searches of every index of `table` a measure counted. */
const searchesOf = (table: TableMeasure | undefined): number =>
	Arr.reduce(table?.indexes ?? [], 0, (sum, index) => sum + index.searches)

/**
 * A measure counts a write's deferred containment checks, one search of the referenced key per row and no sequential
 * scan, commits nothing, and counts a read's one key search alone.
 */
export const aMeasureCountsTheWholeCallItsDeferredChecksAmongThemAndCommitsNothing =
	property.exhaust(
		finite((source) => source.draw(graded)),
		{
			needs: Substrate.oneOf({ measure: measureTemplate }, Substrate.fresh),
			situations: [],
			check: (templates) => (count) =>
				Effect.scoped(
					Effect.gen(function* () {
						const taken = yield* templates.measure
						yield* Effect.provideService(
							Effect.gen(function* () {
								const installed = taken.value.installed
								yield* loadMigrated(installed, factsOf())
								const world = worldOf(installed.declared)
								yield* withServedDb(
									installed,
									world.server.roles.app,
									{},
									({ ctx: db, loadWithTables }) =>
										Effect.gen(function* () {
											const loaded = yield* loadWithTables(programsOf(installed.declared))
											const grade = memberExplains(
												db,
												loaded.tables,
												member(loaded.members, "grade")
											)
											const grades = member(loaded.members, "grades")
											/** The grade's measure on the Db's one idle session, each in turn leasing it. */
											const gradeMeasured = (which: string) =>
												Effect.gen(function* () {
													const measured = yield* Effect.result(grade.measure(gradeOf(count)))
													if (Result.isFailure(measured)) {
														return assert.fail(
															`the ${which} measure of grading ${count} attempts: ${Formatter.format(measured.failure)}`
														)
													}
													const m = measured.success
													const probes = searchesOf(tableOf(m, "Attempt"))
													assert.ok(
														Num.between(probes, { minimum: 1, maximum: count }),
														`the ${which} measure of grading ${count} attempts searches Attempt's key, the containment's deferred check, at least once and at most once per Graded row: ${probes}`
													)
													assert.equal(
														tableOf(m, "Graded")?.inserted,
														count,
														`the ${which} measure inserts each of the ${count} Graded rows`
													)
													assert.deepEqual(
														Arr.flatMap(m.tables, (t) => (t.scans > 0 ? [t.table] : [])),
														[],
														`the ${which} measure scans no table sequentially`
													)
												})
											yield* gradeMeasured("first")
											yield* gradeMeasured("second")
											const read = yield* Effect.result(
												memberExplains(db, loaded.tables, grades).measure(gradesOf)
											)
											if (Result.isFailure(read)) {
												return assert.fail(`the grades' measure: ${Formatter.format(read.failure)}`)
											}
											assert.deepEqual(
												Arr.map(read.success.tables, (t) => t.table),
												[installedName("Graded")],
												"the grades' measure touches Graded alone"
											)
											assert.equal(
												searchesOf(tableOf(read.success, "Graded")),
												1,
												"the grades' measure searches Graded's key once, by its first field"
											)
											const stored = yield* Effect.result(
												readOnce(memberCalls(db, grades))(gradesOf)
											)
											assert.ok(
												Result.isSuccess(stored) && stored.success.length === 0,
												`no measure committed a grade: ${Formatter.format(stored)}`
											)
										})
								)
							}),
							Substrate,
							taken.substrate
						)
					})
				).pipe(bounded),
			oracle: {
				kind: "postgresql",
				name: "PostgreSQL's cumulative statistics, and the containment's one probe of the referenced key per row"
			},
			box: "one, two or three of learner 1's five attempts graded, measured twice over one session, then read",
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/served/measure.ts",
					original: "\tconst sent = [counters, ...call, fired, counters]\n",
					replacement: "\tconst sent = [counters, ...call, counters]\n",
					why: "The measure reads its counters before the deferred triggers fire, so the containment's check, which the write defers to COMMIT, is no part of what it counts: a write that probes Attempt's key once per row measures none."
				},
				{
					file: "packages/grizzle/src/adapter/served/measure.ts",
					original: '\tend: "ROLLBACK"\n}',
					replacement: '\tend: "COMMIT"\n}',
					why: "The measure commits the call it measures, so the grades it inserted are stored: the read after the measures finds them, and the second measure's inserts are refused by the first's rows."
				}
			]
		}
	)
