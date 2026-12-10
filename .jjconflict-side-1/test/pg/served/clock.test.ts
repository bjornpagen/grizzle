import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result, Stream } from "effect"
import { memberCalls } from "#adapter/db/handles.ts"
import { isRecord } from "#compiler/core/record.ts"
import {
	bigintOf,
	caseGen,
	Clock,
	clockInstall,
	clockPrograms,
	clockTemplates,
	type Feature,
	onlyReading,
	perHour,
	wantedBatch
} from "#test/pg/served/clock.fixtures.ts"
import { readOnce, writeOnce } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const situations = [
	"micros",
	"millis",
	"a row due exactly at the first reading",
	"a row due an hour on",
	"no row due",
	"a domain that admits the reading",
	"a domain that refuses the reading",
	"a reading past half its millisecond"
] as const satisfies ReadonlyArray<Reached<Feature>>

/** A member bound to the database's clock reads the instant its call's transaction began once per call, in its unit, and answers at that instant alone. */
export const aMemberBoundToTheDatabasesClockReadsTheInstantItsCallsTransactionBeganOncePerCallInItsUnitAndAnswersAtThatInstantAlone =
	property.explore(caseGen, {
		needs: Substrate.oneOf(clockTemplates, Substrate.fresh),
		situations,
		/**
		 * Its budget:
		 *
		 * @limitKind derived
		 * @owner test/pg/served/clock.test.ts, this property's search
		 * @unit cases: the rotating stream's runs, and the steered phase's most
		 * @scope one search of this property in one run, on any run seed: its floor, its steered phase and its rotating
		 *   stream
		 * @derivation runs 16, the rotating stream's exploration as it stood, which no claim reads; steered, one case per
		 *   situation: each steered case reaches the situation its turn aims at by construction (clock.fixtures.ts
		 *   caseGen, an aim for each drawn situation, and every case reaches the rest), and the runner's turns aim a
		 *   window's cases at distinct pending situations (the toolchain's features.ts Turns), so none is pending after as
		 *   many steered cases as there are situations, where it was 16, its pre-conversion count. Each kill's witness is
		 *   every case's: its stamps of two strata and of one statement, which a statement's clock or the wall clock
		 *   reads apart; its readings in both units, swapped; its one reading past half its millisecond, which a rounding
		 *   reads a millisecond on; and its clocked read's answer, which ends in `end`
		 */
		budget: { floor: 4, steered: situations.length },
		check: (clocks, notes: Case<Feature>) => (c) =>
			Effect.scoped(
				Effect.gen(function* () {
					notes.note(c.unit)
					const programs = clockPrograms(c.unit)
					const taken = yield* clocks[c.unit]
					const opened = yield* openedIn(
						Clock,
						{ Wanted: [], Stamp: [], Mark: [], Bounds: [] },
						clockInstall(c.unit),
						taken
					)
					yield* withServedDb(opened.installed, opened.server.roles.app, {}, ({ ctx: db, load }) =>
						Effect.gen(function* () {
							const loaded = yield* load(programs)
							const calls = (name: string) => memberCalls(db, member(loaded, name))
							const call = { params: {} }

							const firstRows = yield* readOnce(calls("reading"))(call)
							const first = onlyReading(firstRows, "now")

							let us = 0n
							do {
								const both = yield* readOnce(calls("both"))(call)
								us = onlyReading(both, "us")
								assert.equal(
									onlyReading(both, "ms"),
									us / 1_000n,
									"one call's milliseconds are its microseconds floored"
								)
							} while (us % 1_000n < 500n)
							notes.note("a reading past half its millisecond")

							const wanted = Arr.map(c.wants, (w, i) => ({
								batch: wantedBatch,
								key: i + 1,
								due: w.past ? first - w.offset : first + perHour[c.unit] + w.offset
							}))
							if (Arr.some(c.wants, (w) => w.past && w.offset === 0n)) {
								notes.note("a row due exactly at the first reading")
							}
							if (Arr.some(c.wants, (w) => !w.past)) {
								notes.note("a row due an hour on")
							}
							if (Arr.every(c.wants, (w) => !w.past)) {
								notes.note("no row due")
							}
							yield* writeOnce(calls("want"))({
								params: {},
								facts: { insert: { Wanted: wanted } }
							})

							const dueCalls = memberCalls(db, member(loaded, "due"))
							if (dueCalls.shape !== "answeredList") {
								return assert.fail("a clocked read is served at its call's instant")
							}
							const answer = yield* Stream.runCollect(dueCalls.answer(call))
							const kinds: ReadonlyArray<string> = Arr.map(answer, (e) => e._tag)
							const expectedKinds: ReadonlyArray<string> = [
								"reset",
								...Arr.map(
									Arr.filter(c.wants, (w) => w.past),
									() => "upsert"
								),
								"ready",
								"end"
							]
							assert.deepEqual(
								kinds,
								expectedKinds,
								"a clocked read's answer is reset, an upsert per due row, ready, then end"
							)
							const dueKeys = Arr.flatMap(c.wants, (w, i) => (w.past ? [i + 1] : []))
							const dueRows = yield* readOnce(dueCalls)(call)
							unorderedEqual(
								Arr.map(dueRows, (row) => (isRecord(row) ? row["key"] : undefined)),
								dueKeys,
								"a clocked read answers exactly the rows due before the first reading"
							)

							const stamped = yield* writeOnce(calls("stamp"))({ params: {}, facts: {} })
							const reads = stamped.reads
							const nowRows = isRecord(reads) ? reads["now"] : undefined
							const reading = onlyReading(Arr.isArray(nowRows) ? nowRows : [], "now")
							const stampRows = yield* readOnce(calls("stamps"))(call)
							const markRows = yield* readOnce(calls("marks"))(call)
							const stampedAt = [...stampRows, ...markRows]
							assert.equal(stampedAt.length, 2 * wanted.length, "every wanted key stamped twice")
							assert.ok(
								Arr.every(stampedAt, (row) => bigintOf(row, "at") === reading),
								`every stamp of the call, in either stratum, is its one reading ${reading}`
							)

							const admitted = yield* Effect.result(readOnce(calls("before"))(call))
							notes.note("a domain that admits the reading")
							assert.ok(
								Result.isSuccess(admitted),
								`a reading before 2100 answers: ${Formatter.format(admitted)}`
							)
							const refused = yield* Effect.result(readOnce(calls("after"))(call))
							notes.note("a domain that refuses the reading")
							assert.ok(
								Result.isFailure(refused) && refused.failure._tag === "refused",
								`a reading before 2100 is refused by a domain of instants after it: ${Formatter.format(refused)}`
							)
						})
					)
				})
			).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "the readings each call delivers, and the rows due before the first reading"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: `, \${inCatalog("transaction_timestamp")}())\``,
				replacement: `, \${inCatalog("statement_timestamp")}())\``,
				why: "The clock reads statement_timestamp(); caught by Mark's stamps against Stamp's."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: `			return \`\${inCatalog("floor")}(\${counted})\``,
				replacement: `			return \`\${inCatalog("round")}(\${counted})\``,
				why: "Milliseconds read rounded, not floored; caught by ms = floor(us / 1000) wherever the reading's microseconds pass 500."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: "\tmicros: microsPerSecond,\n\tmillis: millisPerSecond",
				replacement: "\tmicros: millisPerSecond,\n\tmillis: microsPerSecond",
				why: "The clock's units swapped, microseconds counted as milliseconds; caught by ms = floor(us / 1000) at every reading."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: `, \${inCatalog("transaction_timestamp")}())\``,
				replacement: `, \${inCatalog("clock_timestamp")}())\``,
				why: "The clock reads clock_timestamp(); caught by stamps of one statement apart."
			},
			{
				file: "packages/grizzle/src/adapter/db/handles.ts",
				original: "\t\tanswer: (input) => Stream.concat(events(input), Stream.make(answer.end)),",
				replacement: "\t\tanswer: (input) => events(input),",
				why: "A clocked read answered with no `end` after its ready, its stream ending at the ready; caught by the answer's events."
			}
		]
	})
