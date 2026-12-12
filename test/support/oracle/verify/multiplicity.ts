import { Array as Arr, Record as Rec } from "effect"
import {
	elisionCertificate,
	existenceCertificate,
	multiplicityRules,
	placedDeduplication,
	recursiveTermsCertificate,
	unionAllCertificate
} from "#compiler/analysis/certificates/builder.ts"

import {
	analyzePhysical,
	type PhysicalAnalysis,
	type RootObservation
} from "#compiler/analysis/physical/analyze.ts"

import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { classifyEdges, consumerOutput } from "#compiler/analysis/physical/consumers.ts"
import { keyedBy, type Realization } from "#compiler/analysis/physical/props.ts"
import { canonicalEquals } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { NodeId } from "#compiler/core/ids.ts"
import type { Certificate, ElisionRule, MultiplicityRule } from "#compiler/ir/certificate.ts"
import { nodesByLabel, topoOrder } from "#compiler/ir/dag.ts"
import { contextAdmits, type EvidenceCatalog, type TemplateContext } from "#compiler/ir/evidence.ts"
import { callArgs, deliveredInput, inputsOf, type RelDag, type RelNode } from "#compiler/ir/rel.ts"
import { elisionKinds, placementTarget } from "#compiler/lower/optimize/dedup/policy.ts"
import { problem, type VerificationProblem } from "#test/support/oracle/verify/problems.ts"

/**
 * Each multiplicity rule's class: an elision certificate leads with an elision reason; every other rule certifies
 * a proof. Total over MultiplicityRule, and its type fixes each entry, so a new rule is classified where it is added.
 */
const multiplicityRuleClass: {
	readonly [R in MultiplicityRule]: R extends ElisionRule ? "elision" : "proof"
} = {
	"R02.existence": "proof",
	"R17.unionAll": "proof",
	"R17.recursiveTerms": "proof",
	"R17.placement": "proof",
	"R17.elide.retainedPrimaryKey": "elision",
	"R17.elide.oneToOneJoin": "elision",
	"R17.elide.combinedJoinKeys": "elision",
	"R17.elide.groupedOutputKey": "elision",
	"R17.elide.fixedKeyComponent": "elision",
	"R17.elide.existentialObservation": "elision",
	"R17.elide.globalRecursiveClosure": "elision",
	"R17.elide.inheritedDerivedKey": "elision",
	"R17.elide.deduplicatedInput": "elision",
	"R17.elide.finiteFacts": "elision",
	"R17.elide.exactDeduplication": "elision",
	"R17.elide.atMostOneRow": "elision",
	"R17.elide.disjointArms": "elision",
	"R17.elide.injectiveRepresentation": "elision",
	"R17.elide.uniqueOrdinal": "elision"
}

/** Whether a multiplicity rule is an elision, which names its leading evidence after the prefix. */
export const isElisionRule = (rule: MultiplicityRule): rule is ElisionRule =>
	multiplicityRuleClass[rule] === "elision"

/** What verification reads of a plan: everything it claims, nothing it derived. */
export interface PlanUnderVerification {
	readonly context: TemplateContext
	readonly realization: Readonly<Record<NodeId, Realization>>
	readonly certificates: ReadonlyArray<Certificate<MultiplicityRule>>
}

interface VerificationEnv {
	/** The execution context the artifact is compiled for. */
	readonly context: TemplateContext
	/** The compilation's catalog, which the plan's proofs were made under. */
	readonly catalog: EvidenceCatalog
	/** How the program consumes its roots. */
	readonly roots: RootObservation
}

const nodeLabel = (node: RelNode): string => `${node.kind} ${node.id}`

/** The nodes of the DAG under verification by label: a plan's records and a certificate's names read through them. */
type Labelled = ReadonlyMap<NodeId, RelNode>

const coverage = (
	dag: RelDag,
	labelled: Labelled,
	plan: PlanUnderVerification
): ReadonlyArray<VerificationProblem> => {
	const out: Array<VerificationProblem> = []
	for (const node of topoOrder(dag)) {
		const r = plan.realization[node.id]
		if (r !== "plain" && r !== "distinct") {
			out.push(
				problem(
					"realizationCoverage",
					`node ${node.id}`,
					"a realization, plain or distinct, for every node"
				)
			)
		}
	}
	for (const id of Arr.map(Rec.keys(plan.realization), (k) => NodeId(k))) {
		if (!labelled.has(id)) {
			out.push(
				problem("realizationCoverage", `node ${id}`, "a realization only for nodes of the DAG")
			)
		}
	}
	return out
}

/**
 * Whether a node keeps its exact set form whatever the evidence, as the README states it: recursion its recursive
 * UNION, which removes states repeated within and across iterations, and INTERSECT and EXCEPT theirs, with no ALL form.
 */
const keepsSetForm = (node: RelNode): boolean =>
	node.kind === "Recursive" || node.kind === "Intersect" || node.kind === "Difference"

/**
 * Whether only an emptiness test reads a node's repeats, as the consumer table states it (observingEdges): every reader
 * an existence test reading it as its right side, or a projection, a filter, a step or a region whose own repeats only
 * such a test reads; never a root, which the program's result reads.
 */
const ignoredBy = (order: ReadonlyArray<RelNode>, roots: ReadonlyArray<RelNode>) => {
	const readers = new Map<RelNode, Array<RelNode>>()
	for (const node of order) {
		for (const input of inputsOf(node)) {
			readers.getOrInsertComputed(input, () => []).push(node)
		}
	}
	const ignored = (node: RelNode): boolean => {
		const of = readers.get(node) ?? []
		return (
			!roots.includes(node) &&
			of.length > 0 &&
			Arr.every(of, (r) =>
				r.kind === "SemiJoin" || r.kind === "AntiJoin" || r.kind === "MarkJoin"
					? r.right === node && r.left !== node
					: (r.kind === "ProjectSet" ||
							r.kind === "Filter" ||
							r.kind === "Step" ||
							r.kind === "MatchRegion") &&
						ignored(r)
			)
		)
	}
	return ignored
}

const setForms = (
	a: PhysicalAnalysis,
	plan: PlanUnderVerification,
	roots: ReadonlyArray<RelNode>
): ReadonlyArray<VerificationProblem> => {
	const unobserved = ignoredBy(a.order, roots)
	const out: Array<VerificationProblem> = []
	for (const node of a.order) {
		const id = node.id
		const r = plan.realization[id]
		if (keepsSetForm(node) && r !== "distinct") {
			out.push(
				problem(
					"pinnedSetForm",
					`${node.kind} ${id}`,
					node.kind === "Recursive"
						? "recursive feedback keeps its recursive UNION; no UNION ALL elision applies to it"
						: "INTERSECT and EXCEPT keep their set forms; no ALL form is admitted"
				)
			)
		}
		if (deliveredInput(node) !== undefined && r === "distinct") {
			out.push(
				problem(
					"unrealizableDistinct",
					`${node.kind} ${id}`,
					"a duplicate elimination on a node with a fragment of its own; an attachment, a law query and an ordered result deliver another node's rows, so the DISTINCT sits on that node"
				)
			)
		}
		if (
			node.kind === "Union" &&
			r === "plain" &&
			a.of(node).props.uniqueness.kind !== "plain" &&
			!unobserved(node)
		) {
			out.push(
				problem(
					"unprovedUnionAll",
					`Union ${id}`,
					"UNION ALL only over unique arms pairwise disjoint on their final coerced headings, or one whose repeats only an emptiness test reads"
				)
			)
		}
	}
	return out
}

/** An input whose repeats its reader observes, and why, as the verifier's own consumer table states it. */
interface Observing {
	/** The node that reads the input, or the program's result, which reads a root. */
	readonly reader: RelNode | "result"
	readonly input: RelNode
	readonly why: string
}

const readerLabel = (reader: Observing["reader"]): string =>
	reader === "result" ? "the program's result" : nodeLabel(reader)

/**
 * The verifier's own consumer table, stated from the README's meaning of each node and shared with nothing the engine
 * classifies, so a consumer the engine misclassifies still meets its obligation here. A bound (a take, an approximate
 * nearest search), a fold (a group with aggregates, an ordered-set aggregate, a window) and the program's public result
 * observe their input's repeats; every other consumer passes them on, where the analysis's uniqueness of the consumer
 * carries them, or ignores them (an emptiness test, a grouping without aggregates, a set operator, recursion's UNION, a
 * law's violation query, an attachment's child, whose repeats the attachment's own set absorbs: lower/shapes/attach
 * attachedSet deduplicates every child nothing proves unique per parent). The pinned set forms are judged by setForms.
 * It states meaning alone: the engine's observations for work (analysis/physical/consumers.ts: a region's lone factor,
 * an occurrence before a step, a projection that calls a function) change no reader's rows, so a plan without their
 * DISTINCT is slower, never wrong, and only the elisions that read its rows as a set answer for it here.
 */
export const observingEdges = (
	dag: RelDag,
	order: ReadonlyArray<RelNode>,
	roots: RootObservation
): ReadonlyArray<Observing> => [
	...Arr.flatMap(order, (node): ReadonlyArray<Observing> => {
		const by = (input: RelNode, why: string): ReadonlyArray<Observing> => [
			{ reader: node, input, why }
		]
		switch (node.kind) {
			case "Take":
				return by(node.input, "a bound selects among rows")
			case "ApproximateNearest":
				return by(node.source, "a candidate bound selects among rows")
			case "Group":
				return node.aggs.length > 0 ? by(node.input, "an aggregate folds every row") : []
			case "OrderedSetAggregate":
				return by(node.input, "an ordered-set aggregate reads every row")
			case "Window":
				return by(node.input, "a window function numbers or folds every row")
			case "Call":
				return Arr.flatMap(callArgs(node.function), (a) =>
					a.kind === "rows" ? by(a.rows, "a call reads its rows argument whole") : []
				)
			case "Base":
			case "Closed":
			case "Context":
			case "InputSet":
			case "Delta":
			case "SelfRef":
			case "MatchRegion":
			case "Filter":
			case "ProjectSet":
			case "Step":
			case "OrderedResult":
			case "Produce":
			case "SemiJoin":
			case "AntiJoin":
			case "MarkJoin":
			case "Union":
			case "Intersect":
			case "Difference":
			case "Recursive":
			case "Forbid":
			case "Attach":
				return []
		}
	}),
	...Arr.flatMap(dag.roots, (root): ReadonlyArray<Observing> =>
		roots === "result" && root.kind !== "Forbid"
			? [
					{
						reader: "result",
						input: root,
						why: "the program's result is a public set"
					}
				]
			: []
	)
]

/**
 * Every observing edge of the verifier's own table (observingEdges) whose input's physical keys, under the plan's
 * realization, do not identify a row by the input's whole heading and whose rows nothing proves distinct facts
 * (PhysicalProps facts): a consumer that would see repeats nothing proves away.
 */
const obligations = (
	dag: RelDag,
	a: PhysicalAnalysis,
	roots: RootObservation
): ReadonlyArray<VerificationProblem> =>
	Arr.flatMap(observingEdges(dag, a.order, roots), (o): ReadonlyArray<VerificationProblem> => {
		const props = a.of(o.input).props
		return keyedBy(props, props.columns) !== undefined || props.facts !== "unproved"
			? []
			: [
					problem(
						"unprovedMultiplicity",
						`${readerLabel(o.reader)} reading ${nodeLabel(o.input)}`,
						`a proof or a placed duplicate elimination for the repeats it observes on (${Arr.join(props.columns, ", ")}), because ${o.why}`
					)
				]
	})

/** The certificate the recomputed analysis proves for the rewrite a certificate names, or a reason it cannot. */
const rederive = (
	labelled: Labelled,
	a: PhysicalAnalysis,
	plan: PlanUnderVerification,
	cert: Certificate<MultiplicityRule>,
	rule: Exclude<MultiplicityRule, typeof multiplicityRules.placement>
): Result.Result<Certificate<MultiplicityRule>, CompileError> | string => {
	const [output] = cert.outputs
	if (output === undefined || cert.outputs.length !== 1) {
		return "exactly one output node"
	}
	const node = labelled.get(output)
	if (node === undefined) {
		return "an output node of the DAG"
	}
	const r = plan.realization[output]
	if (isElisionRule(rule)) {
		if (r !== "plain" || !elisionKinds.includes(node.kind)) {
			return "a plain realization of a node whose conservative form deduplicates"
		}
		return elisionCertificate(a, node)
	}
	switch (rule) {
		case multiplicityRules.unionAll:
			return r === "plain" ? unionAllCertificate(a, node) : "a union realized as UNION ALL"
		case multiplicityRules.existence:
			return existenceCertificate(a, node)
		case multiplicityRules.recursiveTerms:
			return r === "distinct" ? recursiveTermsCertificate(a, node) : "a recursive UNION"
	}
}

/**
 * The placement certificates a plan's placement on `input` before `output` may carry, rebuilt from the DAG
 * (placedDeduplication), or what the placement lacks. A node realized `distinct` deduplicates what an observing consumer of it needs, through the nodes
 * that only deliver its rows (placementTarget), or the program's result its root delivers, which the certificate names
 * as the placed node itself. The consumer is classified as realized plain: a placement placed later on the consumer
 * itself absorbs the repeats it once observed, but this placement still deduplicates what it needed then.
 */
const placements = (
	dag: RelDag,
	a: PhysicalAnalysis,
	plan: PlanUnderVerification,
	env: VerificationEnv,
	input: RelNode,
	output: RelNode
): ReadonlyArray<Result.Result<Certificate<MultiplicityRule>, CompileError>> | string => {
	if (plan.realization[input.id] !== "distinct") {
		return "a duplicate elimination the plan actually places"
	}
	const realized = (node: RelNode): Realization => a.of(node).realization
	return Arr.flatMap(
		classifyEdges(dag, a.order, {
			realization: (node) => (node === output ? "plain" : realized(node)),
			roots: env.roots
		}),
		(e) =>
			e.sensitivity === "observes" &&
			placementTarget(e.input) === input &&
			consumerOutput(e.consumer, input) === output
				? [placedDeduplication(input, output, a.of(e.input).props.columns)]
				: []
	)
}

/**
 * An EXISTS whose right side no other consumer observes carries no DISTINCT there.
 *
 * Seed and step feeding the recursive UNION directly carry no DISTINCT of their own.
 */
const certificates = (
	dag: RelDag,
	labelled: Labelled,
	a: PhysicalAnalysis,
	plan: PlanUnderVerification,
	env: VerificationEnv
): ReadonlyArray<VerificationProblem> => {
	const out: Array<VerificationProblem> = []
	/** A placement certificate against the placements the recomputed analysis proves for its one input and output. */
	const placementProblems = (
		cert: PlanUnderVerification["certificates"][number],
		where: string
	): ReadonlyArray<VerificationProblem> => {
		const [inputId] = cert.inputs
		const [outputId] = cert.outputs
		const input = inputId === undefined ? undefined : labelled.get(inputId)
		const output = outputId === undefined ? undefined : labelled.get(outputId)
		if (
			input === undefined ||
			output === undefined ||
			cert.inputs.length !== 1 ||
			cert.outputs.length !== 1
		) {
			return [problem("certificate", where, "exactly one input and one output, nodes of the DAG")]
		}
		const rebuilt = placements(dag, a, plan, env, input, output)
		if (typeof rebuilt === "string") {
			return [problem("certificate", where, rebuilt)]
		}
		return Arr.some(rebuilt, (r) => r.ok && canonicalEquals(r.value, cert))
			? []
			: [problem("certificate", where, "the certificate the recomputed analysis proves")]
	}
	for (const [i, cert] of plan.certificates.entries()) {
		const where = `certificate ${i} (${cert.rule})`
		if (!contextAdmits(env.context, cert.context)) {
			out.push(
				problem(
					"certificate",
					where,
					`evidence of context ${cert.context}, which ${env.context} does not admit`
				)
			)
		}
		const rule = cert.rule
		if (rule === multiplicityRules.placement) {
			appendAll(out, placementProblems(cert, where))
			continue
		}
		const derived = rederive(labelled, a, plan, cert, rule)
		if (typeof derived === "string") {
			out.push(problem("certificate", where, derived))
		} else if (!derived.ok) {
			out.push(problem("certificate", where, derived.error.message))
		} else if (!canonicalEquals(derived.value, cert)) {
			out.push(problem("certificate", where, "the certificate the recomputed analysis proves"))
		}
	}
	const has = (
		rule: MultiplicityRule,
		pick: (c: Certificate<MultiplicityRule>) => ReadonlyArray<NodeId>,
		id: NodeId
	) => Arr.some(plan.certificates, (c) => c.rule === rule && pick(c).includes(id))
	const hasElision = (id: NodeId) =>
		Arr.some(plan.certificates, (c) => isElisionRule(c.rule) && c.outputs.includes(id))
	for (const node of a.order) {
		const id = node.id
		const r = plan.realization[id]
		const props = a.of(node).props
		if (
			r === "distinct" &&
			!keepsSetForm(node) &&
			node.kind !== "Union" &&
			!has(multiplicityRules.placement, (c) => c.inputs, id)
		) {
			out.push(problem("missingCertificate", `${node.kind} ${id}`, "an R17.placement certificate"))
		}
		const several = node.kind === "Union" && Arr.flatMap(node.groups, (g) => g.arms).length > 1
		if (
			r === "plain" &&
			elisionKinds.includes(node.kind) &&
			props.uniqueness.kind === "plain" &&
			(several ? !has(multiplicityRules.unionAll, (c) => c.outputs, id) : !hasElision(id))
		) {
			out.push(
				problem(
					"missingCertificate",
					`${node.kind} ${id}`,
					several ? "an R17.unionAll certificate" : "an R17.elide certificate"
				)
			)
		}
		if (
			(node.kind === "SemiJoin" || node.kind === "AntiJoin") &&
			!a.of(node.right).observed &&
			!has(multiplicityRules.existence, (c) => c.outputs, id)
		) {
			out.push(problem("missingCertificate", `${node.kind} ${id}`, "an R02.existence certificate"))
		}
		if (
			node.kind === "Recursive" &&
			!a.of(node.base).observed &&
			!a.of(node.step).observed &&
			!has(multiplicityRules.recursiveTerms, (c) => c.outputs, id)
		) {
			out.push(
				problem("missingCertificate", `Recursive ${id}`, "an R17.recursiveTerms certificate")
			)
		}
	}
	return out
}

interface MultiplicityVerification {
	readonly analysis: PhysicalAnalysis
	readonly problems: ReadonlyArray<VerificationProblem>
}

/**
 * Structural obligation verification, a property of the test kernel (verify/index.ts checkedLowering).
 *
 * "Verify that every required set boundary is discharged and that no sensitive consumer sees unproved multiplicity. Do
 * not merely scan SQL for DISTINCT keywords." Verification recomputes the physical analysis of the plan's realization
 * from the DAG, the execution context and the evidence catalog, and trusts nothing the plan says about itself:
 *
 * - the plan is for this execution context, and names a realization for every node;
 * - recursive closure keeps its recursive UNION and INTERSECT and EXCEPT their set forms;
 * - no node that only delivers another node's rows (an attachment, a law query, an ordered result) is realized
 *   `distinct`: it has no fragment of its own, so no emission could carry that DISTINCT (rel.ts deliveredInput);
 * - a union realized as UNION ALL has a plain form a physical key proves unique, unique arms pairwise disjoint on their
 *   final coerced headings, or its repeats only an emptiness test reads (`ignoredBy`), which asks whether a row exists;
 * - every observing edge of the verifier's own consumer table (observingEdges), not the engine's, is discharged by the
 *   input's physical keys: COUNT, SUM, a bound, a page, a window, an attachment or the public result never sees an
 *   input whose repeats nothing proves away (a fold reads its input on the input's whole heading, of which its bound
 *   tuple is a key);
 * - every certificate is the one the recomputed analysis proves for the rewrite it names, equal in every field, in an
 *   evidence context the execution context admits, and every rewrite the realization performs has its certificate.
 *   A placement's is rebuilt for the placement the plan performs, from the DAG and what its consumer needs.
 */
export const verifyMultiplicity = (
	dag: RelDag,
	plan: PlanUnderVerification,
	env: VerificationEnv
): Result.Result<MultiplicityVerification, CompileError> => {
	const context =
		plan.context === env.context
			? []
			: [
					problem(
						"context",
						"the plan",
						`a plan compiled for the ${env.context} context, not ${plan.context}; a weaker context runs the conservative artifact`
					)
				]
	const labelled = nodesByLabel(dag)
	const covered = coverage(dag, labelled, plan)
	const a = analyzePhysical(dag, {
		context: env.context,
		realization: (id) => plan.realization[id],
		catalog: env.catalog,
		roots: env.roots
	})
	return Result.ok({
		analysis: a,
		problems: [
			...context,
			...covered,
			...setForms(a, plan, dag.roots),
			...obligations(dag, a, env.roots),
			...certificates(dag, labelled, a, plan, env)
		]
	})
}
