import { property, ReplayToken } from "@bjornpagen/testing/property"
/**
 * str.regex's host types are sound (test/types/text/contained.ts): every value ECMAScript accepts of an admitted
 * pattern, drawn from a family's strings and walks of the pattern's own NFA, inhabits `Infer` of its str.regex, and
 * every value two admitted patterns of one family both accept inhabits `Infer` of their str.and; and so does every
 * handwritten pattern's and every kept pattern's, each a box checked whole on every run. Each case is a block of one
 * program a batch checks, which must raise no diagnostic. Oracle: ECMAScript's own matcher. The witnesses
 * reach every family with a member, the empty string as a member of a handwritten pattern, and a member of a
 * conjunction.
 */
import { agreement, boxAgreement } from "#test/support/types/batch/agreement.ts"
import {
	containedCases,
	containedNotes,
	containedProgram,
	containedSituations,
	handwrittenProgram,
	keptProgram,
	patternSourceProgram
} from "#test/types/text/contained.ts"
import {
	keptPatterns,
	handwrittenPatterns,
	patternSourceKinds
} from "#test/types/text/regex.dictionary.ts"

/** Infers a host type that contains every accepted value, of a pattern and of two patterns' conjunction. */
export const contained = agreement(
	containedCases,
	{
		situations: containedSituations,
		notes: containedNotes,
		program: containedProgram,
		oracle: { kind: "second-implementation", name: "ECMAScript's own matcher" },
		kept: [
			{
				token: ReplayToken(
					"test/types/text/regex.test.ts#contained:-:5.0.0.0.0.1.1.1.0.0.a.1.0.0.0.0"
				),
				reason:
					'str.regex("\\x7D", "u"), an escaped `}`, which the engine admits: the scan wrote the literal it spells, a lone `}`, which ArkRegex 0.0.21 refuses under the u flag, so the types refused it (rotating seed 0xe907b45e, case 171, at c8c04752)',
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "packages/engine/src/types/fields/source.ts",
				original: '| "{" | "}" | "|"',
				replacement: '| "{" | "|"',
				why: "A literal `}` an escape spells is written unescaped outside a class (types/fields/source.ts SyntaxChar), a lone `}` ArkRegex refuses under the u flag, so the types refuse \\x7D, which the engine admits: the kept case fails."
			}
		]
	},
	property.batched
)

/** Infers, for each kept pattern, a host type that contains the members it once refused. */
export const kept = boxAgreement(keptPatterns, {
	box: "every kept pattern and the members its host type once refused",
	situations: [],
	notes: () => [],
	program: keptProgram,
	oracle: { kind: "second-implementation", name: "ECMAScript's own matcher" },
	kept: [],
	kills: []
})

/**
 * Infers, for each family's handwritten pattern, a host type that contains the texts it accepts among the empty string
 * and every text of one or two letters of its family's alphabet.
 */
export const handwritten = boxAgreement(handwrittenPatterns, {
	box: "every handwritten pattern of the regex families the engine admits",
	situations: [],
	notes: () => [],
	program: handwrittenProgram,
	oracle: { kind: "second-implementation", name: "ECMAScript's own matcher" },
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/fields/regex.ts",
			original: "\t\t\t\t: OnePlaceholderPerRun<regex.infer<InferredSource<N>, F>>",
			replacement: '\t\t\t\t: Exclude<OnePlaceholderPerRun<regex.infer<InferredSource<N>, F>>, "">',
			why: "The empty string is dropped from every inferred host type (types/fields/regex.ts RegexInfer); the program fails."
		},
		{
			file: "packages/engine/src/types/fields/source.ts",
			original: "\t\t\t\t: LiteralEscape<E, R2, false> extends infer Rewritten",
			replacement: `\t\t\t\t: E extends "}"\n\t\t\t\t\t? Scan<R2, \`\${Out}}\`, "none", Depth, Exclude<F, "lastEnd">, Spent>\n\t\t\t\t\t: LiteralEscape<E, R2, false> extends infer Rewritten`,
			why: "The scan writes an escaped `}` outside a class as a lone `}`, which ArkRegex 0.0.21 refuses under the u flag, so it infers never for \\(\\)\\[\\]\\{\\}, whose own text the engine admits: the program fails."
		}
	]
})

/**
 * Text.pattern takes a source of every type no single literal is, a template with a hole and a union of sources as it
 * does one typed string, each admitted where it is called: the program over every kind typechecks with no diagnostic.
 */
export const patternSources = boxAgreement(patternSourceKinds, {
	box: "every kind of Text.pattern source no single literal is: string, a template with a hole, a union of sources",
	situations: [],
	notes: () => [],
	program: patternSourceProgram,
	oracle: {
		kind: "specification",
		name: "Text.pattern's runtime admission of every source it is passed"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/fields/regex.ts",
			original: '\tOneLiteral<S> extends true ? RegexValidate<S, "u"> : S',
			replacement: '\tstring extends S ? S : RegexValidate<S, "u">',
			why: "Text.pattern refuses a template with a hole and a union of sources, under str.regex's message, while it takes a source typed string: the program fails at the template's and the union's calls."
		}
	]
})
