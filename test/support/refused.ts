import { Array as Arr } from "effect"
import { namedLaws } from "#compiler/runtime/law-entry.ts"
import type { Law, BrokenLaws } from "#compiler/types/changeset/changeset.ts"

/**
 * The laws a refusal names, each as the schema states it, in the refusal's order (runtime/law-entry.ts namedLaws): what
 * a test reads that compares the laws a write broke, not the identities and installed objects the refusal names beside
 * them.
 */
export const refusedLaws = (refused: BrokenLaws): Arr.NonEmptyReadonlyArray<Law> =>
	Arr.map(namedLaws(refused), (r) => r.law)
