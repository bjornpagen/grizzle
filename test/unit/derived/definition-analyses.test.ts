/**
 * The definitions an installation lowers for its stored relations are annotated through one store, the installation's
 * (physical/derived/definition.ts DefinitionOptions `analyses`, made in physical/derived/objects.ts
 * storedTablesExtension): the installation's definitions are checked in one session, which checks an import they share
 * once, so a sub-DAG two definitions read is annotated once for the installation, where each definition's lowering
 * annotated it again through a store of its own (lower/optimize/pipeline.ts optimizedInput; metis's suite generate, 571
 * definitions, 5,211 annotations of their nodes).
 *
 * The box, exhausted: an installation of a schema whose Item is keyed by a sealed unit's session and a number, and of
 * one or two derived relations W0 and W1, each every row of the top of a chain of 1, 2, 4 or 8 queries over Item, each
 * level two rules reading the level below, one as it stands and one with its k and v swapped, so every rule reads every
 * column of the level below and each W every column of the top: no rewrite of a definition's lowering narrows or
 * rebuilds the chain, which would make its levels nodes of that definition's own. Each W filters the top's v at a bound
 * of its own, so no two are one query. The installation lowers a definition for each level of the chain as well as for
 * each W, each reading the levels below it.
 *
 * Property, counting the calls of logical/props.ts logicalPropsOf while the installation compiles: a second W adds to
 * the installation's annotations what it adds over a chain one level deep, however deep the chain both read. Oracle:
 * specification, a definition annotates its own nodes, never the sub-DAG an earlier definition of its installation
 * annotated. Kill: each definition is annotated through a store of its own, so the second W annotates the chain again,
 * the more the deeper it is.
 *
 * Features: a chain one level deep, and deeper.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type CallCounter, callCounting } from "@bjornpagen/testing/calls"
import { finite, type Gen, int, map } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { relation, schema, sealed, unit } from "#compiler/public/schema.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { derivedBuilder } from "#compiler/schema/relation.ts"
import { succeeded } from "#test/support/assert.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { ownedInput } from "#test/support/policy.ts"

/** A session's items: the chain's source. */
const Item = relation("Item", { session: int4, k: int8, v: int8 }, ["session", "k"])

const Base = schema("DefinitionAnalyses", [Item], [sealed(unit("Session", { session: int4 }))])

/** Every item: the chain's bottom. */
const items = queryOver(Base).rule((r: RuleValue) => {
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
	return queryOver(Base).rule(rule("first", false)).rule(rule("second", true))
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

/** The rows of the top whose v is at least `j`. */
const atLeast = (top: unknown, j: bigint) =>
	queryOver(Base).rule((r: RuleValue) => {
		const t = varsOver(top, "top")
		return r
			.match(top, { session: t["session"], k: t["k"], v: t["v"] })
			.where(r.ge(t["v"], j))
			.find({ session: t["session"], k: t["k"], v: t["v"] })
	})

/** The case's schema: W0, and W1 where it has two, over the top of a chain of `depth` levels. */
const schemaOf = (depth: number, reads: 1 | 2) => {
	const top = chainOf(depth)
	const first = derivedBuilder("W0", atLeast(top, 0n), [])
	return reads === 1
		? schema.extend([Base], "Top", [first], [])
		: schema.extend([Base], "Top", [first, derivedBuilder("W1", atLeast(top, 1n), [])], [])
}

/** The annotations (logical/props.ts logicalPropsOf) while the case's installation compiles. */
const annotations = (depth: number, reads: 1 | 2): Effect.Effect<number, never, CallCounter> => {
	const owned = succeeded(ownedInput(schemaOf(depth, reads)), "the case's schema is owned")
	return Effect.map(
		callCounts(
			Effect.sync(() =>
				succeeded(
					compileInstallation(owned, installOptions(owned)),
					"the case's installation compiles"
				)
			),
			{ props: { file: "packages/engine/src/logical/props.ts", name: "logicalPropsOf" } }
		),
		([, counts]) => counts.props
	)
}

/** An installation's second stored definition annotates its own nodes alone, the chain it reads beside the first annotated once for the installation. */
export const anInstallationsSecondDefinitionAnnotatesItsOwnNodesAloneTheChainItReadsBesideTheFirstAnnotatedOnceForTheInstallation =
	property.exhaust(finite(depthGen), {
		needs: { calls: callCounting },
		situations: ["a chain one level deep", "a deeper chain"],
		check: (_, k) => (depth) =>
			Effect.gen(function* () {
				k.note(depth === 1 ? "a chain one level deep" : "a deeper chain")
				const shallow = (yield* annotations(1, 2)) - (yield* annotations(1, 1))
				const deep = (yield* annotations(depth, 2)) - (yield* annotations(depth, 1))
				assert.ok(shallow > 0, "a second definition annotates its own nodes")
				assert.equal(
					deep,
					shallow,
					`over a chain ${depth} deep the second W adds the annotations it adds over a chain one level deep`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a definition annotates its own nodes, never the sub-DAG an earlier definition of its installation annotated"
		},
		box: "an installation of one or two derived relations, each every row of the top of a chain of 1, 2, 4 or 8 queries over Item at a bound of its own, each level two rules reading every column of the level below",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/derived/objects.ts",
				original: "\t\t\trows: b.checked.definitionRows(),\n\t\t\tanalyses\n",
				replacement:
					"\t\t\trows: b.checked.definitionRows(),\n\t\t\tanalyses: definitionAnalyses()\n",
				why: "Each definition is annotated through a store of its own, as before the installation's definitions shared one: the second W annotates the chain the first did again, the more the deeper it is, and the property fails."
			}
		]
	})
