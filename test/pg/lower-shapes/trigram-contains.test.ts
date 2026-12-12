/**
 * A count of the live prompts of a kind holding a call's term (Text.contains): qti-pie's Timeback items `search=`, over
 * the relation of live prompts alone. A Seekable term (scalar/regex/admit.ts termSeek, a run of three alphanumerics)
 * reads the table through the trigram index its test asks (gin_trgm_ops), the test stated as LIKE of the escaped term,
 * its work bounded by the trigram candidates; an Unseekable one reads the kind's rows. The statement holds both arms,
 * each gated by the term's seek, a bool placeholder the call binds from the term (sql/bind.ts SeekMint `term`), so one
 * call runs one arm.
 *
 * On PostgreSQL 19, a table of live prompts of three kinds (trigram-contains.fixtures.ts), in each pg_class state
 * (test/support/advice.ts PgClassState), each count run with no advice in force.
 *
 * Oracle: the count equals the rows of the kind whose prompt holds the term by strpos over a read no index serves; a
 * Seekable count's scans of the table are one Bitmap Heap Scan of its trigram index, fetching at most the trigram
 * candidates (pg_trgm show_trgm); an Unseekable count's are no sequential scan and read at most its kind's rows.
 *
 * Space: the prompts, the rare prompt's share of them, the kind, the term (LIKE's specials among them), each pg_class
 * state.
 *
 * Features: a Seekable term and an Unseekable one; a term holding a LIKE special; each pg_class state.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	containsGen,
	containsTemplate,
	type ContainsFeature,
	type OracleFeature,
	oracleGen,
	runContainsCount,
	runOracle
} from "#test/pg/lower-shapes/trigram-contains.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const situations = [
	"a seekable term",
	"an unseekable term",
	"a term holding a LIKE special",
	"its table never vacuumed",
	"its table counted empty",
	"its table analyzed",
	"its table skewed",
	"its table large"
] as const satisfies ReadonlyArray<Reached<ContainsFeature>>

/** A Seekable term's count reads its trigram candidates through the GIN index, an Unseekable one its kind's rows. */
export const aTermsCountReadsItsTrigramCandidatesOrItsKindsRows = property.explore(containsGen, {
	needs: { stored: Substrate.rolledBack(containsTemplate) },
	situations,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.gen(function* () {
				const { connection, value } = yield* stored
				yield* runContainsCount(value.installed, connection, drawn, c)
			}),
	oracle: {
		kind: "universal",
		name: "the count is strpos's over a read no index serves; a Seekable count's scan is one Bitmap Heap Scan of at most its trigram candidates, an Unseekable one's no sequential scan of at most its kind's rows, with no advice in force, in any pg_class state"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/sql/bind.ts",
			original: "\tconst liked = (arm: Expr): Expr => containsOf(arm, alias, table)?.like ?? arm\n",
			replacement: "\tconst liked = (arm: Expr): Expr => arm\n",
			why: "No containment test is read as LIKE: a Seekable term's count reads the kind's rows and tests strpos on each, every row of the kind."
		},
		{
			file: "packages/engine/src/scalar/regex/admit.ts",
			original: "\t\tif (run >= trigramLength) {\n",
			replacement: "\t\tif (run >= 0) {\n",
			why: "Every term is Seekable: `x`'s count reads every entry of the trigram index, its trigram arm a full GIN scan."
		}
	]
})

const oracleSituations = [
	"a seekable term",
	"an unseekable term",
	"the trigram arm ran",
	"some row held the term",
	"a term holding a LIKE special",
	"its table never vacuumed",
	"its table counted empty",
	"its table analyzed",
	"its table skewed",
	"its table large"
] as const satisfies ReadonlyArray<Reached<OracleFeature>>

/**
 * A term's count is the rows whose prompt holds it by strpos, whichever arm its seek runs: LIKE of the escaped term
 * holds of exactly the texts strpos finds the term in (sql/bind.ts containedPattern), `%`, `_` and `\` read as
 * themselves, and the heap recheck makes the GIN search's superset exact.
 */
export const aTermsCountIsStrposOverEveryRowWhicheverArmRuns = property.explore(oracleGen, {
	needs: { stored: Substrate.rolledBack(containsTemplate) },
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
		name: "the count equals the rows whose prompt holds the term by strpos over a read no index serves, with no advice in force, in any pg_class state"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/sql/bind.ts",
			original: "const likeSpecials = [likeEscape, \"%\", \"_\"] as const\n",
			replacement: "const likeSpecials = [\"%\", \"_\"] as const\n",
			why: "A term's `\\` is left unescaped: LIKE reads `c:\\d` as `c:d`, a prompt holding `c:\\d` not counted."
		},
		{
			file: "packages/engine/src/sql/bind.ts",
			original: "const likeSpecials = [likeEscape, \"%\", \"_\"] as const\n",
			replacement: "const likeSpecials = [\"%\", \"_\", likeEscape] as const\n",
			why: "The escape is escaped last, doubling the escapes the wildcards' escaping wrote: `50%` read as `50\\` then any text."
		}
	]
})
