import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import { isArray, isObject, type Json, readJson, writeJson } from "@bjornpagen/grizzle-text/json"
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
/**
 * The codec kit generated codecs call beside the wire readers (docs/generated-module.md "Codecs", the names lane C-EMIT
 * prints): cell access, the one narrowing of a domain column's text, exactly-one rows, sums, digests, the encoder
 * builder with its byte budget and its shape checks, PGCOPY streams, keys, cursors, violating keys from a DETAIL, and
 * deep freezing of a generated export. Patterns and value domains are PostgreSQL's CHECKs alone; nothing here matches a
 * pattern.
 */
import type { regex } from "arkregex"
import { Array as Arr, Data, Option, String as Str } from "effect"
import type {
	BidirectionalFrom,
	Binding,
	CaseAdvice,
	Cells,
	Encoded,
	InputFault,
	Param,
	PlanAdviceMode,
	PlanVerdict,
	VerifyCase
} from "#run/program.ts"
import * as wire from "#run/wire.ts"

/** A pattern domain's TypeScript type: arkregex's type of its pattern, checked on literals by tsc, on values by the CHECK. */
export type Pattern<P extends string> = regex.infer<P>

/** A generated export, deeply frozen at run time and typed as itself. */
export const frozen = <T>(value: T): T => {
	const freeze = (v: unknown): void => {
		if (typeof v === "object" && v !== null && !Object.isFrozen(v)) {
			Object.freeze(v)
			for (const key of Reflect.ownKeys(v)) {
				freeze(Reflect.get(v, key))
			}
		}
	}
	freeze(value)
	return value
}

/** Cell `i` of a row: the module's own column count, so an absent cell is a defect. */
export const at = (row: Cells, i: number): string =>
	Option.getOrThrowWith(Arr.get(row, i), () =>
		wire.unreadable(`a row of ${row.length} cells has no cell ${i}`)
	)

/**
 * A domain column's text as its domain's type, by the generated guard `(t): t is Domain => true`: the one narrowing of a
 * decoded text, sound because the column held its CHECK when it was written.
 */
export const narrow = <T extends string>(text: string, domain: (text: string) => text is T): T => {
	if (domain(text)) {
		return text
	}
	throw wire.unreadable("a domain column's text is its domain's")
}

/** The one row of a read of cardinality One, decoded: no row or more than one is a defect of the module. */
export const one = <A>(rows: ReadonlyArray<Cells>, decode: (row: Cells) => A): A => {
	const [first, ...rest] = rows
	if (first === undefined || rest.length > 0) {
		throw wire.unreadable(`a read of One answered ${rows.length} rows`)
	}
	return decode(first)
}

/**
 * A sum type's composite text, its field 0 the tag: the arm of the tag, given the remaining fields. Its type is the
 * one its use expects (the sum's union), never inferred from one arm's, so each arm is checked against the whole sum.
 */
export const sum = <A>(
	cell: string,
	arms: Readonly<Record<string, (fields: Cells) => NoInfer<A>>>
): A => {
	const [tag = "", ...fields] = wire.record(cell)
	const arm = arms[tag]
	if (arm === undefined) {
		throw wire.unreadable(`no arm ${tag}`)
	}
	return arm(fields)
}

/** A composite value's text read into its fields: `read` takes its fields' texts in order. */
export const composite = <A>(cell: string, read: (fields: Cells) => A): A => read(wire.record(cell))

/** An encoder's refusal, thrown inside `encode` and answered as InputRefused. */
class Refusal extends Data.TaggedError("Refusal")<{ readonly fault: InputFault }> {}

export const refuse = (path: ReadonlyArray<string>, fault: string): never => {
	throw new Refusal({ fault: { path, fault } })
}

/** Whether `text` is NFC: its own normal form (well-formed first; never normalized, only refused). */
const isNfc = (text: string): boolean => text.isWellFormed() && text === Str.normalize("NFC")(text)

const microsPerDay = 86_400_000_000n

/**
 * The civil date of a day count since 1970-01-01 (Howard Hinnant's days-to-civil, proleptic Gregorian): exact for
 * every day an int8 timestamp can name.
 */
const civil = (days: bigint): readonly [bigint, bigint, bigint] => {
	const z = days + 719_468n
	const era = (z >= 0n ? z : z - 146_096n) / 146_097n
	const doe = z - era * 146_097n
	const yoe = (doe - doe / 1460n + doe / 36_524n - doe / 146_096n) / 365n
	const doy = doe - (365n * yoe + yoe / 4n - yoe / 100n)
	const mp = (5n * doy + 2n) / 153n
	const day = doy - (153n * mp + 2n) / 5n + 1n
	const month = mp < 10n ? mp + 3n : mp - 9n
	return [yoe + era * 400n + (month <= 2n ? 1n : 0n), month, day]
}

const padded = (n: bigint, width: number): string => Str.padStart(width, "0")(n.toString())

const dateOf = (days: bigint): string => {
	const [year, month, day] = civil(days)
	return `${padded(year, 4)}-${padded(month, 2)}-${padded(day, 2)}`
}

/** Microseconds since the Unix epoch as `YYYY-MM-DD HH:MM:SS.ffffff` (UTC, no time zone). */
const isoOf = (micros: bigint): string => {
	const days = (micros >= 0n ? micros : micros - microsPerDay + 1n) / microsPerDay
	const inDay = micros - days * microsPerDay
	const seconds = inDay / 1_000_000n
	return `${dateOf(days)} ${padded(seconds / 3600n, 2)}:${padded((seconds / 60n) % 60n, 2)}:${padded(seconds % 60n, 2)}.${padded(inDay % 1_000_000n, 6)}`
}

const floatText = (value: number): string =>
	Number.isNaN(value)
		? "NaN"
		: value === Number.POSITIVE_INFINITY
			? "Infinity"
			: value === Number.NEGATIVE_INFINITY
				? "-Infinity"
				: String(value)

const uuidShape = (value: string): boolean =>
	value.length === 36 &&
	Arr.every(Arr.range(0, 35), (i) => {
		const ch = value[i] ?? ""
		return i === 8 || i === 13 || i === 18 || i === 23
			? ch === "-"
			: (ch >= "0" && ch <= "9") || (ch >= "a" && ch <= "f")
	})

/**
 * A scalar's parameter text, as an encoder binds it and as a key or a cursor holds it: what `keyOf` and `cursorOf`
 * build from decoded values, outside any encoder.
 */
export const keyPart = Object.freeze({
	text: (value: string): string => value,
	int2: (value: number): string => String(value),
	int4: (value: number): string => String(value),
	int8: (value: bigint): string => value.toString(),
	float4: floatText,
	float8: floatText,
	numeric: (value: string): string => value,
	numericIntegral: (value: bigint): string => value.toString(),
	bool: (value: boolean): string => (value ? "t" : "f"),
	date: (days: number): string => dateOf(BigInt(days)),
	timestamp: isoOf,
	uuid: (value: string): string => value,
	inet: (value: string): string => value,
	cidr: (value: string): string => value,
	money: (value: string): string => value,
	bytea: (value: Uint8Array): string => `\\x${value.toHex()}`,
	sha256: (value: Uint8Array): string => `\\x${value.toHex()}`
})

/** The checks of one scalar, the same for a parameter and a COPY field: each returns the checked value. */
export interface Checked {
	readonly text: (value: string, maxBytes: number, path: ReadonlyArray<string>) => string
	readonly textNfc: (value: string, maxBytes: number, path: ReadonlyArray<string>) => string
	readonly int2: (value: number, path: ReadonlyArray<string>) => number
	readonly int4: (value: number, path: ReadonlyArray<string>) => number
	readonly int8: (value: bigint, path: ReadonlyArray<string>) => bigint
	readonly float4: (value: number, path: ReadonlyArray<string>) => number
	readonly float8: (value: number, path: ReadonlyArray<string>) => number
	readonly numeric: (
		value: string,
		precision: number,
		scale: number,
		path: ReadonlyArray<string>
	) => string
	readonly numericAny: (value: string, path: ReadonlyArray<string>) => string
	/** An integral numeric: any integer, of no size bound, exact (no typmod; scale 0). */
	readonly numericIntegral: (value: bigint, path: ReadonlyArray<string>) => bigint
	readonly bool: (value: boolean, path: ReadonlyArray<string>) => boolean
	readonly date: (value: number, path: ReadonlyArray<string>) => number
	readonly timestamp: (value: bigint, path: ReadonlyArray<string>) => bigint
	readonly uuid: (value: string, path: ReadonlyArray<string>) => string
	readonly inet: (value: string, path: ReadonlyArray<string>) => string
	readonly cidr: (value: string, path: ReadonlyArray<string>) => string
	readonly money: (value: string, path: ReadonlyArray<string>) => string
	readonly bytea: (value: Uint8Array, maxBytes: number, path: ReadonlyArray<string>) => Uint8Array
	readonly sha256: (value: Uint8Array, path: ReadonlyArray<string>) => Uint8Array
	/** Charges `bytes` against the budget at `path`. */
	readonly charge: (bytes: number, path: ReadonlyArray<string>) => void
}

const integerIn =
	(low: number, high: number, what: string) =>
	(value: number, path: ReadonlyArray<string>): number =>
		Number.isInteger(value) && value >= low && value <= high ? value : refuse(path, what)

/** `digits` past its leading zeros. */
const withoutLeadingZeros = (digits: string): string => {
	let first = 0
	while (first < digits.length && digits[first] === "0") {
		first++
	}
	return Str.slice(first)(digits)
}

/**
 * Whether a finite decimal fits numeric(p,s) exactly, as PostgreSQL 19 stores it without rounding: its value is an
 * integer N times 10^-s with N of at most p digits. Under s >= 0 the text holds at most s fraction digits (trailing zeros
 * count: a value is refused, never rounded to fit); under s < 0 it holds none and its integer part ends in -s zeros.
 */
const fitsNumeric = (value: string, precision: number, scale: number): boolean => {
	const unsigned = Str.startsWith("-")(value) ? Str.slice(1)(value) : value
	const [whole, fraction] = Option.match(Str.indexOf(".")(unsigned), {
		onNone: () => [unsigned, ""],
		onSome: (point) => [Str.slice(0, point)(unsigned), Str.slice(point + 1)(unsigned)]
	})
	const significant = withoutLeadingZeros(whole + fraction)
	if (scale >= 0) {
		return (
			fraction.length <= scale &&
			(significant.length === 0 || significant.length + scale - fraction.length <= precision)
		)
	}
	const integer = withoutLeadingZeros(whole)
	return (
		fraction.length === 0 &&
		(integer.length === 0 ||
			(Str.endsWith(Str.repeat(-scale)("0"))(integer) && integer.length + scale <= precision))
	)
}

/** `value` when it is a finite decimal's text, else refused at `path`. */
const finiteDecimal = (value: string, path: ReadonlyArray<string>): string => {
	try {
		return wire.numeric(value)
	} catch {
		return refuse(path, "a finite decimal")
	}
}

/** The scalar checks under one budget of input bytes: every byte a value binds counts against it. */
export const checkedWithin = (budget: { spent: number; readonly max: number }): Checked => {
	const spend = <A>(value: A, bytes: number, path: ReadonlyArray<string>): A => {
		budget.spent += bytes
		return budget.spent > budget.max
			? refuse(path, `the input is past its ${budget.max} bytes`)
			: value
	}
	const bounded = (value: string, maxBytes: number, path: ReadonlyArray<string>): string => {
		const bytes = utf8Length(value)
		return bytes > maxBytes
			? refuse(path, `at most ${maxBytes} UTF-8 bytes`)
			: spend(value, bytes, path)
	}
	const sized = (value: string, path: ReadonlyArray<string>): string =>
		spend(value, utf8Length(value), path)
	const checked: Checked = {
		charge: (bytes, path) => {
			spend(undefined, bytes, path)
		},
		text: (value, maxBytes, path) =>
			isNfc(value) ? bounded(value, maxBytes, path) : refuse(path, "a well-formed NFC text"),
		textNfc: (value, maxBytes, path) => bounded(value, maxBytes, path),
		int2: (value, path) => spend(integerIn(-32_768, 32_767, "an int2")(value, path), 2, path),
		int4: (value, path) =>
			spend(integerIn(-2_147_483_648, 2_147_483_647, "an int4")(value, path), 4, path),
		int8: (value, path) =>
			value < -(2n ** 63n) || value >= 2n ** 63n ? refuse(path, "an int8") : spend(value, 8, path),
		float4: (value, path) => spend(value, 4, path),
		float8: (value, path) => spend(value, 8, path),
		numeric: (value, precision, scale, path) =>
			fitsNumeric(finiteDecimal(value, path), precision, scale)
				? sized(value, path)
				: refuse(path, `a numeric(${precision},${scale})`),
		numericAny: (value, path) => sized(finiteDecimal(value, path), path),
		numericIntegral: (value, path) => spend(value, value.toString().length, path),
		bool: (value, path) => spend(value, 1, path),
		date: (value, path) =>
			spend(integerIn(-2_147_483_648, 2_147_483_647, "a day count")(value, path), 4, path),
		timestamp: (value, path) => spend(value, 8, path),
		uuid: (value, path) =>
			uuidShape(value) ? spend(value, 16, path) : refuse(path, "a lower-case hyphenated uuid"),
		inet: (value, path) => sized(value, path),
		cidr: (value, path) => sized(value, path),
		money: (value, path) => sized(value, path),
		bytea: (value, maxBytes, path) =>
			value.length > maxBytes
				? refuse(path, `at most ${maxBytes} bytes`)
				: spend(value, value.length, path),
		sha256: (value, path) =>
			value.length === 32 ? spend(value, 32, path) : refuse(path, "a 32-byte SHA-256 digest")
	}
	return checked
}

/** The checks an encoder makes and the parameters it builds: each scalar's parameter text (bytes for bytea). */
export interface Check {
	readonly text: (value: string, maxBytes: number, path: ReadonlyArray<string>) => string
	readonly textNfc: (value: string, maxBytes: number, path: ReadonlyArray<string>) => string
	readonly int2: (value: number, path: ReadonlyArray<string>) => string
	readonly int4: (value: number, path: ReadonlyArray<string>) => string
	readonly int8: (value: bigint, path: ReadonlyArray<string>) => string
	readonly float4: (value: number, path: ReadonlyArray<string>) => string
	readonly float8: (value: number, path: ReadonlyArray<string>) => string
	readonly numeric: (
		value: string,
		precision: number,
		scale: number,
		path: ReadonlyArray<string>
	) => string
	readonly numericAny: (value: string, path: ReadonlyArray<string>) => string
	readonly numericIntegral: (value: bigint, path: ReadonlyArray<string>) => string
	readonly bool: (value: boolean, path: ReadonlyArray<string>) => string
	readonly date: (value: number, path: ReadonlyArray<string>) => string
	readonly timestamp: (value: bigint, path: ReadonlyArray<string>) => string
	readonly uuid: (value: string, path: ReadonlyArray<string>) => string
	readonly inet: (value: string, path: ReadonlyArray<string>) => string
	readonly cidr: (value: string, path: ReadonlyArray<string>) => string
	readonly money: (value: string, path: ReadonlyArray<string>) => string
	/** Bytes, at most `maxBytes`, bound in binary. */
	readonly bytea: (value: Uint8Array, maxBytes: number, path: ReadonlyArray<string>) => Uint8Array
	readonly sha256: (value: Uint8Array, path: ReadonlyArray<string>) => Uint8Array
	/** Bytes as their text form (`\x` hex), for a field of a literal. */
	readonly byteaText: (value: Uint8Array, maxBytes: number, path: ReadonlyArray<string>) => string
	/** A digest as its text form (`\x` hex), for a field of a literal. */
	readonly sha256Text: (value: Uint8Array, path: ReadonlyArray<string>) => string
	/** A composite literal of its fields' texts. */
	readonly record: (fields: ReadonlyArray<string>) => string
	/** An array literal of its elements' texts, each element's refusals at `path` and its index. */
	readonly array: <A>(
		values: ReadonlyArray<A>,
		path: ReadonlyArray<string>,
		element: (value: A, c: Check, path: ReadonlyArray<string>) => string
	) => string
	/** A sum value's composite literal, dispatched by its `tag` to its arm's fields. */
	readonly sumOf: <V extends { readonly tag: string }>(
		value: V,
		arms: {
			readonly [T in V["tag"]]: (
				arm: Extract<V, { readonly tag: T }>,
				c: Check
			) => ReadonlyArray<string>
		}
	) => string
	/** A relation input: the composite-array literal of its rows' fields. */
	readonly rows: <A>(
		rows: ReadonlyArray<A>,
		path: ReadonlyArray<string>,
		fields: (row: A, c: Check, path: ReadonlyArray<string>) => ReadonlyArray<string>
	) => string
	/** A page's row limit: its size and one more, so the runtime knows whether more follow. */
	readonly limit: (size: number) => string
	/** Part `k` of an After or Before page's cursor; a page start without a cursor is refused at `from`. */
	readonly after: (from: BidirectionalFrom, k: number) => string
	/** A positioned page's first position to read: `first` for First, the cursor's position for After. */
	readonly position: (from: BidirectionalFrom, first: bigint) => string
}

/** The fields of a sum value's arm: the arm its tag names, applied to it. */
const armFields = (
	arms: object,
	value: { readonly tag: string },
	c: Check
): ReadonlyArray<string> => {
	const arm: unknown = Reflect.get(arms, value.tag)
	if (typeof arm !== "function") {
		throw wire.unreadable(`no arm ${value.tag}`)
	}
	const fields: unknown = Reflect.apply(arm, undefined, [value, c])
	if (!Arr.isArray(fields)) {
		throw wire.unreadable(`the arm ${value.tag} answered no fields`)
	}
	return Arr.map(fields, (f): string => {
		if (typeof f !== "string") {
			throw wire.unreadable(`a field of ${value.tag} is no text`)
		}
		return f
	})
}

const checkWithin = (budget: { spent: number; readonly max: number }): Check => {
	const v = checkedWithin(budget)
	/**
	 * A literal of its parts, its own bytes (parentheses, braces, quotes, escapes, commas) charged against the budget:
	 * each part was charged when it was checked, so the literal costs what it adds to them.
	 */
	const literal = (
		print: (parts: ReadonlyArray<string>) => string,
		parts: ReadonlyArray<string>,
		path: ReadonlyArray<string>
	): string => {
		const text = print(parts)
		v.charge(utf8Length(text) - Arr.reduce(parts, 0, (n, part) => n + utf8Length(part)), path)
		return text
	}
	const c: Check = {
		text: v.text,
		textNfc: v.textNfc,
		int2: (value, path) => keyPart.int2(v.int2(value, path)),
		int4: (value, path) => keyPart.int4(v.int4(value, path)),
		int8: (value, path) => keyPart.int8(v.int8(value, path)),
		float4: (value, path) => keyPart.float4(v.float4(value, path)),
		float8: (value, path) => keyPart.float8(v.float8(value, path)),
		numeric: v.numeric,
		numericAny: v.numericAny,
		numericIntegral: (value, path) => keyPart.numericIntegral(v.numericIntegral(value, path)),
		bool: (value, path) => keyPart.bool(v.bool(value, path)),
		date: (value, path) => keyPart.date(v.date(value, path)),
		timestamp: (value, path) => keyPart.timestamp(v.timestamp(value, path)),
		uuid: v.uuid,
		inet: v.inet,
		cidr: v.cidr,
		money: v.money,
		bytea: v.bytea,
		sha256: v.sha256,
		byteaText: (value, maxBytes, path) => keyPart.bytea(v.bytea(value, maxBytes, path)),
		sha256Text: (value, path) => keyPart.sha256(v.sha256(value, path)),
		record: (fields) => literal(wire.recordLiteral, fields, []),
		array: (values, path, element) =>
			literal(
				wire.arrayLiteral,
				Arr.map(values, (value, i) => element(value, c, Arr.append(path, String(i)))),
				path
			),
		sumOf: (value, arms) =>
			literal(
				wire.recordLiteral,
				Arr.prepend(armFields(arms, value, c), c.textNfc(value.tag, Number.MAX_SAFE_INTEGER, [])),
				[]
			),
		rows: (rows, path, fields) =>
			literal(
				wire.arrayLiteral,
				Arr.map(rows, (row, i) => c.record(fields(row, c, Arr.append(path, String(i))))),
				path
			),
		limit: (size) => String(size + 1),
		after: (from, k) =>
			from.tag === "After" || from.tag === "Before"
				? Option.getOrElse(Arr.get(cursorParts(from.cursor), k), () =>
						refuse(["from"], `a cursor of part ${k}`)
					)
				: refuse(["from"], "a page start with a cursor"),
		position: (from, first) => (from.tag === "First" ? first.toString() : c.after(from, 0))
	}
	return c
}

/** Runs `build` under a fresh budget; its first refusal answers InputRefused. */
export const refusing = <P, C>(
	maxBytes: number,
	within: (budget: { spent: number; readonly max: number }) => C,
	build: (c: C) => P
): Encoded<P> => {
	try {
		return { tag: "Encoded", value: build(within({ spent: 0, max: maxBytes })) }
	} catch (thrown) {
		if (thrown instanceof Refusal) {
			return { tag: "InputRefused", fault: thrown.fault }
		}
		throw thrown
	}
}

/** An encoder: `build` binds the parameters under the checks; the first refusal answers InputRefused. */
export const encode = <P>(maxBytes: number, build: (c: Check) => P): Encoded<P> =>
	refusing(maxBytes, checkWithin, build)

/** The encoder of a statement with no parameters. */
export const noParams = (_input: unknown): Encoded<ReadonlyArray<Param>> => ({
	tag: "Encoded",
	value: []
})

/** The checks of a PGCOPY field: the same as an encoder's, each answering the value's binary form. */
export interface CopyCheck {
	readonly text: (value: string, maxBytes: number, path: ReadonlyArray<string>) => Uint8Array
	readonly textNfc: (value: string, maxBytes: number, path: ReadonlyArray<string>) => Uint8Array
	readonly int2: (value: number, path: ReadonlyArray<string>) => Uint8Array
	readonly int4: (value: number, path: ReadonlyArray<string>) => Uint8Array
	readonly int8: (value: bigint, path: ReadonlyArray<string>) => Uint8Array
	readonly float4: (value: number, path: ReadonlyArray<string>) => Uint8Array
	readonly float8: (value: number, path: ReadonlyArray<string>) => Uint8Array
	readonly numeric: (
		value: string,
		precision: number,
		scale: number,
		path: ReadonlyArray<string>
	) => Uint8Array
	readonly numericAny: (value: string, path: ReadonlyArray<string>) => Uint8Array
	readonly numericIntegral: (value: bigint, path: ReadonlyArray<string>) => Uint8Array
	readonly bool: (value: boolean, path: ReadonlyArray<string>) => Uint8Array
	readonly date: (value: number, path: ReadonlyArray<string>) => Uint8Array
	readonly timestamp: (value: bigint, path: ReadonlyArray<string>) => Uint8Array
	readonly uuid: (value: string, path: ReadonlyArray<string>) => Uint8Array
	readonly bytea: (value: Uint8Array, maxBytes: number, path: ReadonlyArray<string>) => Uint8Array
	readonly sha256: (value: Uint8Array, path: ReadonlyArray<string>) => Uint8Array
}

const copyCheckWithin = (budget: { spent: number; readonly max: number }): CopyCheck => {
	const v = checkedWithin(budget)
	return {
		text: (value, maxBytes, path) => wire.writeText(v.text(value, maxBytes, path)),
		textNfc: (value, maxBytes, path) => wire.writeText(v.textNfc(value, maxBytes, path)),
		int2: (value, path) => wire.writeInt2(v.int2(value, path)),
		int4: (value, path) => wire.writeInt4(v.int4(value, path)),
		int8: (value, path) => wire.writeInt8(v.int8(value, path)),
		float4: (value, path) => wire.writeFloat4(v.float4(value, path)),
		float8: (value, path) => wire.writeFloat8(v.float8(value, path)),
		numeric: (value, precision, scale, path) =>
			wire.writeNumeric(v.numeric(value, precision, scale, path)),
		numericAny: (value, path) => wire.writeNumeric(v.numericAny(value, path)),
		numericIntegral: (value, path) =>
			wire.writeNumeric(keyPart.numericIntegral(v.numericIntegral(value, path))),
		bool: (value, path) => wire.writeBool(v.bool(value, path)),
		date: (value, path) => wire.writeDate(v.date(value, path)),
		timestamp: (value, path) => wire.writeTimestamp(v.timestamp(value, path)),
		uuid: (value, path) => wire.writeUuid(v.uuid(value, path)),
		bytea: v.bytea,
		sha256: v.sha256
	}
}

/** The PGCOPY stream of `rows` a load COPYs in, each row's fields checked and bound in binary by `cells`. */
export const copy = <A>(
	rows: Iterable<A>,
	maxBytes: number,
	cells: (row: A, c: CopyCheck) => ReadonlyArray<Uint8Array>
): Encoded<Iterable<Uint8Array>> =>
	refusing(maxBytes, copyCheckWithin, (c): Iterable<Uint8Array> =>
		Arr.append(
			Arr.prepend(
				Arr.map(Arr.fromIterable(rows), (row) => wire.copyTuple(cells(row, c))),
				wire.copyHeader
			),
			wire.copyTrailer
		)
	)

/** A positioned page's cursor after the row at `position`: the next position to read. */
export const nextPosition = (position: bigint): string => cursor([(position + 1n).toString()])

/** A key's text: a composite literal of its columns' texts (what `keyOf` answers and a live read's refresh binds). */
export const keyText = (texts: ReadonlyArray<string>): string => wire.recordLiteral(texts)

/** A page cursor: its key columns' texts, base64url of their array literal (opaque and URL-safe). */
export const cursor = (texts: ReadonlyArray<string>): string =>
	wire.writeText(wire.arrayLiteral(texts)).toBase64({ alphabet: "base64url", omitPadding: true })

/** A page cursor's key columns' texts. */
export const cursorParts = (text: string): ReadonlyArray<string> => {
	const decoded = utf8Text(Uint8Array.fromBase64(text, { alphabet: "base64url" }))
	if (decoded === undefined) {
		throw wire.unreadable("a cursor is no UTF-8")
	}
	return wire.array(decoded)
}

/**
 * The violating keys a checked constraint's error DETAIL carries: the compiler's write functions raise them as one
 * array literal of key texts.
 */
export const detailKeys = (detail: string): ReadonlyArray<string> => wire.array(detail)

/** The first path at which `actual` departs from `expected`, every member and item of `expected` held by `actual`, or none. */
const departure = (expected: Json, actual: Json, where: string): Option.Option<string> => {
	if (isObject(expected)) {
		if (!isObject(actual)) {
			return Option.some(`${where}: an object`)
		}
		return Arr.findFirst(
			Arr.map(Arr.fromIterable(expected.members), ([key, value]) =>
				Option.match(Option.fromUndefinedOr(actual.members.get(key)), {
					onNone: () => Option.some(`${where}.${key}: missing`),
					onSome: (member) => departure(value, member, `${where}.${key}`)
				})
			),
			Option.isSome
		).pipe(Option.flatten)
	}
	if (isArray(expected)) {
		if (!isArray(actual) || actual.items.length !== expected.items.length) {
			return Option.some(`${where}: ${expected.items.length} items`)
		}
		return Arr.findFirst(
			Arr.map(expected.items, (item, i) =>
				departure(item, actual.items[i] ?? false, `${where}[${i}]`)
			),
			Option.isSome
		).pipe(Option.flatten)
	}
	return writeJson(expected) === writeJson(actual)
		? Option.none()
		: Option.some(`${where}: ${writeJson(expected)}`)
}

/**
 * The one read a verifier's lease answers after the login's prologue ran with a case's role and advice, before it plans:
 * the role it plans as, `plan_cache_mode`, and the advice set, the settings a program call's plan is made under (a case's
 * `bound` decides the row).
 */
export const bindingRead =
	"SELECT current_user::text, current_setting('plan_cache_mode'), current_setting('pg_plan_advice.advice')"

/** The prologue's advice text of a case's advice: its text, or the empty text that supplies none. */
export const adviceText = (advice: CaseAdvice): string =>
	advice.tag === "Advised" ? advice.text : ""

/**
 * pg_plan_advice's feedback in an EXPLAIN document, one line `ITEM /* flags *\/` per supplied item
 * (pgpa_trove_append_flags): each item and whether it was applied as written, its flags
 * exactly "matched" (PostgreSQL 19.0 contrib/pg_plan_advice pgpa_trove_append_flags: "partially matched", "not
 * matched", and any "inapplicable", "conflicting" or "failed" beside "matched", are not); none when the document
 * reports no supplied advice.
 */
const feedbackOf = (
	first: Json
): ReadonlyArray<{ readonly item: string; readonly applied: boolean }> => {
	const supplied = isObject(first) ? first.members.get("Supplied Plan Advice") : undefined
	if (supplied === undefined) {
		return []
	}
	if (typeof supplied !== "string") {
		throw wire.unreadable("Supplied Plan Advice is a text")
	}
	return Arr.map(
		Arr.filter(Str.split(supplied, "\n"), (line) => line !== ""),
		(line) => {
			const flags = Option.flatMap(Str.lastIndexOf(" /* ")(line), (open) =>
				Str.endsWith(" */")(line) ? Option.some(Str.slice(open + 4, -3)(line)) : Option.none()
			)
			return Option.match(flags, {
				onNone: () => {
					throw wire.unreadable(`a Supplied Plan Advice line reads ITEM /* flags */, not ${line}`)
				},
				onSome: (f) => ({ item: line, applied: f === "matched" })
			})
		}
	)
}

/**
 * A verifier case, bound once (program.ts VerifyCase): its statement, role, advice, PREPARE and EXPLAIN texts, and the
 * plan the compiler chose (`expected`, the plan document EXPLAIN (FORMAT JSON) names it, holding only what the compiler
 * decided: node types, relations, indexes, join order), every member of which must stand in the actual plan.
 */
export const verifyCase = (spec: {
	readonly statement: string
	readonly role: string
	readonly advice: CaseAdvice
	readonly prepare: string
	readonly explain: string
	readonly expected: Json
}): VerifyCase => {
	const bound = (row: Cells): Binding => {
		const [role, planCache, advice] = [row[0] ?? "", row[1] ?? "", row[2] ?? ""]
		const differs = Arr.filter(
			[
				role === spec.role ? "" : `role ${role}, not ${spec.role}`,
				planCache === "force_generic_plan"
					? ""
					: `plan_cache_mode ${planCache}, not force_generic_plan`,
				advice === adviceText(spec.advice)
					? ""
					: `pg_plan_advice.advice [${advice}], not [${adviceText(spec.advice)}]`
			],
			(d) => d !== ""
		)
		return Arr.isReadonlyArrayNonEmpty(differs)
			? { tag: "SettingsDiffer", detail: Arr.join(differs, "; ") }
			: { tag: "Bound" }
	}
	const verdictOf = (mode: PlanAdviceMode, explain: string): PlanVerdict => {
		const read = readJson(explain)
		const first: Json =
			read.tag === "Read" && isArray(read.value)
				? Arr.head(read.value.items).pipe(Option.getOrElse((): Json => false))
				: false
		const plan: Json = isObject(first)
			? Option.fromUndefinedOr(first.members.get("Plan")).pipe(Option.getOrElse((): Json => false))
			: false
		const departs = departure(spec.expected, plan, "Plan")
		if (mode === "Off") {
			return Option.match(departs, {
				onNone: (): PlanVerdict => ({ tag: "Agrees" }),
				onSome: (detail): PlanVerdict => ({ tag: "Differs", detail })
			})
		}
		if (spec.advice.tag === "Unadvised") {
			return { tag: "AdviceUnsupplied", reason: "Unadvised" }
		}
		const feedback = feedbackOf(first)
		const refused = Arr.map(
			Arr.filter(feedback, (f) => !f.applied),
			(f) => f.item
		)
		if (Arr.isReadonlyArrayNonEmpty(refused)) {
			return { tag: "AdviceInapplicable", items: refused }
		}
		const applied = Arr.map(feedback, (f) => f.item)
		if (!Arr.isReadonlyArrayNonEmpty(applied)) {
			return { tag: "AdviceUnsupplied", reason: "Unreported" }
		}
		return Option.match(departs, {
			onNone: (): PlanVerdict => ({ tag: "Matched", applied }),
			onSome: (detail): PlanVerdict => ({ tag: "NotMatched", detail })
		})
	}
	return {
		statement: spec.statement,
		role: spec.role,
		advice: spec.advice,
		prepare: spec.prepare,
		explain: spec.explain,
		bound,
		verdictOf
	}
}
