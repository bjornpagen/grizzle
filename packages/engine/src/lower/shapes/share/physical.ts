import { deliveredRowsKey, type PhysicalAnalysis } from "#compiler/analysis/physical/analyze.ts"
import { consumerIn } from "#compiler/analysis/physical/consumers.ts"
import type { Identification, Justification } from "#compiler/analysis/physical/fds.ts"
import {
	type FixedFacts,
	keyedBy,
	type Realization,
	type Uniqueness
} from "#compiler/analysis/physical/props.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { NodeId } from "#compiler/core/ids.ts"
import type { Certificate } from "#compiler/ir/certificate.ts"
import type { TemplateContext } from "#compiler/ir/evidence.ts"
import type { KeySet, NodeOf, RelNode } from "#compiler/ir/rel.ts"

/**
 * The physical analysis's proof that a node's rows, as realized, are unique on its whole heading: a key it proves of
 * the plain form, or the node's own realized elimination (analysis/physical/props.ts Uniqueness).
 */
export type Unique = Exclude<Uniqueness, { readonly kind: "none" }>

/**
 * Why an attachment's child rows are unique per parent binding: the obligation of its observing child edge discharged
 * by a key of the child (analysis/physical/analyze.ts Obligation), or a child edge that does not observe, the child's
 * realization absorbing repeats; or nothing proves it.
 */
export type ChildUniqueness =
	| { readonly kind: "discharged"; readonly proof: Justification }
	| { readonly kind: "absorbed" }
	| { readonly kind: "unproved" }

const unprovedChild: ChildUniqueness = Object.freeze({ kind: "unproved" })

const absorbedChild: ChildUniqueness = Object.freeze({ kind: "absorbed" })

/**
 * The physical facts every shape lowering reads.
 *
 * A shape decides two things from the physical analysis (analysis/physical) and the duplicate-elimination placement
 * (lower/optimize/dedup): where a set boundary still owes an exact DISTINCT, and which of its SQL forms the fixed
 * policy selects. It never decides either from logical keys, a node's kind or a name: a ProjectSet's logical promise is
 * not physical uniqueness. ShapeFacts is the narrow view the shapes take of those analyses, so a shape can be driven by
 * a real analysis, by the conservative baseline that proves nothing, or by a test that states facts.
 *
 * Every observing consumer a shape lowers discharges its own input's obligation when the facts do not prove the input
 * unique ("verify that ... no sensitive consumer sees unproved multiplicity"): a bound deduplicates
 * before it selects, a delivered attachment its rows per parent; a fold reads its input as the placement realized it,
 * one row per bound tuple, since its bound tuple is a key of the input (ir/rel.ts FoldInput). Where
 * the placement already realized the input `distinct`, the input is unique and no second DISTINCT is emitted.
 */
export interface ShapeFacts {
	/** The evidence context the template is compiled for. */
	readonly context: TemplateContext
	/** A node's own set boundary: `distinct` where the placement realized exact elimination at it. */
	readonly realization: (node: RelNode) => Realization
	/** The proof that a node's rows, as realized, are physically unique on its whole heading, where there is one. */
	readonly unique: (node: RelNode) => Unique | undefined
	/**
	 * Whether a node's rows, as realized, are distinct facts under identity equality, -0 and +0 apart (PhysicalProps
	 * facts): a plain realization of it reads as a set of its sources' facts, never as a native key.
	 */
	readonly distinctFacts: (node: RelNode) => boolean
	/**
	 * The rows a node delivers as realized, past the set its share key names (analysis/physical deliveredRowsKey): two
	 * copies of one key are one class of copies, read through one lowering, only where these are equal too.
	 */
	readonly rows: (node: RelNode) => string
	/**
	 * The physical analysis's proof that `columns` determine a key of the node's rows, where they do: then one evaluation
	 * of the node has at most one row per value of `columns`, and an order over them is total over it. A node that reads
	 * an enclosing node is evaluated once per binding of what it reads, so the key holds within each binding.
	 */
	readonly keyedBy: (node: RelNode, columns: KeySet) => Identification | undefined
	/** What each column of a node is fixed to per evaluation (PhysicalProps fixed): a value, or an outer row's column. */
	readonly fixed: (node: RelNode) => ReadonlyMap<FieldName, FixedFacts>
	/** Why an attachment's child rows are unique per parent binding, or that nothing proves it. */
	readonly childUniquePerParent: (attach: NodeOf<"Attach">) => ChildUniqueness
	/**
	 * Compiling a derived-relation definition, whose rows no approximate search may decide (check/approximate/provenance.ts
	 * approximateMisuse, which the vector shape reads).
	 */
	readonly derivedDefinition: boolean
	/** Where a shape records the certificate of the form it selected. */
	readonly certify: (certificate: Certificate) => void
}

/**
 * The certificate sink of a compilation that keeps no shape certificate: a page's (page/compile.ts says why it relies
 * on no premise its query template's cache entry lacks).
 */
export const discardCertificates: ShapeFacts["certify"] = () => {}

interface AnalysisFactsOptions {
	/** Compiling a derived-relation definition (ShapeFacts `derivedDefinition`). */
	readonly derivedDefinition: boolean
	readonly certify: (certificate: Certificate) => void
}

/**
 * The facts of a placement (dedup/plan.ts): its physical analysis, run over its realization (analysis/physical
 * analyzePhysical with `realization`), gives uniqueness and keys under that realization, cardinality bounds and the
 * per-parent discharge of each attachment's child obligation.
 */
export const shapeFactsFromPlan = (
	plan: { readonly analysis: PhysicalAnalysis },
	options: AnalysisFactsOptions
): ShapeFacts => {
	const analysis = plan.analysis
	/**
	 * The attachments of the analyzed DAG, by label, those whose child edge observes, and the proof of each one whose
	 * obligation is discharged.
	 */
	const analyzed = new Set<NodeId>(analysis.order.map((node) => node.id))
	const childProof = new Map<NodeId, Justification>()
	const childObserved = new Set<NodeId>()
	for (const o of analysis.obligations) {
		const attach = consumerIn(o.edge.consumer, "child")
		if (attach === undefined) {
			continue
		}
		childObserved.add(attach.id)
		if (o.discharged) {
			childProof.set(attach.id, o.proof)
		}
	}
	/** The analysis reads every node of the DAG the shapes lower (analysis/physical analyzePhysical). */
	const propsOf = (node: RelNode) => analysis.of(node).props
	return {
		context: analysis.context,
		realization: (node) => analysis.of(node).realization,
		unique: (node) => {
			const uniqueness = propsOf(node).uniqueness
			return uniqueness.kind === "none" ? undefined : uniqueness
		},
		distinctFacts: (node) => propsOf(node).facts !== "unproved",
		rows: deliveredRowsKey(analysis),
		keyedBy: (node, columns) => keyedBy(propsOf(node), columns),
		fixed: (node) => propsOf(node).fixed,
		/**
		 * A child edge that observes and is discharged proves the child unique per parent; a child edge that does not
		 * observe (the child is realized distinct, absorbing repeats) proves it too.
		 */
		childUniquePerParent: (attach) => {
			const proof = childProof.get(attach.id)
			if (!analyzed.has(attach.id)) {
				return unprovedChild
			}
			if (proof !== undefined) {
				return { kind: "discharged", proof }
			}
			return childObserved.has(attach.id) ? unprovedChild : absorbedChild
		},
		derivedDefinition: options.derivedDefinition,
		certify: options.certify
	}
}
