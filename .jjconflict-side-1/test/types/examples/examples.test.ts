/**
 * The README's refusals at the public API (test/types/examples/fixtures/readme.ts and readme.app.ts), the one sanctioned
 * example code: its blocks are the documentation, mirrored line for line (blocks.test.ts), and `pnpm typecheck` checks
 * the fixtures as they stand. Here the README's fixtures are checked disarmed, whole: each refusal they state fails with
 * the claim its directive names, and nothing else fails. Oracle: the refusals the documentation states.
 */
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import { statedRefusals } from "#test/types/examples/examples.dictionary.ts"
import { readmeProgram } from "#test/types/examples/examples.fixtures.ts"

/** Fails each refusal the README states with the diagnostic it names, and nothing else. */
export const readme = boxAgreement(statedRefusals, {
	box: "every refusal the README's fixtures state",
	situations: [],
	notes: () => [],
	program: readmeProgram,
	oracle: { kind: "specification", name: "the refusals the README states" },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/query/rule.ts",
			original: '\t\t\t: Refusal<(typeof unkeyedAggregateRefusals)[X["aggregate"]]>',
			replacement: '\t\t\t: Refusal<(typeof unkeyedAggregateRefusals)["count"]>',
			why: "An unkeyed aggregate is refused as a count whatever its author wrote (types/query/rule.ts FoldKeyed), so the README's sum over a match that binds no key prints a count's refusal, not the one its directive names."
		}
	]
})
