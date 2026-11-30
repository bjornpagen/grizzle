import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { LawId } from "#compiler/core/ids.ts"
import type { ConstraintLaw, ConstraintLawOf, DomainUse } from "#compiler/laws/model/model.ts"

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

/** The laws of the columns `uses` a domain types, each once, in use order. */
export const usesLaws = (
	uses: NonEmptyReadonlyArray<DomainUse>
): NonEmptyReadonlyArray<ConstraintLawOf> =>
	onceByLaw(
		mapNonEmpty(uses, (u) => u.law),
		(l) => l.law
	)

/**
 * Every law a violation of `c` can report, with its description: a domain's that types stored columns its uses' laws
 * (usesLaws), and any other's its own.
 */
export const constraintLawsOf = (c: ConstraintLaw): NonEmptyReadonlyArray<ConstraintLawOf> =>
	c.kind === "domainConstraint" ? usesLaws(c.uses) : c.laws
