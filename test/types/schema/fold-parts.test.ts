import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
/**
 * A fold's parts at the type level (test/types/schema/fold-parts.ts): fold(family, Monoid.m, members, parts) takes what
 * its family does not fix, the member, its group, the owner and its key being the family's, so a fold names its value
 * (none for count), its running values over a sequence (none over a counted family) and its ends. The types admit a
 * fold exactly where the engine's compile does, and refuse a count's value, a counted family's running values, a
 * concat's hidden running values and a concat over a counted family, each by its refusal. A batch's cells are one
 * program, checked disarmed. Oracle: the engine's compile of the same schema.
 */
import { foldPartsBox } from "#test/types/schema/fold-parts.dictionary.ts"
import { foldPartsProgram } from "#test/types/schema/fold-parts.ts"

/** The types admit a fold's parts exactly where the engine's compile does. */
export const foldParts = boxAgreement(finite(word(foldPartsBox)), {
	box: "ordered, counted and tree families folded by count, sum, max or concat, their parts lawful or naming a count's value or a counted family's running values",
	situations: [],
	notes: () => [],
	program: foldPartsProgram,
	oracle: { kind: "second-implementation", name: "the engine's compile of the same schema" },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/schema/statements.ts",
			original: '\t| (NameOfMonoid<M> extends "count" ? never : "value")\n',
			replacement: '\t| "value"\n',
			why: 'A count\'s value admitted beside its ends: fold(family, Monoid.count, "every", { value: "x", ... }) compiles where the builder refuses the part.'
		},
		{
			file: "packages/engine/src/types/schema/statements.ts",
			original: '\t| (MemberOf<Fa>["hidden"] extends true ? never : "running")\n',
			replacement: '\t| "running"\n',
			why: 'A counted family\'s running values admitted: a fold over one naming running "hidden" compiles where the builder refuses the part.'
		}
	]
})
