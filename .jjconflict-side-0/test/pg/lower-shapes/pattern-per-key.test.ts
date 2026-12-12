/**
 * A test of a list of patterns read at each key of a page is lowered at the key: the key's own column tested against
 * the call's rows there, and the walk stops at its window. qti-pie's filter<Sort><Dir> read its `identifier~` and
 * `title~` clauses as a set of every key of the kind some pattern matches, derived whole (n keys times k patterns) and
 * scanned at each key the walk read: identifier~ over 600 s, title~ 118 s.
 *
 * On PostgreSQL 19, keys of two kinds titled by their ids (pattern-per-key.fixtures.ts), the table in each pg_class
 * state (test/support/advice.ts PgClassState), every key matching some clause, the first window read as the reader
 * serves it, its plan with no advice in force.
 *
 * Oracle: the window holds the first ten ids; its plan scans no CTE once a key, reads Doc by its walk alone (no scan of
 * it once a key: the key's title is its own row's, sql/same-row.ts), and its regex tests (the rows each node matching
 * `~` reads) are at most k a key for two windows' keys. Past 32 patterns each test compiles its pattern again,
 * PostgreSQL's regex cache holding 32: the bound counts tests, not compiles.
 *
 * Space: the keys, the patterns (9 to 40), each pg_class state.
 *
 * Features: each pg_class state; a list past the 32 cached regexes.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type PerKeyFeature,
	patternPerKeyTemplate,
	perKeyGen,
	runPerKey
} from "#test/pg/lower-shapes/pattern-per-key.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const situations = [
	"with its table never vacuumed",
	"with its table counted empty",
	"with its table analyzed",
	"with its table skewed",
	"with its table large",
	"past the 32 cached regexes"
] as const satisfies ReadonlyArray<Reached<PerKeyFeature>>

/** A page's test of a list of patterns is read at each key it walks, k tests a key, and stops at its window. */
export const aPagesTestOfAListOfPatternsIsReadAtEachKeyItWalksAndStopsAtItsWindow =
	property.explore(perKeyGen, {
		needs: { stored: Substrate.rolledBack(patternPerKeyTemplate) },
		situations,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const clone = yield* stored
					yield* runPerKey(clone.value.installed, clone, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "per key, page-bounded: no CTE scanned once a key, Doc read by the walk alone, at most k regex tests a key for two windows' keys, with no advice in force, in any pg_class state"
		},
		kept: [],
		kills: []
	})
