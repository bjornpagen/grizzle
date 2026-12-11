/** A binding to the fields of rows other reads find, as a test states one (analysis/isolation/facts.ts ReadBinding). */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { Array as Arr } from "effect"
import type { ReadBinding, StoredField } from "#compiler/analysis/isolation/facts.ts"

/** The binding of a column equal to each of the stored fields `at`, in their order: the one field's (`stored`), else a
 * class of them (`class`). */
export const storedClass = (at: NonEmptyReadonlyArray<StoredField>): ReadBinding => {
	const [one, two, ...more] = at
	return two === undefined
		? { kind: "stored", at: one }
		: {
				kind: "class",
				members: [
					{ kind: "stored", at: one },
					{ kind: "stored", at: two },
					...Arr.map(more, (f) => ({ kind: "stored" as const, at: f }))
				]
			}
}
