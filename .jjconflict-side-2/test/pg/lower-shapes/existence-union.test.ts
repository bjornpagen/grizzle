/**
 * The failure arms an existence test reads combine with UNION ALL: the test asks only whether a row exists, so a set
 * UNION's DISTINCT is unobservable there, and in the test's subplan it read every arm, deduplicating their rows, for
 * each row the test was asked at (lower/optimize/dedup place.ts repeatsIgnored), where UNION ALL stops at the first
 * arm's first row. qti-pie's Timeback filters (TIMEBACK-PERF, cte-fix repro.sql: a kind's entries with no failing
 * clause, the failure arms a UNION under a NOT EXISTS per key) ran a Sort and a Unique per key, 700,000 loops, 38 to
 * 45 s against 32 ms for the bulk predicate; and an identifier range beside a rawXml~ clause read every walked key's
 * SourceBytes, 1,000 against the range's 50 (UTF8-RAWXML-2, filterCountOf at grizzle e09f6a89), 77.9 GB for a count of
 * the items. The per-key fence of the test itself is lane SEMI-JOIN's (sql/bind.ts); this property holds the arms' form.
 *
 * On PostgreSQL 19, 20,000 entries of one kind and their sources, the tables in each pg_class state
 * (test/support/advice.ts PgClassState), the listing at one title from a key range's start read as a served Db of the
 * full world runs it, under its advice and with none in force.
 *
 * Oracle: the entries at the title in the range; no Sort, Unique or aggregate run more than once in either plan; and
 * the sources read no more often than the entries the arms before theirs keep.
 *
 * Features: the tables in each pg_class state.
 */
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type ExistenceUnionFeature,
	existenceUnionTemplate,
	runListing,
	unionGen
} from "#test/pg/lower-shapes/existence-union.fixtures.ts"
import { pgClassStates } from "#test/support/advice.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A listing whose filter is a NOT EXISTS over a union of failure arms deduplicates no arm's rows per entry and reads
 * an arm only for the entries every arm before it keeps.
 *
 * Its budget is the runner's: an exhaustive property over its five cases.
 */
export const theArmsAnExistenceTestReadsAreUnionAll = property.exhaust(finite(unionGen), {
	needs: { stored: Substrate.rolledBack(existenceUnionTemplate) },
	situations: Arr.map(
		pgClassStates,
		(s) => `with every table ${s}` as const
	) satisfies ReadonlyArray<ExistenceUnionFeature>,
	check:
		({ stored }, c) =>
		(drawn) =>
			Effect.flatMap(stored, (clone) => runListing(clone, drawn, c)),
	oracle: {
		kind: "universal",
		name: "the entries at the title in the range; no Sort, Unique or aggregate run more than once; the sources read at most once for each entry the arms before them keep"
	},
	box: "20,000 entries of one kind and their sources in each pg_class state, the listing at one title from a key range's start, its failure arms under a NOT EXISTS (TIMEBACK-PERF cte-fix repro.sql, a Sort and a Unique per key at grizzle 0872e58b; UTF8-RAWXML-2, every key's source read at grizzle e09f6a89)",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/lower/optimize/dedup/place.ts",
			original: '\t\t\t\t(a.of(node).props.uniqueness.kind === "plain" || ignored(node))\n',
			replacement: '\t\t\t\ta.of(node).props.uniqueness.kind === "plain"\n',
			why: "A union whose repeats only an existence test reads keeps its set UNION: the NOT EXISTS's subplan reads every failure arm, the source too, and sorts and uniques their rows again for every entry it is asked at."
		}
	]
})
