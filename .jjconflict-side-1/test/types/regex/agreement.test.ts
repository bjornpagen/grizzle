import { property, ReplayToken } from "@bjornpagen/testing/property"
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
		kept: [
			{
				token: ReplayToken("test/types/regex/agreement.test.ts#regex:-:0.0.1.1.1.0.3.0.1.1.0.e.0"),
				reason:
					'str.regex("[a-\u200B]", "u"), a class range up to the zero-width space, which the engine admits: the types refused it as "Range \'a-\\0\' is out of order", the scan\'s stand-in for U+200B being NUL, ASCII\'s first code point, which ArkRegex 0.0.21 orders a range by (rotating seed 0xaf4f867d, case 187, the full suite at 665782f4)',
				since: "2026-12-09"
			},
			{
				token: ReplayToken("test/types/regex/agreement.test.ts#regex:-:e.0.0.0.2"),
				reason:
					'str.regex("^[ab]{3}$", "u"), eight strings, which the types inferred as aa, ab, ba or bb followed by any text: ArkRegex 0.0.21 writes a union atom\'s members twice and widens the rest (quantify.d.ts isUnionString), so the host type was no exact union (seed 0xaf4f867d at 1036c5e9, its shrink)',
				since: "2026-12-09"
			},
			{
				token: ReplayToken("test/types/regex/agreement.test.ts#regex:-:6.0.0.0.0.0.0"),
				reason:
					'str.regex("^(?:a){256}$", "u"), a counted repetition of a one-member group, which the engine admits: the types raised TS2589, since the unrolling read a group\'s `?:` as two atoms, its `?` a quantifier, so it counted the group as two members and wrote its 256 repetitions out as a run of 256 groups, past ArkRegex\'s depth (types/fields/source.ts GroupOpening; the census at main e43dc511, first bad b260f280, which admitted counts past 255)',
				since: "2026-12-10"
			}
		],
		kills: [
			{
				file: "packages/engine/src/types/fields/source.ts",
				original: "type GroupOpening<R extends string> = R extends `?:",
				replacement: "type GroupOpening<R extends string> = R extends `?=",
				why: 'A group\'s `?:` is read as two atoms of its body, the `?` quantifying the first, so a one-member group counts two members and its counted repetition is written out as a run of groups: str.regex("^(?:a){256}$") is TS2589, which the engine admits; the kept case fails.'
			},
			{
				file: "packages/engine/src/types/fields/source.ts",
				original:
					'type CarriedPastTwo<C extends string, M extends string, X extends string> = C extends "0" | "1"',
				replacement:
					"type CarriedPastTwo<C extends string, M extends string, X extends string> = C extends string",
				why: "No counted repetition is written out for ArkRegex's inference, so a union atom repeated three times or more infers its first two repetitions followed by any text: the host type of ^[ab]{3}$ is no exact union; the kept case fails."
			},
			{
				file: "packages/engine/src/types/fields/source.ts",
				original: '\treadonly standIn: "\\uDBFF"',
				replacement: '\treadonly standIn: "\\u0000"',
				why: "The scan writes the zero-width space as NUL, ASCII's first code point, so ArkRegex reads a class range ending at it as out of order: the types refuse [a-\u200B], which the engine admits; the kept case fails."
			},
			{
				file: "packages/engine/src/types/fields/regex.ts",
				original: "\t\t\t\t: OnePlaceholderPerRun<regex.infer<InferredSource<N>, F>>",
				replacement: "\t\t\t\t: OnePlaceholderPerRun<regex.infer<InferredSource<N>, F>> | string",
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
