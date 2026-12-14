import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect } from "effect"
import { jsonText } from "#compiler/core/trusted.ts"
import { type PreludeAt, preludeProgram } from "#test/support/prelude.ts"
import {
	assertClean,
	equalSteps,
	type GrowthDimension,
	type Measuring,
	measuredEach
} from "#test/support/types/batch/measured.ts"

/**
 * The records-fragment programs (records-fragment.test.ts): over a schema of thirteen relations, `units` times, a
 * query's records (records(...)) and a fragment holding their relations and the records' own laws, as den lists a
 * recorded tree in a library:
 * flat records, of a query that attaches nothing; records of an array of children each with an array of its own, two
 * levels below the root; or records of a document scan (scanOf), as metis records a read of a document. The records
 * hold their relations and laws as unions of the members alone, read once their query is known
 * (types/schema/records.ts RecordsHeld), so a statement list holding them, which the fragment reads back by name
 * (StatementsReadBack), relates them member by member, never through the recursion over the attachment tree that built
 * them: TS2589 at two levels, and at a document scan.
 */
type FragmentShape =
	| "flat records"
	| "records of an array of options"
	| "records of a document scan"

/** The cells of recordsFragments, minted as a dictionary in its door (test/types/schema/budget/records-fragment.dictionary.ts). */
export const fragmentShapesItems: readonly [FragmentShape, ...ReadonlyArray<FragmentShape>] = [
	"flat records",
	"records of an array of options",
	"records of a document scan"
]

/**
 * A document scan's nodes, as pantry's export reads a document (documentScanOf): N's rows of the parent `p`, in order,
 * each with its document row on its first node, an array, the row's declaration under it, an array, and the
 * declaration's encoding and standalone, an array each; its attributes and its open attributes, arrays, each attribute
 * with its entities, an array of the one name under both; and its namespaces, an array.
 */
const scanOf = (i: number): string => `query(S).rule((r) => {
	const { s, x } = v(N, "n${i}")
	return r.match(N, { p: p.id, s, x }).find({ p: p.id, s, x })
}).attach("row", (n) => query(S).rule((r) => {
	const { w } = v(Dr, "dr${i}")
	return r.match(Dr, { p: n.p, w }).where(Logic.eq(n.s, 0)).find({ p: n.p, w })
}).attach("declaration", (d) => query(S).rule((r) => {
	const { w } = v(Xd, "xd${i}")
	return r.match(Xd, { p: d.p, w }).find({ p: d.p, w })
}).attach("encoding", (x) => query(S).rule((r) => {
	const { w } = v(En, "en${i}")
	return r.match(En, { p: x.p, w }).find({ w })
}), "array").attach("standalone", (x) => query(S).rule((r) => {
	const { w } = v(Sd, "sd${i}")
	return r.match(Sd, { p: x.p, w }).find({ w })
}), "array"), "array"), "array").attach("attributes", (n) => query(S).rule((r) => {
	const { k, w } = v(At, "at${i}")
	return r.match(At, { p: n.p, s: n.s, k, w }).find({ p: n.p, s: n.s, k, w })
}).attach("entities", (a) => query(S).rule((r) => {
	const { o, w } = v(Ae, "ae${i}")
	return r.match(Ae, { p: a.p, s: a.s, k: a.k, o, w }).find({ o, w })
}).orderBy(["o", "asc"]), "array").orderBy(["k", "asc"]), "array").attach("openAttributes", (n) => query(S).rule((r) => {
	const { k, w } = v(Oa, "oa${i}")
	return r.match(Oa, { p: n.p, s: n.s, k, w }).find({ p: n.p, s: n.s, k, w })
}).attach("entities", (a) => query(S).rule((r) => {
	const { o, w } = v(Oe, "oe${i}")
	return r.match(Oe, { p: a.p, s: a.s, k: a.k, o, w }).find({ o, w })
}).orderBy(["o", "asc"]), "array").orderBy(["k", "asc"]), "array").attach("namespaces", (n) => query(S).rule((r) => {
	const { k, w } = v(Ns, "ns${i}")
	return r.match(Ns, { p: n.p, s: n.s, k, w }).find({ k, w })
}).orderBy(["k", "asc"]), "array").orderBy(["s", "asc"])`

/**
 * The query of unit i: P's row at a parameter, and for nested records its C children, each with its D array, or its
 * document scan (scanOf), an array.
 */
const queryOf = (shape: FragmentShape, i: number): string => {
	const root = `query(S).rule((r) => {
	const { id, n } = v(P, "p${i}")
	return r.match(P, { id, n }).where(Logic.eq(id, param("p", Id))).find({ id, n })
})`
	switch (shape) {
		case "flat records":
			return root
		case "records of an array of options":
			return `${root}.attach("cs", (p) => query(S).rule((r) => {
	const { k, w } = v(C, "c${i}")
	return r.match(C, { p: p.id, k, w }).find({ k, w })
}).attach("d", (c) => query(S).rule((r) => {
	const { w } = v(D, "d${i}")
	return r.match(D, { k: c.k, w }).find({ w })
}), "array").orderBy(["k", "asc"]), "array")`
		case "records of a document scan":
			return `${root}.attach("nodes", (p) => ${scanOf(i)}, "array")`
	}
}

/** Unit i: its query, its records, and the fragment holding them. */
const unitOf = (
	shape: FragmentShape,
	i: number
): string => `export const q${i} = ${queryOf(shape, i)}
export const k${i} = records("K${i}", q${i}, { run: Id }, ["run"])
export const F${i} = fragment([...k${i}.relations], [...k${i}.rules])
`

/** The program of `units` units of a shape, its imports read through the gates' prelude as `entries` reaches it. */
const fragmentProgram = (shape: FragmentShape, units: number, entries: PreludeAt): string =>
	preludeProgram(
		`// Generated by test/types/schema/budget/records-fragment.ts at ${jsonText({ shape, units })}.`,
		entries,
		`${fragmentSchema}${Arr.join(
			Arr.map(indices(units), (i) => unitOf(shape, i)),
			""
		)}`
	)

/** The schema every records-fragment program's units read: thirteen relations, a containment among them. */
const fragmentSchema = `export const P = relation("P", { id: Id, n: int4 }, ["id"])
export const C = relation("C", { p: Id, k: int4, w: int4 }, ["p", "k"])
export const D = relation("D", { k: int4, w: int4 }, ["k"])
export const N = relation("N", { p: Id, s: int4, x: int4 }, ["p", "s"])
export const Dr = relation("Dr", { p: Id, w: int4 }, ["p"])
export const Xd = relation("Xd", { p: Id, w: int4 }, ["p"])
export const En = relation("En", { p: Id, w: int4 }, ["p"])
export const Sd = relation("Sd", { p: Id, w: int4 }, ["p"])
export const At = relation("At", { p: Id, s: int4, k: int4, w: int4 }, ["p", "s", "k"])
export const Ae = relation("Ae", { p: Id, s: int4, k: int4, o: int4, w: int4 }, ["p", "s", "k", "o"])
export const Oa = relation("Oa", { p: Id, s: int4, k: int4, w: int4 }, ["p", "s", "k"])
export const Oe = relation("Oe", { p: Id, s: int4, k: int4, o: int4, w: int4 }, ["p", "s", "k", "o"])
export const Ns = relation("Ns", { p: Id, s: int4, k: int4, w: int4 }, ["p", "s", "k"])
export const S = schema("S", [P, C, D, N, Dr, Xd, En, Sd, At, Ae, Oa, Oe, Ns], [contained(on(C, "p"), on(P, "id"))])
`

/**
 * The records-fragment growth program (records-fragment.test.ts growth): `units` queries' records of a shape, all held
 * by
 * one fragment beside their laws, as a library lists every recorded tree of a module in one fragment: every unit lands
 * in
 * the fragment's list of relations and of statements, which it reads back by name, so a cost per unit that grows with
 * the units before it, a list checked against itself pairwise or read whole at each member, grows the program faster
 * than linearly.
 */
const fragmentGrowthProgram = (shape: FragmentShape, units: number, entries: PreludeAt): string =>
	preludeProgram(
		`// Generated by test/types/schema/budget/records-fragment.ts at ${jsonText({ shape, units, coupled: true })}.`,
		entries,
		`${fragmentSchema}${Arr.join(
			Arr.map(
				indices(units),
				(i) => `export const q${i} = ${queryOf(shape, i)}
export const k${i} = records("K${i}", q${i}, { run: Id }, ["run"])
`
			),
			""
		)}export const F = fragment([${Arr.join(
			Arr.map(indices(units), (i) => `...k${i}.relations`),
			", "
		)}], [${Arr.join(
			Arr.map(indices(units), (i) => `...k${i}.rules`),
			", "
		)}])
`
	)

/**
 * The units a growth step adds: two, so its sizes, 2, 4 and 6 units, are even as the growth law reads them, every unit
 * alike.
 */
const growthStep = 2

/**
 * The cells of fragmentGrowth, minted as a dictionary in its door
 * (test/types/schema/budget/records-fragment.dictionary.ts):
 * each shape's units in one fragment.
 */
export const fragmentGrowthItems: readonly [GrowthDimension, ...ReadonlyArray<GrowthDimension>] =
	Arr.map(fragmentShapesItems, (shape): GrowthDimension => ({
		name: `units of ${shape} in one fragment`,
		steps: equalSteps(growthStep),
		source: (units, entries) => fragmentGrowthProgram(shape, units, entries)
	}))

/** The units of the smaller program; the larger writes twice as many, so the step adds `step` units. */
const step = 10

/**
 * What one unit of each shape adds to a program's instantiations, at most: what it adds now records hold their
 * relations and laws as unions of the members alone, each relation one type for one child.
 *
 * @limitKind measured
 * @owner the records' type cost gates (test/types/schema/budget/records-fragment.ts)
 * @unit instantiations a unit adds
 * @scope one unit of the shape (a query, its records and the fragment holding them and their laws), checked by one
 *   checker against the engine's and the shell's declarations, as
 *   test/support/types/batch/measured.ts checks a program
 * @evidence ~/.cache/grizzle-release/recnames-tools/ts2589 (a mirror of pantry's documentScanOf and metis's fragment
 *   of its records beside a retirable body, checked as measured.ts checks a program: tsgo --checkers 1
 *   --extendedDiagnostics, before and after; --generateTrace, the relation types several copies of one child and the
 *   variance of AttachedLaws and ApartRelations at the depth limit), recnames-tools/depth (gen.py, a chain of
 *   attachments one to eight deep; gen2.py, an array of nodes with siblings under it, the least shape that died) and
 *   records-fragment.test.ts run with each bound at 0, whose assertion states what a unit of each shape adds
 *   (recnames-tools/rf*.log)
 * @observed 2026-11-22, 08:00 to 11:30 UTC
 * @environment cassowary, Ubuntu 26.04 arm64, 64 cores; Node 26.13.1, TypeScript 7.1.0-beta (tsgo); grizzle at hub
 *   main 4926eb52f and lane RECNAMES's unboxed records over it
 * @workload a schema of thirteen relations; 10 and 20 units of each shape, each program checked alone
 * @result per added unit: flat records 5,527 instantiations (5,328 before: the three unions each read once their query
 *   is known), records of an array of options 24,653 (25,544 before), records of a document scan 107,663 (TS2589 at the
 *   fragment before, after 1,319,369 instantiations for the whole mirror; 256,943 for it after); a chain of options one
 *   to eight deep adds 8,390 to 9,707 a level, a node's sibling 8,500 to 9,800; every program clean. Since records take
 *   the names their author states (RecordNames, the naming threaded through each level): flat records 5,544, records of
 *   an array of options 24,536, records of a document scan 103,734;
 *   at REPLAYFIX's exact-bound car (2026-11-26, over ousxtqsu on train C's 1170fa12 and its empty-level car), every
 *   type
 *   budget run with each program's count logged, width 8, load in the hundreds: flat records 4,771 a unit, records of
 *   an
 *   array of options 23,751, records of a document scan 102,809; at the merged tree of every lane (52df3631e,
 *   2026-11-26), measured as this test measures it with each count logged, 4,743, 22,894 and 99,949, alternatives and
 *   arm attachments gone (271ffecf2); at PIN 3's merge (2026-11-26), measured as this test measures it with each count
 *   logged at the old base 1323e214, at BRAND-P3 97c889164588 and at the merge: flat records 4,743, 4,823 and 4,823,
 *   records of an array of options 22,894, 22,986 and 22,986, records of a document scan 99,949, 100,058 and 100,058,
 *   BRAND-P3's 80, 92 and 109 more the cost of a consumer's mark (core/brand.ts Marked), a type-level intersection on
 *   every domain-typed field of the units' rows; flat records 4,817, records of an array of options 22,980, records of
 *   a document scan 100,047 at TC17's tree, each measured again by this test; at main dbe5c3d2 (2026-12-09) 4,824,
 *   22,987 and 100,055, and over it, at lane S-TYPECLI's derived reads through a role, every query and the records it
 *   attaches carrying the relations they read as a type argument of their own beside their contexts
 *   (types/query/rule.ts ShownSourceRelations, types/schema/records.ts RecordsRelations), flat records 4,893, 69 more,
 *   records of an array of options 23,136, 149 more, and records of a document scan 100,556, 501 more, each measured by
 *   this test with each program's count logged, load 200; at main 1428c7aa7d28 (2026-12-09), the rule's matches and
 *   statements in its proofs (types/evidence/evidence.ts Proofs, a64458cd6207) and tsgo at 665782f4, 5,004, 23,280 and
 *   100,799, each over its budget: evidence of a plain key read its proofs by inference, so the proofs were made again
 *   under each mapper, each time walking the matches' bindings; over it, the matches and statements passed to the
 *   evidence as arguments of its own, read only where the head is pinned (EvidenceOf's Os and St, PinnedEvidence), the
 *   proofs two booleans, 4,897, 23,140 and 100,552, 107, 140 and 247 fewer, each measured by this test with each
 *   program's count logged, load 200; over it, MemberOf reading an array's members by index, not by inference
 *   (types/core/phantom.ts), 4,863, 22,994 and 100,094, 34, 146 and 458 fewer, each measured by this test with each
 *   program's count logged, load 100; over it, every attachment an array or the one child, the shape's options its
 *   children's arrays (each a place and a count more), records of an array of options 23,234 and records of a document
 *   scan 101,638, its options arrays too, each measured by this test, each budget that slope plus 50.
 * @decision a budget, not the count: the slope this gate measured over main 121dc3fb1ad2 with MemberOf reading an
 *   array's members by index (2026-12-09, each program's count logged) plus 50 a unit, half the least a kill of this
 *   gate adds a unit at the shape it slows (a key's head read where it needs nothing, 101), so a change that adds fewer
 *   than 50 a unit, an unrelated instantiation among them, passes, and every kill exceeds the budget by construction
 *   (flat records 4,964 under the evidence key against 4,913; records of a document scan 113,217 under boxed unions
 *   against 100,144, each kill measured by this test at that tree); a change that adds 50 or more a unit fails here and
 *   moves the budget in its own commit, its cost stated. The growth of a unit's cost with the units before it is a law
 *   of its own, no budget's (records-fragment.test.ts growth: units in one fragment grow no faster than linearly)
 * @revalidate a TypeScript 7 or tsgo upgrade; another machine; any change to records' types (types/schema/records.ts),
 *   or to a fragment's or a schema's statements (types/schema/schema.ts) that moves a unit's cost, which states its
 *   cost here
 */
const addedAtMost: { readonly [S in FragmentShape]: number } = {
	"flat records": 4913,
	"records of an array of options": 23284,
	"records of a document scan": 101688
}

/** How a shape prints. */
export const fragmentShapeName = (shape: FragmentShape): string => `fragments of ${shape}`

/**
 * The cost of a shape's units, measured: both programs typecheck with no diagnostic, and the units the larger adds cost
 * no more, each, than the shape's bound.
 */
export const fragmentCost = (at: Measuring, shape: FragmentShape) =>
	Effect.gen(function* () {
		const measured = yield* measuredEach(
			at,
			Arr.map([step, 2 * step], (units) => ({
				size: units,
				source: (entries: PreludeAt) => fragmentProgram(shape, units, entries)
			}))
		)
		for (const m of measured) {
			assertClean(m, fragmentShapeName(shape))
		}
		const count = (i: number): number =>
			defined(measured[i], `the program of ${shape} at ${i}`).instantiations
		const added = (count(1) - count(0)) / step
		assert.ok(
			added <= addedAtMost[shape],
			`a unit of ${shape} adds ${added} instantiations, more than ${addedAtMost[shape]}`
		)
	})
