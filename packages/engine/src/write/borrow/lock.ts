/**
 * A borrow's lock (docs/schema.md "Units"): one PostgreSQL advisory lock, transaction-scoped, of the int8 its
 * installation's root, its unit's name and its key's values name, `lockId`, the one spelling every lock grizzle takes
 * reads: a call's borrow statement (write/borrow/statement.ts), a judge's borrows at COMMIT, and a series' lock, a unit
 * of no key; or, a kind's own lock, of the two keys `kindLockKey` names.
 *
 * Its id is its kind's class field above a digest field (core/certificate.ts classPrefix): the class the installation's history gives the
 * kind (core/certificate.ts LockClasses), append-only, so the id of a lock is stable across every migration whatever
 * kinds are added, dropped or reordered, and below it the key bit, bit 47, then the first 47 bits of the SHA-256 of the
 * canonical text of the installation's root schema, the unit's name and its key's images. The kind's own id is the class
 * field alone (`kindOfId`), every bit below it 0, so it is the least id of its class, which no key's id is. The class is
 * a name, never an order: a call takes its locks ordered by their kinds' ranks (core/certificate.ts LockOrder `ranked`),
 * then their ids (write/borrow/statement.ts). The text is each part in turn, its length in characters, a colon and the
 * part, so no two lists of parts spell one text.
 *
 * Advisory locks are the database's, and a database may hold several installations, each numbering its classes from 0,
 * so neither lock is named by its id alone where another installation's could meet it. A key's lock is the id's, the
 * one-key form, whose digest reads the root: two installations' key locks meet only where 47 bits of two digests do,
 * the coarser lock any two keys of one kind may share, never a wrong one. A kind's own lock, which a bulk call takes
 * exclusive over every key of its kind, is the two-key form keyed by the oid of the root's ledger head and the kind's
 * class (`kindLockKey`): PostgreSQL holds one relation of an oid in a database, so no two installations' kind locks are
 * one, and no key's, of the one-key form, nor a count hold's, keyed by pg_class's own oid (write/borrow/counts.ts), is
 * any of them.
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
 * equality, a float's sign apart (ir/scalar.ts VariantType). Nothing is stored: two keys of one kind whose ids meet share one
 * lock, which makes their writers wait on each other and changes no outcome; two kinds' ids never meet.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { classBits, keyDigestBits, lockDigestBits } from "#compiler/core/certificate.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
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
	return {
		kind: "simpleCase",
		operand: tag,
		whens: [first, ...rest],
		else: lit.text("", types.text)
	}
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
 * The class of the lock id `id` (core/certificate.ts LockClasses), its class field as a non-negative integer:
 * `(id >> 48) & 65535`, which int8's arithmetic shift and the mask give alike whatever its sign.
 */
export const classOfId = (id: Expr): Expr =>
	binary(
		"&",
		binary(">>", id, lit.int(lockDigestBits, types.integer)),
		lit.int(2n ** BigInt(classBits) - 1n, types.bigint)
	)

/**
 * The own id of the kind of the lock id `id`, its class field alone, every bit below it 0: `id & -(2^48)`, which keeps
 * the class field whatever its sign, and which names the kind's own lock (`kindLockKey`). A call that borrows a kind's keys past its budget takes this lock exclusive in
 * their place, and one that borrows them within it takes this lock shared before them (write/borrow/statement.ts).
 */
export const kindOfId = (id: Expr): Expr => binary("&", id, lit.int(kindMask, types.bigint))

/** The mask that keeps a lock id's class field alone, `-(2^48)`: its kind's own lock (`kindOfId`, `kindLockOf`). */
const kindMask = -(2n ** BigInt(lockDigestBits))

/**
 * The lock of the kind of the lock id or key prefix `id` (core/certificate.ts keyPrefix), as the int8 a statement
 * states it, `kindOfId`'s value: what a load apply takes whole (write/borrow/apply.ts).
 */
export const kindLockOf = (id: bigint): bigint => BigInt.asIntN(64, id & kindMask)

/**
 * The two keys of the lock of the kind of the lock id `id`, an id of its kind's own (`kindOfId`), in the installation
 * whose root is `root`: the oid of the root's ledger head, which every Db's snapshot guard reads, so it stands wherever a
 * call borrows, as an integer, and the kind's class (`classOfId`), the two-key form's (see the module's header).
 */
export const kindLockKey = (id: Expr, root: string): readonly [Expr, Expr] => [
	cast(
		{ kind: "regclass", relation: { schema: root, name: identifierOf(identity.ledgerHead()) } },
		types.integer
	),
	cast(classOfId(id), types.integer)
]

/**
 * The lock id of unit `unit` at the key `keys`, its fields' values in the unit's key order, in the installation whose
 * root is `root`, under the class field `prefix`, its kind's key prefix (core/certificate.ts keyPrefix: the class field with the key bit, 2^47, set), which its
 * statement binds or writes: `prefix | (('x' || encode(substring(sha256(convert_to(<text>, 'UTF8')) from 1 for 8),
 * 'hex'))::bit(64)::int8 & 140737488355327)`, the digest's low 47 bits under it (see the module's header). A series' lock is its relation's name with no key.
 */
export const lockId = (
	prefix: Expr,
	root: string,
	unit: string,
	keys: ReadonlyArray<LockKey>
): Expr => {
	const named = `${root.length}:${root}${unit.length}:${unit}`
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
	return binary(
		"|",
		prefix,
		binary("&", bits, lit.int(2n ** BigInt(keyDigestBits) - 1n, types.bigint))
	)
}
