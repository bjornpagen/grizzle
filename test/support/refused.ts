import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { Array as Arr } from "effect"
import { namedLaws } from "#compiler/runtime/law-entry.ts"
import type { BrokenLaws, Law, RefusedLaw } from "#compiler/types/changeset/changeset.ts"

/**
 * The laws a refusal of laws names, at least one, in the refusal's order (runtime/law-entry.ts namedLaws): a refusal
 * of any kind but `missing`, an update's fact at a key its relation holds no row at, which names no law; one a test
 * reading laws meets is a defect of the test.
 */
export const lawsNamed = <N extends string>(
	refused: BrokenLaws<N>
): Arr.NonEmptyReadonlyArray<RefusedLaw<Law<N>>> => {
	const laws = namedLaws(refused)
	return Arr.isReadonlyArrayNonEmpty(laws)
		? laws
		: defect(`a refusal of laws, not of kind ${refused.kind}, which names none`)
}

/**
 * The laws a refusal names, each as the schema states it, in the refusal's order (`lawsNamed`): what a test reads that
 * compares the laws a write broke, not the identities and installed objects the refusal names beside them.
 */
export const refusedLaws = (refused: BrokenLaws): Arr.NonEmptyReadonlyArray<Law> =>
	Arr.map(lawsNamed(refused), (r) => r.law)
