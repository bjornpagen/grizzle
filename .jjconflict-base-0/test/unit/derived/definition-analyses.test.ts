/**
 * A role's query entries are checked in one session and analyzed through one store (analysis/schema.ts CheckedSchema),
 * and its world views are lowered through one store (physical/access/world-views.ts roleWorldViews,
 * physical/derived/definition.ts DefinitionOptions `analyses`): an import two entries read in place is one node of
 * both, annotated once for the role by the entries' analyses and once by their views' lowerings, where a session of
 * each entry's own made it a node of each, so each analysis and each lowering annotated it again, every store shared
 * or not (two entries over a chain eight levels deep, 184 annotations where one entry had 92). An installation's stored
 * definitions are annotated through a store each (definition.ts lowerDefinition), which this property does not read.
 *
 * The box, exhausted: a login's role over a schema whose Item is keyed by a sealed unit's session and a number, of one
 * or two query entries E0 and E1, each every row of the top of a chain of 1, 2, 4 or 8 queries over Item, each level
 * two rules reading the level below, one as it stands and one with its k and v swapped, so every rule reads every
 * column of the level below and each entry every column of the top: no rewrite of an entry's lowering narrows or
 * rebuilds the chain, which would make its levels nodes of that entry's own. Each entry filters the top's v at a bound
 * of its own, so no two are one query. The chain is no relation of the schema, so each entry reads it in place.
 *
 * Property, counting the calls of logical/props.ts logicalPropsOf while the installation compiles: a second entry adds
 * to the compile's annotations what it adds over a chain one level deep, however deep the chain both read. Oracle:
 * specification, an entry annotates its own nodes, never the sub-DAG an earlier entry of its role annotated.
 *
 * Features: a chain one level deep, and deeper.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type CallCounter, callCounting } from "@bjornpagen/testing/calls"
import { finite, type Gen, int, map } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { login } from "#compiler/program/workload/login.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { relation, schema, unit } from "#compiler/public/schema.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { ownLogin } from "#compiler/schema/own.ts"
import { loginDescOf, roleBuilder as role } from "#compiler/schema/world.ts"
import { succeeded } from "#test/support/assert.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { asDrafted, compilation } from "#test/support/migrate/kit.ts"

/** A session's items: the chain's source. */
const Item = relation("Item", { session: int4, k: int8, v: int8 }, ["session", "k"])

const Base = schema(
	"DefinitionAnalyses",
	[Item],
	[unit.sealed("Session", { session: int4 }, "keyed")]
)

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
			.where(logicValue.ge(t["v"], j))
			.find({ session: t["session"], k: t["k"], v: t["v"] })
	})

/** The case's login: one role of E0, and E1 where it has two, over the top of a chain of `depth` levels. */
const loginOf = (depth: number, entries: 1 | 2) => {
	const top = chainOf(depth)
	const reader =
		entries === 1
			? role(Base, "reader", { E0: atLeast(top, 0n) }, { writes: {}, contexts: [], scope: {} })
			: role(
					Base,
					"reader",
					{ E0: atLeast(top, 0n), E1: atLeast(top, 1n) },
					{ writes: {}, contexts: [], scope: {} }
				)
	return succeeded(
		ownLogin(
			defined(
				loginDescOf(
					login(Base, "server", [reader], {
						connections: 1000,
						sla: { millis: 600_000 },
						workload: []
					})
				),
				"the case's login describes itself"
			)
		),
		"the case's login is owned"
	)
}

/** The annotations (logical/props.ts logicalPropsOf) while the case's installation compiles. */
const annotations = (depth: number, entries: 1 | 2): Effect.Effect<number, never, CallCounter> => {
	const owned = loginOf(depth, entries)
	return Effect.map(
		callCounts(
			Effect.sync(() =>
				succeeded(
					compilation(Base, { ...asDrafted, logins: [owned] }),
					"the case's installation compiles"
				)
			),
			{ props: { file: "packages/engine/src/logical/props.ts", name: "logicalPropsOf" } }
		),
		([, counts]) => counts.props
	)
}

/** A role's second query entry annotates its own nodes alone, the chain it reads in place beside the first annotated
 * once for the role. */
export const aRolesSecondQueryEntryAnnotatesItsOwnNodesAloneTheChainItReadsInPlaceBesideTheFirstAnnotatedOnceForTheRole =
	property.exhaust(finite(depthGen), {
		needs: { calls: callCounting },
		situations: ["a chain one level deep", "a deeper chain"],
		check: (_, k) => (depth) =>
			Effect.gen(function* () {
				k.note(depth === 1 ? "a chain one level deep" : "a deeper chain")
				const shallow = (yield* annotations(1, 2)) - (yield* annotations(1, 1))
				const deep = (yield* annotations(depth, 2)) - (yield* annotations(depth, 1))
				assert.ok(shallow > 0, "a second entry annotates its own nodes")
				assert.equal(
					deep,
					shallow,
					`over a chain ${depth} deep the second entry adds the annotations it adds over a chain one level deep`
				)
			}),
		oracle: {
			kind: "specification",
			name: "an entry annotates its own nodes, never the sub-DAG an earlier entry of its role annotated"
		},
		box: "a login's role of one or two query entries, each every row of the top of a chain of 1, 2, 4 or 8 queries over Item at a bound of its own, each level two rules reading every column of the level below",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/access/world-views.ts",
				original:
					"\t\t\tlowerWorldView(label, analysis.query, { names, catalog: evidence, role: checked, analyses })\n",
				replacement:
					"\t\t\tlowerWorldView(label, analysis.query, { names, catalog: evidence, role: checked, analyses: definitionAnalyses() })\n",
				why: "Each world view is lowered through a store of its own: the second entry's lowering annotates the chain again, so over a chain eight levels deep it adds the chain's annotations to what it adds over one level; the property fails."
			},
			{
				file: "packages/engine/src/analysis/schema.ts",
				original:
					"\t\t\t\t\t\t\t\t\tanalysis: unwrap(analyzeWorld(base, e, entrySession, entryAnalyses)),\n",
				replacement:
					"\t\t\t\t\t\t\t\t\tanalysis: unwrap(analyzeWorld(base, e, entrySession, new SharedAnalyses(queryEvidence, entrySession.closedRoots()))),\n",
				why: "Each query entry is analyzed through a store of its own: the second entry's analysis annotates the chain again, though the chain is one node of both, so a deeper chain adds more; the property fails."
			},
			{
				file: "packages/engine/src/analysis/schema.ts",
				original:
					"\t\t\t\t\t\t\t\t\tanalysis: unwrap(analyzeWorld(base, e, entrySession, entryAnalyses)),\n",
				replacement:
					"\t\t\t\t\t\t\t\t\tanalysis: unwrap(analyzeWorld(base, e, new CheckSession(base.patterns), entryAnalyses)),\n",
				why: "Each query entry is checked in a session of its own, as before: the chain is a node of each entry's own, so both stores share nothing and the second entry annotates the whole chain again in its analysis and in its view's lowering; the property fails."
			}
		]
	})
