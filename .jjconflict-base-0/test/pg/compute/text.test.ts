/**
 * Text's terms on PostgreSQL 19, against the host.
 *
 * Installed CHECKs: the real installer's DDL, one CHECK whose pattern is a closed relation's str.pattern field,
 * `Pattern.at("pattern", domain)`, read from its ARE dictionary by the domain's key, and one of a drawn literal, each
 * probe row inserted under a savepoint; the server admits a row exactly when ECMAScript's test of its pattern holds, and
 * refuses every other with 23514 naming that CHECK.
 *
 * Oracle: PostgreSQL's CHECK for the installed patterns, against ECMAScript's test.
 *
 * Features: each dictionary situation the search names.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	dictionary,
	type DictionaryFeature,
	dictionarySchema,
	textInstallation,
	judgeDictionary
} from "#test/pg/compute/text.fixtures.ts"
import { installationSql } from "#test/support/compile.ts"
import { inInstallation } from "#test/support/pg/compute/support.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** Each CHECK admitting and refusing, and a dictionary pattern's dot over a line terminator. */
const situations = [
	"dictionary admits",
	"dictionary refuses",
	"literal admits",
	"literal refuses",
	"a dot read apart over a line terminator"
] as const satisfies ReadonlyArray<Reached<DictionaryFeature>>

/**
 * Text's terms on PostgreSQL an installed CHECK over a closed dictionary of patterns admits exactly each domain's matches.
 *
 * Its budget, derived:
 *
 * @limitKind derived
 * @owner test/pg/compute/text.test.ts, this property's search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation runs 1, as it ran before: the rotating stream explores for what no situation names, and no claim rests
 *   on it; steered, one case per situation: its space is aimed (text.fixtures.ts dictionary), a case whose turn aims at
 *   a verdict a dictionary of a finite language probed with a member and with a text past its longest, and one aimed at
 *   a dot `^.$` over a newline, so it reaches its situation by construction, and the runner's turns aim a window's cases
 *   at distinct pending situations (the toolchain's features.ts Turns), so none is pending after as many steered cases
 *   as there are situations. Its kill's witness is the dot's: a CHECK reading `^.$` as written, an ARE, admits the
 *   newline ECMAScript's `.` refuses
 */
export const computesTextTermsOnPostgreSQLAnInstalledCHECKOverAClosedDictionaryOfPatternsAdmitsExactlyEachDomainsMatches =
	property.explore(dictionary, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations,
		check:
			({ tx }, c: Case<DictionaryFeature>) =>
			(d) =>
				Effect.gen(function* () {
					const { bare, database, schema } = yield* tx
					return yield* Effect.scoped(
						Effect.gen(function* () {
							const s = dictionarySchema(d)
							const schemaName = yield* schema("text")
							const installation = yield* textInstallation(s, schemaName)
							const { problems, reached } = yield* inInstallation(
								bare,
								installationSql(installation, database),
								judgeDictionary(bare, installation, s, d)
							)
							c.noteAll(reached)
							assert.deepEqual(problems, [])
						})
					)
				}),
		oracle: { kind: "second-implementation", name: "ECMAScript's own RegExp test" },
		budget: { floor: 1, steered: situations.length },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/expr/index.ts",
				original: '{ kind: "are", field: read.field }',
				replacement: '{ kind: "at", field: read.field }',
				why: "The CHECK matches its text against its domain's pattern as grizzle spells it, where PostgreSQL reads an ARE: a pattern whose spellings differ admits or refuses another row than ECMAScript's test."
			}
		]
	})
