/**
 * What reference-faults.test.ts reads: DAGs a fault of the evaluator or of the DAG shapes, each with what the reference
 * makes of it; valid DAGs over a case PostgreSQL raises an error on, each with what the reference makes of it; and
 * pairs of variant operations, each with the identities the reference gives them in a declined term.
 */

import { defined } from "@bjornpagen/testing/assert"
import { Result, String as Str } from "effect"
import { ParamId } from "#compiler/core/ids.ts"
import { floatLiteral } from "#compiler/ir/carriers.ts"
import { DecimalText } from "#compiler/ir/decimal.ts"
import { OpId, rangeOp, type VariantOp } from "#compiler/ir/expr.ts"
import {
	conservativeMeta,
	type Heading,
	headingOrder,
	type RelNode,
	unchosen
} from "#compiler/ir/rel.ts"
import type { ValueIdentity } from "#test/support/kernel/identity.ts"
import { boolType, int4Type, int8Type } from "#test/support/oracle/gen/domain.ts"
import type { LiteralRow } from "#test/support/oracle/gen/facts.ts"
import type { GenParam } from "#test/support/oracle/gen/query.ts"
import { schemaName } from "#test/support/oracle/gen/schema.ts"
import { noBindings, Reference, unobserved } from "#test/support/oracle/reference/evaluate.ts"
import { noFunctions } from "#test/support/oracle/reference/functions.ts"
import { ReferenceUnsupported } from "#test/support/oracle/reference/values.ts"
import { Q, T } from "#test/support/unit/lower/conservative/fixtures.ts"
import type {
	faults,
	raised,
	variantDifferences
} from "#test/unit/oracle-runner/reference-faults.dictionary.ts"

/** A structural fault a DAG holds, each a defect of the DAG or of the evaluator that reads it. */
export type FaultFeature = (typeof faults)[number]

/** What the reference makes of a DAG: its root's rows, counted; a refusal of the case; or a defect, thrown. */
export type Outcome =
	| { readonly kind: "rows"; readonly count: number }
	| { readonly kind: "refused" }
	| { readonly kind: "defect" }

/** The reference's outcome at `root`, its relation parameters `params`: a refusal is ReferenceUnsupported alone. */
const outcomeAt = (q: Q, root: RelNode, params: Readonly<Record<string, GenParam>>): Outcome => {
	const ran = Result.try(
		() =>
			Reference.of(q.build(root).dag, {
				schema: { name: schemaName, relations: [], closed: [], containments: [] },
				facts: {},
				params,
				functions: noFunctions,
				observer: unobserved
			}).eval(root, noBindings).rows.length
	)
	return Result.isSuccess(ran)
		? { kind: "rows", count: ran.success }
		: ran.failure instanceof ReferenceUnsupported
			? { kind: "refused" }
			: { kind: "defect" }
}

const x: Heading = [{ name: "x", type: int4Type }]
const y: Heading = [{ name: "y", type: int4Type }]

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
			{ name: "at", type: int8Type },
			{ name: "piece", type: T.text }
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
	}
}

/** A case PostgreSQL raises an error on. */
export type RaisedFeature = (typeof raised)[number]

/** A percentile_cont over one numeric row, `text`, which it casts to float8 as it interpolates. */
const percentileOver = (text: string): Outcome => {
	const q = new Q()
	const input = q.closed(
		"Numbers",
		[{ name: "v", type: T.numeric }],
		[[{ kind: "numeric", value: defined(DecimalText.parse(text)) }]]
	)
	const root = q.node({
		kind: "OrderedSetAggregate",
		input,
		keys: [],
		fn: "percentileCont",
		op: OpId("percentile_cont(double precision,double precision)"),
		order: { keys: [{ column: "v", dir: "asc" }] },
		fractions: [q.lit(floatLiteral(0.5), T.float8)],
		outs: ["p"],
		rule: "R29",
		heading: [{ name: "p", type: T.float8 }],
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
	const identity = (op: VariantOp): ValueIdentity =>
		reference.termOf(
			q.b.expr({
				kind: "variant",
				op,
				args: [q.int(1, int4Type)],
				type: int4Type,
				nonNull: "strict"
			}),
			noBindings
		)
	return [identity(pair[0]), identity(pair[1])]
}
