/**
 * The read-backs of one write compile are annotated through one store, the compile's (write/readback/lower.ts
 * ReadBackOptions `analyses`, logical/annotate.ts SharedAnalyses): their roots are nodes of the write's one DAG, so a
 * sub-DAG every read-back reads is annotated once for the compile, where each read-back's lowering annotated it again
 * through a store of its own (lower/optimize/pipeline.ts annotatedInput; metis's suite generate, 3,966 annotations of
 * its read-backs' nodes).
 *
 * The box, exhausted: a write inserting one session's items into Out, and one or two read-backs of the rows it added,
 * each joined on its key to the top of a chain of 1, 2, 4 or 8 queries over Item (closed imports, each one node of the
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
import { type CallCounter, callCounting } from "@bjornpagen/testing/calls"
import { finite, type Gen, int, map } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { int4, int8 } from "#compiler/public/fields.ts"
import { param } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { paramValue } from "#compiler/query/build/rule.ts"
import { changeSetOver } from "#compiler/write/changeset/value.ts"
import type { DeltaValue } from "#compiler/write/delta/source.ts"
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
const items = queryOver(Analyses).rule((r: RuleValue) => {
	const item = varsOver(Item, "item")
	return r
		.match(Item, { session: item["session"], k: item["k"], v: item["v"] })
		.find({ session: item["session"], k: item["k"], v: item["v"] })
})

/** A level of the chain: two rules, each reading every column of the level below, the second with its k and v swapped. */
const up = (below: unknown) => {
	const rule = (scope: string, swapped: boolean) => (r: RuleValue) => {
		const t = varsOver(below, scope)
		return r
			.match(below, { session: t["session"], k: t["k"], v: t["v"] })
			.find({ session: t["session"], k: swapped ? t["v"] : t["k"], v: swapped ? t["k"] : t["v"] })
	}
	return queryOver(Analyses).rule(rule("first", false)).rule(rule("second", true))
}

/** The depths of the chain's box: 1, 2, 4 and 8 levels, each twice the one before. */
const depthGen: Gen<number> = map(int(0, 3), (doublings) => 2 ** doublings)

/** The top of a chain of `depth` levels over the items. */
const chainOf = (depth: number) => {
	let level = up(items)
	for (let i = 1; i < depth; i++) {
		level = up(level)
	}
	return level
}

/**
 * The case's write, built through the untyped core, whose chain of levels no type follows: the session's items inserted
 * into Out, and `reads` read-backs, the `j`-th the rows it added whose v is at least `j`, each beside every row of the
 * top of a chain of `depth` levels at its key.
 */
const writeOf = (depth: number, reads: 1 | 2) => {
	const chain = chainOf(depth)
	const inserted = changeSetOver.empty(Analyses).insert(
		Out,
		queryOver(Analyses).rule((r: RuleValue) => {
			const item = varsOver(Item, "item")
			return r
				.match(Item, { session: param("session", int4), k: item["k"], v: item["v"] })
				.find({ session: param("session", int4), k: item["k"], v: item["v"] })
		})
	)
	const readBack = (added: unknown, j: bigint) =>
		queryOver(Analyses).rule((r: RuleValue) => {
			const a = varsOver(Out, "added")
			const t = varsOver(chain, "top")
			return r
				.match(added, { session: paramValue("session", int4), k: a["k"], v: a["v"] })
				.match(chain, { session: t["session"], k: a["k"], v: t["v"] })
				.where(logicValue.ge(a["v"], j))
				.find({ k: a["k"], x: a["v"], y: t["v"], t: t["session"] })
		})
	const first = inserted.read("first", (d: DeltaValue) => readBack(d.added(Out), 0n))
	return reads === 1 ? first : first.read("second", (d: DeltaValue) => readBack(d.added(Out), 1n))
}

/** The annotations (logical/props.ts logicalPropsOf) while the case's write compiles, over a subject of its own. */
const annotations = (depth: number, reads: 1 | 2): Effect.Effect<number, never, CallCounter> => {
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
		needs: { calls: callCounting },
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
		box: "a write inserting a session's items into Out, and one or two read-backs of its added rows, each joined to every column of the top of a chain of 1, 2, 4 or 8 queries over Item, each level two rules reading every column of the level below",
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
