import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { SearchKey } from "#compiler/check/approximate/index.ts"
import type { ResolvedRule, ResolvedStage } from "#compiler/check/params.ts"
import type { SchemaReading } from "#compiler/check/schema.ts"
import type { NodeId } from "#compiler/core/ids.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"
import type { DagBuilder, ReservedNode } from "#compiler/ir/builder.ts"
import type { FieldDesc } from "#compiler/ir/desc.ts"
import type { NodeSpec, RelNode, TakeBound } from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { PatternDfas } from "#compiler/scalar/regex/inclusion.ts"

/**
 * Where a stage is checked: the parameters it reads, the attachment parent it is correlated to, and the feedback
 * node a recursive step's `self` source reads. Plug-ins pass it through; its fields are the checker's.
 */
export interface StageScope {
	readonly kind: "scope"
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
/**
 * A node as a check states it: its body without the location, which the services record from the `loc` the node is
 * recorded at, so every checked node stands for the Description node there. A check claims no metadata: the services
 * record conservativeMeta, and annotation computes the rest (logical/annotate.ts).
 */
export type CheckedNodeSpec = DistributiveOmit<NodeSpec, "loc" | "meta">

export type RecursiveStage = Extract<ResolvedStage, { readonly kind: "recursive" }>
export type ApproximateStage = Extract<ResolvedStage, { readonly kind: "approx" }>

/**
 * The domain between the checker and its plug-in directories.
 *
 * check/index.ts dispatches three families to fixed plug-in directories: recursion/, approximate/ and refinement/. The
 * dispatch is written once; each directory implements its family behind it and never edits the dispatch. This module
 * states what a plug-in receives, so every plug-in codes against one interface: the checker's services (the DAG under
 * construction, the schema, rule checking in a scope) and the stage it is asked to check.
 *
 * The checker's services.
 */
export interface CheckServices {
	readonly schema: SchemaReading
	/** The admitted patterns of the compile, each one's automaton read once: what a refinement's guarantee compares. */
	readonly patterns: PatternDfas
	readonly builder: DagBuilder
	/** Records a node located at `loc`. */
	readonly node: (spec: CheckedNodeSpec, loc: SourceLoc) => RelNode
	/**
	 * A fresh label to define later (DagBuilder.reserve): a Recursive, which its SelfRef names. The services track it as
	 * reserved until it is defined (`reserved`).
	 */
	readonly reserve: () => ReservedNode
	/** Defines a reserved label (a Recursive its SelfRef names). */
	readonly define: (id: ReservedNode, spec: CheckedNodeSpec, loc: SourceLoc) => RelNode
	/**
	 * Whether a label is reserved and not yet defined: a rule's region, which the lateral sources and constants checked
	 * inside it name before its matches are checked, or a Recursive whose step is being checked.
	 */
	readonly reserved: (id: NodeId) => boolean
	/**
	 * The approximate searches this check has built, by the identity of their sealed source, score and bound
	 * (approximate/index.ts): one search per sealed source.
	 */
	readonly searches: Map<SearchKey, RelNode>
	/** The ScalarType of a descriptor the query carries (a recursive row's fields, say). */
	readonly fieldType: (desc: FieldDesc, loc: SourceLoc) => ScalarType
	/**
	 * A node whose rows a merge meets with another's, every float it delivers the canonical zero (Checker.canonicalArm): a
	 * recursion's base and step, whose state its recursive UNION merges.
	 */
	readonly canonicalArm: (node: RelNode, loc: SourceLoc) => RelNode
}

/** The checker's services in the checker's own scope type `S`, which a plug-in receives and passes back unchanged. */
export interface ScopedServices<S extends StageScope> extends CheckServices {
	/** Checks rule arms as one stage in `scope`: their union, or the one arm's node. */
	readonly arms: (arms: NonEmptyReadonlyArray<ResolvedRule>, scope: S, loc: SourceLoc) => RelNode
	/**
	 * Checks a recursive step's arms as one stage in `scope`, as `arms` does, a `self` source in them reading `self`,
	 * the recursive relation the step reads.
	 */
	readonly stepArms: (
		arms: NonEmptyReadonlyArray<ResolvedRule>,
		scope: S,
		loc: SourceLoc,
		self: RelNode
	) => RelNode
}

/** recursion/: query(S).recursive(name, { row, base, rec }). */
export interface RecursionPlugin {
	readonly check: <S extends StageScope>(
		stage: RecursiveStage,
		scope: S,
		loc: SourceLoc,
		cx: ScopedServices<S>
	) => RelNode
}

/** approximate/: Query.approximateNearest({ by, take }) over the stage's input. */
export interface ApproximatePlugin {
	readonly check: <S extends StageScope>(
		stage: ApproximateStage,
		input: RelNode,
		take: TakeBound,
		loc: SourceLoc,
		cx: ScopedServices<S>
	) => RelNode
}

/** refinement/: the text refinement and domain guarantees a checked value carries. */
export interface RefinementPlugin {
	/**
	 * The type of a column that several arms of one union deliver: the guarantees common to every arm, each text's
	 * language judged by its automata, read from `patterns`.
	 */
	readonly common: (types: NonEmptyReadonlyArray<ScalarType>, patterns: PatternDfas) => ScalarType
}
