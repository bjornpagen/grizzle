/**
 * A byte bound and a pattern are one text, analyzed together (text/refinement.ts withinBytes): over a finite language
 * of drawn words of one-, two- and four-byte characters and a bound, `str.and(str.bytes(N), str.regex(...))` is
 * refused where it is written as matching no admitted text exactly where no word is within the bound (dfa.ts
 * fewestBytes), and otherwise is the language of exactly the words within it, keyed and checked as a str.regex of those
 * words alone, so its check lists no word past the bound and a language and a bound have one key and one domain however
 * they are written.
 *
 * Oracle: the specification, the drawn words filtered by their UTF-8 bytes.
 *
 * Features: no word within the bound, some, and every one.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { throwsRefused } from "#test/support/assert.ts"
import {
	type ByteCutFeature,
	byteCutGen,
	cut,
	kept,
	keptLanguage,
	languageOf
} from "#test/unit/text/byte-cut.fixtures.ts"

/**
 * A pattern's text within a byte bound is refused exactly where none of its words is within it, and is otherwise the
 * language of exactly the words within it, by its key and its check.
 */
export const aPatternsTextWithinAByteBoundIsTheLanguageOfExactlyItsMembersWithinItRefusedWhereNoneIs =
	property.explore(byteCutGen, {
		needs: {},
		situations: [
			"no word within the bound",
			"some words within it",
			"every word within it"
		] satisfies ReadonlyArray<Reached<ByteCutFeature>>,
		check: (_, k: Case<ByteCutFeature>) => (c) =>
			Effect.sync(() => {
				const label = Formatter.format(c)
				const within = kept(c)
				if (!Arr.isReadonlyArrayNonEmpty(within)) {
					k.note("no word within the bound")
					throwsRefused(
						() => cut(c),
						"UnsupportedOperation",
						`${label}: no word is within the bound`
					)
					return
				}
				k.note(
					within.length === Arr.dedupe(c.words).length
						? "every word within it"
						: "some words within it"
				)
				const language = languageOf(cut(c))
				const expected = keptLanguage(within)
				assert.ok(language.kind === "refined", `${label}: a refined language`)
				assert.ok(expected.kind === "refined", `${label}: the kept words' language is refined`)
				assert.equal(
					language.key,
					expected.key,
					`${label}: keyed as the words within the bound alone`
				)
				if (language.check.kind === "finite") {
					assertThat(language.check.members, multisetOf(within))
				}
			}),
		oracle: {
			kind: "specification",
			name: "the drawn words filtered by their UTF-8 bytes against the bound"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/text/refinement.ts",
				original: "\tif (fewest === undefined || fewest > octets) {\n",
				replacement: "\tif (fewest === undefined) {\n",
				why: "A bound no word is within is admitted, a domain no value is ever of: the property's refusal fails."
			},
			{
				file: "packages/engine/src/text/refinement.ts",
				original: "\t\toctets < regexDfaMaxStates\n",
				replacement: "\t\toctets < 0\n",
				why: "A bound that cuts a finite language keeps every word, keyed by the pattern's key and the bound and checked by octet_length beside the IN list: the property's key fails."
			}
		]
	})
