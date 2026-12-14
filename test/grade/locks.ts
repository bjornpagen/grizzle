/**
 * GRADE's lock-budget cases (QTI-V1-NAMES item 4): v1's writer serialization under both lock budgets at the old pin
 * 2248ec04, executed on PostgreSQL 19 clusters of their own whose max_locks_per_transaction is 256 and 1024, with the
 * sealed v1 catalog installed and populated in each. A writer of the v1 writer role borrows a batch of 64 key locks of
 * one bulk kind through v1's own qti.__borrow_escalating with reserve 209: at 256 the batch cannot fit (2 x 64 > 256 -
 * 209) and escalates to the kind's one exclusive lock, so a second writer of a disjoint batch of that kind waits; at
 * 1024 it fits and takes its 64 key locks under the kind's shared lock, so a disjoint batch runs beside it and only an
 * overlapping key waits. Each case counts the advisory locks the first writer holds (pg_locks) and the borrow calls
 * executed. The same serialization across v1's rename (live timeback_lists__* roles drained before qti__* serve,
 * never overlapping) waits on the release owner's approved name map and in-place rename, and is red until it exists.
 */

import { Array as Arr, Effect } from "effect"
import { fail, succeed } from "#test/e2e/harness.ts"
import { type Context, type GradeCase, v1Of } from "#test/grade/cases.ts"
import { scalar, type Server, session, show } from "#test/grade/pg.ts"
import { dropV1, installV1, populateV1, roleOf, type V1 } from "#test/grade/v1.ts"

/**
 * The two lock budgets QTI-V1-NAMES names, max_locks_per_transaction of each cluster, and what Bjorn states the batch
 * does under each: escalate to its kind's lock at 256, take its keys' locks at 1024.
 */
const budgets = [256, 1024] as const
const escalatesAt: Readonly<Record<(typeof budgets)[number], boolean>> = { 256: true, 1024: false }

/** The reserve v1's writer passes at the old pin, and the batch it borrows. */
const reserve = 209
const batch = 64

/** The bulk kind of the batches: a lock id's kind is its high 16 bits (__borrow_escalating's mask). */
const kind = 1n << 48n

/** The ids of a batch of `batch` keys of the kind, from key `from`. */
const idsFrom = (from: number): ReadonlyArray<string> =>
	Array.from({ length: batch }, (_, i) => `${kind + BigInt(from + i)}`)

const clusterOf = (ctx: Context, budget: number): Server => ({
	socket: `${ctx.run.socket}-grizzle-grade-l${budget}`,
	superuser: ctx.server.superuser
})

const borrow = (ids: ReadonlyArray<string>) => ({
	text: "SELECT qti.__borrow_escalating($1::bigint[], $2::boolean[], $3, $4::bigint[])",
	values: [ids, Arr.map(ids, () => true), reserve, [`${kind}`]]
})

const budgetCase = (ctx: Context, budget: (typeof budgets)[number]): GradeCase => ({
	name: `lock-budget-${budget}`,
	owner: "GRADE",
	setup: false,
	needs: ["v1-populated"],
	body: Effect.gen(function* () {
		const server = clusterOf(ctx, budget)
		const v1: V1 = v1Of(ctx, `lk${budget}`)
		yield* Effect.scoped(
			Effect.gen(function* () {
				const s = yield* session(server, "postgres", server.superuser)
				yield* s.rows(`ALTER SYSTEM SET max_locks_per_transaction = ${budget}`, [])
			})
		)
		yield* succeed(ctx.run, `lock-budget-${budget}`, { side: "repository" }, "systemctl", [
			"--user",
			"restart",
			`postgres@grizzle-grade-l${budget}`
		])
		return yield* Effect.gen(function* () {
			yield* installV1(ctx.run, `lock-budget-${budget}`, server, ctx.sealed, v1)
			yield* populateV1(server, v1)
			return yield* Effect.scoped(
				Effect.gen(function* () {
					const writer = () =>
						Effect.gen(function* () {
							const w = yield* session(
								server,
								v1.database,
								roleOf(v1, "timeback_lists__timeback_writer_app")
							)
							yield* w.rows(`SET ROLE "${roleOf(v1, "timeback_lists__writer")}"`, [])
							yield* w.rows("SET lock_timeout = '1s'", [])
							return w
						})
					const su = yield* session(server, v1.database, server.superuser)
					const settingRows = yield* su.rows("SHOW max_locks_per_transaction", [])
					const setting = scalar(settingRows)
					if (setting !== `${budget}`) {
						return yield* fail(
							`the cluster runs max_locks_per_transaction ${setting}, not ${budget}`
						)
					}
					const a = yield* writer()
					const b = yield* writer()
					yield* a.rows("BEGIN", [])
					const first = borrow(idsFrom(1))
					yield* a.rows(first.text, first.values)
					const heldRows = yield* su.rows(
						"SELECT count(*) FROM pg_locks WHERE pid = $1 AND locktype = 'advisory' AND granted",
						[a.pid]
					)
					const held = scalar(heldRows)
					const escalates = escalatesAt[budget]
					const expectedHeld = escalates ? "1" : `${batch + 1}`
					if (held !== expectedHeld) {
						return yield* fail(`the first writer holds ${held} advisory locks, not ${expectedHeld}`)
					}
					yield* b.rows("BEGIN", [])
					const disjoint = borrow(idsFrom(101))
					const disjointRan = yield* b.run(disjoint.text, disjoint.values)
					yield* b.run("ROLLBACK", [])
					yield* b.rows("BEGIN", [])
					const overlapping = borrow(idsFrom(batch))
					const overlapRan = yield* b.run(overlapping.text, overlapping.values)
					yield* b.run("ROLLBACK", [])
					yield* a.rows("COMMIT", [])
					yield* b.rows("BEGIN", [])
					const afterRan = yield* b.run(overlapping.text, overlapping.values)
					yield* b.run("COMMIT", [])
					const disjointOk = escalates
						? disjointRan.tag === "Refused" && disjointRan.code === "55P03"
						: disjointRan.tag === "Done"
					const overlapOk = overlapRan.tag === "Refused" && overlapRan.code === "55P03"
					if (!disjointOk || !overlapOk || afterRan.tag !== "Done") {
						return yield* fail(
							`serialization wrong at ${budget}: disjoint ${show(disjointRan)}, overlapping ${show(overlapRan)}, after commit ${show(afterRan)}`
						)
					}
					return `max_locks_per_transaction ${budget}, reserve ${reserve}, batch ${batch}: the first writer ${escalates ? "escalated to the kind's 1 exclusive lock" : `took ${held} advisory locks (64 keys and the kind's shared lock)`}; a disjoint batch ${escalates ? "waited (55P03 at 1 s)" : "ran beside it"}; an overlapping batch waited (55P03); after the first committed it ran; 4 borrow calls executed`
				})
			)
		}).pipe(Effect.ensuring(Effect.ignore(dropV1(ctx.run, `lock-budget-${budget}`, server, v1))))
	})
})

export const lockCases = (ctx: Context): ReadonlyArray<GradeCase> => [
	...Arr.map(budgets, (b) => budgetCase(ctx, b)),
	{
		name: "lock-budgets-across-v1-rename",
		owner: "INSTALL-KEY",
		setup: false,
		needs: ["lock-budget-256", "lock-budget-1024"],
		body: fail(
			"no in-place v1 rename to run on the populated copy: the release owner's rendered name map (qti_content, qti_traits, qti_rubrics, qti_history, qti_current, qti_lists; qti__<login>_app) is not approved, so timeback_lists__* writers draining before qti__* writers serve cannot execute yet"
		)
	}
]
