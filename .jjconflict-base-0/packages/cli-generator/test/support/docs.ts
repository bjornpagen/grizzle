import { Option } from "effect"
import type { SafeText } from "#model/brands.ts"
import type { Docs } from "#model/entities.ts"

/** The help text that states each of a description and a summary that is given. */
export const docsFrom = (
	description: Option.Option<SafeText>,
	summary: Option.Option<SafeText>
): Docs =>
	Option.match(description, {
		onNone: () =>
			Option.match(summary, {
				onNone: (): Docs => ({ _tag: "Undocumented" }),
				onSome: (stated): Docs => ({ _tag: "Summarized", summary: stated })
			}),
		onSome: (described) =>
			Option.match(summary, {
				onNone: (): Docs => ({ _tag: "Described", description: described }),
				onSome: (stated): Docs => ({
					_tag: "DescribedAndSummarized",
					description: described,
					summary: stated
				})
			})
	})

/** The description help text states, if it states one. */
export const statedDescription = (docs: Docs): Option.Option<SafeText> =>
	docs._tag === "Described" || docs._tag === "DescribedAndSummarized"
		? Option.some(docs.description)
		: Option.none()

/** The summary help text states, if it states one. */
export const statedSummary = (docs: Docs): Option.Option<SafeText> =>
	docs._tag === "Summarized" || docs._tag === "DescribedAndSummarized"
		? Option.some(docs.summary)
		: Option.none()
