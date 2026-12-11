/**
 * A text's equation with a concatenation of any number of parts (scalar/compute/typing.ts concatEquation) on
 * PostgreSQL 19, decided as an equality of the text with the parts built in order under their bytes' guard,
 * `octet_length(t) = Σ octet_length(pi) AND t = CASE WHEN Σ octet_length(pi) > byteaMaxLength THEN '' ELSE p1 || … ||
 * pn END`.
 *
 * - **expressions**: equations of two to five parts drawn as concatenation trees of any bracketing, over text columns,
 *   bounded or not, and bare literals, the whole a column or a literal on either side, `=` or `<>`
 *   (test/support/unit/compute/concat-equation.fixtures.ts), each lowered as a query and as a check lowers it and run over a
 *   batch of rows in one statement: texts of one-, two- and four-byte characters, empty ones and NULL. PostgreSQL's
 *   value is the host's and the equation's plain meaning, three-valued, and the reference evaluator's where no operand
 *   is NULL.
 * - **pantry's reference split**: a check over the join of each reference with its attribute's lexical form,
 *   `lexical = lead || target || params || trail`, which the rule judge decides in its query, and the same split as a
 *   row check, which PostgreSQL decides as a CHECK (concat-equation.fixtures.ts). One transaction writes a package's
 *   references and inline references; the CHECK refuses exactly the inline references whose lexical form is not their
 *   parts in order, and the judge exactly the packages with such a reference, each naming its law.
 *
 * - **terms**: a concatenation as a term (scalar/compute/typing.ts concat), a tree of two to five parts of any
 *   bracketing over text columns whose types bound their bytes and bare literals, which a query holds, lowered as a
 *   query and as a check lowers it and run over a batch of rows in one statement: PostgreSQL's text is the parts' texts
 *   joined in order, characters beyond the BMP among them, NULL at a NULL operand, as the host evaluates it. Joined, a
 *   derived relation of the reference split, builds the four parts joined in its head, and its law compares them with
 *   the lexical form in the judge's query.
 *
 * Oracle: the equation's plain meaning, the whole against the parts' texts joined in order, NULL at a NULL operand; a
 * term's, its parts' texts joined in order.
 */

import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type EquationCaseFeature,
	equationCases,
	runEquation,
	runTerm,
	runWritten,
	splitTemplate,
	writtenGen
} from "#test/pg/compute/concat-equation.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import {
	narrowTermGen,
	type TermFeature
} from "#test/support/unit/compute/concat-equation.fixtures.ts"

/**
 * An equation of a text with a concatenation of any number of parts, lowered as a query and as a check lowers it, is on
 * PostgreSQL the whole against the parts in order, NULL at a NULL operand, as the host evaluates it.
 *
 * Its budget, derived:
 *
 * @limitKind derived
 * @derivation runs 1, as it ran before: the rotating stream explores for what no situation names, and no claim rests on
 *   it
 */
export const anEquationWithAConcatenationOfAnyNumberOfPartsIsOnPostgreSQLTheWholeAgainstThePartsInOrderInAQueryAndACheck =
	property.explore(equationCases, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		check:
			({ tx }, k: Case<EquationCaseFeature>) =>
			(c) =>
				Effect.flatMap(tx, ({ session }) => runEquation(session, c, k)),
		oracle: {
			kind: "specification",
			name: "the equation's plain meaning, the whole against the parts' texts joined in order, NULL at a NULL operand"
		},
		budget: { floor: 1 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original:
					'\tif (desc.kind !== "compute" || desc.fn !== "concat") {\n\t\treturn [{ desc, at, concat, stands }]',
				replacement:
					'\tif (desc.kind !== "compute" || desc.fn !== "concat" || at === at) {\n\t\treturn [{ desc, at, concat, stands }]',
				why: "Flattening is capped at two parts: a concatenation nested in an equation's side is one part, typed as a term, which a query refuses over a part no type bounds, so no query compiles such an equation of three parts or more."
			},
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original: '\t\t\t[bytes, this.literal(byteaMaxLength, plainType("int4"), here)],',
				replacement: '\t\t\t[bytes, this.literal(0, plainType("int4"), here)],',
				why: "The guard's bound is zero bytes, so PostgreSQL compares every whole of non-empty parts with the empty text, and refuses one that is the parts in order."
			}
		]
	})

/**
 * pantry's reference split, a check over the join of each reference with its attribute's lexical form and a row check,
 * each the lexical form against its four parts in order, refuses exactly the references whose lexical form is not them.
 *
 * Its budget, derived:
 *
 * @limitKind derived
 * @derivation runs 1, as it ran before: the rotating stream explores for what no situation names, and no claim rests on
 *   it
 */
export const aReferenceSplitOverAJoinAndARowCheckRefuseExactlyTheReferencesWhoseLexicalFormIsNotTheirFourPartsInOrder =
	property.explore(writtenGen, {
		needs: { substrate: Substrate.rolledBack(splitTemplate) },
		check:
			({ substrate }, c) =>
			(written) =>
				Effect.gen(function* () {
					const { connection, value } = yield* substrate
					yield* runWritten(value, connection, written, c)
				}),
		oracle: {
			kind: "specification",
			name: "a reference split as its lexical form is exactly where that form is its lead, target, params and trail joined in order: the judge and the CHECK refuse exactly the others, each naming its law"
		},
		budget: { floor: 1 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original:
					'\t\t\t\t\tthis.overload("concat", [a.actual, b.actual], here),\n\t\t\t\t\t[a, b],',
				replacement:
					'\t\t\t\t\tthis.overload("concat", [b.actual, a.actual], here),\n\t\t\t\t\t[b, a],',
				why: "An equation builds its concatenation's parts in reverse: the judge, comparing a lexical form with its reference's parts over the join, or with Joined's head, which the judge reads as the parts it joins, refuses a package whose every reference is split as its lexical form is."
			}
		]
	})

/**
 * A concatenation as a term, over parts whose types bound its bytes, lowered as a query and as a check lowers it, is on
 * PostgreSQL its parts' texts joined in order, NULL at a NULL operand, as the host evaluates it.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aConcatenationTermIsOnPostgreSQLItsPartsJoinedInOrderInAQueryAndACheck =
	property.explore(narrowTermGen, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: [
			"held by a query",
			"a concatenation nested in a concatenation",
			"a literal part",
			"a NULL operand",
			"a character beyond the Basic Multilingual Plane",
			"an empty part"
		] satisfies ReadonlyArray<TermFeature>,
		check:
			({ tx }, k: Case<TermFeature>) =>
			(c) =>
				Effect.flatMap(tx, ({ session }) => runTerm(session, c, k)),
		oracle: {
			kind: "specification",
			name: "a concatenation's plain meaning, its parts' texts joined in order, NULL at a NULL operand"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/compute/typing.ts",
				original:
					"\t\tconst node = this.native(op, [a, b], wildcardText, undefined, at, spelling.concat)\n",
				replacement:
					"\t\tconst node = this.native(op, [b, a], wildcardText, undefined, at, spelling.concat)\n",
				why: "A concatenation term builds its operands in reverse, so PostgreSQL's text is its parts out of order wherever two differ."
			}
		]
	})
