/**
 * A member's lookups are searched in rounds, each lookup at most once a round (analysis/isolation/borrows.ts
 * searchedSites): the lookups a key's values reach are met breadth first, a lookup still under way holds none, which cuts
 * every cycle among them, and each round decides a lookup, so the searches are the lookups times the rounds, where a
 * search of every path to each lookup, cut at the lookups of its path and kept by the cuts it took, searched each lookup
 * again for every set of lookups a path to it cut it at: exponential in the levels of a class that fans out, or of a
 * UNION whose arms each reach the next level's (metis's showItem: 99 million searches in two minutes). A lookup's
 * sites are kept once decided, a none only once its search has decided every lookup it reaches, so no later search,
 * however it reaches the lookup, searches it again (lane M-ALLOC: metis's suite generate at grizzle 0a6e28ed allocated
 * 119 GiB of its 266 GiB in the change members' borrow proofs, memberBorrows, most of it a search run again).
 *
 * The box: a member deletes W(v) under unit W(v) at the v of the Head row it reads; Head(w), no role writes, is read at
 * w, and each of `width` reads a level, `depth` levels, of relations no role writes, keyed (w), is read at w; the last
 * level's reads at w bound to a parameter (`ends`, a key every search finds) or to Head's v alone (none). Two shapes:
 * a class, Head's w bound to the v of each level-1 read, any one of which holds it, and each level's to the v of each
 * read of the next level and of Head's, back up the chain, which every search below Head meets under way; or a UNION,
 * Head's w a UNION whose arms are the v of each level-1 read, every one of which must hold it, and each level's a
 * UNION whose k-th arm is the v of the next level's k-th read or of Head's. Depth 1 to 5, width 1 to 3 for the class
 * and 2 to 3 for the UNION (a UNION has two arms or more), either end: 50 cases.
 *
 * Oracle: the specification: with a parameter at the end every read is a learned lookup and W is keyed at Head's v, else
 * no lookup finds a site and the delete is refused.
 *
 * Budget: siteOfLookup runs, counted (kernel/calls.ts callCounts), at most once a round for each of the 2 + width x
 * depth lookups (W's own read, Head's, each level's), the rounds depth + 1 where the chain ends at a parameter (the last
 * level decided in the first, each level above it in the next, Head in the last: (depth + 1) x (1 + width x depth / 2)
 * searches in all, either shape) and one where it ends at Head (every lookup under way, none finds a site, every one
 * decided none together and kept), however often the member looks a lookup up again; a search of every path to each
 * lookup ran it width^depth times for the deepest reads alone.
 */

import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert, defined } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { boolean, finite, int, type Space } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import {
	armsOf,
	type FieldBinding,
	type MemberFacts,
	type ReadBinding,
	type ReadFact,
	type RelationFacts
} from "#compiler/analysis/isolation/facts.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { storedClass } from "#test/support/stored-class.ts"

interface Chain {
	readonly shape: "class" | "union"
	readonly depth: number
	readonly width: number
	readonly ends: boolean
}

const chains: Space<Chain> = (source) => {
	const shape = boolean(source) ? "union" : "class"
	return {
		shape,
		depth: int(1, 5)(source),
		width: shape === "union" ? int(2, 3)(source) : int(1, 3)(source),
		ends: boolean(source)
	}
}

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
		new Map(),
		new Map()
	)
}

const read = (relation: string, bound: NonEmptyReadonlyArray<FieldBinding>): ReadFact => ({
	relation,
	mode: "positive",
	base: "positive",
	probes: [],
	columns: [],
	bound
})

/** A field bound to the v of each read at `at`, any one of which holds it. */
const storedV = (at: NonEmptyReadonlyArray<number>): ReadBinding =>
	storedClass(mapNonEmpty(at, (read) => ({ uses: [], read, field: "v" })))

/** The reads of level i, in order. */
const levelReads = (chain: Chain, i: number): NonEmptyReadonlyArray<number> =>
	mapNonEmpty(nonEmptyRange(chain.width), (j) => levelRead(chain.width, i, j))

/** 0 to n - 1, n at least 1. */
const nonEmptyRange = (n: number): NonEmptyReadonlyArray<number> => [
	0,
	...Array.from({ length: n - 1 }, (_, j) => j + 1)
]

/**
 * What read `at`'s w is bound to, each of `reads` with `also` beside it: the class's one binding, any of them holding
 * it, or the UNION's, numbered `at`, an arm each, every one of which must.
 */
const keyedBy = (
	chain: Chain,
	at: number,
	reads: NonEmptyReadonlyArray<number>,
	also: ReadonlyArray<number>
): ReadBinding => {
	const [first, ...rest] = reads
	return chain.shape === "class"
		? storedV([first, ...rest, ...also])
		: {
				kind: "union",
				rows: { uses: [], union: at },
				arms: defined(
					armsOf(Arr.map(reads, (one) => storedV([one, ...also]))),
					"a UNION's two reads at least"
				)
			}
}

const memberOf = (chain: Chain): MemberFacts => {
	const reads: Array<ReadFact> = [
		read("W", [{ field: "v", by: storedV([1]) }]),
		read("Head", [{ field: "w", by: keyedBy(chain, 1, levelReads(chain, 1), []) }])
	]
	for (let i = 1; i <= chain.depth; i++) {
		for (let j = 0; j < chain.width; j++) {
			const by: ReadBinding =
				i < chain.depth
					? keyedBy(chain, levelRead(chain.width, i, j), levelReads(chain, i + 1), [1])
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
						certain: false,
						joined: [[{ kind: "read", at: { cte: "statement", read: 0 } }]]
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

export const eachLookupIsSearchedOnceARound = property.exhaust(finite(chains), {
	box: "W(v) under unit W deleted at Head's v; Head and `width` reads a level, `depth` levels, each read keyed by the reads of the next and by Head, as a class (any one) or a UNION (every member); the last level at a parameter or at Head alone",
	needs: { calls: callCounting },
	situations: [],
	check: () => (chain: Chain) =>
		Effect.gen(function* () {
			const at = installationOf(chain)
			const member = memberOf(chain)
			const [proof, counts] = yield* callCounts(
				Effect.sync(() => memberBorrows(member, at)),
				searchSites
			)
			const named = `${chain.shape}, depth ${chain.depth}, width ${chain.width}, ${chain.ends ? "a parameter at the end" : "Head at the end"}`
			assert.equal(
				proof.faults.length === 0,
				chain.ends,
				`${named}: W is keyed exactly where the chain ends at a parameter`
			)
			const lookups = 2 + chain.width * chain.depth
			const rounds = chain.ends ? chain.depth + 1 : 1
			assert.ok(
				counts.siteOfLookup <= lookups * rounds,
				`${named}: ${counts.siteOfLookup} searches of ${lookups} lookups, at most ${lookups * rounds} in ${rounds} rounds`
			)
		}),
	oracle: {
		kind: "specification",
		name: "W is keyed at Head's v exactly where the last level reads a parameter; each lookup is searched at most once a round, depth + 1 rounds where the chain ends at a parameter and one where it ends at Head"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original: "\t\tkept.set(read, known)\n",
			replacement: "\t\tif (isNonEmpty(known.site)) {\n\t\t\tkept.set(read, known)\n\t\t}\n",
			why: "A none kept by no search, as the cut counter kept no none a cut search found: every later lookup of a read whose search found none searches it, and every read it reaches, again; the count fails where the chain ends at Head."
		},
		{
			file: "packages/engine/src/analysis/isolation/borrows.ts",
			original: "\t\t\tif (site.final) {\n\t\t\t\tdecided.set(read, { site: site.sites })\n",
			replacement:
				"\t\t\tif (site.final || !isNonEmpty(site.sites)) {\n\t\t\t\tdecided.set(read, { site: site.sites })\n",
			why: "A lookup whose sites one under way could change decided at the none it found then: Head and each level read above the last find none in the first round, the last level not yet decided, and are decided none, so W is refused where the chain ends at a parameter; the property fails."
		}
	]
})
