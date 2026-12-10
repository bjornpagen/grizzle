import { Array as Arr, Option, Predicate } from "effect"
import { type SafeText, stripUnsafeText } from "#model/brands.ts"
import type { Docs } from "#model/entities.ts"
import { referenceIn } from "#normalize/document-set.ts"
import type { CanonicalKey } from "#resolve/canonical.ts"
import type { Resolution } from "#resolve/index.ts"
import type { Members } from "#runtime/read.ts"

/** One key of help text an object states, and its text, made safe. */
type Statement = Readonly<{ key: "description" | "summary"; text: SafeText }>

const keys = ["description", "summary"] as const

/** The help text of an element the document gives none. */
export const undocumented: Docs = { _tag: "Undocumented" }

/** The keys `docs` states, description first. */
const statementsOf = (docs: Docs): ReadonlyArray<Statement> => {
	switch (docs._tag) {
		case "Undocumented":
			return []
		case "Described":
			return [{ key: "description", text: docs.description }]
		case "Summarized":
			return [{ key: "summary", text: docs.summary }]
		case "DescribedAndSummarized":
			return [
				{ key: "description", text: docs.description },
				{ key: "summary", text: docs.summary }
			]
	}
}

/** The text `docs` states under `key`, if it states one. */
const textOf = (docs: Docs, key: Statement["key"]): Option.Option<SafeText> =>
	Option.map(
		Arr.findFirst(statementsOf(docs), (statement) => statement.key === key),
		(statement) => statement.text
	)

/** `docs` with `statement` stated, over what it stated under the same key. */
const stating = (docs: Docs, statement: Statement): Docs => {
	const said = (key: Statement["key"]) =>
		statement.key === key ? Option.some(statement.text) : textOf(docs, key)

	return Option.match(said("description"), {
		onNone: () =>
			Option.match(said("summary"), {
				onNone: () => undocumented,
				onSome: (summary): Docs => ({ _tag: "Summarized", summary })
			}),
		onSome: (description) =>
			Option.match(said("summary"), {
				onNone: (): Docs => ({ _tag: "Described", description }),
				onSome: (summary): Docs => ({ _tag: "DescribedAndSummarized", description, summary })
			})
	})
}

/** The help text an object gives: each of `description` and `summary` it holds as a string, made safe. */
export const docsAt = (object: Members): Docs =>
	Arr.reduce(
		Arr.flatMap(keys, (key): ReadonlyArray<Statement> => {
			const text = object[key]

			return Predicate.isString(text) ? [{ key, text: stripUnsafeText(text) }] : []
		}),
		undocumented,
		stating
	)

/** A use site's help text over its target's: each key the use site states, else the target's. */
const nearer = (near: Docs, far: Docs): Docs => Arr.reduce(statementsOf(near), far, stating)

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

	return reference === undefined
		? { _tag: "Inline" }
		: {
				_tag: "Referenced",
				docs: docsAt({ description: reference.description, summary: reference.summary })
			}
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
