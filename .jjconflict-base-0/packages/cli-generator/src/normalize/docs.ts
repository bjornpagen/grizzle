import { stripUnsafeText } from "#model/brands.ts"
import { nearer, undocumented } from "#model/entities.ts"
import type { Docs } from "#model/entities.ts"
import { referenceIn } from "#normalize/document-set.ts"
import type { CanonicalKey } from "#resolve/canonical.ts"
import type { Resolution } from "#resolve/index.ts"

/** The help text of an object that states a description alone, as a Parameter or Header Object does. */
export const describedAt = (description: string): Docs => ({
	_tag: "Described",
	description: stripUnsafeText(description)
})

/** Where an element is used: inline, or through a reference whose use site may state help text over its target's. */
export type UseSite = Readonly<{ _tag: "Inline" }> | Readonly<{ _tag: "Referenced"; docs: Docs }>

/** The use site at `site`: by reference where a resolved reference stands there, else inline. */
export const useSiteOf = (resolution: Resolution, site: CanonicalKey): UseSite => {
	const reference = referenceIn(resolution, site)

	if (reference === undefined) {
		return { _tag: "Inline" }
	}

	return { _tag: "Referenced", docs: reference.kind === "schema" ? undocumented : reference.docs }
}

/** An element's help text: what its use site states over its own. */
export const docsOfUse = (use: UseSite, own: Docs): Docs => {
	switch (use._tag) {
		case "Inline":
			return own
		case "Referenced":
			return nearer(use.docs, own)
	}
}
