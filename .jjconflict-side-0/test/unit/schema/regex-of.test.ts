/**
 * A computed pattern source is the pattern its literal is: `g.regexOf(source)` describes exactly what `g.regex` does for
 * the same text, and `g.regexDotAllOf` what `g.regexDotAll` does (one representation, its source written once by
 * writtenSource: an escaped `/` the `/` itself, a line terminator its escape, the empty source `(?:)`), and a source
 * tsc never reads is no refusal here: the engine's ARE checker reads it at describe (test/pg/cli/regex-of.test.ts).
 *
 * Oracle: the specification, index.ts regexOf's JSDoc; each literal's pattern as g.regex writes it.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"

const cases = [
	"an anchored class",
	"a slash",
	"an escaped slash",
	"the empty source",
	"a line break"
] as const
type Case = (typeof cases)[number]

/** Each case's source, and the pattern its literal form writes, in Unicode mode and dot-all. */
const literal: Readonly<
	Record<
		Case,
		{
			source: string
			written: string
			unicode: g.Pattern<string>["pattern"]
			dotAll: g.Pattern<string>["pattern"]
		}
	>
> = {
	"an anchored class": {
		source: "^i_[0-9a-z]{1,32}$",
		written: "^i_[0-9a-z]{1,32}$",
		unicode: g.regex("^i_[0-9a-z]{1,32}$").pattern,
		dotAll: g.regexDotAll("^i_[0-9a-z]{1,32}$").pattern
	},
	"a slash": {
		source: "a/b",
		written: "a/b",
		unicode: g.regex("a/b").pattern,
		dotAll: g.regexDotAll("a/b").pattern
	},
	"an escaped slash": {
		source: "a\\/b",
		written: "a/b",
		unicode: g.regex("a/b").pattern,
		dotAll: g.regexDotAll("a/b").pattern
	},
	"the empty source": {
		source: "",
		written: "(?:)",
		unicode: g.regex("").pattern,
		dotAll: g.regexDotAll("").pattern
	},
	"a line break": {
		source: "a\nb",
		written: "a\\nb",
		unicode: g.regex("a\nb").pattern,
		dotAll: g.regexDotAll("a\nb").pattern
	}
}

export const aComputedSourceIsThePatternItsLiteralIs = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const { source, written, unicode, dotAll } = literal[c]
				assert.deepEqual(
					g.regexOf(source).pattern,
					{ source: written, flags: ["u"] },
					`${c}: written once`
				)
				assert.deepEqual(g.regexOf(source).pattern, unicode, `${c}: regexOf is regex's pattern`)
				assert.deepEqual(
					g.regexDotAllOf(source).pattern,
					dotAll,
					`${c}: regexDotAllOf is regexDotAll's pattern`
				)
			}),
		oracle: {
			kind: "specification",
			name: "index.ts regexOf's JSDoc; each literal's pattern as g.regex writes it"
		},
		box: "a class, a slash written and escaped, the empty source and a line break, in Unicode mode and dot-all",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/index.ts",
				original:
					'export const regexOf = (source: string): Pattern<string> => patternOf(source, ["u"])',
				replacement:
					'export const regexOf = (source: string): Pattern<string> => patternOf(source, ["s", "u"])',
				why: "A computed source is read dot-all, another pattern than its literal's."
			},
			{
				file: "packages/schema/src/index.ts",
				original: '\tconst source = written === "" ? "(?:)" : written\n',
				replacement: "\tconst source = written\n",
				why: "The empty source is written empty, a source PostgreSQL reads as no pattern of RegExp's."
			}
		]
	}
)
