/**
 * A role's write privilege names the variant arms it may write, and PostgreSQL holds every writer to them: a writable
 * query entry whose filter holds the variant's tag to some arms is the role's one door to the relation, so a write of
 * another arm is outside it, `outsideWorld` from a served write and 42501 from a direct writer's INSERT, which the
 * entry's row policy refuses (physical/ddl/roles.ts, `WITH CHECK` its membership), and a write of an arm it names is
 * stored. metis's history load is such a writer: it states AlphaTest's own provenance on an Assignment and never a
 * staff author, where a grant per relation could hold it only while each author kind was a relation of its own.
 *
 * The box: Assignment(child, number, madeBy), madeBy a variant of two arms, staff{by} and history{user}, inserted by
 * `loader` only through HistoryAssignment, whose filter is `Provenance.tag(madeBy) in [history]`
 * (arm-grants.fixtures.ts); one assignment of each arm, written by the load's served write and by a direct writer
 * acting as its role.
 *
 * Oracle: the entry's meaning, its rows the history arm's: a history assignment is stored, a staff one refused and
 * absent after, read back by the owner.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Result, String as Str } from "effect"
import { Db } from "#adapter/public/db.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import {
	type ArmWrite,
	armsAt,
	armsTemplate,
	armWriteGen
} from "#test/pg/write/arm-grants/arm-grants.fixtures.ts"
import { listedRows, writeAnswerOf } from "#test/support/calls.ts"
import { namesOf, parsedName } from "#test/support/kernel/naming.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { pgErrorFields } from "#test/support/substrate/errors.ts"
import { ownerSession, Substrate, worldSession } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"
import { tokenOf } from "#test/support/worlds.ts"

/** A role writes only the variant arms its writable entry's filter names, refused at any other by every writer. */
export const aRoleWritesOnlyTheVariantArmsItsWritableEntryNamesAndEveryWriterIsHeldToThem =
	property.exhaust(finite(armWriteGen), {
		needs: { arms: Substrate.fresh(armsTemplate) },
		situations: [
			"served staff",
			"served history",
			"direct staff",
			"direct history"
		] satisfies ReadonlyArray<Reached<ArmWrite>>,
		check:
			({ arms }, c: Case<ArmWrite>) =>
			(write) =>
				arms.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const m = taken.value
								const armsOf = armsAt(m.declared)
								const s = yield* Substrate
								const owner = yield* s.session({ ...ownerSession(), label: "arms owner" })
								const names = namesOf(m)
								const table = names.table(armsOf.Assignment)
								const history = write === "served history" || write === "direct history"
								const madeBy = names.column(armsOf.Assignment, "madeBy")
								const composite = printObjectName(m.names.variantRow(parsedName("Provenance")))
								const domain = printObjectName(m.names.variantDomain(parsedName("Provenance")))
								/** A value of Provenance as a direct writer spells it: its tag's code, history 0 and staff 1 in their
								 * UTF-16 order, then history's user and staff's by. */
								const valueOf = (arm: "staff" | "history"): string =>
									`${arm === "history" ? "ROW(0::int2, 7, NULL)" : "ROW(1::int2, NULL, 7)"}::${composite}::${domain}`
								const columns = Arr.join(
									Arr.map(["child", "number", "madeBy"] as const, (f) =>
										names.column(armsOf.Assignment, f)
									),
									", "
								)
								yield* owner.query(
									`INSERT INTO ${table} (${columns}) VALUES (2, 1, ${valueOf("staff")})`,
									[]
								)
								if (write === "served staff" || write === "served history") {
									const loading = yield* servedFixture(m, armsOf.login)
									const answer = yield* Effect.gen(function* () {
										const db = yield* Db.open(loading.login.roles.loader, { token: tokenOf({}) })
										return yield* db.workload.load
											.once({
												params: {},
												facts: {
													insert: {
														HistoryAssignment: [
															{
																child: 1,
																number: 1,
																madeBy: history
																	? { tag: "history" as const, user: 7 }
																	: { tag: "staff" as const, by: 7 }
															}
														]
													}
												}
											})
											.pipe(writeAnswerOf, Effect.result)
									}).pipe(withLayer(loading.layer))
									if (Result.isFailure(answer)) {
										return assert.fail(
											`the load's ${write} failed with ${answer.failure._tag}: ${answer.failure.message}`
										)
									}
									assert.equal(
										answer.success._tag,
										history ? "accepted" : "outsideWorld",
										`the load's ${write}: its answer`
									)
								} else {
									const direct = yield* s.session({
										...worldSession(m.world(armsOf.loader), { kind: "none" }),
										label: "a direct history load"
									})
									const sent = yield* Effect.result(
										direct.query(
											`INSERT INTO ${table} (${columns}) VALUES (1, 1, ${valueOf(history ? "history" : "staff")})`,
											[]
										)
									)
									const fields = sent._tag === "Failure" ? pgErrorFields(sent.failure) : undefined
									if (history) {
										assert.equal(fields?.code, undefined, `the direct ${write} is stored`)
									} else {
										assert.equal(
											fields?.code,
											"42501",
											`the direct ${write} is refused by PostgreSQL`
										)
										assert.ok(
											Str.startsWith("new row violates row-level security policy")(
												fields?.message ?? ""
											),
											`refused by the entry's row policy: ${fields?.message ?? ""}`
										)
									}
								}
								c.note(write)
								const stored = yield* owner.values(
									`SELECT (${madeBy}).tag FROM ${table} ORDER BY 1`,
									[]
								)
								assert.deepEqual(
									stored,
									history ? [[0], [1]] : [[1]],
									`the assignments' tags after the ${write}, the operator's staff assignment among them`
								)
								const served = yield* servedFixture(m, armsOf.login)
								const read = yield* Effect.gen(function* () {
									const db = yield* Db.open(served.login.roles.loader, { token: tokenOf({}) })
									return yield* listedRows(db.workload.assignments.once({ params: {}, facts: {} }))
								}).pipe(withLayer(served.layer))
								assert.deepEqual(
									Arr.map(read, (a) => a.madeBy.tag),
									history ? ["history", "staff"] : ["staff"],
									`the load reads every assignment whole after the ${write}, a staff one among them`
								)
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped
				),
		oracle: {
			kind: "specification",
			name: "the entry's rows, the history arm's: a history assignment stored, a staff one refused and absent"
		},
		box: "one assignment of each arm of Provenance, inserted through HistoryAssignment by the load's served write and by a direct writer acting as its role",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/roles.ts",
				original: "\t\t\treturn narrowedFilter(membership.disjuncts)\n",
				replacement: "\t\t\treturn lit.bool(true)\n",
				why: "A filtered entry's row policy admits every row: a direct writer acting as the load stores a staff author, the arm its entry leaves out."
			}
		]
	})
