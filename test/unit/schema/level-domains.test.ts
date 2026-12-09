/**
 * A level's domains and variants are facts of its content, read once where schema(...) or schema.extend(...) builds
 * it (schema/levels.ts SchemaContent domains and variants): every domain and every variant a relation of the level
 * or of a level below declares a field by, natural's among the domains, each with the descriptor ownership holds for
 * it (own.ts Owned domains and variants), a variant's with its arms' checks, so records(...) types a domain column
 * and a variant column by its level's content and owns no level (program/records.ts declarationsOf). Exhausted over a
 * domain and a variant at each place a field holds one: a root relation's field, a base's under an extension that
 * declares none, an extension's, both levels' alike, another domain's base, a range's endpoint and a variant's arm's
 * field.
 *
 * Oracle: ownership's domains and variants, read off each level's Owned.
 */

import { assert } from "@bjornpagen/testing/assert"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { declarationsOf, places } from "#test/unit/schema/level-domains.fixtures.ts"

/** Each level's content holds exactly its ownership's domains and variants, each by name with the descriptor ownership holds. */
export const aLevelsContentHoldsItsOwnedSchemasDomainsAndVariants = property.exhaust(places, {
	box: "a domain and a variant on a root relation's field, a base's under an extension, an extension's, both levels' alike, another domain's base, a range's endpoint or a variant's arm's field",
	needs: {},
	situations: [],
	check: () => (place) =>
		Effect.sync(() => {
			for (const [at, level] of declarationsOf(place).entries()) {
				assert.deepEqual(level.held, level.owned, `${place}: schema ${String(at)}`)
			}
		}),
	oracle: {
		kind: "specification",
		name: "ownership's domains and variants (own.ts Owned domains and variants), level by level"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/schema/levels.ts",
			original: "visitDeclaredFields(r.desc, (_field, nested) => addDomain(nested))",
			replacement: "visitDeclaredFields(r.desc, (_field, _nested, nested) => addDomain(nested))",
			why: "A level collects its fields' own descriptors alone, not the domains inside them: a domain that is another's base, a range's endpoint or a variant's arm's field is missing from its content."
		},
		{
			file: "packages/engine/src/schema/levels.ts",
			original: "const domains = below?.domains ?? new Map([[naturalDomain.name, naturalDomain]])",
			replacement: "const domains = new Map([[naturalDomain.name, naturalDomain]])",
			why: "A level holds its own relations' domains and none of the levels below it: an extension's content is missing its base's domains."
		},
		{
			file: "packages/engine/src/schema/levels.ts",
			original: "\t\t\tbelow?.variants ?? new Map<string, VariantFieldDesc>(),",
			replacement: "\t\t\tnew Map<string, VariantFieldDesc>(),",
			why: "A level holds its own relations' variants and none of the levels below it: an extension's content is missing its base's Mark, which records of a read over it then refuse as a variant the schema does not declare."
		},
		{
			file: "packages/engine/src/schema/levels.ts",
			original: "\t\t\tnew Map(variants.map((v) => [v.name, v] as const))",
			replacement: "\t\t\tnew Map<string, VariantFieldDesc>()",
			why: "A level's content holds none of the variants it lists: every place's Mark and Scored are missing from it, and records of a read of a variant column are refused."
		}
	]
})
