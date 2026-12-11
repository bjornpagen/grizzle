/**
 * A domain's schema in the OpenAPI document lists its carrier's gaps and its own (live/wire.ts withGaps, packages/openapi
 * typeSchema): a login reading a field of a consumer's domain over each carrier whose schema lists gaps of its own,
 * float4, each range kind (int4, int8, dates, a fixed width), inet, cidr and a vector, beside a domain over the float4
 * domain and a domain over a byte-bounded text, compiled as `grizzle generate` compiles it, with no database.
 *
 * - **Property:** for each domain, every schema of its values the document states (a property or a shared component)
 *   lists under `x-grizzle-gaps` exactly the union of its carrier's gaps and `domain`, each once, in schemaGaps' order.
 * - **Oracle:** the specification: each carrier's gaps as live/wire.ts schemaGaps documents them.
 * - **Features:** each domain.
 *
 * Red before this change: a domain's `domain` gap replaced its carrier's, so a float4 domain listed `domain` alone and
 * a client read its binary32 exactness as stated (the kill restores the replacement).
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { caseGen, checkCase, type DomainKind } from "#test/unit/live/domain-gaps.fixtures.ts"

const situations = [
	"a domain over float4",
	"a domain over that",
	"a domain over a range of int4",
	"a domain over a range of int8",
	"a domain over a range of dates",
	"a domain over a fixed-width range",
	"a domain over inet",
	"a domain over cidr",
	"a domain over a vector",
	"a domain over a byte-bounded text"
] as const satisfies ReadonlyArray<Reached<DomainKind>>

/** Every domain's schema lists its carrier's gaps and its own, each once. Each case compiles the login. */
export const aDomainsSchemaListsItsCarriersGapsAndItsOwn = property.exhaust(finite(caseGen), {
	box: "a domain over each carrier whose schema lists gaps, a domain over one, and one over a byte-bounded text",
	needs: {},
	situations,
	check: (_, k: Case<DomainKind>) => (d) =>
		Effect.gen(function* () {
			yield* checkCase(d)
			k.note(d)
		}),
	oracle: {
		kind: "specification",
		name: "each carrier's gaps as live/wire.ts schemaGaps documents them, and a domain's own"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/live/wire.ts",
			original: "\tconst listed = listedGaps(schema)\n",
			replacement: "\tconst listed: ReadonlyArray<SchemaGap> = []\n",
			why: "A domain's gap replaces its carrier's, so a float4 domain's schema states its binary32 exactness as checked."
		}
	]
})
