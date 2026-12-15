/**
 * `g.added(R)`, the tuples the call added, is read by an update program's strata alone: a later stratum reads what an
 * earlier one wrote in its own changes (qti-pie's presence gate: the sign of presence only for the sittings this call
 * visited, never a losing answer's), and a query reading it, exported as a read or bound as a later stratum's rows, is
 * refused where it reads them, naming the one way. Two ways to read one fact is one too many: a bound query over
 * `g.added` reads nothing a stratum's own atom does not.
 *
 * Oracle: the specification, g.added's JSDoc in packages/schema/src/schema.ts and value.ts addedOrigin.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"
import { repoRoot } from "#test/support/files.ts"

const Visit = g.relation("Visit", { stage: g.int8, at: g.int8 }, (v) => [v.stage])
const Sign = g.relation("Sign", { stage: g.int8, at: g.int8 }, (s) => [s.stage])
const Ledger = g.schema("Ledger", [Visit, Sign], [])

const visit = g
	.transition(Ledger)
	.params({ visits: g.tuplesOf(Visit) })
	.changes((u, p) => [u.insert(Visit, p.visits)])

/** The sign of presence, read in the stratum's own changes from the visits the stratum before added. */
const signDirect = g.transition(Ledger).changes((u) => [
	u.insert(Sign, (r) => {
		const { v } = r.vars({ v: g.added(Visit) })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		return r.atom(g.added(Visit), { stage: v.stage, at: v.at }).project({ stage: v.stage, at: v.at })
=======
		return r
			.atom(g.added(Visit), { stage: v.stage, at: v.at })
			.project({ stage: v.stage, at: v.at })
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		return r
			.atom(g.added(Visit), { stage: v.stage, at: v.at })
			.project({ stage: v.stage, at: v.at })
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		return r
			.atom(g.added(Visit), { stage: v.stage, at: v.at })
			.project({ stage: v.stage, at: v.at })
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	})
])

/** The visits the call added, as a query: the second way, refused. */
const visitedAdded = g.query("visitedAdded", Ledger).rule((r) => {
	const { v } = r.vars({ v: g.added(Visit) })
	return r.atom(g.added(Visit), { stage: v.stage, at: v.at }).project({ stage: v.stage, at: v.at })
})

const signOf = g
	.transition(Ledger)
	.params({ visited: g.tuplesOf(Sign) })
	.changes((u, p) => [u.insert(Sign, p.visited)])

const cases = [
	"a later stratum reading g.added in its own changes",
	"a query reading g.added, exported",
	"a query reading g.added, bound as a later stratum's rows"
] as const
type Case = (typeof cases)[number]

const exportsOf: Readonly<Record<Case, () => Readonly<Record<string, unknown>>>> = {
	"a later stratum reading g.added in its own changes": () => ({
		Ledger,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		program: g.updateProgram("move", Ledger, g.call, g.sequential(visit, signDirect), [], [], () => [])
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		program: g.updateProgram(
			"move",
			Ledger,
			g.call,
			g.sequential(visit, signDirect),
			[],
			[],
			() => []
		)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}),
	"a query reading g.added, exported": () => ({ Ledger, visitedAdded }),
	"a query reading g.added, bound as a later stratum's rows": () => ({
		Ledger,
		visitedAdded,
		program: g.updateProgram(
			"move",
			Ledger,
			g.call,
			g.sequential(visit, signOf.bind({ visited: visitedAdded })),
			[],
			[],
			() => []
		)
	})
}

const refusedAsAQuery = (described: ReturnType<typeof descOf>): boolean =>
	described.kind === "refused" &&
	Arr.some(
		described.refusals,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		(r) => r.code === "GZ0103" && Str.includes("read g.added in the later stratum's own changes")(r.message)
=======
		(r) =>
			r.code === "GZ0103" &&
			Str.includes("read g.added in the later stratum's own changes")(r.message)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		(r) =>
			r.code === "GZ0103" &&
			Str.includes("read g.added in the later stratum's own changes")(r.message)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		(r) =>
			r.code === "GZ0103" &&
			Str.includes("read g.added in the later stratum's own changes")(r.message)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	)

export const onlyAStratumReadsTheTuplesTheCallAdded = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries(exportsOf[c]()), ([name, value]) => ({
						module: "added.schema.ts",
						export: name,
						value
					}))
				)
				if (c === "a later stratum reading g.added in its own changes") {
					assert.ok(described.kind !== "refused", `${c} is described`)
				} else {
					assert.ok(refusedAsAQuery(described), `${c} is refused where it reads g.added`)
				}
			}),
		oracle: { kind: "specification", name: "g.added's JSDoc and value.ts addedOrigin" },
		box: "a stratum's own read of g.added, and a query's, exported and bound",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/schema.ts",
				original: "origins: [addedOrigin],",
				replacement: "origins: [],",
				why: "A query reads the tuples the call added, a second way to read what a stratum reads."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "allowed: [...stratum.allowed, addedOrigin]",
				replacement: "allowed: stratum.allowed",
				why: "A stratum's own changes may not read the tuples the strata before it added."
			}
		]
	}
)
