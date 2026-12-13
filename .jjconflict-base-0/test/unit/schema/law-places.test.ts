/**
 * A law's catalog entry, law({ name, source }, declaration), reaches the law wherever the declaration stands
 * (schema/law-entries.ts declaredEntriesOf and lawBuilder): a domain's at every depth of a field's type a relation
 * declares, a field's own type, another domain's base, a range's endpoint or a variant's arm's field; and a sealed
 * unit's, the entry of its seal.
 *
 * The box is law-places.fixtures.ts: each place, one schema. The oracle is the rule restated: the domain's law in the
 * schema's laws (program/laws.ts lawsOf), or the unit's statement in its level's content, carries the entry given,
 * `declared`, with its name and source.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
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
			"a sealed unit"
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
		box: "a domain's entry at a field's type, a domain's base, a range's endpoint and a variant's arm's field; a sealed unit's",
		kept: [
			{
				token: ReplayToken(
					"test/unit/schema/law-places.test.ts#aLawsCatalogEntryReachesItsLawWhereverItsDeclarationStands:-:2"
				),
				reason:
					"a range's endpoint: law(...)'s copy of Tick shared Tick's registration, which named Tick as its Description, so range(copy) held Tick itself as its endpoint and Tick's law took a derived entry",
				since: "2026-12-10"
			}
		],
		kills: [
			{
				file: "packages/engine/src/scalar/registry.ts",
				original: '\t\treturn { kind: "descriptor", described: value }\n',
				replacement: '\t\treturn { kind: "descriptor", described: Object.create(value) }\n',
				why: "A descriptor's registration names a value other than itself as its Description: a copy law(...) gave an entry describes as another value, so a range over it holds no endpoint the entry is held for."
			},
			{
				file: "packages/engine/src/schema/law-entries.ts",
				original: '\t\tfor (const arm of Object.values(membersOf(members["arms"]) ?? {})) {\n',
				replacement: "\t\tfor (const arm of []) {\n",
				why: "A domain a variant's arm's field holds declares no entry: its law takes a derived one though its author named it."
			},
			{
				file: "packages/engine/src/schema/law-entries.ts",
				original:
					"\t\t\tcontent: { ...stated.content, canonical: declaredIn(stated.content.canonical, named) }\n",
				replacement: "\t\t\tcontent: stated.content\n",
				why: "A statement law(...) names drops the entry, a sealed unit's among them: its seal takes a derived one."
			}
		]
	}
)
