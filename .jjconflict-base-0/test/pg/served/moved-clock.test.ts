/**
 * A Db over a moved clock reads every instant of the database's clock as exactly the instant its test states, on
 * PostgreSQL 19, through the statements its served file runs (adapter/db/moved.ts Db.openMoved, its file compiled by
 * compileServedMoved): each reading a clocked parameter binds and each instant an insert stamps is the instant the call
 * states, one instant in every statement of the call, whatever the database's own clock reads, so a time-dependent law
 * judges, and a row is stamped, at the instant the test states, and no test sleeps.
 *
 * Moved holds Lease(id, until) and Mark(id, at), `at` an instant its insert stamps. Its login serves `take`, clocked in
 * microseconds: a lease inserted with `until` computed as the reading plus `budget`, a Range, and its mark stamped, the
 * reading read back in the call's transaction; and `live`, clocked in microseconds: each lease whose `until` is past the
 * call's reading, with that reading. A case's login is served from its file compiled for a moved clock, over a clone of
 * Moved installed as `grizzle generate` drafts it.
 *
 * Property, per case: a lease taken at an instant (the epoch, one of 2026 to the microsecond, one of 2056, the last
 * microsecond of 9999) with a budget of a microsecond to a day, then judged at the instant it was taken at, at
 * its last microsecond within, at its bound or past it. The take is accepted; its read-back reads the stated instant
 * exactly, the lease's `until` is that instant plus the budget, and its mark's `at` is that instant exactly. The lease
 * is live, `live` answering it with the judging instant exactly, exactly when the judging instant is before its bound;
 * at its bound or past it, `live` answers nothing. Oracle: the rule, a moved Db's every reading and stamp of a call is
 * the instant the call states.
 *
 * Kills: the moved instant printed as the transaction's, so every reading is the database's own and the take's reading
 * is not the stated instant; and an insert's stamp reading the transaction's instant, so a mark taken at a stated
 * instant is stamped at the database's own instant, not its call's reading.
 *
 * Features: each taking instant; judged at the taking, at its last instant within, at its bound, past it.
 *
 * A second property: a moved file and a production file never cross. The login's two served logins over one
 * installation, one compiled for a moved clock and one for the transaction's: a moved file's role handed Db.open, and
 * a production file's handed Db.openMoved, are refused at open, at stage schema, as no token of their opener's clock
 * (pool/served.ts readServedRole), as a JavaScript caller hands them (each is a type error, which
 * test/types/examples/fixtures/readme.app.ts states); and a login's two layers, its moved file's and its
 * production file's, provided together, are two (pool/served.ts sessionsKey, by the clock): a Db of each opens on its
 * own file's layer, the production Db reading its clocked read and the moved Db's take reading back the instant it
 * states. Before the clock was a login's, a production file
 * under Db.openMoved opened and ran its clocked reads on the database's own clock.
 *
 * A third property: a moved instant is any instant timestamptz holds. `ahead`, clocked in milliseconds, read at the
 * first and the last microsecond of the clock's range (core/clock.ts clockReadingRange) and at the epoch, answers each
 * instant's milliseconds, floored; an instant a microsecond before the range or after it is refused before any
 * statement, as the call's input, by the instant's EncodingFailure `instantRange`. Before the instant was bound in
 * PostgreSQL's own coordinate, the top 29 years of the range, past int8's microseconds since 1970, were refused by
 * the int8 codec, and the last microsecond of the range was no instant a test could state.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Ref, Result, String as Str } from "effect"
import { Db } from "#adapter/public/db.ts"
import { clockReadingRange } from "#compiler/core/clock.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import {
	judgedAt,
	liveWhenJudged,
	Moved,
	movedInstall,
	movedTemplate,
	type MovingFeature,
	movingFeatures,
	movingGen,
	situations,
	takenAt,
	toRange
} from "#test/pg/served/moved-clock.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { movedServedFixture, servedFixture } from "#test/support/served-db.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/** A Db over a moved clock reads every reading and stamp of a call as exactly the instant the call states, so a lease is judged and a mark stamped at the instant its test states. */
export const aDbOverAMovedClockReadsEveryReadingAndStampOfACallAsExactlyTheInstantTheCallStates =
	property.exhaust(finite(movingGen), {
		box: "each instant taken, under each budget, as the space draws them",
		needs: { fixture: Substrate.fresh(movedTemplate) },
		situations,
		check:
			({ fixture }, k: Case<MovingFeature>) =>
			(c) =>
				Effect.flatMap(fixture, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							k.noteAll(movingFeatures(c))
							const s = yield* Substrate
							const o = yield* openedIn(Moved, {}, movedInstall, taken)
							const names = o.installed.installation.names
							const moved = yield* movedServedFixture(o.installed, o.server)
							return yield* Effect.gen(function* () {
								const at = takenAt(c)
								const instant = yield* Ref.make(at)
								const db = yield* Db.openMoved(moved.login.roles.app, {}, Ref.get(instant))
								const answer = yield* db.workload.take
									.once({
										params: { budget: toRange(c.budget) },
										facts: { insert: { Lease: [{ id: 1 }], Mark: [{ id: 1 }] } }
									})
									.pipe(writeAnswerOf)
								if (answer._tag !== "accepted") {
									return assert.fail(`the take at ${at} is accepted, not ${answer._tag}`)
								}
								assert.deepEqual(
									Arr.map(answer.reads.reading, (row) => row.now),
									[at],
									"the take reads the stated instant back, exactly"
								)
								const until = yield* s.admin.queryValues(
									`SELECT ${quoteIdent(names.column("Lease", "until"))}::text FROM ${printObjectName(names.relation("Lease"))}`,
									[]
								)
								assert.deepEqual(
									Arr.map(until, (row) => BigInt(String(row[0]))),
									[at + c.budget],
									"the lease's until is the stated instant plus its budget"
								)
								const marks = yield* s.admin.queryValues(
									`SELECT ${quoteIdent(names.column("Mark", "at"))}::text FROM ${printObjectName(names.relation("Mark"))}`,
									[]
								)
								assert.deepEqual(
									Arr.map(marks, (row) => BigInt(String(row[0]))),
									[at],
									"the mark is stamped at the stated instant, exactly"
								)
								const judged = judgedAt(c)
								yield* Ref.set(instant, judged)
								const answered = yield* db.workload.live.once()
								const live = Arr.map(Arr.fromIterable(answered), (row) => ({
									id: row.id,
									now: row.now
								}))
								assert.deepEqual(
									live,
									liveWhenJudged(c) ? [{ id: 1, now: judged }] : [],
									liveWhenJudged(c)
										? "the lease judged before its bound is live, read at the judging instant exactly"
										: `the lease judged at or past its bound, ${judged - at - c.budget} microseconds past, is no longer live`
								)
							}).pipe(Effect.scoped, withLayer(moved.layer))
						}).pipe(Effect.scoped),
						Substrate,
						taken.substrate
					)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "a moved Db's every reading and stamp of a call is the instant the call states"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: "\t\t\treturn movedReading(exprText(instant.at), unit)",
				replacement: "\t\t\treturn transactionReading(unit)",
				why: "The moved instant reads the transaction's: every reading is the database's own instant, so the take reads back an instant it never stated."
			},
			{
				file: "packages/engine/src/physical/ddl/clock.ts",
				original: "\t\t\t\t\t\t\tcondition: and([mover, movedStated]),\n",
				replacement: "\t\t\t\t\t\t\tcondition: lit.bool(false),\n",
				why: "An insert's stamp reads the transaction's instant: a mark taken at a stated instant is stamped at the database's own instant, not at the instant its call states, which its lease's until and read-back read."
			}
		]
	})

/** How a role may cross from a file of one clock to the opener of the other's, and the two files' layers side by side. */
const crossings = [
	"a moved file's role handed Db.open",
	"a production file's role handed Db.openMoved",
	"both files' layers of one login, a Db of each"
] as const

type Crossing = (typeof crossings)[number]

const crossingGen: Gen<Crossing> = (source) => source.draw(element(crossings))

/** A moved file and a production file never cross: each's role is refused by the other's opener, at open. */
export const aMovedFileAndAProductionFileNeverCrossEachsRoleIsRefusedByTheOthersOpenerAtOpen =
	property.exhaust(finite(crossingGen), {
		box: "each crossing of a role from a file of one clock to the other's opener",
		needs: { fixture: Substrate.fresh(movedTemplate) },
		situations: crossings,
		check:
			({ fixture }, k: Case<Crossing>) =>
			(crossing) =>
				Effect.flatMap(fixture, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							k.note(crossing)
							const o = yield* openedIn(Moved, {}, movedInstall, taken)
							const moved = yield* movedServedFixture(o.installed, o.server)
							const production = yield* servedFixture(o.installed, o.server)
							const productionRole = production.login.roles.app
							const instant = Effect.succeed(0n)
							switch (crossing) {
								case "a moved file's role handed Db.open": {
									const opened = yield* Effect.result(
										Db.open(trusted<typeof productionRole>(moved.login.roles.app), {})
									).pipe(Effect.scoped, withLayer(moved.layer), withLayer(production.layer))
									assert.ok(
										Result.isFailure(opened) && opened.failure.stage === "schema",
										`a moved file's role is no token Db.open reads: ${String(Result.isFailure(opened) && opened.failure.message)}`
									)
									return
								}
								case "a production file's role handed Db.openMoved": {
									const opened = yield* Effect.result(
										Db.openMoved(trusted<typeof moved.login.roles.app>(productionRole), {}, instant)
									).pipe(Effect.scoped, withLayer(moved.layer), withLayer(production.layer))
									assert.ok(
										Result.isFailure(opened) && opened.failure.stage === "schema",
										`a production file's role is no token Db.openMoved reads: ${String(Result.isFailure(opened) && opened.failure.message)}`
									)
									return
								}
								case "both files' layers of one login, a Db of each": {
									const at = 2_717_366_400_000_001n
									const answered = yield* Effect.gen(function* () {
										const productionDb = yield* Db.open(productionRole, {})
										const movedDb = yield* Db.openMoved(
											moved.login.roles.app,
											{},
											Effect.succeed(at)
										)
										yield* productionDb.workload.live.once()
										return yield* movedDb.workload.take
											.once({
												params: { budget: toRange(1n) },
												facts: { insert: { Lease: [{ id: 1 }], Mark: [{ id: 1 }] } }
											})
											.pipe(writeAnswerOf)
									}).pipe(
										Effect.result,
										Effect.scoped,
										withLayer(production.layer),
										withLayer(moved.layer)
									)
									if (Result.isFailure(answered) || answered.success._tag !== "accepted") {
										return assert.fail(
											`each Db opens on its own file's layer and runs: ${Result.isFailure(answered) ? answered.failure.message : answered.success._tag}`
										)
									}
									assert.deepEqual(
										Arr.map(answered.success.reads.reading, (row) => row.now),
										[at],
										"the moved Db runs its moved file, reading the stated instant, beside the production file's layer"
									)
									return
								}
							}
						}).pipe(Effect.scoped),
						Substrate,
						taken.substrate
					)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "a role, its login and its layer are of one clock, and each opener opens its own clock's alone"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/pool/served.ts",
				original: '\t\ttypeof role !== "string" ||\n\t\tdata["clock"] !== clock\n',
				replacement: '\t\ttypeof role !== "string"\n',
				why: "A token of either clock is read as the opener's: a production file's role opens under Db.openMoved on the moved file's layer, and its once runs where the test believes its file runs."
			},
			{
				file: "packages/grizzle/src/adapter/pool/served.ts",
				original: `\tContext.Service<I, ServedSessions>(\`\${keyPrefix}\${clock}/\${base}/\${login}\`)`,
				replacement: `\tContext.Service<I, ServedSessions>(\`\${keyPrefix}\${base}/\${login}\`)`,
				why: "A login's moved and production layers share one key, one shadowing the other: the moved Db opens on the production file's layer and its take reads the database's own clock, not the instant it stated."
			}
		]
	})

/** The instants a moved call states, against the clock's range. */
const statings = {
	"the first microsecond of the range": clockReadingRange.micros.low,
	"the epoch": 0n,
	"the last microsecond of the range": clockReadingRange.micros.high,
	"a microsecond before the range": clockReadingRange.micros.low - 1n,
	"a microsecond after the range": clockReadingRange.micros.high + 1n
} as const

type Stating = keyof typeof statings

/** The statings' names, each once. */
const statingNames = [
	"the first microsecond of the range",
	"the epoch",
	"the last microsecond of the range",
	"a microsecond before the range",
	"a microsecond after the range"
] as const satisfies ReadonlyArray<Stating>

const statingGen: Gen<Stating> = (source) => source.draw(element(statingNames))

/** The milliseconds since the Unix epoch a reading of `micros` answers, floored. */
const floorMillis = (micros: bigint): bigint =>
	micros >= 0n || micros % 1000n === 0n ? micros / 1000n : micros / 1000n - 1n

/** A moved instant is any instant timestamptz holds, and one outside the clock's range is refused before any statement. */
export const aMovedInstantIsAnyInstantTimestamptzHoldsAndOneOutsideTheClocksRangeIsRefusedBeforeAnyStatement =
	property.exhaust(finite(statingGen), {
		box: "the first and last microsecond of the clock's range, the epoch, and one microsecond past either end",
		needs: { fixture: Substrate.fresh(movedTemplate) },
		situations: statingNames,
		check:
			({ fixture }, k: Case<Stating>) =>
			(stating) =>
				Effect.flatMap(fixture, (taken) =>
					Effect.provideService(
						Effect.gen(function* () {
							k.note(stating)
							const o = yield* openedIn(Moved, {}, movedInstall, taken)
							const moved = yield* movedServedFixture(o.installed, o.server)
							return yield* Effect.gen(function* () {
								const at = statings[stating]
								const db = yield* Db.openMoved(moved.login.roles.app, {}, Effect.succeed(at))
								const read = yield* Effect.result(db.workload.ahead.once())
								const within =
									at >= clockReadingRange.micros.low && at <= clockReadingRange.micros.high
								if (!within) {
									assert.ok(
										Result.isFailure(read) &&
											read.failure._tag === "input" &&
											Str.includes("instantRange")(read.failure.message),
										`an instant outside the clock's range is refused as the call's input: ${Result.isFailure(read) ? read.failure.message : "answered"}`
									)
									return
								}
								assert.ok(
									Result.isSuccess(read),
									`an instant of the range is read: ${String(Result.isFailure(read) && read.failure.message)}`
								)
								assert.deepEqual(
									Arr.map(Arr.fromIterable(read.success), (row) => row.now),
									[floorMillis(at)],
									"the reading is the stated instant's milliseconds, floored"
								)
							}).pipe(Effect.scoped, withLayer(moved.layer))
						}).pipe(Effect.scoped),
						Substrate,
						taken.substrate
					)
				).pipe(bounded),
		oracle: {
			kind: "specification",
			name: "core/clock.ts clockReadingRange: the instants timestamptz holds, from MIN_TIMESTAMP to the one before END_TIMESTAMP"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/clock.ts",
				original: "\t\t? Result.ok(at - postgresEpochMicros)",
				replacement: "\t\t? Result.ok(at)",
				why: "The instant is bound in Unix microseconds while the statement reads PostgreSQL's coordinate: every reading is 30 years late, and the last microsecond of the range is no int8."
			},
			{
				file: "packages/engine/src/core/clock.ts",
				original: "\tat >= clockReadingRange.micros.low && at <= clockReadingRange.micros.high",
				replacement: "\tat >= clockReadingRange.micros.low",
				why: "An instant after the range is bound and sent: its statement is PostgreSQL's refusal, never the instant's own refusal before any statement."
			}
		]
	})
