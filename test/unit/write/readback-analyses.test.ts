/**
 * The read-backs of one write compile are annotated through one store, the compile's (write/readback/lower.ts
 * ReadBackOptions `analyses`, logical/annotate.ts SharedAnalyses): their roots are nodes of the write's one DAG, so a
 * sub-DAG every read-back reads is annotated once for the compile, where each read-back's lowering annotated it again
 * through a store of its own (lower/optimize/pipeline.ts annotatedInput; metis's suite generate, 3,966 annotations of
 * its read-backs' nodes).
 *
 * The box, exhausted: a write inserting one session's items into Out, and one or two read-backs of the rows it added,
 * each joined on its key to the top of a chain of 1, 4 or 8 queries over Item (closed imports, each one node of the
 * write's DAG whatever reads it), each level two rules reading the level below, one as it stands and one with its k and
 * v swapped, so every rule reads every column of the level below and each read-back every column of the top: no
 * rewrite of a read-back's lowering narrows or rebuilds the chain, which would make its levels nodes of that read-back's
 * own. Each read-back filters the delta's v at a bound of its own, so no two are one query and each is lowered
 * (write/readback/lower.ts loweredOnce).
 *
 * Property, counting the calls of logical/props.ts logicalPropsOf while the write compiles, each compile over a subject
 * of its own, so no read-back's program is kept from another compile: a second read-back adds to the compile's
 * annotations what it adds over a chain one level deep, however deep the chain both read. Oracle: specification, a
 * read-back annotates its own nodes, never the sub-DAG an earlier read-back of its compile annotated. Kill: each
 * read-back is annotated through a store of its own, so the second annotates the chain again, the more the deeper it is.
 *
 * Features: a chain one level deep, and deeper.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { ChangeSet, type DeltaSource } from "#compiler/public/changeset.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { checking } from "#test/support/policy.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"

/** A session's items, and the relation the write inserts them into. */
const Item = relation("Item", { session: int4, k: int8, v: int8 }, ["session", "k"])
const Out = relation("Out", { session: int4, k: int8, v: int8 }, ["session", "k"])

const Analyses = schema("ReadBackAnalyses", [Item, Out], [])

/** Every item: the chain's bottom. */
const items = query(Analyses).rule((r) => {
	const { session: s, k, v: x } = v(Item, "item")
	return r.match(Item, { session: s, k, v: x }).find({ session: s, k, v: x })
})

/** A level of the chain: two rules, each reading every column of the level below, the second with its k and v swapped. */
const up = (below: typeof items): typeof items =>
	query(Analyses)
		.rule((r) => {
			const { session: s, k, v: x } = v(below, "first")
			return r.match(below, { session: s, k, v: x }).find({ session: s, k, v: x })
		})
		.rule((r) => {
			const { session: s, k, v: x } = v(below, "second")
			return r.match(below, { session: s, k, v: x }).find({ session: s, k: x, v: k })
		})

/** The depths of the chain's box. */
type Depth = 1 | 4 | 8

const depthGen: Gen<Depth> = element([1, 4, 8] as const)

/** The top of a chain of `depth` levels over the items. */
const chainOf = (depth: number): typeof items => {
	let level = up(items)
	for (let i = 1; i < depth; i++) {
		level = up(level)
	}
	return level
}

/**
 * The case's write: the session's items inserted into Out, and `reads` read-backs, the `j`-th the rows it added whose v
 * is at least `j`, each beside every row of the top of a chain of `depth` levels at its key.
 */
const writeOf = (depth: number, reads: 1 | 2) => {
	const chain = chainOf(depth)
	const inserted = ChangeSet.empty(Analyses).insert(
		Out,
		query(Analyses).rule((r) => {
			const { k, v: x } = v(Item, "item")
			return r
				.match(Item, { session: r.param("session", int4), k, v: x })
				.find({ session: r.param("session", int4), k, v: x })
		})
	)
	const readBack = (added: DeltaSource<typeof Out>, j: bigint) =>
		query(Analyses).rule((r) => {
			const { k, v: x } = v(Out, "added")
			const { session: t, v: y } = v(chain, "top")
			return r
				.match(added, { session: r.param("session", int4), k, v: x })
				.match(chain, { session: t, k, v: y })
				.where(r.ge(x, j))
				.find({ k, x, y, t })
		})
	const first = inserted.read("first", (d) => readBack(d.added(Out), 0n))
	return reads === 1 ? first : first.read("second", (d) => readBack(d.added(Out), 1n))
}

/** The annotations (logical/props.ts logicalPropsOf) while the case's write compiles, over a subject of its own. */
const annotations = (depth: number, reads: 1 | 2): Effect.Effect<number> => {
	const checked = checking(Analyses)
	const options = writeOver(succeeded(testArtifacts(Analyses, testCompile)))
	const desc = descOf(writeOf(depth, reads))
	return Effect.map(
		callCounts(
			Effect.sync(() =>
				succeeded(compileWrite(checked, desc, options), "the case's write compiles")
			),
			{ props: { file: "packages/engine/src/logical/props.ts", name: "logicalPropsOf" } }
		),
		([, counts]) => counts.props
	)
}

/** A write's second read-back annotates its own nodes alone, the chain it reads beside the first annotated once for the compile. */
export const aWritesSecondReadBackAnnotatesItsOwnNodesAloneTheChainItReadsBesideTheFirstAnnotatedOnceForTheCompile =
	property.exhaust(finite(depthGen), {
		needs: {},
		situations: ["a chain one level deep", "a deeper chain"],
		check: (_, k) => (depth) =>
			Effect.gen(function* () {
				k.note(depth === 1 ? "a chain one level deep" : "a deeper chain")
				const shallow = (yield* annotations(1, 2)) - (yield* annotations(1, 1))
				const deep = (yield* annotations(depth, 2)) - (yield* annotations(depth, 1))
				assert.ok(shallow > 0, "a second read-back annotates its own nodes")
				assert.equal(
					deep,
					shallow,
					`over a chain ${depth} deep the second read-back adds the annotations it adds over a chain one level deep`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a read-back annotates its own nodes, never the sub-DAG an earlier read-back of its compile annotated"
		},
		box: "a write inserting a session's items into Out, and one or two read-backs of its added rows, each joined to every column of the top of a chain of 1, 4 or 8 queries over Item, each level two rules reading every column of the level below",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/program/compile.ts",
				original:
					"\t\tanalyses: new SharedAnalyses(transactionEvidence(frontend.laws), () => true)\n",
				replacement:
					"\t\tget analyses() {\n\t\t\treturn new SharedAnalyses(transactionEvidence(frontend.laws), () => true)\n\t\t}\n",
				why: "Each read-back is annotated through a store of its own, as before the compile's read-backs shared one: the second annotates the chain the first did again, the more the deeper it is, and the property fails."
			}
		]
	})
