/** What the properties of soundness.test.ts read: its spaces, models and helpers. */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Formatter, Option, Record as Rec } from "effect"
import type { Realization } from "#compiler/analysis/physical/props.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import { inputsOf, type RelDag, type RelKind, type RelNode } from "#compiler/ir/rel.ts"
import { genCatalog } from "#test/support/evidence.ts"
import {
	defaultGenConfig,
	fullCaseSwarms,
	type GenConfig,
	paramNamesSketchGen,
	type QueryCase,
	queryCaseGen,
	resolveQueryCase,
	soundnessGenConfig
} from "#test/support/oracle/gen/case.ts"
import { allTypeSpecs } from "#test/support/oracle/gen/domain.ts"
import type { FactsSketch } from "#test/support/oracle/gen/facts.ts"
import {
	type BindSketch,
	type OccurrenceSketch,
	type QuerySketch,
	type RootSketch,
	undrawn
} from "#test/support/oracle/gen/query.ts"
import { schemaSketchGen, valueSketchGen } from "#test/support/oracle/gen/schema.ts"
import {
	existsOverTakeRoot,
	fanoutJoinRoot,
	groupRoot,
	keyedJoinRoot,
	projectGroupRoot,
	projectRoot,
	rootedCaseGen,
	taggedUnionRoot,
	untaggedUnionRoot,
	witnessRoot
} from "#test/support/oracle/mutants/cases.ts"
import { type ReferenceInput, unobserved } from "#test/support/oracle/reference/evaluate.ts"
import { noFunctions } from "#test/support/oracle/reference/functions.ts"
import {
	FragmentReference,
	owedOf,
	physical,
	propsOf,
	soundness
} from "#test/support/unit/analysis/physical/support.ts"

/** What a case's analysis claimed and its evaluation reached. */
export const claimFeatures = [
	"a key claimed",
	"nothing owed",
	"an obligation discharged",
	"a bound claimed"
] as const

export type ClaimFeature = (typeof claimFeatures)[number]

/**
 * `config`'s queries whose one operator, over leaf regions under a plain root, is an intersection, an approximate search
 * or a window, no swarm thinning it.
 */
const oneOperator = (
	config: GenConfig,
	form: "intersect" | "approximate" | "window"
): Gen<QueryCase> => {
	const none = Rec.map(config.query.weights, () => 0)
	return queryCaseGen({
		...config,
		swarm: false,
		query: {
			...config.query,
			maxDepth: 1,
			weights:
				form === "intersect"
					? { ...none, intersect: 1 }
					: form === "approximate"
						? { ...none, approximate: 1 }
						: { ...none, window: 1 },
			roots: { plain: 1, attach: 0, hetero: 0 }
		}
	})
}

/**
 * A case of `config` aimed at a claim by construction, under either realization. An intersection is realized
 * `distinct` wherever no placement decides otherwise (analysis/physical/rules.ts defaultRealizationOf), so it
 * delivers a set, whose whole heading its properties identify: a key claimed, at a node that owes nothing (support.ts
 * owedOf), and the root's edge into it, which observes, is discharged by that key (analysis/physical/analyze.ts, the
 * obligations: keyedBy the heading). An approximate search delivers at most its k rows, a bound.
 */
export const claimAim =
	(config: GenConfig) =>
	(claim: ClaimFeature): Gen<QueryCase> => {
		switch (claim) {
			case "a key claimed":
			case "nothing owed":
			case "an obligation discharged":
				return oneOperator(config, "intersect")
			case "a bound claimed":
				return oneOperator(config, "approximate")
		}
	}

export type PhysicalSoundnessFeature =
	| (typeof claimFeatures)[number]
	| `evaluated ${RelKind}`
	| `a correlated ${RelKind} evaluated per outer tuple`
	| "a node read by two consumers"
	| "a constant read laterally"

/**
 * Every claim the analysis makes holds on every relation the fragment evaluator computes. A case the reference cannot
 * evaluate is a gap of the oracle, never a pass: it fails.
 */
export const check = (
	dag: RelDag,
	input: ReferenceInput,
	all: Realization | undefined,
	c: Case<PhysicalSoundnessFeature>
): void => {
	const analysis = physical(dag, {
		context: "snapshot",
		catalog: genCatalog(input.schema),
		realization: () => all,
		roots: "result"
	})
	const fragments = FragmentReference.delivered(dag, input, (node) => analysis.of(node).realization)
	const violations = soundness(analysis, fragments)
	if (violations.length > 0) {
		throw new Error(`unsound claims: ${Formatter.format(violations)}`)
	}
	const readers = new Map<RelNode, number>()
	for (const node of topoOrder(dag)) {
		for (const read of inputsOf(node)) {
			readers.set(read, (readers.get(read) ?? 0) + 1)
		}
	}
	for (const node of analysis.order) {
		const p = propsOf(analysis, node)
		c.note(`evaluated ${node.kind}`)
		if (fragments.evaluations.correlated(node)) {
			c.note(`a correlated ${node.kind} evaluated per outer tuple`)
		}
		if ((readers.get(node) ?? 0) > 1) {
			c.note("a node read by two consumers")
		}
		if (
			node.kind === "MatchRegion" &&
			Arr.some(node.occurrences, (o) => Arr.some(o.constants, (k) => k.expr.kind === "column"))
		) {
			c.note("a constant read laterally")
		}
		if (p.uniqueness.kind !== "none") {
			c.note("a key claimed")
		}
		if (p.maxCard.kind === "atMost") {
			c.note("a bound claimed")
		}
		if (owedOf(analysis, node).kind === "none") {
			c.note("nothing owed")
		}
	}
	if (Arr.some(analysis.obligations, (o) => o.discharged)) {
		c.note("an obligation discharged")
	}
}

export const inputOf = (c: {
	readonly schema: ReferenceInput["schema"]
	readonly facts: ReferenceInput["facts"]
	readonly query: { readonly params: ReferenceInput["params"] }
}): ReferenceInput => ({
	schema: c.schema,
	facts: c.facts,
	params: c.query.params,
	functions: noFunctions,
	observer: unobserved
})

/** The counterexample roots of the mutant suite, by what each builds. */
export type CounterexampleRoot =
	| "a projection"
	| "a keyed join"
	| "a fanout join"
	| "a witness"
	| "a group"
	| "a projected group"
	| "a tagged union"
	| "an untagged union"
	| "a bound under EXISTS"

export const counterexampleRoots: Arr.NonEmptyReadonlyArray<
	readonly [CounterexampleRoot, Gen<QueryCase>]
> = [
	["a projection", rootedCaseGen(projectRoot, defaultGenConfig)],
	["a keyed join", rootedCaseGen(keyedJoinRoot, defaultGenConfig)],
	["a fanout join", rootedCaseGen(fanoutJoinRoot, defaultGenConfig)],
	["a witness", rootedCaseGen(witnessRoot, defaultGenConfig)],
	["a group", rootedCaseGen(groupRoot, defaultGenConfig)],
	["a projected group", rootedCaseGen(projectGroupRoot, defaultGenConfig)],
	["a tagged union", rootedCaseGen(taggedUnionRoot, defaultGenConfig)],
	["an untagged union", rootedCaseGen(untaggedUnionRoot, defaultGenConfig)],
	["a bound under EXISTS", rootedCaseGen(existsOverTakeRoot, defaultGenConfig)]
]

/** A case rooted at `root`, by construction. */
export const rootedAim =
	(root: CounterexampleRoot): Gen<readonly [CounterexampleRoot, QueryCase]> =>
	(source) => {
		const [, cases] = defined(
			Arr.findFirst(counterexampleRoots, ([r]) => r === root).pipe(Option.getOrUndefined)
		)
		return [root, source.draw(cases)] as const
	}

/** A case rooted at one of the counterexample roots, each equally often. */
export const rootedCases: Gen<readonly [CounterexampleRoot, QueryCase]> = (source) => {
	const [root, cases] = source.draw(element(counterexampleRoots))
	return [root, source.draw(cases)] as const
}

/**
 * What a case's filters reached: two conjuncts to reverse, and a column they fix to two values. Each generated case's
 * equalities of a column to a value fixed per evaluation are doubled by a twin over a parameter of their own
 * (twiceFixed), so the cases hold such columns wherever their filters fix one.
 */
export type OrderFeature = "a filter of two conjuncts" | "a column fixed to two values"

/** The palette pick of int4 among every type spec, whose value classes are distinct integers. */
const int4Pick = Arr.findFirstIndex(allTypeSpecs, (t) => t.carrier === "int4").pipe(
	Option.getOrThrowWith(() => new Error("int4 among the type specs"))
)

/**
 * A case of `config` over a schema of int4 columns alone, no closed relation and no containment, every relation holding
 * three facts whose every column holds the first, second and third of int4's value classes, three distinct integers,
 * so each relation holds three facts by construction, its body `body` resolved over it.
 */
const overThreeFacts =
	(config: GenConfig, body: Gen<QuerySketch>): Gen<QueryCase> =>
	(source) => {
		const drawn = source.draw(schemaSketchGen(config.schema))
		const facts: FactsSketch = Arr.map(drawn.relations, () =>
			Arr.map([0, 1, 2], (cls) => ({
				values: Arr.makeBy(8, () => ({ cls, sp: 0 })),
				target: 0
			}))
		)
		const root: RootSketch = { tag: "plain", body: source.draw(body), order: undrawn }
		return source.draw(
			resolveQueryCase(
				{
					schema: {
						palette: [int4Pick],
						closed: [],
						relations: Arr.map(drawn.relations, (r) => ({
							...r,
							fk: { ...r.fk, enabled: false },
							rangeKey: false
						}))
					},
					facts,
					root,
					paramNames: source.draw(paramNamesSketchGen),
					...fullCaseSwarms
				},
				config
			)
		)
	}

/** Six binds of a relation's columns, each by a mode `mode` draws. */
const bindsOf =
	(mode: Gen<number>): Gen<ReadonlyArray<BindSketch>> =>
	(source) =>
		Arr.makeBy(6, () => ({
			mode: source.draw(mode),
			pick: source.draw(int(0, 7)),
			value: source.draw(valueSketchGen)
		}))

/** An occurrence of the relation `pick` names, its columns bound by `mode`. */
const occurrenceOf = (pick: number, columns: ReadonlyArray<BindSketch>): OccurrenceSketch => ({
	source: { tag: "relation", pick },
	columns
})

/**
 * A region reading one relation twice, the second occurrence's every column fixed to a constant (modes 8 and 9), a
 * lateral pick drawn: the soundness population resolves the later occurrence's source through a take correlated to the
 * earlier source's column of its type (gen/query.ts laterTake) and a region copying one of its columns (laterRegion),
 * each of one type with the earlier source since both read one relation, and fixes each constant to an earlier
 * column of its type (lateralColumn). Over three facts, each is evaluated under three outer tuples.
 */
const lateralSelfJoin: Gen<QuerySketch> = (source) => {
	const pick = source.draw(int(0, 3))
	return {
		tag: "match",
		occurrences: [
			occurrenceOf(pick, source.draw(bindsOf(int(0, 4)))),
			occurrenceOf(pick, source.draw(bindsOf(element([8, 9]))))
		],
		equalities: [],
		lateral: { kind: "drawn", value: source.draw(int(0, 0xffff)) }
	}
}

/** A region of one occurrence of a relation, every column bound to a fresh variable. */
const freshRegion: Gen<QuerySketch> = (source) => ({
	tag: "match",
	occurrences: [occurrenceOf(source.draw(int(0, 3)), source.draw(bindsOf(int(0, 4))))],
	equalities: [],
	lateral: undrawn
})

/**
 * A semi-join whose left side is a filter over a region and whose right side shares the first node built, the region:
 * the soundness population's right side reads a node built earlier (gen/query.ts shared), the first of them the region
 * the filter reads, so the region is read by the filter and by the semi-join.
 */
const sharedRegion: Gen<QuerySketch> = (source) => ({
	tag: "semi",
	left: { tag: "filter", input: source.draw(freshRegion), pred: { tag: "const", value: true } },
	right: source.draw(freshRegion),
	on: [],
	shared: { kind: "drawn", value: 0 }
})

/**
 * A filter over a region comparing one of its columns with a literal by equality (compareOps' first): an equality of a
 * column to a value fixed per evaluation, which twiceFixed doubles by its twin, two conjuncts fixing the column to two
 * values.
 */
const fixedFilter: Gen<QuerySketch> = (source) => ({
	tag: "filter",
	input: source.draw(freshRegion),
	pred: {
		tag: "compare",
		column: source.draw(int(0, 7)),
		op: 0,
		rhs: { tag: "literal", value: source.draw(valueSketchGen) }
	}
})

/** The soundness population's situations beside the claims, a closed roster. */
export const populationFeatures = [
	"a constant read laterally",
	"a correlated MatchRegion evaluated per outer tuple",
	"a correlated Take evaluated per outer tuple",
	"a node read by two consumers",
	"evaluated Window",
	"evaluated ApproximateNearest"
] as const satisfies ReadonlyArray<PhysicalSoundnessFeature>

/**
 * A case of the soundness population aimed at a situation by construction, under either realization: a claim as
 * claimAim makes it; a lateral constant, a correlated region and a correlated take by the lateral self-join over three
 * facts; a node two consumers read by the shared region; a window or an approximate search as the one operator.
 */
export const populationAim = (
	feature: ClaimFeature | (typeof populationFeatures)[number]
): Gen<readonly [QueryCase, boolean]> => {
	const realized =
		(cases: Gen<QueryCase>): Gen<readonly [QueryCase, boolean]> =>
		(source) =>
			[source.draw(cases), source.draw(element([false, true]))] as const
	switch (feature) {
		case "a key claimed":
		case "nothing owed":
		case "an obligation discharged":
		case "a bound claimed":
			return realized(claimAim(soundnessGenConfig)(feature))
		case "a constant read laterally":
		case "a correlated MatchRegion evaluated per outer tuple":
		case "a correlated Take evaluated per outer tuple":
			return realized(overThreeFacts(soundnessGenConfig, lateralSelfJoin))
		case "a node read by two consumers":
			return realized(overThreeFacts(soundnessGenConfig, sharedRegion))
		case "evaluated Window":
			return realized(oneOperator(soundnessGenConfig, "window"))
		case "evaluated ApproximateNearest":
			return realized(oneOperator(soundnessGenConfig, "approximate"))
	}
}

/** A case of the conjunct-order property aimed at a situation: the fixed filter, over three facts, reaches both. */
export const orderAim = (feature: OrderFeature): Gen<QueryCase> => {
	switch (feature) {
		case "a filter of two conjuncts":
		case "a column fixed to two values":
			return overThreeFacts(soundnessGenConfig, fixedFilter)
	}
}
