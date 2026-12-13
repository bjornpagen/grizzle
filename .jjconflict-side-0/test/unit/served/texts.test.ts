/**
 * A served file's table of texts (served/texts.ts) builds every text back byte for byte, and writes a composition once
 * whatever the aliases each copy of it is printed under.
 *
 * - Builds back: each drawn text's form, the text itself or its use, read over the table as a load reads it (the table
 *   through its JSON text, textsTable, then builtText), is the text.
 * - Once under renamed aliases: texts that read alike up to their aliases' names, as one statement's composition printed
 *   into several by a compile-wide alias counter, are written in at most twice one text's JSON length beside a use per
 *   text naming its aliases, where each written whole held a copy.
 *
 * Oracle: the drawn texts themselves (builds back), and a bound on what one template and its uses take (once).
 *
 * Inputs: a composition of tokens (plain runs, aliases, parentheses matched or not, quotes closed, doubled or left open,
 * a leading `~`, quoted identifiers that are no alias) printed one to four times inside a wrapper under aliases a counter
 * moved on, the first text perhaps repeated.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	alikeUpToAliases,
	type Feature,
	judged,
	noteFeatures,
	sketch,
	textsOf
} from "#test/unit/served/texts.fixtures.ts"

/** The table of texts builds every text back and writes a composition under renamed aliases once. */
export const theTableOfTextsBuildsEveryTextBackAndWritesACompositionOnce = property.explore(
	sketch,
	{
		needs: {},
		budget: { floor: 250, steered: 200 },
		situations: [
			"a composition under renamed aliases",
			"a composition printed three times or more",
			"a text repeated",
			"an unmatched parenthesis",
			"a quote left open",
			"a doubled quote",
			"a text beginning with ~",
			"a quoted identifier that is no alias"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn) =>
			Effect.sync(() => {
				const texts = textsOf(drawn)
				noteFeatures(drawn, texts, c)
				const { unbuilt, written, bound, fault } = judged(texts, alikeUpToAliases(drawn))
				assert.equal(fault, "", "the table written reads back")
				assert.deepEqual(unbuilt, [], "every text's form builds it back")
				assert.ok(
					written <= bound,
					`texts alike up to their aliases written once: ${String(written)} bytes, past ${String(bound)}`
				)
			}),
		oracle: { kind: "specification", name: "the drawn texts, and one template's bound" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/served/texts.ts",
				original: '\t\t\t\t\t: [defined(part[0], "an entry\'s use"), ...part.slice(1).map(rename)]',
				replacement: '\t\t\t\t\t: [defined(part[0], "an entry\'s use"), ...part.slice(1)]',
				why: "a chunk spelled out in its holder keeps its own holes' numbers in the entries it uses: a text holding it builds back with the wrong aliases."
			},
			{
				file: "packages/engine/src/served/texts.ts",
				original:
					"\t\tconst shared = template.holders > 1 && partsLength(parts) > JSON.stringify(use).length",
				replacement: "\t\tconst shared = false",
				why: "no template shared: texts alike up to their aliases are each written whole, past the once bound."
			}
		]
	}
)
