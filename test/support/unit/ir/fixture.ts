import type * as Result from "@bjornpagen/grizzle-text/base/result"
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Record as Rec } from "effect"
import { withoutSourceLocs } from "#compiler/core/canonical.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { functionDigest } from "#compiler/core/fingerprint.ts"
import { type IdSupply, ParamId } from "#compiler/core/ids.ts"
import { DagBuilder } from "#compiler/ir/builder.ts"
import { floatLiteral, MoneyText, VectorText } from "#compiler/ir/carriers.ts"
import type { CertificateRule } from "#compiler/ir/certificate.ts"
import { type Codebook, firstCodebook } from "#compiler/ir/codes.ts"
import { groupHeadings } from "#compiler/ir/dag.ts"
import { DecimalText } from "#compiler/ir/decimal.ts"
import { type ExprSpec, type ScalarExpr, storedColumn } from "#compiler/ir/expr.ts"
import { type TypedLiteral, OpId, type ParamRole } from "#compiler/ir/expr.ts"
import type { ParamDecl } from "#compiler/ir/products.ts"
import {
	builtSides,
	conservativeMeta,
	type Heading,
	type HeadingColumn,
	type RelNode,
	semiJoinRight,
	unchosen,
	type ValidDag,
	type VarDecl
} from "#compiler/ir/rel.ts"
import { rosterOf, type ScalarType } from "#compiler/ir/scalar.ts"
import { pairConjunct } from "#compiler/logical/join-condition.ts"
import { castOf } from "#compiler/scalar/compute/registry.ts"
import { statedKey } from "#test/support/fixtures/ir/build.ts"
import { f } from "#test/support/fixtures/ir/desc.ts"
import { foldInputOf } from "#test/support/fixtures/ir/fold.ts"
import {
	numericOwnLimits,
	plainType,
	scalarOf,
	wildcardText
} from "#test/support/fixtures/ir/scalar.ts"
import { wild } from "#test/support/kernel/naming.ts"
import { castOpOf, definedOpOf } from "#test/support/oracle/gen/ops.ts"

/**
 * Shared IR fixtures: scalar types, expression helpers, and one valid DAG containing every RelNode
 * kind: every RelNode kind constructs, round-trips through canonical JSON, and prints.
 */
export const fail = <A, E>(result: Result.Result<A, E>): E => {
	if (result.ok) {
		throw new Error("expected a failure, got success")
	}
	return result.error
}

/**
 * The scalar types the fixtures read, each the one the registry builds (fixtures/ir/scalar.ts), so every capability a
 * fixture meets is production's.
 */
export const scalarTypes = {
	uuid: scalarOf(f.id, {}),
	int4: plainType("int4"),
	int8: plainType("int8"),
	numeric: numericOwnLimits,
	float8: plainType("float8"),
	money: plainType("money"),
	bool: plainType("bool"),
	text: wildcardText,
	kind: scalarOf(f.closedId("Kind"), { Kind: ["Automatic", "Manual"] }),
	range8: scalarOf(f.range(f.bigint, undefined), {}),
	vector3: scalarOf({ kind: "vector", dimensions: 3 }, {}),
	cents: scalarOf(f.domain("Cents", f.bigint, undefined), {}),
	pick: scalarOf(
		{
			kind: "variant",
			name: "Pick",
			roster: "Kind",
			arms: [
				{ handle: "Automatic", fields: [], check: undefined },
				{ handle: "Manual", fields: [{ name: "n", desc: f.integer }], check: undefined }
			]
		},
		{ Kind: ["Automatic", "Manual"] }
	)
} as const satisfies Readonly<Record<string, ScalarType>>

/**
 * The codes a fresh installation gives the fixtures' one roster, Kind: what physical names a hand-built DAG is lowered
 * under hold, so a Kind literal lowers to its code.
 */
export const fixtureCodes: Codebook = firstCodebook([
	defined(rosterOf(scalarTypes.kind), "the fixtures' kind is a closed id")
])

const column = (name: string, type: ScalarType): HeadingColumn => ({
	name: statedFieldName(name),
	type
})
export const heading = (...columns: ReadonlyArray<readonly [string, ScalarType]>): Heading =>
	Arr.map(columns, ([name, type]) => column(name, type))

/**
 * Expression helpers over a builder, which declare every parameter they read as the checker declares it: a scalar at
 * its type, a relation at its heading.
 */
export class Exprs {
	readonly b: DagBuilder
	readonly #params = new Map<string, ParamDecl>()
	constructor(b: DagBuilder) {
		this.b = b
	}
	/** The parameters read through these helpers, declared once each, by name. */
	get params(): ReadonlyArray<ParamDecl> {
		return [...this.#params.values()]
	}
	/** Declares the parameter `decl`, the first declaration of its name kept. */
	declare(decl: ParamDecl): void {
		if (!this.#params.has(decl.name)) {
			this.#params.set(decl.name, decl)
		}
	}
	col(node: RelNode, name: string, type: ScalarType) {
		return this.b.expr(storedColumn(node.id, statedFieldName(name), type))
	}
	lit(value: TypedLiteral, type: ScalarType) {
		return this.b.expr({
			kind: "literal",
			value,
			args: [],
			type,
			nonNull: "literal"
		})
	}
	param(name: string, type: ScalarType, role: ParamRole) {
		this.declare({ id: ParamId(name), name, kind: "scalar", type })
		return this.b.expr({
			kind: "param",
			param: ParamId(name),
			role,
			args: [],
			type,
			nonNull: "codec"
		})
	}
	op(op: string, args: ReadonlyArray<ScalarExpr>, type: ScalarType) {
		return this.b.expr({
			kind: "op",
			form: "fixed",
			op: definedOpOf(op),
			args,
			type,
			nonNull: "strict",
			volatility: "immutable"
		})
	}
	spec(spec: ExprSpec) {
		return this.b.expr(spec)
	}
}

/** The every-kind fixture's nodes by name. */
type EveryKindKey =
	| "Base"
	| "Closed"
	| "Context"
	| "InputSet"
	| "Delta"
	| "MatchRegion"
	| "Filter"
	| "ProjectSet"
	| "SemiJoin"
	| "AntiJoin"
	| "MarkJoin"
	| "Union"
	| "Intersect"
	| "Difference"
	| "Take"
	| "Group"
	| "Base(Booking)"
	| "Produce"
	| "Base(Edge seed)"
	| "Base(Edge step)"
	| "SelfRef"
	| "MatchRegion(step)"
	| "Recursive"
	| "Base(Doc)"
	| "ProjectSet(scored)"
	| "ApproximateNearest"
	| "OrderedResult"
	| "Attach"
	| "Attach(array)"
	| "Forbid"
	| "Window"
	| "Window(lead)"
	| "Window(presence)"
	| "OrderedSetAggregate"
	| "ProjectSet(arm Automatic)"
	| "ProjectSet(arm Manual)"
	| "Union(hetero)"
	| "ProjectSet(exprs)"
	| "Step"
	| "Call"

interface EveryKind {
	readonly dag: ValidDag
	/** The fixture's nodes by name. */
	readonly nodes: { readonly [K in EveryKindKey]: RelNode }
	/** The parameters its nodes read, declared as the checker declares them: the relation ids and the vector q. */
	readonly params: ReadonlyArray<ParamDecl>
}

/**
 * One DAG with every kind of node, each consistent with its inputs, from `supply` (a fresh makeIdSupply(), or one that
 * has already been advanced, so identifier spellings differ between otherwise equal builds.
 */
export const everyKind = (supply: IdSupply): EveryKind => {
	const b = new DagBuilder(supply)
	const x = new Exprs(b)
	const taskHeading = heading(
		["id", scalarTypes.uuid],
		["account", scalarTypes.uuid],
		["kind", scalarTypes.kind],
		["amount", scalarTypes.int8]
	)

	const task = b.node({
		kind: "Base",
		relation: "Task",
		occurrence: b.ids.occurrence(),
		primaryKey: [statedFieldName("id")],
		keys: [[statedFieldName("account"), statedFieldName("id")]],
		relationKind: "relation",
		generated: [],
		digests: [],
		unit: [],
		determined: [],
		heading: taskHeading,
		loc: undefined,
		meta: conservativeMeta
	})
	const closed = b.node({
		kind: "Closed",
		closed: "Kind",
		rows: [[{ kind: "handle", handle: "Automatic" }], [{ kind: "handle", handle: "Manual" }]],
		heading: heading(["id", scalarTypes.kind]),
		loc: undefined,
		meta: conservativeMeta
	})
	/** The session's context: at most one fact, its claims read through its heading's types. */
	const context = b.node({
		kind: "Context",
		context: "Session",
		heading: heading(["sub", scalarTypes.uuid]),
		loc: undefined,
		meta: conservativeMeta
	})
	const idsHeading = heading(["id", scalarTypes.uuid])
	x.declare({ id: ParamId("ids"), name: "ids", kind: "relation", heading: idsHeading })
	const inputIds = b.node({
		kind: "InputSet",
		input: { kind: "declared", param: ParamId("ids") },
		heading: idsHeading,
		loc: undefined,
		meta: conservativeMeta
	})
	const delta = b.node({
		kind: "Delta",
		relation: "Task",
		side: "added",
		rows: {
			kind: "netted",
			keys: [[statedFieldName("id")], [statedFieldName("account"), statedFieldName("id")]]
		},
		heading: taskHeading,
		loc: undefined,
		meta: conservativeMeta
	})

	const vId: VarDecl = { id: b.ids.var(), name: statedFieldName("id"), type: scalarTypes.uuid }
	const vAccount: VarDecl = {
		id: b.ids.var(),
		name: statedFieldName("account"),
		type: scalarTypes.uuid
	}
	const vKind: VarDecl = { id: b.ids.var(), name: statedFieldName("kind"), type: scalarTypes.kind }
	const vAmount: VarDecl = {
		id: b.ids.var(),
		name: statedFieldName("amount"),
		type: scalarTypes.int8
	}
	const match = b.node({
		kind: "MatchRegion",
		scope: b.ids.scope(),
		vars: [vId, vAccount, vKind, vAmount],
		occurrences: [
			{
				id: b.ids.occurrence(),
				source: task,
				bindings: [
					{ column: statedFieldName("id"), var: vId },
					{ column: statedFieldName("account"), var: vAccount },
					{ column: statedFieldName("kind"), var: vKind },
					{ column: statedFieldName("amount"), var: vAmount }
				],
				constants: []
			},
			{
				id: b.ids.occurrence(),
				source: inputIds,
				bindings: [{ column: statedFieldName("id"), var: vId }],
				constants: []
			}
		],
		equalities: [{ a: vId, b: vId }],
		correlated: [],
		heading: taskHeading,
		loc: undefined,
		meta: conservativeMeta
	})
	const positive = x.op(
		"int8gt",
		[x.col(match, "amount", scalarTypes.int8), x.lit({ kind: "int", value: 0n }, scalarTypes.int8)],
		scalarTypes.bool
	)
	const filter = b.node({
		kind: "Filter",
		input: match,
		pred: positive,
		heading: taskHeading,
		loc: undefined,
		meta: conservativeMeta
	})
	const accountAmount = heading(["account", scalarTypes.uuid], ["amount", scalarTypes.int8])
	const project = b.node({
		kind: "ProjectSet",
		input: filter,
		out: [
			{ name: statedFieldName("account"), expr: x.col(filter, "account", scalarTypes.uuid) },
			{ name: statedFieldName("amount"), expr: x.col(filter, "amount", scalarTypes.int8) }
		],
		heading: accountAmount,
		loc: undefined,
		meta: conservativeMeta
	})
	const semi = b.node({
		kind: "SemiJoin",
		left: project,
		right: defined(
			semiJoinRight(builtSides, project, inputIds),
			"the input set reads nothing, so none of the projection"
		),
		on: [
			pairConjunct(
				(spec) => x.spec(spec),
				project,
				statedFieldName("account"),
				inputIds,
				statedFieldName("id")
			)
		],
		heading: accountAmount,
		loc: undefined,
		meta: conservativeMeta
	})
	/** An anti-join on a pair and a theta conjunct: no added task of the account holds a larger amount. */
	const anti = b.node({
		kind: "AntiJoin",
		left: project,
		right: delta,
		on: [
			pairConjunct(
				(spec) => x.spec(spec),
				project,
				statedFieldName("account"),
				delta,
				statedFieldName("account")
			),
			x.op(
				"int8lt",
				[x.col(project, "amount", scalarTypes.int8), x.col(delta, "amount", scalarTypes.int8)],
				scalarTypes.bool
			)
		],
		heading: accountAmount,
		loc: undefined,
		meta: conservativeMeta
	})
	/** A mark join on a pair: each account amount beside whether the input set holds its account. */
	const mark = b.node({
		kind: "MarkJoin",
		left: project,
		right: defined(
			semiJoinRight(builtSides, project, inputIds),
			"the input set reads nothing, so none of the projection"
		),
		on: [
			pairConjunct(
				(spec) => x.spec(spec),
				project,
				statedFieldName("account"),
				inputIds,
				statedFieldName("id")
			)
		],
		mark: statedFieldName("held"),
		heading: heading(
			["account", scalarTypes.uuid],
			["amount", scalarTypes.int8],
			["held", scalarTypes.bool]
		),
		loc: undefined,
		meta: conservativeMeta
	})
	const union = b.node({
		kind: "Union",
		groups: [{ heading: accountAmount, arms: [semi, anti] }],
		discriminant: [],
		telling: unchosen,
		heading: accountAmount,
		loc: undefined,
		meta: conservativeMeta
	})
	const intersect = b.node({
		kind: "Intersect",
		left: semi,
		right: anti,
		heading: accountAmount,
		loc: undefined,
		meta: conservativeMeta
	})
	const difference = b.node({
		kind: "Difference",
		left: semi,
		right: anti,
		heading: accountAmount,
		loc: undefined,
		meta: conservativeMeta
	})
	const order = {
		keys: [
			{ column: statedFieldName("amount"), dir: "desc" },
			{ column: statedFieldName("account"), dir: "asc" }
		]
	} as const
	const take = b.node({
		kind: "Take",
		input: union,
		orders: Arr.map(groupHeadings(union), () => order),
		bound: { kind: "literal", k: 3n },
		correlation: [],
		heading: accountAmount,
		loc: undefined,
		meta: conservativeMeta
	})
	const totals = b.node({
		kind: "Group",
		over: { kind: "groups" },
		input: match,
		bound: foldInputOf(
			match,
			Arr.map(["id", "account", "amount"], (c) => statedFieldName(c))
		),
		keys: [statedFieldName("account")],
		aggs: [
			{
				name: statedFieldName("total"),
				fn: "sum",
				op: OpId("int8_sum"),
				args: [x.col(match, "amount", scalarTypes.int8)],
				filter: undefined
			},
			{ name: statedFieldName("n"), fn: "count", op: OpId("count"), args: [], filter: undefined }
		],
		heading: heading(
			["account", scalarTypes.uuid],
			["total", scalarTypes.numeric],
			["n", scalarTypes.int8]
		),
		/**
		 * A group's keys are a key of it, and every parent's account is one a task holds, so the attachment correlated on
		 * account meets exactly one total per parent, the evidence the fixture claims.
		 */
		meta: {
			...conservativeMeta,
			card: "one",
			logicalKeys: [statedKey([statedFieldName("account")])]
		},
		loc: undefined
	})
	const booking = b.node({
		kind: "Base",
		relation: "Booking",
		occurrence: b.ids.occurrence(),
		primaryKey: [statedFieldName("id")],
		keys: [],
		relationKind: "relation",
		generated: [],
		digests: [],
		unit: [],
		determined: [],
		heading: heading(["id", scalarTypes.uuid], ["during", scalarTypes.range8]),
		loc: undefined,
		meta: conservativeMeta
	})
	const produce = b.node({
		kind: "Produce",
		input: booking,
		producer: "rangePack",
		args: [x.col(booking, "during", scalarTypes.range8)],
		carried: [statedFieldName("id")],
		out: statedFieldName("packed"),
		heading: heading(["id", scalarTypes.uuid], ["packed", scalarTypes.range8]),
		loc: undefined,
		meta: conservativeMeta
	})

	const edgeHeading = heading(["a", scalarTypes.uuid], ["b", scalarTypes.uuid])
	const edgeBase = () =>
		b.node({
			kind: "Base",
			relation: "Edge",
			occurrence: b.ids.occurrence(),
			primaryKey: [statedFieldName("a"), statedFieldName("b")],
			keys: [],
			relationKind: "relation",
			generated: [],
			digests: [],
			unit: [],
			determined: [],
			heading: edgeHeading,
			loc: undefined,
			meta: conservativeMeta
		})
	const edge = edgeBase()
	const edgeStep = edgeBase()
	const rec = b.reserve()
	const self = b.node({
		kind: "SelfRef",
		recursive: rec,
		heading: edgeHeading,
		loc: undefined,
		meta: conservativeMeta
	})
	const sa: VarDecl = { id: b.ids.var(), name: statedFieldName("a"), type: scalarTypes.uuid }
	const sm: VarDecl = { id: b.ids.var(), name: statedFieldName("m"), type: scalarTypes.uuid }
	const sb: VarDecl = { id: b.ids.var(), name: statedFieldName("b"), type: scalarTypes.uuid }
	const step = b.node({
		kind: "MatchRegion",
		scope: b.ids.scope(),
		vars: [sa, sm, sb],
		occurrences: [
			{
				id: b.ids.occurrence(),
				source: self,
				bindings: [
					{ column: statedFieldName("a"), var: sa },
					{ column: statedFieldName("b"), var: sm }
				],
				constants: []
			},
			{
				id: b.ids.occurrence(),
				source: edgeStep,
				bindings: [
					{ column: statedFieldName("a"), var: sm },
					{ column: statedFieldName("b"), var: sb }
				],
				constants: []
			}
		],
		equalities: [],
		correlated: [],
		heading: edgeHeading,
		loc: undefined,
		meta: conservativeMeta
	})
	const recursive = b.define(rec, {
		kind: "Recursive",
		name: "reach",
		base: edge,
		step,
		self,
		termination: {
			kind: "finiteCarrier",
			stateEstimate: 1_000_000n,
			premises: [{ kind: "node", node: edge.id }]
		},
		/** The seed column a, carried unchanged through the step, is each traversal's origin. */
		origin: [statedFieldName("a")],
		heading: edgeHeading,
		loc: undefined,
		meta: conservativeMeta
	})

	const doc = b.node({
		kind: "Base",
		relation: "Doc",
		occurrence: b.ids.occurrence(),
		primaryKey: [statedFieldName("id")],
		keys: [],
		relationKind: "relation",
		generated: [],
		digests: [],
		unit: [],
		determined: [],
		heading: heading(["id", scalarTypes.uuid], ["embedding", scalarTypes.vector3]),
		loc: undefined,
		meta: conservativeMeta
	})
	const scored = b.node({
		kind: "ProjectSet",
		input: doc,
		out: [
			{ name: statedFieldName("id"), expr: x.col(doc, "id", scalarTypes.uuid) },
			{
				name: statedFieldName("distance"),
				expr: x.op(
					"vector:cosine_distance(vector,vector)",
					[
						x.col(doc, "embedding", scalarTypes.vector3),
						x.param("q", scalarTypes.vector3, "compare")
					],
					scalarTypes.float8
				)
			}
		],
		heading: heading(["id", scalarTypes.uuid], ["distance", scalarTypes.float8]),
		loc: undefined,
		meta: conservativeMeta
	})
	const nearest = b.node({
		kind: "ApproximateNearest",
		source: scored,
		score: statedFieldName("distance"),
		take: { kind: "literal", k: 5n },
		params: [ParamId("q")],
		sealed: true,
		heading: heading(["id", scalarTypes.uuid], ["distance", scalarTypes.float8]),
		loc: undefined,
		meta: conservativeMeta
	})
	const ordered = b.node({
		kind: "OrderedResult",
		input: take,
		orders: Arr.map(groupHeadings(take), () => order),
		heading: accountAmount,
		loc: undefined,
		meta: conservativeMeta
	})
	const attach = b.node({
		kind: "Attach",
		parent: project,
		child: totals,
		name: statedFieldName("totals"),
		correlation: [{ parent: statedFieldName("account"), child: statedFieldName("account") }],
		judged: "one",
		delivered: "one",
		heading: accountAmount,
		order: undefined,
		loc: undefined,
		meta: conservativeMeta
	})
	/** Each account's amounts with its filtered tasks, every one of them, an array in its whole heading's order. */
	const listed = b.node({
		kind: "Attach",
		parent: project,
		child: filter,
		name: statedFieldName("tasks"),
		correlation: [{ parent: statedFieldName("account"), child: statedFieldName("account") }],
		judged: "array",
		delivered: "array",
		heading: accountAmount,
		order: {
			keys: Arr.map(["id", "account", "kind", "amount"], (c) => ({
				column: statedFieldName(c),
				dir: "asc" as const
			}))
		},
		loc: undefined,
		meta: conservativeMeta
	})
	const forbid = b.node({
		kind: "Forbid",
		lawId: wild.lawId("task_amount"),
		violation: filter,
		heading: taskHeading,
		loc: undefined,
		meta: conservativeMeta
	})
	const window = b.node({
		kind: "Window",
		input: project,
		partition: [statedFieldName("account")],
		order: { keys: [{ column: statedFieldName("amount"), dir: "asc" }] },
		fn: "rowNumber",
		op: OpId("row_number"),
		args: [],
		out: statedFieldName("ordinal"),
		rule: "R26" satisfies CertificateRule,
		heading: heading(
			["account", scalarTypes.uuid],
			["amount", scalarTypes.int8],
			["ordinal", scalarTypes.int8]
		),
		filter: undefined,
		frame: undefined,
		loc: undefined,
		meta: conservativeMeta
	})
	/** R27: LEAD(amount, 1, amount) and the presence count over ROWS BETWEEN 1 FOLLOWING AND 1 FOLLOWING. */
	const byAmount = { keys: [{ column: statedFieldName("amount"), dir: "asc" }] } as const
	const lead = b.node({
		kind: "Window",
		input: project,
		partition: [statedFieldName("account")],
		order: byAmount,
		fn: "lead",
		op: OpId("lead"),
		args: [
			x.col(project, "amount", scalarTypes.int8),
			x.lit({ kind: "int", value: 1n }, scalarTypes.int4),
			x.col(project, "amount", scalarTypes.int8)
		],
		out: statedFieldName("next"),
		rule: "R27" satisfies CertificateRule,
		heading: heading(
			["account", scalarTypes.uuid],
			["amount", scalarTypes.int8],
			["next", scalarTypes.int8]
		),
		filter: undefined,
		frame: undefined,
		loc: undefined,
		meta: conservativeMeta
	})
	const presence = b.node({
		kind: "Window",
		input: project,
		partition: [statedFieldName("account")],
		order: byAmount,
		fn: "count",
		op: OpId("count"),
		args: [],
		frame: { unit: "rows", start: { following: 1n }, end: { following: 1n } },
		out: statedFieldName("present"),
		rule: "R27" satisfies CertificateRule,
		heading: heading(
			["account", scalarTypes.uuid],
			["amount", scalarTypes.int8],
			["present", scalarTypes.int8]
		),
		filter: undefined,
		loc: undefined,
		meta: conservativeMeta
	})
	const orderedSet = b.node({
		kind: "OrderedSetAggregate",
		input: project,
		keys: [statedFieldName("account")],
		fn: "percentileDisc",
		op: OpId("percentile_disc_multi"),
		order: { keys: [{ column: statedFieldName("amount"), dir: "asc" }] },
		fractions: [
			x.lit(floatLiteral(0.5), scalarTypes.float8),
			x.lit(floatLiteral(0.75), scalarTypes.float8)
		],
		outs: [statedFieldName("median"), statedFieldName("p75")],
		rule: "R29" satisfies CertificateRule,
		heading: heading(
			["account", scalarTypes.uuid],
			["median", scalarTypes.int8],
			["p75", scalarTypes.int8]
		),
		loc: undefined,
		meta: conservativeMeta
	})

	/** A heterogeneous union: two heading groups told apart by the literal discriminant `kind`. */
	const arm = (handle: "Automatic" | "Manual", withAmount: boolean) =>
		b.node({
			kind: "ProjectSet",
			input: project,
			out: [
				{
					name: statedFieldName("kind"),
					expr: x.lit({ kind: "handle", handle }, scalarTypes.kind)
				},
				{ name: statedFieldName("account"), expr: x.col(project, "account", scalarTypes.uuid) },
				...(withAmount
					? [{ name: statedFieldName("amount"), expr: x.col(project, "amount", scalarTypes.int8) }]
					: [])
			],
			heading: withAmount
				? heading(
						["kind", scalarTypes.kind],
						["account", scalarTypes.uuid],
						["amount", scalarTypes.int8]
					)
				: heading(["kind", scalarTypes.kind], ["account", scalarTypes.uuid]),
			loc: undefined,
			meta: conservativeMeta
		})
	const armA = arm("Automatic", true)
	const armM = arm("Manual", false)
	const hetero = b.node({
		kind: "Union",
		groups: [
			{
				heading: heading(
					["kind", scalarTypes.kind],
					["account", scalarTypes.uuid],
					["amount", scalarTypes.int8]
				),
				arms: [armA]
			},
			{ heading: heading(["kind", scalarTypes.kind], ["account", scalarTypes.uuid]), arms: [armM] }
		],
		discriminant: [statedFieldName("kind")],
		telling: unchosen,
		heading: heading(["kind", scalarTypes.kind], ["account", scalarTypes.uuid]),
		loc: undefined,
		meta: conservativeMeta
	})

	/**
	 * Casts, a narrowing that stands with its proof, a domain cast, a conditional, a numeric literal and the remaining
	 * literal kinds.
	 */
	const amount = x.col(match, "amount", scalarTypes.int8)
	const narrowing = castOf("int8", "int4")
	if (narrowing === undefined || !narrowing.partial) {
		throw new Error("the every-kind fixture narrows bigint into integer, a partial cast")
	}
	const exprs = b.node({
		kind: "ProjectSet",
		input: match,
		out: [
			{
				name: statedFieldName("asNumeric"),
				expr: x.spec({
					kind: "cast",
					form: "defined",
					cast: castOpOf("int8", "numeric"),
					args: [amount],
					type: scalarTypes.numeric,
					nonNull: "strict",
					volatility: "immutable"
				})
			},
			{
				name: statedFieldName("narrowed"),
				expr: x.spec({
					kind: "cast",
					form: "proved",
					cast: narrowing.id,
					args: [amount],
					type: scalarTypes.int4,
					nonNull: "strict",
					volatility: "immutable",
					proof: [
						{
							precondition: { kind: "fits" },
							premises: [
								{
									kind: "interval",
									operand: 0,
									low: { units: -100n, scale: 0 },
									high: { units: 100n, scale: 0 },
									nan: false
								}
							]
						}
					]
				})
			},
			{
				name: statedFieldName("cents"),
				expr: x.spec({
					kind: "domainCast",
					args: [amount],
					type: scalarTypes.cents,
					nonNull: "strict",
					proof: [
						{
							precondition: { kind: "domain" },
							premises: [{ kind: "checked", operand: 0, by: "write" }]
						}
					]
				})
			},
			{
				name: statedFieldName("flag"),
				expr: x.spec({
					kind: "cond",
					args: [
						positive,
						x.lit({ kind: "int", value: 1n }, scalarTypes.int4),
						x.lit({ kind: "int", value: 0n }, scalarTypes.int4)
					],
					type: scalarTypes.int4,
					nonNull: "cond"
				})
			},
			{
				name: statedFieldName("rate"),
				expr: x.lit(
					{ kind: "numeric", value: defined(DecimalText.parse("0.0145")) },
					scalarTypes.numeric
				)
			},
			{
				name: statedFieldName("label"),
				expr: x.lit({ kind: "text", value: "~tilde" }, scalarTypes.text)
			},
			{
				name: statedFieldName("nan"),
				expr: x.lit({ kind: "floatSpecial", value: "NaN" }, scalarTypes.float8)
			},
			{
				name: statedFieldName("window"),
				expr: x.lit({ kind: "range", start: 1n, end: 10n }, scalarTypes.range8)
			},
			{
				name: statedFieldName("vec"),
				expr: x.lit(
					{ kind: "vector", value: defined(VectorText.of(Float32Array.of(0.5, 0.25, 1))) },
					scalarTypes.vector3
				)
			},
			{
				name: statedFieldName("price"),
				expr: x.lit({ kind: "money", value: defined(MoneyText.parse("1999")) }, scalarTypes.money)
			},
			{
				name: statedFieldName("who"),
				expr: x.lit(
					{ kind: "uuid", value: "00000000-0000-0000-0000-000000000001" },
					scalarTypes.uuid
				)
			},
			{ name: statedFieldName("yes"), expr: x.lit({ kind: "bool", value: true }, scalarTypes.bool) }
		],
		heading: heading(
			["asNumeric", scalarTypes.numeric],
			["narrowed", scalarTypes.int4],
			["cents", scalarTypes.cents],
			["flag", scalarTypes.int4],
			["rate", scalarTypes.numeric],
			["label", scalarTypes.text],
			["nan", scalarTypes.float8],
			["window", scalarTypes.range8],
			["vec", scalarTypes.vector3],
			["price", scalarTypes.money],
			["who", scalarTypes.uuid],
			["yes", scalarTypes.bool]
		),
		loc: undefined,
		meta: conservativeMeta
	})

	const fenced = b.node({
		kind: "Step",
		input: project,
		heading: accountAmount,
		loc: undefined,
		meta: conservativeMeta
	})

	/** A declared function's rows at a value and at rows of the fenced step's accounts, read by key and amount. */
	const called = b.node({
		kind: "Call",
		function: {
			kind: "declared",
			name: "graded",
			volatility: "immutable",
			definition: functionDigest("graded", withoutSourceLocs)
		},
		args: [
			{
				kind: "value",
				name: "shift",
				expr: x.lit({ kind: "int", value: 1n }, scalarTypes.int8),
				type: scalarTypes.int8
			},
			{
				kind: "rows",
				name: "accounts",
				rows: fenced,
				columns: [
					{ name: statedFieldName("account"), type: scalarTypes.uuid },
					{ name: statedFieldName("amount"), type: scalarTypes.int8 }
				]
			}
		],
		heading: accountAmount,
		loc: undefined,
		meta: conservativeMeta
	})

	/** In allocation order, which is the order of the roots. */
	const nodes = {
		Base: task,
		Closed: closed,
		Context: context,
		InputSet: inputIds,
		Delta: delta,
		MatchRegion: match,
		Filter: filter,
		ProjectSet: project,
		SemiJoin: semi,
		AntiJoin: anti,
		MarkJoin: mark,
		Union: union,
		Intersect: intersect,
		Difference: difference,
		Take: take,
		Group: totals,
		"Base(Booking)": booking,
		Produce: produce,
		"Base(Edge seed)": edge,
		"Base(Edge step)": edgeStep,
		SelfRef: self,
		"MatchRegion(step)": step,
		Recursive: recursive,
		"Base(Doc)": doc,
		"ProjectSet(scored)": scored,
		ApproximateNearest: nearest,
		OrderedResult: ordered,
		Attach: attach,
		"Attach(array)": listed,
		Forbid: forbid,
		Window: window,
		"Window(lead)": lead,
		"Window(presence)": presence,
		OrderedSetAggregate: orderedSet,
		"ProjectSet(arm Automatic)": armA,
		"ProjectSet(arm Manual)": armM,
		"Union(hetero)": hetero,
		"ProjectSet(exprs)": exprs,
		Step: fenced,
		Call: called
	}
	return { dag: b.build(Rec.values(nodes)), nodes, params: x.params }
}
