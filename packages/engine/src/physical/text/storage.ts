import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { ConstraintName, StoredRelationName } from "#compiler/core/ids.ts"
import { generationOf, type TheoryTable } from "#compiler/ir/law.ts"
import { type PhysicalNames, variantAttributes } from "#compiler/ir/physical.ts"
import { baseOf, checksNfc, type ScalarType } from "#compiler/ir/scalar.ts"
import type { ValueCheck, ValueCheckContext } from "#compiler/physical/ddl/value-check.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { and, call, eq, lit, or, types } from "#compiler/sql/build.ts"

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
 * `octet_length(value) = char_length(value) OR is_normalized(value, 'NFC')`: a text of ASCII alone, whose bytes are its
 * characters, is in NFC, decided by a count of its bytes; any other by PostgreSQL's normalization test. PostgreSQL 19's
 * is_normalized reads every code point through its quick check's tables, about 37 µs a KB of ASCII on this machine,
 * where the count reads about 0.3 µs a KB: so an ASCII text, a key, a path or most markup, pays the count alone.
 */
const normalized = (value: Expr): Expr =>
	or([
		eq(call("octet_length", [value]), call("char_length", [value])),
		call("is_normalized", [value, lit.text("NFC", types.text)])
	])

/**
 * The NFC tests of a stored value of `type` at `value`: the value's own where its type is checked for NFC; for a
 * variant, each arm field's that holds one, at its attribute (ir/physical.ts variantAttributes), true where the
 * attribute is absent, NULL as every other arm's attributes are; none for any other type.
 */
const nfcTerms = (names: PhysicalNames, type: ScalarType, value: Expr): ReadonlyArray<Expr> => {
	if (checksNfc(type)) {
		return [normalized(value)]
	}
	const base = baseOf(type)
	return base.carrier === "variant"
		? variantAttributes(base.variant, names.codes).flatMap((arm) =>
				arm.fields.flatMap((f) =>
					nfcTerms(names, f.field.type, {
						kind: "attribute",
						record: value,
						attribute: f.attribute
					}).map((term): Expr => ({ kind: "coalesce", args: [term, lit.bool(true)] }))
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
 *         OR "pg_catalog"."is_normalized"("title", 'NFC'::"pg_catalog"."text")) IS TRUE)
 *
 * a variant column's over each such arm field's attribute, coalesced to true, the attribute NULL where the value is of
 * another arm. A column whose language is proved in NFC, its members'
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
							: and([first, ...rest])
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
