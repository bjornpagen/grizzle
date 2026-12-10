import { property } from "@bjornpagen/testing/property"
/**
 * str.bytes's types (test/support/text/bytes.ts): a text a byte bound refines has its pattern's own type, both ways,
 * and so does a finite language's text under each drawn bound, whose type is no string; and it meets every text its
 * pattern meets, as a containment's source and as a key. Each drawn containment is a block of one program a batch
 * checks, which must raise no diagnostic. Oracle: the pattern-refined text's own type. The witnesses reach every
 * meet situation.
 */
import { bytesProgram, featuresOf, meetCaseGen, meetFeatures } from "#test/support/text/bytes.ts"
import { agreement } from "#test/support/types/batch/agreement.ts"

/**
 * A text a byte bound refines has its pattern's type, and meets every text its pattern meets. Its budget, 24 runs and
 * the runner's 200 steered cases, is the pre-conversion suite's rotating count (24), restored because it costs no more:
 * at TEST_SEED=777, run beside the runner's default of 150, the whole run's process tree took 35.9 CPU-s against 37.4,
 * every situation reached and every kill killed alike (budgets/bytes.*.txt)
 * (~/.cache/grizzle-release/TESTSYS/GZ-TYPES/measure/budgets, 2026-11-16, load 470 to 670).
 */
export const bytes = agreement(
	meetCaseGen,
	{
		budget: { floor: 6, steered: 200 },
		situations: meetFeatures,
		notes: featuresOf,
		program: bytesProgram,
		oracle: { kind: "second-implementation", name: "the pattern-refined text's own type" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/text/field.ts",
				original: "): RegexText<JoinedHost<M>> => {",
				replacement: "): RegexText<string> => {",
				why: "str.and is typed as a text whose host is string, not its members' joined host (text/field.ts andConstructor), so a finite language's bounded text, str.and(str.bytes(N), its pattern), is no longer its pattern's type; the program fails."
			}
		]
	},
	property.batched
)
