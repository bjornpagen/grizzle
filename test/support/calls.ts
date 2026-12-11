import { Array as Arr, Effect, Option } from "effect"
import type { OnceCalls, WrittenOutcome } from "#adapter/db/handles.ts"
import type { CallDeadline } from "#adapter/deadline.ts"
import type { DecodedRow } from "#adapter/reader/stream.ts"
import type { Plan, PlanFunction } from "#adapter/types/db.ts"
import type { CallError, CallErrorOf, WriteOutcome } from "#compiler/live/index.ts"
import { defect } from "#compiler/plan/runtime.ts"

/**
 * The tests' readings of a member's calls (adapter/db/handles.ts): a read's value as its rows in order, its at most one
 * row, and a write's answer with the refusals a test expects as values beside its outcome. Each reads the public
 * domain alone: a value at `ready`, an outcome after COMMIT, every failure one CallError.
 *
 * The rows of a read's value, in its order (a set's in the order its keys arrived, a list's the program's).
 */
export const listedRows = <Row, E, R>(
	value: Effect.Effect<Iterable<Row>, E, R>
): Effect.Effect<ReadonlyArray<Row>, E, R> => Effect.map(value, (rows) => [...rows])

/**
 * The one row of a read's value, or none: the value of a key member or a read proved at most one row per binding,
 * whose value holds at most one; a second row is a defect of the proof the served key states.
 */
export const oneOf = <Row, E, R>(
	value: Effect.Effect<Iterable<Row>, E, R>
): Effect.Effect<Option.Option<Row>, E, R> =>
	Effect.map(value, (rows) => {
		const [first, second] = [...rows]
		if (second !== undefined) {
			defect("a value of at most one row holds two")
		}
		return Option.fromUndefinedOr(first)
	})

/** The refusals a write's answer holds beside its outcome: the laws', and a fact outside the world relation. */
type WriteRefusal = CallErrorOf<"refused"> | CallErrorOf<"outsideWorld">

/** A write's answer as a test reads it: its outcome, or the refusal it ended with (WriteRefusal). */
export type WriteAnswer<O> = O | WriteRefusal

export const isRefusal = (error: CallError): error is WriteRefusal =>
	error._tag === "refused" || error._tag === "outsideWorld"

/**
 * A write's answer (WriteAnswer): its refusal moved into the value, every other CallError still its failure, its outcome
 * read over any written relations, its counts by name (WrittenCounts<string>), so the answers of members that write
 * different relations over one read-back record are one type.
 */
export const writeAnswerOf = <Reads, R>(
	write: Effect.Effect<WriteOutcome<Reads, string>, CallError, R>
): Effect.Effect<WriteAnswer<WriteOutcome<Reads, string>>, CallError, R> =>
	Effect.catchIf(write, isRefusal, (refusal) =>
		Effect.succeed<WriteAnswer<WriteOutcome<Reads, string>>>(refusal)
	)

/** A read member's once over its rows, from its untyped calls: a write member here is a defect of the test. */
export const readOnce =
	(calls: OnceCalls) =>
	(input: unknown): Effect.Effect<ReadonlyArray<DecodedRow>, CallError, CallDeadline> => {
		switch (calls.shape) {
			case "list":
			case "answeredList":
				return listedRows(calls.once(input))
			case "write":
				return Effect.sync(() => defect("a read of a write member"))
		}
	}

/** A write member's once, from its untyped calls: a read member here is a defect of the test. */
export const writeOnce =
	(calls: OnceCalls) =>
	(input: unknown): Effect.Effect<WrittenOutcome, CallError, CallDeadline> =>
		calls.shape === "write"
			? calls.once(input)
			: Effect.sync(() => defect("a write of a read member"))

/** The functions a plan's Function Scans evaluate, one per scan, at any depth, each as PostgreSQL names it. */
const evaluatedIn = (plan: Plan): ReadonlyArray<PlanFunction> => [
	...(plan.on.kind === "function" ? [plan.on.function] : []),
	...Arr.flatMap(plan.children, evaluatedIn)
]

/**
 * The declared functions a statement evaluates, one per Function Scan of its plan: each a function in a FROM list the
 * statement calls once per row that drives it, every one but PostgreSQL's own (pg_catalog's, the unnest a field of a
 * function's row and a carrier are read by among them). A function a statement evaluates once appears once, so a law
 * of one evaluation per group is a count of its own scans, never of every Function Scan less PostgreSQL's; a change
 * member's are its statements' together.
 */
export const declaredEvaluations = (planned: {
	readonly plan: Plan
}): ReadonlyArray<PlanFunction> =>
	Arr.filter(evaluatedIn(planned.plan), (f) => f.schema !== "pg_catalog")
