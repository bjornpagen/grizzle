/**
 * No caller reaches a clock's head beyond the rows its entry admits, nor states the instant a stamp takes
 * (physical/ddl/stamps.ts, physical/ddl/clocked.ts, physical/ddl/clock.ts), on PostgreSQL 19: the stamp function of a
 * scope takes no clock, and only writes no head. No role holds EXECUTE on it: `student`, writing Visit through a
 * filtered query entry, is refused a direct call (42501), its flights calling it as the writer; and a caller that
 * holds EXECUTE on it (the test harness's grant to student), calling it directly at another learner's key, sets
 * nothing that learner's next lawful insert reads; and the installation's clock moves for a session whose login holds EXECUTE on it alone, so the instant a
 * non-mover sets for its transaction is ignored. The clock's reading `__now` is an SQL invoker PostgreSQL inlines, so a
 * stamp's or a guard's reading of an unmoved clock costs its expression, never a call: the budget of a reading, what
 * transaction_timestamp() costs beside one setting's lookup.
 *
 * Schema (clock-reach.fixtures.ts): Visit(learner, at instant, kind) keyed (learner, at), its clock's scope the unit
 * Learner; `student` inserts Visit where kind = 1, `filer` inserts any visit. The box, exhausted: student's login holds
 * EXECUTE on the clock or not (a test harness's grant, `GRANT EXECUTE ON FUNCTION "<schema>"."__now"() TO "<login>"`),
 * and student's transaction moves the clock a year past the stored visit or states nothing. filer files a visit at
 * learner 2; student, in a session of its own login, calls Learner's stamp function at learner 2 and commits; filer
 * files another visit at learner 2.
 *
 * Properties, per case: a later statement of student's transaction stamps its own learner 5 at the instant its first
 * row there took; the stamp function takes the key arrays alone, a call that states a clock refused (42883), int8's
 * greatest instant among them; the stamp returns its key and its stamp alone (write/insert/stamp.ts stampOutput), never
 * the head's stamper, which at grizzle 29776142 told student whether learner 2 was ever stamped and by which transaction; the plan of a statement reading the clock calls no `__now`; a clock moved to the instant whose reading is int8's greatest is refused (22008) for a
 * mover and ignored for any other session, so no head reaches a value whose successor overflows;
 * student's call answers the moved instant where its login may move the clock and it moved it, else an instant of the
 * database's clock, at or before the moment it committed; learner 2's head is as filer's visit left it, its instant and
 * its stamper; filer's second visit stands above its first, at or before the moment it committed, never at the moved
 * instant.
 *
 * Oracle: the specification, docs/reads-and-writes.md "Instants". Red at grizzle 07a5d10d (neon-cutover
 * mig-roles-ddl#own-2): the stamp function took `__clock` and advanced the head to `greatest(__clock, h + 1)`, so
 * student's call pushed learner 2's head a year ahead and filer's second visit stood there. Kill, by hand and kept: the
 * guard's setting of the head left out (clocked.ts `settled` the lock alone) and the stamp writing the head again turns
 * the head-unchanged property red.
 *
 * Features: a mover and a non-mover, a moved and an unmoved transaction.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached as ReachedOf } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Result, String as Str } from "effect"
import { Db } from "#adapter/public/db.ts"
import { movedClockSetting, postgresEpochMicros } from "#compiler/core/clock.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { int8Max } from "#compiler/core/integers.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { visitsAt, visitsTemplate } from "#test/pg/write/clock-reach/clock-reach.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { pgErrorFields } from "#test/support/substrate/errors.ts"
import {
	claimsOfNoFact,
	ownerSession,
	Substrate,
	worldSession
} from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

type Reached = "a mover" | "a non-mover" | "a moved transaction" | "an unmoved transaction"

/** A case: whether student's login may move the clock, and whether its transaction moves it. */
interface Reach {
	readonly mover: boolean
	readonly moved: boolean
}

const reaches = [
	{ mover: false, moved: false },
	{ mover: false, moved: true },
	{ mover: true, moved: false },
	{ mover: true, moved: true }
] as const satisfies ReadonlyArray<Reach>

/** A year in microseconds: how far student moves the clock past the stored visit. */
const year = 365n * 24n * 3600n * 1_000_000n

/** A filtered writer's direct stamp of another learner's key sets nothing that learner's next instant reads, and a
 * non-mover's moved clock is ignored. */
export const aFilteredWriterNeitherReachesAnotherKeysClockNorStatesItsInstant = property.exhaust(
	finite((s) => s.draw(element(reaches))),
	{
		needs: { visits: Substrate.fresh(visitsTemplate) },
		situations: [
			"a mover",
			"a non-mover",
			"a moved transaction",
			"an unmoved transaction"
		] satisfies ReadonlyArray<ReachedOf<Reached>>,
		check:
			({ visits }, c: Case<Reached>) =>
			(reach: Reach) =>
				visits.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								c.note(reach.mover ? "a mover" : "a non-mover")
								c.note(reach.moved ? "a moved transaction" : "an unmoved transaction")
								const m = taken.value
								const s0 = visitsAt(m.declared)
								const s = yield* Substrate
								const owner = yield* s.session({ ...ownerSession(), label: "visits owner" })
								const names = m.installation.names
								const head = names.head({ kind: "unit", unit: "Learner" })
								const stamp = names.stamp({ kind: "unit", unit: "Learner" })
								const headTable = `${quoteIdent(head.schema)}.${quoteIdent(head.name)}`
								const visitTable = names.relation(s0.Visit.name)
								const stampFn = `${quoteIdent(stamp.schema)}.${quoteIdent(stamp.name)}`
								const served = yield* servedFixture(m, s0.login)
								const file = Effect.gen(function* () {
									const db = yield* Db.open(served.login.roles.filer, {})
									return yield* db.workload.file
										.once({ params: {}, facts: { insert: { Visit: [{ learner: 2, kind: 2 }] } } })
										.pipe(writeAnswerOf)
								}).pipe(withLayer(served.layer))
								const nowMicros = owner
									.values(
										`SELECT (extract(epoch FROM clock_timestamp()) * 1000000)::bigint::text`,
										[]
									)
									.pipe(Effect.map((rows) => BigInt(String(rows[0]?.[0]))))
								const headRow = owner
									.values(
										`SELECT __instant::text, __stamper::text FROM ${headTable} WHERE learner = 2`,
										[]
									)
									.pipe(Effect.map((rows) => Arr.map(rows, (r) => Arr.map(r, String))))
								const inlined = yield* owner.values(
									`EXPLAIN (VERBOSE, COSTS OFF) SELECT ${quoteIdent(names.schema)}.${quoteIdent(identifierOf(identity.clockNow()))}()`,
									[]
								)
								const plan = Arr.join(
									Arr.map(inlined, (r) => String(r[0])),
									"; "
								)
								assert.ok(
									!Str.includes(`${identifierOf(identity.clockNow())}()`)(plan),
									`the clock's reading is inlined into the statement that reads it, no call of it planned: ${plan}`
								)
								yield* file
								const before = yield* headRow
								assert.equal(before.length, 1, "filer's visit set learner 2's head")
								const h = BigInt(String(before[0]?.[0]))
								const world = m.world(s0.student)
								if (reach.mover) {
									yield* owner.query(
										`GRANT EXECUTE ON FUNCTION ${quoteIdent(names.schema)}.${quoteIdent(identifierOf(identity.clockNow()))}() TO ${quoteIdent(world.login.role)}`,
										[]
									)
								}
								const student = yield* s.session(worldSession(world, claimsOfNoFact))
								const refused = yield* Effect.result(
									student.values(`SELECT * FROM ${stampFn}(ARRAY[2])`, [])
								)
								assert.equal(
									Result.isFailure(refused) ? pgErrorFields(refused.failure)?.code : undefined,
									"42501",
									"student's direct call of Learner's stamp is refused: its flights call it as the writer"
								)
								yield* owner.query(
									`GRANT EXECUTE ON FUNCTION ${stampFn} TO ${quoteIdent(world.role)}`,
									[]
								)
								const far = h + year
								const clockArgument = yield* Effect.result(
									student.values(`SELECT * FROM ${stampFn}(ARRAY[2], ${int8Max}::bigint)`, [])
								)
								assert.ok(
									Result.isFailure(clockArgument),
									"the stamp function takes the key arrays alone: a call that states a clock is refused"
								)
								yield* student.query("BEGIN", [])
								yield* student.query(
									`SELECT pg_catalog.set_config('${movedClockSetting}', '${int8Max - postgresEpochMicros}', true)`,
									[]
								)
								const atBound = yield* Effect.result(
									student.values(`SELECT __instant::text FROM ${stampFn}(ARRAY[3])`, [])
								)
								yield* student.query("ROLLBACK", [])
								assert.equal(
									Result.isFailure(atBound),
									reach.mover,
									"a mover's clock moved to int8's bound is refused, so no head reaches it; a non-mover's is ignored"
								)
								const returned = yield* student.values(
									`SELECT pg_catalog.array_to_string(ARRAY(SELECT pg_catalog.jsonb_object_keys(pg_catalog.to_jsonb(s)) ORDER BY 1), ',') FROM ${stampFn}(ARRAY[2]) AS s`,
									[]
								)
								assert.deepEqual(
									Arr.map(returned, (r) => String(r[0])),
									["__instant,learner"],
									"the stamp returns its key and its stamp alone, nothing of who stamped learner 2's head"
								)
								yield* student.query("BEGIN", [])
								if (reach.moved) {
									yield* student.query(
										`SELECT pg_catalog.set_config('${movedClockSetting}', '${far - postgresEpochMicros}', true)`,
										[]
									)
								}
								const stamped = yield* student.values(
									`SELECT __instant::text FROM ${stampFn}(ARRAY[2])`,
									[]
								)
								yield* student.query("COMMIT", [])
								const committed = yield* nowMicros
								const instant = BigInt(String(stamped[0]?.[0]))
								if (reach.mover && reach.moved) {
									assert.equal(
										instant,
										far,
										"a mover's moved transaction stamps at the instant it states"
									)
								} else {
									assert.ok(
										instant > h && instant <= committed,
										`student's stamp is the database's own instant, above the head and by its commit: ${instant}, head ${h}, committed ${committed}`
									)
								}
								const after = yield* headRow
								assert.deepEqual(
									after,
									before,
									"learner 2's head is as filer's visit left it: student's stamp set nothing"
								)
								yield* student.query("BEGIN", [])
								const ownFirst = yield* student.values(
									`SELECT __instant::text FROM ${stampFn}(ARRAY[5])`,
									[]
								)
								const ownAt = String(ownFirst[0]?.[0])
								yield* student.query(
									`INSERT INTO ${quoteIdent(visitTable.schema)}.${quoteIdent(visitTable.name)} (learner, at, kind) VALUES (5, ${ownAt}, 1)`,
									[]
								)
								const ownAgain = yield* student.values(
									`SELECT __instant::text FROM ${stampFn}(ARRAY[5])`,
									[]
								)
								yield* student.query("COMMIT", [])
								assert.equal(
									BigInt(String(ownAgain[0]?.[0])),
									BigInt(ownAt),
									"a later statement of student's transaction stamps its own learner's key at the instant its first row took"
								)
								yield* file
								const filedAt = yield* nowMicros
								const visits = yield* owner.values(
									`SELECT at::text FROM ${quoteIdent(visitTable.schema)}.${quoteIdent(visitTable.name)} WHERE learner = 2 ORDER BY at`,
									[]
								)
								assert.equal(visits.length, 2, "filer's two visits at learner 2")
								const [first, second] = Arr.map(visits, (r) => BigInt(String(r[0])))
								assert.ok(
									first !== undefined &&
										second !== undefined &&
										second > first &&
										second <= filedAt,
									`filer's second visit stands above its first at the database's instant, never at the moved one: ${first}, ${second}, by ${filedAt}`
								)
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped,
					bounded
				),
		oracle: { kind: "specification", name: `docs/reads-and-writes.md "Instants"` },
		box: "student's login a mover or not, its transaction moved a year ahead or not, its direct stamp of learner 2 between filer's two visits there",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/stamps.ts",
				original:
					'\t\t\t\t\t\t\t{ when: binary("=", readAt(headStamper), thisTransaction), result: readAt(at) },\n',
				replacement:
					'\t\t\t\t\t\t\t{ when: binary("=", readAt(headStamper), thisTransaction), result: { kind: "greatest", args: [clock, binary("+", readAt(at), one)] } },\n',
				why: "A stamp at a key its own transaction's guard already set steps past it: student's second statement stamps one past its first row's instant, which the guard refuses a row at."
			},
			{
				file: "packages/engine/src/physical/ddl/clock.ts",
				original: "\t\t\t\t\t\t\tcondition: and([mover, movedStated]),\n",
				replacement: "\t\t\t\t\t\t\tcondition: movedStated,\n",
				why: "The clock moves for any session that sets it: student, no mover, stamps at the year it states, and so would every production login."
			},
			{
				file: "packages/engine/src/write/insert/stamp.ts",
				original: "\t\t{ name: headValue(head).column, type: stampType }\n",
				replacement:
					'\t\t{ name: headValue(head).column, type: stampType },\n\t\t{ name: "__stamper", type: { kind: "builtin", name: "xid8", array: false } }\n',
				why: "The stamp returns its head's stamper beside its stamp: a role calling it at another learner's key learns whether that key was ever stamped, and by which transaction."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: `\t\t\t\`LANGUAGE \${fn.language} \${fn.volatility}\${parallelClause(fn.parallel)} SECURITY INVOKER\`\n`,
				replacement: `\t\t\t\`LANGUAGE \${fn.language} \${fn.volatility}\${parallelClause(fn.parallel)} SECURITY DEFINER\`\n`,
				why: "The clock's reading a definer, which PostgreSQL never inlines: every stamp and guard calls it, a definer's call and its search_path's setting per reading, about a microsecond each."
			}
		]
	}
)
