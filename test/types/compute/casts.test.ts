/**
 * Type.cast admits exactly the casts the engine has (test/types/compute/casts.ts): over every pair of SQL types of the
 * numeric family, money and the exact carriers, a value of one cast into the other, or into its own, a cell is admitted
 * exactly where the engine compiles it and refused, as no cast PostgreSQL has that grizzle admits, where it does not.
 * Each value proves every precondition a cast has, so the verdict is the cast table's alone. Each pair is a cell of the
 * box; a batch's cells are one program, checked disarmed. Oracle: the engine's compilation of each cell's cast.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { castsBox } from "#test/types/compute/casts.dictionary.ts"
import { castsProgram } from "#test/types/compute/casts.ts"

/** Over every pair of the casts' SQL types, admits exactly the casts the engine compiles. */
export const casts = boxAgreement(finite(word(castsBox)), {
	box: "every pair of smallint, integer, bigint, numeric, real, double precision, money, exact integer and exact money, a constant of the first, or the exact sum of two, cast into the second",
	situations: [],
	notes: () => [],
	program: castsProgram,
	oracle: { kind: "second-implementation", name: "the engine's compilation of each cell's cast" },
	kept: [],
	kills: []
})
