import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
/**
 * A fold's step types (test/types/schema/fold-carriers.ts): a counted family of parts under cells, each cell's end the
 * sum or the max of its parts' weights, each of int4, int8 or money. The types admit the fold exactly where the
 * engine's compile does, both reading the one roster of the carriers each monoid admits (ir/monoid.ts stepCarriers):
 * sum over the integers, max over the integers and money, never sum over money. A batch's cells are one program,
 * checked disarmed. Oracle: the engine's compile of the same schema.
 */
import { foldCarriersBox } from "#test/types/schema/fold-carriers.dictionary.ts"
import { foldCarriersProgram } from "#test/types/schema/fold-carriers.ts"

/** The types admit a fold's step type exactly where the engine's compile does. */
export const foldCarriers = boxAgreement(finite(word(foldCarriersBox)), {
	box: "sum and max over int4, int8 and money, each a counted family's fold of its members' weights",
	situations: [],
	notes: () => [],
	program: foldCarriersProgram,
	oracle: { kind: "second-implementation", name: "the engine's compile of the same schema" },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/schema/statements.ts",
			original:
				"\treadonly [N in MonoidName]: (typeof carrierSql)[keyof (typeof stepCarriers)[N] &\n\t\tkeyof typeof carrierSql]",
			replacement:
				'\treadonly [N in MonoidName]: N extends "sum" ? "int2" | "int4" | "int8" | "numeric" | "money" : (typeof carrierSql)[keyof (typeof stepCarriers)[N] &\n\t\tkeyof typeof carrierSql]',
			why: "The types keep a roster of their own for sum, money among it, as they did: a sum of money types where the compile refuses it (the monoid admits no step value of money), so its refused line compiles."
		}
	]
})
