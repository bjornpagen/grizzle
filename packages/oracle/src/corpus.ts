/**
 * The oracle's corpus: every input both sides compile. Each entry's inputs are the reference's (F's public API): a
 * candidate whose authoring surface differs reads the same entry through its importer once it has one.
 */

/** A program of grizzle's own tests: a directory of the reference's tree, run under the corpus's configuration. */
export interface Fixture {
	readonly kind: "fixture"
	/** The directory of the reference's tree whose files are the program, copied whole. */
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

type Source = Fixture | Consumer | Handover

export interface Entry {
	readonly name: string
	readonly source: Source
}

export const corpus: ReadonlyArray<Entry> = [
	{
		name: "readme",
		source: { kind: "fixture", dir: "test/types/examples/fixtures", program: "readme.ts" }
	},
	{
		name: "qti-pie",
		source: {
			kind: "consumer",
			consumer: "qti-pie",
			commit: "1e9f4c6ac03583cbfaaf6af1da0ddd2fb3675941"
		}
	},
	{
		name: "metis",
		source: {
			kind: "consumer",
			consumer: "metis",
			commit: "2d2ed40e02244f78a7a488c1d5d5b7fb32f1a69d"
		}
	},
	{
		name: "qti-pie-cases",
		source: {
			kind: "handover",
			awaiting:
				"qti-pie's grizzle-guarding cases (the Timeback plan-law files and COUNT-LIVE's closed-key race test): its archive path, sha and file list"
		}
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
		case "handover":
			return `${entry.name}: awaiting ${source.awaiting}`
	}
}
