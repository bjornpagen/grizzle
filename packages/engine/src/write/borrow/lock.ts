/**
 * A borrow's lock (docs/schema.md "Units"): one PostgreSQL advisory lock, transaction-scoped, of the int8 its
 * unit's name and its key's values name, `lockId`, the one spelling every lock grizzle takes reads: a call's borrow
 * statement (write/borrow/statement.ts), a judge's borrows at COMMIT, and a series' lock, a unit of no key.
 *
 * Its id is its kind's rank field above a digest field (`rankPrefix`): the field's width the bits that number the
 * installation's lock kinds (certification's, core/certificate.ts LockOrder), however many there are, and the first
 * bits of the SHA-256 of the canonical text of the unit's name and its key's images below it, so a call that takes its
 * locks in id order takes every kind of a lower rank first, whatever the keys. The text is each part in turn, its
 * length in characters, a colon and the part, so no two lists of parts spell one text.
 *
 * A key value's image (`lockKey`) is a text under equality's own reading of it that reads no session setting, so two
 * equal values give one id in every session, a served one or one a direct writer configured as it likes (a judge's
 * capture computes its ids in the writing session, physical/ddl/rules.ts): an integer's, a boolean's, a uuid's, a
 * text's, a closed id's, a set's, an integer range's, a network address's, a vector's and a search document's output
 * text, which no setting moves; a numeric's without the trailing zeros its scale keeps (1.0 and 1.00 are one value), a
 * display scale the text reads (scalar/compute/registry.ts OperandReading), an exact carrier's alike; a float's identity
 * image (lower/conservative/expr/ops.ts floatImage) of its canonical form (canonicalForm, -0 written 0), every NaN one,
 * where its text would read extra_float_digits; a date's, a date range's and a money's send function's bytes in hex,
 * where their texts read DateStyle and lc_monetary; a bytea's and a digest's bytes in hex, where its text reads
 * bytea_output; and a variant's tag, then its arm's fields' images in declared order, each under the variant's own
 * equality, a float's sign apart (ir/scalar.ts VariantType). Nothing is stored: two units whose ids meet share one
 * lock, which makes their writers wait on each other and changes no outcome, and ids stay totally ordered.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import type { Codebook } from "#compiler/ir/codes.ts"
import { variantAttributes, variantTagAttribute } from "#compiler/ir/physical.ts"
import { baseOf, type PlainType, type ScalarType } from "#compiler/ir/scalar.ts"
import { canonicalForm, floatImage } from "#compiler/lower/conservative/expr/ops.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { binary, call, cast, lit, types } from "#compiler/sql/build.ts"

/** A key value a lock is taken at, as its image under equality (`lockKey`), the one text `lockId` digests of it. */
export interface LockKey {
	readonly image: Expr
}

/** A part of a lock's canonical text, its length first: `<length>:<part>`. */
const lengthPrefixed = (part: Expr): Expr =>
	binary(
		"||",
		binary("||", cast(call("char_length", [part]), types.text), lit.text(":", types.text)),
		part
	)

/** A bytea's bytes in hex. */
const hex = (x: Expr): Expr => call("encode", [x, lit.text("hex", types.text)])

/** `x` as text. */
const text = (x: Expr): Expr => cast(x, types.text)

/** The bytes the send function `send` writes of `x`, in hex. */
const sent = (send: "date_send" | "cash_send" | "range_send", x: Expr): Expr => hex(call(send, [x]))

/** A float's identity image as text, -0 apart from 0 and every NaN one (floatImage). */
const floatBits = (x: Expr, carrier: "float4" | "float8"): Expr => text(floatImage(x, carrier))

/** A float's image: the canonical form's at a key, the identity image within a variant (see the module's header). */
type FloatImage = (x: Expr, carrier: "float4" | "float8") => Expr

/**
 * A variant's image: its tag, then its arm's fields' images in declared order, each under the variant's equality, a
 * float's identity image; the empty text at a tag no arm holds, which no value of the variant's domain has.
 */
const variantImage = (
	x: Expr,
	t: Extract<PlainType, { readonly carrier: "variant" }>,
	codes: Codebook
): Expr => {
	const tag: Expr = { kind: "attribute", record: x, attribute: variantTagAttribute }
	const [first, ...rest] = variantAttributes(t.variant, codes).map((arm) => ({
		when: lit.int(arm.code, types.smallint),
		result: arm.fields.reduce<Expr>(
			(acc, f) =>
				binary(
					"||",
					acc,
					lengthPrefixed(
						imageOf(
							{ kind: "attribute", record: x, attribute: f.attribute },
							f.field.type,
							codes,
							floatBits
						)
					)
				),
			lengthPrefixed(text(tag))
		)
	}))
	if (first === undefined) {
		return defect("a variant holds at least one arm")
	}
	return { kind: "case", operand: tag, whens: [first, ...rest], else: lit.text("", types.text) }
}

/** A value's image under its type's equality, by its base's carrier (see the module's header). */
const imageOf = (x: Expr, t: ScalarType, codes: Codebook, float: FloatImage): Expr => {
	const base = baseOf(t)
	switch (base.carrier) {
		case "int2":
		case "int4":
		case "int8":
		case "bool":
		case "uuid":
		case "text":
		case "code":
		case "bits":
		case "range4":
		case "range8":
		case "inet":
		case "cidr":
		case "vector":
		case "tsvector":
			return text(x)
		case "numeric":
		case "exactInteger":
		case "exactMoney":
			return text(call("trim_scale", [x]))
		case "float4":
		case "float8":
			return float(x, base.carrier)
		case "date":
			return sent("date_send", x)
		case "rangeDate":
			return sent("range_send", x)
		case "money":
			return sent("cash_send", x)
		case "bytes":
		case "sha256":
			return hex(x)
		case "variant":
			return variantImage(x, base, codes)
	}
}

/**
 * The lock key of the value `expr` of type `type`, under the installation's codes `codes`, which a variant's arms'
 * attributes are named by: its image under equality (see the module's header), a float's of its canonical form.
 */
export const lockKey = (expr: Expr, type: ScalarType, codes: Codebook): LockKey => ({
	image: imageOf(expr, type, codes, (x, carrier) => floatBits(canonicalForm(x, carrier), carrier))
})

/**
 * The rank field of the lock ids of the kind at place `rank` in an installation's lock order of `kinds` kinds
 * (core/certificate.ts LockOrder), as the int8 every id of the kind is at or above, `(2·rank + 1) << (62 − b)`, `b` the
 * bits that number `kinds` places: the field is b + 1 bits under the sign bit, its last bit set, so the ids' digest
 * field is every bit below that one, `(prefix & −prefix) − 1` (`lockId`). Every prefix of one installation is of one
 * width and they grow with the rank, so every id is non-negative and ordered by rank first, whatever number of kinds the
 * installation holds, and a digest field of 62 − b bits.
 */
export const rankPrefix = (rank: number, kinds: number): bigint => {
	if (!Number.isInteger(rank) || rank < 0 || rank >= kinds) {
		return defect(`a lock kind's rank ${rank} is a place among ${kinds} kinds`)
	}
	const bits = BigInt(32 - Math.clz32(kinds - 1))
	return (2n * BigInt(rank) + 1n) << (62n - bits)
}

/**
 * The lock id of unit `unit` at the key `keys`, its fields' values in the unit's key order, under the rank prefix
 * `prefix` (`rankPrefix`), which its statement binds: `prefix | (('x' || encode(substring(sha256(convert_to(<text>,
 * 'UTF8')) from 1 for 8), 'hex'))::bit(64)::int8 & ((prefix & -prefix) - 1))` (see the module's header). A series' lock
 * is its relation's name with no key.
 */
export const lockId = (prefix: Expr, unit: string, keys: ReadonlyArray<LockKey>): Expr => {
	const named = `${unit.length}:${unit}`
	const canonical = keys.reduce<Expr>(
		(acc, key) => binary("||", acc, lengthPrefixed(key.image)),
		lit.text(named, types.text)
	)
	const digest = call("sha256", [call("convert_to", [canonical, lit.text("UTF8", types.text)])])
	const bytes = call("substring", [digest, lit.int(1, types.integer), lit.int(8, types.integer)])
	const bits = cast(
		cast(
			binary("||", lit.text("x", types.text), call("encode", [bytes, lit.text("hex", types.text)])),
			types.bit(64)
		),
		types.bigint
	)
	const lowest = binary("&", prefix, binary("-", lit.int(0n, types.bigint), prefix))
	const field = binary("-", lowest, lit.int(1n, types.bigint))
	return binary("|", prefix, binary("&", bits, field))
}
