import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { builder } from "#compiler/core/builder.ts"
import { ruleRefused, unrepresentableKeys, unsupported } from "#compiler/core/errors.ts"
import { captureLoc, childLoc } from "#compiler/core/loc.ts"
import { baseOf } from "#compiler/ir/scalar.ts"
import type { CastTargetsBySql } from "#compiler/scalar/compute/registry.ts"
import { type LexicalTarget, lexicalTargetOf } from "#compiler/scalar/lexical.ts"
import { Pattern } from "#compiler/scalar/regex/pattern.ts"
import { describeDeclared } from "#compiler/schema/relation.ts"
import { textBytesBeside } from "#compiler/schema/representability.ts"
import type {
	Field,
	FieldBase,
	GeneratedField,
	NoDomainForm
} from "#compiler/types/fields/field.ts"

/**
 * The lexical target of a field descriptor's type (lexicalForm(T)), a relation's field read as its declared type
 * (schema/relation.ts describeDeclared), judged as its type judges it: a type whose carrier has no form is refused,
 * UnsupportedOperation (scalar/lexical.ts lexicalTargetOf), as its type refuses its SQL type; a domain over one that
 * has a form is refused, Refused, as its type refuses it (NoDomainForm), since a domain's values are fewer than its
 * base's form names and a cast into it is total only where its predicate is proved.
 */
const lexicalTargetOfType = (type: unknown): LexicalTarget => {
	const loc = captureLoc("lexicalForm", [])
	const scalar = describeDeclared(type, loc).scalar
	const target = lexicalTargetOf(baseOf(scalar))
	if (target === undefined) {
		throw unsupported(
			loc,
			"lexicalForm of a type with a lexical form: int2, int4 or int8, an exact integer, numeric(p, s) with 0 <= s <= p, float8, bool or date"
		)
	}
	if (scalar.domain !== undefined) {
		throw ruleRefused(
			loc,
			"lexicalForm of a type of no domain: a domain's values are fewer than its base's lexical form names"
		)
	}
	return target
}
export { byteaMaxLength } from "#compiler/scalar/values/fault.ts"
export {
	flightMaxBytes,
	maxArrayElements,
	maxArrayHeldBytes,
	messageMaxBytes
} from "#compiler/core/wire.ts"
export { maxStringLength } from "#compiler/core/canonical.ts"
export { nfcTextMaxBytes, regexTextMaxBytes, utf8ByteaMaxBytes } from "#compiler/core/errors.ts"
export { type JoinedHost, type RegexText, str } from "#compiler/text/field.ts"

/** The SQL types a text parses into, those with a lexical form (scalar/lexical.ts): the engine's parses. */
type ParseSql = CastTargetsBySql["text"]

/**
 * Each field's lexical form (lexicalForm), by the field, made where lexicalForm first reads it: a form is its field's
 * type's alone, and its admission builds and minimizes its pattern's automaton (Pattern.ofForm), so a schema that
 * guards parses of one field in many places admits its form once (pantry's Qti schema: lexicalForm(int8) four times
 * and lexicalForm(int4) twice, 38 ms of its load's CPU in six admissions of two forms).
 */
const lexicalForms = new WeakMap<Field<unknown, ParseSql, unknown>, Pattern>()

/**
 * lexicalForm(T): the Pattern of T's lexical form, XML Schema's lexical space of T's datatype cut to the values T holds
 * exactly, within the form's byte bound where it has one (scalar/lexical.ts formBytes): a Pattern for Text.matches to
 * guard a parse with, and for `str.matches` to type a lexical field by, `str.matches(lexicalForm(T))`, a text of whose
 * language, or of a language inside it, casts into T total (Type.cast), so
 * `generated(T, Type.cast(row.lexical, T))` is a NOT NULL generated column of the value the text names. A relation's
 * field's form is its declared type's: a drawn natural's is an int8's; a domain has none. A field's form is admitted
 * once, where lexicalForm first reads the field (lexicalForms), and read after.
 */
export const lexicalForm = builder(
	"lexicalForm",
	[1, 1],
	<T extends Field<unknown, ParseSql, unknown>>(type: T & NoDomainForm<T>): Pattern => {
		const target = lexicalTargetOfType(type)
		return lexicalForms.getOrInsertComputed(type, () => Pattern.ofForm(target))
	}
)

export type { Pattern } from "#compiler/scalar/regex/pattern.ts"
export type { RegexFlagsValidate, RegexInfer, RegexValidate } from "#compiler/types/fields/regex.ts"
export type { RegexFlags } from "@bjornpagen/grizzle-text/regex/parse"

/**
 * float8Text: the Pattern of every decimal text of a double, Text.parseFloat8's operand, under flags "u": a mantissa
 * `[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)` of any digits with an optional exponent `[eE][+-]?[0-9]+` of any digits, or `INF`,
 * `-INF` or `NaN`, XML Schema 1.0's xs:double lexical space, which has no `+INF`. A text of its language, or of a
 * language inside it, parses into a double total.
 */
export const float8Text: Pattern = Pattern.ofForm({ kind: "float8Text" })

/**
 * numericText: the Pattern of every decimal text, Text.parseNumeric's operand, under flags "u":
 * `[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)` of any digits, the grammar of XML Schema 1.1's xs:decimal lexical space, within
 * 16,384 UTF-8 bytes, every member of which names a value plain numeric holds: a text of its language, or of a language
 * inside it, parses into numeric total, to its exact value, so `Text.matches(x, numericText)` guards the parse and
 * `str.matches(numericText)` is a field it reads total.
 */
export const numericText: Pattern = Pattern.ofForm({ kind: "numericText" })

/**
 * base64Text: the Pattern of every canonical padded base64 text (RFC 4648 section 4), Bytes.fromBase64's operand, under
 * flags "u": whole groups of four of `[A-Za-z0-9+/]`, then a group of two and `==` or of three and `=` whose pad bits are
 * zero, so each bytes value has one text. ASCII alone, so every member is in NFC. A text of its language decodes into its
 * bytes total, `decode(x, 'base64')`, so `str.matches(base64Text)` is a parameter's type Bytes.fromBase64 reads, and
 * `Text.matches(x, base64Text)` guards the decode of any text.
 */
export const base64Text: Pattern = Pattern.ofForm({ kind: "base64Text" })

/**
 * keyTextBytes(fields): the most UTF-8 bytes a text can hold as itself beside `fields` in every index grizzle plans over
 * them and the text, whatever their order and whichever of them is a hidden column that may hold NULL (a key over a longer
 * one is refused, UnrepresentableKey; grizzle holds no key column by a digest of its own, docs/limits.md "Keys and indexes"):
 * PostgreSQL's limit on one B-tree entry (BTMaxItemSize) less its header, its null bitmap and what the fields take at
 * their longest, each at its worst alignment padding; and, where a range is among `fields`, the least of that and the
 * room its GiST entry leaves, which holds the text twice within a quarter of a GiST page (schema/representability.ts
 * textBytesBeside, gistMaxItemSize). `fields` are every other column of the index: a key's other fields, declared or over a
 * selection; for a family axis that carries the text, its group fields, its natural index, its natural successor, the
 * other values it carries and a tree's `end`. A text field bounded so, `str.bytes(keyTextBytes(fields))`, or a pattern's
 * text within it, `str.and(str.bytes(keyTextBytes(fields)), str.regex(...))`, sits in any of them. A field of a relation is read as its declared type
 * (schema/relation.ts describeDeclared), a drawn index or a generated field among them. It throws CompileError
 * (UnrepresentableKey) naming every fault at once: more fields than an index holds beside a text, and each field of no
 * byte bound, such as an unbounded text; or, where neither is, fields that leave a text no byte.
 */
export const keyTextBytes = builder(
	"keyTextBytes",
	[1, 1],
	(fields: ReadonlyArray<FieldBase | GeneratedField<FieldBase>>): number => {
		const loc = captureLoc("keyTextBytes", [])
		const key = fields.map((_, i) => `fields[${i}]`)
		const room = textBytesBeside(
			fields.map((field, i) => ({
				field: `fields[${i}]`,
				desc: describeDeclared(field, childLoc(loc, i)).desc
			}))
		)
		if (!room.ok) {
			throw unrepresentableKeys(
				mapNonEmpty(room.error, (fault) => ({ kind: "textBeside", at: loc, key, fault }))
			)
		}
		return room.value
	}
)
