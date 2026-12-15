/**
 * The identity a generated module gives each refusal a write may answer, pinned: a key's is `key <schema>.<relation>`
 * (`key Shop.Product`; in QTI's, `key qti_documents.Package`), a declared constraint's `constraint <schema>.<name>`
 * (`constraint Shop.reviewedProduct`), the same text as the refusal's `id` and as the key of the write's type's refusal
 * map, so a caller matches a refusal by that string (Analysis.Catalogue constraintId, which a constraint key's lock tag
 * also hashes, so it never changes for a declaration that stays).
 *
 * Oracle: the specification, Analysis.Catalogue constraintId's JSDoc, read through the lower goldens.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { addProducts } from "#lower-golden/derived-query/shop.schema.g.ts"
import { addReviews } from "#lower-golden/derived-write/shop.schema.g.ts"

const cases = ["a key", "a key and a declared constraint"] as const
type Case = (typeof cases)[number]

/** Each pinned write, with the refusal ids it answers. */
const pinned: Readonly<
	Record<
		Case,
		{
			readonly write: { readonly refusals: ReadonlyArray<{ readonly id: string }> }
			readonly ids: ReadonlyArray<string>
		}
	>
> = {
	"a key": { write: addProducts, ids: ["key Shop.Product"] },
	"a key and a declared constraint": {
		write: addReviews,
		ids: ["constraint Shop.reviewedProduct", "key Shop.Review"]
	}
}

export const aRefusalIsIdentifiedByItsConstraintsKindAndQualifiedName = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const { write, ids } = pinned[c]
				assert.deepEqual(
					Arr.map(write.refusals, (r) => r.id),
					[...ids],
					`${c}: each refusal identified by its constraint's kind and qualified name`
				)
			}),
		oracle: {
			kind: "specification",
			name: "Analysis.Catalogue constraintId's JSDoc, through the lower goldens"
		},
		box: "a write refused by a key, and one by a key or a declared constraint",
		kept: [],
		kills: []
	}
)
