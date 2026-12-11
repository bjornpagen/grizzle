/**
 * A text's tokens, r.tokens (ir/rel.ts CallFunctionOver `tokens`, lower/conservative/call), a source a derived relation's
 * definition matches, and the laws over that relation: a rule that reads a text split compiles only in a sealed unit,
 * so on PostgreSQL 19, over pantry in small (rule-tokens.fixtures.ts), every relation sits in the document, which one
 * transaction writes whole: each document's attributes, an IDREFS one listed, its tokens the derived relation Idref,
 * stored, its upkeep splitting the lists of the documents a transaction founded, and each document's targets; every
 * token a target of its document (Idref target, judged whole over the founded documents), no token of an attribute twice
 * (Distinct tokens, Idref's table's UNIQUE), and three tokens at most (Short list, its CHECK).
 *
 * - **equivalence**: one transaction writes one document or two, each whole, its lists drawn of a few tokens between
 *   runs of one to three XML whitespace characters, with whitespace or none at either end, or of whitespace alone. The
 *   judge refuses exactly where a document breaks a law as XML reads its lists, a specification: each maximal run of
 *   no whitespace a token, in order (XML Schema Part 2 §3.3.10 and §4.3.6), naming a law some document breaks.
 * - **locality**: thousands of documents stored, analyzed or not, beside one a transaction founds whole: each statement
 *   of the judge, Idref's upkeep and Idref target's whole statement, reads the founded document's attributes and tokens
 *   alone, the same when as many documents again are stored; and with tens of documents founded, then four times as
 *   many, each node it runs once per unit reads that unit alone. A publish's judge of these laws reads the tokens of the
 *   documents it writes, once each, which is the work a native foreign key of a stored token does: its probe of each
 *   token's target.
 */
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	localityTemplates,
	runTokensLocality,
	runWritten,
	type TokensFeature,
	type TokensLocalityFeature,
	tokensLocalityGen,
	tokensTemplate,
	writtenGen
} from "#test/pg/laws/rule-tokens.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * The judge of the rules over a relation of tokens refuses exactly the documents whose lists, read as XML reads a
 * whitespace-separated list, break a rule, naming one they break.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aRuleOverATextsTokensIsJudgedAsXMLReadsTheListItsTokensSplitAtEachRunOfWhitespace =
	property.explore(writtenGen, {
		needs: { substrate: Substrate.rolledBack(tokensTemplate) },
		situations: [
			"accepted",
			"refused by Idref target",
			"refused by Distinct tokens",
			"refused by Short list",
			"a list of whitespace alone",
			"a run of several whitespace characters",
			"whitespace before the first token or after the last",
			"a tab, LF or CR between two tokens",
			"a list of exactly the longest length",
			"two documents in one transaction"
		] satisfies ReadonlyArray<TokensFeature>,
		check:
			({ substrate }, c) =>
			(written) =>
				Effect.gen(function* () {
					const { connection, value } = yield* substrate
					yield* runWritten(value, connection, written, c)
				}),
		oracle: {
			kind: "specification",
			name: "XML Schema Part 2's reading of a list, each maximal run of no XML whitespace a token, in order: the judge refuses exactly the documents whose tokens so read break Idref target, Distinct tokens or Short list, naming one they break"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/escape.ts",
				original: '\t\tcase 0x0a:\n\t\t\treturn "\\\\n"\n',
				replacement: '\t\tcase 0x0a:\n\t\t\treturn "\\\\r"\n',
				why: "An escape string spells a line feed as a carriage return, so the whitespace fold of a PL/pgSQL block, whose constant holds a line feed and is spelled E'' on the block's one line, reads a line feed as no space, and a list XML splits at one is refused."
			},
			{
				file: "packages/engine/src/lower/conservative/call/index.ts",
				original:
					'\t\t\tcall("string_to_array", [collapsedText(splitText(text, cx, env)), lit.text(" ", types.text)])',
				replacement:
					'\t\t\tcall("string_to_array", [splitText(text, cx, env), lit.text(" ", types.text)])',
				why: "The text is split at each space as written, uncollapsed: a run of two spaces is an empty token, which no target is, a tab, LF or CR stays inside a token, and a leading space is an empty first token, so a list XML reads as targets alone is refused by Idref target."
			},
			{
				file: "packages/engine/src/lower/conservative/call/index.ts",
				original:
					'const placeFromZero = (ordinality: Expr): Expr => binary("-", ordinality, lit.int(1, types.bigint))',
				replacement: "const placeFromZero = (ordinality: Expr): Expr => ordinality",
				why: "A token's place is its ordinality, from 1, so a list of exactly three tokens holds one at place 3 and is refused by Short list, which admits places 0 to 2."
			},
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original:
					'\t\tcase "split":\n\t\tcase "series":\n\t\t\treturn { unit: { kind: "none" }, imported: undefined }',
				replacement:
					'\t\tcase "series":\n\t\t\treturn { unit: { kind: "none" }, imported: undefined }\n\t\tcase "split":\n\t\t\treturn { unit: { kind: "hidden" }, imported: undefined }',
				why: "A split hides its unit, so every rule whose definition matches it beside the attributes is no unit-local rule, and the probes, which read no token split, refuse the schema: no rule over a text's tokens compiles."
			}
		]
	})

/**
 * Each statement of the judge of the laws over a relation of tokens, its upkeep and its whole rule's, reads the tokens
 * of the documents a transaction founded alone, however many documents stand beside them, with statistics or none, and
 * its work grows with the documents founded, not with their square.
 */
export const aWholeRuleOverATextsTokensReadsTheTokensOfTheUnitsATransactionWroteAlone =
	property.exhaust(finite(tokensLocalityGen), {
		box: "30 to 60 documents written, with no statistics or analyzed",
		needs: {
			stored: Substrate.rolledBack(localityTemplates.stored),
			more: Substrate.rolledBack(localityTemplates.more)
		},
		situations: [
			"measured with no statistics",
			"measured analyzed"
		] satisfies ReadonlyArray<TokensLocalityFeature>,
		check:
			({ stored, more }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const s = yield* stored
					const m = yield* more
					yield* runTokensLocality(
						{ installed: s.value, connection: s.connection },
						{ installed: m.value, connection: m.connection },
						drawn,
						c
					)
				}),
		oracle: {
			kind: "universal",
			name: "bound: each statement of the judge of the laws over a relation of tokens, Idref's upkeep and Idref target's whole statement, reads fewer rows than the documents stored beside the founded one, however many stand beside it, and each node it runs more than once reads fewer rows a run than the documents founded"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: '\t\t? unitStep(restrictedBody(r, "bound", cx), r.unit, cx.region)\n',
				replacement: '\t\t? restrictedBody(r, "bound", cx)\n',
				why: "No rule of a whole rule's violation query matches the region of the documents a transaction wrote, so the judge reads every stored document's attributes and splits every list, and a write of one document reads all of them."
			}
		]
	})
