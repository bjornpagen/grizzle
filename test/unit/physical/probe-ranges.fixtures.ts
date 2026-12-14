/**
 * What probe-ranges.test.ts reads: its box of probed containments, each of a mutable relation W whose rows a selection
 * admits naming the row before them, selected by a comparison of one of W's columns with a constant; and every read of W
 * a probe of the containment makes, with the columns it binds by equality, those it compares, the index its routine's
 * advice reads it through (sql/advice.ts) and how that advice joins it to the rows before it.
 */

import { defined, nonEmpty } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { regex } from "arkregex"
import { Array as Arr, Option, String as Str } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { Logic, Num, Type } from "#compiler/public/compute.ts"
import { domain, generated, int8, natural } from "#compiler/public/fields.ts"
import { contained, mutable, on, relation, schema, select, unit } from "#compiler/public/schema.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { keyTermText } from "#compiler/sql/requests.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"
import { pinnedAdvice } from "#test/support/unit/sql/advice.fixtures.ts"

/** The column a case's selection compares: W's `n`, the last of its key; `a`, of no key; or its generated `prior`, which
 * the reverse probe binds by equality. */
type Ranged = "n" | "a" | "prior"

/** How the selection compares its column: above 0, or at most 100. */
type Comparison = "gt" | "le"

/** How W's `prior` is written: generated as n - 1, so an equality on it binds n (sql/bind.ts OwedColumn `source`), or
 * by its writer, a field like any other. */
type Prior = "shifted" | "written"

/** One case: the column its selection compares, and how, and how W's prior is written. */
export interface Shape {
	readonly ranged: Ranged
	readonly comparison: Comparison
	readonly prior: Prior
}

/** The box: each column, each comparison, each prior. */
const shapes: ReadonlyArray<Shape> = Arr.flatMap(["n", "a", "prior"] as const, (ranged) =>
	Arr.flatMap(["gt", "le"] as const, (comparison) =>
		Arr.map(["shifted", "written"] as const, (prior): Shape => ({ ranged, comparison, prior }))
	)
)

export const shapeGen: Gen<Shape> = (s) =>
	s.draw(element(nonEmpty(shapes, "the box holds a shape")))

const sKey = Symbol("S")
/** A sitting, the unit's key. */
const S = domain(sKey, "S", int8, (s) => Num.within(s, 0n, 2n ** 62n))

/** A window of a sitting, `n` its number in it, keyed by both, with the number of the one before it, `prior`, and the
 * `a` that one holds, `held`: each a word, so its installed column is its name, which an index's key and a read's
 * conjunct name alike. Its prior generated as n - 1, or written by its writer. */
const shiftedW = relation.generated(
	"W",
	{ a: natural, held: natural, n: natural, s: S },
	["s", "n"],
	(r) => ({ prior: generated(int8, Type.cast(Num.sub(Type.base(r.n), 1n), int8)) })
)
const writtenW = relation("W", { a: natural, held: natural, n: natural, prior: int8, s: S }, [
	"s",
	"n"
])

/** `shape`'s schema: W mutable in the unit of its sitting, each row its selection admits naming the row of its sitting
 * at its `prior` and `held`, a containment its writes' probes judge (ISEE-PARTS, "Windows in turn"); W's prior generated
 * or written, each W a relation of its own type, so each schema is stated once per W. */
const schemaOf = (shape: Shape) =>
	shape.prior === "shifted"
		? schema(
				"probe_ranges",
				[shiftedW],
				[
					unit("U", { s: S }, "keyed"),
					mutable(shiftedW),
					contained(
						on(
							select(shiftedW, (w) => {
								switch (shape.ranged) {
									case "n":
										return shape.comparison === "gt" ? Logic.gt(w.n, 0n) : Logic.le(w.n, 100n)
									case "a":
										return shape.comparison === "gt" ? Logic.gt(w.a, 0n) : Logic.le(w.a, 100n)
									case "prior":
										return shape.comparison === "gt"
											? Logic.gt(w.prior, 0n)
											: Logic.le(w.prior, 100n)
								}
							}),
							"s",
							"prior",
							"held"
						),
						on(shiftedW, "s", "n", "a")
					)
				]
			)
		: schema(
				"probe_ranges",
				[writtenW],
				[
					unit("U", { s: S }, "keyed"),
					mutable(writtenW),
					contained(
						on(
							select(writtenW, (w) => {
								switch (shape.ranged) {
									case "n":
										return shape.comparison === "gt" ? Logic.gt(w.n, 0n) : Logic.le(w.n, 100n)
									case "a":
										return shape.comparison === "gt" ? Logic.gt(w.a, 0n) : Logic.le(w.a, 100n)
									case "prior":
										return shape.comparison === "gt"
											? Logic.gt(w.prior, 0n)
											: Logic.le(w.prior, 100n)
								}
							}),
							"s",
							"prior",
							"held"
						),
						on(writtenW, "s", "n", "a")
					)
				]
			)

/**
 * A read of W in a probe's routine: the routine, its read's alias, the columns it binds by equality and those it
 * compares with no equality besides, by their installed names, and the index its routine's advice reads it through, by
 * its keys' columns in order and whether it is unique; none where the advice reads it through none. `joined`, how the
 * advice joins the level it stands in to the rows before it, by a nested loop plain, materialized or memoized; none
 * where no nested loop joins it.
 */
interface ProbeRead {
	readonly routine: string
	readonly alias: string
	readonly equal: ReadonlyArray<string>
	readonly ranged: ReadonlyArray<string>
	readonly index:
		| { readonly name: string; readonly keys: ReadonlyArray<string>; readonly unique: boolean }
		| undefined
	readonly joined: NestedLoop | undefined
}

/** A read of W, its alias the group. */
const readOfW = regex('FROM "probe_ranges"\\."w" AS "(r\\d+)"', "g")

/** A comparison of a column of a read with a value, `"<alias>"."<column>" <op> `, as sql/print.ts prints a conjunct. */
const comparisonOf = regex('"(r\\d+)"\\."([a-z_]+)" (=|<=|>=|<|>) ', "g")

/** An item of advice reading an alias through an index, `INDEX_SCAN(<alias>@<level> <schema>.<index>)` or an index-only
 * one, as sql/advice.ts prints it. */
const indexItem = regex("INDEX(?:_ONLY)?_SCAN\\((r\\d+)@([^ ()]+) [a-z_]+\\.([a-z0-9_]+)\\)", "g")

/** How a nested loop joins its inner side, as pg_plan_advice names it: plain, materialized or memoized. */
const nestedLoops = ["PLAIN", "MATERIALIZE", "MEMOIZE"] as const

type NestedLoop = (typeof nestedLoops)[number]

/** An item of advice joining an alias by a nested loop, `NESTED_LOOP_<method>(<alias>@<level>)`, as sql/advice.ts
 * prints it. */
const nestedLoopItem = regex("NESTED_LOOP_(PLAIN|MATERIALIZE|MEMOIZE)\\((r\\d+)@[^ ()]+\\)", "g")

/** `shape`'s installation: every read of W in a probe's routine it creates, and the keys of each index it creates on W
 * beside W's key, each by its columns in order. */
export const probeReadsOf = (
	shape: Shape
): {
	readonly reads: ReadonlyArray<ProbeRead>
	readonly created: ReadonlyArray<ReadonlyArray<string>>
} => {
	const owned = owning(schemaOf(shape))
	const installation = succeeded(
		fixtureInstallation(owned, installOptions(owned, testKey, "pinned"))
	)
	const created = Arr.map(
		Arr.filter(installation.indexes, (x) => x.relation === "W" && x.index.kind === "created"),
		(x) => Arr.map(x.keys, (k) => keyTermText(k.column))
	)
	const reads = Arr.flatMap(installation.statements, (s) => {
		if (
			s.kind !== "createFunction" ||
			s.security !== "DEFINER" ||
			!Str.startsWith("probe_")(s.name.name)
		) {
			return []
		}
		const text = printStatement(s)
		const conjuncts = Arr.map(Arr.fromIterable(Str.matchAll(comparisonOf)(text)), (m) => ({
			alias: defined(m[1], "a conjunct's alias"),
			column: defined(m[2], "a conjunct's column"),
			op: defined(m[3], "a conjunct's operator")
		}))
		const advised = Arr.map(
			Arr.fromIterable(Str.matchAll(indexItem)(pinnedAdvice(s.advice))),
			(m) => ({
				alias: defined(m[1], "an advised alias"),
				level: defined(m[2], "an advised alias's level"),
				name: defined(m[3], "an advised index")
			})
		)
		const joins = new Map(
			Arr.flatMap(Arr.fromIterable(Str.matchAll(nestedLoopItem)(pinnedAdvice(s.advice))), (m) =>
				Arr.map(
					Arr.filter(nestedLoops, (n) => n === m[1]),
					(n): [string, NestedLoop] => [defined(m[2], "a joined alias"), n]
				)
			)
		)
		return Arr.map(Arr.fromIterable(Str.matchAll(readOfW)(text)), (m): ProbeRead => {
			const alias = defined(m[1], "a read's alias")
			const own = Arr.filter(conjuncts, (c) => c.alias === alias)
			const equal = Arr.dedupe(
				Arr.map(
					Arr.filter(own, (c) => c.op === "="),
					(c) => c.column
				)
			)
			const ranged = Arr.dedupe(
				Arr.filter(
					Arr.map(
						Arr.filter(own, (c) => c.op !== "="),
						(c) => c.column
					),
					(column) => !Arr.contains(equal, column)
				)
			)
			const read = Arr.findFirst(advised, (a) => a.alias === alias)
			const name = Option.map(read, (a) => a.name)
			const index = Option.flatMap(name, (n) =>
				Arr.findFirst(installation.indexes, (x) => x.index.name === n)
			)
			return {
				routine: s.name.name,
				alias,
				equal,
				ranged,
				index: index.pipe(
					Option.map((x) => ({
						name: x.index.name,
						keys: Arr.map(x.keys, (k) => keyTermText(k.column)),
						unique: x.unique
					})),
					Option.getOrUndefined
				),
				joined: read.pipe(
					Option.flatMapNullishOr((a) => joins.get(a.level)),
					Option.getOrUndefined
				)
			}
		})
	})
	return { reads, created }
}

/** Whether two lists of columns hold one set of columns, whatever their order. */
const sameSet = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean =>
	a.length === b.length && Arr.every(a, (c) => Arr.contains(b, c))

/**
 * Whether `read`'s index reaches its rows in one descent: a unique index all of whose keys it binds, which finds at most
 * one row; or one whose leading columns are exactly those it binds by equality, in any order, and then the one it
 * compares, so its scan reads the rows its comparison admits there and no other.
 */
export const oneDescent = (read: ProbeRead): boolean => {
	const index = read.index
	if (index === undefined) {
		return false
	}
	return (
		(index.unique && Arr.every(index.keys, (k) => Arr.contains(read.equal, k))) ||
		(sameSet(Arr.take(index.keys, read.equal.length), read.equal) &&
			Arr.every(read.ranged, (column, at) => index.keys[read.equal.length + at] === column))
	)
}
