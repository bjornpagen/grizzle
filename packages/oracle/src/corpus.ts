import { Array as Arr, String as Str } from "effect"
import { referenceCommit } from "#oracle/reference.ts"

/**
 * The oracle's corpus: every input both sides compile. Each entry's inputs are the reference's (F's public API): a
 * candidate whose authoring surface differs reads the same entry through its importer once it has one.
 */

/**
 * A program of grizzle's own tests: a directory of the reference's checkout, run under the corpus's configuration. The
 * README's program is also the shared-database fixture: its configuration installs every installation it declares
 * (twelve) into one database, each with migrations of its own.
 */
export interface Fixture {
	readonly kind: "fixture"
	/** The directory of the reference's checkout whose files are the program, copied whole. */
	readonly dir: string
	/** The program's module in that directory, whose exports are its schemas and logins. */
	readonly program: string
}

/**
 * A consumer's repository at a commit, laid out from its hub (never its checkout) with every submodule at its gitlink,
 * the side's grizzle laid over each vendored grizzle: each of its grizzle configurations is compiled, fresh and over
 * its committed migration history.
 */
export interface Consumer {
	readonly kind: "consumer"
	readonly consumer: "metis" | "qti-pie"
	readonly commit: string
}

/** An entry whose inputs another lane hands over: what the oracle waits for. */
interface Handover {
	readonly kind: "handover"
	readonly awaiting: string
}

/**
 * A historical chain: a consumer's installation as production migrated it, link by link, each link a grizzle commit
 * and the consumer's commit that pinned it, the last link the reference with the consumer's commit at its repin. Tier
 * 2 installs the first link, populates it, migrates it link by link (each migrate audited), and checks the result
 * against the candidate and against a fresh install; tier 1 compares the sides at the last link.
 */
export interface Chain {
	readonly kind: "chain"
	readonly consumer: Consumer["consumer"]
	readonly links: readonly [ChainLink, ...ReadonlyArray<ChainLink>]
}

/** One link of a chain: a grizzle commit and the consumer's commit at it. */
interface ChainLink {
	readonly grizzle: string
	readonly consumer: string
}

/**
 * Generated schemas, the fuzzing corpus (corpus/generated.ts): one program a seed, each a configuration of its own,
 * compiled and hosted by both sides like any fixture, so every seed's differences replay from the seed alone.
 */
export interface Generated {
	readonly kind: "generated"
	readonly seeds: readonly [number, ...ReadonlyArray<number>]
}

type Source = Fixture | Consumer | Chain | Generated | Handover

/**
 * A corpus entry: its name, its source, the claims its workload's calls carry, each a JSON object's text (each call draws one; a role reading
 * no claims ignores them, and one reading claims the entry does not state is refused alike by both sides), and the
 * seed of its choice stream, so a run replays.
 */
export interface Entry {
	readonly name: string
	readonly source: Source
	readonly claims: readonly [string, ...ReadonlyArray<string>]
	readonly seed: number
}

export const corpus: ReadonlyArray<Entry> = [
	{
		name: "readme",
		source: { kind: "fixture", dir: "test/types/examples/fixtures", program: "readme.ts" },
		claims: [
			"{}",
			'{"sub":"user_a","o":{"id":"org_a"}}',
			'{"sub":"user_b","o":{"id":"org_a"}}',
			'{"sub":"user_c","o":{"id":"org_b"}}'
		],
		seed: 1
	},
	{
		name: "qti-pie",
		source: {
			kind: "consumer",
			consumer: "qti-pie",
			commit: "598685248110b9c650d1ca09f87918e78a5600a6"
		},
		claims: ["{}"],
		seed: 2
	},
	{
		name: "metis",
		source: {
			kind: "consumer",
			consumer: "metis",
			commit: "3e6661a83d088be9fd5b952173017cf3ea397820"
		},
		claims: ["{}"],
		seed: 3
	},
	{
		name: "qti-ps1280",
		source: {
			kind: "chain",
			consumer: "qti-pie",
			links: [
				{
					grizzle: "2248ec0478533597a0b77370a3ed01324da669e2",
					consumer: "598685248110b9c650d1ca09f87918e78a5600a6"
				},
				{ grizzle: referenceCommit, consumer: "598685248110b9c650d1ca09f87918e78a5600a6" }
			]
		},
		claims: ["{}"],
		seed: 5
	},
	{
		name: "metis-production",
		source: {
			kind: "chain",
			consumer: "metis",
			links: [
				{
					grizzle: "95f9bdfba08bf98724f6552aa61c47d051d5f42b",
					consumer: "9a150269f512af39ab011a1b57ece1a8bbb68087"
				},
				{ grizzle: referenceCommit, consumer: "3e6661a83d088be9fd5b952173017cf3ea397820" }
			]
		},
		claims: ["{}"],
		seed: 6
	},
	{
		name: "fuzz",
		source: { kind: "generated", seeds: [1, 2, 3, 4, 5, 6, 7, 8] },
		claims: ["{}"],
		seed: 7
	},
	{
		name: "qti-pie-cases",
		source: {
			kind: "handover",
			awaiting:
				"qti-pie's grizzle-guarding cases (the Timeback plan-assertion files and COUNT-LIVE's closed-key concurrency test): its archive path, sha and file list"
		},
		claims: ["{}"],
		seed: 4
	}
]

/** A line naming an entry's source, for `oracle corpus`. */
export const describe = (entry: Entry): string => {
	const source = entry.source
	switch (source.kind) {
		case "fixture":
			return `${entry.name}: grizzle fixture ${source.dir}/${source.program}`
		case "consumer":
			return `${entry.name}: ${source.consumer} at ${source.commit}`
		case "chain":
			return `${entry.name}: ${source.consumer}'s chain ${Arr.join(
				Arr.map(
					source.links,
					(link) => `${Str.slice(0, 8)(link.grizzle)}@${Str.slice(0, 8)(link.consumer)}`
				),
				" -> "
			)}`
		case "generated":
			return `${entry.name}: ${String(source.seeds.length)} generated schemas, seeds ${Arr.join(Arr.map(source.seeds, String), ", ")}`
		case "handover":
			return `${entry.name}: awaiting ${source.awaiting}`
	}
}
