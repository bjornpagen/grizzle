/**
 * What reference-faults.test.ts reads: DAGs a fault of the evaluator or of the DAG shapes, each with what the reference
 * makes of it; valid DAGs over a case PostgreSQL raises an error on, each with what the reference makes of it; pairs of
 * variant operations, each with the identities the reference gives them in a declined term; a window's aggregate over
 * its whole partition beside its group's over the same rows; and ordered-set aggregates whose value PostgreSQL's sort
 * leaves undetermined, each with what the reference makes of it.
 */

import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Result, String as Str } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { ParamId } from "#compiler/core/ids.ts"
import { floatLiteral } from "#compiler/ir/carriers.ts"
import { DecimalText } from "#compiler/ir/decimal.ts"
import { type ExprSpec, OpId, rangeOp, type ScalarExpr, type VariantOp } from "#compiler/ir/expr.ts"
import {
	conservativeMeta,
	countedEvery,
	type Heading,
	headingOrder,
	type orderedSetFns,
	type RelNode,
	seriesArguments,
	seriesHeading,
	unchosen,
	type VarDecl
} from "#compiler/ir/rel.ts"
import { pairConjunct } from "#compiler/logical/join-condition.ts"
import type { ValueIdentity } from "#test/support/kernel/identity.ts"
import { boolType, int4Type, int8Type } from "#test/support/oracle/gen/domain.ts"
import type { LiteralRow } from "#test/support/oracle/gen/facts.ts"
import { aggregateOpId } from "#test/support/oracle/gen/ops.ts"
import type { GenParam } from "#test/support/oracle/gen/query.ts"
import { schemaName } from "#test/support/oracle/gen/schema.ts"
import {
	noBindings,
	Reference,
	type RelationValue,
	unobserved
} from "#test/support/oracle/reference/evaluate.ts"
import { noFunctions } from "#test/support/oracle/reference/functions.ts"
import { ReferenceUnsupported, valueIdentity } from "#test/support/oracle/reference/values.ts"
import { type AggregateSpec, Q, T } from "#test/support/unit/lower/conservative/fixtures.ts"
import type {
	faults,
	partitionAggregates,
	raised,
	undetermined,
	variantDifferences
} from "#test/unit/oracle-runner/reference-faults.dictionary.ts"

/** A structural fault a DAG holds, each a defect of the DAG or of the evaluator that reads it. */
export type FaultFeature = (typeof faults)[number]

/** What the reference makes of a DAG: its root's rows, counted; a refusal of the case; or a defect, thrown. */
type Outcome =
	| { readonly kind: "rows"; readonly count: number }
	| { readonly kind: "refused" }
	| { readonly kind: "defect" }

/** The reference's relation at `root`, its relation parameters `params`, over no stored relation or fact. */
const relationAt = (
	q: Q,
	root: RelNode,
	params: Readonly<Record<string, GenParam>>
): RelationValue =>
	Reference.of(q.build(root).dag, {
		schema: { name: schemaName, relations: [], closed: [], containments: [] },
		facts: {},
		params,
		functions: noFunctions,
		observer: unobserved
	}).eval(root, noBindings)

/** The reference's outcome at `root`, its relation parameters `params`: a refusal is ReferenceUnsupported alone. */
const outcomeAt = (q: Q, root: RelNode, params: Readonly<Record<string, GenParam>>): Outcome => {
	const ran = Result.try(() => relationAt(q, root, params).rows.length)
	return Result.isSuccess(ran)
		? { kind: "rows", count: ran.success }
		: ran.failure instanceof ReferenceUnsupported
			? { kind: "refused" }
			: { kind: "defect" }
}

const x: Heading = [{ name: statedFieldName("x"), type: int4Type }]
const y: Heading = [{ name: statedFieldName("y"), type: int4Type }]

/** One int4 fact of `value`. */
const one = (value: bigint): ReadonlyArray<LiteralRow> => [[{ kind: "int", value }]]

/** A relation parameter `r` of `heading` holding `rows`. */
const relationParam = (heading: Heading, rows: ReadonlyArray<LiteralRow>) => ({
	r: { kind: "relation", heading, rows } as const
})

/** A union of one heading group, `x`, its one arm the parameter `r` of `heading` holding `rows`. */
const unionOver = (heading: Heading, rows: ReadonlyArray<LiteralRow>): Outcome => {
	const q = new Q()
	const arm = q.input("r", heading)
	const root = q.node({
		kind: "Union",
		groups: [{ heading: x, arms: [arm] }],
		discriminant: [],
		telling: unchosen,
		heading: x,
		loc: undefined,
		meta: conservativeMeta
	})
	return outcomeAt(q, root, relationParam(heading, rows))
}

/** A token split of `text` under a separator split's heading, its place and its piece, never a token split's. */
const tokensUnderPieces = (text: string): Outcome => {
	const q = new Q()
	const root = q.node({
		kind: "Call",
		function: { kind: "split", split: { kind: "tokens" } },
		args: [
			{
				kind: "value",
				name: "text",
				expr: q.lit({ kind: "text", value: text }, T.text),
				type: T.text
			}
		],
		heading: [
			{ name: statedFieldName("at"), type: int8Type },
			{ name: statedFieldName("piece"), type: T.text }
		],
		loc: undefined,
		meta: conservativeMeta
	})
	return outcomeAt(q, root, {})
}

/** What the reference makes of each fault's DAG: every one a defect, none a refusal of the case or a set of rows. */
export const faultOutcome = (fault: FaultFeature): Outcome => {
	switch (fault) {
		case "a predicate of another carrier than a boolean": {
			const q = new Q()
			const input = q.input("r", x)
			return outcomeAt(q, q.filter(input, q.int(1, int4Type)), relationParam(x, one(1n)))
		}
		case "a heading naming a column twice": {
			const q = new Q()
			const root = q.closed(
				"Twice",
				[...x, ...x],
				[
					[
						{ kind: "int", value: 1n },
						{ kind: "int", value: 2n }
					]
				]
			)
			return outcomeAt(q, root, {})
		}
		case "a union arm without a column of the union, of no row":
			return unionOver(y, [])
		case "a union arm without a column of the union, of a row":
			return unionOver(y, one(1n))
		case "a node's rows wider than its heading": {
			const q = new Q()
			const input = q.input("r", x)
			const root = q.node({
				kind: "Filter",
				input,
				pred: q.lit({ kind: "bool", value: true }, boolType),
				heading: [],
				loc: undefined,
				meta: conservativeMeta
			})
			return outcomeAt(q, root, relationParam(x, one(1n)))
		}
		case "a range operator of one operand": {
			const q = new Q()
			const input = q.input("r", x)
			const overlaps = q.op(
				rangeOp("range_overlaps", "range8"),
				[q.lit({ kind: "range", start: 1n, end: 3n }, T.range8)],
				boolType
			)
			return outcomeAt(q, q.filter(input, overlaps), relationParam(x, one(1n)))
		}
		case "a split's heading of another column than its kind's, of a row":
			return tokensUnderPieces("a")
		case "a split's heading of another column than its kind's, of no row":
			return tokensUnderPieces("")
		case "an occurrence binding a column its source lacks, of no row": {
			const q = new Q()
			const v: VarDecl = { id: q.b.ids.var(), name: statedFieldName("y"), type: int4Type }
			const root = q.node({
				kind: "MatchRegion",
				scope: q.b.ids.scope(),
				vars: [v],
				occurrences: [
					{
						id: q.b.ids.occurrence(),
						source: q.input("r", x),
						bindings: [{ column: statedFieldName("y"), var: v }],
						constants: []
					}
				],
				equalities: [],
				correlated: [],
				heading: y,
				loc: undefined,
				meta: conservativeMeta
			})
			return outcomeAt(q, root, relationParam(x, []))
		}
		case "an anti-join's pair naming a column its right side lacks, of no row on that side": {
			const q = new Q()
			const left = q.input("r", x)
			const right = q.closed("None", y, [])
			const root = q.node({
				kind: "AntiJoin",
				left,
				right,
				on: [
					pairConjunct(
						(spec) => q.b.expr(spec),
						left,
						statedFieldName("x"),
						{ id: right.id, heading: [{ name: statedFieldName("z"), type: int4Type }] },
						statedFieldName("z")
					)
				],
				heading: x,
				loc: undefined,
				meta: conservativeMeta
			})
			return outcomeAt(q, root, relationParam(x, one(1n)))
		}
		case "a sum over a carrier no sum takes": {
			const q = new Q()
			const input = q.closed(
				"Words",
				[{ name: statedFieldName("w"), type: T.text }],
				[[{ kind: "text", value: "a" }]]
			)
			const root = q.group(
				input,
				["w"],
				[],
				[{ name: "total", fn: "sum", op: "sum(text)", args: ["w"], type: T.text }],
				conservativeMeta
			)
			return outcomeAt(q, root, {})
		}
		case "a series of one end": {
			const q = new Q()
			const root = q.node({
				kind: "Call",
				function: { kind: "series" },
				args: [
					{
						kind: "value",
						name: seriesArguments.low,
						expr: q.lit({ kind: "int", value: 1n }, int8Type),
						type: int8Type
					}
				],
				heading: [{ name: statedFieldName(seriesHeading.at), type: int8Type }],
				loc: undefined,
				meta: conservativeMeta
			})
			return outcomeAt(q, root, {})
		}
	}
}

/** A case PostgreSQL raises an error on. */
export type RaisedFeature = (typeof raised)[number]

/** A percentile_cont over one numeric row, `text`, which it casts to float8 as it interpolates. */
const percentileOver = (text: string): Outcome => {
	const q = new Q()
	const input = q.closed(
		"Numbers",
		[{ name: statedFieldName("v"), type: T.numeric }],
		[[{ kind: "numeric", value: defined(DecimalText.parse(text)) }]]
	)
	const root = q.node({
		kind: "OrderedSetAggregate",
		input,
		keys: [],
		fn: "percentileCont",
		op: OpId("percentile_cont(double precision,double precision)"),
		order: { keys: [{ column: statedFieldName("v"), dir: "asc" }] },
		fractions: [q.lit(floatLiteral(0.5), T.float8)],
		outs: [statedFieldName("p")],
		rule: "R29",
		heading: [{ name: statedFieldName("p"), type: T.float8 }],
		loc: undefined,
		meta: conservativeMeta
	})
	return outcomeAt(q, root, {})
}

/**
 * What the reference makes of each case PostgreSQL raises an error on: every one a refusal of the case, which a suite
 * skips, never a set of rows PostgreSQL does not deliver.
 */
export const raisedOutcome = (error: RaisedFeature): Outcome => {
	switch (error) {
		case "a numeric beyond float8's range":
			return percentileOver(`1${Str.repeat(400)("0")}`)
		case "a nonzero numeric nearer zero than float8's least":
			return percentileOver(`0.${Str.repeat(399)("0")}1`)
		case "a negative take bound": {
			const q = new Q()
			const input = q.input("r", x)
			const root = q.take(
				input,
				headingOrder(x),
				{ kind: "param", param: ParamId("k") },
				[],
				conservativeMeta
			)
			return outcomeAt(q, root, {
				...relationParam(x, one(1n)),
				k: { kind: "scalar", type: int8Type, value: { kind: "int", value: -1n } }
			})
		}
	}
}

/** What tells two variant operations apart. */
export type VariantFeature = (typeof variantDifferences)[number]

/** Two variant operations a variant's type alone does not tell apart, over one operand at one type. */
type VariantPair = readonly [VariantOp, VariantOp]

/** The two variant operations `difference` tells apart, alike in every other field. */
const variantPair = (difference: VariantFeature): VariantPair => {
	switch (difference) {
		case "the tag and the digest":
			return [{ kind: "tag" }, { kind: "digest" }]
		case "two fields of one arm":
			return [
				{ kind: "field", handle: "a", field: "x" },
				{ kind: "field", handle: "a", field: "y" }
			]
		case "one field of two arms":
			return [
				{ kind: "field", handle: "a", field: "x" },
				{ kind: "field", handle: "b", field: "x" }
			]
		case "two arms made":
			return [
				{ kind: "make", handle: "a" },
				{ kind: "make", handle: "b" }
			]
		case "a field and a make of one arm":
			return [
				{ kind: "field", handle: "a", field: "x" },
				{ kind: "make", handle: "a" }
			]
	}
}

/**
 * The identities the reference gives the two operations `difference` tells apart in a declined term (Reference
 * termOf), each over the operand 1 at int4 and of type int4: the scalar evaluator evaluates no variant operation, so
 * each is an operation's identity, never a stated value's.
 */
export const variantIdentities = (
	difference: VariantFeature
): readonly [ValueIdentity, ValueIdentity] => {
	const pair = variantPair(difference)
	const q = new Q()
	const reference = Reference.of(q.build(q.closed("None", [], [])).dag, {
		schema: { name: schemaName, relations: [], closed: [], containments: [] },
		facts: {},
		params: {},
		functions: noFunctions,
		observer: unobserved
	})
	/** The operation over the operand 1, its non-null proof its kind's: a field of an arm's "arm", every other's "strict". */
	const spec = (op: VariantOp): ExprSpec => {
		const args: readonly [ScalarExpr] = [q.int(1, int4Type)]
		switch (op.kind) {
			case "tag":
			case "digest":
				return { kind: "variant", op, args, type: int4Type, nonNull: "strict" }
			case "field":
				return { kind: "variant", op, args, type: int4Type, nonNull: "arm" }
			case "make":
				return { kind: "variant", op, args, type: int4Type, nonNull: "strict" }
		}
	}
	const identity = (op: VariantOp): ValueIdentity =>
		reference.termOf(q.b.expr(spec(op)), noBindings)
	return [identity(pair[0]), identity(pair[1])]
}

/** A window function a group computes as well, over a whole partition. */
export type PartitionAggregate = (typeof partitionAggregates)[number]

/** The window's value at each of its rows and the group's one value, each by its identity at its column's type. */
interface PartitionValues {
	readonly window: ReadonlyArray<ValueIdentity>
	readonly group: ReadonlyArray<ValueIdentity>
}

/** The column of each value aggregated: numeric(10,2), whose typmod a value's column holds it at. */
const amount: Heading = [{ name: statedFieldName("v"), type: T.numeric10_2 }]

/**
 * Two amounts, 0.01 and 0.02, whose exact mean, 0.015, its column's numeric(10,2) holds as 0.02: the column's typmod
 * tells a value at its column's type from the aggregate's own.
 */
const amounts = (q: Q): RelNode =>
	q.closed(
		"Amounts",
		amount,
		Arr.map(["0.01", "0.02"], (text) => [
			{ kind: "numeric", value: defined(DecimalText.parse(text)) }
		])
	)

/**
 * `fn` over two amounts, as a window over its whole partition (no partition key, order or frame, R28) and as a group
 * of no key, each out column of the aggregate's type, numeric(10,2) for all but count's int8: the window's value at
 * each of its two rows, and the group's at its one.
 */
export const partitionValues = (fn: PartitionAggregate): PartitionValues => {
	const type = fn === "count" ? int8Type : T.numeric10_2
	const op = aggregateOpId(fn, fn === "count" ? undefined : T.numeric10_2)
	const windowed = new Q()
	const input = amounts(windowed)
	const window = windowed.node({
		kind: "Window",
		input,
		partition: [],
		order: { keys: [] },
		...(fn === "count"
			? { fn, args: [], counted: countedEvery }
			: { fn, args: [windowed.col(input, "v")] }),
		op,
		frame: undefined,
		out: statedFieldName("a"),
		rule: "R28",
		heading: [...amount, { name: statedFieldName("a"), type }],
		loc: undefined,
		meta: conservativeMeta
	})
	const grouped = new Q()
	const aggregate: AggregateSpec =
		fn === "count"
			? { name: "a", fn, op, type, args: [], counted: countedEvery }
			: { name: "a", fn, op, type, args: ["v"] }
	const group = grouped.group(amounts(grouped), ["v"], [], [aggregate], conservativeMeta)
	const at = (relation: RelationValue, index: number): ReadonlyArray<ValueIdentity> =>
		Arr.map(relation.rows, (row) => valueIdentity(defined(row[index], `the aggregate ${fn}`), type))
	return {
		window: at(relationAt(windowed, window, {}), 1),
		group: at(relationAt(grouped, group, {}), 0)
	}
}

/** An ordered-set aggregate whose value PostgreSQL's sort leaves undetermined. */
export type UndeterminedFeature = (typeof undetermined)[number]

/** Each case's aggregate: its function, its overload, and its fractions, none for mode. */
const undeterminedCall = (
	feature: UndeterminedFeature
): {
	readonly fn: (typeof orderedSetFns)[number]
	readonly op: string
	readonly fractions: ReadonlyArray<number>
} => {
	switch (feature) {
		case "a mode over a run of -0 and +0":
			return { fn: "mode", op: "mode(anyelement)", fractions: [] }
		case "a percentile_disc picking among -0 and +0":
			return {
				fn: "percentileDisc",
				op: "percentile_disc(double precision,anyelement)",
				fractions: [0.5]
			}
		case "a percentile_cont at a position among -0 and +0":
			return {
				fn: "percentileCont",
				op: "percentile_cont(double precision,double precision)",
				fractions: [0]
			}
	}
}

/**
 * What the reference makes of each ordered-set aggregate over the float8 rows -0 and +0, which compare equal and are
 * two members, its value one of them read alone: a refusal of the case, since PostgreSQL's sort may place either where
 * the aggregate reads.
 */
export const undeterminedOutcome = (feature: UndeterminedFeature): Outcome => {
	const { fn, op, fractions } = undeterminedCall(feature)
	const q = new Q()
	const heading: Heading = [{ name: statedFieldName("v"), type: T.float8 }]
	const outs = fn === "mode" ? [statedFieldName("m")] : [statedFieldName("p")]
	const root = q.node({
		kind: "OrderedSetAggregate",
		input: q.input("r", heading),
		keys: [],
		fn,
		op: OpId(op),
		order: { keys: [{ column: statedFieldName("v"), dir: "asc" }] },
		fractions: Arr.map(fractions, (f) => q.lit(floatLiteral(f), T.float8)),
		outs,
		rule: "R29",
		heading: Arr.map(outs, (name) => ({ name, type: T.float8 })),
		loc: undefined,
		meta: conservativeMeta
	})
	return outcomeAt(q, root, {
		r: { kind: "relation", heading, rows: [[floatLiteral(-0)], [floatLiteral(0)]] }
	})
}
