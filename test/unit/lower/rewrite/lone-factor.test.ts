/**
 * R02.loneFactor (lower/optimize/existence/index.ts loneFactorPass): an occurrence of a region sharing no variable,
 * equality, correlation or condition with the rest of it, whose bound and constant columns hold no physical key of its
 * source and leave a column of it unread, is read apart at the columns it binds: an occurrence of a region of its own
 * over its source at those columns, its constants with it, whose repeats the region observes, so dedup placement reads
 * that region DISTINCT (analysis/physical/consumers.ts loneFactors) and the region's product holds each of its values
 * once, where it held each repeat beside every row of the rest. One holding its source's key, binding its every column,
 * sharing a variable with the rest or joined to it by a condition stays as it was. A call of the region's variables
 * (r.splitLast of the list an occurrence binds) is no lone factor, whether it binds both its columns or one: it is
 * evaluated once per row of what it reads, so the rewrite reads neither it nor the occurrence whose variable it reads
 * apart, dedup placement reads it as the region reads it, not DISTINCT, and no region observes the repeats of either.
 * Nor is an occurrence holding a constant that reads a column (Listed at the key of the outer row a sub-read is bound
 * at), though it binds its source's every other column: no region observes its repeats. Every read delivers what its
 * checked query delivers, by the reference evaluator, on every database of the candidate facts.
 *
 * Oracle: the rule's statement as a checker over an exhaustive space (a specification): the certificate exactly where
 * the factor is lone, and there its region's bindings, constants and realization, and none beside a call of the
 * region's variables, which is realized other than DISTINCT; no occurrence's repeats observed beside a call of its
 * variable or where it holds a constant reading a column; the reference evaluator's delivery (a second
 * implementation).
 *
 * Features: a factor at one column, at two, at a column beside a literal, at a column beside its key a literal holds,
 * at its key, at every column; apart from the rest, tested by a condition of its own, sharing a variable with the rest,
 * joined to it by a condition; under a projection, a projection of the rest alone, a first row; a call of a region's
 * variable at both its columns or one, beside its source read whole or at the call's argument alone, under a
 * projection and a first row; an occurrence at the key of the outer row a sub-read is bound at, under a projection and
 * a first row.
 */

import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
import { type ConsumerEdge, consumerIn } from "#compiler/analysis/physical/consumers.ts"
import { columnReads, type TypedLiteral } from "#compiler/ir/expr.ts"
import { int4 } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"
import { argumentsOf } from "#test/support/list.ts"
import { heading } from "#test/support/unit/ir/fixture.ts"
import { type RelationSpec, T } from "#test/support/unit/lower/conservative/fixtures.ts"
import {
	deliversAlikeOn,
	factSubsets,
	nodesOf,
	rulesOf
} from "#test/support/unit/lower/rewrite/support.ts"

const Rest = relation("Rest", { a: int4, b: int4, c: int4, f: int4 }, ["a"])
const Factor = relation("Factor", { a: int4, c: int4, e: int4, f: int4 }, ["c"])
const Lone = schema("Lone", [Rest, Factor], [])
const Listed = relation("Listed", { id: int4, list: str.regex("^.*$", "su"), n: int4 }, ["id"])
const Called = schema("Called", [Rest, Listed], [])

/** Rest as the reference evaluator reads it. */
const restRelation: RelationSpec = {
	name: "Rest",
	heading: heading(["a", T.int4], ["b", T.int4], ["c", T.int4], ["f", T.int4]),
	primaryKey: ["a"]
}

/** Rest and Factor as the reference evaluator reads them. */
const relations: ReadonlyArray<RelationSpec> = [
	restRelation,
	{
		name: "Factor",
		heading: heading(["a", T.int4], ["c", T.int4], ["e", T.int4], ["f", T.int4]),
		primaryKey: ["c"]
	}
]

/** Rest and Listed as the reference evaluator reads them. */
const calledRelations: ReadonlyArray<RelationSpec> = [
	restRelation,
	{
		name: "Listed",
		heading: heading(["id", T.int4], ["list", T.text], ["n", T.int4]),
		primaryKey: ["id"]
	}
]

/** An int4 literal. */
const i4 = (n: number): TypedLiteral => ({ kind: "int", value: BigInt(n) })

/** A text literal. */
const text = (s: string): TypedLiteral => ({ kind: "text", value: s })

/**
 * Every database of two Rest rows and three Factor rows: two agreeing at e, so a read of e alone repeats it, one of
 * them and the third at f = 8, so a literal f = 7 drops a value of e; Rest's c at Factor's values of e, its b above
 * one.
 */
const databases = factSubsets({
	Rest: [
		[i4(1), i4(5), i4(5), i4(7)],
		[i4(2), i4(6), i4(6), i4(8)]
	],
	Factor: [
		[i4(1), i4(1), i4(5), i4(7)],
		[i4(1), i4(2), i4(5), i4(8)],
		[i4(2), i4(3), i4(6), i4(8)]
	]
})

/**
 * Every database of the two Rest rows and three Listed rows: two of one list holding commas, so a read of its split
 * repeats it, and one holding none, which splits to nothing.
 */
const calledDatabases = factSubsets({
	Rest: [
		[i4(1), i4(5), i4(5), i4(7)],
		[i4(2), i4(6), i4(6), i4(8)]
	],
	Listed: [
		[i4(1), text("a,b,c"), i4(1)],
		[i4(2), text("a,b,c"), i4(2)],
		[i4(3), text("abc"), i4(3)]
	]
})

const factors = [
	"at one column",
	"at two columns",
	"at a column beside a literal",
	"at a column beside its key, a literal",
	"at its key",
	"at every column"
] as const

/** What the Factor occurrence binds and holds. */
type FactorShape = (typeof factors)[number]

const placings = [
	"apart from the rest",
	"tested by a condition of its own",
	"sharing a variable with the rest",
	"joined to the rest by a condition"
] as const

/** How the Factor occurrence stands to Rest's. */
type Placing = (typeof placings)[number]

const readers = ["a projection", "a projection of the rest alone", "a first row"] as const

/** What reads the region. */
type Reader = (typeof readers)[number]

interface Shape {
	readonly factor: FactorShape
	readonly placing: Placing
	readonly reader: Reader
}

type Situation = `a factor ${FactorShape}` | Placing | `under ${Reader}`

/**
 * The columns a factor binds, each to a variable of its own the reader reads, and those it holds at a literal; and
 * whether that leaves its source's key unheld and a column unread, so a factor apart from the rest is lone.
 */
const boundOf = (
	factor: FactorShape
): {
	readonly read: Arr.NonEmptyReadonlyArray<string>
	readonly literals: ReadonlyArray<readonly [string, number]>
	readonly repeats: boolean
} => {
	switch (factor) {
		case "at one column":
			return { read: ["e"], literals: [], repeats: true }
		case "at two columns":
			return { read: ["e", "f"], literals: [], repeats: true }
		case "at a column beside a literal":
			return { read: ["e"], literals: [["f", 7]], repeats: true }
		case "at a column beside its key, a literal":
			return { read: ["e"], literals: [["c", 1]], repeats: false }
		case "at its key":
			return { read: ["c", "e"], literals: [], repeats: false }
		case "at every column":
			return { read: ["a", "c", "e", "f"], literals: [], repeats: false }
	}
}

/**
 * Whether the shape's factor is lone and repeats what the region reads of it, so R02.loneFactor reads it apart: one the
 * reader reads nothing of is an existence test (R02) first.
 */
const readsApart = (shape: Shape): boolean =>
	boundOf(shape.factor).repeats &&
	(shape.placing === "apart from the rest" ||
		shape.placing === "tested by a condition of its own") &&
	shape.reader !== "a projection of the rest alone"

/**
 * The shape's read: Rest at a and b beside the factor, under the placing's condition; the reader reads a, b and every
 * variable the factor binds, but a projection of the rest alone, a and b alone; a first row is ordered by every column
 * it delivers.
 */
const readOf = (shape: Shape) => {
	const bound = boundOf(shape.factor)
	const rule = queryOver(Lone).rule((r: RuleValue) => {
		const rest = varsOver(Rest, "rest")
		const factor = varsOver(Factor, "factor")
		const matched = r
			.match(
				Rest,
				shape.placing === "sharing a variable with the rest"
					? { a: rest["a"], b: rest["b"], c: factor["e"] }
					: { a: rest["a"], b: rest["b"] }
			)
			.match(Factor, {
				...Rec.fromEntries(Arr.map(bound.read, (column) => [column, factor[column]] as const)),
				...Rec.fromEntries(bound.literals)
			})
		const conditioned =
			shape.placing === "tested by a condition of its own"
				? matched.where(r.lt(factor["e"], 6))
				: shape.placing === "joined to the rest by a condition"
					? matched.where(r.lt(factor["e"], rest["b"]))
					: matched
		return shape.reader === "a projection of the rest alone"
			? conditioned.find({ ra: rest["a"], rb: rest["b"] })
			: conditioned.find({
					ra: rest["a"],
					rb: rest["b"],
					...Rec.fromEntries(
						Arr.map(bound.read, (column) => [`x${column}`, factor[column]] as const)
					)
				})
	})
	return shape.reader === "a first row"
		? rule
				.orderBy(
					...argumentsOf(
						Arr.appendAll(
							[["ra", "asc"] as const, ["rb", "asc"] as const],
							Arr.map(bound.read, (column) => [`x${column}`, "asc"] as const)
						)
					)
				)
				.take(1)
		: rule
}

/**
 * A lone factor that repeats what the region reads of it is read apart, as a region of its own over its source at its
 * bound columns, read DISTINCT; any other stays as it was; every read delivers what its checked query does.
 */
export const aLoneFactorIsReadApartAtItsBoundColumnsAsARegionOfItsOwnReadDistinct =
	property.exhaust(
		finite((s): Shape => ({
			factor: s.draw(element(factors)),
			placing: s.draw(element(placings)),
			reader: s.draw(element(readers))
		})),
		{
			needs: {},
			situations: [
				"a factor at one column",
				"a factor at two columns",
				"a factor at a column beside a literal",
				"a factor at a column beside its key, a literal",
				"a factor at its key",
				"a factor at every column",
				"apart from the rest",
				"tested by a condition of its own",
				"sharing a variable with the rest",
				"joined to the rest by a condition",
				"under a projection",
				"under a projection of the rest alone",
				"under a first row"
			] satisfies ReadonlyArray<Reached<Situation>>,
			check: (_, c: Case<Situation>) => (shape) =>
				Effect.sync(() => {
					c.note(`a factor ${shape.factor}`)
					c.note(shape.placing)
					c.note(`under ${shape.reader}`)
					const template = succeeded(
						compileTemplate(readOf(shape), Lone, testCompile),
						"the read compiles"
					)
					const program = template.programs.optimized
					const apart = readsApart(shape)
					assert.equal(
						Arr.contains(rulesOf(program.certificates), "R02.loneFactor"),
						apart,
						apart ? "the lone factor is read apart" : "the factor stays as it was"
					)
					if (apart) {
						const bound = boundOf(shape.factor)
						const regions = nodesOf(program.query.dag, "MatchRegion")
						const read = new Set(
							Arr.flatMap(regions, (region) => Arr.map(region.occurrences, (o) => o.source.id))
						)
						const [right, ...others] = nonEmpty(
							Arr.filter(
								regions,
								(region) =>
									read.has(region.id) &&
									region.occurrences.length === 1 &&
									Arr.every(
										region.occurrences,
										(o) => o.source.kind === "Base" && o.source.relation === "Factor"
									)
							),
							"a region of its own over Factor read by the region"
						)
						assert.equal(others.length, 0, "one region of the factor's own")
						assertThat(
							Arr.flatMap(right.occurrences, (o) => Arr.map(o.bindings, (b) => b.column)),
							setOf<string>(bound.read),
							"its occurrence binds the columns the factor bound"
						)
						assertThat(
							Arr.flatMap(right.occurrences, (o) => Arr.map(o.constants, (k) => k.column)),
							setOf(Arr.map(bound.literals, ([column]) => column)),
							"and holds the factor's literals"
						)
						assert.equal(
							program.plan.realization[right.id],
							"distinct",
							"dedup placement reads the factor's region DISTINCT"
						)
					}
					deliversAlikeOn(databases, relations, [], template.programs.checked, program.query)
				}),
			oracle: {
				kind: "specification",
				name: "R02.loneFactor exactly where the factor is lone and holds no key of its source, its region one occurrence over the source at the factor's bound columns and literals, realized DISTINCT; the reference's delivery on every database"
			},
			box: "Rest at a and b beside each Factor occurrence (at one column, two, a column beside a literal, a column beside its key a literal holds, its key, every column), apart, tested by a condition of its own, sharing a variable with Rest or joined to it by a condition, under a projection, a projection of Rest alone and a first row",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/optimize/demand/phases.ts",
					original: "\tloneFactorPass,\n",
					replacement: "\tsimplifyPass,\n",
					why: "The lone-factor pass is not run: no lone factor is read apart, the certificate is missing where the factor is lone, and the property fails."
				},
				{
					file: "packages/engine/src/analysis/physical/consumers.ts",
					original:
						'\t\t\t\tlone.has(o) || node.occurrences.slice(at + 1).some((later) => later.source.kind === "Step")\n',
					replacement:
						'\t\t\t\tnode.occurrences.slice(at + 1).some((later) => later.source.kind === "Step")\n',
					why: "The region passes its lone factor's repeats on: dedup placement does not read the factor's region DISTINCT, and the property fails."
				},
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original:
						"\t\t\to.bindings.every((b) => !tied.has(b.var.id) && bound.get(b.var.id) === 1) &&\n",
					replacement: "\t\t\to.bindings.every((b) => !tied.has(b.var.id)) &&\n",
					why: "A factor sharing a variable with the rest counts as lone: it is read apart, a certificate where none is due, and the property fails."
				},
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original: "\t\t\t!above.some(({ below, conditions }) =>\n",
					replacement: "\t\t\t!above.some(({ below, conditions }) => below === undefined &&\n",
					why: "A condition joining the factor to the rest is not weighed: the joined factor is read apart, a certificate where none is due, and the property fails."
				},
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original: "\t\t\t\t\t\t\t!keyedRead(\n",
					replacement: "\t\t\t\t\t\t\ttrue || !keyedRead(\n",
					why: "A factor holding its source's key is read apart though it repeats nothing: a certificate where none is due, and the property fails."
				},
				{
					file: "packages/engine/src/lower/optimize/existence/index.ts",
					original:
						"\t\t\t\tbindings: o.bindings.map((b) => ({ column: b.column, var: witnessOf(b.var) })),\n\t\t\t\tconstants: o.constants\n",
					replacement:
						"\t\t\t\tbindings: o.bindings.map((b) => ({ column: b.column, var: witnessOf(b.var) })),\n\t\t\t\tconstants: []\n",
					why: "The factor's region drops its literals: its occurrence holds none, and the read delivers a value of e that only a row at f = 8 holds, so the property fails at the literals and, without that check, on the reference's delivery."
				}
			]
		}
	)

const listings = ["Listed read whole", "Listed read at its list alone"] as const

/** What the Listed occurrence binds: its every column, or the list the split reads alone. */
type Listing = (typeof listings)[number]

const splits = ["at both its columns", "at the text after alone"] as const

/** What the split's occurrence binds of its call. */
type Split = (typeof splits)[number]

const callReaders = ["a projection", "a first row"] as const

/** What reads the region of the split. */
type CallReader = (typeof callReaders)[number]

interface CallShape {
	readonly listing: Listing
	readonly split: Split
	readonly reader: CallReader
}

type CallSituation = Listing | `the split ${Split}` | `under ${CallReader}`

/**
 * The call shape's read: Rest at a and b beside Listed, whole or at its list alone, and the split of that list at its
 * last comma, at both its columns or at the text after alone; the reader reads every variable the region binds, so
 * Listed's whole read outlives the heading's pruning, and a first row is ordered by every column it delivers.
 */
const calledReadOf = (shape: CallShape) => {
	const whole = shape.listing === "Listed read whole"
	const both = shape.split === "at both its columns"
	const rule = queryOver(Called).rule((r: RuleValue) => {
		const rest = varsOver(Rest, "rest")
		const row = varsOver(Listed, "row")
		const split = r.splitLast(row["list"], ",")
		const parts = varsOver(split, "split")
		return r
			.match(Rest, { a: rest["a"], b: rest["b"] })
			.match(
				Listed,
				whole ? { id: row["id"], list: row["list"], n: row["n"] } : { list: row["list"] }
			)
			.match(
				split,
				both ? { before: parts["before"], after: parts["after"] } : { after: parts["after"] }
			)
			.find({
				ra: rest["a"],
				rb: rest["b"],
				...(whole ? { xid: row["id"], xn: row["n"] } : {}),
				...(both ? { before: parts["before"] } : {}),
				after: parts["after"]
			})
	})
	const delivered = Arr.appendAll(
		Arr.appendAll(["ra", "rb"], whole ? ["xid", "xn"] : []),
		both ? ["before", "after"] : ["after"]
	)
	return shape.reader === "a first row"
		? rule.orderBy(...argumentsOf(Arr.map(delivered, (column) => [column, "asc"] as const))).take(1)
		: rule
}

/** The sources of the occurrences whose repeats their regions observe (consumers.ts loneFactors), by id. */
const observedOccurrences = (edges: ReadonlyArray<ConsumerEdge>): ReadonlyArray<string> =>
	Arr.map(
		Arr.filter(
			edges,
			(e) => consumerIn(e.consumer, "occurrence") !== undefined && e.sensitivity === "observes"
		),
		(e) => e.input.id
	)

/**
 * A call of the region's variables is no lone factor, at both its columns or at one: it is evaluated once per row of
 * what it reads, so nothing is read apart and dedup placement reads the call as the region reads it, not DISTINCT, and
 * no region observes the repeats of the call or of Listed, whose list it reads; every read delivers what its checked
 * query does.
 */
export const aCallOfTheRegionsVariablesIsNoLoneFactorAndNothingReadsItDistinct = property.exhaust(
	finite((s): CallShape => ({
		listing: s.draw(element(listings)),
		split: s.draw(element(splits)),
		reader: s.draw(element(callReaders))
	})),
	{
		needs: {},
		situations: [
			"Listed read whole",
			"Listed read at its list alone",
			"the split at both its columns",
			"the split at the text after alone",
			"under a projection",
			"under a first row"
		] satisfies ReadonlyArray<Reached<CallSituation>>,
		check: (_, c: Case<CallSituation>) => (shape) =>
			Effect.sync(() => {
				c.note(shape.listing)
				c.note(`the split ${shape.split}`)
				c.note(`under ${shape.reader}`)
				const template = succeeded(
					compileTemplate(calledReadOf(shape), Called, testCompile),
					"the read compiles"
				)
				const program = template.programs.optimized
				assert.equal(
					Arr.contains(rulesOf(program.certificates), "R02.loneFactor"),
					false,
					"no occurrence is read apart"
				)
				const [call, ...others] = nonEmpty(nodesOf(program.query.dag, "Call"), "the split's call")
				assert.equal(others.length, 0, "one call")
				assert.notEqual(
					program.plan.realization[call.id],
					"distinct",
					"dedup placement reads the call as the region reads it, not DISTINCT"
				)
				assertThat(
					observedOccurrences(program.plan.analysis.edges),
					setOf<string>([]),
					"no region observes an occurrence's repeats: neither the call nor Listed is a lone factor"
				)
				deliversAlikeOn(
					calledDatabases,
					calledRelations,
					[],
					template.programs.checked,
					program.query
				)
			}),
		oracle: {
			kind: "specification",
			name: "no R02.loneFactor, the split's call realized other than DISTINCT whatever its occurrence binds, and no occurrence's repeats observed; the reference's delivery on every database"
		},
		box: "Rest at a and b beside Listed, read whole or at its list alone, and the split of that list at its last comma, at both its columns or at the text after alone, under a projection and a first row",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/physical/consumers.ts",
				original: "\t\t\touterReads(o.source).length === 0\n",
				replacement: "\t\t\ttrue\n",
				why: "A call of the region's variables binding both its columns counts as a lone factor: dedup placement reads it DISTINCT inside each of its evaluations, and the property fails."
			},
			{
				file: "packages/engine/src/analysis/physical/consumers.ts",
				original:
					"\treturn new Set(shaped.filter((o) => !o.bindings.some((b) => read.has(b.var.name))))\n",
				replacement: "\treturn new Set(shaped)\n",
				why: "An occurrence whose variable the call reads counts as a lone factor: Listed read whole has its repeats observed, and the property fails."
			},
			{
				file: "packages/engine/src/lower/optimize/existence/index.ts",
				original:
					"\t\t(o) => !o.bindings.some((b) => read.has(b.var.name)) && !DagEditor.correlated(o.source)\n",
				replacement: "\t\t(o) => !DagEditor.correlated(o.source)\n",
				why: "An occurrence whose variable the call reads counts as lone: Listed at its list alone is read apart, a certificate where none is due, and the property fails."
			},
			{
				file: "packages/engine/src/lower/optimize/existence/index.ts",
				original:
					"\t\t(o) => !o.bindings.some((b) => read.has(b.var.name)) && !DagEditor.correlated(o.source)\n",
				replacement: "\t\t(o) => !o.bindings.some((b) => read.has(b.var.name))\n",
				why: "A call of the region's variables counts as lone: the split at the text after alone is read apart, a certificate where none is due, and the property fails."
			}
		]
	}
)

/**
 * Listed at the key `p` the read is bound at, at its list and n, beside Rest at a, its every column bound or held: the
 * sub-read a region binds at its row's key.
 */
const listedAt = queryOver(Called).rule((r: RuleValue) => {
	const row = varsOver(Listed, "row")
	const other = varsOver(Rest, "other")
	return r
		.match(Listed, { id: r.param("p", Listed.fields.id), list: row["list"], n: row["n"] })
		.match(Rest, { a: other["a"] })
		.find({ list: row["list"], n: row["n"], oa: other["a"] })
})

/**
 * Rest at a, and listedAt bound at that a: the sub-read's region holds Listed's id as a constant reading the outer
 * row's column; a first row is ordered by every column it delivers.
 */
const heldReadOf = (reader: CallReader) => {
	const rule = queryOver(Called).rule((r: RuleValue) => {
		const rest = varsOver(Rest, "rest")
		const bound = listedAt.bind({ p: rest["a"] })
		const sub = varsOver(bound, "sub")
		return r
			.match(Rest, { a: rest["a"] })
			.match(bound, { list: sub["list"], n: sub["n"], oa: sub["oa"] })
			.find({ ra: rest["a"], list: sub["list"], n: sub["n"], oa: sub["oa"] })
	})
	return reader === "a first row"
		? rule
				.orderBy(
					...argumentsOf(Arr.map(["ra", "list", "n", "oa"], (column) => [column, "asc"] as const))
				)
				.take(1)
		: rule
}

/**
 * An occurrence holding a constant that reads a column is no lone factor, though it binds its source's every other
 * column and shares no variable with the rest: Listed at the key of the outer row a sub-read is bound at is evaluated
 * once per row of what its constant reads, so no region observes its repeats; every read delivers what its checked
 * query does.
 */
export const aConstantReadingAColumnIsNoLoneFactor = property.exhaust(
	finite((s): CallReader => s.draw(element(callReaders))),
	{
		needs: {},
		situations: ["under a projection", "under a first row"] satisfies ReadonlyArray<
			Reached<`under ${CallReader}`>
		>,
		check: (_, c: Case<`under ${CallReader}`>) => (reader) =>
			Effect.sync(() => {
				c.note(`under ${reader}`)
				const template = succeeded(
					compileTemplate(heldReadOf(reader), Called, testCompile),
					"the read compiles"
				)
				const program = template.programs.optimized
				assert.ok(
					Arr.some(nodesOf(program.query.dag, "MatchRegion"), (region) =>
						Arr.some(
							region.occurrences,
							(o) =>
								o.source.kind === "Base" &&
								o.source.relation === "Listed" &&
								columnReads(Arr.map(o.constants, (k) => k.expr)).length > 0
						)
					),
					"a region holds Listed's id as a constant reading a column"
				)
				assertThat(
					observedOccurrences(program.plan.analysis.edges),
					setOf<string>([]),
					"no region observes an occurrence's repeats: Listed is no lone factor"
				)
				deliversAlikeOn(
					calledDatabases,
					calledRelations,
					[],
					template.programs.checked,
					program.query
				)
			}),
		oracle: {
			kind: "specification",
			name: "no occurrence's repeats observed where Listed holds a constant reading a column; the reference's delivery on every database"
		},
		box: "Rest at a, and Listed at the key that a binds, at its list and n, beside Rest at a, under a projection and a first row",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/physical/consumers.ts",
				original: "\t\t\tcolumnReads(o.constants.map((c) => c.expr)).length === 0 &&\n",
				replacement: "\t\t\ttrue &&\n",
				why: "An occurrence holding a constant that reads a column counts as a lone factor: Listed at the outer row's key has its repeats observed, and the property fails."
			}
		]
	}
)
