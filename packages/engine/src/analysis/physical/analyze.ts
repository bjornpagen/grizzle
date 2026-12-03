import { type Contribution, contributionOf } from "#compiler/analysis/contribution/contribution.ts"
import {
	type ConsumerEdge,
	classifyEdges,
	consumerIn,
	type ObservingEdge,
	observedNodes,
	type RootObservation
} from "#compiler/analysis/physical/consumers.ts"

import { type Justification, withReason } from "#compiler/analysis/physical/fds.ts"

import {
	deliversSet,
	type PhysicalProps,
	type Realization
} from "#compiler/analysis/physical/props.ts"

import {
	physicalPropsOf,
	type RuleContext,
	realizationOf
} from "#compiler/analysis/physical/rules.ts"
import type { NodeId } from "#compiler/core/ids.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import type { EvidenceCatalog, TemplateContext } from "#compiler/ir/evidence.ts"
import { Fold } from "#compiler/ir/fold.ts"
import { edgesOf, inputsOf, type KeySet, type RelDag, type RelNode } from "#compiler/ir/rel.ts"

export interface PhysicalEnv {
	/**
	 * The execution context the template is compiled for, which the shapes read off the analysis; every key the rules
	 * read holds in each (evidence.ts keyEvidence).
	 */
	readonly context: TemplateContext
	/** The installed constraints behind declared keys and containments, named as ownership installs them. */
	readonly catalog: EvidenceCatalog
	/**
	 * The realization a placement decided for the node of a label, or undefined where it decided none: that node has its
	 * kind's default (rules.ts defaultRealizationOf). By label, since a SelfRef names its Recursive by one.
	 */
	readonly realization: (node: NodeId) => Realization | undefined
	/** How the program consumes its roots. */
	readonly roots: RootObservation
}

export type { RootObservation }

/** No placement decided: every node has its default realization (rules.ts defaultRealizationOf). */
export const unplaced: PhysicalEnv["realization"] = () => undefined

/** An obligation no physical key discharges: a placement owes its duplicate elimination. */
export interface Outstanding {
	readonly edge: ObservingEdge
	readonly heading: KeySet
	readonly discharged: false
}

/**
 * An observing edge's demand: its consumer needs the input distinct on `heading`, the edge's required columns. It is
 * discharged with the justification of the input's identification by the heading, or outstanding.
 */
export type Obligation =
	| Outstanding
	| {
			readonly edge: ObservingEdge
			readonly heading: KeySet
			readonly discharged: true
			readonly proof: Justification
	  }

/** What the analysis knows of one node. */
export interface PhysicalNode {
	readonly props: PhysicalProps
	readonly realization: Realization
	/** Whether the node's repeats reach an observing consumer through preserving ones. */
	readonly observed: boolean
	/** A catalog fold's contribution (an OrderedSetAggregate, a Window); no other node has one. */
	readonly contribution: Contribution | undefined
}

export interface PhysicalAnalysis {
	readonly dag: RelDag
	readonly context: TemplateContext
	/** The nodes the roots reach, inputs first (ir/dag.ts topoOrder). */
	readonly order: ReadonlyArray<RelNode>
	/** What the analysis knows of a node of its DAG, each computed from its inputs' (the analysis's fold). */
	readonly of: (node: RelNode) => PhysicalNode
	readonly edges: ReadonlyArray<ConsumerEdge>
	readonly obligations: ReadonlyArray<Obligation>
}

/**
 * Physical multiplicity analysis of a query DAG.
 *
 * One pass in topological order computes every node's physical properties under its realization (rules.ts); one
 * classification of every consumer edge follows (consumers.ts); then each observing edge becomes an obligation, the
 * heading its consumer needs distinct, discharged when the input's physical keys prove it and outstanding otherwise.
 * What the analysis knows lives beside the DAG and never touches NodeMeta.
 *
 * The analysis is a pure function of the DAG, the execution context, the evidence catalog and the realization: the
 * placement pass (lower/optimize/dedup) runs it over the plain realization to learn where elimination is owed, decides,
 * and runs it again over its decision, which the test kernel's verification (test/support/oracle/verify) checks has no
 * outstanding obligation ("verify that every required set boundary is discharged and that no sensitive consumer sees
 * unproved multiplicity"). Each node's table embeds its inputs' (fds.ts Dependencies), every question about it is
 * answered by closures linear in that table, one per evidence context the table's proofs hold in and, for a minimal
 * key, as many again per column it tries to drop, and no key is ever enumerated: no search over plans and no bound on
 * what a proof may reach.
 *
 * Physical multiplicity: evidence lifetime, uniqueness inference, consumer sensitivity, and the obligations the
 * duplicate-elimination placement reads.
 */
export const analyzePhysical = (dag: RelDag, env: PhysicalEnv): PhysicalAnalysis =>
	analysisOver(dag, topoOrder(dag), propsUnder(env))

/** Each analysis's delivered rows (deliveredRowsKey), worked out once for as long as the analysis lives. */
const rowsOf = new WeakMap<PhysicalAnalysis, (node: RelNode) => string>()

/**
 * The rows each node of `analysis` delivers as realized, past the set its share key names (ir/dag-digest.ts ShareKeys:
 * two sub-queries of one key are one set at the same parameters): `set` where they are one (props.ts deliversSet), so
 * every copy of a key that delivers a set delivers the same rows; and where they may repeat, how often each row does,
 * which the node's form, the key's, decides from its inputs' rows: `repeats` over its inputs' delivered rows, once per
 * reference (ir/rel.ts edgesOf), each such text numbered in the analysis. Two copies of one key deliver the same rows,
 * repeats included, where their delivered rows are equal, so a class of copies keyed by both (lower/optimize/cte-policy
 * copyClasses, lower/shapes/share ShareIndex and copyPlan) is one lowering every reader of it may read in place of its
 * own: a copy the placement realized plainly, whose rows repeat, is never the class of one it realized `distinct`, which
 * a fold counts (dense rotating 0xdf3498f0: count(*) read a closed relation's projection onto no column at its two rows,
 * the plain copy a union's arm read).
 */
export const deliveredRowsKey = (analysis: PhysicalAnalysis): ((node: RelNode) => string) =>
	rowsOf.getOrInsertComputed(analysis, () => {
		const numbers = new Map<string, number>()
		const rows = new Fold<RelNode, string>(function* (node) {
			if (deliversSet(analysis.of(node).props)) {
				return "set"
			}
			const inputs: Array<string> = []
			for (const input of edgesOf(node)) {
				const delivered: string = yield input
				inputs.push(delivered)
			}
			const text = `repeats(${inputs.join(" ")})`
			return `repeats#${numbers.getOrInsertComputed(text, () => numbers.size)}`
		})
		return (node) => rows.of(node)
	})

/** No node's properties carried: every node is computed from its inputs'. */
const noneKept: ReadonlyMap<RelNode, PhysicalProps> = new Map()

/**
 * Each node's physical properties under one env, its inputs' first, each computed once for as long as its holder holds
 * it: a node's properties read its own realization, its inputs' properties and, for a SelfRef, its Recursive's
 * realization (rules.ts), so one value answers every DAG under `env` that holds the node, whichever state of an edit
 * it is read in: a compile's rewrite passes read the cells of every state of their edited DAGs through one
 * (lower/optimize/demand/frame.ts compileProps), so a node an edit or a pass kept (ir/dag.ts finishCells) is computed once
 * for the compile. A node `kept` holds carries the properties it holds there.
 */
export class PropsUnder {
	readonly env: PhysicalEnv
	readonly #props: Fold<RelNode, PhysicalProps>

	constructor(env: PhysicalEnv, kept: ReadonlyMap<RelNode, PhysicalProps>) {
		this.env = env
		this.#props = new FoldedRules(env, kept).fold
	}

	/** The physical properties of `node` under the env. */
	of(node: RelNode): PhysicalProps {
		return this.#props.of(node)
	}
}

/**
 * Each closure an analysis hands out, and its fold's step, is made by a function of its own that captures what it reads
 * alone, never in PropsUnder's constructor or analysisOver's scope: V8 holds every variable any closure of a scope
 * captures in that scope's one context, and keeps a closure past the analysis through its own metadata (a hidden
 * class's constructor, an allocation site's boilerplate, a feedback vector) once the code that made it is optimized, so
 * a closure made in that scope kept the PropsUnder, its fold's memo of every node's properties among it (GENMEM: six
 * physical props contexts pinned so in edullm's qti generate at hub a212aa699), as logical/annotate.ts's are made
 * (aa7fb978a).
 */

/** The fold's step: a node `kept` carries, its own properties computed from its inputs' otherwise, inputs first. */
const propsStep = (kept: ReadonlyMap<RelNode, PhysicalProps>, rules: RuleContext) =>
	function* (node: RelNode): Generator<RelNode, PhysicalProps, PhysicalProps> {
		const carried = kept.get(node)
		if (carried !== undefined) {
			return carried
		}
		for (const input of inputsOf(node)) {
			yield input
		}
		return physicalPropsOf(node, rules)
	}

/**
 * The context a node's rule reads (rules.ts RuleContext): the env's catalog and decisions, and its inputs' properties
 * off the fold it makes and owns, a method of its own, so no closure of an analysis's scope holds the fold.
 */
class FoldedRules implements RuleContext {
	readonly catalog: EvidenceCatalog
	readonly placed: PhysicalEnv["realization"]
	readonly fold: Fold<RelNode, PhysicalProps>

	constructor(env: PhysicalEnv, kept: ReadonlyMap<RelNode, PhysicalProps>) {
		this.catalog = env.catalog
		this.placed = env.realization
		this.fold = new Fold<RelNode, PhysicalProps>(propsStep(kept, this))
	}

	/** The properties of an input of the node a rule computes, which the fold computed before the node. */
	props(input: RelNode): PhysicalProps {
		return this.fold.of(input)
	}
}

/** A node's realization under the env's decisions. */
const realizationIn =
	(placed: PhysicalEnv["realization"]) =>
	(node: RelNode): Realization =>
		realizationOf(placed, node)

/** A node's contribution (contribution.ts): an ordered-set aggregate's or a window's, over its input's properties. */
const contributionIn =
	(props: PropsUnder) =>
	(n: RelNode): Contribution | undefined =>
		n.kind === "OrderedSetAggregate" || n.kind === "Window"
			? contributionOf(n, props.of(n.input))
			: undefined

/** What the analysis knows of a node (PhysicalAnalysis `of`): its properties, realization, observation and contribution. */
const nodeAnalysisOf =
	(
		props: PropsUnder,
		placed: PhysicalEnv["realization"],
		observed: ReadonlySet<RelNode>
	): PhysicalAnalysis["of"] =>
	(node) => ({
		props: props.of(node),
		realization: realizationOf(placed, node),
		observed: observed.has(node),
		contribution: contributionIn(props)(node)
	})

/** Each node's physical properties under `env`, none carried (PropsUnder). */
export const propsUnder = (env: PhysicalEnv): PropsUnder => new PropsUnder(env, noneKept)

/**
 * The analysis of `previous`'s DAG under `env`, whose realization differs from the one `previous` was computed under at
 * the labels `changed` alone: a placement round's, after the round before decided those nodes (lower/optimize/dedup).
 * A node's properties read its own realization, its inputs' properties and, for a SelfRef, its Recursive's realization
 * (rules.ts), so a node none of whose inputs is computed again, whose label is not changed and that is no SelfRef of a
 * changed Recursive has the properties `previous` computed, which it carries; every other node is computed again,
 * inputs first. The analysis is the one analyzePhysical computes under `env`.
 */
export const reanalyzePhysical = (
	previous: PhysicalAnalysis,
	env: PhysicalEnv,
	changed: ReadonlySet<NodeId>
): PhysicalAnalysis =>
	analysisOver(
		previous.dag,
		previous.order,
		new PropsUnder(
			env,
			carriedProps(
				previous.order,
				(node) => changed.has(node.id) || (node.kind === "SelfRef" && changed.has(node.recursive)),
				(node) => previous.of(node).props
			)
		)
	)

/**
 * The analysis of `dag` under `placement`, in the catalog of `carried`, the properties a compile's rewrites read its
 * DAGs' nodes through (lower/optimize/demand/frame.ts compileProps): a node whose realization is the one `carried`
 * computes it under, as is its Recursive's for a SelfRef, and none of whose inputs is computed again, has the
 * properties `carried` holds or computes for it, which it carries, as reanalyzePhysical's carry; every other node is
 * computed again, inputs first. The analysis is the one analyzePhysical computes under `placement` in that catalog: a
 * placement's first (lower/optimize/dedup), whose policy differs from no placement only at its set unions, so every
 * node below them is the rewrites'.
 */
export const analyzePhysicalCarrying = (
	dag: RelDag,
	carried: PropsUnder,
	placement: Omit<PhysicalEnv, "catalog">
): PhysicalAnalysis => {
	const env: PhysicalEnv = { ...placement, catalog: carried.env.catalog }
	const was = carried.env.realization
	const order = topoOrder(dag)
	return analysisOver(
		dag,
		order,
		new PropsUnder(
			env,
			carriedProps(
				order,
				(node) =>
					realizationOf(env.realization, node) !== realizationOf(was, node) ||
					(node.kind === "SelfRef" && env.realization(node.recursive) !== was(node.recursive)),
				(node) => carried.of(node)
			)
		)
	)
}

/**
 * The properties a node of `order` carries into an analysis under a realization that differs from the one `carriedOf`
 * answers under at the nodes `differs` names: every node that differs in none of them and none of whose inputs is
 * computed again, in topological order, its inputs' first.
 */
const carriedProps = (
	order: ReadonlyArray<RelNode>,
	differs: (node: RelNode) => boolean,
	carriedOf: (node: RelNode) => PhysicalProps
): ReadonlyMap<RelNode, PhysicalProps> => {
	const again = new Set<RelNode>()
	const kept = new Map<RelNode, PhysicalProps>()
	for (const node of order) {
		if (differs(node) || inputsOf(node).some((input) => again.has(input))) {
			again.add(node)
		} else {
			kept.set(node, carriedOf(node))
		}
	}
	return kept
}

/** The analysis of `dag`, its nodes in topological order `order`, under `props`'s env, each node's properties
 * `props`'s. */
const analysisOver = (
	dag: RelDag,
	order: ReadonlyArray<RelNode>,
	props: PropsUnder
): PhysicalAnalysis => {
	const { env } = props
	const { context } = env
	const edges = classifyEdges(dag, order, {
		realization: realizationIn(env.realization),
		roots: env.roots
	})
	const obligations: Array<Obligation> = edges.flatMap((edge): ReadonlyArray<Obligation> => {
		if (edge.sensitivity !== "observes") {
			return []
		}
		const input = props.of(edge.input)
		/** An observing consumer needs its input's whole heading distinct. */
		const heading = input.columns
		/**
		 * A consumer that observes repeats counts or delivers each row, so rows that are distinct facts discharge it,
		 * -0 and +0 two (PhysicalProps facts), as a key of its heading does: the input's facts, which its whole heading's
		 * identification proves first (rules.ts finish), each read off the properties the node holds, with no closure of
		 * its own, however many rounds of a placement read the edge.
		 */
		const found = input.facts
		if (found === undefined) {
			return [{ edge, heading, discharged: false }]
		}
		/** An attached child is judged per parent binding. */
		const proof =
			consumerIn(edge.consumer, "child") !== undefined
				? withReason(found, ["perParentAttachment"])
				: found
		return [{ edge, heading, discharged: true, proof }]
	})
	return {
		dag,
		context,
		order,
		of: nodeAnalysisOf(props, env.realization, observedNodes(order, edges)),
		edges,
		obligations
	}
}
