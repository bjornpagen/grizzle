import { property } from "@bjornpagen/testing/property"
/**
 * The regex agreement (test/types/regex/agreement.ts): over drawn str.regex calls, a literal call typechecks exactly
 * when the engine admits its pattern, the declared classes apart; a finite language within the scan infers exactly its
 * members, a long source string, and a cross product its union, or past the union limit string, never by expanding it.
 * Each call is a block of one program a batch checks disarmed, beside TypeScript's union limit re-verified. Oracle: the
 * engine's admission (text/refinement.ts), and ECMAScript's acceptance of each member. The witnesses reach every form,
 * verdict, declared class and host claim. The scan's budget is type-level only, RegexScan's codeUnits
 * (types/fields/source.ts): nothing scans a source at run time, so the program's value of it is a constant of that
 * type, which stops typechecking once the budget moves.
 */
import { agreement } from "#test/support/types/batch/agreement.ts"
import { regexNotes, regexProgram, regexRequired, regexSpace } from "#test/types/regex/agreement.ts"

/**
 * Over drawn str.regex calls, the types admit exactly what the engine admits and infer what the oracle states. Its
 * space is aimed (regexSpace): a steered case whose turn aims at a pending situation is drawn at it, so the steered
 * phase reaches every situation the floor left in at most as many cases as there are situations.
 *
 * @limitKind derived
 * @owner test/types/regex/agreement.test.ts's property, its search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation runs 120, the pre-conversion suite's rotating count, which cost no more than the runner's default
 *   (budgets/regex.*.txt, ~/.cache/grizzle-release/TESTSYS/GZ-TYPES/measure/budgets, 2026-11-16); steered, one case
 *   per situation: each steered case reaches the situation its turn aims at by construction (regex/agreement.ts
 *   regexAim, a call for every situation), and the runner's turns aim a window's cases at distinct pending situations
 *   (the toolchain's features.ts Turns), so no situation is pending after as many steered cases as there are
 *   situations, where 200 measured ones left one window of 50 past the 150 the floor's misses needed, emptyLanguage
 *   drawn by about one generated pattern in 300
 */
export const regex = agreement(
	regexSpace,
	{
		budget: { floor: 30, steered: regexRequired.length },
		situations: regexRequired,
		notes: regexNotes,
		program: regexProgram,
		oracle: {
			kind: "second-implementation",
			name: "the engine's admission of each pattern, and ECMAScript's acceptance of each member"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/types/fields/regex.ts",
				original: "\t\t\t\t: OnePlaceholderPerRun<regex.infer<N, F>>",
				replacement: "\t\t\t\t: OnePlaceholderPerRun<regex.infer<N, F>> | string",
				why: "Every inferred host type widens to string (types/fields/regex.ts RegexInfer); the agreement's program fails."
			},
			{
				file: "packages/engine/src/types/fields/source.ts",
				original:
					"\t\t? [StepRejected<C, R, [K] extends [ClassFlag] ? true : false>] extends [never]",
				replacement: "\t\t? [never] extends [never]",
				why: "The scan reads every construct outside PostgreSQL's fragment as ArkRegex does, so the types admit a lookaround, a backreference, a lazy quantifier or an escaped NUL the engine refuses (types/fields/source.ts StepRejected); the agreement's program fails."
			}
		]
	},
	property.batched
)
