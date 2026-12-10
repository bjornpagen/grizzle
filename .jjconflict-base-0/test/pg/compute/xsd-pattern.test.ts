/**
 * Xml.isPattern on PostgreSQL 19 and the host alike: whether a text is a string of XML Schema 1.0's regExp
 * production (Part 2, Appendix F), the language of QTI 3.0.1's pattern-mask and of a literal qti-pattern-match.
 *
 * Over batches of texts drawn from five spaces, three verdicts on every text are one:
 *
 * 1. grizzle-text's reader of Appendix F's grammar (regex/xsd.ts xsdPattern), which admits or refuses it;
 * 2. the library function's SQL (physical/ddl/library.ts xsdPatternDefinition), created in the session's pg_temp, over
 *    the batch in one round trip: the reader's moves as a table its recursive query reads once over the characters;
 * 3. the host evaluator's value of the term (scalar/compute/evaluate.ts).
 *
 * The spaces: drawn patterns of every construct Appendix F defines; one construct outside the grammar each, `(?i)yes`,
 * `[a-z` and `a{` among them; a drawn pattern one character off; a run of the grammar's characters and category
 * names; groups or class subtractions nested from one to 2,000 deep, closed, or one bracket short or over; and a drawn
 * pattern holding a code point outside XML's Char, which no XML Schema pattern holds, in ASCII or past it.
 *
 * Oracle: the reader, a second implementation beside the table PostgreSQL reads, and the host's own evaluation.
 *
 * Features: each space, nesting past a thousand among them; a class subtraction nested and closed, a group closed
 * before one opens, a category name the grammar lacks, a count whose greatest is below its least and a code point
 * outside XML's Char in ASCII and past it; and a text admitted and one refused.
 */

import { xsdPattern } from "@bjornpagen/grizzle-text/regex/xsd"
import type { Reached } from "@bjornpagen/testing/features"
import { agree, exact, ordered } from "@bjornpagen/testing/oracle"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { jsonText } from "#compiler/core/trusted.ts"
import {
	batchGen,
	createLibrary,
	hostVerdict,
	testedSql,
	type XsdPatternFeature
} from "#test/pg/compute/xsd-pattern.fixtures.ts"
import { inInstallation } from "#test/support/pg/compute/support.ts"
import { truth } from "#test/support/pg/text/differential.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** Each arm of the batch, the shapes the library function's tables turn on, and the reader's verdicts. */
const situations = [
	"a pattern of every construct",
	"a construct outside the grammar",
	"a pattern one character off",
	"a run of the grammar's characters",
	"nested groups",
	"nested class subtractions",
	"a class subtraction nested and closed",
	"nesting past a thousand",
	"a group closed before one opens",
	"a category name the grammar lacks",
	"a count whose greatest is below its least",
	"an ASCII code point outside XML's Char",
	"a code point past ASCII outside XML's Char",
	"a text the reader admits",
	"a text the reader refuses"
] as const satisfies ReadonlyArray<Reached<XsdPatternFeature>>

/**
 * Xml.isPattern on PostgreSQL 19: the library function's verdict on every text is the reader's and the host's.
 *
 * Its budget, derived:
 *
 * @limitKind derived
 * @owner test/pg/compute/xsd-pattern.test.ts, this property's search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation runs 5, as it ran before: the rotating stream explores for what no situation names, and no claim rests
 *   on it; steered, one case per situation: its space is aimed (xsd-pattern.fixtures.ts batchGen), a case whose turn
 *   aims at a situation a drawn batch beside a text of the arm that reaches it, so it reaches it by construction, and
 *   the runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so none
 *   is pending after as many steered cases as there are situations. Each kill's witness is a situation's: `a)(b`, a
 *   group closed before one opens; `[a-[b]]` or deeper, a class subtraction nested and closed; `\p{Foo}`, a category
 *   name the grammar lacks; `a{2,1}`, a count whose greatest is below its least; and a drawn pattern holding a code
 *   point outside XML's Char, in ASCII or past it
 */
export const computeIsXsdPatternOnPostgreSQL19TheLibraryFunctionsVerdictOnEveryTextIsTheReadersAndTheHosts =
	property.explore(batchGen, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations,
		check:
			({ tx }, k: Case<XsdPatternFeature>) =>
			(batch) =>
				Effect.gen(function* () {
					const { bare } = yield* tx
					const texts = Arr.map(batch, (d) => d.text)
					const read = Arr.map(texts, (t) => xsdPattern(t).ok)
					for (const [i, drawn] of batch.entries()) {
						for (const feature of drawn.features) {
							k.note(feature)
						}
						k.note(read[i] === true ? "a text the reader admits" : "a text the reader refuses")
					}
					const rows = yield* inInstallation(
						bare,
						[createLibrary],
						bare.queryValues(testedSql, [jsonText(texts)])
					)
					yield* agree<ReadonlyArray<boolean>>(
						[
							["the reader", read],
							["PostgreSQL", Arr.map(rows, (row) => truth(row[0]))],
							["the host", Arr.map(texts, hostVerdict)]
						],
						ordered(exact)
					)
				}),
		oracle: {
			kind: "second-implementation",
			name: "grizzle-text's reader of Appendix F's grammar, beside the table PostgreSQL reads, and the host's evaluation of the term"
		},
		budget: { floor: 2, steered: situations.length },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/library.ts",
				original: '\t\t\t\t\t\t\t["closeGroup", unless(gt(r("parens"), integer(0)))],\n',
				replacement: '\t\t\t\t\t\t\t["closeGroup", next],\n',
				why: "A `)` closes a group though none is open, so a `(` after it balances the count: `a)(b` is admitted, which the reader refuses."
			},
			{
				file: "packages/engine/src/physical/ddl/library.ts",
				original:
					'\t\t\t\t\t\t\t["closeClass", when(eq(r("depth"), integer(1)), state("atom"), state("subtracted"))],\n',
				replacement: '\t\t\t\t\t\t\t["closeClass", state("atom")],\n',
				why: "A subtraction's `]` closes its whole class, so the class's own `]` after it is refused: `[a-[b]]` is refused, which the reader admits."
			},
			{
				file: "packages/engine/src/physical/ddl/library.ts",
				original: "\tconst categories = [...xsdCategoryNames, ",
				replacement: '\tconst categories = ["Foo", ...xsdCategoryNames, ',
				why: "A category escape's name the tables do not hold is admitted: `\\p{Foo}` is admitted, which the reader refuses."
			},
			{
				file: "packages/engine/src/physical/ddl/library.ts",
				original: "\t\t\t\t\t\t\t\t\t\tlt(length(least), length(most)),\n",
				replacement: "\t\t\t\t\t\t\t\t\t\tlit.bool(true),\n",
				why: "A count's greatest is not compared with its least: `a{2,1}` is admitted, which the reader refuses."
			},
			{
				file: "packages/engine/src/physical/ddl/library.ts",
				original: '\tc === "nonXml" ? refused : xmlMove(state, c)\n',
				replacement: '\txmlMove(state, c === "nonXml" ? "other" : c)\n',
				why: "A code point outside XML's Char reads as any other character: a drawn pattern holding U+0001 is admitted, which the reader refuses."
			},
			{
				file: "packages/engine/src/physical/ddl/library.ts",
				original: '\t\t\t\t\t\t\t\t\t\tinteger(placeOf(xsdClasses, "nonXml")),\n',
				replacement: '\t\t\t\t\t\t\t\t\t\tinteger(placeOf(xsdClasses, "other")),\n',
				why: "U+FFFE and U+FFFF, past the ASCII table, read as any other character: a drawn pattern holding one is admitted, which the reader refuses."
			}
		]
	})
