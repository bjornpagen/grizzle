/**
 * A variant's identity image (Variant.digest, ir/expr.ts VariantOp `digest`): the SHA-256 of its arm's handle's digest,
 * then each of its arm's fields' images in declared order, each of one width:
 *
 * | field | image |
 * | --- | --- |
 * | boolean | one byte, 1 or 0, boolsend's |
 * | smallint, integer, bigint | its 2, 4 or 8 bytes, most significant first, int2send's, int4send's and int8send's |
 * | real, double precision | its identity image (registry.ts floatBitsOf) as int8send's 8 bytes: -0 and 0 apart, every NaN one |
 * | text | the SHA-256 of its UTF-8, the library's textDigest |
 * | exact integer: numeric(p, 0), its domains, an exact integer | the SHA-256 of its decimal text, its sign and digits |
 * | any other numeric: numeric(p, s) of a scale above 0, numeric | the SHA-256 of numeric_out of trim_scale(value), NaN's "NaN" |
 * | digest | its 32 bytes |
 * | closed id | the SHA-256 of its handle's UTF-8 |
 * | uuid | its 16 bytes, uuid_send's |
 * | date | its 4 bytes, date_send's: its days from 2000-01-01, most significant first |
 * | inet, cidr | the SHA-256 of its text as network_show writes it, its cast to text, which states every mask |
 * | set over a roster | the SHA-256 of its members' handles' digests, in code point order of the handles |
 * | range | its start's image then its end's, each its endpoint's 4 or 8 bytes, or a date's 4 |
 *
 * A numeric's text is canonical too: numeric_out of trim_scale(value) writes its one form, no trailing fractional zero,
 * whatever scale declares it, so numeric(9, 2)'s 1.50 and numeric's 1.5 image alike (scalar/values/decimal.ts Numeric's
 * text). A set's image reads its members' handles, never their codes, in one order whatever its roster's, and a range
 * is nonempty, bounded and half-open, so its two endpoints are its value. Every field of an arm has an image: an arm
 * holds no type this table leaves out (scalar/registry.ts, which no arm's field of another type passes).
 *
 * An exact integer's decimal text is canonical: a minus sign exactly where it is negative, its digits with no leading
 * zero, 0 alone for zero, whatever precision declares it, so two integers are one image exactly where they are equal
 * and numeric(825, 0) and numeric(30, 0) image one value alike. PostgreSQL writes it as `x::text`, numeric_out at scale
 * 0, IMMUTABLE; the host writes the bigint it holds; and its digest is of one width, whatever its digits.
 *
 * The handle's digest names the arm, and every image after it is of the one width its field's type fixes, so the bytes
 * part into the arm and its fields one way: two values have one image exactly where they are of one arm and each field
 * of it is one value under its image, the equality of a bag's members (a QTI multiple's): two texts one where their
 * UTF-8 is, two floats where their bits are, -0 apart from 0 and every NaN one, where the variant's own equality, a
 * record's, holds -0 equal to 0. The image reads handles, never codes, so the host computes it with no installation's
 * codes, and a generated field of it (docs/limits.md "Keys and indexes") is a key whatever text an arm holds: a value's image is
 * 32 bytes, which no text's length bounds.
 *
 * PostgreSQL computes it as `sha256(CASE (x)."tag" WHEN <code> THEN '\x<the handle's digest>'::bytea || <each field's
 * image> … END)` (lower/conservative/expr/variant.ts), every function IMMUTABLE, so the image stands in a generated
 * column, a check and a query; the host computes the same bytes (variantImage), a generated field's fill and a
 * caller's digest of a value it holds (domain/digest.ts variantDigestOf, the domain entry's digestOf).
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { compareCodePoints } from "@bjornpagen/grizzle-text/text"
import { type CalendarDate, dayNumber } from "#compiler/ir/date.ts"
import { baseOf, type ScalarType, type VariantInfo } from "#compiler/ir/scalar.ts"
import { floatBits } from "#compiler/scalar/compute/float.ts"
import { hostOf, type VariantValue } from "#compiler/scalar/values/identity.ts"
import { netShow } from "#compiler/scalar/values/net.ts"
import type { RangeValue } from "#compiler/scalar/values/range.ts"
import { Sha256 } from "#compiler/scalar/values/sha256.ts"

/** How a field of an arm is imaged (the module's table), by its base carrier. */
export type DigestPart =
	| "bool"
	| "int2"
	| "int4"
	| "int8"
	| "float4"
	| "float8"
	| "integer"
	| "decimal"
	| "text"
	| "sha256"
	| "code"
	| "uuid"
	| "date"
	| "inet"
	| "cidr"
	| "bits"
	| "range4"
	| "range8"
	| "rangeDate"

/**
 * Whether a part's image in PostgreSQL calls the library's textDigest (lower/conservative/expr/variant.ts), a text's, an
 * exact integer's, a numeric's and a network's, so an installation whose digest holds one installs it (physical/ddl/library.ts); every
 * other part's is a builtin's.
 */
export const imageReadsTextDigest: { readonly [P in DigestPart]: boolean } = {
	bool: false,
	int2: false,
	int4: false,
	int8: false,
	float4: false,
	float8: false,
	integer: true,
	decimal: true,
	text: true,
	sha256: false,
	code: false,
	uuid: false,
	date: false,
	inet: true,
	cidr: true,
	bits: false,
	range4: false,
	range8: false,
	rangeDate: false
}

/** The image of a field of an arm of type `t` (the module's table); a type no arm holds is a defect. */
export const digestPartOf = (t: ScalarType): DigestPart => {
	const base = baseOf(t)
	const carrier = base.carrier
	switch (carrier) {
		case "numeric":
			return base.typmod?.scale === 0 ? "integer" : "decimal"
		case "exactInteger":
			return "integer"
		case "bool":
		case "int2":
		case "int4":
		case "int8":
		case "float4":
		case "float8":
		case "text":
		case "sha256":
		case "enUsAl2Key":
		case "code":
		case "uuid":
		case "date":
		case "inet":
		case "cidr":
		case "bits":
		case "range4":
		case "range8":
		case "rangeDate":
			return carrier
		case "bytes":
		case "exactMoney":
		case "money":
		case "tsvector":
		case "variant":
		case "vector":
			return defect(`a variant arm's field of a type an arm holds, not ${carrier}`)
	}
}

/** The SHA-256 of a handle's UTF-8: an arm's image, and a closed id's. A handle is well formed, as a declared name is. */
export const handleDigest = (handle: string): Sha256 => {
	const digest = Sha256.ofText(handle)
	if (!digest.ok) {
		defect(`handle ${JSON.stringify(handle)} is well-formed text`)
	}
	return digest.value
}

/** `value`'s `width` bytes, most significant first, two's complement: intNsend's. */
const bigEndian = (value: bigint, width: number): Uint8Array => {
	const out = new Uint8Array(width)
	let rest = BigInt.asUintN(width * 8, value)
	for (let i = width - 1; i >= 0; i--) {
		out[i] = Number(rest & 0xffn)
		rest >>= 8n
	}
	return out
}

/**
 * The image of a field of an arm of type `t` (the module's table), of its host value: the value narrowed once to its
 * part's host type (scalar/values/identity.ts hostOf, a carrier's, an integer numeric's the exact integer's bigint), then
 * imaged by the one function the part names, each total over its host values.
 */
const fieldImageOf = (t: ScalarType): ((value: unknown) => Uint8Array) => {
	const part = digestPartOf(t)
	switch (part) {
		case "bool":
			return (value) => Uint8Array.of(hostOf("bool", value) ? 1 : 0)
		case "int2":
			return (value) => bigEndian(BigInt(hostOf("int2", value)), 2)
		case "int4":
			return (value) => bigEndian(BigInt(hostOf("int4", value)), 4)
		case "int8":
			return (value) => bigEndian(hostOf("int8", value), 8)
		case "float4":
		case "float8":
			return (value) => bigEndian(floatBits(hostOf(part, value)), 8)
		case "integer":
			return (value) => textImage(hostOf("exactInteger", value).toString())
		case "decimal":
			return (value) => textImage(hostOf("numeric", value).toString())
		case "text":
			return (value) => textImage(hostOf("text", value))
		case "sha256":
			return (value) => hostOf("sha256", value)
		case "code":
			return (value) => handleDigest(hostOf("code", value))
		case "uuid":
			return (value) => uuidBytes(hostOf("uuid", value))
		case "date":
			return (value) => dateImage(hostOf("date", value))
		case "inet":
		case "cidr":
			return (value) => textImage(netShow(hostOf(part, value)))
		case "bits":
			return (value) => membersImage(hostOf("bits", value))
		case "range4":
			return (value) => endpointsImage(hostOf("range4", value), (x) => bigEndian(BigInt(x), 4))
		case "range8":
			return (value) => endpointsImage(hostOf("range8", value), (x) => bigEndian(x, 8))
		case "rangeDate":
			return (value) => endpointsImage(hostOf("rangeDate", value), dateImage)
	}
}

/** A uuid's 16 bytes, uuid_send's, from its canonical text: its hex digits two by two. */
const uuidBytes = (text: string): Uint8Array => {
	const hex = text.replaceAll("-", "")
	return Uint8Array.from({ length: hex.length / 2 }, (_, i) =>
		Number.parseInt(hex.slice(2 * i, 2 * i + 2), 16)
	)
}

/** PostgreSQL's epoch of dates, 2000-01-01, from which date_send counts its days. */
const dateEpochDay = dayNumber("2000-01-01")

/** A date's 4 bytes, date_send's: its days from 2000-01-01, most significant first. */
const dateImage = (date: CalendarDate): Uint8Array =>
	bigEndian(BigInt(dayNumber(date) - dateEpochDay), 4)

/** A set's image: the SHA-256 of its members' handles' digests, in code point order of the handles. */
const membersImage = (members: ReadonlySet<string>): Uint8Array =>
	Sha256.ofBytes(concatBytes(Array.from(members).toSorted(compareCodePoints).map(handleDigest)))

/** A range's image: its start's then its end's, each by its endpoint's image. */
const endpointsImage = <E>(range: RangeValue<E>, endpoint: (x: E) => Uint8Array): Uint8Array =>
	concatBytes([endpoint(range.start), endpoint(range.end)])

/** The bytes of `parts`, one after another. */
const concatBytes = (parts: ReadonlyArray<Uint8Array>): Uint8Array => {
	const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
	let at = 0
	for (const p of parts) {
		bytes.set(p, at)
		at += p.length
	}
	return bytes
}

/** The SHA-256 of a text's UTF-8, a field's image of it. */
const textImage = (text: string): Uint8Array => {
	const digest = Sha256.ofText(text)
	if (!digest.ok) {
		defect("an image's text is well formed")
	}
	return digest.value
}

/** One arm's image: its handle's digest, then each of its fields' images, by name, in declared order. */
interface ArmImage {
	readonly digest: Sha256
	readonly fields: ReadonlyArray<{
		readonly name: string
		readonly image: (value: unknown) => Uint8Array
	}>
}

/**
 * The identity image of `variant`'s values (the module's definition), as PostgreSQL computes it: its plan built once,
 * each arm's handle digest and each field's image by its type (fieldImageOf), then each value of the variant, an
 * admitted one (hostOf "variant"), imaged by its arm's.
 */
export const variantImage = (variant: VariantInfo): ((value: VariantValue) => Sha256) => {
	const arms = new Map<string, ArmImage>(
		variant.arms.map((arm) => [
			arm.handle,
			{
				digest: handleDigest(arm.handle),
				fields: arm.fields.map((f) => ({ name: f.name, image: fieldImageOf(f.type) }))
			}
		])
	)
	return (value) => {
		const arm = arms.get(value.tag)
		if (arm === undefined) {
			return defect(`an admitted value's arm ${value.tag} is an arm of variant ${variant.name}`)
		}
		return Sha256.ofBytes(
			concatBytes([arm.digest, ...arm.fields.map((f) => f.image(value[f.name]))])
		)
	}
}
