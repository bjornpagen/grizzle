import { assert, deepEquals, defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Formatter, Option, Record as Rec, Result } from "effect"
import { openServed } from "#adapter/db/served.ts"
import { type TransientTag } from "#compiler/core/errors.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, natural, int4 } from "#compiler/public/fields.ts"
import {
	counted,
	fin,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { theorem } from "#test/support/families/theorem.ts"
import { type Generated } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { familyStoredOf } from "#test/support/pg/fin/family.ts"
import { openActors } from "#test/support/schedules/actors.ts"
import { untilAnswered } from "#test/support/schedules/grizzle.ts"
import {
	allowed,
	every,
	everyRelation,
	exploreInterleavings,
	type Interleaving,
	interleaveStep,
	type Judgment,
	opStep,
	refusedJudgment,
	type Txn
} from "#test/support/schedules/interleave.ts"
import { describeStepOutcome } from "#test/support/schedules/match.ts"
import { rigIn, rigTemplate } from "#test/support/schedules/rig.ts"
import { beginReadCommittedAction } from "#test/support/schedules/types.ts"
import { Substrate, type SubstrateCase } from "#test/support/substrate/substrate.ts"

const Owner = relation("Owner", { id: int4, n: drawn(natural) }, ["id"])
const Member = relation("Member", { member: int4, g: int4 }, ["member"])

/**
 * The family under a schema name, with a role `app` the grizzle writers open, whose login's workload holds the empty
 * ChangeSet its first call applies and the append of the members each call gives. No other role writes: every append
 * is served, and the blocker that holds Member runs as the owner.
 */
const contended = (name: string) => {
	const relations = { Owner, Member }
	const base = schema(name, Rec.values(relations), [
		unit("Owner", { id: int4 }, "keyed"),
		mutable(Owner),
		counted(on(Member, "g"), fin(Owner, "n"))
	])
	const app = role(base, "app", relations, {
		writes: { Member: "insert", Owner: "write" },
		contexts: [],
		scope: {}
	})
	return {
		schema: base,
		app,
		server: login(base, "server", [app], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(app, {
					noop: ChangeSet.empty(base),
					append: ChangeSet.empty(base).insert(Member, [])
				})
			]
		})
	}
}

/** The two grizzle writers' sessions, each appending its own member to owner 0. */
const appendSessions = ["a", "b"] as const
type Append = (typeof appendSessions)[number]
const appends: Readonly<Record<Append, number>> = { a: 10, b: 11 }
const isAppend = (session: string): session is Append =>
	Arr.some(appendSessions, (a) => a === session)
/** The other append's session. */
const otherOf = (session: Append): Append => (session === "a" ? "b" : "a")

/**
 * The append seen waiting on the other's borrow of owner 0, the advisory lock the other's flight holds (pg_locks
 * `advisory`), if one was.
 */
const borrowWaiterOf = (run: Interleaving) =>
	Arr.findFirst(appendSessions, (session) =>
		Arr.some(
			run.waits,
			(w) =>
				w.session === session &&
				w.lock === "advisory" &&
				Arr.some(w.holders, (holder) => holder.session === otherOf(session))
		)
	)

/**
 * The appends in the order they committed. The run's clock orders the moves' ends as the run sees them, and the
 * blocker's COMMIT releases at once an append waiting on its lock of Member and the other append waiting on that one's
 * borrow, whose ends one settling sees in either order; the append that waited on the other's borrow takes it only once
 * the other's flight commits, so it committed second. Without such a wait each append ended apart, in the order the
 * clock gives.
 */
const committedOf = (run: Interleaving): ReadonlyArray<Append> =>
	Option.match(borrowWaiterOf(run), {
		onNone: () => Arr.filter(run.commits, isAppend),
		onSome: (waiter) => [otherOf(waiter), waiter]
	})

/** The schedule's installation made once per member (support/schedules/rig.ts rigTemplate), which each case's seat holds. */
export const contendedRig = rigTemplate(import.meta, "fin contention", contended)

/** A grizzle append's refusals and answer in the current run, set by its move, or why it failed. */
type Ran = Result.Result<
	{ readonly refused: ReadonlyArray<TransientTag>; readonly answer: string },
	string
>

/**
 * Every interleaving of two grizzle appends to owner 0 and a blocker over the case's clone of the rig (`taken`), each
 * held to the interleaving model: the blocker, a session of the owner, holds Member IN SHARE MODE and writes nothing,
 * so an append issued while it holds waits inside its flight on its member insert, holding its borrow of Owner's unit
 * at owner 0, and an append issued then waits on that borrow; some interleaving shows the second wait.
 */
export const contentionCase = (taken: SubstrateCase<Generated>) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const rig = yield* rigIn(taken, contended)
		const names = namesOf(rig.installed)
		const family = defined(names.model.families[0], "the family")
		const owner = names.table(Owner)
		const member = names.table(Member)
		const id = names.column(Owner, "id")
		const n = names.column(Owner, "n")
		const m = names.column(Member, "member")
		const g = names.column(Member, "g")
		const at = quoteIdent(
			family.shape.kind === "counted"
				? family.shape.index.column
				: names.columnIdent({ name: "Member" }, family.shape.index.field.name)
		)
		const next = quoteIdent(family.next)
		const writer = (session: Append) =>
			rig.servedWriter(
				session,
				(context) => openServed(rig.served.roles.app, {}).pipe(Effect.provideContext(context)),
				(db) => writeAnswerOf(db.workload.noop.once()).pipe(bounded)
			)
		const writers = { a: yield* writer("a"), b: yield* writer("b") }
		const direct = yield* openActors(s, {
			blocker: { kind: "raw", as: rig.installed.ambientOwner.credentials }
		})
		/** Each append's refusals and answer in the current run, set by its move. */
		const ran = new Map<Append, Ran>()
		const append = (session: Append): Txn => ({
			kind: "grizzle",
			session,
			steps: [
				opStep(
					`the grizzle append of ${appends[session]}`,
					writers[session].db.workload.append
						.once({
							params: {},
							facts: { insert: { Member: [{ member: appends[session], g: 0 }] } }
						})
						.pipe(
							writeAnswerOf,
							untilAnswered,
							Effect.result,
							Effect.tap((r) =>
								Effect.sync(() => {
									ran.set(
										session,
										Result.isSuccess(r)
											? Result.succeed({
													refused: r.success.refused,
													answer: r.success.answered._tag
												})
											: Result.fail(`${r.failure._tag}: ${r.failure.message}`)
									)
								})
							),
							bounded
						),
					everyRelation
				)
			],
			after: undefined
		})
		const txns: ReadonlyArray<Txn> = [
			{
				kind: "direct",
				begin: beginReadCommittedAction,
				session: "blocker",
				steps: [interleaveStep(`LOCK TABLE ${member} IN SHARE MODE`, everyRelation)],
				end: "commit",
				after: undefined
			},
			append("a"),
			append("b")
		]
		const reset = Effect.andThen(
			Effect.sync(() => {
				ran.clear()
			}),
			rig.replace([
				`INSERT INTO ${owner} (${id}, ${n}) VALUES (0, 1)`,
				`INSERT INTO ${member} (${m}, ${g}, ${at}, ${next}) VALUES (0, 0, 0, 0)`
			])
		).pipe(Effect.orDie)
		/** Whether some run showed an append waiting on the other's borrow of owner 0. */
		let borrowWaited = false
		const judge = (run: Interleaving): Judgment => {
			for (const session of appendSessions) {
				const result = ran.get(session)
				if (result === undefined) {
					return refusedJudgment(`the grizzle append ${session} made no move`)
				}
				if (Result.isFailure(result)) {
					return refusedJudgment(`the grizzle append ${session} failed: ${result.failure}`)
				}
				const { refused, answer } = result.success
				if (answer !== "accepted" || Arr.isReadonlyArrayNonEmpty(refused)) {
					return refusedJudgment(
						`the grizzle append ${session} answered ${answer} after refusals [${Arr.join(refused, ", ")}], where its append is lawful in either order and its borrow of owner 0 waits for the other's`
					)
				}
			}
			const blocker = defined(run.results["blocker"], "the blocker's result")
			if (blocker._tag !== "Committed") {
				return refusedJudgment(
					blocker._tag === "Failed"
						? `the blocker failed with ${describeStepOutcome(blocker.failure)}`
						: `the blocker ended ${blocker._tag}`
				)
			}
			if (run.state._tag !== "Read") {
				return refusedJudgment("the family was not read")
			}
			const read = theorem(familyStoredOf(run.state.rows))
			if (Result.isFailure(read)) {
				return refusedJudgment(
					`the committed state breaks the families theorem: ${Formatter.format(read.failure)}`
				)
			}
			const want = [0, ...Arr.map(committedOf(run), (w) => appends[w])]
			const got = Arr.flatMap(read.success, (f) => (f.owner === 0 ? f.members : []))
			if (Option.isSome(borrowWaiterOf(run))) {
				borrowWaited = true
			}
			return deepEquals(got, want)
				? allowed
				: refusedJudgment(
						`owner 0's family reads ${Formatter.format(got)}, not its committed appends in order, ${Formatter.format(want)}`
					)
		}
		const report = yield* exploreInterleavings(
			rig.env,
			{ direct, grizzle: { a: writers.a.actor, b: writers.b.actor } },
			{
				name: "two grizzle appends to one owner's family beside a blocker of its members",
				txns,
				reset,
				state: {
					_tag: "Read",
					sql: `SELECT 0, ${id}::int8, ${n}::int8, 0::int8, 0::int8 FROM ${owner} UNION ALL SELECT 1, ${m}::int8, ${g}::int8, ${at}::int8, ${next}::int8 FROM ${member}`
				},
				model: (run) => Effect.sync(() => judge(run))
			},
			every
		)
		assert.ok(
			borrowWaited,
			`of ${report.interleavings} interleavings none showed an append waiting on the other's borrow of owner 0`
		)
	})
