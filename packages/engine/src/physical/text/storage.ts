import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { nfcTextMaxBytes } from "#compiler/core/errors.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { ConstraintName, StoredRelationName } from "#compiler/core/ids.ts"
import { nfcSensitiveClass } from "#compiler/core/text.ts"
import { generationOf, type TheoryTable } from "#compiler/ir/law.ts"
import { type PhysicalNames, variantAttributes } from "#compiler/ir/physical.ts"
import { baseOf, checksNfc, type ScalarType } from "#compiler/ir/scalar.ts"
import type { ValueCheck, ValueCheckContext } from "#compiler/physical/ddl/value-check.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { and, binary, call, eq, lit, not, or, types } from "#compiler/sql/build.ts"
import { printExpr } from "#compiler/sql/print.ts"

/**
 * Whether a stored column of `type` is held to NFC: a text checked for NFC (ir/scalar.ts checksNfc), or a variant one of
 * whose arms holds such a text, at any depth of variants. The one decision the column's NFC CHECK (`nfcText`) and the
 * served list of NFC CHECKs (`nfcChecksOf`) both read.
 */
const storesNfc = (type: ScalarType): boolean => {
	const base = baseOf(type)
	return (
		checksNfc(type) ||
		(base.carrier === "variant" &&
			base.variant.arms.some((arm) => arm.fields.some((f) => storesNfc(f.type))))
	)
}

/**
 * One stored text's NFC test, in two parts. The guard, `octet_length(value) = char_length(value)`, holds of a text of
 * ASCII alone, whose bytes are its characters, and is in NFC; it holds no literal, so it stands inline in the CHECK
 * (physical/ddl/row-functions.ts rowExpression), and an ASCII text, a key, a path or most markup, pays its count of
 * characters alone and calls nothing. The body, `NOT value ~ '[^\x01-\u02ff]' OR is_normalized(value, 'NFC')`, decides
 * any text: one of code points below U+0300 alone, ASCII with Latin-1 letters or U+00A0 among them, by one match of the
 * code points at or past U+0300 (core/text.ts nfcSensitiveClass), any other by PostgreSQL's normalization test; its
 * literals make it the CHECK's row function, called only where the guard fails, so no writing statement plans them. A
 * text longer than core/errors.ts nfcTextMaxBytes, which is_normalized cannot check, is decided by the guard's ASCII
 * test alone in the body, a CASE ahead of the match and the normalization test (PostgreSQL defines no order of an
 * OR's operands), so the body holds wherever the guard does, a variant's arms among them: one past ASCII PostgreSQL
 * computes is refused as in no NFC, where the host refuses its own before any SQL (core/text.ts validateText).
 * PostgreSQL 19's is_normalized decodes every code point and looks each up in its quick check's tables, about 34 ms a
 * MB of any text on this machine, where the count reads about 1.6 ms a MB and the match about 3.1 ms
 * (test/pg/fields/nfc-cost.test.ts holds each cost).
 */
interface NfcTest {
	readonly guard: Expr
	readonly body: Expr
}

/** A text's own NFC test (`NfcTest`) at `value`. */
const textTest = (value: Expr): NfcTest => ({
	guard: asciiTest(value),
	body: {
		kind: "case",
		whens: [
			{
				when: binary(">", call("octet_length", [value]), lit.int(nfcTextMaxBytes, types.integer)),
				result: asciiTest(value)
			}
		],
		else: or([
			not(binary("~", value, lit.text(nfcSensitiveClass, types.text))),
			call("is_normalized", [value, lit.text("NFC", types.text)])
		])
	}
})

/** The ASCII test of `value`, its bytes its characters: an NFC test's guard. */
const asciiTest = (value: Expr): Expr =>
	eq(call("octet_length", [value]), call("char_length", [value]))

/**
 * Whether `e` is the guard of a stored text's NFC check as `nfcText` states it: the ASCII test of one value, octet_length
 * of it equal to char_length of it; a variant arm's, coalesced to true; or a conjunction of them. The CHECK's row
 * function holds the rest of the check and is called only where the guard fails (physical/ddl/row-functions.ts
 * rowExpression): a guard is recognized where it is built, and nowhere else.
 */
export const isNfcGuard = (e: Expr): boolean => {
	if (e.kind === "and") {
		return e.args.every(isNfcGuard)
	}
	if (e.kind === "coalesce") {
		const [test, fallback, ...more] = e.args
		return (
			more.length === 0 &&
			isNfcGuard(test) &&
			fallback?.kind === "literal" &&
			fallback.value.kind === "bool" &&
			fallback.value.value
		)
	}
	return (
		e.kind === "binary" &&
		e.op === "=" &&
		e.left.kind === "call" &&
		e.right.kind === "call" &&
		e.left.fn.kind === "builtin" &&
		e.right.fn.kind === "builtin" &&
		e.left.fn.name === "octet_length" &&
		e.right.fn.name === "char_length" &&
		e.left.args.length === 1 &&
		e.right.args.length === 1 &&
		printExpr(defined(e.left.args[0], "octet_length's value")) ===
			printExpr(defined(e.right.args[0], "char_length's value"))
	)
}

/** A test of a variant arm's attribute, true where the attribute is absent, NULL as every other arm's attributes are. */
const coalescedTrue = (e: Expr): Expr => ({ kind: "coalesce", args: [e, lit.bool(true)] })

/**
 * The NFC tests of a stored value of `type` at `value`: the value's own where its type is checked for NFC; for a
 * variant, each arm field's that holds one, at its attribute (ir/physical.ts variantAttributes), each part true where
 * the attribute is absent; none for any other type.
 */
const nfcTerms = (names: PhysicalNames, type: ScalarType, value: Expr): ReadonlyArray<NfcTest> => {
	if (checksNfc(type)) {
		return [textTest(value)]
	}
	const base = baseOf(type)
	return base.carrier === "variant"
		? variantAttributes(base.variant, names.codes).flatMap((arm) =>
				arm.fields.flatMap((f) =>
					nfcTerms(names, f.field.type, {
						kind: "attribute",
						record: value,
						attribute: f.attribute
					}).map((t): NfcTest => ({ guard: coalescedTrue(t.guard), body: coalescedTrue(t.body) }))
				)
			)
		: []
}

/**
 * A text's NFC check, a storage form of a stored column alone (physical/ddl/column-checks.ts columnForms).
 *
 * A text is stored in Unicode Normalization Form C, refused otherwise, never normalized (CONTRIBUTING "Settled
 * decisions (do not reopen)", "Text is NFC"). Every stored column that holds a text whose language the text analysis
 * did not prove in NFC (`storesNfc`), plain, bounded, refined or a domain's, computed ones among them, or a variant one
 * of whose arms holds one, carries the named CHECK:
 *
 *     CONSTRAINT "__document_nfc_title_<digest>"
 *       CHECK (("pg_catalog"."octet_length"("title") = "pg_catalog"."char_length"("title")
 *         OR "<schema>"."__row_<digest>"("title")) IS TRUE)
 *
 * its guard inline and its body the row function's (`NfcTest`); a variant column's over each such arm field's
 * attribute, every arm's guard together inline, then every arm's body in one row function, each part coalesced to
 * true, the attribute NULL where the value is of another arm. A column whose language is proved in NFC, its members'
 * alphabet below U+0300 or a finite language of NFC members, carries none, and so does a generated one: its generation
 * is proved in NFC where it is admitted (check/nfc.ts generatedNfcRule, which refuses any other), so the check would
 * emit nothing PostgreSQL could ever refuse (generationProves). The check sits on the column, never on a
 * domain, a variant's among them: a domain's CHECK runs wherever a value is cast to it, every read's parameter among
 * them, and a text is held to NFC where it is stored alone. The codec's host boundary refuses a text in no NFC
 * (core/text.ts validateText), the host refuses a computed one it stores (runtime/write/fill.ts storedComputed), and a
 * violation of the check by a text PostgreSQL computes is refused as the same textNotNfc at the field (`nfcChecksOf`).
 * Its name is the naming door's hashed nfcCheck.
 */
export const nfcText = (type: ScalarType, cx: ValueCheckContext): ReadonlyArray<ValueCheck> =>
	storesNfc(type)
		? [
				{
					generationProves: true,
					named: identity.nfcCheck,
					predicate: (value: Expr): Expr => {
						const [first, ...rest] = nfcTerms(cx.names, type, value)
						return first === undefined
							? defect(`an NFC test of a column whose type holds a text checked for NFC`)
							: or([
									and([first.guard, ...rest.map((t) => t.guard)]),
									and([first.body, ...rest.map((t) => t.body)])
								])
					},
					reason: {
						kind: "type",
						of: (relation: string, field: string): string =>
							`Unicode Normalization Form C of ${relation}.${field}`
					}
				}
			]
		: []

/**
 * A stored column's NFC CHECK as a refusal of it names its value: the constraint's installed name, the naming door's
 * nfcCheck, and the stored field it holds, its relation's declared name and its own.
 */
export interface NfcCheck {
	readonly name: ConstraintName
	readonly relation: StoredRelationName
	readonly field: string
}

/**
 * The NFC CHECK of each stored column of `relations` that carries one (nfcText): each field of a stored relation whose
 * type holds a text checked for NFC (`storesNfc`), the one decision its CHECK is emitted by
 * (physical/ddl/column-checks.ts storedChecks), but a generated one, whose generation is proved in NFC
 * (generationProves), in the relations' then their fields' order. A violation of one is the
 * value's refusal, textNotNfc at its field (adapter witness/classify.ts), whichever statement stored it.
 */
export const nfcChecksOf = (relations: ReadonlyArray<TheoryTable>): ReadonlyArray<NfcCheck> =>
	relations.flatMap((r) =>
		r.kind === "relation"
			? r.fields.flatMap((f) =>
					storesNfc(f.type) && generationOf(f) === undefined
						? [
								{
									name: identifierOf(identity.nfcCheck(r.name, f.name)),
									relation: r.name,
									field: f.name
								}
							]
						: []
				)
			: []
	)
