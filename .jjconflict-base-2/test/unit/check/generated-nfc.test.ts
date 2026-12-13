/**
 * A generated text is proved in Unicode Normalization Form C where its schema compiles, or refused there (check/nfc.ts
 * generatedNfcRule): NFC is not closed under concatenation, so a generation that joins texts in NFC may compute one in
 * none, which grizzle never normalizes and its column would refuse at a lawful write. A join is proved at a
 * normalization boundary (UAX #15 section 9): the text after it opening with a stable starter, or the text before it
 * closing with one that composes with nothing after it (grizzle-text nfc.ts boundaryBefore, boundaryAfter).
 *
 * Each case draws a term of at most three operations, concatenations, whiteSpace collapses and replaces, ASCII case
 * folds, lowercases, cuts and trims, over six fields (white space, an ASCII code, small Latin letters, a text opening
 * with a space or a tab, one closing with one, and any text) and five literals, and generates a free text by it.
 * Oracles: the rule restated over three classes of code points (generated-nfc.fixtures.ts shapeOfTerm), which the
 * compile must agree with, admitting the term or refusing it as notNfc naming the operation; and, of an admitted
 * term, its value over 32 rows of texts in NFC, as PostgreSQL computes it (grizzle-text's host functions), which must
 * each be in NFC.
 *
 * Features: a term admitted with a join at each kind of boundary, a term refused for each operation, and a refused
 * term over whose rows a value in no NFC is found.
 */

import { assert, assertVariant } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { isNfc } from "#compiler/core/text.ts"
import { refused } from "#test/support/assert.ts"
import {
	type ArmCase,
	armCaseGen,
	armCaseUnproved,
	installedArmCase,
	installedCase,
	type NfcCase,
	nfcCaseGen,
	shapeOfTerm,
	type Term,
	valueOf
} from "#test/unit/check/generated-nfc.fixtures.ts"

type NfcFeature =
	| "admitted: a join before a code point below U+0300"
	| "admitted: a join after an inert code point"
	| "admitted: a collapse or a replace of any text"
	| "refused: Text.concat"
	| "refused: Text.lower"
	| "refused: Text.lowerAscii"
	| "refused, a value in no NFC found"

/** Whether a term joins any text after one closing with an inert code point, or before one opening low. */
const joins = (
	term: Term,
	test: (t: Extract<Term, { readonly kind: "concat" }>) => boolean
): boolean => {
	switch (term.kind) {
		case "field":
		case "literal":
		case "pick":
			return false
		case "concat":
			return test(term) || joins(term.left, test) || joins(term.right, test)
		case "resolve":
			return joins(term.left, test) || joins(term.right, test)
		case "collapse":
		case "replaceWhitespace":
		case "lowerAscii":
		case "lower":
		case "cutBefore":
		case "cutFrom":
		case "trim":
			return joins(term.of, test)
	}
}

const anyFirst = (t: Term): boolean => shapeOfTerm(t).first === "any"
const anyAlphabet = (t: Term): boolean => shapeOfTerm(t).alphabet === "any"

/**
 * A generated text is admitted exactly where its NFC is proved, and every value of an admitted one over texts in NFC
 * is in NFC; any other is refused as notNfc naming the operation.
 */
export const aGeneratedTextIsAdmittedExactlyWhereItsNfcIsProvedAndEveryValueOfAnAdmittedOneIsInNfc =
	property.explore(nfcCaseGen, {
		needs: {},
		situations: [
			"admitted: a join before a code point below U+0300",
			"admitted: a join after an inert code point",
			"admitted: a collapse or a replace of any text",
			"refused: Text.concat",
			"refused: Text.lower",
			"refused: Text.lowerAscii",
			"refused, a value in no NFC found"
		] satisfies ReadonlyArray<Reached<NfcFeature>>,
		check: (_, k: Case<NfcFeature>) => (c: NfcCase) =>
			Effect.sync(() => {
				const where = Formatter.format(c.term)
				const expected = shapeOfTerm(c.term).unproved
				const installed = installedCase(c.term)
				const found = Option.getOrUndefined(
					Arr.findFirst(c.rows, (row) => !isNfc(valueOf(c.term, row)))
				)
				if (expected === undefined) {
					assert.ok(installed.ok, `${where} is proved in NFC, so it installs`)
					assert.equal(
						found,
						undefined,
						`${where} is admitted, so its value over every row in NFC is in NFC`
					)
					if (joins(c.term, (j) => anyAlphabet(j.right) && !anyFirst(j.right))) {
						k.note("admitted: a join before a code point below U+0300")
					}
					if (joins(c.term, (j) => anyFirst(j.right) && shapeOfTerm(j.left).last === "inert")) {
						k.note("admitted: a join after an inert code point")
					}
					if (
						(c.term.kind === "collapse" || c.term.kind === "replaceWhitespace") &&
						anyAlphabet(c.term.of)
					) {
						k.note("admitted: a collapse or a replace of any text")
					}
					return
				}
				const { reason } = refused(
					installed,
					"GeneratedRefused",
					`${where} is unproved, so refused`
				)
				assertVariant(reason, "_tag", "GeneratedRefused", where)
				assert.equal(reason.field, "g", `${where} is refused at its field`)
				assert.deepEqual<unknown>(
					reason.rule,
					{ kind: "notNfc", operation: expected },
					`${where} is refused naming ${expected}`
				)
				if (
					expected === "Text.concat" ||
					expected === "Text.lower" ||
					expected === "Text.lowerAscii"
				) {
					k.note(`refused: ${expected}`)
				}
				if (found !== undefined) {
					k.note("refused, a value in no NFC found")
				}
			}),
		oracle: {
			kind: "specification",
			name: "the NFC rule restated over classes of code points, and every admitted term's value over texts in NFC in NFC"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/check/nfc.ts",
				original:
					"\t\t\t\t\t\twithin(right.first, boundaryBefore) || within(x.last, boundaryAfter),",
				replacement: "\t\t\t\t\t\ttrue,",
				why: "Every concatenation is admitted, e joined to U+0301 among them, whose value is in no NFC."
			},
			{
				file: "packages/text/src/nfc.ts",
				original: "export const boundaryAfter: CharSet = setOf(boundaryAfterRuns)",
				replacement: "export const boundaryAfter: CharSet = setOf(boundaryBeforeRuns)",
				why: "A text closing with an ASCII letter is taken for one a join after it keeps in NFC, so a letter joined to U+0301 is admitted."
			},
			{
				file: "packages/engine/src/check/nfc.ts",
				original: "\t\t\t\tover(args, verdict(false, spelling.lowerAscii))",
				replacement: "\t\t\t\tx.nfc",
				why: "ASCII's case fold is taken to keep a text in NFC, so W and U+030A folded to w and U+030A, whose NFC is U+1E98, is admitted."
			},
			{
				file: "packages/engine/src/check/nfc.ts",
				original:
					"over(args, verdict(within(referenceDelimiters, boundaryAfter), spelling.resolveReference))",
				replacement: "over(args, verdict(false, spelling.resolveReference))",
				why: "A reference's resolution of any texts is refused, though it cuts and joins only at its delimiters and keeps them in NFC."
			},
			{
				file: "packages/engine/src/check/nfc.ts",
				original:
					"\t\t\t\treturn isNonEmpty(texts) ? joined(texts.map(literalShape)) : typeShape(e.type, patterns)",
				replacement: "\t\t\t\treturn typeShape(e.type, patterns)",
				why: "A closed text C.at reads is shaped by its field's type, any text, never by the rows it holds, so a join after Picked's ab is refused."
			},
			{
				file: "packages/text/src/regex/source.ts",
				original: "\t\t\t\t\tif (!edge.empty) {\n",
				replacement: "\t\t\t\t\tif (false) {\n",
				why: "A pattern's first code points are its every code point, so a text opening with a space after any text is refused."
			},
			{
				file: "packages/engine/src/check/nfc.ts",
				original: "\t\t\treturn shaped(alphabet, x.alphabet, x.alphabet, true, x.nfc)",
				replacement:
					"\t\t\treturn shaped(alphabet, x.alphabet, x.alphabet, true, verdict(false, spelling.collapse))",
				why: "A whiteSpace collapse of any text is refused, though it keeps a text in NFC."
			},
			{
				file: "packages/engine/src/analysis/schema.ts",
				original: "\t\tif (notNfc !== undefined) {\n",
				replacement: "\t\tif (false) {\n",
				why: "No generated text is refused, so a concatenation whose value is in no NFC installs."
			}
		]
	})

/**
 * A text made into a variant's arm and read back out of it by a case analysis is the text it was made of: admitted
 * exactly where the join that makes it is proved, refused as notNfc naming the join otherwise, never taken for a
 * stored arm's text. Every pair of the six fields. Oracle: the rule restated (shapeOfTerm).
 */
export const aTextReadBackOutOfAVariantsArmIsProvedAsTheTextItWasMadeOf = property.exhaust(
	finite(armCaseGen),
	{
		box: "each ordered pair of the six fields, joined, made into Boxed's text arm and read back",
		needs: {},
		situations: ["admitted", "refused"] satisfies ReadonlyArray<Reached<"admitted" | "refused">>,
		check: (_, k: Case<"admitted" | "refused">) => (c: ArmCase) =>
			Effect.sync(() => {
				const where = `${c.left} joined to ${c.right} through Boxed`
				const expected = armCaseUnproved(c)
				const installed = installedArmCase(c)
				if (expected === undefined) {
					assert.ok(installed.ok, `${where} is proved, so it installs`)
					k.note("admitted")
					return
				}
				const { reason } = refused(
					installed,
					"GeneratedRefused",
					`${where} is unproved, so refused`
				)
				assertVariant(reason, "_tag", "GeneratedRefused", where)
				assert.deepEqual<unknown>(reason.rule, { kind: "notNfc", operation: expected }, where)
				k.note("refused")
			}),
		oracle: { kind: "specification", name: "the NFC rule restated over classes of code points" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/check/nfc.ts",
				original:
					"\t\t\t\treturn shaped(alphabet, first, last, empty, storedVerdict(e.args[0].type, e.args[0], of))",
				replacement: "\t\t\t\treturn shaped(alphabet, first, last, empty, proved)",
				why: "A text read back from a variant's arm is taken for a stored one, so e joined to U+0301 made into the arm and read back is admitted."
			}
		]
	}
)
