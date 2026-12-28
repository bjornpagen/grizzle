/**
 * A call measured or explained, for a budget's first-principles bound and an SLA harness: run whole in its own
 * transaction as the call runs, then rolled back, so it changes nothing.
 *
 * - `measure` and `measureWrite`: the call's output and the transaction's own counters of every user table it touched
 *   (rows inserted, updated and deleted, sequential scans) and of each of its indexes (searches), as PostgreSQL keeps
 *   them per transaction (pg_stat_xact_user_tables, and pg_stat_get_xact_numscans of each index).
 * - `explain`: a read's statement run as EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) under its own advice: its planning and
 *   execution times and every node of the plan it ran, with the rows each node removed by its filter and its index
 *   recheck, which a plan's estimate does not show.
 */
import { isArray, isNumber, isObject, type Json, readJson } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect, Option } from "effect"
import type { Deadline } from "#run/deadline.ts"
import {
	CommitUnknown,
	type NotPermitted,
	type OverShare,
	type ReadError,
	type RefusalKeys,
	type RefusedFor,
	Unavailable
} from "#run/errors.ts"
import type { Answer } from "#run/pg.ts"
import { type Cells, type Principal, type Read, ungated, type Write } from "#run/program.ts"
import {
	decoded,
	encoded,
	expectedOf,
	failedWrite,
	readAnswers,
	readMeasured,
	requireCaller,
	transact,
	withinLogin
} from "#run/run.ts"
import { QueryDb } from "#run/session.ts"
import * as wire from "#run/wire.ts"

/** One index's searches in a measured call's transaction. */
export interface IndexMeasure {
	readonly index: string
	readonly searches: number
}

/** One user table a measured call touched: its rows inserted, updated and deleted, its sequential scans, its indexes. */
export interface TableMeasure {
	readonly schema: string
	readonly table: string
	readonly inserted: number
	readonly updated: number
	readonly deleted: number
	readonly scans: number
	readonly indexes: ReadonlyArray<IndexMeasure>
}

/** A measured call: its output, and every user table it touched, in (schema, table) order. */
export interface CallMeasure<O> {
	readonly output: O
	readonly tables: ReadonlyArray<TableMeasure>
}

/** One node of an executed plan, as EXPLAIN ANALYZE ran it. */
export interface PlanNode {
	readonly nodeType: string
	/** The rows it answered per loop, as PostgreSQL 19 reports them (an average, so it may hold a fraction). */
	readonly rows: number
	readonly loops: number
	readonly totalMs: number
	/** The rows its filter read and removed: 0 for a node with no filter. */
	readonly removedByFilter: number
	/** The rows its index recheck removed: 0 for a node with no recheck. */
	readonly removedByRecheck: number
	readonly sharedHit: number
	readonly sharedRead: number
	readonly children: ReadonlyArray<PlanNode>
}

/** A read's executed plan: its planning and execution times and its plan's root. */
export interface ExecutedPlan {
	readonly planningMs: number
	readonly executionMs: number
	readonly root: PlanNode
}

const unreadable = (what: string): Effect.Effect<never> => Effect.die(wire.unreadable(what))

/** The pipeline's `at`th answer: every message of an answered pipeline answered, so one missing is a broken server. */
const answerAt = (answers: ReadonlyArray<Answer>, at: number): Effect.Effect<Answer> => {
	const answer = answers[at]
	return answer === undefined
		? unreadable("an answered pipeline answers every message")
		: Effect.succeed(answer)
}

/** An integer cell of the counters' row. */
const count = (cell: string): number => {
	const n = Number(cell)
	return Number.isSafeInteger(n) ? n : Number.NaN
}

/** The counters' rows (measure.ts's query, `tableCounters`) as the call's tables. */
const tablesOf = (answer: Answer): Effect.Effect<ReadonlyArray<TableMeasure>> =>
	Effect.forEach(answer.rows, (row) => {
		const [schema, table, ins, upd, del, scans, indexes] = row
		if (
			schema === undefined ||
			table === undefined ||
			ins === undefined ||
			upd === undefined ||
			del === undefined ||
			scans === undefined ||
			indexes === undefined
		) {
			return unreadable("the transaction's counters answer seven cells a table")
		}
		const read = readJson(indexes)
		if (read.tag !== "Read" || !isArray(read.value)) {
			return unreadable("the transaction's counters answer one row of each table it touched")
		}
		const measured: TableMeasure = {
			schema,
			table,
			inserted: count(ins),
			updated: count(upd),
			deleted: count(del),
			scans: count(scans),
			indexes: Arr.map(read.value.items, (item): IndexMeasure => {
				const pair = isArray(item) ? item.items : []
				const [name, searches] = pair
				return {
					index: typeof name === "string" ? name : "",
					searches:
						searches !== undefined && isNumber(searches) ? Number(searches.text) : Number.NaN
				}
			})
		}
		return Effect.succeed(measured)
	})

/** A member of a plan's object: its number, `absent` where the plan states none. */
const numberAt = (members: ReadonlyMap<string, Json>, key: string, absent: number): number => {
	const value = members.get(key)
	return value === undefined ? absent : isNumber(value) ? Number(value.text) : Number.NaN
}

/** A plan node of EXPLAIN's JSON, or none where it is no node. */
const nodeOf = (value: Json): Option.Option<PlanNode> => {
	if (!isObject(value)) {
		return Option.none()
	}
	const m = value.members
	const type = m.get("Node Type")
	const plans = m.get("Plans")
	const children = plans !== undefined && isArray(plans) ? plans.items : []
	return typeof type === "string"
		? Option.map(Option.all(Arr.map(children, nodeOf)), (kids) => ({
				nodeType: type,
				rows: numberAt(m, "Actual Rows", Number.NaN),
				loops: numberAt(m, "Actual Loops", Number.NaN),
				totalMs: numberAt(m, "Actual Total Time", Number.NaN),
				removedByFilter: numberAt(m, "Rows Removed by Filter", 0),
				removedByRecheck: numberAt(m, "Rows Removed by Index Recheck", 0),
				sharedHit: numberAt(m, "Shared Hit Blocks", Number.NaN),
				sharedRead: numberAt(m, "Shared Read Blocks", Number.NaN),
				children: kids
			}))
		: Option.none()
}

/** EXPLAIN (FORMAT JSON)'s one cell as an executed plan. */
const planOf = (answer: Answer): Effect.Effect<ExecutedPlan> => {
	const cell = answer.rows[0]?.[0]
	const read = readJson(cell ?? "")
	const top = read.tag === "Read" && isArray(read.value) ? read.value.items[0] : undefined
	if (top === undefined || !isObject(top)) {
		return unreadable("EXPLAIN (FORMAT JSON) answers one array of one plan")
	}
	const plan = top.members.get("Plan")
	return Option.match(plan === undefined ? Option.none() : nodeOf(plan), {
		onNone: () => unreadable("EXPLAIN (FORMAT JSON)'s plan holds a node"),
		onSome: (root) =>
			Effect.succeed({
				planningMs: numberAt(top.members, "Planning Time", Number.NaN),
				executionMs: numberAt(top.members, "Execution Time", Number.NaN),
				root
			})
	})
}

/** Runs a read as `who`, measured: its output and its transaction's table counters, rolled back. */
export const measure = <I, O, L extends string, R extends string, P extends L>(
	program: Read<I, O, L, R>,
	input: I,
	who: Principal<P, NoInfer<R>>
): Effect.Effect<CallMeasure<O>, ReadError, QueryDb<P> | Deadline> =>
	Effect.gen(function* () {
		yield* requireCaller(program, who)
		const session = yield* QueryDb.of(who.login)
		const tree = yield* readMeasured(session, who, program, input)
		const output = yield* decoded(() => program.decode(tree.level))
		const tables = yield* Effect.flatMap(answerAt(tree.tail, 0), tablesOf)
		return { output, tables }
	})

/** Runs a read as `who` under EXPLAIN ANALYZE: the plan it ran, rolled back. */
export const explain = <I, O, L extends string, R extends string, P extends L>(
	program: Read<I, O, L, R>,
	input: I,
	who: Principal<P, NoInfer<R>>
): Effect.Effect<ExecutedPlan, ReadError, QueryDb<P> | Deadline> =>
	Effect.gen(function* () {
		yield* requireCaller(program, who)
		const session = yield* QueryDb.of(who.login)
		const params = yield* encoded(program.prepared.encode(input))
		const answers = yield* readAnswers(
			session,
			who,
			"read",
			program.gate,
			program.patterns,
			program.prepared.statement,
			params,
			"Explain"
		)
		return yield* Effect.flatMap(answerAt(answers, 2), planOf)
	})

/**
 * Runs a write as `who`, measured: its outcome and its transaction's table counters, rolled back, so it commits
 * nothing. A refusal answers as the write's would; a lost connection is Unavailable, as nothing could have committed.
 */
export const measureWrite = <
	I,
	O,
	Ks extends RefusalKeys,
	L extends string,
	R extends string,
	W extends ReadonlyArray<string>,
	P extends L
>(
	program: Write<I, O, Ks, L, R, W>,
	input: I,
	who: Principal<P, NoInfer<R>>
): Effect.Effect<
	CallMeasure<O>,
	ReadError | NotPermitted | OverShare | RefusedFor<Ks>,
	QueryDb<P> | Deadline
> =>
	Effect.gen(function* () {
		yield* requireCaller(program, who)
		const session = yield* QueryDb.of(who.login)
		return yield* withinLogin(session.login)(
			Effect.gen(function* () {
				const call = program.calls[who.role]
				const params = yield* encoded(call.encode(input))
				const ran = yield* transact(
					session,
					who,
					"write",
					ungated,
					call.statement,
					params,
					"Measure"
				)
				switch (ran.tag) {
					case "Answered": {
						const rows: ReadonlyArray<Cells> = ran.answers[2]?.rows ?? []
						const output = yield* decoded(() => program.outcome(rows))
						const tables = yield* Effect.flatMap(answerAt(ran.answers, 3), tablesOf)
						return { output, tables }
					}
					case "Failed": {
						const met = expectedOf(program.expected, ran.failure)
						if (Option.isSome(met)) {
							return { output: met.value, tables: [] }
						}
						return yield* ran.failure.tag !== "Server"
							? Effect.fail(
									new Unavailable({
										retry: "safe",
										phase: "connection",
										detail: ran.failure.message
									})
								)
							: failedWrite(
									session,
									who,
									program.refusals,
									program.patterns,
									ran.failure,
									[input],
									false
								).pipe(
									Effect.mapError((e): ReadError | NotPermitted | OverShare | RefusedFor<Ks> =>
										e instanceof CommitUnknown
											? new Unavailable({
													retry: "safe",
													phase: e.phase,
													detail: "a measured write commits nothing"
												})
											: e
									)
								)
					}
					case "Silent":
						return yield* new Unavailable({
							retry: "safe",
							phase: "deadline",
							detail: `${call.statement.name} did not answer by the deadline`
						})
				}
			})
		)
	})
