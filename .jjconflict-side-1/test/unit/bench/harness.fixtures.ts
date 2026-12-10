/** What the properties of harness.test.ts read: its spaces, models and helpers. */

import { assert } from "@bjornpagen/testing/assert"
import {
	aimed,
	array,
	boolean,
	element,
	type Gen,
	int,
	steeredAt,
	type Space
} from "@bjornpagen/testing/gen"
import { type Need, NeedFailed } from "@bjornpagen/testing/property"
import { Array as Arr, Cause, Effect, Option, Path, Result, String as Str } from "effect"
import { repoRoot } from "#bench/cold/identity.ts"
import {
	type IndexMethods,
	ownPages,
	type PlanNode,
	parsePlan,
	planNodes,
	readWork,
	type Totals
} from "#bench/harness/explain.ts"
import {
	type DiscardedAttempt,
	type OperationResult,
	type RetryOptions,
	sqlAttempted,
	withRetries
} from "#bench/harness/load.ts"
import {
	failedAt,
	failedAtStatement,
	type FailedOutcome,
	type Outcome,
	type OutcomeCause
} from "#bench/harness/outcome.ts"
import { ownerDirectories } from "#bench/harness/rules.ts"
import { discoverGates } from "#bench/harness/runner.ts"
import { fixtureNeedBudget } from "#test/support/budgets.ts"
import { wild } from "#test/support/kernel/naming.ts"
import { catalogIds } from "#test/unit/bench/harness.dictionary.ts"

/** The SQLSTATEs a script draws: the one grizzle retries, a deadlock's, and others it never does. */
const codes = ["40001", "40P01", "23505", "23P01", "23000", "23503", "XX000"] as const
type Code = (typeof codes)[number]

/** The cause each SQLSTATE drawn is tallied by, as outcome.ts states it. */
const causes: Readonly<Record<Code, OutcomeCause>> = {
	"40001": "other",
	"40P01": "deadlock",
	"23505": "uniqueViolation",
	"23P01": "exclusionViolation",
	"23000": "lawViolation",
	"23503": "foreignKeyViolation",
	XX000: "other"
}

/** The constraints a script names. */
const constraintNames = ["item_pkey", "seat_key", "slot_key", "item_name_key"] as const
type Named = (typeof constraintNames)[number]

/**
 * One scripted attempt: it commits, or PostgreSQL refuses it with `code`, naming a constraint or none, with a DETAIL or
 * none, at `at`.
 */
type Step =
	| { readonly kind: "commits" }
	| {
			readonly kind: "refused"
			readonly code: Code
			readonly constraint: Option.Option<Named>
			readonly detail: Option.Option<string>
			readonly at: FailedOutcome["at"]
	  }

type Refused = Extract<Step, { readonly kind: "refused" }>

/** A retried operation: its policy's retries, whether the gate labels a retry, its attempts. */
interface Retried {
	readonly times: number
	readonly labelled: boolean
	readonly steps: ReadonlyArray<Step>
}

const stepGen: Gen<Step> = (source) =>
	source.draw(boolean)
		? { kind: "commits" }
		: {
				kind: "refused",
				code: source.draw(element(codes)),
				constraint: source.draw(boolean)
					? Option.some(source.draw(element(constraintNames)))
					: Option.none(),
				detail: source.draw(boolean) ? Option.some("Reason code: drawn.") : Option.none(),
				at: source.draw(element(["statement", "begin", "deferredChecks", "commit"] as const))
			}

/** An operation with as many scripted attempts as its policy allows. */
const retriedGen: Gen<Retried> = (source) => {
	const times = source.draw(int(0, 3))
	return {
		times,
		labelled: source.draw(boolean),
		steps: source.draw(array(stepGen, { min: times + 1, max: times + 1 }))
	}
}

/**
 * An operation whose first attempt is a deadlock's victim, at any place, with a retry left: a deadlock retried, which a
 * drawn script seldom holds.
 */
const deadlockGen: Gen<Retried> = (source) => {
	const times = source.draw(int(1, 3))
	return {
		times,
		labelled: source.draw(boolean),
		steps: [
			{
				kind: "refused",
				code: "40P01",
				constraint: Option.none(),
				detail: Option.none(),
				at: source.draw(element(["statement", "begin", "deferredChecks", "commit"] as const))
			},
			...source.draw(array(stepGen, { min: times, max: times }))
		]
	}
}

/** The failed outcome a refused step must be recorded as. */
const failedOf = (step: Refused): FailedOutcome => {
	const constraint = Option.match(step.constraint, {
		onNone: () => ({ kind: "none" }) as const,
		onSome: (name) => ({ kind: "named", name: wild.constraint(name) }) as const
	})
	const reported = {
		sqlstate: step.code,
		cause: causes[step.code],
		constraint,
		message: "refused",
		detail: step.detail
	}
	return step.at === "statement"
		? { kind: "failed", at: "statement", statement: "write", ...reported }
		: { kind: "failed", at: step.at, ...reported }
}

/**
 * A step's transient reason by grizzle's classification of a TransientFailure: a deadlock's 40P01 wherever PostgreSQL
 * raises it, and nothing else.
 */
export const reasonOf = (step: Step): DiscardedAttempt["reason"] | undefined => {
	if (step.kind === "commits") {
		return undefined
	}
	switch (step.code) {
		case "40P01":
			return "Deadlock"
		case "40001":
		case "23505":
		case "23P01":
		case "23000":
		case "23503":
		case "XX000":
			return undefined
	}
}

/** What the model says the operation reports: attempts while transient, up to the policy, the last one standing. */
export const modelOf = (r: Retried): OperationResult => {
	const retries: Array<DiscardedAttempt> = []
	for (const [i, step] of r.steps.entries()) {
		const reason = reasonOf(step)
		if (step.kind === "commits") {
			return { outcome: { kind: "committed" }, attempts: i + 1, retries }
		}
		const failed = failedOf(step)
		if (reason === undefined || i === r.times) {
			return { outcome: failed, attempts: i + 1, retries }
		}
		retries.push({ reason, failed, label: r.labelled ? failed.sqlstate : undefined })
	}
	return assert.fail("a script of as many attempts as the policy allows ends")
}

/** The server error a refused step stands for, as the driver reports one. */
const errorOf = (step: Refused) => ({
	code: step.code,
	message: "refused",
	...Option.match(step.constraint, {
		onNone: () => ({}),
		onSome: (name) => ({ constraint: wild.constraint(name) })
	}),
	...Option.match(step.detail, {
		onNone: () => ({}),
		onSome: (detail) => ({ detail })
	})
})

/** The operation the harness runs: each attempt the step its number names, read as a hand-written attempt. */
export const ranOf = (r: Retried): Effect.Effect<OperationResult> => {
	const options: RetryOptions = {
		label: (failed) => (r.labelled ? failed.sqlstate : undefined)
	}
	return withRetries(
		(n) =>
			Effect.sync(() => {
				const step = Arr.getUnsafe(r.steps, n - 1)
				const outcome: Outcome =
					step.kind === "commits"
						? { kind: "committed" }
						: Option.getOrThrow(
								step.at === "statement"
									? failedAtStatement(errorOf(step), "write")
									: failedAt(errorOf(step), step.at)
							)
				return sqlAttempted(outcome, options)
			}),
		{ times: r.times, baseMs: 0 }
	)
}

export type RetryFeature =
	| "committed at once"
	| "committed after a retry"
	| "the policy ran out"
	| "a refusal ended it"
	| "a deadlock retried"
	| "a unique violation not retried"
	| "labelled"

const listedCommands = ["gates", "list", "all"] as const
type Listed = (typeof listedCommands)[number]
const flagsOf: Readonly<Record<Listed, ReadonlyArray<string>>> = {
	gates: ["--quick", "--only", "--dir", "--out", "--report"],
	list: ["--dir"],
	all: ["--quick"]
}

/** The flags a listed command has read. */
interface Flags {
	readonly quick: boolean
	readonly report: boolean
	readonly only: ReadonlyArray<string>
	readonly directories: ReadonlyArray<string>
	readonly out: Option.Option<string>
}

/** The flags of `args`, each allowed to `command`, or none when one is not. */
const flagsRead = (
	command: Listed,
	args: ReadonlyArray<string>,
	flags: Flags
): Option.Option<Flags> => {
	const [flag, ...rest] = args
	if (flag === undefined) {
		return Option.some(flags)
	}
	if (!Arr.contains(flagsOf[command], flag)) {
		return Option.none()
	}
	if (flag === "--quick" || flag === "--report") {
		return flagsRead(
			command,
			rest,
			flag === "--quick" ? { ...flags, quick: true } : { ...flags, report: true }
		)
	}
	const [value, ...after] = rest
	if (value === undefined || Str.startsWith("--")(value)) {
		return Option.none()
	}
	return flagsRead(
		command,
		after,
		flag === "--only"
			? {
					...flags,
					only: [
						...flags.only,
						...Arr.filter(Arr.map(Str.split(value, ","), Str.trim), (s) => s !== "")
					]
				}
			: flag === "--dir"
				? { ...flags, directories: [...flags.directories, value] }
				: { ...flags, out: Option.some(value) }
	)
}

/** An operation with as many scripted attempts as its policy allows, aimed at a unique abort retried. */
export const retriedCases = steeredAt(retriedGen, {
	"a deadlock retried": deadlockGen
} satisfies { readonly [S in RetryFeature]?: Space<Retried> })

/** What the search built once before its cases (path, discovered, listed), now once per worker: every case on it reads them. */
export const gatesNeed = {
	key: "test/unit/bench/harness.fixtures.ts gatesNeed",
	budget: fixtureNeedBudget,
	runNeeds: [],
	open: Effect.gen(function* () {
		const path = yield* Path.Path
		const discovered = yield* discoverGates(
			Arr.map([...ownerDirectories.query, ...ownerDirectories.write], (dir) => `${repoRoot}/${dir}`)
		)
		const listed = new Set(catalogIds)
		return { path, discovered, listed }
	}).pipe(
		Effect.mapBoth({
			onFailure: (error) =>
				NeedFailed.make({
					need: "test/unit/bench/harness.fixtures.ts gatesNeed",
					message: error.pipe(Cause.fail, Cause.pretty)
				}),
			onSuccess: (made) => Effect.succeed(made)
		})
	)
} as const satisfies Need<unknown>

/** The counts of the rows a condition removed, each of which a node prints only where it holds the condition. */
const removedCounts = [
	"Rows Removed by Filter",
	"Rows Removed by Index Recheck",
	"Rows Removed by Join Filter"
] as const
type RemovedCount = (typeof removedCounts)[number]

/** The condition whose rows each count counts, as EXPLAIN names it on an Index Scan: its recheck its index condition's. */
const conditionOf: Readonly<Record<RemovedCount, string>> = {
	"Rows Removed by Filter": "Filter",
	"Rows Removed by Index Recheck": "Index Cond",
	"Rows Removed by Join Filter": "Join Filter"
}

/** The figures of a node PostgreSQL 19 prints as an average over its loops, each to its own decimals. */
const averaged = ["Actual Rows", ...removedCounts] as const
type Averaged = (typeof averaged)[number]

/**
 * The decimals each figure's average is printed to (REL_19_0 explain.c: ExplainNode prints "Actual Rows" to two,
 * show_instrumentation_count the rows a filter, an index recheck or a join filter removed to none).
 */
const digitsOf: Readonly<Record<Averaged, number>> = {
	"Actual Rows": 2,
	"Rows Removed by Filter": 0,
	"Rows Removed by Index Recheck": 0,
	"Rows Removed by Join Filter": 0
}

/** The totals the reader admits for each figure (bench/harness/explain.ts PlanNode). */
const totalsOf: Readonly<Record<Averaged, (n: PlanNode) => Totals>> = {
	"Actual Rows": (n) => n.returned,
	"Rows Removed by Filter": (n) => n.removedByFilter,
	"Rows Removed by Index Recheck": (n) => n.removedByIndexRecheck,
	"Rows Removed by Join Filter": (n) => n.removedByJoinFilter
}

/**
 * The access methods of the index a counted scan reads: a B-tree's, whose scan never rechecks a row, and two whose may
 * (bench/harness/explain.ts `rechecks`).
 */
const methodsDrawn = ["btree", "hash", "gist"] as const

/** The methods of `methodsDrawn` whose scan may recheck a row, so that a print of its recheck admits what it rounds. */
const rechecking = ["hash", "gist"] as const

/**
 * A count a node made over its loops, `of` the figure PostgreSQL prints its average as, the node a scan of an index of
 * `method`.
 */
interface Counted {
	readonly total: number
	readonly loops: number
	readonly of: Averaged
	readonly method: string
}

/**
 * The text C's printf prints for `total` over `loops` at `digits` decimals ("%.*f", explain.c ExplainPropertyFloat):
 * the double total / loops, its exact binary value rounded to the nearest, an exact tie to the even, as glibc rounds;
 * none for a total over no loops, a count no node never run makes. PostgreSQL prints a node never run as 0.
 */
const printf = (total: number, loops: number, digits: number): Option.Option<string> => {
	if (loops === 0) {
		return total === 0 ? Option.some("0") : Option.none()
	}
	const view = new DataView(new ArrayBuffer(8))
	view.setFloat64(0, total / loops)
	const bits = view.getBigUint64(0)
	const biased = Number((bits >> 52n) & 0x7ffn)
	const fraction = bits & 0xfffffffffffffn
	const mantissa = biased === 0 ? fraction : fraction | 0x10000000000000n
	const shift = Math.max(biased, 1) - 1075
	const scale = 10n ** BigInt(digits)
	const over = 1n << BigInt(Math.max(-shift, 0))
	const value = mantissa * scale * (1n << BigInt(Math.max(shift, 0)))
	const quotient = value / over
	const twiceRest = 2n * (value % over)
	const rounded =
		twiceRest < over || (twiceRest === over && quotient % 2n === 0n) ? quotient : quotient + 1n
	const whole = String(rounded / scale)
	return Option.some(
		digits === 0 ? whole : `${whole}.${Str.padStart(digits, "0")(String(rounded % scale))}`
	)
}

/** Every buffer counter a node of EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) prints, each none. */
const noBuffers = Arr.join(
	Arr.map(
		[
			"Shared Hit",
			"Shared Read",
			"Shared Dirtied",
			"Shared Written",
			"Local Hit",
			"Local Read"
		].concat(["Local Dirtied", "Local Written", "Temp Read", "Temp Written"]),
		(counter) => `"${counter} Blocks": 0`
	),
	", "
)

/**
 * The EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) text of an Index Scan of r_i whose figure `of` averages `total` over its
 * loops, printed as PostgreSQL 19 prints it (`printf`): its rows none where `of` is a removed count, and of the removed
 * counts `of`'s alone, beside its condition, as a node prints the count of each condition it holds and of no other
 * (REL_19_0 explain.c show_instrumentation_count). An Index Scan holds no join filter, but the reader reads each count
 * alike on any node.
 */
const runOf = (c: Counted): string => {
	const printed = Option.getOrThrow(printf(c.total, c.loops, digitsOf[c.of]))
	const counts = Arr.map(
		Arr.filter(removedCounts, (f) => f === c.of),
		(f) => `"${conditionOf[f]}": "(a = 1)", "${f}": ${printed}, `
	)
	return `[{"Plan": {"Node Type": "Index Scan", "Parallel Aware": false, "Scan Direction": "Forward", "Index Name": "r_i", "Relation Name": "r", "Alias": "r", "Startup Cost": 0.00, "Total Cost": 1.00, "Plan Rows": 1, "Plan Width": 4, "Actual Rows": ${c.of === "Actual Rows" ? printed : "0"}, "Actual Loops": ${c.loops}, ${Arr.join(counts, "")}${noBuffers}}, "Planning": {${noBuffers}}, "Planning Time": 0.100, "Triggers": [], "Settings": {}, "Execution Time": 0.200}]`
}

/** The plan the reader reads from the run PostgreSQL prints of `c` (`runOf`), r_i an index of `c`'s method. */
const planOf = (c: Counted): PlanNode =>
	Result.getOrThrow(parsePlan(runOf(c), new Map([["r_i", c.method]]))).plan

/** Whether `c` counts the rows a B-tree's recheck removed, which its scan never makes, whatever its run prints. */
export const rechecksNone = (c: Counted): boolean =>
	c.of === "Rows Removed by Index Recheck" && c.method === "btree"

/** Whether the reader fails the run of `c` read with no method of the index its scan reads. */
export const unnamedIndexFails = (c: Counted): boolean =>
	Result.isFailure(parsePlan(runOf(c), new Map()))

/** The totals the reader admits for `c`'s figure. */
export const admittedOf = (c: Counted): Totals => totalsOf[c.of](planOf(c))

/** The totals the reader admits for each removed count the run of `c` does not print, by the count. */
export const unprintedOf = (c: Counted): ReadonlyArray<readonly [RemovedCount, Totals]> =>
	Arr.map(
		Arr.filter(removedCounts, (f) => f !== c.of),
		(f) => [f, totalsOf[f](planOf(c))] as const
	)

/** Whether `total` over `c`'s loops prints `c`'s figure as `c`'s own total does (`printf`); never a negative one. */
export const printsAlike = (c: Counted, total: number): boolean =>
	total >= 0 &&
	Option.contains(
		printf(total, c.loops, digitsOf[c.of]),
		Option.getOrThrow(printf(c.total, c.loops, digitsOf[c.of]))
	)

/** Whether `c`'s average lies on a midpoint printf breaks to the even figure, where toFixed breaks it up. */
export const tiedToTheEven = (c: Counted): boolean =>
	c.loops > 0 &&
	!Option.contains(
		printf(c.total, c.loops, digitsOf[c.of]),
		(c.total / c.loops).toFixed(digitsOf[c.of])
	)

/** What a count of `printsAlike` reads its totals over. */
export type CountedFeature =
	| "never run"
	| "exact at one loop"
	| "rounded to nothing"
	| "a tie broken to the even"
	| "rounded over its loops"
	| "a B-tree's recheck, none whatever it prints"

/**
 * A count over up to 3000 loops, a node never run among them, of up to three rows a loop, on a scan of an index of any
 * method drawn.
 */
const countedGen: Gen<Counted> = (source) => {
	const loops = source.draw(int(0, 3000))
	return {
		total: source.draw(int(0, 3 * loops)),
		loops,
		of: source.draw(element(averaged)),
		method: source.draw(element(methodsDrawn))
	}
}

/**
 * A count whose average prints as none though it counted some: below half a last digit a loop, over more loops than
 * twice the digit's tenths, so the rows of a scan inside a nested loop that finds one row in hundreds print 0.00; its
 * index's method one that rechecks, as of each aim at a rounding.
 */
const roundedToNothingGen: Gen<Counted> = (source) => {
	const of = source.draw(element(averaged))
	const twice = 2 * 10 ** digitsOf[of]
	const loops = source.draw(int(twice + 1, 3000))
	return {
		total: source.draw(int(1, Math.floor((loops - 1) / twice))),
		loops,
		of,
		method: source.draw(element(rechecking))
	}
}

/**
 * A count whose average lies exactly on the midpoint above an even figure, where printf takes the even figure and
 * toFixed the one above: 4j + 1 halves for no decimals (0.5 prints 0, 2.5 prints 2), 4j + 1 eighths for two (0.125
 * prints 0.12, 1.125 prints 1.12); its index's method one that rechecks.
 */
const tieGen: Gen<Counted> = (source) => {
	const of = source.draw(element(averaged))
	const part = source.draw(int(1, 375))
	return {
		total: part * (4 * source.draw(int(0, 7)) + 1),
		loops: (digitsOf[of] === 0 ? 2 : 8) * part,
		of,
		method: source.draw(element(rechecking))
	}
}

/**
 * Counts aimed at each situation (CountedFeature), every other drawn from `countedGen`: each aim at a rounding on a scan
 * of an index that rechecks, whose every figure the print's rounding admits, and one at a B-tree's recheck over loops
 * enough that a print of it admits rows.
 */
export const countedCases = aimed(countedGen, {
	"never run": (source) => ({
		total: 0,
		loops: 0,
		of: source.draw(element(averaged)),
		method: source.draw(element(rechecking))
	}),
	"exact at one loop": (source) => ({
		total: source.draw(int(0, 3000)),
		loops: 1,
		of: source.draw(element(averaged)),
		method: source.draw(element(rechecking))
	}),
	"rounded to nothing": roundedToNothingGen,
	"a tie broken to the even": tieGen,
	"rounded over its loops": (source) => {
		const loops = source.draw(int(2, 3000))
		return {
			total: source.draw(int(loops, 3 * loops)),
			loops,
			of: source.draw(element(averaged)),
			method: source.draw(element(rechecking))
		}
	},
	"a B-tree's recheck, none whatever it prints": (source) => {
		const loops = source.draw(int(2, 3000))
		return {
			total: source.draw(int(0, 3 * loops)),
			loops,
			of: "Rows Removed by Index Recheck",
			method: "btree"
		}
	}
} satisfies { readonly [S in CountedFeature]: Space<Counted> })

/**
 * A case of the box of runs PostgreSQL 19.0 measured of InitPlans: EXPLAIN (ANALYZE, BUFFERS, VERBOSE, TIMING OFF,
 * SETTINGS, FORMAT JSON) EXECUTE of a PREPAREd read, its plan generic, no worker, over app.g (a, its int4 primary key,
 * g_pkey of height 2; 20000 rows in 128 heap pages) on a scratch cluster, its pages in shared buffers:
 * - `sorted`: `SELECT g1.a FROM app.g AS g1 WHERE EXISTS (SELECT 1 FROM app.g AS g2 WHERE g2.a = 3) OR g1.a % 1000 = 5
 *   ORDER BY g1.a % 7`, the EXISTS an InitPlan hung on the Sort, an Index Only Scan of g_pkey reading 3 pages, which
 *   the Seq Scan's filter runs: the Seq Scan's 131 pages are its heap's 128 and the InitPlan's 3;
 * - `joined`: `SELECT g1.a, g2.a FROM app.g AS g1 JOIN app.g AS g2 ON g2.a = g1.a WHERE g1.a = (SELECT max(g3.a) FROM
 *   app.g AS g3 WHERE g3.a < 100)`, the max an InitPlan hung on the Nested Loop, a Result reading an InitPlan of its own
 *   (a MinMaxAggregate's Limit over an Index Only Scan of g_pkey, 3 pages), which the index conditions of both Index
 *   Only Scans of g_pkey read, the class of g1.a, g2.a and the max deriving one at each side: the outer, run first,
 *   ran it, its 6 pages its own 3 and the InitPlan's, and the inner read 3 of its own.
 */
export const initPlanCases = ["sorted", "joined"] as const

export type InitPlanCase = (typeof initPlanCases)[number]

export const initPlanBox: Gen<InitPlanCase> = (source) => source.draw(element(initPlanCases))

/** The counters each measured node and each run's planning printed 0 of: every one but its shared hits and reads. */
const untouched: { readonly [counter: string]: number } = {
	"Shared Dirtied Blocks": 0,
	"Shared Written Blocks": 0,
	"Local Hit Blocks": 0,
	"Local Read Blocks": 0,
	"Local Dirtied Blocks": 0,
	"Local Written Blocks": 0,
	"Temp Read Blocks": 0,
	"Temp Written Blocks": 0
}

/** The run of `initPlanCases` `sorted`. */
const sortedRun: unknown = [
	{
		Plan: {
			"Node Type": "Sort",
			"Parallel Aware": false,
			"Async Capable": false,
			"Startup Cost": 1125.5,
			"Total Cost": 1150.62,
			"Plan Rows": 10050,
			"Plan Width": 8,
			"Actual Rows": 20000,
			"Actual Loops": 1,
			Disabled: false,
			Output: ["g1.a", "((g1.a % 7))"],
			"Sort Key": ["((g1.a % 7))"],
			"Sort Method": "quicksort",
			"Sort Space Used": 1237,
			"Sort Space Type": "Memory",
			"Shared Hit Blocks": 131,
			"Shared Read Blocks": 0,
			...untouched,
			Plans: [
				{
					"Node Type": "Index Only Scan",
					"Parent Relationship": "InitPlan",
					"Subplan Name": "InitPlan exists_1",
					"Parallel Aware": false,
					"Async Capable": false,
					"Scan Direction": "Forward",
					"Index Name": "g_pkey",
					"Relation Name": "g",
					Schema: "app",
					Alias: "g2",
					"Startup Cost": 0.29,
					"Total Cost": 4.3,
					"Plan Rows": 1,
					"Plan Width": 0,
					"Actual Rows": 1,
					"Actual Loops": 1,
					Disabled: false,
					"Index Cond": "(g2.a = 3)",
					"Rows Removed by Index Recheck": 0,
					"Heap Fetches": 0,
					"Index Searches": 1,
					"Shared Hit Blocks": 3,
					"Shared Read Blocks": 0,
					...untouched
				},
				{
					"Node Type": "Seq Scan",
					"Parent Relationship": "Outer",
					"Parallel Aware": false,
					"Async Capable": false,
					"Relation Name": "g",
					Schema: "app",
					Alias: "g1",
					"Startup Cost": 0,
					"Total Cost": 453.12,
					"Plan Rows": 10050,
					"Plan Width": 8,
					"Actual Rows": 20000,
					"Actual Loops": 1,
					Disabled: false,
					Output: ["g1.a", "(g1.a % 7)"],
					Filter: "((InitPlan exists_1).col1 OR ((g1.a % 1000) = 5))",
					"Rows Removed by Filter": 0,
					"Shared Hit Blocks": 131,
					"Shared Read Blocks": 0,
					...untouched
				}
			]
		},
		Settings: {
			plan_cache_mode: "force_generic_plan",
			max_parallel_workers_per_gather: "0"
		},
		Planning: {
			"Shared Hit Blocks": 0,
			"Shared Read Blocks": 0,
			...untouched
		},
		"Planning Time": 0.002,
		Triggers: [],
		"Execution Time": 2.215
	}
]

/** The run of `initPlanCases` `joined`. */
const joinedRun: unknown = [
	{
		Plan: {
			"Node Type": "Nested Loop",
			"Parallel Aware": false,
			"Async Capable": false,
			"Join Type": "Inner",
			"Startup Cost": 0.93,
			"Total Cost": 8.98,
			"Plan Rows": 1,
			"Plan Width": 8,
			"Actual Rows": 1,
			"Actual Loops": 1,
			Disabled: false,
			Output: ["g1.a", "g2.a"],
			"Inner Unique": false,
			"Shared Hit Blocks": 9,
			"Shared Read Blocks": 0,
			...untouched,
			Plans: [
				{
					"Node Type": "Result",
					"Parent Relationship": "InitPlan",
					"Subplan Name": "InitPlan expr_1",
					"Parallel Aware": false,
					"Async Capable": false,
					"Startup Cost": 0.35,
					"Total Cost": 0.36,
					"Plan Rows": 1,
					"Plan Width": 4,
					"Actual Rows": 1,
					"Actual Loops": 1,
					Disabled: false,
					Output: ["(InitPlan minmax_1).col1"],
					Replaces: "MinMaxAggregate",
					"Shared Hit Blocks": 3,
					"Shared Read Blocks": 0,
					...untouched,
					Plans: [
						{
							"Node Type": "Limit",
							"Parent Relationship": "InitPlan",
							"Subplan Name": "InitPlan minmax_1",
							"Parallel Aware": false,
							"Async Capable": false,
							"Startup Cost": 0.29,
							"Total Cost": 0.35,
							"Plan Rows": 1,
							"Plan Width": 4,
							"Actual Rows": 1,
							"Actual Loops": 1,
							Disabled: false,
							Output: ["g3.a"],
							"Shared Hit Blocks": 3,
							"Shared Read Blocks": 0,
							...untouched,
							Plans: [
								{
									"Node Type": "Index Only Scan",
									"Parent Relationship": "Outer",
									"Parallel Aware": false,
									"Async Capable": false,
									"Scan Direction": "Backward",
									"Index Name": "g_pkey",
									"Relation Name": "g",
									Schema: "app",
									Alias: "g3",
									"Startup Cost": 0.29,
									"Total Cost": 6.02,
									"Plan Rows": 99,
									"Plan Width": 4,
									"Actual Rows": 1,
									"Actual Loops": 1,
									Disabled: false,
									Output: ["g3.a"],
									"Index Cond": "(g3.a < 100)",
									"Rows Removed by Index Recheck": 0,
									"Heap Fetches": 0,
									"Index Searches": 1,
									"Shared Hit Blocks": 3,
									"Shared Read Blocks": 0,
									...untouched
								}
							]
						}
					]
				},
				{
					"Node Type": "Index Only Scan",
					"Parent Relationship": "Outer",
					"Parallel Aware": false,
					"Async Capable": false,
					"Scan Direction": "Forward",
					"Index Name": "g_pkey",
					"Relation Name": "g",
					Schema: "app",
					Alias: "g1",
					"Startup Cost": 0.29,
					"Total Cost": 4.3,
					"Plan Rows": 1,
					"Plan Width": 4,
					"Actual Rows": 1,
					"Actual Loops": 1,
					Disabled: false,
					Output: ["g1.a"],
					"Index Cond": "(g1.a = (InitPlan expr_1).col1)",
					"Rows Removed by Index Recheck": 0,
					"Heap Fetches": 0,
					"Index Searches": 1,
					"Shared Hit Blocks": 6,
					"Shared Read Blocks": 0,
					...untouched
				},
				{
					"Node Type": "Index Only Scan",
					"Parent Relationship": "Inner",
					"Parallel Aware": false,
					"Async Capable": false,
					"Scan Direction": "Forward",
					"Index Name": "g_pkey",
					"Relation Name": "g",
					Schema: "app",
					Alias: "g2",
					"Startup Cost": 0.29,
					"Total Cost": 4.3,
					"Plan Rows": 1,
					"Plan Width": 4,
					"Actual Rows": 1,
					"Actual Loops": 1,
					Disabled: false,
					Output: ["g2.a"],
					"Index Cond": "(g2.a = (InitPlan expr_1).col1)",
					"Rows Removed by Index Recheck": 0,
					"Heap Fetches": 0,
					"Index Searches": 1,
					"Shared Hit Blocks": 3,
					"Shared Read Blocks": 0,
					...untouched
				}
			]
		},
		Settings: {
			plan_cache_mode: "force_generic_plan",
			max_parallel_workers_per_gather: "0"
		},
		Planning: {
			"Shared Hit Blocks": 0,
			"Shared Read Blocks": 0,
			...untouched
		},
		"Planning Time": 0.002,
		Triggers: [],
		"Execution Time": 0.027
	}
]

/** The access method of each index the runs scan: g_pkey, their one, the B-tree of app.g's primary key. */
const initPlanMethods: IndexMethods = new Map([["g_pkey", "btree"]])

/** Each case's run. */
const initPlanRuns: { readonly [C in InitPlanCase]: unknown } = {
	sorted: sortedRun,
	joined: joinedRun
}

/**
 * Each node of a case's run, depth first, the root first: its type and its occurrence's alias, and the pages it read
 * itself (bench/harness/explain.ts ownPages).
 */
export const ownPagesOf = (c: InitPlanCase): ReadonlyArray<readonly [string, number]> => {
	const plan = Result.getOrThrow(parsePlan(initPlanRuns[c], initPlanMethods)).plan
	return Arr.map(
		[...planNodes(plan)],
		(n) =>
			[
				`${n.nodeType}${Option.match(n.alias, { onNone: () => "", onSome: (a) => ` of ${a}` })}`,
				ownPages(n, plan)
			] as const
	)
}

/**
 * Runs PostgreSQL 19.0 measured of a WITH query's CTE, EXPLAIN (ANALYZE, BUFFERS, VERBOSE, SETTINGS, TIMING OFF, FORMAT
 * JSON) over app.t5, five rows, and app.t3, three, each its primary key's alone, analyzed, with no parallel workers;
 * each CTE, `c AS MATERIALIZED (SELECT a FROM app.t5)`, an InitPlan of the statement (`CTE c`) whose Seq Scan of t5
 * reads its five rows once:
 *
 * - `hashed`: `SELECT t3.b FROM app.t3 JOIN c ON c.a = t3.b`, a Hash Join reading c's one CTE Scan once, its five rows
 *   as the CTE yields them, and t3 once, three;
 * - `unioned`: `SELECT a FROM c UNION ALL SELECT a FROM c`, an Append of two CTE Scans of c, each reading its five rows
 *   once, the second every one of them again;
 * - `looped`: `hashed`'s statement under enable_hashjoin, enable_mergejoin and enable_material off, a Nested Loop
 *   reading c's CTE Scan at each of t3's three rows, fifteen rows, ten of them again.
 */
export const cteRunCases = ["hashed", "unioned", "looped"] as const

export type CteRunCase = (typeof cteRunCases)[number]

export const cteRunBox: Gen<CteRunCase> = (source) => source.draw(element(cteRunCases))

/** The run of `cteRunCases` `hashed`. */
const hashedRun: unknown = [
	{
		Plan: {
			"Node Type": "Hash Join",
			"Parallel Aware": false,
			"Async Capable": false,
			"Join Type": "Inner",
			"Startup Cost": 2.12,
			"Total Cost": 2.24,
			"Plan Rows": 3,
			"Plan Width": 4,
			"Actual Rows": 3,
			"Actual Loops": 1,
			Disabled: false,
			Output: ["t3.b"],
			"Inner Unique": true,
			"Hash Cond": "(c.a = t3.b)",
			"Shared Hit Blocks": 2,
			"Shared Read Blocks": 0,
			...untouched,
			Plans: [
				{
					"Node Type": "Seq Scan",
					"Parent Relationship": "InitPlan",
					"Subplan Name": "CTE c",
					"Parallel Aware": false,
					"Async Capable": false,
					"Relation Name": "t5",
					Schema: "app",
					Alias: "t5",
					"Startup Cost": 0,
					"Total Cost": 1.05,
					"Plan Rows": 5,
					"Plan Width": 4,
					"Actual Rows": 5,
					"Actual Loops": 1,
					Disabled: false,
					Output: ["t5.a"],
					"Shared Hit Blocks": 1,
					"Shared Read Blocks": 0,
					...untouched
				},
				{
					"Node Type": "CTE Scan",
					"Parent Relationship": "Outer",
					"Parallel Aware": false,
					"Async Capable": false,
					"CTE Name": "c",
					Alias: "c",
					"Startup Cost": 0,
					"Total Cost": 0.1,
					"Plan Rows": 5,
					"Plan Width": 4,
					"Actual Rows": 5,
					"Actual Loops": 1,
					Disabled: false,
					Output: ["c.a"],
					Storage: "Memory",
					"Maximum Storage": 17,
					"Shared Hit Blocks": 1,
					"Shared Read Blocks": 0,
					...untouched
				},
				{
					"Node Type": "Hash",
					"Parent Relationship": "Inner",
					"Parallel Aware": false,
					"Async Capable": false,
					"Startup Cost": 1.03,
					"Total Cost": 1.03,
					"Plan Rows": 3,
					"Plan Width": 4,
					"Actual Rows": 3,
					"Actual Loops": 1,
					Disabled: false,
					Output: ["t3.b"],
					"Hash Buckets": 1024,
					"Original Hash Buckets": 1024,
					"Hash Batches": 1,
					"Original Hash Batches": 1,
					"Peak Memory Usage": 9,
					"Shared Hit Blocks": 1,
					"Shared Read Blocks": 0,
					...untouched,
					Plans: [
						{
							"Node Type": "Seq Scan",
							"Parent Relationship": "Outer",
							"Parallel Aware": false,
							"Async Capable": false,
							"Relation Name": "t3",
							Schema: "app",
							Alias: "t3",
							"Startup Cost": 0,
							"Total Cost": 1.03,
							"Plan Rows": 3,
							"Plan Width": 4,
							"Actual Rows": 3,
							"Actual Loops": 1,
							Disabled: false,
							Output: ["t3.b"],
							"Shared Hit Blocks": 1,
							"Shared Read Blocks": 0,
							...untouched
						}
					]
				}
			]
		},
		Settings: {
			max_parallel_workers_per_gather: "0"
		},
		Planning: {
			"Shared Hit Blocks": 47,
			"Shared Read Blocks": 5,
			...untouched
		},
		"Planning Time": 0.196,
		Triggers: [],
		"Execution Time": 0.1
	}
]

/** The run of `cteRunCases` `unioned`. */
const unionedRun: unknown = [
	{
		Plan: {
			"Node Type": "Append",
			"Parallel Aware": false,
			"Async Capable": false,
			"Startup Cost": 1.05,
			"Total Cost": 1.3,
			"Plan Rows": 10,
			"Plan Width": 4,
			"Actual Rows": 10,
			"Actual Loops": 1,
			Disabled: false,
			"Shared Hit Blocks": 1,
			"Shared Read Blocks": 0,
			...untouched,
			"Subplans Removed": 0,
			Plans: [
				{
					"Node Type": "Seq Scan",
					"Parent Relationship": "InitPlan",
					"Subplan Name": "CTE c",
					"Parallel Aware": false,
					"Async Capable": false,
					"Relation Name": "t5",
					Schema: "app",
					Alias: "t5",
					"Startup Cost": 0,
					"Total Cost": 1.05,
					"Plan Rows": 5,
					"Plan Width": 4,
					"Actual Rows": 5,
					"Actual Loops": 1,
					Disabled: false,
					Output: ["t5.a"],
					"Shared Hit Blocks": 1,
					"Shared Read Blocks": 0,
					...untouched
				},
				{
					"Node Type": "CTE Scan",
					"Parent Relationship": "Member",
					"Parallel Aware": false,
					"Async Capable": false,
					"CTE Name": "c",
					Alias: "c",
					"Startup Cost": 0,
					"Total Cost": 0.1,
					"Plan Rows": 5,
					"Plan Width": 4,
					"Actual Rows": 5,
					"Actual Loops": 1,
					Disabled: false,
					Output: ["c.a"],
					Storage: "Memory",
					"Maximum Storage": 17,
					"Shared Hit Blocks": 1,
					"Shared Read Blocks": 0,
					...untouched
				},
				{
					"Node Type": "CTE Scan",
					"Parent Relationship": "Member",
					"Parallel Aware": false,
					"Async Capable": false,
					"CTE Name": "c",
					Alias: "c_1",
					"Startup Cost": 0,
					"Total Cost": 0.1,
					"Plan Rows": 5,
					"Plan Width": 4,
					"Actual Rows": 5,
					"Actual Loops": 1,
					Disabled: false,
					Output: ["c_1.a"],
					Storage: "Memory",
					"Maximum Storage": 17,
					"Shared Hit Blocks": 0,
					"Shared Read Blocks": 0,
					...untouched
				}
			]
		},
		Settings: {
			max_parallel_workers_per_gather: "0"
		},
		Planning: {
			"Shared Hit Blocks": 0,
			"Shared Read Blocks": 0,
			...untouched
		},
		"Planning Time": 0.052,
		Triggers: [],
		"Execution Time": 0.016
	}
]

/** The run of `cteRunCases` `looped`. */
const loopedRun: unknown = [
	{
		Plan: {
			"Node Type": "Nested Loop",
			"Parallel Aware": false,
			"Async Capable": false,
			"Join Type": "Inner",
			"Startup Cost": 1.05,
			"Total Cost": 2.47,
			"Plan Rows": 3,
			"Plan Width": 4,
			"Actual Rows": 3,
			"Actual Loops": 1,
			Disabled: false,
			Output: ["t3.b"],
			"Inner Unique": false,
			"Join Filter": "(t3.b = c.a)",
			"Rows Removed by Join Filter": 12,
			"Shared Hit Blocks": 2,
			"Shared Read Blocks": 0,
			...untouched,
			Plans: [
				{
					"Node Type": "Seq Scan",
					"Parent Relationship": "InitPlan",
					"Subplan Name": "CTE c",
					"Parallel Aware": false,
					"Async Capable": false,
					"Relation Name": "t5",
					Schema: "app",
					Alias: "t5",
					"Startup Cost": 0,
					"Total Cost": 1.05,
					"Plan Rows": 5,
					"Plan Width": 4,
					"Actual Rows": 5,
					"Actual Loops": 1,
					Disabled: false,
					Output: ["t5.a"],
					"Shared Hit Blocks": 1,
					"Shared Read Blocks": 0,
					...untouched
				},
				{
					"Node Type": "Seq Scan",
					"Parent Relationship": "Outer",
					"Parallel Aware": false,
					"Async Capable": false,
					"Relation Name": "t3",
					Schema: "app",
					Alias: "t3",
					"Startup Cost": 0,
					"Total Cost": 1.03,
					"Plan Rows": 3,
					"Plan Width": 4,
					"Actual Rows": 3,
					"Actual Loops": 1,
					Disabled: false,
					Output: ["t3.b"],
					"Shared Hit Blocks": 1,
					"Shared Read Blocks": 0,
					...untouched
				},
				{
					"Node Type": "CTE Scan",
					"Parent Relationship": "Inner",
					"Parallel Aware": false,
					"Async Capable": false,
					"CTE Name": "c",
					Alias: "c",
					"Startup Cost": 0,
					"Total Cost": 0.1,
					"Plan Rows": 5,
					"Plan Width": 4,
					"Actual Rows": 5,
					"Actual Loops": 3,
					Disabled: false,
					Output: ["c.a"],
					Storage: "Memory",
					"Maximum Storage": 17,
					"Shared Hit Blocks": 1,
					"Shared Read Blocks": 0,
					...untouched
				}
			]
		},
		Settings: {
			max_parallel_workers_per_gather: "0",
			enable_hashjoin: "off",
			enable_mergejoin: "off",
			enable_material: "off"
		},
		Planning: {
			"Shared Hit Blocks": 0,
			"Shared Read Blocks": 0,
			...untouched
		},
		"Planning Time": 0.088,
		Triggers: [],
		"Execution Time": 0.024
	}
]

/** Each case's run. */
const cteRuns: { readonly [C in CteRunCase]: unknown } = {
	hashed: hashedRun,
	unioned: unionedRun,
	looped: loopedRun
}

/** A case's run's work by the rows its scans read (bench/harness/explain.ts readWork), its scans of no index. */
export const readWorkOf = (c: CteRunCase): number =>
	readWork(Result.getOrThrow(parsePlan(cteRuns[c], new Map())).plan)
