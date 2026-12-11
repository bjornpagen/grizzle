/** What witness-work.test.ts reads: the containment over k unions, and the work its compile's witnesses take. */

import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, type Rule, v } from "#compiler/public/query.ts"
import { contained, derived, on, relation, schema } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { type FixtureSchema, fixtureInstallation } from "#test/support/compile.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { owning } from "#test/support/policy.ts"

const Node = relation("Node", { doc: int4, start: int4, kind: int4 }, ["doc", "start"])
const Base = schema("witness_work", [Node], [])

/** A rule reading Node at `kind`, its fact the node's document and start. */
const nodeAt = (kind: number) => (r: Rule<typeof Base>) => {
	const { doc, start } = v(Node, "n")
	return r.match(Node, { doc, start, kind }).find({ doc, a: start })
}

/** Union `i`: two rules, Node at kinds of its own. */
const unionOf = (i: number) =>
	query(Base)
		.rule(nodeAt(2 * i))
		.rule(nodeAt(2 * i + 1))

/** The first level of the target: union 0 read through one rule. */
const first = query(Base).rule((r) => {
	const union = unionOf(0)
	const { doc, a } = v(union, "u")
	return r.match(union, { doc, a }).find({ doc, a })
})
type Level = typeof first

/** Level `i` of the target: the level below and union `i`, matched at one fact's terms, in one rule. */
const levelOver = (lower: Level, i: number): Level => {
	const union = unionOf(i)
	return query(Base).rule((r) => {
		const { doc, a } = v(union, "u")
		return r.match(lower, { doc, a }).match(union, { doc, a }).find({ doc, a })
	})
}

/**
 * The box at `k` unions: From, every node; To, one rule matching k unions of two rules each at the fact's terms (each
 * level of one rule inlined into the one above, each union kept whole, one DefinedMatch of the target's arm); and the
 * containment From ⊆ To, judged by its probes. Distributed, To's arm is 2^k alternatives; read as the negation it is
 * beside From's arm, it is k unions of two arms.
 */
const schemaOf = (k: number): FixtureSchema => {
	const From = derived(
		"From",
		query(Base).rule((r) => {
			const { doc, start } = v(Node, "n")
			return r.match(Node, { doc, start }).find({ doc, a: start })
		})
	)
	const levels = Array.from({ length: k - 1 }, (_, i) => i + 1)
	const To = derived("To", Arr.reduce(levels, first, levelOver))
	return schema.extend(
		[Base],
		"witness_work_1",
		[From, To],
		[contained(on(From, "doc", "a"), on(To, "doc", "a"))]
	)
}

/** The calls the box counts: the links its witnesses tie between an instance of an arm and the scope reading it. */
const work = {
	tiedLinks: { file: "packages/engine/src/analysis/theory/query.ts", name: "tiedLinks" }
} as const

/** The witness work of the box's compile at `k` unions, which installs. */
const witnessWork = (k: number) =>
	Effect.map(
		callCounts(
			Effect.sync(() => {
				const owned = owning(schemaOf(k))
				return succeeded(
					fixtureInstallation(owned, installOptions(owned, "pinned")),
					`${k} unions: the containment installs`
				)
			}),
			work
		),
		([, counts]) => counts.tiedLinks
	)

/** Checks the box's witness work at `k` unions is at most k / (k - 1) times that at k - 1: linear in k. */
export const linearInUnions = (k: number) =>
	Effect.gen(function* () {
		const before = yield* witnessWork(k - 1)
		const at = yield* witnessWork(k)
		assert.ok(before > 0, `${k - 1} unions: the containment's witnesses tie its target's arms`)
		const bound = (before * k) / (k - 1)
		assert.ok(
			at <= bound,
			`${k} unions: ${at} links tied, at most ${bound}, k / (k - 1) times the ${before} at ${k - 1}`
		)
	})
