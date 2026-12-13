import type { NodeId, ParamId } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { type Grounds, type Premise, premiseText } from "#compiler/ir/evidence.ts"
import { type OpId, sortedOps, sortedUnique } from "#compiler/ir/expr.ts"
import type { Carrier } from "#compiler/ir/scalar.ts"

/**
 * A type, collation or coercion identity a proof depends on: a type by its label (scalar.ts typeLabel), a collation by
 * its qualified name, a native cast by its carriers, a coercion into a declared domain by the domain type's label, and an
 * index access method and operator class an approximate shape rests on.
 */
export type CoercionIdentity =
	| `type:${string}`
	| `collation:${string}`
	| `cast:${Carrier}->${Carrier}`
	| `domain:${string}`
	| `index:${string}`
	| `opclass:${string}`

/**
 * The evidence a uniqueness proof cites, and an elision certificate leads with (analysis/certificates/reasons.ts
 * leadingReason): each reason a duplicate elimination is absent because of.
 */
export type ElisionReason =
	| "retainedPrimaryKey"
	| "oneToOneJoin"
	| "combinedJoinKeys"
	| "groupedOutputKey"
	| "fixedKeyComponent"
	| "existentialObservation"
	| "globalRecursiveClosure"
	| "inheritedDerivedKey"
	| "deduplicatedInput"
	| "finiteFacts"
	| "exactDeduplication"
	| "atMostOneRow"
	| "disjointArms"
	| "injectiveRepresentation"
	| "uniqueOrdinal"

export type ElisionRule = `R17.elide.${ElisionReason}`

/**
 * The proofs physical multiplicity certifies (analysis/certificates/builder.ts), which the test kernel's verification
 * re-derives.
 */
export type MultiplicityRule =
	| "R02.existence"
	| "R17.unionAll"
	| "R17.recursiveTerms"
	| "R17.placement"
	| ElisionRule

/** The rewrites of the optimizing passes (lower/optimize). */
type RewriteRule =
	| "R01.fusion"
	| "R02.semiJoin"
	| "R02.antiJoin"
	| "R02.loneFactor"
	| "R02.factorizedFold"
	| "R03.elimination"
	| "R03.keyJoin"
	| "R03.containedEquality"
	| "R06.lateFetch"
	| "R07.closedMembership"
	| "dedup.distinctPrefix"
	| "pattern.apart"
	| "prune.heading"
	| "propagate.restrict"
	| "propagate.substitute"
	| "simplify.fold"
	| "simplify.finiteFold"
	| "simplify.empty"
	| "simplify.mergeFilters"
	| "simplify.mergeProjections"
	| "simplify.identityProjection"
	| "simplify.equality"
	| "simplify.allen"
	| "simplify.mark"
	| "graph.seedPushdown.filter"
	| "graph.seedPushdown.constant"
	| "graph.seedPushdown.region"
	| "cte.notMaterialized"
	| "cte.materialized"
	| "cte.recursive"

/** The catalog's rewrites of aggregate and window shapes (lower/shapes/catalog). */
export type CatalogRule = "R26" | "R27" | "R28" | "R29" | "R30" | "R31" | "R41" | "R42"

/** The shape choices that rest on a proof (lower/shapes). */
type ShapeRule =
	| "share.restricted"
	| "page.driver"
	| "R20.lateral"
	| "R24.conditionalCount"
	| "approximateNearest.indexed"
	| "approximateNearest.deduplicated"

/**
 * Every rule a certificate may name. The vocabulary is closed: a rule outside it is unrepresentable, so a dispatch over
 * rules is exhaustive.
 */
export type CertificateRule = MultiplicityRule | RewriteRule | CatalogRule | ShapeRule

/**
 * What a certificate states, as a pass finds it: the rule, the input and output nodes, the premises used, the context
 * it requires and the heading it preserves; its constraint premises name the installed constraints its proof rests on.
 * Its parameter assumptions (`params`), such as a fixed key component, are empty where it makes none.
 */
export interface CertificateInput<Rule extends CertificateRule = CertificateRule> extends Grounds {
	readonly rule: Rule
	readonly inputs: ReadonlyArray<NodeId>
	readonly outputs: ReadonlyArray<NodeId>
	readonly preservedHeading: ReadonlyArray<string>
	/** The native equality operators the proof uses. */
	readonly equality: ReadonlyArray<OpId>
	/** The type and coercion identities the proof depends on; empty when it depends on none. */
	readonly coercion: ReadonlyArray<CoercionIdentity>
	readonly params: ReadonlyArray<ParamId>
}

declare const canonical: unique symbol

/**
 * Rewrite certificates.
 *
 * Every nontrivial rewrite stores a compact internal certificate (CertificateInput). A certificate is an inspectable
 * diagnostic and an input to the test kernel's verification, not a mechanized proof. The conservative lowering, which
 * runs no pass, records none.
 *
 * Only `certificate` makes one, and it canonicalizes every set-valued field (premises by their canonical text,
 * ir/evidence.ts premiseText, every other by its own order), each distinct, and freezes it, so two certificates for
 * the same rewrite are byte-identical whatever order their premises were found in, and whichever log records them.
 */
export interface Certificate<
	Rule extends CertificateRule = CertificateRule
> extends CertificateInput<Rule> {
	readonly [canonical]: true
}

/** The claim behind `certificate`, unchecked: a canonical, frozen input is a certificate (core/brand.ts nominal). */
const minted: <Rule extends CertificateRule>(
	value: CertificateInput<Rule>
) => asserts value is Certificate<Rule> = () => undefined

/**
 * The certificate of `input`, canonical: premises ordered by their canonical text (premiseText) with each once, every
 * other set-valued field sorted and distinct, the whole frozen.
 */
export const certificate = <Rule extends CertificateRule>(
	input: CertificateInput<Rule>
): Certificate<Rule> => {
	const byText = new Map(input.premises.map((p) => [premiseText(p), p] as const))
	const premises = [...byText]
		.toSorted(([a], [b]) => compareStrings(a, b))
		.map(([, p]) => Object.freeze(p))
	const cert: CertificateInput<Rule> = Object.freeze({
		rule: input.rule,
		inputs: sortedUnique(input.inputs),
		outputs: sortedUnique(input.outputs),
		premises: Object.freeze(premises),
		context: input.context,
		preservedHeading: sortedUnique(input.preservedHeading),
		equality: sortedOps(input.equality),
		coercion: sortedUnique(input.coercion),
		params: sortedUnique(input.params)
	})
	minted(cert)
	return cert
}

/** A node premise for each node a proof reads. */
export const nodePremises = (ids: ReadonlyArray<NodeId>): ReadonlyArray<Premise> =>
	ids.map((node) => ({ kind: "node", node }))

/**
 * The certificate of a rewrite that holds in the query alone and compares, coerces and assumes nothing: its rule, the
 * nodes it read and wrote, the nodes its proof reads, and the heading it preserves.
 */
export const localCertificate = <Rule extends CertificateRule>(
	rule: Rule,
	inputs: ReadonlyArray<NodeId>,
	outputs: ReadonlyArray<NodeId>,
	read: ReadonlyArray<NodeId>,
	preservedHeading: ReadonlyArray<string>
): Certificate<Rule> =>
	certificate({
		rule,
		inputs,
		outputs,
		premises: nodePremises(read),
		context: "queryLocal",
		preservedHeading,
		equality: [],
		coercion: [],
		params: []
	})
