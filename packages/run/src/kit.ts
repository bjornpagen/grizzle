import { utf8Text } from "@bjornpagen/grizzle-text/decode"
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
import type { Cells, Encoded, InputFault, Param } from "#run/program.ts"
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

/** A sum type's composite text, its field 0 the tag: the arm of the tag, given the remaining fields. */
export const sum = <A>(
	cell: string,
	arms: Readonly<Record<string, (fields: ReadonlyArray<string>) => A>>
): A => {
	const [tag = "", ...fields] = wire.record(cell)
	const arm = arms[tag]
	if (arm === undefined) {
		throw wire.unreadable(`no arm ${tag}`)
	}
	return arm(fields)
}

/** A SHA-256 digest's `bytea` text: exactly 32 bytes. */
export const sha256 = (cell: string): Uint8Array => {
	const bytes = wire.bytea(cell)
	if (bytes.length !== 32) {
		throw wire.unreadable(`a SHA-256 digest is 32 bytes, not ${bytes.length}`)
	}
	return bytes
}

/** An encoder's refusal, thrown inside `encode` and answered as InputRefused. */
class Refusal extends Data.TaggedError("Refusal")<{ readonly fault: InputFault }> {}

const refuse = (path: ReadonlyArray<string>, fault: string): never => {
	throw new Refusal({ fault: { path, fault } })
}

/** Whether `text` is NFC: its own normal form (well-formed first; never normalized, only refused). */
const isNfc = (text: string): boolean => text.isWellFormed() && text === Str.normalize("NFC")(text)

/** The checks an encoder makes and the parameters it builds, every byte counted against the input's budget. */
export interface Check {
	/** A text: well-formed, NFC (refused, never normalized), at most `maxBytes` UTF-8 bytes. */
	readonly text: (value: string, maxBytes: number, path: ReadonlyArray<string>) => string
	/** A text the compiler proved NFC: its byte bound alone. */
	readonly textNfc: (value: string, maxBytes: number, path: ReadonlyArray<string>) => string
	readonly int8: (value: bigint, path: ReadonlyArray<string>) => string
	/** A finite decimal text. */
	readonly numeric: (value: string, path: ReadonlyArray<string>) => string
	readonly bool: (value: boolean, path: ReadonlyArray<string>) => string
	/** A transaction-time timestamp, microseconds since the Unix epoch, as ISO text. */
	readonly timestamp: (value: bigint, path: ReadonlyArray<string>) => string
	/** Bytes, at most `maxBytes`, bound in binary. */
	readonly bytea: (value: Uint8Array, maxBytes: number, path: ReadonlyArray<string>) => Uint8Array
	readonly sha256: (value: Uint8Array, path: ReadonlyArray<string>) => Uint8Array
	/** A composite literal of its fields' texts. */
	readonly record: (fields: ReadonlyArray<string>) => string
	/** An array literal of its elements' texts. */
	readonly array: (elements: ReadonlyArray<string>) => string
	/** A sum's composite literal: its tag, then the arm's fields. */
	readonly sum: (tag: string, fields: ReadonlyArray<string>) => string
	/** A relation input: the composite-array literal of its rows' fields. */
	readonly rows: <A>(
		rows: ReadonlyArray<A>,
		fields: (row: A, c: Check) => ReadonlyArray<string>
	) => string
	/** A page's row limit: its size and one more, so the runtime knows whether more follow. */
	readonly limit: (size: number) => string
}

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

/** Microseconds since the Unix epoch as `YYYY-MM-DD HH:MM:SS.ffffff` (UTC, no time zone). */
const isoOf = (micros: bigint): string => {
	const days = (micros >= 0n ? micros : micros - microsPerDay + 1n) / microsPerDay
	const inDay = micros - days * microsPerDay
	const [year, month, day] = civil(days)
	const seconds = inDay / 1_000_000n
	return `${padded(year, 4)}-${padded(month, 2)}-${padded(day, 2)} ${padded(seconds / 3600n, 2)}:${padded((seconds / 60n) % 60n, 2)}:${padded(seconds % 60n, 2)}.${padded(inDay % 1_000_000n, 6)}`
}

const checkWithin = (budget: { spent: number; readonly max: number }): Check => {
	const spend = (bytes: number, path: ReadonlyArray<string>): void => {
		budget.spent += bytes
		if (budget.spent > budget.max) {
			refuse(path, `the input is past its ${budget.max} bytes`)
		}
	}
	const bounded = (value: string, maxBytes: number, path: ReadonlyArray<string>): string => {
		const bytes = utf8Length(value)
		if (bytes > maxBytes) {
			refuse(path, `at most ${maxBytes} UTF-8 bytes`)
		}
		spend(bytes, path)
		return value
	}
	const c: Check = {
		text: (value, maxBytes, path) =>
			isNfc(value) ? bounded(value, maxBytes, path) : refuse(path, "a well-formed NFC text"),
		textNfc: (value, maxBytes, path) => bounded(value, maxBytes, path),
		int8: (value, path) =>
			value < -(2n ** 63n) || value >= 2n ** 63n
				? refuse(path, "an int8")
				: bounded(value.toString(), 20, path),
		numeric: (value, path) => {
			try {
				wire.numeric(value)
			} catch {
				refuse(path, "a finite decimal")
			}
			return bounded(value, Number.MAX_SAFE_INTEGER, path)
		},
		bool: (value, path) => bounded(value ? "t" : "f", 1, path),
		timestamp: (value, path) => bounded(isoOf(value), 32, path),
		bytea: (value, maxBytes, path) => {
			if (value.length > maxBytes) {
				refuse(path, `at most ${maxBytes} bytes`)
			}
			spend(value.length, path)
			return value
		},
		sha256: (value, path) =>
			value.length === 32 ? c.bytea(value, 32, path) : refuse(path, "a 32-byte SHA-256 digest"),
		record: wire.recordLiteral,
		array: wire.arrayLiteral,
		sum: (tag, fields) => wire.recordLiteral([tag, ...fields]),
		rows: (rows, fields) =>
			wire.arrayLiteral(Arr.map(rows, (row) => wire.recordLiteral(fields(row, c)))),
		limit: (size) => String(size + 1)
	}
	return c
}

/** An encoder: `build` binds the parameters under the checks; the first refusal answers InputRefused. */
export const encode = <P>(maxBytes: number, build: (c: Check) => P): Encoded<P> => {
	try {
		return { tag: "Encoded", value: build(checkWithin({ spent: 0, max: maxBytes })) }
	} catch (thrown) {
		if (thrown instanceof Refusal) {
			return { tag: "InputRefused", fault: thrown.fault }
		}
		throw thrown
	}
}

/** The encoder of a statement with no parameters. */
export const noParams = (_input: unknown): Encoded<ReadonlyArray<Param>> => ({
	tag: "Encoded",
	value: []
})

/** The PGCOPY stream of `rows` a load COPYs in, each row's fields checked and bound by `cells`. */
export const copy = <A>(
	rows: Iterable<A>,
	maxBytes: number,
	cells: (row: A, c: Check) => ReadonlyArray<Uint8Array>
): Encoded<Iterable<Uint8Array>> =>
	encode(maxBytes, (c): Iterable<Uint8Array> =>
		Arr.append(
			Arr.prepend(
				Arr.map(Arr.fromIterable(rows), (row) => wire.copyTuple(cells(row, c))),
				wire.copyHeader
			),
			wire.copyTrailer
		)
	)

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
