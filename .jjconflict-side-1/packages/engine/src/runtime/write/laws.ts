import {
	mapNonEmpty,
	type NonEmptyReadonlyArray,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { LawId } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import type { ConstraintLawOf, DomainUse } from "#compiler/laws/model/model.ts"

/** `items` each once by its law (`lawOf`), the first of each law kept, in their order. */
export const onceByLaw = <T>(
	items: NonEmptyReadonlyArray<T>,
	lawOf: (item: T) => LawId
): NonEmptyReadonlyArray<T> => {
	const [first, ...rest] = items
	const seen = new Set<LawId>([lawOf(first)])
	const once: [T, ...Array<T>] = [first]
	for (const item of rest) {
		const law = lawOf(item)
		if (!seen.has(law)) {
			seen.add(law)
			once.push(item)
		}
	}
	return once
}

/**
 * The laws of the columns `uses` a domain types, each once, in code point order of their identities, the order a
 * constraint's entry holds its laws in.
 */
export const usesLaws = (
	uses: NonEmptyReadonlyArray<DomainUse>
): NonEmptyReadonlyArray<ConstraintLawOf> =>
	sortNonEmpty(
		onceByLaw(
			mapNonEmpty(uses, (u) => u.law),
			(l) => l.law
		),
		(a, b) => compareStrings(a.law, b.law)
	)
