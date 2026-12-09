/**
 * The logical analysis's claims hold on the facts.
 *
 * Every generated query is annotated with its schema's declared keys and containments, under a drawn execution context
 * and drawn containment contexts, and evaluated by the reference evaluator, every evaluation recorded: a correlated
 * node once per outer tuple it was evaluated under. On every relation a node denoted, its claimed cardinality bounds its
 * rows (at most one row unless `many`, exactly one when `one`) and no two rows agree on a claimed logical key; and for
 * every attachment, the children each parent row receives
 * respect the child's claims relative to the parent and the delivered type: exactly one for a bare child. A read inside
 * a transaction may see facts that break a containment only checked at commit, so there the cases drop a target
 * relation's facts and leave its sources orphaned: a deferred containment still proves a bare child, since a delivery
 * is decoded only over committed facts and that COMMIT refuses the state, so a parent with no child in a state that
 * breaks a declared containment breaks no claim, and every other claim holds in it as anywhere. An unsound claim here
 * would let a bare child or a dropped DISTINCT change an answer.
 *
 * - Soundness (keys and cardinality bounds, under every context, delivered types rooted at attachments, bare children
 *   along declared containments and filters over one fact): every claim holds on the reference evaluator's facts, and
 *   every key proof the analysis emits passes the key kernel (test/support/keys/kernel.ts), which reads each rule's
 *   side condition off the DAG alone, and every name the analysis gives a fixed column is one of its node's values: a
 *   literal, a parameter, or a column the node reads from outside it (ir/dag.ts nodeScopes, read apart from the
 *   analysis). Oracle: the reference evaluator, a second implementation; the kernel; and the scope, universal. A
 *   column a node binds holds one value per row, not per evaluation, so it is no value the kernel reads off a
 *   derivation (a kept case) and no name of a fixed column (a kept case). The
 *   bare children's schemas may key a relation by a range key, so a containment into one is a range coverage (a PERIOD
 *   foreign key, coverage in the analysis's evidence), and the proving shapes may narrow its source facts inside their
 *   target's ranges, where a bare child would find none (a kept case).
 * - Idempotence (generated cases, and the proving shapes' bare children): annotating an annotated DAG states what the
 *   first annotation did, node for node. Oracle: universal.
 * - Shared analyses (generated cases): a compile's analyses under one environment reading the annotations of the
 *   sub-DAGs it shares (logical/annotate.ts SharedAnalyses), over DAGs sharing a case's nodes in three orders, each
 *   annotate every node as an analysis of its DAG alone does. Oracle: that analysis, a second implementation.
 *
 * Features: each claim checked (EvidenceFeature), each execution and containment context, an orphaned containment and
 * a range coverage's fact covered apart from its target's ranges; each claim and delivered type for idempotence.
 */
import { ReplayToken } from "@bjornpagen/testing/property"
import { defaultGenConfig, soundnessGenConfig } from "#test/support/oracle/gen/case.ts"
import {
	attachmentRooted,
	holdsOn,
	idempotentOn,
	restatedOn,
	provingCases,
	sharedOn,
	versionsOn,
	sketchedCases
} from "#test/unit/analysis/logical/evidence.fixtures.ts"

/** The logical analysis's claims hold on the facts keys and cardinality bounds over generated cases. */
export const theLogicalAnalysissClaimsHoldOnTheFactsKeysAndCardinalityBoundsOverGeneratedCases =
	holdsOn(sketchedCases(defaultGenConfig), {
		situations: ["claimed at most one row", "claimed one row", "execution transaction"],
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/expr.ts",
				original: `\t\t\treturn inRange(literal.value, range) ? undefined : \`\${literal.value} lies outside \${carrier}\``,
				replacement: `\t\t\treturn inRange(literal.value, range) ? \`\${literal.value} lies outside \${carrier}\` : undefined`,
				why: `Operator mutant (arm-swap) at packages/engine/src/ir/expr.ts:880 in literalProblem: \`inRange(literal.value, range) ? undefined : \`\${literal.value} lies outside \${car\` becomes \`inRange(literal.value, range) ? \`\${literal.value} lies outside \${carrier}\` : und\`; the property fails (lane CATCH, grizzle 0baff5d6).`
			},
			{
				file: "packages/engine/src/ir/expr.ts",
				original: `\t\t\treturn inRange(literal.value, range) ? undefined : \`\${literal.value} lies outside \${carrier}\``,
				replacement: `\t\t\treturn inRange(literal.value, range) ? \`\${literal.value} lies outside \${carrier}\` : undefined`,
				why: `Operator mutant (arm-swap) at packages/engine/src/ir/expr.ts:880 in literalProblem: \`inRange(literal.value, range) ? undefined : \`\${literal.value} lies outside \${car\` becomes \`inRange(literal.value, range) ? \`\${literal.value} lies outside \${carrier}\` : und\`; the property fails (lane CATCH, grizzle 0baff5d6).`
			}
		]
	})

/** The logical analysis's claims hold on the facts keys, cardinality and determinism over cases with lateral sources, shared nodes, windows and approximate searches. */
export const theLogicalAnalysissClaimsHoldOnTheFactsKeysCardinalityAndDeterminismOverCasesWithLateralSourcesSharedNodesWindowsAndApproximateSearches =
	holdsOn(sketchedCases(soundnessGenConfig), {
		situations: [
			"claimed at most one row",
			"a correlated MatchRegion evaluated per outer tuple",
			"a correlated Take evaluated per outer tuple",
			"an approximate search"
		],
		kept: [
			{
				token: ReplayToken(
					"test/unit/analysis/logical/evidence.test.ts#theLogicalAnalysissClaimsHoldOnTheFactsKeysCardinalityAndDeterminismOverCasesWithLateralSourcesSharedNodesWindowsAndApproximateSearches:-:1.b.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.8.9.3.1.2.1.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.b.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a relation parameter's two facts apart in a float zero's sign alone, natively equal, were claimed to be told apart by its whole heading as a key",
				since: "2026-11-22"
			},
			{
				token: ReplayToken(
					"test/unit/analysis/logical/evidence.test.ts#theLogicalAnalysissClaimsHoldOnTheFactsKeysCardinalityAndDeterminismOverCasesWithLateralSourcesSharedNodesWindowsAndApproximateSearches:-:1.b.0.1.2.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.b.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.2.1.3.1.0.0.7.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.2.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a region binding a stored relation's float but no key of it read two facts whose floats were the two zeros and was claimed to be told apart by that float as a key",
				since: "2026-11-22"
			},
			{
				token: ReplayToken(
					"test/unit/analysis/logical/evidence.test.ts#theLogicalAnalysissClaimsHoldOnTheFactsKeysCardinalityAndDeterminismOverCasesWithLateralSourcesSharedNodesWindowsAndApproximateSearches:-:2.2.0.1.0.1.a.0.0.1.1.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.2.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.c.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.1"
				),
				reason: "a correlated take over one fact was claimed exactly one row and had none",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/analysis/logical/evidence.test.ts#theLogicalAnalysissClaimsHoldOnTheFactsKeysCardinalityAndDeterminismOverCasesWithLateralSourcesSharedNodesWindowsAndApproximateSearches:-:1.0.0.3.1.0.0.0.0.1.0.0.1.0.0.0.0.1.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.2.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.2.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.9.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.5.0.0.0.5.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.s3d.0.0.0.0.0.6bk.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.2.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.2.0.0.0.0.0.0.0.0.2.3.0.0.0.0.0.0.0.1.1.0.0.0.1.1.1.1.1.0.0.0.1"
				),
				reason:
					"the key kernel refused a lateral equality, reading a column an inner region binds as the value of a column carried out of it",
				since: "2026-11-14"
			},
			{
				token: ReplayToken(
					"test/unit/analysis/logical/evidence.test.ts#theLogicalAnalysissClaimsHoldOnTheFactsKeysCardinalityAndDeterminismOverCasesWithLateralSourcesSharedNodesWindowsAndApproximateSearches:-:1.0.1.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.2.2.1.5.2.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.3.1.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.1.8.3.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.1"
				),
				reason:
					"a region named a fixed column by a column of its own occurrence source, carried from a lateral source",
				since: "2026-11-14"
			}
		],
		kills: [
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\treturn node.heading.every(\n",
				replacement: "\t\treturn [].every(\n",
				why: "A region binding a float of its source but no key of it claims its rows natively distinct (logical/props.ts distinctOf), so two facts whose bound floats are the two zeros give it two natively equal rows under a key; the property fails."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original:
					'\tname.kind !== "outer" || props.outer.get(name.node)?.has(name.column) === true ? name : undefined',
				replacement: '\tname.kind !== "outer" || props.outer.size >= 0 ? name : undefined',
				why: "A node names a fixed column by a column it binds (logical/props.ts nameAt reads no scope): a region carries a lateral source's name of an earlier source's column as a value of its own; the soundness property fails on boundHandleNamed."
			}
		]
	})

/** The logical analysis's claims hold on the facts delivered types over cases rooted at attachments, under every context. */
export const theLogicalAnalysissClaimsHoldOnTheFactsDeliveredTypesOverCasesRootedAtAttachmentsUnderEveryContext =
	holdsOn(sketchedCases(attachmentRooted), {
		situations: ["committedSnapshot containment", "an orphaned containment inside a transaction"],
		kept: [
			{
				token: ReplayToken(
					"test/unit/analysis/logical/evidence.test.ts#theLogicalAnalysissClaimsHoldOnTheFactsDeliveredTypesOverCasesRootedAtAttachmentsUnderEveryContext:-:1.b.0.1.1.0.0.0.0.0.0.0.0.0.0.0.5.2.8.8.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.9.3.1.2.1.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.b.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.4.0.0.0.0.0.2.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a relation parameter's two facts apart in a float zero's sign alone, natively equal, were claimed to be told apart by its whole heading as a key",
				since: "2026-11-22"
			},
			{
				token: ReplayToken(
					"test/unit/analysis/logical/evidence.test.ts#theLogicalAnalysissClaimsHoldOnTheFactsDeliveredTypesOverCasesRootedAtAttachmentsUnderEveryContext:-:1.0.0.4.5.0.0.0.0.0.0.1.0.1.0.0.3.0.0.0.c.0.0.1.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.a.2.3.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.9.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.2.a.9.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.1.3.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.1.0.1.0.0.0.5.2.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.9.0.0.0.0.0.0.0.0.1.3.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.1.5.2.6.1.0.1.8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.2.1.0.5.8.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.2.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.3.0.0.0.0.3.0.0.0.0.0.0.3.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1"
				),
				reason:
					"a union's key told its arms apart at R1's key c, one arm reading R1 at a = 1 and the other an intersection of R1 at a = 0 with another read, and the key kernel, reading no scan through an intersection, refused the sound proof",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/analysis/logical/evidence.test.ts#theLogicalAnalysissClaimsHoldOnTheFactsDeliveredTypesOverCasesRootedAtAttachmentsUnderEveryContext:0:2.0.1.0.2.4.5.0.0.7.0.0.0.0.0.0.1.0.0.0.0.0.1.0.2.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.6.9.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.9.9.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.a.8.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.0.1"
				),
				reason:
					"a recursion's SelfRef, evaluated once per step and reading no outer tuple, was labelled correlated, evaluated under more than one outer tuple, as the reference's evaluations counted its relations by object identity (neon-r2 h-reference#a7)",
				since: "2026-12-08"
			}
		],
		kills: [
			{
				file: "test/support/oracle/reference/evaluations.ts",
				original: "\t\treturn (this.#byNode.get(node)?.size ?? 0) > 1",
				replacement: "\t\treturn this.of(node).length > 1",
				why: "A node is labelled correlated by how many relations its evaluations made again, as before neon-r2 h-reference#a7, so a recursion's SelfRef, one relation per step and no outer tuple read, is claimed correlated."
			},
			{
				file: "packages/engine/src/ir/expr.ts",
				original: `\t\t\treturn inRange(literal.value, range) ? undefined : \`\${literal.value} lies outside \${carrier}\``,
				replacement: `\t\t\treturn inRange(literal.value, range) ? \`\${literal.value} lies outside \${carrier}\` : undefined`,
				why: `Operator mutant (arm-swap) at packages/engine/src/ir/expr.ts:880 in literalProblem: \`inRange(literal.value, range) ? undefined : \`\${literal.value} lies outside \${car\` becomes \`inRange(literal.value, range) ? \`\${literal.value} lies outside \${carrier}\` : und\`; the property fails (lane CATCH, grizzle 0baff5d6).`
			},
			{
				file: "packages/engine/src/ir/expr.ts",
				original: `\t\t\treturn inRange(literal.value, range) ? undefined : \`\${literal.value} lies outside \${carrier}\``,
				replacement: `\t\t\treturn inRange(literal.value, range) ? \`\${literal.value} lies outside \${carrier}\` : undefined`,
				why: `Operator mutant (arm-swap) at packages/engine/src/ir/expr.ts:880 in literalProblem: \`inRange(literal.value, range) ? undefined : \`\${literal.value} lies outside \${car\` becomes \`inRange(literal.value, range) ? \`\${literal.value} lies outside \${carrier}\` : und\`; the property fails (lane CATCH, grizzle 0baff5d6).`
			}
		]
	})

/** The logical analysis's claims hold on the facts bare children along declared containments and filters over one fact. */
export const theLogicalAnalysissClaimsHoldOnTheFactsBareChildrenAlongDeclaredContainmentsAndFiltersOverOneFact =
	holdsOn(provingCases, {
		situations: [
			"delivered one",
			"a filter over one row",
			"an orphaned containment inside a transaction",
			"a range coverage's fact covered apart from its target's ranges"
		],
		kept: [
			{
				token: ReplayToken(
					"test/unit/analysis/logical/evidence.test.ts#theLogicalAnalysissClaimsHoldOnTheFactsBareChildrenAlongDeclaredContainmentsAndFiltersOverOneFact:-:1.b.1.0.0.2.4.0.0.0.0.4.0.0.0.0.0.0.4.1.1.1.0.0.0.0.0.1.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.b.0.0.0.0.0.0.0.0.0.0.0.0.0.1.8.3.8.1.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.1.1.11xc.0.0"
				),
				reason:
					"a projection copying a stored relation's float but no key of it delivered two facts whose floats were the two zeros and was claimed to be told apart by that float as a key",
				since: "2026-11-22"
			},
			{
				token: ReplayToken(
					"test/unit/analysis/logical/evidence.test.ts#theLogicalAnalysissClaimsHoldOnTheFactsBareChildrenAlongDeclaredContainmentsAndFiltersOverOneFact:-:1.7.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.3.9.9.1.2.1.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.b.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0"
				),
				reason:
					"a relation parameter's two facts apart in a float zero's sign alone, natively equal, were claimed to be told apart by its whole heading as a key",
				since: "2026-11-22"
			},
			{
				token: ReplayToken(
					"test/unit/analysis/logical/evidence.test.ts#theLogicalAnalysissClaimsHoldOnTheFactsBareChildrenAlongDeclaredContainmentsAndFiltersOverOneFact:-:1.6.0.2.1.0.0.0.0.0.0.0.0.3.0.0.0.3.0.0.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.8.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.f.0.0.0.1.0.1.0.1.0.2.0.0.0.1.0.0.0.0.2.6.0.0.0.0.0.0.0.0.0.0.7.0.3.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.2.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1"
				),
				reason:
					"a parameter compared with a sum was drawn as Infinity, which its numeric(161, 40) cannot hold",
				since: "2026-11-08"
			},
			{
				token: ReplayToken(
					"test/unit/analysis/logical/evidence.test.ts#theLogicalAnalysissClaimsHoldOnTheFactsBareChildrenAlongDeclaredContainmentsAndFiltersOverOneFact:-:1.d.0.2.2.0.0.0.0.0.0.0.0.1.2.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.2.2.3.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.8.5.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.pa8.0.0.1"
				),
				reason:
					"a range coverage typed a bare child, and a parent covered apart from its target's range had none",
				since: "2026-11-14"
			},
			{
				token: ReplayToken(
					"test/unit/analysis/logical/evidence.test.ts#theLogicalAnalysissClaimsHoldOnTheFactsBareChildrenAlongDeclaredContainmentsAndFiltersOverOneFact:-:1.0.1.2.4.1.7.0.0.0.0.b.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0"
				),
				reason:
					"a closed payload of double precision holding Open 0 and Held -0, one value under PostgreSQL's equality, claimed a key",
				since: "2026-11-19"
			}
		],
		kills: [
			{
				file: "packages/engine/src/logical/props.ts",
				original: '\t\treturn projectsOneRow(reading) ? "native" : "members"',
				replacement: '\t\treturn "native"',
				why: "A projection copying a float of its input but no key of it claims its rows natively distinct (logical/props.ts distinctOf), so two input rows whose floats are the two zeros give it two natively equal rows under a key; the property fails."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original: '\t\treturn reading.input.kind === "row" ? "native" : "members"',
				replacement: '\t\treturn "native"',
				why: "A relation parameter's set claims its rows natively distinct (logical/props.ts distinctOf), so its whole heading is a key though two facts apart in a float zero's sign alone are natively equal; the property fails."
			},
			{
				file: "packages/engine/src/ir/expr.ts",
				original:
					'\t\t\tliteral.kind === "floatSpecial" && literal.value === "-0" ? floatLiteral(0) : literal',
				replacement: "\t\t\tliteral",
				why: "A literal's equality key tells -0 from +0, so a closed payload of both zeros claims a key PostgreSQL's equality breaks (ir/expr.ts nativeEqualityKey); the kept case fails."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\t\t\t...rest,\n\t\t\t\texactlyOne: false,",
				replacement: '\t\t\t\t...rest,\n\t\t\t\texactlyOne: input.card === "one",',
				why: "A filter over an input of exactly one row claims exactly one, though it may drop it (logical/props.ts); the soundness property fails."
			},
			{
				file: "packages/engine/src/logical/attach.ts",
				original:
					"\t\tif (fact.coverage || fact.to.relation !== relation || fact.to.selection.length > 0) {",
				replacement: "\t\tif (fact.to.relation !== relation || fact.to.selection.length > 0) {",
				why: "A range coverage proves a bare child (logical/attach.ts contained), which a parent covered apart from its target's range refutes; the bare-children property fails on rangeCoverageNarrowed."
			}
		]
	})

/** The logical analysis is idempotent: annotating twice states what annotating once states, over cases rooted at plain rows, attachments and unions. */
export const theLogicalAnalysisIsIdempotentAnnotatingTwiceStatesWhatAnnotatingOnceStatesOverCasesRootedAtPlainRowsAttachmentsAndUnions =
	idempotentOn(
		sketchedCases({
			...defaultGenConfig,
			query: {
				...defaultGenConfig.query,
				roots: {
					...defaultGenConfig.query.roots,
					plain: 1,
					attach: 2,
					hetero: 1
				}
			}
		}),
		{
			situations: [
				"claimed at most one row",
				"claimed one row",
				"claimed a logical key",
				"delivered array"
			],
			kept: [],
			kills: [
				{
					file: "packages/engine/src/logical/annotate.ts",
					original: "\t\t: relNode(node.id, { ...body, meta: claims })",
					replacement:
						"\t\t: relNode(node.id, {\n\t\t\t\t...body,\n\t\t\t\tmeta: { ...claims, logicalKeys: [...node.meta.logicalKeys, ...claims.logicalKeys] }\n\t\t\t})",
					why: "A node's claimed keys gather its earlier claims beside the new ones (logical/annotate.ts rebuilt); the idempotence property fails."
				}
			]
		}
	)

/**
 * A DAG restated with its logical metadata states each node as building it again does and builds none the analysis
 * already built: over cases rooted at plain rows, attachments and unions, every node of whose sub-DAG the analysis
 * restated nothing is its annotated node itself.
 */
export const aDagRestatedWithItsLogicalMetadataReusesEveryNodeTheAnalysisAnnotatedAndRestatedNothingOf =
	restatedOn(
		sketchedCases({
			...defaultGenConfig,
			query: {
				...defaultGenConfig.query,
				roots: {
					...defaultGenConfig.query.roots,
					plain: 1,
					attach: 2,
					hetero: 1
				}
			}
		}),
		{
			situations: ["a node the analysis restated", "a node the analysis restated nothing of"],
			kept: [],
			kills: [
				{
					file: "packages/engine/src/logical/annotate.ts",
					original:
						"\t\tif (source === node && !annotation.restated && unchangedEdges(annotated, body)) {",
					replacement:
						"\t\tif (source !== node && !annotation.restated && unchangedEdges(annotated, body)) {",
					why: "withLogicalMeta builds every node again, as at 018bf56dc (logical/annotate.ts): a node the analysis restated nothing of is a new node, not its annotated one, and the property fails."
				},
				{
					file: "packages/engine/src/logical/annotate.ts",
					original:
						"\t\tif (source === node && !annotation.restated && unchangedEdges(annotated, body)) {",
					replacement: "\t\tif (source === node && unchangedEdges(annotated, body)) {",
					why: "withLogicalMeta takes a node the analysis restated as it stands (logical/annotate.ts): an attachment's judged delivered type replaces its own, and the restated DAG differs from building each node again."
				}
			]
		}
	)

/** The logical analysis is idempotent: annotating twice states what annotating once states, over the proving shapes. */
export const theLogicalAnalysisIsIdempotentAnnotatingTwiceStatesWhatAnnotatingOnceStatesOverTheProvingShapes =
	idempotentOn(provingCases, {
		situations: ["delivered one"],
		kept: [],
		kills: [
			{
				file: "packages/text/src/regex/partition.ts",
				original: "openedAs[block] = openedIn.length",
				replacement: "{}",
				why: "Operator mutant 7cb605f240 at packages/text/src/regex/partition.ts:86 in partitionOf: `openedAs[block] = openedIn.length` becomes `{}`; the property fails (the census, lane TESTPOLICY2)."
			}
		]
	})

/**
 * A compile's shared analyses annotate as a fresh analysis does: every analysis reading the annotations an earlier one
 * of the compile recorded, over DAGs sharing a case's nodes in three orders, annotates every node of its DAG as an
 * analysis of that DAG alone does.
 */
export const aCompilesSharedAnalysesAnnotateEveryNodeAsAnAnalysisOfItsDagAloneDoesInEveryOrder =
	sharedOn(
		sketchedCases({
			...defaultGenConfig,
			query: {
				...defaultGenConfig.query,
				roots: {
					...defaultGenConfig.query.roots,
					plain: 1,
					attach: 2,
					hetero: 1
				}
			}
		}),
		{
			situations: [
				"a recorded annotation read again",
				"a shared sub-DAG holding an attachment",
				"a DAG rooted inside a shared sub-DAG"
			],
			kept: [],
			kills: [
				{
					file: "packages/engine/src/logical/annotate.ts",
					original: "\t\t\t\t[...record.exclusive.keys()].every((child) => count(child) === 1) &&",
					replacement: "\t\t\t\t[...record.exclusive.keys()].length >= 0 &&",
					why: "A record is read wherever the DAG gives a child its recording held exclusive another reader (logical/annotate.ts agrees), so the attachment reads the child's revision there; the property fails."
				},
				{
					file: "packages/engine/src/logical/annotate.ts",
					original: "\t\t\t\trecord.shared.every((child) => count(child) !== 1) &&",
					replacement: "\t\t\t\trecord.shared.length >= 0 &&",
					why: "A record is read wherever the DAG leaves a child its recording held read elsewhere one reader (logical/annotate.ts agrees), so the attachment keeps the child unrevised there; the property fails."
				}
			]
		}
	)

/**
 * A compile's versions of a DAG analyzed through one store sharing every node annotate as analyses of each version
 * alone do: the case's own nodes rooted again, and versions built from the first analysis's annotated nodes, as a
 * write's restatement and its rewrites build theirs (write/frontend/compile.ts, the store every analysis of a write
 * reads).
 */
export const aCompilesVersionsOfADagAnalyzedThroughOneStoreSharingEveryNodeAnnotateAsAnalysesOfEachVersionAloneDo =
	versionsOn(
		sketchedCases({
			...defaultGenConfig,
			query: {
				...defaultGenConfig.query,
				roots: {
					...defaultGenConfig.query.roots,
					plain: 1,
					attach: 2,
					hetero: 1
				}
			}
		}),
		{
			situations: [
				"a version of the case's own nodes",
				"a version built from annotated nodes",
				"a version rooted at an annotated attachment's child",
				"an annotated node read as recorded"
			],
			kept: [],
			kills: [
				{
					file: "packages/engine/src/logical/annotate.ts",
					original: "\t\t\t\t[...record.exclusive.keys()].every((child) => count(child) === 1) &&",
					replacement: "\t\t\t\t[...record.exclusive.keys()].length >= 0 &&",
					why: "A record is read wherever a version gives a child its recording held exclusive another reader, so the attachment reads the child's revision there; the property fails."
				},
				{
					file: "packages/engine/src/logical/annotate.ts",
					original:
						"\t\t\texclusive: new Map(Array.from(record.exclusive.values(), (r) => [r.node, r] as const)),",
					replacement: "\t\t\texclusive: new Map(),",
					why: "The record of an annotated attachment holds no child exclusive, so a later version reads it as recorded though another node reads its child's revision there; the property fails."
				},
				{
					file: "packages/engine/src/logical/annotate.ts",
					original:
						"\t\t\tconst annotation: AnnotatedNode = { node: of(node).node, judged, restated: false }",
					replacement:
						"\t\t\tconst annotation: AnnotatedNode = { node: key, judged, restated: false }",
					why: "An annotated exclusive child read as recorded claims its revision relative to its attachment, where a version reading it apart claims its own evidence; the property fails."
				},
				{
					file: "packages/engine/src/logical/annotate.ts",
					original:
						"\t\t\tconst annotation: AnnotatedNode = { node: of(node).node, judged, restated: false }",
					replacement:
						"\t\t\tconst annotation: AnnotatedNode = { node: of(node).node, judged: key, restated: false }",
					why: "An annotated node read as recorded is its own judged twin, though an attachment in it whose judged delivered type is not its delivered type is judged as delivered by an analysis of it; the property fails."
				}
			]
		}
	)
