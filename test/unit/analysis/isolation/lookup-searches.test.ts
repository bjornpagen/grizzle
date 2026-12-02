/**
 * A lookup that finds no site is searched again only by a path it was not cut short on (analysis/isolation/borrows.ts
 * lookupSites `cut`): its none is kept with the reads of its path its search was cut at, and a search reaching it again
 * by a path that holds them reads the kept none, since it would explore what that search did or less. So each lookup of
 * a member is searched once however many paths reach it, where a count of cuts, which kept no none a cut search found,
 * searched every lookup again by every path to it: exponential in the levels of a class that fans out. metis's suite
 * generate at grizzle 0a6e28ed allocated 119 GiB of its 266 GiB in the change members' borrow proofs (memberBorrows),
 * most of it this search run again (lane M-ALLOC).
 *
 * The box: a member deletes W(v) under unit W(v) at the v of the Head row it reads; Head(w), no role writes, is read at
 * w bound to the v of each of `width` level-1 reads; each read of level i, `width` reads of relations no role writes,
 * keyed (w), is read at w bound to the v of each read of level i + 1 and of Head, back up the chain, which every search
 * below Head is cut at; the last level's reads at w bound to a parameter (`ends`, a key every search finds) or to Head's
 * v alone (none). Depth 1 to 5, width 1 to 3, either end: 30 cases.
 *
 * Oracle: the specification: with a parameter at the end every read is a learned lookup and W is keyed at Head's v, else
 * no lookup finds a site and the delete is refused. Each lookup, Head's and each level read's, 1 + width x depth of them,
 * is searched (siteOfLookup) at most once where it finds a site, which is kept for every path; where it finds none, at most
 * twice: once on a path through Head, cut there, and once on a path that is not, cut nowhere (a level read searched for
 * its own seal, factSeal), kept for every path after.
 *
 * Budget: siteOfLookup runs at most once a lookup that finds a site and twice one that finds none, counted (kernel/calls.ts callCounts), where the cut counter ran it
 * once a path, width^depth times for the deepest reads alone.
 */

import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import { boolean, finite, int, type Space } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type {
	FieldBinding,
	MemberFacts,
	ReadBinding,
	ReadFact,
	RelationFacts
} from "#compiler/analysis/isolation/facts.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { callCounts } from "#test/support/kernel/calls.ts"

interface Chain {
	readonly depth: number
	readonly width: number
	readonly ends: boolean
}

const chains: Space<Chain> = (source) => ({
	depth: int(1, 5)(source),
	width: int(1, 3)(source),
	ends: boolean(source)
})

const facts = (keys: ReadonlyArray<ReadonlyArray<string>>): RelationFacts => ({
	triggerLaws: [],
	keys,
	primary: keys[0] ?? [],
	exclusions: [],
	generated: [],
	countedGroups: [],
	families: [],
	references: [],
	containments: [],
	inserts: { kind: "repeatable" },
	upkept: []
})

type UnitPlace =
	Parameters<typeof borrowInstallation>[2] extends ReadonlyMap<string, infer P> ? P : never

const WRITABLE: ReadonlySet<TablePrivilege> = new Set(["SELECT", "INSERT", "UPDATE", "DELETE"])
const READABLE: ReadonlySet<TablePrivilege> = new Set(["SELECT"])

/** The relation of the j-th read of level i. */
const levelRelation = (i: number, j: number): string => `L${i}_${j}`

/** The read at index of the j-th read of level i: W's read first, Head's second, then each level's. */
const levelRead = (width: number, i: number, j: number): number => 2 + (i - 1) * width + j

/** Each chain's installation afresh, so each case's lookups are searched under an installation of its own. */
const installationOf = (chain: Chain) => {
	const levels = Array.from({ length: chain.depth }, (_, i) =>
		Array.from({ length: chain.width }, (_, j) => levelRelation(i + 1, j))
	).flat()
	return borrowInstallation(
		new Map([
			["W", facts([["v"]])],
			["Head", facts([["w"]])],
			...Arr.map(levels, (relation) => [relation, facts([["w"]])] as const)
		]),
		[
			new Map<string, ReadonlySet<TablePrivilege>>([
				["W", WRITABLE],
				["Head", READABLE],
				...Arr.map(levels, (relation) => [relation, READABLE] as const)
			])
		],
		new Map<string, UnitPlace>([["W", { unit: "W", fields: [{ key: "v", field: "v" }] }]]),
		new Map(),
		new Set(),
		new Set(),
		new Map()
	)
}

const read = (relation: string, bound: NonEmptyReadonlyArray<FieldBinding>): ReadFact => ({
	relation,
	mode: "positive",
	base: "positive",
	probes: [],
	own: false,
	group: { bound }
})

/** A field bound to the v of each read at `at`. */
const storedV = (at: NonEmptyReadonlyArray<number>): ReadBinding => ({
	kind: "stored",
	at: mapNonEmpty(at, (read) => ({ uses: [], read, field: "v" }))
})

/** The reads of level i, in order. */
const levelReads = (chain: Chain, i: number): NonEmptyReadonlyArray<number> =>
	mapNonEmpty(nonEmptyRange(chain.width), (j) => levelRead(chain.width, i, j))

/** 0 to n - 1, n at least 1. */
const nonEmptyRange = (n: number): NonEmptyReadonlyArray<number> => [
	0,
	...Array.from({ length: n - 1 }, (_, j) => j + 1)
]

const memberOf = (chain: Chain): MemberFacts => {
	const reads: Array<ReadFact> = [
		read("W", [{ field: "v", by: storedV([1]) }]),
		read("Head", [{ field: "w", by: storedV(levelReads(chain, 1)) }])
	]
	for (let i = 1; i <= chain.depth; i++) {
		for (let j = 0; j < chain.width; j++) {
			const by: ReadBinding =
				i < chain.depth
					? storedV([...levelReads(chain, i + 1), 1])
					: chain.ends
						? { kind: "param", name: "p" }
						: storedV([1])
			reads[levelRead(chain.width, i, j)] = read(levelRelation(i, j), [{ field: "w", by }])
		}
	}
	return {
		name: "chain",
		statements: [
			{
				writes: [
					{
						relation: "W",
						op: "delete",
						keyedBy: "reads",
						sets: [],
						from: [{ cte: undefined, read: 0 }],
						carriers: []
					}
				],
				reads,
				probes: [],
				cores: [],
				uses: [],
				ctes: [],
				stashes: false,
				fills: []
			}
		]
	}
}

const searchSites = {
	siteOfLookup: { file: "packages/engine/src/analysis/isolation/borrows.ts", name: "siteOfLookup" }
} as const

export const eachLookupIsSearchedOnceHoweverManyCutPathsReachIt = property.exhaust(finite(chains), {
	box: "W(v) under unit W deleted at Head's v; Head and `width` reads a level, `depth` levels, each read keyed by every read of the next and by Head; the last level at a parameter or at Head alone",
	needs: {},
	situations: [],
	check: () => (chain: Chain) =>
		Effect.gen(function* () {
			const at = installationOf(chain)
			const member = memberOf(chain)
			const [proof, counts] = yield* callCounts(
				Effect.sync(() => memberBorrows(member, at)),
				searchSites
			)
			const named = `depth ${chain.depth}, width ${chain.width}, ${chain.ends ? "a parameter at the end" : "Head at the end"}`
			assert.equal(
				proof.faults.length === 0,
				chain.ends,
				`${named}: W is keyed exactly where the chain ends at a parameter`
			)
			const lookups = 1 + chain.width * chain.depth
			const each = chain.ends ? 1 : 2
			assert.ok(
				counts.siteOfLookup <= each * lookups,
				`${named}: ${counts.siteOfLookup} searches of ${lookups} lookups, at most ${each} each`
			)
		}),
	oracle: {
		kind: "specification",
		name: "W is keyed at Head's v exactly where the last level reads a parameter; each lookup is searched at most once where it finds a site, at most twice where it finds none"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original: "\tif (found !== undefined && found.cut.every((r) => seen.has(r))) {\n",
			replacement: "\tif (found !== undefined && found.cut.length === 0) {\n",
			why: "A none kept only where its search was cut at no read of its path, as the cut counter kept: every level read is cut at Head, so each is searched again by every path to it, Head's search with them; the count fails."
		}
	]
})
