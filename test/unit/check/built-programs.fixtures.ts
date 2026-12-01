/**
 * The programs meaning.test.ts aims each of its situations at that the planted case (generate.ts plantedCase) does not
 * hold by its fixed shape, which roundtrip.test.ts aims its rules at too: one program per situation, each a value of the program language (program.ts) over one schema
 * of three relations and their facts, so every draw of an aim reaches its situation. What each holds is read by the
 * generator's own feature functions (generate.ts programFeatures, mixedFeatures), which the property notes; a negation
 * deciding part of an answer is the property's own test (meaning.fixtures.ts negationDecides), met by the facts.
 *
 * - R(k int4, v int4) keyed by k, holding (0, 0), (1, 1) and (2, 2).
 * - E(a int4, b int4) keyed by (a, b), holding (0, 1) and (1, 2): a chain for a closure, and the a values R's
 *   negation over E removes.
 * - D(k int4, t Tick, f numeric(5,2), r int4range) keyed by k, holding (0, 1, 1.00, [0,3)) and (1, 2, 2.00, [1,4)):
 *   a domain field, a typmod field and a range, for the declared parameters, the Allen atom and the point in a range.
 */

import { type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { allenBit } from "#compiler/allen/mask.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import {
	canonicallySpelled,
	declaredParamType,
	scalarOfSpec
} from "#test/support/oracle/gen/domain.ts"
import { aggregateResult, type CompareOp } from "#test/support/oracle/gen/ops.ts"
import type {
	Comparison,
	HeadItem,
	Imported,
	Match,
	Param,
	ParamDeclaration,
	ProgramField,
	ProgramRead,
	Rule,
	Stored,
	StoredFact,
	Var
} from "#test/support/oracle/public/program.ts"
import {
	builtWithFactsGen,
	headVar,
	int4,
	intField,
	intLiteral,
	rKey,
	type ProgramSketch,
	queryRead,
	R,
	roster,
	rootOf,
	ruleOf,
	rValue,
	varOf
} from "#test/unit/check/programs.fixtures.ts"

/** The situations a built program reaches, each by the generator's feature functions or the property's own test. */
const builtSituations = [
	"arms",
	"join of matches",
	"roster match",
	"bind param",
	"negation",
	"a negation deciding part of the answer",
	"aggregate count",
	"aggregate sum",
	"aggregate min",
	"zero-column head",
	"ordered delivery",
	"an import bound to an outer variable",
	"an import bound to a parameter",
	"a negated import bound to an outer variable beside a filter",
	"a named stage",
	"a computed group key",
	"a between",
	"an in set",
	"an empty in set",
	"an empty conjunction",
	"an empty disjunction",
	"a relation param",
	"a recursive closure",
	"compare a domain field with a param",
	"bind a domain field to a param",
	"bind a numeric typmod field to a param",
	"compare a numeric typmod field with a param",
	"an Allen relation",
	"a point in a range",
	"arms differing in a literal head key"
] as const

export type BuiltSituation = (typeof builtSituations)[number]

const a = intField("a")
const b = intField("b")

/** E(a, b) keyed by both: the edges of a chain. */
const E: Stored = { kind: "stored", name: "E", fields: [a, b], primaryKey: [a, b], candidates: [] }

const tick: ProgramField = {
	name: "t",
	kind: "tick",
	type: scalarOfSpec({ carrier: "domain", name: "Tick" })
}
const fixed: ProgramField = {
	name: "f",
	kind: "fixed",
	type: scalarOfSpec({ carrier: "numericTypmod", precision: 5, scale: 2 })
}
const range: ProgramField = { name: "r", kind: "range4", type: scalarOfSpec({ carrier: "range4" }) }

/** D(k, t, f, r) keyed by k: a domain field, a typmod field and a range. */
const D: Stored = {
	kind: "stored",
	name: "D",
	fields: [rKey, tick, fixed, range],
	primaryKey: [rKey],
	candidates: []
}

const relations: Arr.NonEmptyReadonlyArray<Stored> = [R, E, D]

const int = (n: bigint): TypedLiteral => intLiteral(n)
const decimal = (text: string): TypedLiteral => ({ kind: "numeric", value: Numeric.of(text) })
const interval = (start: bigint, end: bigint): TypedLiteral => ({ kind: "range", start, end })
const fact = (...values: ReadonlyArray<TypedLiteral>): StoredFact =>
	Arr.map(values, canonicallySpelled)

const facts: ReadonlyMap<string, ReadonlyArray<StoredFact>> = new Map([
	["R", [fact(int(0n), int(0n)), fact(int(1n), int(1n)), fact(int(2n), int(2n))]],
	["E", [fact(int(0n), int(1n)), fact(int(1n), int(2n))]],
	[
		"D",
		[
			fact(int(0n), int(1n), decimal("1.00"), interval(0n, 3n)),
			fact(int(1n), int(2n), decimal("2.00"), interval(1n, 4n))
		]
	]
])

/** A case of `reads` over the schema and its facts. */
const built = (...reads: Arr.NonEmptyReadonlyArray<ProgramRead>): Gen<ProgramSketch> =>
	builtWithFactsGen(relations, facts, reads)

/** A variable of each id, by field. */
const x0 = varOf(0, rKey)
const x1 = varOf(1, rValue)
const x3 = varOf(3, rValue)

/** A match of `source` binding each pair's field to its variable. */
const matchOf = (
	source: Match<never>["source"],
	pairs: Arr.NonEmptyReadonlyArray<readonly [ProgramField, Var]>
): Match<never> => ({
	source,
	bindings: Arr.map(pairs, ([field, x]) => ({ field, operand: { kind: "var", var: x } }))
})

/** R{k: x0, v: x1}: every fact of R. */
const everyR = matchOf(R, [
	[rKey, x0],
	[rValue, x1]
])

/** A query read of one rule, delivered as a set. */
const read = (rule: Rule<never>, params: ReadonlyArray<Param>): ProgramRead =>
	queryRead(rootOf(rule), params, [])

/** A parameter of `type` holding `value`, declared by `declaration`. */
const paramOf = (
	name: string,
	type: ScalarType,
	value: TypedLiteral,
	declaration: ParamDeclaration
): Param => ({ name, type: declaredParamType(type), value, declaration })

/** A parameter declared by its field's own descriptor. */
const fieldParam = (name: string, field: ProgramField, value: TypedLiteral): Param =>
	paramOf(name, field.type, value, { kind: "field", field })

/** A comparison of a variable with a literal. */
const compareLiteral = (op: CompareOp, left: Var, literal: TypedLiteral): Comparison => ({
	op,
	left,
	right: { kind: "literal", literal }
})

/** The rule R{k: x0, v: x1} find {k: x0} with `extra` changed. */
const overR = (extra: Partial<Rule<never>>): Rule<never> => ({
	...ruleOf([everyR], [headVar(x0)], []),
	...extra
})

/** The first read every import case imports: R{k: p0, v: x1} find {v: x1}, its key bound to a parameter. */
const p0 = paramOf("p0", int4, int(1n), { kind: "base" })
const importable = read(
	ruleOf(
		[
			{
				source: R,
				bindings: [
					{ field: rKey, operand: { kind: "param", param: p0 } },
					{ field: rValue, operand: { kind: "var", var: x1 } }
				]
			}
		],
		[headVar(x1)],
		[]
	),
	[p0]
)
const importedV: ProgramField = { name: "v", kind: "int4", type: int4 }

/** The import of read 0, its parameter bound to `to`. */
const importOf = (to: Imported["binds"][number]["to"]): Imported => {
	const first = importable.kind === "query" ? importable.query : undefined
	if (first === undefined) {
		throw new Error("read 0 is a query read")
	}
	return {
		kind: "import",
		read: 0,
		query: { ...first, attachments: [] },
		fields: [importedV],
		binds: [{ param: p0, to }]
	}
}

/** Two arms over R, delivering k, each with `literal` at the head key `side` where one is given. */
const twoArms = (sides: readonly [TypedLiteral, TypedLiteral] | undefined): ProgramRead => {
	const arm = (literal: TypedLiteral | undefined): Rule<never> =>
		ruleOf(
			[everyR],
			[
				headVar(x0),
				...(literal === undefined
					? []
					: [{ kind: "literal", name: "side", literal, type: int4 } satisfies HeadItem])
			],
			[]
		)
	const [first, second] = sides ?? [undefined, undefined]
	const root = rootOf(arm(first))
	return queryRead({ ...root, arms: [arm(first), arm(second)] }, [], [])
}

/** An aggregate over R grouped by v, its one aggregate `item`. */
const grouped = (item: HeadItem): ProgramRead => read(ruleOf([everyR], [headVar(x1), item], []), [])

/** D{k: x0, t: tv, f: fv, r: rv}, every fact of D. */
const tv = varOf(10, tick)
const fv = varOf(11, fixed)
const rv = varOf(12, range)
const everyD = matchOf(D, [
	[rKey, x0],
	[tick, tv],
	[fixed, fv],
	[range, rv]
])

/** D's match with its field `at` bound to the parameter `param` in place of its variable. */
const dBoundAt = (at: ProgramField, param: Param): Match<never> => ({
	source: D,
	bindings: Arr.map(everyD.bindings, (binding) =>
		binding.field === at ? { field: at, operand: { kind: "param", param } } : binding
	)
})

/**
 * Each situation's program: where the generator's feature functions note it (generate.ts ruleFeatures, sourceFeatures,
 * queryFeatures, programFeatures), or, for the deciding negation, the property's own test over R's facts.
 */
export const builtOf: { readonly [S in BuiltSituation]: Gen<ProgramSketch> } = {
	arms: built(twoArms(undefined)),
	"join of matches": built(
		read(
			ruleOf(
				[
					everyR,
					matchOf(R, [
						[rKey, x1],
						[rValue, x3]
					])
				],
				[headVar(x0)],
				[]
			),
			[]
		)
	),
	"roster match": built(
		read(
			ruleOf(
				[matchOf(roster, [[roster.id, varOf(4, roster.id)]])],
				[headVar(varOf(4, roster.id))],
				[]
			),
			[]
		)
	),
	"bind param": built(
		read(
			ruleOf(
				[
					{
						source: R,
						bindings: [
							{ field: rKey, operand: { kind: "param", param: p0 } },
							{ field: rValue, operand: { kind: "var", var: x1 } }
						]
					}
				],
				[headVar(x1)],
				[]
			),
			[p0]
		)
	),
	/** R's keys E's sources do not hold: 2 of 0, 1 and 2, where without the negation every key. */
	negation: built(
		read(overR({ negations: [{ source: E, bindings: [{ field: a, var: x0 }] }] }), [])
	),
	"a negation deciding part of the answer": built(
		read(overR({ negations: [{ source: E, bindings: [{ field: a, var: x0 }] }] }), [])
	),
	"aggregate count": built(
		grouped({ kind: "count", name: "n", type: aggregateResult("count", undefined) })
	),
	"aggregate sum": built(
		grouped({
			kind: "fold",
			name: "s",
			fn: "sum",
			arg: { kind: "var", var: x0 },
			type: aggregateResult("sum", int4)
		})
	),
	"aggregate min": built(
		grouped({
			kind: "fold",
			name: "m",
			fn: "min",
			arg: { kind: "var", var: x0 },
			type: aggregateResult("min", int4)
		})
	),
	"zero-column head": built(read(ruleOf([everyR], [], []), [])),
	"ordered delivery": built(
		queryRead(
			{
				...rootOf(ruleOf([everyR], [headVar(x0)], [])),
				delivery: {
					kind: "ordered",
					order: [{ column: { name: "k", type: int4 }, dir: "asc" }],
					pageSize: 10
				}
			},
			[],
			[]
		)
	),
	"an import bound to an outer variable": built(
		importable,
		read(
			ruleOf(
				[everyR, matchOf(importOf({ kind: "var", var: x0 }), [[importedV, x3]])],
				[headVar(x0)],
				[]
			),
			[]
		)
	),
	"an import bound to a parameter": (() => {
		const p1 = paramOf("p1", int4, int(2n), { kind: "base" })
		return built(
			importable,
			read(
				ruleOf(
					[matchOf(importOf({ kind: "param", param: p1 }), [[importedV, x3]])],
					[headVar(x3)],
					[]
				),
				[p1]
			)
		)
	})(),
	/** R's keys whose v is at least 0 that no fact of R keyed by the key holds as v: 0, 1 and 2 each hold their own. */
	"a negated import bound to an outer variable beside a filter": built(
		importable,
		read(
			overR({
				where: [compareLiteral("ge", x1, int(0n))],
				negations: [
					{ source: importOf({ kind: "var", var: x0 }), bindings: [{ field: importedV, var: x1 }] }
				]
			}),
			[]
		)
	),
	"a named stage": built(
		queryRead(
			{ ...rootOf(ruleOf([everyR], [headVar(x0)], [])), stage: { kind: "named", name: "stage0" } },
			[],
			[]
		)
	),
	"a computed group key": built(
		read(
			ruleOf(
				[everyR],
				[
					{
						kind: "computed",
						name: "g",
						term: { kind: "cond", arg: x1, op: "ge", than: int(1n), otherwise: int(0n) },
						type: int4
					},
					{ kind: "count", name: "n", type: aggregateResult("count", undefined) }
				],
				[]
			),
			[]
		)
	),
	"a between": built(
		read(
			overR({
				between: [
					{
						left: x1,
						low: { kind: "literal", literal: int(0n) },
						high: { kind: "literal", literal: int(1n) }
					}
				]
			}),
			[]
		)
	),
	"an in set": built(read(overR({ inSets: [{ left: x1, values: [int(0n), int(2n)] }] }), [])),
	"an empty in set": built(read(overR({ inSets: [{ left: x1, values: [] }] }), [])),
	"an empty conjunction": built(read(overR({ connectives: [{ kind: "and", args: [] }] }), [])),
	"an empty disjunction": built(read(overR({ connectives: [{ kind: "or", args: [] }] }), [])),
	"a relation param": (() => {
		const relation = {
			name: "rel1_0",
			relation: R,
			rows: [
				[int(0n), int(1n)],
				[int(5n), int(6n)]
			]
		}
		return built(
			queryRead(
				rootOf(
					ruleOf(
						[
							matchOf({ kind: "relation param", param: relation, fields: R.fields }, [
								[rKey, x0],
								[rValue, x1]
							])
						],
						[headVar(x0)],
						[]
					)
				),
				[],
				[relation]
			)
		)
	})(),
	"a recursive closure": (() => {
		const src = intField("src")
		const dst = intField("dst")
		const closure = {
			kind: "closure",
			name: "Closure",
			edge: E,
			from: a,
			to: b,
			fields: [src, dst]
		} as const
		const s = varOf(5, src)
		const d = varOf(6, dst)
		return built(
			read(
				ruleOf(
					[
						matchOf(closure, [
							[src, s],
							[dst, d]
						])
					],
					[headVar(s), headVar(d)],
					[]
				),
				[]
			)
		)
	})(),
	"compare a domain field with a param": (() => {
		const p = fieldParam("pt", tick, int(1n))
		return built(
			read(
				ruleOf(
					[everyD],
					[headVar(x0)],
					[{ op: "eq", left: tv, right: { kind: "param", param: p } }]
				),
				[p]
			)
		)
	})(),
	"bind a domain field to a param": (() => {
		const p = fieldParam("pt", tick, int(2n))
		return built(read(ruleOf([dBoundAt(tick, p)], [headVar(x0)], []), [p]))
	})(),
	"bind a numeric typmod field to a param": (() => {
		const p = fieldParam("pf", fixed, decimal("1.00"))
		return built(read(ruleOf([dBoundAt(fixed, p)], [headVar(x0)], []), [p]))
	})(),
	"compare a numeric typmod field with a param": (() => {
		const p = fieldParam("pf", fixed, decimal("1.50"))
		return built(
			read(
				ruleOf(
					[everyD],
					[headVar(x0)],
					[{ op: "ge", left: fv, right: { kind: "param", param: p } }]
				),
				[p]
			)
		)
	})(),
	/** D's pairs of ranges the first overlaps: [0,3) and [1,4). */
	"an Allen relation": (() => {
		const k2 = varOf(13, rKey)
		const r2 = varOf(14, range)
		return built(
			read(
				{
					...ruleOf(
						[
							everyD,
							matchOf(D, [
								[rKey, k2],
								[range, r2]
							])
						],
						[headVar(x0), { kind: "var", name: "k2", var: k2 }],
						[]
					),
					allens: [{ left: rv, mask: allenBit("overlaps"), right: r2 }]
				},
				[]
			)
		)
	})(),
	/** D's keys within their own range: 0 in [0,3), 1 in [1,4). */
	"a point in a range": built(
		read({ ...ruleOf([everyD], [headVar(x0)], []), pointIns: [{ point: x0, range: rv }] }, [])
	),
	"arms differing in a literal head key": built(twoArms([int(0n), int(1n)]))
}
