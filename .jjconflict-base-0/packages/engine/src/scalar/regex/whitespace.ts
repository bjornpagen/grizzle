import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import {
	type CharSet,
	complement,
	domain,
	intersection,
	isEmpty,
	single,
	union
} from "@bjornpagen/grizzle-text/regex/charset"
import { empty, RegexBuilder, seq, set } from "@bjornpagen/grizzle-text/regex/ir"
import type { PatternSource, Patterns } from "@bjornpagen/grizzle-text/regex/parse"
import { alphabetOf, anchoredSource } from "@bjornpagen/grizzle-text/regex/source"
import { xmlSpaces } from "@bjornpagen/grizzle-text/regex/xml"
import { tokenPattern } from "#compiler/ir/scalar.ts"
import { memberNode, type PatternAutomata } from "#compiler/scalar/regex/patterns.ts"

/** The code points of `a` that `b` does not hold. */
const without = (a: CharSet, b: CharSet): CharSet => intersection(a, complement(b))

/** The space a collapse joins its runs by. */
const space: CharSet = single(0x20)

/** Every admitted code point but white space: what a token of a text of any characters is a run of. */
const solid: CharSet = without(domain, xmlSpaces)

/**
 * The characters of N a bounded image's run begins and ends with, around its counted middle: `N(?:[N ]{0,n-2}N)?`.
 *
 * @formatConstant the first and the last character of a bounded image's run
 */
const boundedEnds = 2

/**
 * The candidate conjunctions the image of one pattern's language under collapse is stated by, the tightest first, each
 * holding every value of the image; the first the text analysis admits states the member's image (scalar/compute/
 * typing.ts firstAdmitted). The pattern is a member of a text type's conjunction (ir/scalar.ts textPatterns), and
 * `lengthBound` the conjunction's, which bounds every value of it, so each holds the image of every value of the
 * conjunction. N is the language's alphabet without white space, so a value of the image is a run of N's characters,
 * then any number of a space and such a run, or empty, every pattern built as IR and printed (source.ts anchoredSource):
 * - a language whose alphabet holds no white space is its own image, exactly, since collapse leaves its values as they
 *   are;
 * - one whose alphabet holds no other character collapses to the empty text alone, exactly;
 * - any language is held by every collapsed text over N, `^(?:N+(?: N+)*)?$` (free), exactly the image of every text
 *   over an alphabet, `^[A]*$` (the wildcard among them), and more than the image of any other;
 * - one whose length is bounded by n is held as well by the texts of at most n characters of N and the space that begin
 *   and end with N's, `^(?:N(?:[N ]{0,n-2}N)?)?$` (bounded), since collapse never lengthens a text, which allows two
 *   spaces together, so the image is held by the two together, the tighter of the two candidates, then by free alone.
 */
export const collapseSources = (
	pattern: PatternSource,
	lengthBound: number | undefined,
	patterns: PatternAutomata
): NonEmptyReadonlyArray<Patterns> => {
	const node = memberNode(pattern, patterns)
	const alphabet = alphabetOf(node)
	if (isEmpty(intersection(alphabet, xmlSpaces))) {
		return [[pattern]]
	}
	const other = without(alphabet, xmlSpaces)
	if (isEmpty(other)) {
		return [[anchoredSource(empty)]]
	}
	const b = new RegexBuilder()
	const n = set(other)
	const run = b.repeat(n, 1, "unbounded")
	const free = anchoredSource(
		b.repeat(seq([run, b.repeat(seq([set(space), run]), 0, "unbounded")]), 0, 1)
	)
	if (lengthBound === undefined) {
		return [[free]]
	}
	const bounded = anchoredSource(
		lengthBound === 0
			? empty
			: lengthBound === 1
				? b.repeat(n, 0, 1)
				: b.repeat(
						seq([
							n,
							b.repeat(
								seq([b.repeat(set(union([other, space])), 0, lengthBound - boundedEnds), n]),
								0,
								1
							)
						]),
						0,
						1
					)
	)
	return [[bounded, free], [free]]
}

/**
 * The pattern a token of a text of `patterns`' conjunction is stated by (r.tokens, ir/rel.ts TextSplit `tokens`), a
 * piece of the text collapsed and split at its spaces, so a maximal run of the text's characters but white space: a run
 * of N's, `^N+$`, N the characters every pattern's alphabet holds (source.ts alphabetOf) without white space. It is
 * exactly the tokens of every text over an alphabet, `^[A]*$`, and holds every token of any other text, each of whose
 * characters its alphabet holds. Where N is every character but white space, as it is of any text, the split's own
 * pattern (ir/scalar.ts tokenPattern) states it, that language's one spelling; where N is none, the text holds no
 * token, and the split's own pattern types the tokens it never yields.
 */
export const tokenSource = (patterns: Patterns, automata: PatternAutomata): PatternSource => {
	const n = without(
		patterns.reduce(
			(a, pattern) => intersection(a, alphabetOf(memberNode(pattern, automata))),
			domain
		),
		xmlSpaces
	)
	return isEmpty(n) || isEmpty(without(solid, n))
		? tokenPattern
		: anchoredSource(new RegexBuilder().repeat(set(n), 1, "unbounded"))
}
