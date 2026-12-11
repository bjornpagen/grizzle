/**
 * No rewrite pass weakens what the logical analysis proves of a node it leaves standing: over the rewrite pipeline run
 * pass by pass as the compile runs it (lower/optimize/pipeline.ts rewritePasses), each node of the DAG a pass hands on
 * that stands under a label of the DAG it was given, of one kind and one heading, holds every value its column was
 * fixed to before (logical/props.ts fixedNames, by identity, fixedNameKey) and proves every key it proved before. A
 * pass keeps a node's rows under its label, so what held of them holds still: a pass that spells a column's value
 * another way (lower/optimize/propagate, a column read as the parameter a filter holds it at) leaves its value class
 * whole (logical/props.ts ValueClasses), its other names among it.
 *
 * The reads are generated public programs (oracle/public/generate.ts), as the optimized lowering's suite draws them
 * (test/unit/lower/public-programs.test.ts), whose unions of arms told apart by literals and parameters are where a
 * substitution once lost a name a union's key rested on.
 *
 * Oracle: specification, the analysis of the DAG before each pass against its analysis after.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { followed } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { checkQuery } from "#compiler/check/index.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import { makePassContext } from "#compiler/ir/pass.ts"
import type { RelNode } from "#compiler/ir/rel.ts"
import { evidenceCatalog } from "#compiler/laws/model/catalog.ts"
import {
	analyzeLogical,
	everyNode,
	loweringEvidence,
	SharedAnalyses
} from "#compiler/logical/annotate.ts"
import { fixedNameKey, fixedNames, type Props } from "#compiler/logical/props.ts"
import type { Framed } from "#compiler/lower/optimize/demand/frame.ts"
import { optimizedInput, rewritePasses } from "#compiler/lower/optimize/pipeline.ts"
import { queryInput } from "#compiler/program/input.ts"
import { succeeded } from "#test/support/assert.ts"
import { type FixtureSchema, testArtifacts, testCompile } from "#test/support/compile.ts"
import { buildRoot, buildSchema } from "#test/support/oracle/public/build.ts"
import { caseSketchGen, resolveCase } from "#test/support/oracle/public/generate.ts"
import { printCase } from "#test/support/oracle/public/print.ts"
import { checking, checkOptions } from "#test/support/policy.ts"

/** Each node of a DAG with its properties, by label. */
const propsByLabel = (framed: Framed, analyses: SharedAnalyses): ReadonlyMap<string, Props> => {
	const analysis = succeeded(analyzeLogical(framed.query.dag, analyses, everyNode))
	return new Map(
		Arr.flatMap(topoOrder(framed.query.dag), (node) => {
			const props = analysis.props.get(node)
			return props === undefined ? [] : [[node.id, props] as const]
		})
	)
}

/**
 * The passes that move part of a cell's work to a new cell above it under the cell's own label, so the label's rows
 * are those of the part left: R01's fusion, which inlines a region's chain and states the chain's predicates in a
 * Filter it inserts above the fused region (lower/optimize/fuse), and R02's existence test, a region's occurrence read
 * as a semi-join of the region's rest (lower/optimize/existence). Every other pass keeps a cell's rows under its label.
 */
const regrouping: ReadonlySet<string> = new Set(["fuse", "existence"])

/** Whether two nodes are one cell a pass left standing: one label, one kind, one heading. */
const sameCell = (a: RelNode, b: RelNode): boolean =>
	a.kind === b.kind &&
	a.heading.length === b.heading.length &&
	Arr.every(a.heading, (h, i) => b.heading[i]?.name === h.name)

/** What `after` lost of `before`, a node the pass `pass` left standing: each name and key it no longer holds. */
const weakened = (pass: string, before: Props, after: Props): ReadonlyArray<string> => [
	...Arr.flatMap(before.columns, (c) => {
		const held = new Set(Arr.map(fixedNames(after, c), (v) => fixedNameKey(v.name)))
		return Arr.flatMap(fixedNames(before, c), (v) => {
			const name = fixedNameKey(v.name)
			return held.has(name) ? [] : [`${pass} at ${before.node.id}: ${c} no longer fixed to ${name}`]
		})
	}),
	...(before.discriminant.length > 0 || after.distinct !== "native"
		? []
		: Arr.flatMap(before.keys, (k) =>
				after.prove(k.key) === undefined
					? [`${pass} at ${before.node.id}: no longer keyed by (${Arr.join(k.key, ", ")})`]
					: []
			))
]

/**
 * Each rewrite pass of `read` over `schemaValue`, the read checked and annotated as the optimized lowering's input,
 * weakens no node it leaves standing: what each such node lost, none.
 */
const passLosses = (schemaValue: FixtureSchema, read: unknown): ReadonlyArray<string> => {
	const artifacts = succeeded(testArtifacts(schemaValue, testCompile))
	const input = succeeded(queryInput(read))
	const checked = checkQuery(checking(schemaValue), input.desc, checkOptions("query"))
	if (!checked.ok) {
		return []
	}
	const catalog = evidenceCatalog(artifacts)
	const analyses = new SharedAnalyses(loweringEvidence("snapshot", catalog), () => true)
	const start = optimizedInput(checked.value, analyses)
	if (!start.ok) {
		return []
	}
	const ctx = makePassContext({ evidenceContext: "snapshot", catalog })
	let framed: Framed = { query: start.value.query, held: "none", certificates: [] }
	const lost: Array<string> = []
	for (const pass of rewritePasses(analyses)) {
		const out = pass.framed(framed, ctx)
		if (!out.ok) {
			return lost
		}
		if (out.value.query.dag !== framed.query.dag && !regrouping.has(pass.name)) {
			const before = propsByLabel(framed, analyses)
			for (const [label, after] of propsByLabel(out.value, analyses)) {
				const was = before.get(label)
				if (was !== undefined && sameCell(was.node, after.node)) {
					for (const loss of weakened(pass.name, was, after)) {
						lost.push(loss)
					}
				}
			}
		}
		framed = out.value
	}
	return lost
}

/**
 * No rewrite pass weakens the fixed names or the keys of a node it leaves standing, over generated public programs.
 *
 * Budget: 100 runs and 150 steered cases, what the optimized lowering's suite draws at a quarter of its runs: every
 * case runs the pipeline once and analyses each pass's DAG twice.
 */
export const noRewritePassWeakensTheFixedNamesOrTheKeysOfANodeItLeavesStanding = property.explore(
	followed(caseSketchGen, resolveCase),
	{
		needs: {},
		budget: { floor: 100, steered: 150 },
		situations: [] satisfies ReadonlyArray<Reached<never>>,
		check:
			(_, _n: Case<never>) =>
			([, c]) =>
				Effect.sync(() => {
					const built = buildSchema(c.schema)
					for (const read of c.reads) {
						if (read.kind === "query") {
							const lost = passLosses(built.schema, buildRoot(built, built.schema, read.query))
							assert.deepEqual(lost, [], `what the passes weakened\n${printCase(c)}`)
						}
					}
				}),
		oracle: {
			kind: "specification",
			name: "each node's analysis before a pass against its analysis after it"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/lower/rewrite/pass-boundary.test.ts#noRewritePassWeakensTheFixedNamesOrTheKeysOfANodeItLeavesStanding@small-stack:-:4.0.1.0.1.0.1.0.1.0.1.0.1.0.1.2.1.0.1.0.1.0.1.2.0.1.0.1.2.0.1.0.1.2.1.2.0.1.0.1.0.1.0.1.0.1.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.1.0.0.0.0.0.0.4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.cn4.0.0.0.0.0.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.1.a44.0.0.0.0.0.0.1.0.0.0.0.1.cn4.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.cn4.0.0.0.0.0.0.0.1.a44.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.pa8.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.0.0.0.0.0.0.2.0.1.0"
				),
				reason:
					"two arms, each Rel0x0 at field0 = 0f (1f) and field1 = $p1_0 ($p1_1), matched at field1 to an interior query's Bool fixed to Red, a union ordered by column0: propagate read each arm's Bool as its parameter, and the projection's Bool lost Red, which every arm's held alike, so the union proved no key in column0 and the order broke the DAG's rule (public-programs, latent since 3e504f03)",
				since: "2026-12-11"
			}
		],
		kills: []
	}
)
