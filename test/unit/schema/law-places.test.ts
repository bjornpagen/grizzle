/**
 * A law's catalog entry, law({ name, source }, declaration), reaches the law wherever the declaration stands
 * (schema/law-entries.ts declaredEntriesOf, schema/statements.ts sealedBuilder): a domain's at every depth of a field's
 * type a relation declares, a field's own type, another domain's base, a range's endpoint or a variant's arm's field;
 * and a unit's whether it is sealed before law(...) names it or after.
 *
 * The box is law-places.fixtures.ts: each place, one schema. The oracle is the rule restated: the domain's law in the
 * schema's laws (program/laws.ts lawsOf), or the unit's statement in its level's content, carries the entry given,
 * `declared`, with its name and source.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { lawsOf } from "#compiler/program/laws.ts"
import type { LawEntry } from "#compiler/types/changeset/changeset.ts"
import {
	type LawPlace,
	lawPlaces,
	placedEntry,
	placedOf,
	unitEntryOf
} from "#test/unit/schema/law-places.fixtures.ts"

/** A law's catalog entry reaches its law wherever the declaration it is given at stands. */
export const aLawsCatalogEntryReachesItsLawWhereverItsDeclarationStands = property.exhaust(
	lawPlaces,
	{
		needs: {},
		situations: [
			"a field's domain",
			"another domain's base",
			"a range's endpoint",
			"a variant's arm's field",
			"an open unit",
			"a unit sealed after its entry",
			"a unit sealed before its entry"
		] satisfies ReadonlyArray<Reached<LawPlace>>,
		check: (_, c: Case<LawPlace>) => (place) =>
			Effect.sync(() => {
				c.note(place)
				const expected: LawEntry = {
					kind: "declared",
					name: placedEntry.name,
					source: placedEntry.source
				}
				const placed = placedOf(place)
				switch (placed.kind) {
					case "domain": {
						const tick = Option.getOrUndefined(
							Arr.findFirst(
								lawsOf(placed.schema),
								(l) => l.law.kind === "domain" && l.law.domain === "Tick"
							)
						)
						assert.deepEqual(tick?.law.entry, expected, `${place}: Tick's law carries the entry`)
						return
					}
					case "unit":
						assert.deepEqual(
							unitEntryOf(placed.schema),
							expected,
							`${place}: the unit carries the entry`
						)
						return
				}
			}),
		oracle: {
			kind: "specification",
			name: "a law's declared entry is the law's wherever its declaration stands"
		},
		box: "a domain's entry at a field's type, a domain's base, a range's endpoint and a variant's arm's field; a unit's before and after its seal",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/law-entries.ts",
				original: '\t\tfor (const arm of Object.values(membersOf(members["arms"]) ?? {})) {\n',
				replacement: "\t\tfor (const arm of []) {\n",
				why: "A domain a variant's arm's field holds declares no entry: its law takes a derived one though its author named it."
			},
			{
				file: "packages/engine/src/schema/statements.ts",
				original: "\t\t{ ...canonicalStatementOf(desc), entry }\n",
				replacement: "\t\tcanonicalStatementOf(desc)\n",
				why: "A unit sealed after law(...) named it drops the entry: its copies' law takes a derived one."
			}
		]
	}
)
