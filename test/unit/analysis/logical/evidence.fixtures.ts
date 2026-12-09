import { admittedIdentifier } from "#compiler/core/identity.ts"
/** What the properties of evidence.test.ts read: the proving shapes, the contexts a case is read under, and the harnesses each property is one call of. */

import { assert, defined } from "@bjornpagen/testing/assert"
import {
	array,
	boolean,
	constant,
	element,
	followed,
	type Gen,
	map,
	type Steered,
	steered,
	steeredAtList
} from "@bjornpagen/testing/gen"
import {
	type Case,
	type Kept,
	type Kill,
	type Property,
	property
} from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { type FieldName, statedFieldName } from "#compiler/core/field-name.ts"
import { makeIdSupply } from "#compiler/core/ids.ts"
import { DagBuilder } from "#compiler/ir/builder.ts"
import { floatLiteral } from "#compiler/ir/carriers.ts"
import { assembledDag, edgeValues, relNode, topoOrder, unchangedEdges } from "#compiler/ir/dag.ts"
import type { EvidenceContext, TemplateContext } from "#compiler/ir/evidence.ts"
import { type ScalarExpr, storedColumn, type TypedLiteral } from "#compiler/ir/expr.ts"
import { Fold } from "#compiler/ir/fold.ts"
import {
	conservativeMeta,
	type Heading,
	type HeadingColumn,
	headingOrder,
	inputsOf,
	mapRoots,
	metaSpecOf,
	type RelNode,
	type ValidDag,
	type VarDecl
} from "#compiler/ir/rel.ts"
import { typeLabel } from "#compiler/ir/scalar.ts"
import {
	analyzeLogical,
	everyNode,
	keptNodes,
	type LogicalAnalysis,
	type LogicalEnv,
	SharedAnalyses,
	withLogicalMeta
} from "#compiler/logical/annotate.ts"
import type { ContainmentFact } from "#compiler/logical/attach.ts"
import { fixedColumns, type Props } from "#compiler/logical/props.ts"
import { succeeded } from "#test/support/assert.ts"
import { toTable } from "#test/support/dag.ts"
import { ownedFixture } from "#test/support/evidence.ts"
import { asc, Ir, SchemaModel } from "#test/support/fixtures/ir/build.ts"
import { validateDag } from "#test/support/oracle/dag-validate.ts"
import {
	defaultGenConfig,
	type GenConfig,
	type QueryCase,
	type QueryCaseSketch,
	queryCaseSketchGen,
	resolveQueryCase
} from "#test/support/oracle/gen/case.ts"
import {
	boolType,
	canonicallySpelled,
	literalRowKey,
	scalarOfSpec
} from "#test/support/oracle/gen/domain.ts"
import {
	canonicalFacts,
	type GenFacts,
	rowValues,
	type StoredRow
} from "#test/support/oracle/gen/facts.ts"
import { compareOpId, notOp } from "#test/support/oracle/gen/ops.ts"
import { printQueryCase } from "#test/support/oracle/gen/print.ts"
import {
	closedHeading,
	type GenContainment,
	type GenRelation,
	type GenSchema,
	keyIndices,
	relationHeading,
	relationNamed,
	rangeCoverage,
	schemaDesc,
	schemaName
} from "#test/support/oracle/gen/schema.ts"
import { nonEmptyList } from "#test/support/oracle/pick.ts"
import { unobserved } from "#test/support/oracle/reference/evaluate.ts"
import { noFunctions } from "#test/support/oracle/reference/functions.ts"
import { pickFrom, pickGen } from "#test/support/pick.ts"
import {
	fixedNamesUnscoped,
	kernelRefusesCorruptions,
	type LogicalFeature,
	logicalUnsound
} from "#test/unit/analysis/logical/support.ts"

const both = [false, true] as const

/**
 * Shapes the generated queries do not reach, over a generated case's schema and facts: along each declared
 * containment, the target relation's plain scan attached by its key to a parent that reads the source's fields from one
 * fact of it, the attachment the containment proof types bare, or from one fact of another relation with fields of the
 * same names and types, which the containment says nothing about; and a filter directly over each closed relation,
 * which may drop the one fact it has. Along a range coverage (a PERIOD foreign key into a range key), a variant narrows
 * every source fact's range to its first point where it has another (narrowedFacts): the target fact still covers it,
 * and none has its range, so its parent has no child. Each pick chooses among a shape's variants; the case's own query
 * is replaced, and kept when its schema offers neither shape.
 */
const provingCase = (c: QueryCase, picks: ReadonlyArray<number>): QueryCase => {
	const b = new DagBuilder(makeIdSupply())
	const pick = (i: number) => picks[i % picks.length] ?? 0
	const column = (node: RelNode, h: HeadingColumn): ScalarExpr =>
		b.expr(storedColumn(node.id, h.name, h.type))
	/** A plain scan: one occurrence binding every column, every column kept or projected onto the named ones. */
	type Kept =
		| { readonly kind: "every column" }
		| { readonly kind: "only"; readonly columns: ReadonlyArray<string> }
	const scan = (relation: GenRelation, keep: Kept): RelNode => {
		const heading = relationHeading(relation)
		const base = b.node({
			kind: "Base",
			relation: relation.name,
			occurrence: b.ids.occurrence(),
			primaryKey: nonEmptyList(relation.primaryKey, "a primary key"),
			keys: Arr.map(relation.keys, (k) => nonEmptyList(k, "a candidate key")),
			relationKind: "relation",
			generated: [],
			digests: [],
			unit: [],
			determined: [],
			heading,
			loc: undefined,
			meta: conservativeMeta
		})
		const vars = Arr.map(heading, (h): VarDecl => ({ id: b.ids.var(), name: h.name, type: h.type }))
		const regionHeading: Heading = Arr.map(vars, (v) => ({ name: v.name, type: v.type }))
		const region = b.node({
			kind: "MatchRegion",
			scope: b.ids.scope(),
			vars,
			occurrences: [
				{
					id: b.ids.occurrence(),
					source: base,
					bindings: Arr.map(vars, (v) => ({ column: v.name, var: v })),
					constants: []
				}
			],
			equalities: [],
			correlated: [],
			heading: regionHeading,
			loc: undefined,
			meta: conservativeMeta
		})
		if (keep.kind === "every column") {
			return region
		}
		const out = Arr.filter(regionHeading, (h) => keep.columns.includes(h.name))
		return b.node({
			kind: "ProjectSet",
			input: region,
			out: Arr.map(out, (h) => ({ name: h.name, expr: column(region, h) })),
			heading: Arr.map(out, (h) => ({ name: h.name, type: h.type })),
			loc: undefined,
			meta: conservativeMeta
		})
	}
	const roots: Array<RelNode> = []
	/** Another relation holding the source's fields under their names and types, which no containment may cover. */
	const lookalike = (k: (typeof c.schema.containments)[number]): Option.Option<GenRelation> => {
		const from = relationNamed(c.schema, k.from.relation)
		const typeOf = (r: GenRelation, f: string) =>
			Option.map(
				Arr.findFirst(r.columns, (col) => col.name === f),
				(col) => col.type
			)
		return Arr.findFirst(
			c.schema.relations,
			(r) =>
				r.name !== from.name &&
				Arr.every(k.from.fields, (f) =>
					Option.exists(
						Option.all([typeOf(r, f), typeOf(from, f)]),
						([mine, theirs]) => typeLabel(mine) === typeLabel(theirs)
					)
				)
		)
	}
	/** The range coverages whose source facts the case narrows. */
	const narrowed: Array<GenContainment> = []
	for (const [i, k] of c.schema.containments.entries()) {
		const declared = relationNamed(c.schema, k.from.relation)
		const variant = {
			lookalike: pickFrom([false, false, false, true], pick(4 * i)),
			projectParent: pickFrom(both, pick(4 * i + 1)),
			projectChild: pickFrom(both, pick(4 * i + 2)),
			narrowed: pickFrom(both, pick(4 * i + 3))
		}
		if (variant.narrowed && rangeCoverage(c.schema, k)) {
			narrowed.push(k)
		}
		const from = variant.lookalike ? Option.getOrElse(lookalike(k), () => declared) : declared
		const to = relationNamed(c.schema, k.to.relation)
		const every = { kind: "every column" } as const
		const parent = scan(
			from,
			variant.projectParent ? { kind: "only", columns: k.from.fields } : every
		)
		const child = scan(
			to,
			variant.projectChild
				? { kind: "only", columns: Arr.map(to.columns, (col) => col.name) }
				: every
		)
		roots.push(
			b.node({
				kind: "Attach",
				parent,
				child,
				name: statedFieldName(`contained${i}`),
				correlation: Arr.map(k.from.fields, (f, j) => ({
					parent: f,
					child: defined(k.to.fields[j])
				})),
				judged: "array",
				delivered: "array",
				heading: parent.heading,
				order: headingOrder(child.heading),
				loc: undefined,
				meta: conservativeMeta
			})
		)
	}
	const offset = 4 * c.schema.containments.length
	for (const [i, closed] of c.schema.closed.entries()) {
		const [firstRow, ...restRows] = closed.rows
		if (firstRow === undefined) {
			continue
		}
		const heading = closedHeading(closed)
		const facts = b.node({
			kind: "Closed",
			closed: closed.name,
			rows: closed.rows,
			heading,
			loc: undefined,
			meta: conservativeMeta
		})
		const id = defined(heading[0], "the closed relation's id column")
		const handle = defined(pickFrom([firstRow, ...restRows], pick(offset + 3 * i))[0], "a handle")
		const other = pickFrom(both, pick(offset + 3 * i + 1))
			? column(facts, id)
			: b.expr({
					kind: "literal",
					value: handle,
					args: [],
					type: id.type,
					nonNull: "literal"
				})
		const eq = b.expr({
			kind: "op",
			op: compareOpId(id.type, "eq"),
			args: [column(facts, id), other],
			type: boolType,
			nonNull: "strict",
			volatility: "immutable"
		})
		const pred = pickFrom(both, pick(offset + 3 * i + 2))
			? b.expr({
					kind: "op",
					op: notOp,
					args: [eq],
					type: boolType,
					nonNull: "strict",
					volatility: "immutable"
				})
			: eq
		roots.push(
			b.node({
				kind: "Filter",
				input: facts,
				pred,
				heading,
				loc: undefined,
				meta: conservativeMeta
			})
		)
	}
	if (!Arr.isArrayNonEmpty(roots)) {
		return c
	}
	return {
		...c,
		facts: narrowedFacts(c, narrowed),
		query: { dag: validateDag(b.build(roots)), params: {} }
	}
}

/**
 * The case's facts with every source fact of each range coverage of `narrowed` covering the first point of its range
 * alone, where its range holds another. The target fact it copied still covers it, so the containment holds, and no
 * target fact of its scalar fields has its range: target ranges of one scalar value never overlap.
 */
const narrowedFacts = (c: QueryCase, narrowed: ReadonlyArray<GenContainment>): GenFacts =>
	Arr.reduce(narrowed, c.facts, (facts, k) => {
		const source = relationNamed(c.schema, k.from.relation)
		const [range] = keyIndices(source, k.from.fields.slice(-1))
		const rows = facts[source.name] ?? []
		return {
			...facts,
			[source.name]: Arr.map(rows, (row) =>
				Arr.map(row, (v, i) =>
					i === range && v.literal.kind === "range" && v.literal.end - v.literal.start > 1n
						? canonicallySpelled({
								kind: "range",
								start: v.literal.start,
								end: v.literal.start + 1n
							})
						: v
				)
			)
		}
	})

/**
 * Whether a range coverage holds a source fact that a target fact of its scalar fields covers and none equals on the
 * whole key: the parent reading it along the containment has no child.
 */
const coveredApart = (c: QueryCase, k: GenContainment): boolean => {
	const source = relationNamed(c.schema, k.from.relation)
	const target = relationNamed(c.schema, k.to.relation)
	const scalars = k.from.fields.length - 1
	const keyOf = (r: GenRelation, fields: ReadonlyArray<FieldName>, row: StoredRow) =>
		literalRowKey(rowValues(row), keyIndices(r, fields))
	const targets = c.facts[target.name] ?? []
	const whole = new Set(Arr.map(targets, (t) => keyOf(target, k.to.fields, t)))
	const met = new Set(Arr.map(targets, (t) => keyOf(target, k.to.fields.slice(0, scalars), t)))
	return Arr.some(
		c.facts[source.name] ?? [],
		(f) =>
			met.has(keyOf(source, k.from.fields.slice(0, scalars), f)) &&
			!whole.has(keyOf(source, k.from.fields, f))
	)
}

/**
 * A case under its contexts: the execution context the analysis proves for, each containment's validity context, and,
 * inside a transaction, which containments the in-transaction facts break by losing their target's facts.
 */
interface Contexted {
	readonly c: QueryCase
	readonly execution: TemplateContext
	readonly containments: ReadonlyArray<ContainmentFact>
	readonly orphaned: ReadonlyArray<string>
}

interface ContextSketch {
	readonly transaction: boolean
	/** Per containment: its context and, where the transaction admits breaking it, whether its target loses its facts. */
	readonly containments: ReadonlyArray<{
		readonly context: EvidenceContext
		readonly orphan: boolean
	}>
}

const containmentContexts: readonly [EvidenceContext, EvidenceContext] = [
	"immediate",
	"committedSnapshot"
]

const contextSketchGen: Gen<ContextSketch> = (source) => ({
	transaction: source.draw(boolean),
	containments: source.draw(
		array(
			(containment) => ({
				context: containment.draw(element(containmentContexts)),
				orphan: containment.draw(boolean)
			}),
			{ min: 0, max: 4 }
		)
	)
})

/**
 * The containments a generated schema declares, each a native foreign key, immediate or checked at commit; inside a
 * transaction, the facts may break one checked at commit, whose target then holds none of its facts.
 */
const contexted = (c: QueryCase, s: ContextSketch): Contexted => {
	const execution: TemplateContext = s.transaction ? "transaction" : "snapshot"
	const placed = Arr.map(c.schema.containments, (k, i) => {
		const sketch = s.containments[i]
		const context = sketch === undefined ? "immediate" : sketch.context
		return {
			k,
			context,
			orphan: execution === "transaction" && context !== "immediate" && sketch?.orphan === true
		}
	})
	/**
	 * A target loses its facts only when no immediate containment reads it, since an immediate one holds at every
	 * statement.
	 */
	const kept = new Set(
		Arr.map(
			Arr.filter(placed, (d) => d.context === "immediate"),
			(d) => d.k.to.relation
		)
	)
	const orphaned = [
		...new Set(
			Arr.map(
				Arr.filter(placed, (d) => d.orphan && !kept.has(d.k.to.relation)),
				(d) => d.k.to.relation
			)
		)
	]
	const facts = {
		...c.facts,
		...Rec.fromEntries(Arr.map(orphaned, (relation) => [relation, []] as const))
	}
	return {
		c: { ...c, facts },
		execution,
		containments: Arr.map(placed, ({ k, context }, i) => ({
			from: {
				relation: k.from.relation,
				fields: nonEmptyList(k.from.fields, "a containment's fields"),
				selection: []
			},
			to: {
				relation: k.to.relation,
				fields: nonEmptyList(k.to.fields, "a containment's referenced fields"),
				selection: []
			},
			coverage: rangeCoverage(c.schema, k),
			context,
			laws: [admittedIdentifier<"law">(`law_${i}`)]
		})),
		orphaned
	}
}

/**
 * What a case of this suite reaches: the logical claims the evaluation checked, the execution context, each
 * containment's context, and an orphaned containment.
 */
type EvidenceFeature =
	| LogicalFeature
	| `execution ${TemplateContext}`
	| `${EvidenceContext} containment`
	| "an orphaned containment inside a transaction"
	| "a range coverage's fact covered apart from its target's ranges"

/**
 * The relations of the built cases' schema, each column int4 but B's x, a double precision, and T's and S's r, ranges.
 */
const int4 = scalarOfSpec({ carrier: "int4" })
const float8 = scalarOfSpec({ carrier: "float8" })
const range4 = scalarOfSpec({ carrier: "range4" })

/**
 * The built cases' schema: A keyed by its id; B keyed by its id, its a contained in A's id, and a double precision x; T
 * keyed by k and its range r; S keyed by its id, its (k, r) a range coverage into T (a PERIOD foreign key).
 */
const builtSchema: GenSchema = {
	name: schemaName,
	relations: [
		{
			name: "A",
			columns: [{ name: statedFieldName("id"), type: int4 }],
			primaryKey: [statedFieldName("id")],
			keys: [],
			mutable: false
		},
		{
			name: "B",
			columns: [
				{ name: statedFieldName("id"), type: int4 },
				{ name: statedFieldName("a"), type: int4 },
				{ name: statedFieldName("x"), type: float8 }
			],
			primaryKey: [statedFieldName("id")],
			keys: [],
			mutable: false
		},
		{
			name: "T",
			columns: [
				{ name: statedFieldName("k"), type: int4 },
				{ name: statedFieldName("r"), type: range4 }
			],
			primaryKey: [statedFieldName("k"), statedFieldName("r")],
			keys: [],
			mutable: false
		},
		{
			name: "S",
			columns: [
				{ name: statedFieldName("id"), type: int4 },
				{ name: statedFieldName("k"), type: int4 },
				{ name: statedFieldName("r"), type: range4 }
			],
			primaryKey: [statedFieldName("id")],
			keys: [],
			mutable: false
		}
	],
	closed: [],
	containments: [
		{
			from: { relation: "B", fields: [statedFieldName("a")] },
			to: { relation: "A", fields: [statedFieldName("id")] }
		},
		{
			from: { relation: "S", fields: [statedFieldName("k"), statedFieldName("r")] },
			to: { relation: "T", fields: [statedFieldName("k"), statedFieldName("r")] }
		}
	]
}

const intOf = (value: number): TypedLiteral => ({ kind: "int", value: BigInt(value) })

const range = (start: number, end: number): TypedLiteral => ({
	kind: "range",
	start: BigInt(start),
	end: BigInt(end)
})

/**
 * The built cases' facts, every containment holding: A's ids 1 and 2; B's 10 and 11 of A's 1 and 12 of its 2; T's one
 * fact, k 1 over [0, 10); and S's one, k 1 over [2, 3), which T's fact covers and none equals.
 */
const builtFacts: GenFacts = canonicalFacts({
	A: [[intOf(1)], [intOf(2)]],
	B: [
		[intOf(10), intOf(1), floatLiteral(0.5)],
		[intOf(11), intOf(1), floatLiteral(0.25)],
		[intOf(12), intOf(2), floatLiteral(0.75)]
	],
	T: [[intOf(1), range(0, 10)]],
	S: [[intOf(20), intOf(1), range(2, 3)]]
})

/** The built cases' schema as the fixture IR reads it. */
const builtModel = new SchemaModel(ownedFixture(schemaDesc(builtSchema)), {})

/** A plain region binding every column of `relation`, each to the variable of its name. */
const scanned = (q: Ir, relation: string): RelNode => {
	const base = q.base(relation)
	return q.region(
		[
			{
				source: base,
				bind: Rec.fromEntries(Arr.map(base.heading, (h) => [h.name, h.name] as const)),
				constants: {}
			}
		],
		conservativeMeta
	)
}

/** The case of the built schema and facts whose query `make` builds. */
const builtCase = (make: (q: Ir) => RelNode): QueryCase => {
	const q = new Ir(builtModel)
	return {
		schema: builtSchema,
		facts: builtFacts,
		query: { dag: validateDag(q.b.build([make(q)])), params: {} },
		spelling: { mode: "drawn", edge: false }
	}
}

/** A's rows taken one, by id: at most one row. */
const takenOne = builtCase((q) =>
	q.take(scanned(q, "A"), asc("id"), { kind: "literal", k: 1n }, conservativeMeta)
)

/** A query-local relation of one row, exactly one row, filtered on its value being positive: a filter over one row. */
const oneRowFiltered = builtCase((q) => {
	const one = q.b.node({
		kind: "Closed",
		closed: "One",
		rows: [[intOf(1)]],
		heading: [{ name: statedFieldName("v"), type: int4 }],
		loc: undefined,
		meta: conservativeMeta
	})
	return q.filter(one, q.op("gt", [q.col(one, "v"), q.lit(0, int4)]))
})

/**
 * An attachment: B's rows attached to each A by B's id, at most one each (option); by B's a, any number (array); or
 * A's rows attached to each B by A's id, which B's a is contained in, exactly one each (one). Each is stated an array,
 * as the checker states it, and judged by the analysis.
 */
const attached = (delivered: "option" | "array" | "one"): QueryCase =>
	builtCase((q) =>
		delivered === "one"
			? q.attach(scanned(q, "B"), scanned(q, "A"), "owner", [["a", "id"]], "array", undefined)
			: q.attach(
					scanned(q, "A"),
					scanned(q, "B"),
					"bs",
					[["id", delivered === "option" ? "id" : "a"]],
					"array",
					undefined
				)
	)

/** A region over A with a lateral source reading A's id from outside it: `inner` over B and that outer id. */
const lateralOverA = (inner: (q: Ir, outerId: ScalarExpr) => RelNode): QueryCase =>
	builtCase((q) => {
		const region = q.b.reserve()
		const a = q.base("A")
		return q.regionWith(
			[
				{ source: a, bind: { id: "id" }, constants: {} },
				{ source: inner(q, q.outerCol(region, "id", int4)), bind: { x: "x" }, constants: {} }
			],
			conservativeMeta,
			{
				heading: { kind: "bound" },
				id: { kind: "reserved", id: region },
				correlated: [],
				equalities: []
			}
		)
	})

/** B's first row of each A, by its whole heading, taken under the outer A's id: a correlated take. */
const lateralTake = lateralOverA((q, outerId) => {
	const b = scanned(q, "B")
	return q.b.node({
		kind: "Take",
		input: b,
		orders: [asc("id", "a", "x")],
		bound: { kind: "literal", k: 1n },
		correlation: [{ column: statedFieldName("a"), expr: outerId }],
		heading: b.heading,
		loc: undefined,
		meta: conservativeMeta
	})
})

/** B's rows of each A, a region whose variable a the outer A's id fixes: a correlated region. */
const lateralRegion = lateralOverA((q, outerId) =>
	q.regionWith(
		[{ source: q.base("B"), bind: { a: "a", x: "x" }, constants: {} }],
		conservativeMeta,
		{
			heading: { kind: "named", names: ["x"] },
			id: { kind: "fresh" },
			correlated: [{ name: "a", expr: outerId }],
			equalities: []
		}
	)
)

/** B's nearest row by x: an approximate search. */
const nearest = builtCase((q) => {
	const b = scanned(q, "B")
	return q.b.node({
		kind: "ApproximateNearest",
		source: b,
		score: statedFieldName("x"),
		take: 1n,
		params: [],
		sealed: true,
		heading: b.heading,
		loc: undefined,
		meta: conservativeMeta
	})
})

/** S's rows attached to each T by its range coverage's fields: a fact of S its target covers and none equals. */
const covered = builtCase((q) =>
	q.attach(
		scanned(q, "S"),
		scanned(q, "T"),
		"t",
		[
			["k", "k"],
			["r", "r"]
		],
		"array",
		undefined
	)
)

/** Every containment immediate, outside a transaction. */
const immediately: ContextSketch = {
	transaction: false,
	containments: [
		{ context: "immediate", orphan: false },
		{ context: "immediate", orphan: false }
	]
}

/** Inside a transaction, B's containment checked at commit and its target A's facts lost: an orphaned containment. */
const orphaning: ContextSketch = {
	transaction: true,
	containments: [
		{ context: "committedSnapshot", orphan: true },
		{ context: "immediate", orphan: false }
	]
}

/** B's containment checked at commit, outside a transaction. */
const atCommit: ContextSketch = {
	transaction: false,
	containments: [
		{ context: "committedSnapshot", orphan: false },
		{ context: "immediate", orphan: false }
	]
}

/** Every containment immediate, inside a transaction. */
const inTransaction: ContextSketch = { ...immediately, transaction: true }

/** A built case and the contexts it is read under. */
type Built = readonly [QueryCase, ContextSketch]

/** What a holdsOn property's aims reach: the situations a built case reaches on every draw. */
type HoldsFeature =
	| "claimed at most one row"
	| "claimed one row"
	| "a filter over one row"
	| "delivered option"
	| "delivered array"
	| "delivered one"
	| "a correlated MatchRegion evaluated per outer tuple"
	| "a correlated Take evaluated per outer tuple"
	| "an approximate search"
	| "execution transaction"
	| "committedSnapshot containment"
	| "an orphaned containment inside a transaction"
	| "a range coverage's fact covered apart from its target's ranges"

/**
 * A built case that reaches `feature` on every draw: A's rows taken one; one row, filtered; an attachment of each
 * delivery; a correlated take or region; an approximate search; any case inside a transaction, with a containment
 * checked at commit, or with its target's facts lost inside a transaction; or S attached to T along its range
 * coverage.
 */
const holdsAim = (feature: HoldsFeature): Built => {
	switch (feature) {
		case "claimed at most one row":
			return [takenOne, immediately]
		case "claimed one row":
		case "a filter over one row":
			return [oneRowFiltered, immediately]
		case "delivered option":
			return [attached("option"), immediately]
		case "delivered array":
			return [attached("array"), immediately]
		case "delivered one":
			return [attached("one"), immediately]
		case "a correlated MatchRegion evaluated per outer tuple":
			return [lateralRegion, immediately]
		case "a correlated Take evaluated per outer tuple":
			return [lateralTake, immediately]
		case "an approximate search":
			return [nearest, immediately]
		case "execution transaction":
			return [takenOne, inTransaction]
		case "committedSnapshot containment":
			return [attached("one"), atCommit]
		case "an orphaned containment inside a transaction":
			return [attached("one"), orphaning]
		case "a range coverage's fact covered apart from its target's ranges":
			return [covered, immediately]
	}
}

/** A case a property draws: a sketch its draw resolves, or a case built to reach one situation. */
type Drawn<S> =
	| { readonly kind: "sketched"; readonly sketch: S }
	| { readonly kind: "built"; readonly built: QueryCase }

const sketchedOf = <S>(sketch: S): Drawn<S> => ({ kind: "sketched", sketch })

const builtOf = <S>(built: QueryCase): Drawn<S> => ({ kind: "built", built })

/** The case a drawn case is: the sketch resolved after it, or the built case itself, drawing nothing. */
const caseOf =
	<S>(draw: CaseDraw<S>) =>
	(drawn: Drawn<S>): Gen<QueryCase> =>
		drawn.kind === "built" ? constant(drawn.built) : draw.resolve(drawn.sketch)

/** A case a property draws (Drawn), the contexts drawn for it, and the case it is (caseOf). */
type Resolved<S> = readonly [Drawn<S>, ContextSketch, QueryCase]

/** The cases of `drawn`, each resolved after it (caseOf). */
const resolvedOf =
	<S>(draw: CaseDraw<S>) =>
	(drawn: Gen<readonly [Drawn<S>, ContextSketch]>): Gen<Resolved<S>> =>
		map(
			followed(drawn, ([sketched]) => caseOf(draw)(sketched)),
			([[sketched, context], generated]) => [sketched, context, generated] as const
		)

/**
 * `draw`'s space aimed at `situations`, each case resolved (resolvedOf): a steered case whose turn aims at a pending
 * situation is the built case `aim` gives it, under its contexts.
 */
const aimedAt = <S, const F extends string>(
	draw: CaseDraw<S>,
	situations: ReadonlyArray<F>,
	aim: (feature: F) => Built
): Steered<Resolved<S>, F> =>
	steeredAtList(
		resolvedOf(draw)(
			map(draw.generator, ([sketch, context]) => [sketchedOf(sketch), context] as const)
		),
		Arr.map(situations, (feature) => {
			const [built, context] = aim(feature)
			return [feature, resolvedOf(draw)(constant([builtOf<S>(built), context] as const))] as const
		})
	)

/** `space`'s cases, each followed by what `next` draws of it. */
const thenDrawn = <A, B, F extends string>(
	space: Steered<A, F>,
	next: (value: A) => Gen<B>
): Steered<readonly [A, B], F> => steered((steering) => followed(space.under(steering), next))

/**
 * What a suite draws: a sketch and the contexts drawn for it, and how its space resolves the sketch to its case after
 * them, drawing the swarms' thinning decisions. A failure reports the sketch to keep.
 */
interface CaseDraw<S> {
	readonly generator: Gen<readonly [S, ContextSketch]>
	readonly resolve: (sketch: S) => Gen<QueryCase>
}

/** The cases of `config`, each under drawn contexts, sketched so a failure reports the sketch to keep. */
export const sketchedCases = (config: GenConfig): CaseDraw<QueryCaseSketch> => {
	const sketch = queryCaseSketchGen(config)
	return {
		generator: (source) => [source.draw(sketch), source.draw(contextSketchGen)] as const,
		resolve: (drawnSketch) => resolveQueryCase(drawnSketch, config)
	}
}

/** The generator's own population, every root an attachment: the delivered types' cases. */
export const attachmentRooted: GenConfig = {
	...defaultGenConfig,
	query: {
		...defaultGenConfig.query,
		roots: {
			...defaultGenConfig.query.roots,
			plain: 0,
			attach: 1,
			hetero: 0
		}
	}
}

/**
 * The proving shapes' population: the generator's own, whose relations may be keyed by a range key, so a containment
 * into one is a range coverage (a PERIOD foreign key).
 */
const provingConfig: GenConfig = {
	...defaultGenConfig,
	schema: { ...defaultGenConfig.schema, keys: "rangeKeys" }
}

const provingSketch = queryCaseSketchGen(provingConfig)

/** A proving case's sketch: its generated case's sketch and the picks among its shapes' variants. */
type ProvingSketch = readonly [QueryCaseSketch, ReadonlyArray<number>]

/**
 * The proving shapes over generated cases of the proving configuration, each under drawn contexts, sketched so a
 * failure reports the sketch to keep.
 */
export const provingCases: CaseDraw<ProvingSketch> = {
	generator: (source) =>
		[
			[source.draw(provingSketch), source.draw(array(pickGen, { min: 1, max: 12 }))] as const,
			source.draw(contextSketchGen)
		] as const,
	resolve: ([sketch, picks]) =>
		map(resolveQueryCase(sketch, provingConfig), (c) => provingCase(c, picks))
}

/**
 * The evidence a contexted case is annotated under: its containments under their drawn contexts, and the execution
 * context. Its sources' declared keys are their nodes' own.
 */
const envOf = (contexted: Pick<Contexted, "execution" | "containments">): LogicalEnv => ({
	context: contexted.execution,
	containments: contexted.containments,
	keyedViews: false
})

/** What a restating case reaches: a node the analysis restated (an attachment's judged delivery) and one it did not. */
type RestatedFeature = "a node the analysis restated" | "a node the analysis restated nothing of"

/**
 * `dag` with every node carrying the metadata `analysis` computed for it and its own body, each node built again
 * where its metadata or an input changed (withLogicalMeta as it stood at 018bf56dc): what withLogicalMeta must state.
 */
const rebuiltWithMeta = (dag: ValidDag, analysis: LogicalAnalysis): ValidDag => {
	const rebuilt = new Fold<RelNode, RelNode>(function* (node) {
		const body = yield* edgeValues<RelNode>(node)
		const annotated = analysis.of(node).node
		return annotated === node && unchangedEdges(node, body)
			? node
			: relNode(node.id, { ...body, meta: metaSpecOf(annotated.meta) })
	})
	return assembledDag(mapRoots(dag.roots, (root) => rebuilt.of(root)))
}

/**
 * Every case of `draw` annotated under the evidence it draws, its DAG restated with the analysis's metadata
 * (withLogicalMeta, each node's own body): the restated DAG states every node as building each node again does, and
 * each node the analysis restated nothing of in its sub-DAG is the analysis's annotated node itself, none built again.
 */
export const restatedOn = <S>(draw: CaseDraw<S>, stated: Stated<RestatedFeature>): Property =>
	property.explore(aimedAt(draw, stated.situations, restatedAim), {
		needs: {},
		budget: { floor: Math.ceil(evidenceRuns / 4), steered: stated.situations.length },
		situations: stated.situations,
		check:
			(_, c: Case<RestatedFeature>) =>
			([, sketch, generated]) =>
				Effect.sync(() => {
					const dag = generated.query.dag
					const analysis = succeeded(
						analyzeLogical(dag, envOf(contexted(generated, sketch)), everyNode),
						"the annotation"
					)
					const restatedDag = withLogicalMeta(dag, analysis, (node) => node, new Set())
					const restated = toTable(restatedDag)
					const rebuilt = toTable(rebuiltWithMeta(dag, analysis))
					if (!restated.ok || !rebuilt.ok) {
						throw new Error("a restated DAG with one node per label")
					}
					assert.deepEqual(restated.value.nodes, rebuilt.value.nodes, "the restated DAG's nodes")
					const restatedNodes = new Map(Arr.map(topoOrder(restatedDag), (n) => [n.id, n] as const))
					/** The nodes no node of whose sub-DAG the analysis restated: each is its annotated node, none built again. */
					const asAnnotated = new Set<RelNode>()
					for (const node of topoOrder(dag)) {
						const annotation = analysis.of(node)
						if (annotation.restated) {
							c.note("a node the analysis restated")
							continue
						}
						if (!Arr.every(inputsOf(node), (input) => asAnnotated.has(input))) {
							continue
						}
						asAnnotated.add(node)
						c.note("a node the analysis restated nothing of")
						assert.equal(
							restatedNodes.get(node.id) === annotation.node,
							true,
							`${node.id} (${node.kind}) is the analysis's annotated node`
						)
					}
				}),
		oracle: {
			kind: "second-implementation",
			name: "each node built again with the analysis's metadata, as withLogicalMeta did at 018bf56dc"
		},
		kept: stated.kept,
		kills: stated.kills
	})

/** What an idempotence case reaches: the claims and delivered types its annotation states. */
type IdempotenceFeature =
	| "claimed at most one row"
	| "claimed one row"
	| "claimed a logical key"
	| "delivered array"
	| "delivered option"
	| "delivered one"

/**
 * What a shared-analyses case reaches: an analysis reading an annotation an earlier one recorded, a recorded sub-DAG
 * holding an attachment, read where its child has another reader too or none, and a DAG rooted at a recorded node
 * inside a shared node's sub-DAG.
 */
type SharedFeature =
	| "a recorded annotation read again"
	| "a shared sub-DAG holding an attachment"
	| "a DAG rooted inside a shared sub-DAG"

/**
 * The rotating stream each property of evidence.test.ts searches, holdsOn's and idempotentOn's alike: what its suite
 * stated before it became a property (test/unit/analysis/logical/evidence.test.ts:93 at 8cad5bce, `const runs = 1500`).
 * Each property's steered budget is derived beside it, one case per situation: each steered case reaches the situation
 * its turn aims at by construction (aimedAt, a built case for every situation), and the runner's turns aim a window's
 * cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after as many
 * steered cases as there are situations.
 *
 * @limitKind derived
 * @owner test/unit/analysis/logical/evidence.fixtures.ts, each harness's property's search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of one property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 375, a quarter of 1500, its suite's stated count; steered, the property's situations, one case each
 */
const evidenceRuns = 1500

/**
 * What a property of a harness states beside its draw: the situations its witnesses must reach, each one a built case
 * reaches, its kept cases and the bugs it must kill.
 */
interface Stated<F extends string> {
	readonly situations: ReadonlyArray<F>
	readonly kept: ReadonlyArray<Kept>
	readonly kills: ReadonlyArray<Kill>
}

/** Every case of `draw`, aimed at its situations by built cases, annotated and checked against its facts. */
export const holdsOn = <S>(draw: CaseDraw<S>, stated: Stated<HoldsFeature>): Property =>
	property.explore(aimedAt(draw, stated.situations, holdsAim), {
		needs: {},
		budget: { floor: Math.ceil(evidenceRuns / 4), steered: stated.situations.length },
		situations: stated.situations,
		check:
			(_, c: Case<EvidenceFeature>) =>
			([, sketch, generated]) =>
				Effect.sync(() => {
					const {
						c: contextedCase,
						execution,
						containments,
						orphaned
					} = contexted(generated, sketch)
					c.note(`execution ${execution}`)
					for (const k of containments) {
						c.note(`${k.context} containment`)
					}
					if (orphaned.length > 0) {
						c.note("an orphaned containment inside a transaction")
					}
					if (
						Arr.some(
							contextedCase.schema.containments,
							(k) => rangeCoverage(contextedCase.schema, k) && coveredApart(contextedCase, k)
						)
					) {
						c.note("a range coverage's fact covered apart from its target's ranges")
					}
					const env = envOf({ execution, containments })
					const analysis = analyzeLogical(contextedCase.query.dag, env, everyNode)
					if (!analysis.ok) {
						throw new Error(`annotation refused: ${analysis.error.message}`)
					}
					const scoped = fixedNamesUnscoped(contextedCase.query.dag, analysis.value.props)
					if (scoped.kind === "unsound") {
						throw new Error(`${scoped.why}\n${printQueryCase(contextedCase)}`)
					}
					const soundness = logicalUnsound(
						analysis.value.dag,
						{
							schema: contextedCase.schema,
							facts: contextedCase.facts,
							params: contextedCase.query.params,
							functions: noFunctions,
							observer: unobserved
						},
						c.note,
						env
					)
					if (soundness.kind === "unsound") {
						throw new Error(`${soundness.why}\n${printQueryCase(contextedCase)}`)
					}
					const refuses = kernelRefusesCorruptions(analysis.value.dag, env)
					if (refuses.kind === "unsound") {
						throw new Error(`${refuses.why}\n${printQueryCase(contextedCase)}`)
					}
				}),
		oracle: {
			kind: "second-implementation",
			name: "the reference evaluator's every evaluation of every node, each claim judged on every relation it denoted"
		},
		kept: stated.kept,
		kills: stated.kills
	})

/**
 * What an analysis claims of a node, besides its annotated node: the properties a reader of the analysis reads of it,
 * each a value, never a function or the node itself.
 */
const claimsOf = (props: Props) => ({
	columns: props.columns,
	keys: props.keys,
	card: props.card,
	context: props.context,
	discriminant: props.discriminant,
	classes: [...props.classes],
	fixed: fixedColumns(props),
	outer: [...props.outer],
	whole: props.whole()
})

/**
 * Every case of `draw` analyzed as a compile analyzes its queries under one environment (logical/annotate.ts
 * SharedAnalyses): three DAGs over the case's nodes, the case's own, the case with every attachment's child a root too,
 * which gives each such child another reader, and one rooted at drawn nodes of the case, analyzed in each of three
 * orders by one SharedAnalyses sharing drawn nodes. Every analysis annotates every node as an analysis of its DAG alone
 * does: the same annotated and judged DAGs, and the same claims of each node.
 */
/**
 * Which of a case's nodes (topoOrder) a sharing case shares and which it roots a DAG at: a built case shares its
 * attachments and roots their children, inside the shared sub-DAGs; a sketched one draws both after its case.
 */
const sharedMarksOf = <S>([drawn, , generated]: Resolved<S>): Gen<
	readonly [ReadonlyArray<boolean>, ReadonlyArray<boolean>]
> => {
	const nodes = topoOrder(generated.query.dag)
	if (drawn.kind === "built") {
		const builtChildren = new Set(Arr.flatMap(nodes, (n) => (n.kind === "Attach" ? [n.child] : [])))
		return constant([
			Arr.map(nodes, (n) => n.kind === "Attach"),
			Arr.map(nodes, (n) => builtChildren.has(n))
		] as const)
	}
	const size = { min: nodes.length, max: nodes.length }
	return (source) => [source.draw(array(boolean, size)), source.draw(array(boolean, size))] as const
}

export const sharedOn = <S>(draw: CaseDraw<S>, stated: Stated<SharedFeature>): Property =>
	property.explore(thenDrawn(aimedAt(draw, stated.situations, sharedAim), sharedMarksOf), {
		needs: {},
		budget: { floor: Math.ceil(evidenceRuns / 4), steered: stated.situations.length },
		situations: stated.situations,
		check:
			(_, c: Case<SharedFeature>) =>
			([[, sketch, generated], [sharedMarks, rootMarks]]) =>
				Effect.sync(() => {
					const env = envOf(contexted(generated, sketch))
					const own = generated.query.dag
					const nodes = topoOrder(own)
					const shared = new Set(Arr.filter(nodes, (_, i) => sharedMarks[i] === true))
					const children = Arr.flatMap(nodes, (n) => (n.kind === "Attach" ? [n.child] : []))
					const dags: readonly [ValidDag, ValidDag, ValidDag] = [
						own,
						assembledDag([...own.roots, ...children]),
						assembledDag(Arr.filter(nodes, (_, i) => rootMarks[i] === true))
					]
					const below = (root: RelNode): ReadonlyArray<RelNode> => topoOrder(assembledDag([root]))
					const inside = new Set(Arr.flatMap([...shared], (n) => Arr.dropRight(below(n), 1)))
					if (Arr.some([...shared], (n) => Arr.some(below(n), (m) => m.kind === "Attach"))) {
						c.note("a shared sub-DAG holding an attachment")
					}
					if (Arr.some(dags[2].roots, (n) => inside.has(n) && !shared.has(n))) {
						c.note("a DAG rooted inside a shared sub-DAG")
					}
					for (const sequence of [
						[0, 1, 2, 0],
						[1, 0, 2, 1],
						[2, 0, 1, 2]
					] as const) {
						const analyses = new SharedAnalyses(env, (n) => shared.has(n))
						/** The annotated nodes the sequence's analyses made so far, each rebuilt under the claims made of it. */
						const made = new Set<RelNode>()
						for (const at of sequence) {
							const dag = dags[at]
							/** A caller reads its roots' properties: every other node's are dropped once its readers are built. */
							const kept = keptNodes(dag.roots)
							const reading = succeeded(analyzeLogical(dag, analyses, kept), "a shared analysis")
							const alone = succeeded(
								analyzeLogical(dag, env, kept),
								"an analysis of the DAG alone"
							)
							assert.deepEqual(toTable(reading.dag), toTable(alone.dag), "the annotated DAG")
							assert.deepEqual(toTable(reading.judged), toTable(alone.judged), "the judged DAG")
							const order = topoOrder(dag)
							for (const node of order) {
								const annotated = reading.of(node).node
								if (annotated !== node && made.has(annotated)) {
									c.note("a recorded annotation read again")
								}
							}
							for (const root of dag.roots) {
								assert.deepEqual(
									claimsOf(defined(reading.props.get(root), "a root's properties, kept")),
									claimsOf(defined(alone.props.get(root), "a root's properties, kept")),
									`${root.id} (${root.kind}) claimed alike`
								)
							}
							for (const node of order) {
								made.add(reading.of(node).node)
							}
						}
					}
				}),
		oracle: {
			kind: "second-implementation",
			name: "an analysis of each DAG alone, which reads no other analysis"
		},
		kept: stated.kept,
		kills: stated.kills
	})

/** What a case of versionsOn reaches. */
type VersionFeature =
	| "a version of the case's own nodes"
	| "a version built from annotated nodes"
	| "a version rooted at an annotated attachment's child"
	| "an annotated node read as recorded"

/**
 * Every case of `draw` analyzed as a compile analyzes its DAG's versions: one store of shared analyses under the case's
 * evidence sharing every node (SharedAnalyses, `() => true`), the case's DAG first, then a version of its own nodes
 * rooted again (its roots and its attachments' children, or drawn nodes) and versions built from the first analysis's
 * annotated nodes (all of them, or drawn ones, as a write's restatement and its rewrites build theirs), each analyzed
 * through the store and alone: every version's annotated DAG, judged DAG and roots' claims are the analysis alone's.
 */
/**
 * Which of a case's own nodes (topoOrder) and of its annotated DAG's nodes a versions case roots a version at, drawn
 * after its case: its annotated DAG is the one an analysis of its DAG alone gives, which the store's must equal.
 */
const versionMarksOf =
	<S>([, sketch, generated]: Resolved<S>): Gen<
		readonly [ReadonlyArray<boolean>, ReadonlyArray<boolean>]
	> =>
	(source) => {
		const own = generated.query.dag
		const nodes = topoOrder(own)
		const ownMarks = source.draw(array(boolean, { min: nodes.length, max: nodes.length }))
		const annotated = topoOrder(
			succeeded(
				analyzeLogical(own, envOf(contexted(generated, sketch)), keptNodes(own.roots)),
				"the case's DAG, alone"
			).dag
		)
		return [
			ownMarks,
			source.draw(array(boolean, { min: annotated.length, max: annotated.length }))
		] as const
	}

export const versionsOn = <S>(draw: CaseDraw<S>, stated: Stated<VersionFeature>): Property =>
	property.explore(thenDrawn(aimedAt(draw, stated.situations, versionsAim), versionMarksOf), {
		needs: {},
		budget: { floor: Math.ceil(evidenceRuns / 4), steered: stated.situations.length },
		situations: stated.situations,
		check:
			(_, c: Case<VersionFeature>) =>
			([[, sketch, generated], [ownMarks, marks]]) =>
				Effect.sync(() => {
					const env = envOf(contexted(generated, sketch))
					const analyses = new SharedAnalyses(env, () => true)
					const through = (dag: ValidDag, what: string) => {
						const kept = keptNodes(dag.roots)
						const reading = succeeded(
							analyzeLogical(dag, analyses, kept),
							`${what}, through the store`
						)
						const alone = succeeded(analyzeLogical(dag, env, kept), `${what}, alone`)
						assert.deepEqual(toTable(reading.dag), toTable(alone.dag), `${what}: the annotated DAG`)
						assert.deepEqual(
							toTable(reading.judged),
							toTable(alone.judged),
							`${what}: the judged DAG`
						)
						for (const root of dag.roots) {
							assert.deepEqual(
								claimsOf(defined(reading.props.get(root), "a root's properties, kept")),
								claimsOf(defined(alone.props.get(root), "a root's properties, kept")),
								`${what}: ${root.id} (${root.kind}) claimed alike`
							)
						}
						return reading
					}
					const own = generated.query.dag
					const first = through(own, "the case's DAG")
					const nodes = topoOrder(own)
					const children = Arr.flatMap(nodes, (n) => (n.kind === "Attach" ? [n.child] : []))
					c.note("a version of the case's own nodes")
					through(assembledDag([...own.roots, ...children]), "its own nodes, its children rooted")
					const ownDrawn = Arr.filter(nodes, (_, i) => ownMarks[i] === true)
					if (Arr.isReadonlyArrayNonEmpty(ownDrawn)) {
						through(assembledDag(ownDrawn), "its own drawn nodes")
					}
					const annotated = topoOrder(first.dag)
					const given = new Set(nodes)
					if (Arr.some(annotated, (n) => !given.has(n) && analyses.state.entries.has(n))) {
						c.note("an annotated node read as recorded")
					}
					c.note("a version built from annotated nodes")
					through(first.dag, "its annotated DAG")
					const drawn = Arr.filter(annotated, (_, i) => marks[i] === true)
					if (Arr.isReadonlyArrayNonEmpty(drawn)) {
						through(assembledDag(drawn), "its drawn annotated nodes")
					}
					const annotatedChildren = Arr.flatMap(annotated, (n) =>
						n.kind === "Attach" ? [n.child] : []
					)
					if (Arr.isReadonlyArrayNonEmpty(annotatedChildren)) {
						c.note("a version rooted at an annotated attachment's child")
						through(
							assembledDag([...first.dag.roots, ...annotatedChildren]),
							"its annotated children rooted"
						)
					}
				}),
		oracle: {
			kind: "second-implementation",
			name: "an analysis of each version alone, which reads no other analysis"
		},
		kept: stated.kept,
		kills: stated.kills
	})

/** Every case of `draw` annotated twice under the evidence it draws: the second annotation states what the first did. */
export const idempotentOn = <S>(draw: CaseDraw<S>, stated: Stated<IdempotenceFeature>): Property =>
	property.explore(aimedAt(draw, stated.situations, idempotentAim), {
		needs: {},
		budget: { floor: Math.ceil(evidenceRuns / 4), steered: stated.situations.length },
		situations: stated.situations,
		check:
			(_, c: Case<IdempotenceFeature>) =>
			([, sketch, generated]) =>
				Effect.sync(() => {
					const env = envOf(contexted(generated, sketch))
					const once = analyzeLogical(generated.query.dag, env, everyNode)
					if (!once.ok) {
						throw new Error(`annotation refused: ${once.error.message}`)
					}
					const twice = analyzeLogical(once.value.dag, env, everyNode)
					if (!twice.ok) {
						throw new Error(`a second annotation refused: ${twice.error.message}`)
					}
					const onceTable = toTable(once.value.dag)
					const twiceTable = toTable(twice.value.dag)
					if (!onceTable.ok || !twiceTable.ok) {
						throw new Error("an annotated DAG with one node per label")
					}
					for (const node of Rec.values(onceTable.value.nodes)) {
						if (node.meta.card !== "many") {
							c.note("claimed at most one row")
						}
						if (node.meta.card === "one") {
							c.note("claimed one row")
						}
						if (node.meta.logicalKeys.length > 0) {
							c.note("claimed a logical key")
						}
						if (node.kind === "Attach") {
							c.note(`delivered ${node.delivered}`)
						}
						assert.deepEqual(
							Rec.get(twiceTable.value.nodes, node.id),
							Option.some(node),
							`${node.id} (${node.kind}) annotated again`
						)
					}
				}),
		oracle: { kind: "universal", name: "a second annotation states what the first did" },
		kept: stated.kept,
		kills: stated.kills
	})

/** A built case that reaches a restating situation on every draw: an attachment, whose delivery the analysis judges. */
const restatedAim = (feature: RestatedFeature): Built => {
	switch (feature) {
		case "a node the analysis restated":
		case "a node the analysis restated nothing of":
			return [attached("option"), immediately]
	}
}

/**
 * A built case that reaches an idempotence situation on every draw: A taken one, one row filtered, or an attachment.
 */
const idempotentAim = (feature: IdempotenceFeature): Built => {
	switch (feature) {
		case "claimed at most one row":
		case "claimed a logical key":
			return [takenOne, immediately]
		case "claimed one row":
			return [oneRowFiltered, immediately]
		case "delivered array":
			return [attached("array"), immediately]
		case "delivered option":
			return [attached("option"), immediately]
		case "delivered one":
			return [attached("one"), immediately]
	}
}

/**
 * A built case that reaches a shared-analyses situation on every draw: an attachment, shared, its child a root of the
 * third DAG.
 */
const sharedAim = (feature: SharedFeature): Built => {
	switch (feature) {
		case "a recorded annotation read again":
		case "a shared sub-DAG holding an attachment":
		case "a DAG rooted inside a shared sub-DAG":
			return [attached("option"), immediately]
	}
}

/** A built case that reaches a versions situation on every draw: an attachment, whose child roots a version. */
const versionsAim = (feature: VersionFeature): Built => {
	switch (feature) {
		case "a version of the case's own nodes":
		case "a version built from annotated nodes":
		case "a version rooted at an annotated attachment's child":
		case "an annotated node read as recorded":
			return [attached("option"), immediately]
	}
}
