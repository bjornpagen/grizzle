/**
 * The JSON kit generated endpoint and claims codecs call (`R.json`, lane C-EMIT): a reader of a request's or a verified
 * token's JSON (grizzle-text/json, numbers kept as their text) into a program's typed input, under the same checks and
 * byte budget as an encoder, the first refusal answered as InputRefused with its path; and writers of a program's
 * output back to JSON. Timestamps and dates travel as PostgreSQL's ISO text, bytes and digests as base64.
 */
import {
	type Json,
	type JsonObject,
	isArray,
	isNumber,
	isObject,
	jsonArray,
	jsonNumber,
	jsonObject,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Option, Record as Rec, String as Str } from "effect"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { type Checked, checkedWithin, keyPart, refuse, refusing } from "#run/kit.ts"
import type { BidirectionalFrom, Edge, Encoded, PageOf, PageRequest } from "#run/program.ts"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import * as calendar from "#run/calendar.ts"
import {
	type ByteContent,
	checkedWithin,
	isRefusal,
	keyPart,
	refuse,
	refusing
} from "#run/kit.ts"
import type { BidirectionalFrom, Edge, Encoded, NonEmpty, PageOf, PageRequest } from "#run/program.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import * as wire from "#run/wire.ts"

type Path = ReadonlyArray<string>

/** The JSON readers: each takes a value and its path, checks it as an encoder would, and answers the typed value. */
export interface JsonCheck {
	/** The member at `path` of `payload`, refused where any member along it is missing. */
	readonly at: (payload: JsonObject, path: Path) => Json
	/** Member `key` of an object. */
	readonly member: (json: Json, key: string, path: Path) => Json
	readonly text: (json: Json, maxBytes: number, path: Path) => string
	readonly textNfc: (json: Json, maxBytes: number, path: Path) => string
	readonly int2: (json: Json, path: Path) => number
	readonly int4: (json: Json, path: Path) => number
	readonly int8: (json: Json, path: Path) => bigint
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	readonly natural: (json: Json, path: Path) => bigint
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	readonly natural: (json: Json, path: Path) => bigint
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	readonly natural: (json: Json, path: Path) => bigint
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	readonly natural: (json: Json, path: Path) => bigint
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly float4: (json: Json, path: Path) => number
	readonly float8: (json: Json, path: Path) => number
	readonly numeric: (json: Json, precision: number, scale: number, path: Path) => string
	readonly numericAny: (json: Json, path: Path) => string
	readonly numericIntegral: (json: Json, path: Path) => bigint
	readonly bool: (json: Json, path: Path) => boolean
	readonly date: (json: Json, path: Path) => number
	readonly timestamp: (json: Json, path: Path) => bigint
	readonly uuid: (json: Json, path: Path) => string
	readonly inet: (json: Json, path: Path) => string
	readonly cidr: (json: Json, path: Path) => string
	readonly money: (json: Json, path: Path) => string
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	readonly bytea: (json: Json, maxBytes: number, path: Path) => Uint8Array
	readonly sha256: (json: Json, path: Path) => Uint8Array
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly bytea: (json: Json, maxBytes: number, content: ByteContent, path: Path) => Uint8Array
	readonly sha256: (json: Json, path: Path) => Uint8Array
	/** An enumeration's handle, refused unless one of `codes`' keys. */
	readonly handle: <H extends string>(
		json: Json,
		codes: Readonly<Record<H, number>>,
		path: Path
	) => H
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly record: <A>(json: Json, path: Path, read: (e: JsonObject, c: JsonCheck) => A) => A
	readonly array: <A>(
		json: Json,
		path: Path,
		read: (e: Json, c: JsonCheck) => A
	) => ReadonlyArray<A>
	readonly sum: <A>(
		json: Json,
		path: Path,
		arms: Readonly<Record<string, (e: JsonObject, c: JsonCheck) => A>>
	) => A
	/** A keyset or positioned page's request: `{ input, size, from: First | After cursor }`. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
	readonly page: <I>(json: Json, read: (e: Json, c: JsonCheck) => I) => PageRequest<I, "Keyset">
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
	readonly page: <I, F extends "Keyset" | "Positioned">(json: Json, read: (e: Json, c: JsonCheck) => I) => PageRequest<I, F>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	readonly page: <I, F extends "Keyset" | "Positioned">(json: Json, read: (e: Json, c: JsonCheck) => I) => PageRequest<I, F>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	readonly page: <I, F extends "Keyset" | "Positioned">(json: Json, read: (e: Json, c: JsonCheck) => I) => PageRequest<I, F>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/**
	 * A claims sum's value: each arm read in order (its name and its reader), the first whose every member reads is the
	 * value, decided once; the input bytes a refused arm read are not charged. No arm reading is refused, naming them.
	 */
	readonly firstArm: <const Arms extends NonEmpty<readonly [string, (c: JsonCheck) => object]>>(arms: Arms) => ArmOf<Arms>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/** A bidirectional page's request: its start also `Last` or `Before cursor`. */
	readonly pageBidirectional: <I>(
		json: Json,
		read: (e: Json, c: JsonCheck) => I
	) => PageRequest<I, "Bidirectional">
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A claims sum's value: one of its arms' members, tagged by the arm's name (a union over the arms). */
export type ArmOf<Arms extends ReadonlyArray<readonly [string, (c: JsonCheck) => object]>> = {
	readonly [K in keyof Arms]: Arms[K] extends readonly [infer T, (c: JsonCheck) => infer V] ? { readonly tag: T } & V : never
}[number]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const stringOf = (json: Json, path: Path): string =>
	typeof json === "string" ? json : refuse(path, "a string")

const numberText = (json: Json, path: Path): string =>
	isNumber(json) ? json.text : refuse(path, "a number")

const objectOf = (json: Json, path: Path): JsonObject =>
	isObject(json) ? json : refuse(path, "an object")

const memberOf = (json: Json, key: string, path: Path): Json =>
	Option.getOrElse(Option.fromUndefinedOr(objectOf(json, path).members.get(key)), () =>
		refuse(Arr.append(path, key), "a member")
	)

/** A JSON number written as an integer (`-`? digits, no fraction or exponent), exact at any size. */
const exactInteger = (json: Json, path: Path): bigint => {
	const text = numberText(json, path)
	const digits = Str.startsWith("-")(text) ? Str.slice(1)(text) : text
	return digits !== "" && Arr.every(Arr.fromIterable(digits), (d) => d >= "0" && d <= "9")
		? BigInt(text)
		: refuse(path, "an integer")
}

const integerOf = (json: Json, path: Path): number => {
	const value = Number(numberText(json, path))
	return Number.isSafeInteger(value) ? value : refuse(path, "an integer")
}

const base64Of = (json: Json, path: Path): Uint8Array => {
	const text = stringOf(json, path)
	const bytes = Uint8Array.fromBase64(text)
	return bytes.toBase64() === text ? bytes : refuse(path, "base64 in its one spelling")
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const readerOf = (v: Checked): JsonCheck => {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** Whether a text is one of an enumeration's handles (a key of its codes). */
const isHandleOf = <H extends string>(
	codes: Readonly<Record<H, number>>,
	text: string
): text is H => Arr.some(Rec.keys(codes), (key) => key === text)

const readerOf = (budget: { spent: number; readonly max: number }): JsonCheck => {
	const v = checkedWithin(budget)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const c: JsonCheck = {
		at: (payload, path) =>
			Arr.reduce(path, payload, (json: Json, key, i) => memberOf(json, key, Arr.take(path, i))),
		member: memberOf,
		text: (json, maxBytes, path) => v.text(stringOf(json, path), maxBytes, path),
		textNfc: (json, maxBytes, path) => v.textNfc(stringOf(json, path), maxBytes, path),
		int2: (json, path) => v.int2(integerOf(json, path), path),
		int4: (json, path) => v.int4(integerOf(json, path), path),
		int8: (json, path) => v.int8(exactInteger(json, path), path),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
		natural: (json, path) => v.natural(exactInteger(json, path), path),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		natural: (json, path) => v.natural(exactInteger(json, path), path),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		natural: (json, path) => v.natural(exactInteger(json, path), path),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		natural: (json, path) => v.natural(exactInteger(json, path), path),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		float4: (json, path) => v.float4(Number(numberText(json, path)), path),
		float8: (json, path) => v.float8(Number(numberText(json, path)), path),
		numeric: (json, precision, scale, path) =>
			v.numeric(numberText(json, path), precision, scale, path),
		numericAny: (json, path) => v.numericAny(numberText(json, path), path),
		numericIntegral: (json, path) => v.numericIntegral(exactInteger(json, path), path),
		bool: (json, path) =>
			v.bool(typeof json === "boolean" ? json : refuse(path, "a boolean"), path),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		date: (json, path) => {
			try {
				return v.date(wire.date(stringOf(json, path)), path)
			} catch {
				return refuse(path, "a date, YYYY-MM-DD")
			}
		},
		timestamp: (json, path) => {
			try {
				return v.timestamp(wire.timestamp(stringOf(json, path)), path)
			} catch {
				return refuse(path, "a timestamp, YYYY-MM-DD HH:MM:SS[.ffffff]")
			}
		},
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		date: (json, path) =>
			v.date(
				Option.getOrElse(calendar.dateFromText(stringOf(json, path)), () =>
					refuse(path, "a date, YYYY-MM-DD")
				),
				path
			),
		timestamp: (json, path) =>
			v.timestamp(
				Option.getOrElse(calendar.timestampFromText(stringOf(json, path)), () =>
					refuse(path, "a timestamp, YYYY-MM-DD HH:MM:SS[.ffffff]")
				),
				path
			),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		uuid: (json, path) => v.uuid(stringOf(json, path), path),
		inet: (json, path) => v.inet(stringOf(json, path), path),
		cidr: (json, path) => v.cidr(stringOf(json, path), path),
		money: (json, path) => v.money(stringOf(json, path), path),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		bytea: (json, maxBytes, path) => v.bytea(base64Of(json, path), maxBytes, path),
		sha256: (json, path) => v.sha256(base64Of(json, path), path),
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		bytea: (json, maxBytes, content, path) =>
			v.bytea(base64Of(json, path), maxBytes, content, path),
		sha256: (json, path) => v.sha256(base64Of(json, path), path),
		handle: <H extends string>(json: Json, codes: Readonly<Record<H, number>>, path: Path): H => {
			const text = stringOf(json, path)
			return isHandleOf(codes, text) ? text : refuse(path, "one of its enumeration's handles")
		},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		record: (json, path, read) => read(objectOf(json, path), c),
		array: (json, path, read) =>
			isArray(json) ? Arr.map(json.items, (e) => read(e, c)) : refuse(path, "an array"),
		sum: (json, path, arms) => {
			const object = objectOf(json, path)
			const tag = stringOf(memberOf(object, "tag", path), Arr.append(path, "tag"))
			return Option.match(Option.fromUndefinedOr(arms[tag]), {
				onNone: () => refuse(Arr.append(path, "tag"), `one of ${Arr.join(Rec.keys(arms), ", ")}`),
				onSome: (arm) => arm(object, c)
			})
		},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		firstArm: <const Arms extends NonEmpty<readonly [string, (c: JsonCheck) => object]>>(arms: Arms): ArmOf<Arms> => {
			const tried = (rest: ReadonlyArray<readonly [string, (c: JsonCheck) => object]>): ArmOf<Arms> => {
				const [arm, ...later] = rest
				if (arm === undefined) {
					return refuse([], `the claims of one of its arms (${Arr.join(Arr.map(arms, ([name]) => name), ", ")})`)
				}
				const spent = budget.spent
				try {
					const members = arm[1](c)
					const tagged: unknown = { tag: arm[0], ...members }
					return tagged as ArmOf<Arms>
				} catch (thrown) {
					if (!isRefusal(thrown)) throw thrown
					budget.spent = spent
					return tried(later)
				}
			}
			return tried(arms)
		},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		page: (json, read) => {
			const start = startOf(json)
			return {
				input: read(memberOf(json, "input", []), c),
				size: sizeOf(json),
				from:
					start.tag === "First"
						? { tag: "First" }
						: start.tag === "After"
							? { tag: "After", cursor: start.cursor() }
							: refuse(["from", "tag"], "First or After")
			}
		},
		pageBidirectional: (json, read) => {
			const start = startOf(json)
			const from: BidirectionalFrom =
				start.tag === "First"
					? { tag: "First" }
					: start.tag === "After"
						? { tag: "After", cursor: start.cursor() }
						: start.tag === "Last"
							? { tag: "Last" }
							: start.tag === "Before"
								? { tag: "Before", cursor: start.cursor() }
								: refuse(["from", "tag"], "First, After, Last or Before")
			return { input: read(memberOf(json, "input", []), c), size: sizeOf(json), from }
		}
	}
	return c
}

/** A page request's size: an integer, at least 1. */
const sizeOf = (json: Json): number => {
	const size = integerOf(memberOf(json, "size", []), ["size"])
	return size >= 1 ? size : refuse(["size"], "at least 1")
}

/** A page request's start: its tag, and its cursor read only where the tag has one. */
const startOf = (json: Json): { readonly tag: string; readonly cursor: () => string } => {
	const from = objectOf(memberOf(json, "from", []), ["from"])
	return {
		tag: stringOf(memberOf(from, "tag", ["from"]), ["from", "tag"]),
		cursor: () => stringOf(memberOf(from, "cursor", ["from"]), ["from", "cursor"])
	}
}

/** Reads `build`'s value from JSON under a budget of `maxBytes` input bytes; the first refusal answers InputRefused. */
export const decode = <A>(maxBytes: number, build: (c: JsonCheck) => A): Encoded<A> =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	refusing(maxBytes, (budget) => readerOf(checkedWithin(budget)), build)
=======
	refusing(maxBytes, readerOf, build)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	refusing(maxBytes, readerOf, build)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	refusing(maxBytes, readerOf, build)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	refusing(maxBytes, readerOf, build)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** The JSON of each scalar of an output. */
export const of = Object.freeze({
	text: (value: string): Json => value,
	int2: (value: number): Json => jsonNumber(String(value)),
	int4: (value: number): Json => jsonNumber(String(value)),
	int8: (value: bigint): Json => jsonNumber(value.toString()),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	natural: (value: bigint): Json => jsonNumber(value.toString()),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	natural: (value: bigint): Json => jsonNumber(value.toString()),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	natural: (value: bigint): Json => jsonNumber(value.toString()),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	natural: (value: bigint): Json => jsonNumber(value.toString()),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	float4: (value: number): Json => jsonNumber(String(value)),
	float8: (value: number): Json => jsonNumber(String(value)),
	numeric: (value: string): Json => jsonNumber(value),
	numericIntegral: (value: bigint): Json => jsonNumber(value.toString()),
	bool: (value: boolean): Json => value,
	date: (days: number): Json => keyPart.date(days),
	timestamp: (micros: bigint): Json => keyPart.timestamp(micros),
	uuid: (value: string): Json => value,
	inet: (value: string): Json => value,
	cidr: (value: string): Json => value,
	money: (value: string): Json => value,
	bytea: (value: Uint8Array): Json => value.toBase64(),
	sha256: (value: Uint8Array): Json => value.toBase64()
})

/** An object of its entries, in order. */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export const object = (entries: ReadonlyArray<readonly [string, Json]>): Json => jsonObject(entries)
=======
export const object = (entries: ReadonlyArray<readonly [string, Json]>): JsonObject =>
	jsonObject(entries)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
export const object = (entries: ReadonlyArray<readonly [string, Json]>): JsonObject =>
	jsonObject(entries)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
export const object = (entries: ReadonlyArray<readonly [string, Json]>): JsonObject =>
	jsonObject(entries)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
export const object = (entries: ReadonlyArray<readonly [string, Json]>): JsonObject =>
	jsonObject(entries)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** A JSON array of its items. */
export const list = (items: ReadonlyArray<Json>): Json => jsonArray(items)

const edgeJson = (edge: Edge): Json =>
	edge.tag === "End"
		? jsonObject([["tag", "End"]])
		: jsonObject([
				["tag", "More"],
				["cursor", edge.cursor]
			])

/** A page's JSON: its rows, each by `row`, and its two edges. */
export const page =
	<Row>(row: (r: Row) => Json) =>
	(p: PageOf<Row>): Json =>
		jsonObject([
			["rows", jsonArray(Arr.map(p.rows, row))],
			["before", edgeJson(p.before)],
			["after", edgeJson(p.after)]
		])

/** The canonical JSON text of an object's entries: its members sorted by key (the claims' JSON the prologue binds). */
export const canonical = (entries: ReadonlyArray<readonly [string, Json]>): string =>
	writeJson(
		jsonObject(
			Arr.sort(entries, (a: readonly [string, Json], b: readonly [string, Json]) =>
				a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0
			)
		)
	)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A claims sum's canonical JSON (the prologue's): the entries its decoded arm's writer answers, dispatched by the
 * claims' `tag` (the arm the decoder chose), sorted as `canonical` sorts them. An arm holds exactly its own members, so
 * a member of another arm is never written.
 */
export const canonicalArm = <V extends { readonly tag: string }>(
	value: V,
	arms: {
		readonly [T in V["tag"]]: (arm: Extract<V, { readonly tag: T }>) => ReadonlyArray<readonly [string, Json]>
	}
): string => {
	const arm: unknown = Reflect.get(arms, value.tag)
	if (typeof arm !== "function") {
		throw wire.unreadable(`no claims arm ${value.tag}`)
	}
	const written: unknown = Reflect.apply(arm, undefined, [value])
	if (!isEntries(written)) {
		throw wire.unreadable(`the claims arm ${value.tag} answered no entries`)
	}
	return canonical(written)
}

/** Whether an arm answered entries: pairs of a key and a JSON value. */
const isEntries = (value: unknown): value is ReadonlyArray<readonly [string, Json]> =>
	Arr.isArray(value) &&
	Arr.every(value, (entry: unknown) => Arr.isArray(entry) && entry.length === 2 && typeof entry[0] === "string" && isJson(entry[1]))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A sum value's JSON, dispatched by its `tag` to its arm (generated code holds no conditional). */
export const sumOf = <V extends { readonly tag: string }>(
	value: V,
	arms: { readonly [T in V["tag"]]: (arm: Extract<V, { readonly tag: T }>) => Json }
): Json => {
	const arm: unknown = Reflect.get(arms, value.tag)
	if (typeof arm !== "function") {
		throw wire.unreadable(`no arm ${value.tag}`)
	}
	const written: unknown = Reflect.apply(arm, undefined, [value])
	if (!isJson(written)) {
		throw wire.unreadable(`the arm ${value.tag} answered no JSON`)
	}
	return written
}

/** Whether a value an arm answered is JSON (a boolean, a string, or a tagged JSON node). */
const isJson = (value: unknown): value is Json =>
	typeof value === "boolean" ||
	typeof value === "string" ||
	(typeof value === "object" &&
		value !== null &&
		"tag" in value &&
		(value.tag === "JsonNull" ||
			value.tag === "JsonNumber" ||
			value.tag === "JsonArray" ||
			value.tag === "JsonObject"))
