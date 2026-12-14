/**
 * A den flow's task reads (test/pg/cli/den-reads.test.ts): `Check` reads the shelves its input's codes name, a query
 * testing the rows den binds from the input's sequence in its where (QTI's filterFacet shape, a FlowRead rows
 * binding), and a snapshot of two bodies at its input's code, read in one READ ONLY REPEATABLE READ transaction.
 */

import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

export const Code = g.refinement("Code", g.str.bytes(32))

export const Shelf = g.relation("Shelf", { code: Code, at: g.timestamp }, (s) => [s.code])

export const Shelves = g.schema("Shelves", [Shelf], [])

/** Each shelf whose code is one of `codes`: the rows tested in the where, as QTI's filterFacet sites test theirs. */
export const shelvesTested = g
	.query("shelvesTested", Shelves)
	.scans(Shelf)
	.params({ codes: g.relationParam({ code: Code }) })
	.rule((r, p) => {
		const { s } = r.vars({ s: Shelf })
		return r
			.atom(Shelf, { code: s.code, at: s.at })
			.select(r.semijoin(p.codes, { code: s.code }))
			.project({ code: s.code, at: s.at })
	})

/** One shelf's stamp and every shelf's code (a whole read its body declares), at one snapshot. */
export const shelfSnapshot = g
	.snapshot("shelfSnapshot", Shelves)
	.params({ code: Code })
	.bodies((q) => ({
		at: q.rule((r, p) => {
			const { s } = r.vars({ s: Shelf })
			return r.atom(Shelf, { code: p.code, at: s.at }).project({ at: s.at })
		}),
		codes: q.scans(Shelf).rule((r) => {
			const { s } = r.vars({ s: Shelf })
			return r.atom(Shelf, { code: s.code, at: s.at }).project({ code: s.code })
		})
	}))

export const shelver = g.principal("shelver", Shelves, [], [shelvesTested, shelfSnapshot], [], [], [])

export const shelverPolicies = [g.readPolicy(shelver, Shelf, (s) => [s.at, s.code], g.allTuples)] as const

const settled = {
	error: den.never,
	uses: [],
	retry: den.untilSettled,
	waits: den.untilSettled,
	commit: den.commitsNothing
} as const

/** A task reading the shelves its input's codes name, and one shelf's snapshot. */
export const Check = den.task("Check", {
	input: den.payload({ code: den.flat(Code), codes: den.sequenceOf(Code) }),
	output: den.nothing,
	reads: (input) => [
		den.read("tested", shelvesTested, { codes: den.rowsOf(input.codes, (c) => ({ code: c })) }),
		den.read("snap", shelfSnapshot, { code: input.code })
	],
	awaits: () => [],
	founded: () => [],
	due: () => den.dueWhenSpawned,
	...settled
})

export const Begin = den.root("Begin", {
	entry: den.commanded(den.given),
	input: den.payload({ code: den.flat(Code), codes: den.sequenceOf(Code) }),
	start: (input) => [Check.of({ code: input.code, codes: input.codes })],
	finish: { reads: [Check], output: den.nothing, ...settled },
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})

export const Checks = den.flow("Checks", Shelves, {
	writer: shelver,
	tasks: [Check],
	groups: [],
	roots: [Begin],
	edges: [],
	resources: [],
	pauseHandles: []
})

export const shelvers = g.loginRole("shelvers", Shelves, [shelver], 8, 10_000)
