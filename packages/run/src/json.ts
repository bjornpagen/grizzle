/**
 * The JSON kit generated endpoint and claims codecs call (`R.json`, lane C-EMIT): a reader of a request's or a verified
 * token's JSON (grizzle-text/json, numbers kept as their text) into a program's typed input, under the same checks and
 * byte budget as an encoder, the first refusal answered as InputRefused with its path; and writers of a program's
 * output back to JSON. Timestamps and dates travel as PostgreSQL's ISO text, bytes and digests as base64.
 */
import type { Sha256 } from "@bjornpagen/grizzle-text/digest"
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
import { Array as Arr, Number as Num, Option, Order, Record as Rec, String as Str } from "effect"
import * as calendar from "#run/calendar.ts"
import { type ByteContent, checkedWithin, isRefusal, keyPart, refuse, refusing } from "#run/kit.ts"
import type {
	BidirectionalFrom,
	Edge,
	Encoded,
	NonEmpty,
	PageOf,
	PageRequest
} from "#run/program.ts"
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
	readonly natural: (json: Json, path: Path) => bigint
	readonly float4: (json: Json, path: Path) => number
	readonly float8: (json: Json, path: Path) => number
	readonly numeric: (json: Json, precision: number, scale: number, path: Path) => string
	readonly numericAny: (json: Json, path: Path) => string
	readonly numericIntegral: (json: Json, path: Path) => bigint
	readonly bool: (json: Json, path: Path) => boolean
	readonly date: (json: Json, path: Path) => number
	readonly int4Range: (json: Json, path: Path) => calendar.Int4Range
	readonly int8Range: (json: Json, path: Path) => calendar.Int8Range
	readonly dateRange: (json: Json, path: Path) => calendar.DateRange
	readonly timestampRange: (json: Json, path: Path) => calendar.TimestampRange
	readonly timestamp: (json: Json, path: Path) => bigint
	readonly uuid: (json: Json, path: Path) => string
	readonly inet: (json: Json, path: Path) => string
	readonly cidr: (json: Json, path: Path) => string
	readonly money: (json: Json, path: Path) => string
	readonly bytea: (json: Json, maxBytes: number, content: ByteContent, path: Path) => Uint8Array
	readonly sha256: (json: Json, path: Path) => Sha256
	readonly vector: (json: Json, dimensions: number, path: Path) => ReadonlyArray<number>
	readonly vectorNonZero: (json: Json, dimensions: number, path: Path) => ReadonlyArray<number>
	/** An enumeration's handle, refused unless one of `codes`' keys. */
	readonly handle: <H extends string>(
		json: Json,
		codes: Readonly<Record<H, number>>,
		path: Path
	) => H
	/** A set of distinct enumeration handles, sorted by ascending code, refusing unknown or repeated handles. */
	readonly handleSet: <H extends string>(
		json: Json,
		codes: Readonly<Record<H, number>>,
		path: Path
	) => ReadonlyArray<H>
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
	readonly page: <I, F extends "Keyset" | "Positioned">(
		json: Json,
		read: (e: Json, c: JsonCheck) => I
	) => PageRequest<I, F>
	/**
	 * A claims sum's value: each arm read in order (its name and its reader), the first whose every member reads is the
	 * value, decided once; the input bytes a refused arm read are not charged. No arm reading is refused, naming them.
	 */
	readonly firstArm: <const Arms extends NonEmpty<readonly [string, (c: JsonCheck) => object]>>(
		arms: Arms
	) => ArmOf<Arms>
	/** A bidirectional page's request: its start also `Last` or `Before cursor`. */
	readonly pageBidirectional: <I>(
		json: Json,
		read: (e: Json, c: JsonCheck) => I
	) => PageRequest<I, "Bidirectional">
}

/** A claims sum's value: one of its arms' members, tagged by the arm's name (a union over the arms). */
export type ArmOf<Arms extends ReadonlyArray<readonly [string, (c: JsonCheck) => object]>> = {
	readonly [K in keyof Arms]: Arms[K] extends readonly [infer T, (c: JsonCheck) => infer V]
		? { readonly tag: T } & V
		: never
}[number]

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

const dateOf = (json: Json, path: Path): number =>
	Option.getOrElse(calendar.dateFromText(stringOf(json, path)), () =>
		refuse(path, "a date, YYYY-MM-DD")
	)

const timestampOf = (json: Json, path: Path): bigint =>
	Option.getOrElse(calendar.timestampFromText(stringOf(json, path)), () =>
		refuse(path, "a timestamp, YYYY-MM-DD HH:MM:SS[.ffffff]")
	)

const base64Of = (json: Json, path: Path): Uint8Array => {
	const text = stringOf(json, path)
	let bytes: Uint8Array
	try {
		bytes = Uint8Array.fromBase64(text)
	} catch (thrown) {
		if (thrown instanceof SyntaxError) {
			return refuse(path, "base64 in its one spelling")
		}
		throw thrown
	}
	return bytes.toBase64() === text ? bytes : refuse(path, "base64 in its one spelling")
}

const vectorNumbersOf = (json: Json, dimensions: number, path: Path): ReadonlyArray<number> => {
	if (!Number.isInteger(dimensions) || dimensions < 1 || dimensions > wire.maxVectorDimensions) {
		return refuse(path, `vector dimensions between 1 and ${wire.maxVectorDimensions}`)
	}
	if (!isArray(json)) {
		return refuse(path, "an array")
	}
	if (json.items.length !== dimensions) {
		return refuse(path, `a vector of ${dimensions} dimensions`)
	}
	return Arr.map(json.items, (item, i) => Number(numberText(item, Arr.append(path, String(i)))))
}

/** Whether a text is one of an enumeration's handles (a key of its codes). */
const isHandleOf = <H extends string>(
	codes: Readonly<Record<H, number>>,
	text: string
): text is H => Arr.some(Rec.keys(codes), (key) => key === text)

/**
 * The tagged object built from one arm of `Arms` (`arm[0]` its tag, `arm[1](c)` its members) is a member of
 * `ArmOf<Arms>`: TypeScript cannot simplify the conditional mapped type `ArmOf<Arms>` inside a generic body.
 */
const provedArm: <Arms extends ReadonlyArray<readonly [string, (c: JsonCheck) => object]>>(
	value: object
) => asserts value is ArmOf<Arms> = () => undefined

const readerOf = (budget: { spent: number; readonly max: number }): JsonCheck => {
	const v = checkedWithin(budget)
	const tracked = new WeakMap<JsonObject, { readonly keys: Set<string>; open: boolean }>()
	const recordStack: Array<{ readonly keys: Set<string>; open: boolean }> = []
	const member = (json: Json, key: string, path: Path): Json => {
		const obj = objectOf(json, path)
		const entry = tracked.get(obj)
		if (entry !== undefined) {
			entry.keys.add(key)
		}
		return memberOf(obj, key, path)
	}
	const checkClosed = (obj: JsonObject, allowed: ReadonlySet<string>, path: Path): void => {
		for (const key of obj.members.keys()) {
			if (!allowed.has(key)) {
				refuse(Arr.append(path, key), "unknown property")
			}
		}
	}
	const checkAllowedKeys = (obj: JsonObject, allowed: ReadonlyArray<string>, path: Path): void => {
		for (const key of obj.members.keys()) {
			if (!Arr.contains(allowed, key)) {
				refuse(Arr.append(path, key), "unknown property")
			}
		}
	}
	const runClosed = <A>(
		obj: JsonObject,
		initialKeys: ReadonlyArray<string>,
		path: Path,
		allowOpen: boolean,
		body: () => A
	): A => {
		const prev = tracked.get(obj)
		const entry = { keys: new Set<string>(initialKeys), open: false }
		tracked.set(obj, entry)
		if (allowOpen) {
			recordStack.push(entry)
		}
		let result: A
		try {
			result = body()
		} finally {
			if (allowOpen) {
				recordStack.pop()
			}
			if (prev === undefined) {
				tracked.delete(obj)
			} else {
				tracked.set(obj, prev)
			}
		}
		if (!entry.open) {
			checkClosed(obj, entry.keys, path)
		}
		return result
	}
	const c: JsonCheck = {
		at: (payload, path) =>
			Arr.reduce(path, payload, (json: Json, key, i) => memberOf(json, key, Arr.take(path, i))),
		member,
		text: (json, maxBytes, path) => v.text(stringOf(json, path), maxBytes, path),
		textNfc: (json, maxBytes, path) => v.textNfc(stringOf(json, path), maxBytes, path),
		int2: (json, path) => v.int2(integerOf(json, path), path),
		int4: (json, path) => v.int4(integerOf(json, path), path),
		int8: (json, path) => v.int8(exactInteger(json, path), path),
		natural: (json, path) => v.natural(exactInteger(json, path), path),
		float4: (json, path) => {
			const value = Number(numberText(json, path))
			return Number.isFinite(value)
				? v.float4(value, path)
				: refuse(path, "a float4 in IEEE-754 binary32 range")
		},
		float8: (json, path) => {
			const value = Number(numberText(json, path))
			return Number.isFinite(value) ? v.float8(value, path) : refuse(path, "a finite float8")
		},
		numeric: (json, precision, scale, path) =>
			v.numeric(numberText(json, path), precision, scale, path),
		numericAny: (json, path) => v.numericAny(numberText(json, path), path),
		numericIntegral: (json, path) => v.numericIntegral(exactInteger(json, path), path),
		bool: (json, path) =>
			v.bool(typeof json === "boolean" ? json : refuse(path, "a boolean"), path),
		date: (json, path) => v.date(dateOf(json, path), path),
		int4Range: (json, path) => {
			const obj = objectOf(json, path)
			checkAllowedKeys(obj, ["start", "end"], path)
			const read = (name: string) => integerOf(memberOf(obj, name, path), Arr.append(path, name))
			return v.int4Range({ start: read("start"), end: read("end") }, path)
		},
		int8Range: (json, path) => {
			const obj = objectOf(json, path)
			checkAllowedKeys(obj, ["start", "end"], path)
			const read = (name: string) => exactInteger(memberOf(obj, name, path), Arr.append(path, name))
			return v.int8Range({ start: read("start"), end: read("end") }, path)
		},
		dateRange: (json, path) => {
			const obj = objectOf(json, path)
			checkAllowedKeys(obj, ["start", "end"], path)
			const read = (name: string) => dateOf(memberOf(obj, name, path), Arr.append(path, name))
			return v.dateRange({ start: read("start"), end: read("end") }, path)
		},
		timestampRange: (json, path) => {
			const obj = objectOf(json, path)
			checkAllowedKeys(obj, ["start", "end"], path)
			const read = (name: string) => timestampOf(memberOf(obj, name, path), Arr.append(path, name))
			return v.timestampRange({ start: read("start"), end: read("end") }, path)
		},
		timestamp: (json, path) => v.timestamp(timestampOf(json, path), path),
		uuid: (json, path) => v.uuid(stringOf(json, path), path),
		inet: (json, path) => v.inet(stringOf(json, path), path).text,
		cidr: (json, path) => v.cidr(stringOf(json, path), path).text,
		money: (json, path) => v.money(stringOf(json, path), path),
		bytea: (json, maxBytes, content, path) =>
			v.bytea(base64Of(json, path), maxBytes, content, path),
		sha256: (json, path) => v.sha256(base64Of(json, path), path),
		vector: (json, dimensions, path) =>
			v.vector(vectorNumbersOf(json, dimensions, path), dimensions, path),
		vectorNonZero: (json, dimensions, path) =>
			v.vectorNonZero(vectorNumbersOf(json, dimensions, path), dimensions, path),
		handle: <H extends string>(json: Json, codes: Readonly<Record<H, number>>, path: Path): H => {
			const text = stringOf(json, path)
			return isHandleOf(codes, text) ? text : refuse(path, "one of its enumeration's handles")
		},
		handleSet: <H extends string>(
			json: Json,
			codes: Readonly<Record<H, number>>,
			path: Path
		): ReadonlyArray<H> => {
			if (!isArray(json)) {
				return refuse(path, "an array")
			}
			v.charge(2, path)
			const seen = new Map<number, number>()
			const entries: Array<{ readonly code: number; readonly handle: H }> = []
			for (let i = 0; i < json.items.length; i++) {
				const elemPath = Arr.append(path, String(i))
				const item = Arr.get(json.items, i)
				if (Option.isNone(item)) {
					return refuse(elemPath, "one of its enumeration's handles")
				}
				const text = stringOf(item.value, elemPath)
				if (!isHandleOf(codes, text)) {
					return refuse(elemPath, "one of its enumeration's handles")
				}
				const code = Option.getOrElse(Rec.get(codes, text), () =>
					refuse(elemPath, "one of its enumeration's handles")
				)
				const first = seen.get(code)
				if (first !== undefined) {
					return refuse(
						elemPath,
						`a handle equal to element ${first} (a set holds each handle at most once)`
					)
				}
				seen.set(code, i)
				v.charge(String(code).length + 2 + (i > 0 ? 1 : 0), elemPath)
				entries.push({ code, handle: text })
			}
			const byCode = Order.mapInput(
				Num.Order,
				(entry: { readonly code: number; readonly handle: H }) => entry.code
			)
			return Arr.map(Arr.sort(entries, byCode), (e) => e.handle)
		},
		record: (json, path, read) => {
			const obj = objectOf(json, path)
			return runClosed(obj, [], path, true, () => read(obj, c))
		},
		array: (json, path, read) =>
			isArray(json) ? Arr.map(json.items, (e) => read(e, c)) : refuse(path, "an array"),
		sum: (json, path, arms) => {
			const obj = objectOf(json, path)
			const tag = stringOf(memberOf(obj, "tag", path), Arr.append(path, "tag"))
			return Option.match(Rec.get(arms, tag), {
				onNone: () => refuse(Arr.append(path, "tag"), `one of ${Arr.join(Rec.keys(arms), ", ")}`),
				onSome: (arm) => runClosed(obj, ["tag"], path, false, () => arm(obj, c))
			})
		},
		firstArm: <const Arms extends NonEmpty<readonly [string, (c: JsonCheck) => object]>>(
			arms: Arms
		): ArmOf<Arms> => {
			const active = recordStack[recordStack.length - 1]
			if (active !== undefined) {
				active.open = true
			}
			const tried = (
				rest: ReadonlyArray<readonly [string, (c: JsonCheck) => object]>
			): ArmOf<Arms> => {
				const [arm, ...later] = rest
				if (arm === undefined) {
					return refuse(
						[],
						`the claims of one of its arms (${Arr.join(
							Arr.map(arms, ([name]) => name),
							", "
						)})`
					)
				}
				const spent = budget.spent
				try {
					const members = arm[1](c)
					const tagged: object = { tag: arm[0], ...members }
					provedArm<Arms>(tagged)
					return tagged
				} catch (thrown) {
					if (!isRefusal(thrown)) {
						throw thrown
					}
					budget.spent = spent
					return tried(later)
				}
			}
			return tried(arms)
		},
		page: (json, read) => {
			const obj = objectOf(json, [])
			const start = startOf(obj)
			let from: { readonly tag: "First" } | { readonly tag: "After"; readonly cursor: string }
			if (start.tag === "First") {
				checkAllowedKeys(start.from, ["tag"], ["from"])
				from = { tag: "First" }
			} else if (start.tag === "After") {
				checkAllowedKeys(start.from, ["tag", "cursor"], ["from"])
				from = { tag: "After", cursor: start.cursor() }
			} else {
				return refuse(["from", "tag"], "First or After")
			}
			const out = {
				input: read(memberOf(obj, "input", []), c),
				size: sizeOf(obj),
				from
			}
			checkAllowedKeys(obj, ["input", "size", "from"], [])
			return out
		},
		pageBidirectional: (json, read) => {
			const obj = objectOf(json, [])
			const start = startOf(obj)
			let from: BidirectionalFrom
			if (start.tag === "First") {
				checkAllowedKeys(start.from, ["tag"], ["from"])
				from = { tag: "First" }
			} else if (start.tag === "After") {
				checkAllowedKeys(start.from, ["tag", "cursor"], ["from"])
				from = { tag: "After", cursor: start.cursor() }
			} else if (start.tag === "Last") {
				checkAllowedKeys(start.from, ["tag"], ["from"])
				from = { tag: "Last" }
			} else if (start.tag === "Before") {
				checkAllowedKeys(start.from, ["tag", "cursor"], ["from"])
				from = { tag: "Before", cursor: start.cursor() }
			} else {
				return refuse(["from", "tag"], "First, After, Last or Before")
			}
			const out = { input: read(memberOf(obj, "input", []), c), size: sizeOf(obj), from }
			checkAllowedKeys(obj, ["input", "size", "from"], [])
			return out
		}
	}
	return c
}

/** A page request's size: an integer, at least 1. */
const sizeOf = (json: Json): number => {
	const size = integerOf(memberOf(json, "size", []), ["size"])
	return size >= 1 ? size : refuse(["size"], "at least 1")
}

/** A page request's start: its object, its tag, and its cursor read only where the tag has one. */
const startOf = (
	json: Json
): { readonly from: JsonObject; readonly tag: string; readonly cursor: () => string } => {
	const from = objectOf(memberOf(json, "from", []), ["from"])
	return {
		from,
		tag: stringOf(memberOf(from, "tag", ["from"]), ["from", "tag"]),
		cursor: () => stringOf(memberOf(from, "cursor", ["from"]), ["from", "cursor"])
	}
}

/** Reads `build`'s value from JSON under a budget of `maxBytes` input bytes; the first refusal answers InputRefused. */
export const decode = <A>(maxBytes: number, build: (c: JsonCheck) => A): Encoded<A> =>
	refusing(maxBytes, readerOf, build)

/** The JSON of each scalar of an output. */
export const of = Object.freeze({
	text: (value: string): Json => value,
	int2: (value: number): Json => jsonNumber(String(value)),
	int4: (value: number): Json => jsonNumber(String(value)),
	int8: (value: bigint): Json => jsonNumber(value.toString()),
	natural: (value: bigint): Json => jsonNumber(value.toString()),
	float4: (value: number): Json =>
		Number.isFinite(value) ? jsonNumber(String(value === 0 ? 0 : value)) : String(value),
	float8: (value: number): Json =>
		Number.isFinite(value) ? jsonNumber(String(value === 0 ? 0 : value)) : String(value),
	numeric: (value: string): Json => jsonNumber(value),
	numericIntegral: (value: bigint): Json => jsonNumber(value.toString()),
	bool: (value: boolean): Json => value,
	date: (days: number): Json => keyPart.date(days),
	int4Range: (value: calendar.Int4Range): Json =>
		jsonObject([
			["start", jsonNumber(String(value.start))],
			["end", jsonNumber(String(value.end))]
		]),
	int8Range: (value: calendar.Int8Range): Json =>
		jsonObject([
			["start", jsonNumber(value.start.toString())],
			["end", jsonNumber(value.end.toString())]
		]),
	dateRange: (value: calendar.DateRange): Json =>
		jsonObject([
			["start", keyPart.date(value.start)],
			["end", keyPart.date(value.end)]
		]),
	timestampRange: (value: calendar.TimestampRange): Json =>
		jsonObject([
			["start", keyPart.timestamp(value.start)],
			["end", keyPart.timestamp(value.end)]
		]),
	timestamp: (micros: bigint): Json => keyPart.timestamp(micros),
	uuid: (value: string): Json => value,
	inet: (value: string): Json => value,
	cidr: (value: string): Json => value,
	money: (value: string): Json => value,
	bytea: (value: Uint8Array): Json => value.toBase64(),
	sha256: (value: Uint8Array): Json => value.toBase64(),
	vector: (value: wire.VectorInput): Json =>
		jsonArray(Arr.map(wire.vectorValues(value), (x) => jsonNumber(String(x))))
})

/**
 * An enumeration handle's code as a JSON number: an enumeration-typed claim's entry in the claims' JSON, which the
 * claim's accessor casts to its domain over the enumerated type (its decoder read the handle as one of `codes`' keys).
 */
export const code = <H extends string>(handle: H, codes: Readonly<Record<H, number>>): Json =>
	jsonNumber(String(codes[handle]))

/** An object of its entries, in order. */
export const object = (entries: ReadonlyArray<readonly [string, Json]>): JsonObject =>
	jsonObject(entries)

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

/**
 * A claims sum's canonical JSON (the prologue's): the entries its decoded arm's writer answers, dispatched by the
 * claims' `tag` (the arm the decoder chose), sorted as `canonical` sorts them. An arm holds exactly its own members, so
 * a member of another arm is never written.
 */
export const canonicalArm = <V extends { readonly tag: string }>(
	value: V,
	arms: {
		readonly [T in V["tag"]]: (
			arm: Extract<V, { readonly tag: T }>
		) => ReadonlyArray<readonly [string, Json]>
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
	Arr.every(
		value,
		(entry: unknown) =>
			Arr.isArray(entry) && entry.length === 2 && typeof entry[0] === "string" && isJson(entry[1])
	)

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
