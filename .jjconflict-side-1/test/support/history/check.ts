import { Array as Arr, Formatter, Option } from "effect"
import type { TransientTag } from "#compiler/core/errors.ts"
import type { LawId } from "#compiler/core/ids.ts"
import {
	type Expected,
	expect,
	type HostSchema,
	type HostState,
	type HostOp,
	sameState,
	sameValues,
	sortedRowsOrder,
	sortedStateRows,
	type StateRows,
	stateRows,
	violations
} from "#test/support/laws/model.ts"

export interface WitnessKey {
	readonly relation: string
	readonly values: Readonly<Record<string, unknown>>
}

/**
 * The TransientFailure reasons a law family's writes can meet, each from a concurrent transaction (core/errors.ts
 * TransientReason): `LookupMoved` among them, a row the call's borrow statement read to key its locks moved by a call
 * whose borrow it waited on, which committed before the call took its lock.
 */
const concurrentReasons = [
	"Deadlock",
	"LookupMoved",
	"PutTargetConflict",
	"UnseenOccupant"
] as const satisfies ReadonlyArray<TransientTag>

/**
 * How an operation took its place: committed, with or without a change, or refused by the laws of one constraint, one
 * law or the several merged into one foreign key (fin.md §15 rule 3).
 */
export type Settled =
	| { readonly kind: "accepted" | "no-change" }
	| {
			readonly kind: "invariant-rejected"
			readonly laws: Arr.NonEmptyReadonlyArray<LawId>
			readonly keys: ReadonlyArray<WitnessKey>
	  }

/**
 * How a grizzle writer's operation ended: settled, or refused as its ChangeSet compiled, before any attempt, because no
 * order of its stratum's writes keeps every immediate key (UnorderableStratum). It always ends so: its writer calls
 * again after each TransientFailure until a call answers (runGrizzle).
 */
export type GrizzleSettled = Settled | { readonly kind: "unorderable" }

interface RecordedHead {
	readonly id: number
	/** The writer whose operations run in order on one connection. */
	readonly writer: string
	readonly ops: ReadonlyArray<HostOp>
	/** The operation's range on the exploration's event clock: its first move's issue and its last step's finish. */
	readonly start: number
	readonly end: number
}

export interface Recorded extends RecordedHead {
	readonly outcome: GrizzleSettled
	/** The TransientFailure reason each discarded attempt of the operation met, in order. */
	readonly transients: ReadonlyArray<TransientTag>
}

export interface History {
	readonly host: HostSchema
	readonly initial: HostState
	readonly recorded: ReadonlyArray<Recorded>
	readonly committed: HostState
}

/** A serial order that explains operations, by operation id, and the state after each operation of it. */
interface Explanation {
	readonly order: ReadonlyArray<number>
	readonly states: ReadonlyArray<HostState>
}

/**
 * An explained history: the committed operations' order, and each refusal's own order, by the refusal's id; or why it is
 * not one, tagged as the interleaving judgment tags it: no serial order of its operations explains them
 * (NoSerialOrder), or the committed state, a discarded attempt or an unorderable refusal is unexplained (Refused).
 */
type Verdict =
	| {
			readonly ok: true
			readonly committed: Explanation
			readonly refusals: ReadonlyMap<number, Explanation>
	  }
	| { readonly ok: false; readonly tag: "Refused" | "NoSerialOrder"; readonly problem: string }

const show = (x: unknown): string => Formatter.format(x)
const showOps = (ops: ReadonlyArray<HostOp>): string =>
	Arr.join(
		Arr.map(ops, (o) => `${o.kind} ${o.relation} ${show(o.facts)}`),
		"; "
	)

const describeOutcome = (o: GrizzleSettled): string => {
	switch (o.kind) {
		case "accepted":
		case "no-change":
		case "unorderable":
			return o.kind
		case "invariant-rejected":
			return `invariant-rejected by ${Arr.join(o.laws, ", ")}${o.keys.length === 0 ? "" : ` at ${show(o.keys)}`}`
	}
}

const describeHistory = (h: History): string =>
	Arr.join(
		[
			`initial ${show(stateRows(h.host, h.initial))}`,
			...Arr.map(
				h.recorded,
				(r) =>
					`  #${r.id} writer ${r.writer} [${r.start}, ${r.end}] ${showOps(r.ops)} -> ${describeOutcome(r.outcome)}`
			),
			`committed ${show(stateRows(h.host, h.committed))}`
		],
		"\n"
	)

const overlaps = (r: Recorded, q: Recorded): boolean =>
	q.id !== r.id && q.start < r.end && r.start < q.end

/** Why an operation's discarded attempts are not explained by the history (rule 2), or undefined when they are. */
const transientProblem = (h: History, r: Recorded): string | undefined => {
	const lone = !Arr.some(h.recorded, (q) => overlaps(r, q))
	const [first] = Arr.flatMap(r.transients, (reason): ReadonlyArray<string> => {
		if (!Arr.some(concurrentReasons, (x) => x === reason)) {
			return [`#${r.id} met TransientFailure ${reason}, which no write of a law family can meet`]
		}
		return lone ? [`#${r.id} met TransientFailure ${reason} with no operation overlapping it`] : []
	})
	return first
}

/**
 * Why the outcome of `r` is not what `expected` admits at its place, or undefined when it is. A refusal names its
 * violators where the host's witness does, a key's.
 */
const departure = (r: Recorded, expected: Expected): string | undefined => {
	const o = r.outcome
	if (o.kind !== "invariant-rejected") {
		if (expected.kind === "invariant-rejected") {
			return `${o.kind}, where the model refuses with one of ${show(Arr.map(expected.violations, (v) => v.law))}`
		}
		if (o.kind === expected.kind) {
			return undefined
		}
		return `${o.kind}, where the model says ${expected.kind}`
	}
	if (expected.kind !== "invariant-rejected") {
		return `refused by ${Arr.join(o.laws, ", ")}, which this state does not violate`
	}
	const found = Arr.findFirst(expected.violations, (v) => o.laws.includes(v.law))
	if (Option.isNone(found)) {
		return `refused by ${Arr.join(o.laws, ", ")}, none of which this state violates; violated: ${show(expected.violations)}`
	}
	const violation = found.value
	if (violation.violators.length === 0) {
		/** A refusal at COMMIT by a deferred containment may name a fact it leaves unmatched. */
		const stray = Arr.filter(
			o.keys,
			(key) =>
				!Arr.some(
					violation.unmatched,
					(v) => v.relation === key.relation && sameValues(key.values, v.values)
				)
		)
		return stray.length === 0 ? undefined : `a witness that names no key carries ${show(stray)}`
	}
	if (o.keys.length === 0) {
		return "a witness that names its violators carries no key"
	}
	for (const key of o.keys) {
		if (
			!Arr.some(
				violation.violators,
				(v) => v.relation === key.relation && sameValues(key.values, v.values)
			)
		) {
			return `the witness key ${show(key)} names no violating fact of ${show(violation.violators)}`
		}
	}
	return undefined
}

/**
 * Where `r` takes its place at `state`: the state after it, its own when it commits and `state` when it is refused, or
 * why its outcome departs from what its writer does there.
 */
const placeAt = (
	h: History,
	r: Recorded,
	state: HostState
):
	| { readonly ok: true; readonly after: HostState }
	| { readonly ok: false; readonly why: string } => {
	const expected = expect(h.host, state, r.ops)
	const why = departure(r, expected)
	return why === undefined
		? {
				ok: true,
				after:
					expected.kind === "accepted" || expected.kind === "no-change" ? expected.state : state
			}
		: { ok: false, why }
}

/**
 * A serial order of `placed` that respects real time, explains each one's outcome at its place and ends at the
 * committed state, or the deepest prefix explained with why each operation it could not extend with departed.
 */
const serialOrder = (
	h: History,
	placed: ReadonlyArray<Recorded>
):
	| { readonly ok: true; readonly explanation: Explanation }
	| { readonly ok: false; readonly problem: string } => {
	const n = placed.length
	/** Real-time order: every operation that ended before this one began. */
	const before = Arr.map(placed, (r) => Arr.flatMap(placed, (q, j) => (q.end < r.start ? [j] : [])))
	/**
	 * The states each set of placed operations, by its bits, was already found to lead to no explanation from: the
	 * search meets a set and a state again by another order, and goes no further there.
	 */
	const failed = new Map<bigint, Array<StateRows>>()
	const order: Array<number> = []
	const states: Array<HostState> = []
	let deepest: { readonly order: ReadonlyArray<number>; readonly reasons: ReadonlyArray<string> } =
		{
			order: [],
			reasons: []
		}
	const search = (done: ReadonlyArray<boolean>, state: HostState): boolean => {
		if (order.length === n) {
			if (sameState(h.host, state, h.committed)) {
				return true
			}
			if (order.length >= deepest.order.length) {
				deepest = {
					order: [...order],
					reasons: [`this order ends at ${show(stateRows(h.host, state))}`]
				}
			}
			return false
		}
		const placedSet = Arr.reduce(done, 0n, (bits, d, i) => (d ? bits | (1n << BigInt(i)) : bits))
		const rows = sortedStateRows(h.host, state)
		if (Arr.some(failed.get(placedSet) ?? [], (other) => sortedRowsOrder(other, rows) === 0)) {
			return false
		}
		const reasons: Array<string> = []
		for (const [i, r] of placed.entries()) {
			if (done[i] === true || Arr.some(before[i] ?? [], (j) => done[j] !== true)) {
				continue
			}
			const placing = placeAt(h, r, state)
			if (!placing.ok) {
				reasons.push(`#${r.id}: ${placing.why}`)
				continue
			}
			const next = [...done]
			next[i] = true
			const after = placing.after
			order.push(r.id)
			states.push(after)
			if (search(next, after)) {
				return true
			}
			order.pop()
			states.pop()
		}
		if (order.length >= deepest.order.length && reasons.length > 0) {
			deepest = { order: [...order], reasons }
		}
		failed.set(placedSet, [...(failed.get(placedSet) ?? []), rows])
		return false
	}
	if (
		search(
			Arr.map(placed, () => false),
			h.initial
		)
	) {
		return { ok: true, explanation: { order: [...order], states: [...states] } }
	}
	return {
		ok: false,
		problem: Arr.join(
			[
				`deepest explained prefix: ${show(deepest.order)}`,
				...Arr.map(deepest.reasons, (x) => `  ${x}`),
				describeHistory(h)
			],
			"\n"
		)
	}
}

/**
 * The after-the-fact check of a generated history, Elle-style.
 *
 * A history is what concurrent grizzle writers did, every one at READ COMMITTED under its borrows: each operation's host
 * operations, its writer, its outcome, and its range on the exploration's event clock, from its first move to its last
 * step's finish. Every write is a served call; a direct SQL writer is unordered against them (laws/support.ts
 * familyWriters). The checks:
 *
 * 1. every law's violation query, evaluated by the host, is empty on the committed
 *    state;
 * 2. every discarded attempt of an operation met a TransientFailure of a reason a concurrent transaction causes, with
 *    some other operation overlapping it in real time to explain it. Which of two deadlocked writers PostgreSQL aborts
 *    is its choice, so either may be the victim;
 * 3. the committed operations take their places in one serial order that respects real time (an operation that ended
 *    before another began comes first): each replayed through the model (model.ts `expect`) from the initial state
 *    commits there, a `no-change` is no-change there, and the order ends at the committed state;
 * 4. every operation refused as its ChangeSet compiled is one the model refuses so at the initial state, as at any:
 *    which order its stratum's writes require reads no state, so it takes no place in any order;
 * 5. every refusal takes its place in a serial order of the committed operations and that refusal alone, so explained
 *    as in 3: there its law is among the violated ones, and its witness names only violating facts by their keys. The
 *    borrows and PostgreSQL's row locks order the committed transactions; a refused transaction committed nothing, and
 *    only the order it read in is asked of it.
 *
 * The search memoizes on (operations placed, state), so it stays polynomial in practice; histories are small.
 */
export const checkHistory = (h: History): Verdict => {
	const lawless = violations(h.host, h.committed)
	if (lawless.length > 0) {
		return {
			ok: false,
			tag: "Refused",
			problem: `the committed state violates ${show(lawless)}\n${describeHistory(h)}`
		}
	}
	for (const r of h.recorded) {
		const problem = transientProblem(h, r)
		if (problem !== undefined) {
			return { ok: false, tag: "Refused", problem: `${problem}\n${describeHistory(h)}` }
		}
		const unordered =
			r.outcome.kind === "unorderable" ? departure(r, expect(h.host, h.initial, r.ops)) : undefined
		if (unordered !== undefined) {
			return { ok: false, tag: "Refused", problem: `#${r.id}: ${unordered}\n${describeHistory(h)}` }
		}
	}
	const committed = Arr.filter(
		h.recorded,
		(r) => r.outcome.kind === "accepted" || r.outcome.kind === "no-change"
	)
	const serial = serialOrder(h, committed)
	if (!serial.ok) {
		return {
			ok: false,
			tag: "NoSerialOrder",
			problem: `no serial order of the committed operations explains them\n${serial.problem}`
		}
	}
	const refusals = new Map<number, Explanation>()
	for (const r of h.recorded) {
		if (r.outcome.kind !== "invariant-rejected") {
			continue
		}
		const own = serialOrder(h, [...committed, r])
		if (!own.ok) {
			return {
				ok: false,
				tag: "NoSerialOrder",
				problem: `no serial order of the committed operations and the refusal #${r.id} explains them\n${own.problem}`
			}
		}
		refusals.set(r.id, own.explanation)
	}
	return { ok: true, committed: serial.explanation, refusals }
}
