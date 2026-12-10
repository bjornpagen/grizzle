import { defined } from "@bjornpagen/testing/assert"
import { aimed, type Gen, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import type { Budget, Case, Kept, Kill } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Record as Rec } from "effect"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { ParamId } from "#compiler/core/ids.ts"
import { DecimalText } from "#compiler/ir/decimal.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import { conservativeMeta, type RelNode } from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import {
	closureOf,
	compared,
	contained,
	containedFacts,
	counted,
	everyColumn,
	inputRead,
	K0,
	keyedInts,
	R0,
	R1,
	rosterRegion,
	rowsOf,
	shaped,
	smallEverywhere,
	smallInt,
	storedInt
} from "#test/pg/oracle/shaped.ts"
import { type ConservativeFeature, caseFeatures, operatorKinds } from "#test/pg/oracle/support.ts"
import type { QueryCase } from "#test/support/oracle/gen/case.ts"
import {
	boolType,
	canonicallySpelled,
	fixedTypmod,
	float8Type,
	int4Type,
	int8Type,
	scalarOfSpec,
	type SpelledValue,
	spelledAt,
	twinsOf
} from "#test/support/oracle/gen/domain.ts"
import { compareOpId } from "#test/support/oracle/gen/ops.ts"
import { type GenRelation } from "#test/support/oracle/gen/schema.ts"
import {
	conservative,
	oracleProperty,
	printOutcome,
	PropertyFailed,
	reference,
	runOracle
} from "#test/support/oracle/runner.ts"
import { Q } from "#test/support/unit/lower/conservative/fixtures.ts"

/**
 * The features the gate's population must contain: what its cases exercise, what only the real installer adds to their
 * plans, and "nonempty": a case whose conservative run delivered a row.
 */
export const conservativeSituations = [
	"relations:1",
	"relations:2",
	"relations:3",
	"relations:4",
	"composite primary key",
	"candidate key",
	"composite candidate key",
	"pure set",
	"closed roster",
	"containment",
	"NaN fact",
	"-0 fact",
	"scaled numeric fact",
	"numeric spelling mismatch",
	"supplementary-plane text fact",
	...operatorKinds,
	"scalar parameter",
	"relation parameter",
	"parameter take bound",
	"nested attach",
	"text domain",
	"deferred foreign key",
	"nonempty",
	"facts reordered",
	"a fact respelled"
] as const satisfies ReadonlyArray<ConservativeFeature>

/** A situation the gate's population must reach. */
type ConservativeSituation = (typeof conservativeSituations)[number]

const R2 = keyedInts("R2", ["a", "b"])
const R3 = keyedInts("R3", ["a", "b"])

/** R0's (k, a). */
const keyAndA = (q: Q, base: (name: string) => RelNode, name: string): RelNode =>
	q.region([{ source: base(name), bind: { k: "k", a: "a" }, constants: {} }])

/** R0 read whole, among `relations`: a case over as many relations, every row of R0 delivered. */
const readR0Among = (relations: ReadonlyArray<GenRelation>): Gen<QueryCase> =>
	shaped({ relations, build: (q, base) => ({ root: everyColumn(q, base) }) })

/** A relation of integers keyed by `primaryKey`, with the candidate keys `keys`. */
const relationOf = (
	columns: ReadonlyArray<string>,
	primaryKey: ReadonlyArray<string>,
	keys: ReadonlyArray<ReadonlyArray<string>>
): GenRelation => ({
	name: "R0",
	columns: Arr.map(columns, (c) => ({ name: statedFieldName(c), type: int4Type })),
	primaryKey: Arr.map(primaryKey, (c) => statedFieldName(c)),
	keys: Arr.map(keys, (k) => Arr.map(k, (c) => statedFieldName(c))),
	mutable: false
})

/**
 * R0 of `relation`'s columns, read whole: row i's every key column is i, so every key holds, and its other columns
 * drawn.
 */
const keyedRead = (relation: GenRelation): Gen<QueryCase> => {
	const keyed = new Set([...relation.primaryKey, ...relation.keys.flat()])
	return shaped({
		relations: [relation],
		facts: (source) => ({
			R0: Array.from({ length: source.draw(int(1, 4)) }, (_, i) =>
				Arr.map(relation.columns, (c) => (keyed.has(c.name) ? storedInt(i) : source.draw(smallInt)))
			)
		}),
		build: (q, base) => ({
			root: q.region([
				{
					source: base("R0"),
					bind: Rec.fromEntries(Arr.map(relation.columns, (c) => [c.name, c.name] as const)),
					constants: {}
				}
			])
		})
	})
}

/** R0(k, x) of one column of `type`, holding `value` beside drawn integers' rows, read whole. */
const holding = (type: ScalarType, value: Gen<SpelledValue>): Gen<QueryCase> => {
	const relation: GenRelation = {
		name: "R0",
		columns: [
			{ name: statedFieldName("k"), type: int4Type },
			{ name: statedFieldName("x"), type }
		],
		primaryKey: [statedFieldName("k")],
		keys: [],
		mutable: false
	}
	return shaped({
		relations: [relation],
		facts: (source) => ({ R0: [[storedInt(0), source.draw(value)]] }),
		build: (q, base) => ({
			root: q.region([{ source: base("R0"), bind: { k: "k", x: "x" }, constants: {} }])
		})
	})
}

const float8Special =
	(value: "NaN" | "-0"): Gen<SpelledValue> =>
	() =>
		canonicallySpelled({ kind: "floatSpecial", value })

/** numeric(5, 2), whose values have twin spellings: 1 stored as 1.0 or 1.00 among them. */
const scaledNumeric: ScalarType = scalarOfSpec({ carrier: "numericTypmod", ...fixedTypmod })

const one: TypedLiteral = { kind: "numeric", value: defined(DecimalText.parse("1")) }

/** The value 1 of numeric(5, 2) in one of its twin spellings, drawn. */
const scaledOne: Gen<SpelledValue> = (source) =>
	spelledAt(scaledNumeric, one, source.draw(int(1, twinsOf(scaledNumeric, one).length)))

/** R0's numeric x stored as a twin of 1, filtered to x = 1: an operand that equals the stored value spelled otherwise. */
const spellingMismatch: Gen<QueryCase> = (source) => {
	const relation: GenRelation = {
		name: "R0",
		columns: [
			{ name: statedFieldName("k"), type: int4Type },
			{ name: statedFieldName("x"), type: scaledNumeric }
		],
		primaryKey: [statedFieldName("k")],
		keys: [],
		mutable: false
	}
	return shaped({
		relations: [relation],
		facts: (s) => ({ R0: [[storedInt(0), s.draw(scaledOne)]] }),
		build: (q, base) => {
			const region = q.region([{ source: base("R0"), bind: { k: "k", x: "x" }, constants: {} }])
			return {
				root: q.filter(
					region,
					q.op(
						compareOpId(scaledNumeric, "eq"),
						[q.col(region, "x"), q.lit(one, scaledNumeric)],
						boolType
					)
				)
			}
		}
	})(source)
}

/** The generators' bounded text, a structural text domain the installer adds. */
const boundedText: ScalarType = scalarOfSpec({ carrier: "text" })

/** A text of one supplementary-plane character, outside the Basic Multilingual Plane. */
const supplementary: Gen<SpelledValue> = () =>
	canonicallySpelled({ kind: "text", value: "\u{1F600}" })

/** R0's total order: by k, then a, then b. */
const byEveryColumn = {
	keys: [
		{ column: statedFieldName("k"), dir: "asc" },
		{ column: statedFieldName("a"), dir: "asc" },
		{ column: statedFieldName("b"), dir: "asc" }
	]
} as const

/** R0's first rows, as many as the parameter n, drawn, says. */
const paramTake: Gen<QueryCase> = (source) => {
	const n = BigInt(source.draw(int(0, 3)))
	return shaped({
		relations: [R0],
		build: (q, base) => ({
			root: q.take(
				everyColumn(q, base),
				byEveryColumn,
				{ kind: "param", param: ParamId("n") },
				[],
				conservativeMeta
			),
			params: { n: { kind: "scalar", type: int8Type, value: { kind: "int", value: n } } }
		})
	})(source)
}

/** R0's rows whose a equals the parameter p, drawn. */
const scalarParam: Gen<QueryCase> = (source) => {
	const p = source.draw(smallInt).literal
	return shaped({
		relations: [R0],
		build: (q, base) => {
			const region = everyColumn(q, base)
			return {
				root: q.filter(region, compared(q, region, "a", "eq", q.param("p", int4Type, "compare"))),
				params: { p: { kind: "scalar", type: int4Type, value: p } }
			}
		}
	})(source)
}

/** Each row of R0 with the rows of R1 whose a is its k, each with the rows of R2 whose a is its k: attachments nested. */
const nestedAttach = shaped({
	relations: [R0, R1, R2],
	build: (q, base) => ({
		root: q.attach(
			everyColumn(q, base),
			q.attach(
				keyAndA(q, base, "R1"),
				keyAndA(q, base, "R2"),
				"grandchildren",
				[["k", "a"]],
				"array",
				undefined
			),
			"children",
			[["k", "a"]],
			"array",
			undefined
		)
	})
})

/** R1 read, every a of which R0 keys: a containment, installed as a deferred foreign key. */
const containedRead = shaped({
	relations: [R0, R1],
	containments: [contained],
	facts: containedFacts,
	build: (q, base) => ({ root: keyAndA(q, base, "R1") })
})

/** Two regions of the same heading, R0's (k, a) and R1's, under `combine`. */
const twoReads = (combine: (q: Q, left: RelNode, right: RelNode) => RelNode): Gen<QueryCase> =>
	shaped({
		relations: [R0, R1],
		build: (q, base) => ({ root: combine(q, keyAndA(q, base, "R0"), keyAndA(q, base, "R1")) })
	})

/**
 * The case built to reach each situation of the gate, on every draw: a case over one to four relations, each key
 * shape, a roster, a containment, each stored value the population draws rarely, each operator over integer relations
 * keyed by k, each parameter, nested attachments, the installer's text domain and deferred foreign key (a containment's),
 * a delivered row, facts in another order (a relation of two rows or more) and a value in another spelling (a twin of
 * 1). The anti-join reads R0 nonempty, so a semi-join in its place delivers what it must not. A situation with no case
 * here does not compile.
 */
const conservativeAims: { readonly [S in ConservativeSituation]: Gen<QueryCase> } = {
	"relations:1": readR0Among([R0]),
	"relations:2": readR0Among([R0, R1]),
	"relations:3": readR0Among([R0, R1, R2]),
	"relations:4": readR0Among([R0, R1, R2, R3]),
	"composite primary key": keyedRead(relationOf(["a", "b", "c"], ["a", "b"], [])),
	"candidate key": keyedRead(relationOf(["a", "k", "b"], ["k"], [["a"]])),
	"composite candidate key": keyedRead(relationOf(["a", "k", "b"], ["k"], [["a", "b"]])),
	"pure set": keyedRead(relationOf(["a", "b"], ["a", "b"], [])),
	"closed roster": shaped({
		relations: [R0],
		closed: [K0],
		build: (q) => ({ root: rosterRegion(q) })
	}),
	containment: containedRead,
	"NaN fact": holding(float8Type, float8Special("NaN")),
	"-0 fact": holding(float8Type, float8Special("-0")),
	"scaled numeric fact": holding(scaledNumeric, scaledOne),
	"numeric spelling mismatch": spellingMismatch,
	"supplementary-plane text fact": holding(boundedText, supplementary),
	MatchRegion: readR0Among([R0]),
	Filter: shaped({
		relations: [R0],
		build: (q, base) => {
			const region = everyColumn(q, base)
			return { root: q.filter(region, compared(q, region, "a", "ge", q.int(1, int4Type))) }
		}
	}),
	ProjectSet: shaped({
		relations: [R0],
		build: (q, base) => ({ root: q.project(everyColumn(q, base), [["a", "a"]], conservativeMeta) })
	}),
	SemiJoin: twoReads((q, l, r) => q.semi(l, r, [["a", "a"]])),
	AntiJoin: twoReads((q, l, r) => q.anti(l, r, [["a", "a"]])),
	Union: twoReads((q, l, r) => q.union([l, r], [])),
	Intersect: twoReads((q, l, r) => q.setOp("Intersect", l, r)),
	Difference: twoReads((q, l, r) => q.setOp("Difference", l, r)),
	Group: shaped({
		relations: [R0],
		build: (q, base) => ({
			root: q.group(keyAndA(q, base, "R0"), ["k", "a"], ["a"], [counted], conservativeMeta)
		})
	}),
	Take: shaped({
		relations: [R0],
		build: (q, base) => ({
			root: q.take(
				everyColumn(q, base),
				byEveryColumn,
				{ kind: "literal", k: 2n },
				[],
				conservativeMeta
			)
		})
	}),
	Attach: twoReads((q, l, r) => q.attach(l, r, "matched", [["k", "a"]], "array", undefined)),
	Recursive: shaped({ relations: [R0], build: (q, base) => ({ root: closureOf(q, base) }) }),
	Closed: shaped({ relations: [R0], closed: [K0], build: (q) => ({ root: rosterRegion(q) }) }),
	InputSet: inputRead,
	"scalar parameter": scalarParam,
	"relation parameter": inputRead,
	"parameter take bound": paramTake,
	"nested attach": nestedAttach,
	"text domain": holding(boundedText, supplementary),
	"deferred foreign key": containedRead,
	nonempty: readR0Among([R0]),
	"facts reordered": shaped({
		relations: [R0],
		facts: (source) => ({ R0: source.draw(rowsOf(R0, [2, 4], smallEverywhere)) }),
		build: (q, base) => ({ root: everyColumn(q, base) })
	}),
	"a fact respelled": holding(scaledNumeric, scaledOne)
}

/**
 * The conservative lowering against the reference evaluator over `population`'s cases, aimed at each situation
 * (conservativeAims), each in its own database under its own schema, under a plan perturbation (runner.ts
 * oracleProperty), with `kept` and `kills`.
 */
export const conservativeAgreement = (
	population: Gen<QueryCase>,
	kept: ReadonlyArray<Kept>,
	kills: ReadonlyArray<Kill>,
	budget: Budget
) =>
	oracleProperty(
		aimed(population, {
			"relations:1": conservativeAims["relations:1"],
			"relations:2": conservativeAims["relations:2"],
			"relations:3": conservativeAims["relations:3"],
			"relations:4": conservativeAims["relations:4"],
			"composite primary key": conservativeAims["composite primary key"],
			"candidate key": conservativeAims["candidate key"],
			"composite candidate key": conservativeAims["composite candidate key"],
			"pure set": conservativeAims["pure set"],
			"closed roster": conservativeAims["closed roster"],
			containment: conservativeAims.containment,
			"NaN fact": conservativeAims["NaN fact"],
			"-0 fact": conservativeAims["-0 fact"],
			"scaled numeric fact": conservativeAims["scaled numeric fact"],
			"numeric spelling mismatch": conservativeAims["numeric spelling mismatch"],
			"supplementary-plane text fact": conservativeAims["supplementary-plane text fact"],
			MatchRegion: conservativeAims.MatchRegion,
			Filter: conservativeAims.Filter,
			ProjectSet: conservativeAims.ProjectSet,
			SemiJoin: conservativeAims.SemiJoin,
			AntiJoin: conservativeAims.AntiJoin,
			Union: conservativeAims.Union,
			Intersect: conservativeAims.Intersect,
			Difference: conservativeAims.Difference,
			Group: conservativeAims.Group,
			Take: conservativeAims.Take,
			Attach: conservativeAims.Attach,
			Recursive: conservativeAims.Recursive,
			Closed: conservativeAims.Closed,
			InputSet: conservativeAims.InputSet,
			"scalar parameter": conservativeAims["scalar parameter"],
			"relation parameter": conservativeAims["relation parameter"],
			"parameter take bound": conservativeAims["parameter take bound"],
			"nested attach": conservativeAims["nested attach"],
			"text domain": conservativeAims["text domain"],
			"deferred foreign key": conservativeAims["deferred foreign key"],
			nonempty: conservativeAims.nonempty,
			"facts reordered": conservativeAims["facts reordered"],
			"a fact respelled": conservativeAims["a fact respelled"]
		}),
		{
			situations: conservativeSituations,
			perturb: "all",
			oracle: { kind: "second-implementation", name: "the brute-force reference evaluator" },
			kept,
			kills,
			budget,
			show: Formatter.format,
			check: (k: Case<ConservativeFeature>) => (c) =>
				Effect.gen(function* () {
					k.noteAll(caseFeatures(c))
					const outcome = yield* runOracle(c, conservative, reference)
					if (!outcome.comparison.equal) {
						return yield* new PropertyFailed({ report: printOutcome(outcome) })
					}
					if (outcome.right.kind === "reference") {
						k.noteAll(Arr.map(outcome.right.declines, (reason) => `declined ${reason}` as const))
					}
					if (Option.exists(outcome.again, (again) => again.reordered)) {
						k.note("facts reordered")
					}
					if (Option.exists(outcome.again, (again) => again.respelled)) {
						k.note("a fact respelled")
					}
					const installation = outcome.plan.installation
					if (installation.textDomains.length > 0) {
						k.note("text domain")
					}
					if (
						Arr.some(
							installation.laws.natives,
							(n) => n.object.kind === "ForeignKey" && n.object.deferrable
						)
					) {
						k.note("deferred foreign key")
					}
					if (Arr.some(outcome.left.run.statements, (st) => st.rows.length > 0)) {
						k.note("nonempty")
					}
				})
		},
		property.explore
	)
