/**
 * A count of the live entries of a kind whose folded title or identifier matches a call's pattern: qti-pie's Timeback
 * patternCountOf, the `query=` list's `total`. A Seekable pattern (scalar/regex/admit.ts AdmittedCallPattern `seek`)
 * reads the table through the trigram indexes its match asks (gin_trgm_ops), their bitmaps ORed, its work bounded by
 * the trigram candidates; an Unseekable one reads the kind's rows as a count of its kind does (few-key-count.test.ts).
 * The statement holds both arms, each gated by the pattern's seek, a bool placeholder the call binds from its admission
 * (sql/bind.ts SeekMint), so one call runs one arm.
 *
 * On PostgreSQL 19, a table of entries of three kinds (trigram-count.fixtures.ts), in each pg_class state
 * (test/support/advice.ts PgClassState), each count run with no advice in force.
 *
 * Oracle: the count equals the rows of the kind `~` matches over a read no index serves; a Seekable count's scans of the
 * table are a Bitmap Heap Scan of a BitmapOr alone, fetching at most the trigram candidates (pg_trgm show_trgm); an
 * Unseekable count's are no sequential scan and read at most its kind's rows.
 *
 * Space: the entries, the rare test's share of them, the kind, the pattern (Timeback's own), each pg_class state.
 *
 * Features: a Seekable pattern and an Unseekable one; each pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	pageGen,
	runPage,
	runUpkeep,
	type UpkeepFeature,
	upkeepGen,
	type OracleFeature,
	oracleGen,
	runOracle,
	runTrigramCount,
	type TrigramFeature,
	trigramGen,
	trigramTemplate
} from "#test/pg/lower-shapes/trigram-count.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const situations = [
	"a seekable pattern",
	"an unseekable pattern",
	"its table never vacuumed",
	"its table counted empty",
	"its table analyzed",
	"its table skewed",
	"its table large"
] as const satisfies ReadonlyArray<Reached<TrigramFeature>>

/** A Seekable pattern's count reads its trigram candidates through a BitmapOr, an Unseekable one its kind's rows. */
export const aPatternsCountReadsItsTrigramCandidatesOrItsKindsRows = property.explore(trigramGen, {
	needs: { stored: Substrate.rolledBack(trigramTemplate) },
	situations,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.gen(function* () {
				const { connection, value } = yield* stored
				yield* runTrigramCount(value.installed, connection, drawn, c)
			}),
	oracle: {
		kind: "universal",
		name: "the count is the oracle's; a Seekable count's scans are a BitmapOr's heap scan of at most its trigram candidates, an Unseekable one's no sequential scan of at most its kind's rows, with no advice in force, in any pg_class state"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/sql/bind.ts",
			original: '\t\tconst trigrams = gin("trigrams")\n',
			replacement: '\t\tconst trigrams = gin("lexemes")\n',
			why: "No read reaches its rows through a call pattern's trigrams: a Seekable count reads the kind's rows and filters each by the match, every row of the kind."
		},
		{
			file: "packages/engine/src/core/opclass.ts",
			original: '? ["fastupdate = off"] : []',
			replacement: "? [] : []",
			why: "A trigram index keeps GIN's pending list: each scan reads every entry written since the last cleanup, linearly."
		},
		{
			file: "packages/engine/src/scalar/regex/admit.ts",
			original: 'requiredRun(ir, enUs.classes.alnum) >= trigramLength ? "seekable" : "unseekable"',
			replacement: '"seekable"',
			why: "Every pattern is Seekable: G3's count reads every entry of the trigram indexes, its trigram arm a full GIN scan."
		}
	]
})

const oracleSituations = [
	"a seekable pattern",
	"an unseekable pattern",
	"the trigram arm ran",
	"some row matched",
	"its table never vacuumed",
	"its table counted empty",
	"its table analyzed",
	"its table skewed",
	"its table large"
] as const satisfies ReadonlyArray<Reached<OracleFeature>>

/**
 * A pattern's count is the rows its pattern matches over every row, whichever arm its seek runs: pg_trgm's GIN search
 * reads a superset of the matches for every construct a call's grammar admits (a lookaround as satisfied, a large class
 * or graph as every entry), and the heap recheck makes it exact.
 */
export const aPatternsCountIsItsMatchesOverEveryRowWhicheverArmRuns = property.explore(oracleGen, {
	needs: { stored: Substrate.rolledBack(trigramTemplate) },
	situations: oracleSituations,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.gen(function* () {
				const { connection, value } = yield* stored
				yield* runOracle(value.installed, connection, drawn, c)
			}),
	oracle: {
		kind: "universal",
		name: "the count equals the rows `~` its ARE matches over a read no index serves, with no advice in force, in any pg_class state"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/sql/bind.ts",
			original: "\t\t\t\t[not(gate), ...own]\n",
			replacement: "\t\t\t\t[gate, ...own]\n",
			why: "Both arms of the seek split read under the seek: a Seekable pattern's matches counted twice, an Unseekable one's none."
		}
	]
})

const upkeepSituations = [
	"one write",
	"many writes",
	"its table never vacuumed",
	"its table counted empty",
	"its table analyzed",
	"its table skewed",
	"its table large"
] as const satisfies ReadonlyArray<Reached<UpkeepFeature>>

/**
 * A LiveEntry upkeep's change of a fold puts its trigrams into the trigram indexes at once: each write touches a few
 * pages a trigram of its new folds and a few an index (O(t log E)), never a merge of earlier writes' pending entries.
 */
export const aFoldsWriteKeepsItsTrigramsInTheEntryTreeWithinItsBudget = property.explore(
	upkeepGen,
	{
		needs: { stored: Substrate.rolledBack(trigramTemplate) },
		situations: upkeepSituations,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { connection, value } = yield* stored
					yield* runUpkeep(value.installed, connection, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "each write of a fold touches at most four buffers a trigram of its folds and four an index of its table, sixteen beside"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/opclass.ts",
				original: '? ["fastupdate = off"] : []',
				replacement: '? ["fastupdate = on", "gin_pending_list_limit = 64"] : []',
				why: "A trigram index keeps GIN's pending list: a fold's write that passes its limit merges every earlier write's entries into the tree, far past the write's own."
			}
		]
	}
)

/** A paged read of a call pattern's matches binds every statement unseeked, as main's grizzle bound it. */
export const aPagedPatternReadHoldsNoSeek = property.exhaust(finite(pageGen), {
	needs: { stored: Substrate.rolledBack(trigramTemplate) },
	box: "the matches of a kind's folded title or identifier paged in identifier order, ascending and descending",
	situations: [],
	check:
		({ stored }) =>
		(drawn) =>
			Effect.gen(function* () {
				const { value } = yield* stored
				yield* runPage(value.installed, drawn)
			}),
	oracle: {
		kind: "universal",
		name: "no statement of a paged pattern read, its whole read or a window's, holds a bool placeholder"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/sql/bind.ts",
			original: "\t\t\t\t\t\t\t(this.#unordered.has(alias)\n",
			replacement: "\t\t\t\t\t\t\t(true\n",
			why: "A paged read's whole statement is split by its pattern's seek, its text moved from main's (qti-pie's eight pattern* page members)."
		}
	]
})
