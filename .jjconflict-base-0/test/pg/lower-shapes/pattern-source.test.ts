/**
 * A pattern list that reaches a source through a code alone leaves the source in the key's chain: it is read at each key
 * of a page, its version's source, never every source of the code against the list. qti-pie's Timeback rawXml~ clauses,
 * read apart from the key with the source they match (e09f6a89, and by a shared code at 22ffa2b2), read SourceBytes
 * whole against every clause at each walked key, 77.9 GB a Timeback items page.
 *
 * On PostgreSQL 19, keys of two kinds each live at its last version, each version's source a row in the language of its
 * number's parity (pattern-source.fixtures.ts), the tables in each pg_class state (test/support/advice.ts
 * PgClassState), a clause of each language matching every source, the first window read as the reader serves it, its
 * plan with no advice in force.
 *
 * Oracle: the window holds the first ten ids; Src's index scans read at most a source for each key of the kind and of
 * two windows, and a sequential scan of it at most a loop a key, a probe's pages each.
 *
 * Space: the keys, the versions a key has had, each pg_class state.
 *
 * Features: each pg_class state; a key with older versions, whose sources the key's chain never reads.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	patternSourceTemplate,
	runSource,
	type SourceFeature,
	sourceGen
} from "#test/pg/lower-shapes/pattern-source.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

const situations = [
	"with its tables never vacuumed",
	"with its tables counted empty",
	"with its tables analyzed",
	"with its tables skewed",
	"with its tables large",
	"a key with older versions"
] as const satisfies ReadonlyArray<Reached<SourceFeature>>

/** A source a pattern list reaches through a code alone is read at each key of a page, one source a key. */
export const aSourceAListReachesThroughACodeAloneIsReadAtEachKeyOfAPage = property.explore(
	sourceGen,
	{
		needs: { stored: Substrate.rolledBack(patternSourceTemplate) },
		situations,
		check:
			({ stored }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const clone = yield* stored
					yield* runSource(clone.value.installed, clone, drawn, c)
				}),
		oracle: {
			kind: "universal",
			name: "a source a key: Src's index scans read at most a source for each key of the kind and of two windows, a sequential scan at most a loop a key, with no advice in force, in any pg_class state"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/pattern/index.ts",
				original: '\t\t\t) !== "few"\n',
				replacement: '\t\t\t) !== "none"\n',
				why: "A source the list reaches is driven whatever the reach (22ffa2b2's connectivity): Src is read apart at the clauses' language, every source of it against every clause, at each key."
			}
		]
	}
)
