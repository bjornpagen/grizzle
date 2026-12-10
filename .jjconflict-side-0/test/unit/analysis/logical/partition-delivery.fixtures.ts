/**
 * The box partition-delivery.test.ts exhausts: a parent of P's keys, stored or derived, and a child of one or two
 * rules, each at the parent's k, delivering a literal of its own, each a read of one source at k beside the negations
 * of some sources at k. A reference model of the box decides, over every database of it, whether every parent row
 * has exactly one child row.
 *
 * The schema: P, C, S, V and W, each keyed by k, V with a field v of its own, and P's k contained in C's; the derived
 * relations DP, P's rows, and DS, S's rows; and the query Q of S's rows, which no schema names.
 */

import { assert, defined, nonEmpty } from "@bjornpagen/testing/assert"
import { Array as Arr, Option } from "effect"
import { topoOrder } from "#compiler/ir/dag.ts"
import type { NodeOf, RelNode } from "#compiler/ir/rel.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { contained, derived, on, relation, schema } from "#compiler/public/schema.ts"
import { queryOver, type QueryValue, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"

const P = relation("P", { k: int4 }, ["k"])
const C = relation("C", { k: int4 }, ["k"])
const S = relation("S", { k: int4 }, ["k"])
const V = relation("V", { k: int4, v: int4 }, ["k"])
const W = relation("W", { k: int4 }, ["k"])
const Stored = schema("Partition", [P, C, S, V, W], [contained(on(P, "k"), on(C, "k"))])
const DP = derived(
	"DP",
	query(Stored).rule((r) => {
		const { k } = v(P, "dp")
		return r.match(P, { k }).find({ k })
	})
)
const DS = derived(
	"DS",
	query(Stored).rule((r) => {
		const { k } = v(S, "ds")
		return r.match(S, { k }).find({ k })
	})
)
const Partition = schema.extend([Stored], "PartitionDerived", [DP, DS], [])
/** S's rows, a query no schema names: a node of the DAG. */
const Q = query(Partition).rule((r) => {
	const { k } = v(S, "q")
	return r.match(S, { k }).find({ k })
})

/** The sources a parent reads. */
const parents = ["P", "DP"] as const
type Parent = (typeof parents)[number]
/** The sources an arm reads at k: V's row beside a field v of its own, read by a variable no other binding shares. */
const reads = ["P", "DP", "C", "S", "DS", "Q", "V"] as const
type Read = (typeof reads)[number]
/** The sources an arm of the box negates at k, each subset of them; a chain negates V and W too. */
const negated = ["S", "DS", "Q"] as const
type Negated = (typeof negated)[number] | "V" | "W"

interface Arm {
	readonly read: Read
	readonly not: ReadonlyArray<Negated>
}
export interface Partitioned {
	readonly parent: Parent
	readonly arms: readonly [Arm, ...ReadonlyArray<Arm>]
}

/** Every arm of the box: a read beside each subset of the negated sources, in their order. */
const arms: ReadonlyArray<Arm> = Arr.flatMap(reads, (read) =>
	Array.from({ length: 2 ** negated.length }, (_, mask): Arm => ({
		read,
		not: Arr.filter(negated, (_, i) => (mask & (1 << i)) !== 0)
	}))
)

/**
 * Three arms that partition the parent only through a chain: S's row; V's where S holds none; the parent's own row
 * where neither does. The second arm is drawn only once the first is, so the third's negations are drawn in two rounds.
 * Beside it, each of its arms in every order, and its near misses: the second arm without its negation of S (two rows
 * where both hold); the third without its negation of V (two rows where V holds alone); and the third negating W too,
 * which no arm draws (a gap where W holds alone).
 */
const chains = (parent: Parent): ReadonlyArray<Partitioned> => {
	const own: Read = parent
	const lists: ReadonlyArray<readonly [Arm, Arm, Arm]> = [
		[
			{ read: "S", not: [] },
			{ read: "V", not: ["S"] },
			{ read: own, not: ["S", "V"] }
		],
		[
			{ read: "S", not: [] },
			{ read: "V", not: [] },
			{ read: own, not: ["S", "V"] }
		],
		[
			{ read: "S", not: [] },
			{ read: "V", not: ["S"] },
			{ read: own, not: ["S"] }
		],
		[
			{ read: "S", not: [] },
			{ read: "V", not: ["S"] },
			{ read: own, not: ["S", "V", "W"] }
		]
	]
	return Arr.flatMap(lists, ([a, b, c]) =>
		Arr.map(
			[
				[a, b, c],
				[a, c, b],
				[b, a, c],
				[b, c, a],
				[c, a, b],
				[c, b, a]
			] as const,
			(order): Partitioned => ({ parent, arms: order })
		)
	)
}

/** Every case of the box: each parent, with one arm, an unordered pair of arms, or a chain of three. */
export const cases: Arr.NonEmptyReadonlyArray<Partitioned> = nonEmpty(
	Arr.flatMap(parents, (parent) => [
		...Arr.map(arms, (a): Partitioned => ({ parent, arms: [a] })),
		...Arr.flatMap(arms, (a, i) =>
			Arr.map(arms.slice(i), (b): Partitioned => ({ parent, arms: [a, b] }))
		),
		...chains(parent)
	]),
	"a case of the partition box"
)

export const printed = (c: Partitioned): string =>
	`${c.parent}: ${Arr.join(
		Arr.map(c.arms, (a) => Arr.join([a.read, ...Arr.map(a.not, (n) => `not ${n}`)], " ")),
		" | "
	)}`

/** A source of the box as the builder's JavaScript view reads it. */
const sources: Readonly<Record<Read | Negated, unknown>> = { P, DP, C, S, DS, Q, V, W }

/** The rule of an arm at the parent's k, delivering its own literal x, through the builder's JavaScript view. */
const ruleOf =
	(arm: Arm, index: number, k: unknown) =>
	(r: RuleValue): unknown => {
		const at = arm.read === "V" ? { k, v: varsOver(V, `fresh${index}`)["v"] } : { k }
		const matched = r.match(sources[arm.read], at)
		const filtered = Arr.reduce(arm.not, matched, (rule, n) => rule.where(r.not(sources[n], { k })))
		return filtered.find({ x: index + 1 })
	}

/** The query of the case: the parent's keys, its child attached as an array, for the analysis to judge. */
const attached = (c: Partitioned): QueryValue =>
	queryOver(Partition)
		.rule((r: RuleValue) => {
			const { k } = varsOver(c.parent === "P" ? P : DP, "parent")
			return r.match(c.parent === "P" ? P : DP, { k }).find({ k })
		})
		.attach(
			"x",
			(p: Readonly<Record<string, unknown>>) => {
				const [first, ...rest] = c.arms
				return Arr.reduce(
					rest,
					queryOver(Partition).rule(ruleOf(first, 0, p["k"])),
					(child: QueryValue, arm: Arm, index: number) => child.rule(ruleOf(arm, index + 1, p["k"]))
				)
			},
			"array"
		)

/** The delivery the analysis proves of the case's attachment. */
const deliveredOf = (c: Partitioned): string => {
	const template = succeeded(
		compileTemplate(attached(c), undefined, testCompile),
		"the case compiles"
	)
	return defined(
		Option.getOrUndefined(
			Arr.findFirst(
				topoOrder(template.analyzed),
				(n: RelNode): n is NodeOf<"Attach"> => n.kind === "Attach" && n.name === "x"
			)
		),
		"the attachment"
	).delivered
}

/** A database of the box: P's, C's, S's, V's and W's keys, each of {1, 2}, P's among C's. */
interface Database {
	readonly P: ReadonlySet<number>
	readonly C: ReadonlySet<number>
	readonly S: ReadonlySet<number>
	readonly V: ReadonlySet<number>
	readonly W: ReadonlySet<number>
}
const subsets: ReadonlyArray<ReadonlySet<number>> = [
	new Set(),
	new Set([1]),
	new Set([2]),
	new Set([1, 2])
]
const databases: ReadonlyArray<Database> = Arr.flatMap(subsets, (p) =>
	Arr.flatMap(
		Arr.filter(subsets, (c: ReadonlySet<number>) => Arr.every([...p], (k) => c.has(k))),
		(c: ReadonlySet<number>) =>
			Arr.flatMap(subsets, (s) =>
				Arr.flatMap(subsets, (vs) => Arr.map(subsets, (w) => ({ P: p, C: c, S: s, V: vs, W: w })))
			)
	)
)

/** The keys a source holds: a derived relation and the query their definitions' rows. */
const keysOf = (d: Database, source: Read | Negated): ReadonlySet<number> =>
	source === "P" || source === "DP"
		? d.P
		: source === "C"
			? d.C
			: source === "V"
				? d.V
				: source === "W"
					? d.W
					: d.S

/** How a case's child falls on the databases of the box: exactly one row at every parent row, or a gap or an overlap. */
type Truth = "exactly one" | "a gap" | "an overlap" | "a gap and an overlap"

/** The reference: the child rows each parent row has on every database of the box. */
const truthOf = (c: Partitioned): Truth => {
	const counts = Arr.flatMap(databases, (d) =>
		Arr.map(
			[...keysOf(d, c.parent)],
			(k) =>
				Arr.filter(
					c.arms,
					(a) => keysOf(d, a.read).has(k) && Arr.every(a.not, (n) => !keysOf(d, n).has(k))
				).length
		)
	)
	const gap = Arr.contains(counts, 0)
	const overlap = Arr.some(counts, (n) => n > 1)
	return gap ? (overlap ? "a gap and an overlap" : "a gap") : overlap ? "an overlap" : "exactly one"
}

/**
 * Where the analysis owes the bare child the reference finds: the sources a case names are no two of S, DS and Q,
 * which hold one set of rows the analysis sees as three, nor P and DP; no arm reads a source it negates, which is
 * empty whatever the database; and no read of C under DP, whose rows are among C's by P's containment, which DP's
 * definition holds and no law of DP states.
 */
const owed = (c: Partitioned): boolean => {
	const named: ReadonlyArray<string> = [c.parent, ...Arr.flatMap(c.arms, (a) => [a.read, ...a.not])]
	const of = (group: ReadonlyArray<string>) =>
		new Set(Arr.filter(named, (n) => Arr.contains(group, n))).size <= 1
	return (
		of(["S", "DS", "Q"]) &&
		of(["P", "DP"]) &&
		!(c.parent === "DP" && Arr.some(c.arms, (a) => a.read === "C")) &&
		Arr.every(c.arms, (a) => !Arr.some(a.not, (n) => n === a.read))
	)
}

/** What a case reaches: its delivery, and for a bare child, what proves it; for an array, what the reference finds. */
export type Situation =
	| "one by the parent's own row"
	| "one by a containment"
	| "one by a partition at a stored relation's negation"
	| "one by a partition at a derived relation's negation"
	| "one by a partition at a query's negation"
	| "one by a chain of three"
	| "one under a derived parent"
	| "an array over a gap"
	| "an array over an overlap"
	| "an array the reference finds one of, owed none"

export const situations: ReadonlyArray<Situation> = [
	"one by the parent's own row",
	"one by a containment",
	"one by a partition at a stored relation's negation",
	"one by a partition at a derived relation's negation",
	"one by a partition at a query's negation",
	"one by a chain of three",
	"one under a derived parent",
	"an array over a gap",
	"an array over an overlap",
	"an array the reference finds one of, owed none"
]

/**
 * The case checked against the reference: sound, a bare child only where every parent row has exactly one child row on
 * every database; precise where it is owed (owed), a bare child wherever the reference finds exactly one. Returns what
 * it reaches.
 */
export const checkCase = (c: Partitioned): ReadonlyArray<Situation> => {
	const delivered = deliveredOf(c)
	const truth = truthOf(c)
	if (delivered === "one") {
		assert.equal(truth, "exactly one", `${printed(c)}: delivered one, and the reference finds`)
		const negations = Arr.flatMap(c.arms, (a) => a.not)
		return [
			...(c.arms.length === 3 ? ["one by a chain of three" as const] : []),
			...(c.parent === "DP" ? ["one under a derived parent" as const] : []),
			...(Arr.some(c.arms, (a) => a.read === "C") ? ["one by a containment" as const] : []),
			...(Arr.some(c.arms, (a) => a.read === c.parent)
				? ["one by the parent's own row" as const]
				: []),
			...(Arr.contains(negations, "S")
				? ["one by a partition at a stored relation's negation" as const]
				: []),
			...(Arr.contains(negations, "DS")
				? ["one by a partition at a derived relation's negation" as const]
				: []),
			...(Arr.contains(negations, "Q") ? ["one by a partition at a query's negation" as const] : [])
		]
	}
	assert.equal(delivered, "array", `${printed(c)}: every child is an array but a proved one`)
	if (truth === "exactly one") {
		assert.ok(
			!owed(c),
			`${printed(c)}: every parent row has exactly one child row, delivered an array`
		)
		return ["an array the reference finds one of, owed none"]
	}
	return [
		...(truth !== "an overlap" ? ["an array over a gap" as const] : []),
		...(truth !== "a gap" ? ["an array over an overlap" as const] : [])
	]
}
