import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { Situations } from "@bjornpagen/testing/features"
import { type Gen, steeredAtList } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import type { Budget, Case, Kept, Kill } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Function } from "effect"
import { rooted } from "#compiler/ir/dag.ts"
import { flight } from "#compiler/lower/conservative/types.ts"
import { costChosen } from "#compiler/sql/emit.ts"
import {
	formsBroken,
	type GraphOptimizedFeature,
	hostNormalized,
	isGraphRule,
	type Note,
	optimizedFeatures,
	optimizedLoweringWith,
	seededStatements
} from "#test/pg/recursion/graph/support.ts"
import { lowerAligned } from "#test/support/compile.ts"
import { genCatalog } from "#test/support/evidence.ts"
import { genParamDecls } from "#test/support/oracle/gen/query.ts"
import {
	defaultRecursiveLimits,
	graphShapes,
	type RecursiveCase,
	recursiveCaseGen,
	recursiveCaseSketchGen,
	type RecursiveFeature,
	type RecursiveLimits,
	resolveRecursiveCase,
	vertexKinds
} from "#test/support/oracle/gen/recursive.ts"
import {
	comparisonFailed,
	conservative,
	defaultRunOptions,
	type Lowering,
	oracleProperty,
	printOutcome,
	PropertyFailed,
	runOracle,
	type SentProgram
} from "#test/support/oracle/runner.ts"
import { OracleSeat } from "#test/support/oracle/seat.ts"

/** Every feature a graph population notes: its generator's, its optimized programs', and rows. */
export type GraphFeature = RecursiveFeature | GraphOptimizedFeature | "nonempty"

/**
 * What the general population must reach: every graph shape, vertex type, recursion family
 * and consumer, the recursive CTE, an attachment seeded
 * from its parents' keys, an origin filter pushed into the seed, and rows.
 */
export const generalRequired = [
	...Arr.map(graphShapes, (s) => `shape:${s}` as const),
	...Arr.map(vertexKinds, (k) => `vertex:${k}` as const),
	"self-loop",
	"parallel edges",
	"cycle",
	"diamond",
	"multiple roots carrying origin",
	"form:reach",
	"form:walks",
	"form:pairs",
	"direction:both",
	"alternative relations",
	"negation:relation",
	"negation:stratum",
	"hops:int2",
	"hops:int4",
	"hops:int8",
	"consumer:state",
	"consumer:endpoints",
	"consumer:minLength",
	"consumer:count",
	"consumer:edgeCount",
	"consumer:join2",
	"consumer:stage2",
	"consumer:attach",
	"consumer:unreached",
	"consumer:endFilter",
	"consumer:originFilter",
	"recursive CTE",
	"seeded attachment",
	"graph.seedPushdown.filter",
	"nonempty"
] as const satisfies Situations<GraphFeature>

/** A situation the general population must reach. */
type GeneralSituation = (typeof generalRequired)[number]

/** The sketch a recursive case is resolved from. */
type CaseSketch = Parameters<typeof resolveRecursiveCase>[0]

/** The default limits, the recursion's narrowed by `limits` and the graph's by `graph`. */
const limitsOf = (
	limits: Partial<RecursiveLimits>,
	graph: Partial<RecursiveLimits["graph"]>
): RecursiveLimits => ({
	...defaultRecursiveLimits,
	...limits,
	graph: { ...defaultRecursiveLimits.graph, ...graph }
})

/**
 * Recursive cases drawn under `limits`, each sketch as `sketch` fixes it: a population narrowed to the choices that
 * reach one situation, so every case it draws reaches it.
 */
const drawnUnder =
	(limits: RecursiveLimits, sketch: (s: CaseSketch) => CaseSketch): Gen<RecursiveCase> =>
	(source) =>
		resolveRecursiveCase(sketch(source.draw(recursiveCaseSketchGen)), limits, "unmutated")

/** Recursive cases whose recursion is narrowed by `limits`. */
const under = (limits: Partial<RecursiveLimits>): Gen<RecursiveCase> =>
	drawnUnder(limitsOf(limits, {}), Function.identity)

/** Recursive cases over graphs narrowed by `graph`. */
const overGraphs = (graph: Partial<RecursiveLimits["graph"]>): Gen<RecursiveCase> =>
	drawnUnder(limitsOf({}, graph), Function.identity)

/** A walk whose hop counter is of the hop kind at `index` (recursive.ts hopKinds: int4, int2, int8). */
const walkCounting = (index: number): Gen<RecursiveCase> =>
	drawnUnder(limitsOf({ forms: ["walks"] }, {}), (s) => ({
		...s,
		recursion: { ...s.recursion, hopKind: index }
	}))

/**
 * The case built to reach each situation of the general population, on every draw: the population narrowed to the one
 * shape, vertex type, form, direction, negation or consumer a situation names; a self-loop's shape, a dense cycle,
 * a diamond of four vertices or more, a parallel edge in every case, every root carrying its origin, the second edge
 * relation read, a walk counting in each hop type; the recursive CTE of a state read, an attachment seeded from its
 * parents' keys, an origin filter pushed into the seed; and rows, the states a chain's first vertex reaches forward. A
 * situation with no case here does not compile.
 */
const generalAims: { readonly [S in GeneralSituation]: Gen<RecursiveCase> } = {
	"shape:chain": overGraphs({ shapes: ["chain"] }),
	"shape:tree": overGraphs({ shapes: ["tree"] }),
	"shape:diamond": overGraphs({ shapes: ["diamond"] }),
	"shape:selfLoop": overGraphs({ shapes: ["selfLoop"] }),
	"shape:denseCycle": overGraphs({ shapes: ["denseCycle"] }),
	"shape:random": overGraphs({ shapes: ["random"] }),
	"vertex:int4": overGraphs({ kinds: ["int4"] }),
	"vertex:text": overGraphs({ kinds: ["text"] }),
	"vertex:int8": overGraphs({ kinds: ["int8"] }),
	"vertex:uuid": overGraphs({ kinds: ["uuid"] }),
	"vertex:int2": overGraphs({ kinds: ["int2"] }),
	"vertex:float8": overGraphs({ kinds: ["float8"] }),
	"vertex:code": overGraphs({ kinds: ["code"] }),
	"self-loop": overGraphs({ shapes: ["selfLoop"] }),
	"parallel edges": overGraphs({ parallel: "always" }),
	cycle: overGraphs({ shapes: ["denseCycle"] }),
	diamond: overGraphs({ shapes: ["diamond"], minVertices: 4 }),
	"multiple roots carrying origin": under({ roots: ["all"], origin: true }),
	"form:reach": under({ forms: ["reach"] }),
	"form:walks": under({ forms: ["walks"] }),
	"form:pairs": under({ forms: ["pairs"] }),
	"direction:both": under({ directions: ["both"] }),
	"alternative relations": drawnUnder(defaultRecursiveLimits, (s) => ({
		...s,
		graph: { ...s.graph, second: true },
		recursion: { ...s.recursion, viaSecond: true }
	})),
	"negation:relation": under({ blockings: ["relation"] }),
	"negation:stratum": under({ blockings: ["stratum"] }),
	"hops:int2": walkCounting(1),
	"hops:int4": walkCounting(0),
	"hops:int8": walkCounting(2),
	"consumer:state": under({ consumers: ["state"] }),
	"consumer:endpoints": under({ consumers: ["endpoints"] }),
	"consumer:minLength": under({ consumers: ["minLength"] }),
	"consumer:count": under({ consumers: ["count"] }),
	"consumer:edgeCount": under({ consumers: ["edgeCount"] }),
	"consumer:join2": under({ consumers: ["join2"] }),
	"consumer:stage2": under({ consumers: ["stage2"] }),
	"consumer:attach": under({ consumers: ["attach"] }),
	"consumer:unreached": under({ consumers: ["unreached"] }),
	"consumer:endFilter": under({ consumers: ["endFilter"] }),
	"consumer:originFilter": under({ consumers: ["originFilter"] }),
	"recursive CTE": under({ consumers: ["state"] }),
	"seeded attachment": under({ consumers: ["attach"] }),
	"graph.seedPushdown.filter": under({ consumers: ["originFilter"] }),
	nonempty: drawnUnder(
		limitsOf(
			{
				forms: ["reach"],
				roots: ["param"],
				directions: ["forward"],
				blockings: ["none"],
				stepFilters: ["none"],
				consumers: ["state"],
				rootPick: { kind: "forced", vertex: 0 }
			},
			{ shapes: ["chain"] }
		),
		Function.identity
	)
}

/**
 * A per-case requirement beyond agreement: a message when the case breaks it, given its program and the features its
 * lowering noted.
 * A population's own check of each agreeing case: what it finds broken, nothing where the case holds.
 */
type CaseCheck = (agreed: {
	readonly c: RecursiveCase
	readonly program: SentProgram
	readonly noted: ReadonlyArray<GraphOptimizedFeature>
}) => ReadonlyArray<string>

/** The check of a population that states none beyond the agreement. */
export const agreementOnly: CaseCheck = () => []

interface Population {
	/** The recursive population drawn: every consumer, or only the ones a population plants. */
	readonly limits: RecursiveLimits
	/** What it must reach, each situation aimed at by the case built to reach it (generalAims). */
	readonly situations: ReadonlyArray<GeneralSituation>
	/** Its search budget: the old suite's runs and coverage cases, cited where it is stated. */
	readonly budget: Budget
	/** The cases it replays before its search, each a red it once met. */
	readonly kept: ReadonlyArray<Kept>
	readonly kills: ReadonlyArray<Kill>
	readonly check: CaseCheck
}

export const agreeOn = (population: Population) =>
	oracleProperty(
		steeredAtList(
			recursiveCaseGen(population.limits),
			Arr.map(population.situations, (situation) => [situation, generalAims[situation]] as const)
		),
		{
			situations: population.situations,
			perturb: "all",
			oracle: {
				kind: "second-implementation",
				name: "the conservative lowering's raw text sets, no repeated row on the optimized side"
			},
			kept: population.kept,
			kills: population.kills,
			budget: population.budget,
			show: Formatter.format,
			check: (notes: Case<GraphFeature>) => (c) =>
				Effect.gen(function* () {
					const seat = yield* OracleSeat
					const schema = yield* seat.schema("graph")
					notes.noteAll(c.features)
					const noted: Array<GraphOptimizedFeature> = []
					const left = optimizedLoweringWith((fs) => {
						notes.noteAll(fs)
						appendAll(noted, fs)
					}, "snapshot")
					const outcome = yield* runOracle(hostNormalized(c), left, conservative, {
						...defaultRunOptions,
						schema: { kind: "named", name: schema }
					})
					if (!outcome.comparison.equal) {
						return yield* comparisonFailed(outcome)
					}
					if (Arr.some(outcome.left.run.statements, (st) => st.rows.length > 0)) {
						notes.note("nonempty")
					}
					const program = outcome.left.program
					const unseen = formsBroken(c.query.dag.roots[0], program)
					if (unseen !== undefined) {
						return yield* new PropertyFailed({ report: `${unseen}\n${printOutcome(outcome)}` })
					}
					const broken = population.check({ c, program, noted })
					if (broken.length > 0) {
						return yield* new PropertyFailed({
							report: `${Arr.join(broken, "\n")}\n${printOutcome(outcome)}`
						})
					}
				})
		},
		property.explore
	)

/**
 * The optimized lowering of one root of a case's DAG: a fixed-length case carries its connected match through joins as
 * its first root and the same answer through a bounded recursive relation as its second.
 */
export const optimizedAt = (note: Note, which: 0 | 1): Lowering => ({
	name: which === 0 ? "optimized joins" : "optimized recursive CTE",
	lower: ({ case: c, names }) => {
		const root = c.query.dag.roots[which]
		if (root === undefined) {
			throw new Error("a fixed-length case carries two roots")
		}
		/** The query's root first, the other root after it. */
		const dag = rooted([root, ...Arr.filter(c.query.dag.roots, (r) => r !== root)])
		return Result.map(
			lowerAligned({ dag, params: genParamDecls(c.query) }, "query", {
				binding: costChosen,
				names,
				context: "snapshot",
				catalog: genCatalog(c.schema)
			}),
			(p) => {
				note(optimizedFeatures(p))
				return p
			}
		)
	}
})

/** Every attachment statement of an attaching program is seeded from its parent keys (R37), and at least one is. */
export const everyAttachmentSeeded: CaseCheck = ({ program }) => {
	const seeded = seededStatements(program)
	const statements = Arr.filter(flight(program.roots), (s) => s.role.kind === "attachment").length
	return statements > 0 && seeded === statements
		? []
		: [
				`${seeded} of ${statements} attachment statements seeded, expected every one of at least one`
			]
}

/** The graph pass fires none of its rules on a program whose recursion is filtered at its end vertex or by inequality. */
export const noGraphRuleFired: CaseCheck = ({ noted }) => {
	const moved = Arr.filter(noted, isGraphRule)
	return moved.length === 0 ? [] : [`the graph pass fired ${Arr.join(moved, ", ")}`]
}
