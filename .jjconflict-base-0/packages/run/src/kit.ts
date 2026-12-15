<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { utf8Text } from "@bjornpagen/grizzle-text/decode"
=======
import { Decimal } from "@bjornpagen/grizzle-text/decimal"
import { utf8Chunks, utf8Text } from "@bjornpagen/grizzle-text/decode"
import { Sha256 } from "@bjornpagen/grizzle-text/digest"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { Decimal } from "@bjornpagen/grizzle-text/decimal"
import { utf8Chunks, utf8Text } from "@bjornpagen/grizzle-text/decode"
import { Sha256 } from "@bjornpagen/grizzle-text/digest"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { Decimal } from "@bjornpagen/grizzle-text/decimal"
import { utf8Chunks, utf8Text } from "@bjornpagen/grizzle-text/decode"
import { Sha256 } from "@bjornpagen/grizzle-text/digest"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { Decimal } from "@bjornpagen/grizzle-text/decimal"
import { utf8Chunks, utf8Text } from "@bjornpagen/grizzle-text/decode"
import { Sha256 } from "@bjornpagen/grizzle-text/digest"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { Array as Arr, Data, Option, String as Str } from "effect"
=======
import { Array as Arr, Data, Option, Record as Rec, String as Str } from "effect"
import * as calendar from "#run/calendar.ts"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import { Array as Arr, Data, Option, Record as Rec, String as Str } from "effect"
import * as calendar from "#run/calendar.ts"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import { Array as Arr, Data, Option, Record as Rec, String as Str } from "effect"
import * as calendar from "#run/calendar.ts"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import { Array as Arr, Data, Option, Record as Rec, String as Str } from "effect"
import * as calendar from "#run/calendar.ts"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import type {
	BidirectionalFrom,
	Cells,
	Encoded,
	InputFault,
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
	Level,
	Levels,
	Nest,
	NonEmpty,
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
	Param,
	PlanAdviceMode,
	PlanVerdict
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
 * An enumeration's handle, by its enumeration code's text (`names` the enumerated type's live handles by their codes' texts): a code
 * no live handle holds is a defect (the enumerated type's domain admits only live codes).
 */
export const handleOf = <H extends string>(cell: string, names: Readonly<Record<string, H>>): H =>
	Option.getOrThrowWith(Rec.get(names, cell), () =>
		wire.unreadable(`the enumeration code ${cell} names no live handle`)
	)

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
/** The one row of a read of cardinality One, decoded: no row or more than one is a defect of the module. */
export const one = <A>(rows: ReadonlyArray<Cells>, decode: (row: Cells) => A): A => {
	const [first, ...rest] = rows
	if (first === undefined || rest.length > 0) {
		throw wire.unreadable(`a read of One answered ${rows.length} rows`)
	}
	return decode(first)
}

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * A child of cardinality One that does not hold exactly one row for a parent row: the compiler proved it does (a One
 * child is a dependent join its builder proved total and functional), so this is a defect of the module or the server,
 * never a value: no output holds `undefined` in its place.
 */
export class ChildNotOne extends Data.TaggedError("ChildNotOne")<{
	/** The child's position among its parent's children. */
	readonly child: number
	/** The parent row's position in its level. */
	readonly parent: number
	/** How many rows the child answered for it. */
	readonly rows: number
}> {}

/** Child `j` of a level, which the module states with the level's statement: an absent one is a defect. */
const nestAt = (level: Level, j: number): Nest =>
	Option.getOrThrowWith(Arr.get(level.kids, j), () =>
		wire.unreadable(`a level of ${level.kids.length} children has no child ${j}`)
	)

/** Where parent row `n`'s rows of a nest start and end. */
const span = (nest: Nest, n: number): readonly [number, number] => {
	const from = nest.starts[n]
	const to = nest.starts[n + 1]
	if (from === undefined || to === undefined) {
		throw wire.unreadable(`a child grouped ${nest.starts.length - 1} parent rows, not row ${n}`)
	}
	return [from, to]
}

/** The row at `m` of a level, which its nest's starts bound. */
const rowAt = (level: Level, m: number): Cells =>
	Option.getOrThrowWith(Arr.get(level.rows, m), () =>
		wire.unreadable(`a level of ${level.rows.length} rows has no row ${m}`)
	)

/**
 * The rows child `j` of `level` holds for its row `n`, of a child of cardinality Many: each decoded with its position
 * and its own level (for its own children), in the child's result order.
 */
export const many = <A>(
	level: Level,
	j: number,
	n: number,
	decode: (row: Cells, m: number, level: Level) => A
): ReadonlyArray<A> => {
	const nest = nestAt(level, j)
	const [from, to] = span(nest, n)
	return Array.from({ length: to - from }, (_, k) =>
		decode(rowAt(nest.level, from + k), from + k, nest.level)
	)
}

/** The one row child `j` of `level` holds for its row `n`, of a child of cardinality One; any other count is ChildNotOne. */
export const single = <A>(
	level: Level,
	j: number,
	n: number,
	decode: (row: Cells, m: number, level: Level) => A
): A => {
	const nest = nestAt(level, j)
	const [from, to] = span(nest, n)
	if (to - from !== 1) {
		throw new ChildNotOne({ child: j, parent: n, rows: to - from })
	}
	return decode(rowAt(nest.level, from), from, nest.level)
}

/**
 * The rows of a read of cardinality AtLeastOne, decoded with their positions: the compiler proved at least one, so none
 * is a defect of the module or the server, never an empty value.
 */
export const nonEmpty = <A>(
	rows: ReadonlyArray<Cells>,
	decode: (row: Cells, m: number) => A
): NonEmpty<A> => {
	const decoded = Arr.map(rows, (row, m) => decode(row, m))
	if (!Arr.isReadonlyArrayNonEmpty(decoded)) {
		throw wire.unreadable("a read of AtLeastOne answered no row")
	}
	return decoded
}

/**
 * A child of cardinality AtLeastOne that holds no row for a parent row: the compiler proved it holds one at least, so
 * this is a defect of the module or the server, never an empty value.
 */
export class ChildEmpty extends Data.TaggedError("ChildEmpty")<{
	/** The child's position among its parent's children. */
	readonly child: number
	/** The parent row's position in its level. */
	readonly parent: number
}> {}

/** The rows child `j` of `level` holds for its row `n`, of a child of cardinality AtLeastOne; none is ChildEmpty. */
export const some = <A>(
	level: Level,
	j: number,
	n: number,
	decode: (row: Cells, m: number, level: Level) => A
): NonEmpty<A> => {
	const rows = many(level, j, n, decode)
	if (!Arr.isReadonlyArrayNonEmpty(rows)) {
		throw new ChildEmpty({ child: j, parent: n })
	}
	return rows
}

/**
 * A child statement's rows grouped by the parent row each leads with (its 1-based ordinal, cell 0), each without that
 * cell: a stable counting sort, so each parent's rows keep the statement's order and the whole grouping is O(rows +
 * parents). An ordinal outside 1..parents is a defect.
 */
export const grouped = (
	parents: number,
	rows: ReadonlyArray<Cells>
): { readonly starts: ReadonlyArray<number>; readonly rows: ReadonlyArray<Cells> } => {
	const tagged = Arr.map(rows, (row) => {
		const o = Number(at(row, 0))
		if (!Number.isSafeInteger(o) || o < 1 || o > parents) {
			throw wire.unreadable(`a child row names parent ${at(row, 0)} of ${parents}`)
		}
		return { parent: o - 1, cells: row.slice(1) }
	})
	const starts = Array.from({ length: parents + 1 }, () => 0)
	for (const t of tagged) {
		starts[t.parent + 1] = (starts[t.parent + 1] ?? 0) + 1
	}
	for (let n = 0; n < parents; n++) {
		starts[n + 1] = (starts[n + 1] ?? 0) + (starts[n] ?? 0)
	}
	const next = starts.slice(0, parents)
	const placed = Array.from({ length: rows.length }, (): Cells => [])
	for (const t of tagged) {
		const m = next[t.parent] ?? 0
		next[t.parent] = m + 1
		placed[m] = t.cells
	}
	return { starts, rows: placed }
}

/**
 * The rows of a write's read-back, which its call's one row answers as `width` arrays from column `at` on (column 0 the
 * commit mark, then each read-back's columns in the program's order): row j is every array's element j. A call answering
 * no row, too few columns or arrays of unequal lengths is a defect of the module.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
export const back = (rows: ReadonlyArray<Cells>, at: number, width: number): ReadonlyArray<Cells> => {
	const cell = (row: Cells, k: number): string =>
		Arr.get(row, k).pipe(
			Option.getOrThrowWith(() => wire.unreadable(`a write answered ${row.length} columns, none at ${k}`))
		)
	const row = Arr.get(rows, 0).pipe(Option.getOrThrowWith(() => wire.unreadable("a write answered no row")))
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const back = (
	rows: ReadonlyArray<Cells>,
	at: number,
	width: number
): ReadonlyArray<Cells> => {
	const cell = (row: Cells, k: number): string =>
		Arr.get(row, k).pipe(
			Option.getOrThrowWith(() =>
				wire.unreadable(`a write answered ${row.length} columns, none at ${k}`)
			)
		)
	const row = Arr.get(rows, 0).pipe(
		Option.getOrThrowWith(() => wire.unreadable("a write answered no row"))
	)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const columns = Arr.map(Arr.range(at, at + width - 1), (k) => wire.array(cell(row, k)))
	const count = Arr.head(columns).pipe(Option.match({ onNone: () => 0, onSome: (c) => c.length }))
	if (!Arr.every(columns, (c) => c.length === count)) {
		throw wire.unreadable("a write answered a read-back's columns of unequal lengths")
	}
	// Arr.makeBy makes at least one element, so no row is its own case
	return count === 0 ? [] : Arr.makeBy(count, (j) => Arr.map(columns, (c) => cell(c, j)))
}

/**
 * The rows of a snapshot's body `name` (a read's own, by its empty name), answered in its call's pipeline, decoded by
 * `decode`; a body the pipeline did not answer is a defect.
 */
export const body = <A>(levels: Levels, name: string, decode: (level: Level) => A): A =>
	decode(
		Option.getOrThrowWith(Option.fromNullishOr(levels.get(name)), () =>
			wire.unreadable(`a call answered no body ${name}`)
		)
	)

/**
 * A sum type's cell text (the compiler's Logical.SumCell): field 0 the tag, the code of its tags enumeration's value
 * (`names` each live code's handle), then one array per arm with fields, `slots` naming those arms in order; the tagged arm's array holds its one element, every other is empty. The arm of the tag,
 * given its element's fields (none for a fieldless arm). Its type is the one its use expects (the sum's union), never
 * inferred from one arm's, so each arm is checked against the whole sum. The arrays are the cell's storage alone: no
 * caller sees one.
 */
export const sum = <A>(
	cell: string,
	names: Readonly<Record<string, string>>,
	slots: ReadonlyArray<string>,
	arms: Readonly<Record<string, (fields: Cells) => NoInfer<A>>>
): A => {
	const [code = "", ...held] = wire.record(cell)
	const tag = handleOf(code, names)
	const arm = arms[tag]
	if (arm === undefined || held.length !== slots.length) {
		throw wire.unreadable(`no arm ${tag} of ${slots.length} slots`)
	}
	const own = slots.indexOf(tag)
	const elements = Arr.map(held, wire.array)
	Arr.forEach(elements, (es, i) => {
		if ((i === own) !== es.length > 0) {
			throw wire.unreadable(`the cell of arm ${tag} holds an arm other than its own`)
		}
	})
	return Option.match(Arr.get(elements, own), {
		onNone: () => arm([]),
		onSome: ([element, ...more]) => {
			if (element === undefined || more.length > 0) {
				throw wire.unreadable(`the arm ${tag} holds more than one element`)
			}
			return arm(wire.record(element))
		}
	})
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
}

/** A composite value's text read into its fields: `read` takes its fields' texts in order. */
export const composite = <A>(cell: string, read: (fields: Cells) => A): A => read(wire.record(cell))

/** An encoder's refusal, thrown inside `encode` and answered as InputRefused. */
class Refusal extends Data.TaggedError("Refusal")<{ readonly fault: InputFault }> {}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
/** Whether a thrown value is a reader's refusal (one `refuse` threw), which an arm reader catches to try the next arm. */
export const isRefusal = (thrown: unknown): boolean => thrown instanceof Refusal

>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
/** Whether a thrown value is a reader's refusal (one `refuse` threw), which an arm reader catches to try the next arm. */
export const isRefusal = (thrown: unknown): boolean => thrown instanceof Refusal

>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
/** Whether a thrown value is a reader's refusal (one `refuse` threw), which an arm reader catches to try the next arm. */
export const isRefusal = (thrown: unknown): boolean => thrown instanceof Refusal

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
/** Whether a thrown value is a reader's refusal (one `refuse` threw), which an arm reader catches to try the next arm. */
export const isRefusal = (thrown: unknown): boolean => thrown instanceof Refusal

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export const refuse = (path: ReadonlyArray<string>, fault: string): never => {
	throw new Refusal({ fault: { path, fault } })
}

/** Whether `text` is NFC: its own normal form (well-formed first; never normalized, only refused). */
const isNfc = (text: string): boolean => text.isWellFormed() && text === Str.normalize("NFC")(text)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	natural: (value: bigint): string => value.toString(),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	natural: (value: bigint): string => value.toString(),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	natural: (value: bigint): string => value.toString(),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	natural: (value: bigint): string => value.toString(),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	float4: floatText,
	float8: floatText,
	numeric: (value: string): string => value,
	numericIntegral: (value: bigint): string => value.toString(),
	bool: (value: boolean): string => (value ? "t" : "f"),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	date: (days: number): string => dateOf(BigInt(days)),
	timestamp: isoOf,
=======
	date: calendar.dateOf,
	timestamp: calendar.timestampOf,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	date: calendar.dateOf,
	timestamp: calendar.timestampOf,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	date: calendar.dateOf,
	timestamp: calendar.timestampOf,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	date: calendar.dateOf,
	timestamp: calendar.timestampOf,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	uuid: (value: string): string => value,
	inet: (value: string): string => value,
	cidr: (value: string): string => value,
	money: (value: string): string => value,
	bytea: (value: Uint8Array): string => `\\x${value.toHex()}`,
	sha256: (value: Uint8Array): string => `\\x${value.toHex()}`
})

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
export type ByteContent = "opaque" | "utf8"

/** Raw UTF-8 excludes U+0000. The strict reader carries incomplete scalars across chunks.
 * Discard each decoded chunk so validating a large value never keeps a second copy of it. */
const validUtf8Bytes = (bytes: Uint8Array): boolean => {
	const reader = utf8Chunks()
	const size = 64 * 1024
	for (let i = 0; i < bytes.length; i += size) {
		const part = bytes.subarray(i, i + size)
		if (part.includes(0) || reader.chunk(part) === undefined) {
			return false
		}
	}
	return reader.end() !== undefined
}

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
/** The checks of one scalar, the same for a parameter and a COPY field: each returns the checked value. */
export interface Checked {
	readonly text: (value: string, maxBytes: number, path: ReadonlyArray<string>) => string
	readonly textNfc: (value: string, maxBytes: number, path: ReadonlyArray<string>) => string
	readonly int2: (value: number, path: ReadonlyArray<string>) => number
	readonly int4: (value: number, path: ReadonlyArray<string>) => number
	readonly int8: (value: bigint, path: ReadonlyArray<string>) => bigint
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	/** A natural: an int8 at least 0. */
	readonly natural: (value: bigint, path: ReadonlyArray<string>) => bigint
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	/** A natural: an int8 at least 0. */
	readonly natural: (value: bigint, path: ReadonlyArray<string>) => bigint
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	/** A natural: an int8 at least 0. */
	readonly natural: (value: bigint, path: ReadonlyArray<string>) => bigint
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	/** A natural: an int8 at least 0. */
	readonly natural: (value: bigint, path: ReadonlyArray<string>) => bigint
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly float4: (value: number, path: ReadonlyArray<string>) => number
	readonly float8: (value: number, path: ReadonlyArray<string>) => number
	readonly numeric: (
		value: string,
		precision: number,
		scale: number,
		path: ReadonlyArray<string>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	) => string
	readonly numericAny: (value: string, path: ReadonlyArray<string>) => string
=======
	) => Decimal
	readonly numericAny: (value: string, path: ReadonlyArray<string>) => Decimal
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	) => Decimal
	readonly numericAny: (value: string, path: ReadonlyArray<string>) => Decimal
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	) => Decimal
	readonly numericAny: (value: string, path: ReadonlyArray<string>) => Decimal
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	) => Decimal
	readonly numericAny: (value: string, path: ReadonlyArray<string>) => Decimal
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/** An integral numeric: any integer, of no size bound, exact (no typmod; scale 0). */
	readonly numericIntegral: (value: bigint, path: ReadonlyArray<string>) => bigint
	readonly bool: (value: boolean, path: ReadonlyArray<string>) => boolean
	readonly date: (value: number, path: ReadonlyArray<string>) => number
	readonly timestamp: (value: bigint, path: ReadonlyArray<string>) => bigint
	readonly uuid: (value: string, path: ReadonlyArray<string>) => string
	readonly inet: (value: string, path: ReadonlyArray<string>) => string
	readonly cidr: (value: string, path: ReadonlyArray<string>) => string
	readonly money: (value: string, path: ReadonlyArray<string>) => string
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	readonly bytea: (value: Uint8Array, maxBytes: number, path: ReadonlyArray<string>) => Uint8Array
	readonly sha256: (value: Uint8Array, path: ReadonlyArray<string>) => Uint8Array
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly bytea: (
		value: Uint8Array,
		maxBytes: number,
		content: ByteContent,
		path: ReadonlyArray<string>
	) => Uint8Array
	readonly sha256: (value: Uint8Array, path: ReadonlyArray<string>) => Sha256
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** `value` when it is a finite decimal's text, else refused at `path`. */
const finiteDecimal = (value: string, path: ReadonlyArray<string>): string => {
	try {
		return wire.numeric(value)
	} catch {
		return refuse(path, "a finite decimal")
	}
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** `value` read as a Decimal (numeric_in's spellings, numeric_out's text at its display scale), else refused at `path`. */
const finiteDecimal = (value: string, path: ReadonlyArray<string>): Decimal => {
	const read = Decimal.fromText(value)
	return read.tag === "Read" ? read.value : refuse(path, "a finite decimal")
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	const sized = (value: string, path: ReadonlyArray<string>): string =>
=======
	const sized = <A extends string>(value: A, path: ReadonlyArray<string>): A =>
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	const sized = <A extends string>(value: A, path: ReadonlyArray<string>): A =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	const sized = <A extends string>(value: A, path: ReadonlyArray<string>): A =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	const sized = <A extends string>(value: A, path: ReadonlyArray<string>): A =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		float4: (value, path) => spend(value, 4, path),
		float8: (value, path) => spend(value, 8, path),
		numeric: (value, precision, scale, path) =>
			fitsNumeric(finiteDecimal(value, path), precision, scale)
				? sized(value, path)
				: refuse(path, `a numeric(${precision},${scale})`),
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		natural: (value, path) =>
			value < 0n || value >= 2n ** 63n
				? refuse(path, "a natural, at least 0")
				: spend(value, 8, path),
		float4: (value, path) => spend(value, 4, path),
		float8: (value, path) => spend(value, 8, path),
		numeric: (value, precision, scale, path) => {
			const decimal = finiteDecimal(value, path)
			return fitsNumeric(decimal, precision, scale)
				? sized(decimal, path)
				: refuse(path, `a numeric(${precision},${scale})`)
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
		numericAny: (value, path) => sized(finiteDecimal(value, path), path),
		numericIntegral: (value, path) => spend(value, value.toString().length, path),
		bool: (value, path) => spend(value, 1, path),
		date: (value, path) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			spend(integerIn(-2_147_483_648, 2_147_483_647, "a day count")(value, path), 4, path),
		timestamp: (value, path) => spend(value, 8, path),
=======
			spend(integerIn(calendar.firstDay, calendar.lastDay, "a finite date")(value, path), 4, path),
		timestamp: (value, path) =>
			calendar.finiteTimestamp(value) ? spend(value, 8, path) : refuse(path, "a finite timestamp"),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			spend(integerIn(calendar.firstDay, calendar.lastDay, "a finite date")(value, path), 4, path),
		timestamp: (value, path) =>
			calendar.finiteTimestamp(value) ? spend(value, 8, path) : refuse(path, "a finite timestamp"),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			spend(integerIn(calendar.firstDay, calendar.lastDay, "a finite date")(value, path), 4, path),
		timestamp: (value, path) =>
			calendar.finiteTimestamp(value) ? spend(value, 8, path) : refuse(path, "a finite timestamp"),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			spend(integerIn(calendar.firstDay, calendar.lastDay, "a finite date")(value, path), 4, path),
		timestamp: (value, path) =>
			calendar.finiteTimestamp(value) ? spend(value, 8, path) : refuse(path, "a finite timestamp"),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		uuid: (value, path) =>
			uuidShape(value) ? spend(value, 16, path) : refuse(path, "a lower-case hyphenated uuid"),
		inet: (value, path) => sized(value, path),
		cidr: (value, path) => sized(value, path),
		money: (value, path) => sized(value, path),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		bytea: (value, maxBytes, path) =>
			value.length > maxBytes
				? refuse(path, `at most ${maxBytes} bytes`)
				: spend(value, value.length, path),
		sha256: (value, path) =>
			value.length === 32 ? spend(value, 32, path) : refuse(path, "a 32-byte SHA-256 digest")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		bytea: (value, maxBytes, content, path) => {
			if (value.length > maxBytes) {
				return refuse(path, `at most ${maxBytes} bytes`)
			}
			const bytes = spend(value, value.length, path)
			return content === "opaque" || validUtf8Bytes(bytes)
				? bytes
				: refuse(path, "UTF-8 bytes without U+0000")
		},
		sha256: (value, path) => {
			const read = Sha256.fromBytes(value)
			return read.tag === "Read"
				? spend(read.value, 32, path)
				: refuse(path, "a 32-byte SHA-256 digest")
		}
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	readonly natural: (value: bigint, path: ReadonlyArray<string>) => string
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	readonly natural: (value: bigint, path: ReadonlyArray<string>) => string
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	readonly natural: (value: bigint, path: ReadonlyArray<string>) => string
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	readonly natural: (value: bigint, path: ReadonlyArray<string>) => string
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	readonly bytea: (value: Uint8Array, maxBytes: number, path: ReadonlyArray<string>) => Uint8Array
	readonly sha256: (value: Uint8Array, path: ReadonlyArray<string>) => Uint8Array
	/** Bytes as their text form (`\x` hex), for a field of a literal. */
	readonly byteaText: (value: Uint8Array, maxBytes: number, path: ReadonlyArray<string>) => string
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly bytea: Checked["bytea"]
	readonly sha256: (value: Uint8Array, path: ReadonlyArray<string>) => Uint8Array
	/**
	 * An enumeration's handle as its enumeration code's text (`codes` its live handles' codes), refused unless it is one of
	 * them.
	 */
	readonly handle: <H extends string>(
		value: H,
		codes: Readonly<Record<H, number>>,
		path: ReadonlyArray<string>
	) => string
	/** Bytes as their text form (`\x` hex), for a field of a literal. */
	readonly byteaText: (
		value: Uint8Array,
		maxBytes: number,
		content: ByteContent,
		path: ReadonlyArray<string>
	) => string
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	/** A sum value's composite literal, dispatched by its `tag` to its arm's fields. */
	readonly sumOf: <V extends { readonly tag: string }>(
		value: V,
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/**
	 * A sum value's cell literal (the compiler's Logical.SumCell), dispatched by its `tag` to its arm's fields: the tag's
	 * code (`codes`, its tags enumeration's),
	 * then one array per arm of `slots` (the arms with fields, in order), the tagged arm's of its one element, every
	 * other empty.
	 */
	readonly sumOf: <V extends { readonly tag: string }>(
		value: V,
		codes: Readonly<Record<V["tag"], number>>,
		slots: ReadonlyArray<string>,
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
		arms: {
			readonly [T in V["tag"]]: (
				arm: Extract<V, { readonly tag: T }>,
				c: Check
			) => ReadonlyArray<string>
		}
	) => string
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	/** A relation input: the composite-array literal of its rows' fields. */
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/**
	 * A relation input as its one parameter: an array literal of its rows, each a record literal of its fields' texts in
	 * the order `fields` gives them (the input's row type's columns); a row equal to an earlier one refused (a relation
	 * input is a set). The parameter is the row type's array, so a row is one element and its fields cannot disagree in
	 * number, and a write of any number of fields takes one parameter a relation input.
	 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly rows: <A>(
		rows: ReadonlyArray<A>,
		path: ReadonlyArray<string>,
		fields: (row: A, c: Check, path: ReadonlyArray<string>) => ReadonlyArray<string>
	) => string
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
	/**
	 * A relation input as its field arrays: one array literal a field, in the order `fields` gives them, each element
	 * the field's text in a row; a row equal to an earlier one refused (a relation input is a set). The statement
	 * unnests the arrays together, so every array holds one element a row.
	 */
	readonly columns: <A>(
		rows: ReadonlyArray<A>,
		path: ReadonlyArray<string>,
		width: number,
		fields: (row: A, c: Check, path: ReadonlyArray<string>) => ReadonlyArray<string>
	) => ReadonlyArray<string>
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	/**
	 * A child statement's parent columns: for each of `columns` (a position in the parent's rows), one array literal of
	 * that column's cells over every parent row, in order. The cells are the server's own texts, so each element reads
	 * back as the value the parent answered; nothing is checked or counted against the input's budget.
	 */
	readonly parents: (
		rows: ReadonlyArray<Cells>,
		columns: ReadonlyArray<number>
	) => ReadonlyArray<string>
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
 * A relation input is a set: the first row (in input order) equal to an earlier one is refused at its index, naming the
 * first row it equals, before any call. Rows are equal exactly when their canonical forms are (each field's parameter
 * text, or its binary COPY form), so one sort of the k rows' forms (ties by index) and one pass over each run of equal
 * forms decide it: O(k log k) comparisons.
 */
const refuseRepeated = <F>(
	forms: ReadonlyArray<F>,
	order: (a: F, b: F) => number,
	path: ReadonlyArray<string>
): void => {
	const sorted = Arr.map(forms, (form, i) => ({ form, i })).sort(
		(a, b) => order(a.form, b.form) || a.i - b.i
	)
	let first = { later: forms.length, earliest: 0 }
	let head = sorted[0]
	for (const row of sorted.slice(1)) {
		if (head !== undefined && order(head.form, row.form) === 0) {
			if (row.i < first.later) {
				first = { later: row.i, earliest: head.i }
			}
		} else {
			head = row
		}
	}
	if (first.later < forms.length) {
		refuse(
			Arr.append(path, String(first.later)),
			`a row equal to row ${first.earliest} (a relation input is a set)`
		)
	}
}

const textOrder = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

const bytesOrder = (a: Uint8Array, b: Uint8Array): number => {
	const n = Math.min(a.length, b.length)
	for (let i = 0; i < n; i++) {
		const d = (a[i] ?? 0) - (b[i] ?? 0)
		if (d !== 0) {
			return d
		}
	}
	return a.length - b.length
}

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
		natural: (value, path) => keyPart.natural(v.natural(value, path)),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		natural: (value, path) => keyPart.natural(v.natural(value, path)),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		natural: (value, path) => keyPart.natural(v.natural(value, path)),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		natural: (value, path) => keyPart.natural(v.natural(value, path)),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		byteaText: (value, maxBytes, path) => keyPart.bytea(v.bytea(value, maxBytes, path)),
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		handle: (value, codes, path) => {
			const text = Option.match(Rec.get(codes, value), {
				onNone: () => refuse(path, "one of its enumeration's handles"),
				onSome: (code) => String(code)
			})
			v.charge(text.length, path)
			return text
		},
		byteaText: (value, maxBytes, content, path) =>
			keyPart.bytea(v.bytea(value, maxBytes, content, path)),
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
		sha256Text: (value, path) => keyPart.sha256(v.sha256(value, path)),
		record: (fields) => literal(wire.recordLiteral, fields, []),
		array: (values, path, element) =>
			literal(
				wire.arrayLiteral,
				Arr.map(values, (value, i) => element(value, c, Arr.append(path, String(i)))),
				path
			),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		sumOf: (value, codes, slots, arms) => {
			const fields = armFields(arms, value, c)
			const held = Arr.map(slots, (slot) =>
				literal(
					wire.arrayLiteral,
					slot === value.tag ? [literal(wire.recordLiteral, fields, [])] : [],
					[]
				)
			)
			return literal(wire.recordLiteral, Arr.prepend(held, c.handle(value.tag, codes, [])), [])
		},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
		columns: (rows, path, width, fields) => {
			const cells = Arr.map(rows, (row, i) => fields(row, c, Arr.append(path, String(i))))
			refuseRepeated(Arr.map(cells, wire.recordLiteral), textOrder, path)
			return Array.from({ length: width }, (_, j) =>
				literal(
					wire.arrayLiteral,
					Arr.map(cells, (row) =>
						Option.getOrThrowWith(Arr.get(row, j), () =>
							wire.unreadable(`a relation input's row holds no field ${j}`)
						)
					),
					path
				)
			)
		},
		parents: (rows, columns) =>
			Arr.map(columns, (j) => wire.arrayLiteral(Arr.map(rows, (row) => at(row, j)))),
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		rows: (rows, path, fields) => {
			const records = Arr.map(rows, (row, i) =>
				literal(wire.recordLiteral, fields(row, c, Arr.append(path, String(i))), path)
			)
			refuseRepeated(records, textOrder, path)
			return literal(wire.arrayLiteral, records, path)
		},
		parents: (rows, columns) =>
			Arr.map(columns, (j) => wire.arrayLiteral(Arr.map(rows, (row) => at(row, j)))),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	readonly natural: (value: bigint, path: ReadonlyArray<string>) => Uint8Array
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	readonly natural: (value: bigint, path: ReadonlyArray<string>) => Uint8Array
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	readonly natural: (value: bigint, path: ReadonlyArray<string>) => Uint8Array
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	readonly natural: (value: bigint, path: ReadonlyArray<string>) => Uint8Array
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	readonly bytea: (value: Uint8Array, maxBytes: number, path: ReadonlyArray<string>) => Uint8Array
	readonly sha256: (value: Uint8Array, path: ReadonlyArray<string>) => Uint8Array
}

const copyCheckWithin = (budget: { spent: number; readonly max: number }): CopyCheck => {
	const v = checkedWithin(budget)
	return {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly bytea: Checked["bytea"]
	readonly sha256: (value: Uint8Array, path: ReadonlyArray<string>) => Uint8Array
	/** An enumeration's handle as its code's int2, refused unless one of `codes`' keys (a sum's tag is its tags' handle). */
	readonly handle: (
		value: string,
		codes: Readonly<Record<string, number>>,
		path: ReadonlyArray<string>
	) => Uint8Array
	/**
	 * One staged array of a sum's arm field: one element, the field's binary form by `element`, where `value` is in the arm
	 * `tag`, and the empty array otherwise; its elements of the built-in type `oid`.
	 */
	readonly armField: <V extends { readonly tag: string }, T extends V["tag"]>(
		value: V,
		tag: T,
		oid: number,
		element: (arm: Extract<V, { readonly tag: T }>, c: CopyCheck) => Uint8Array
	) => Uint8Array
}

/** Whether a sum value is in the arm `tag`. */
const inArm = <V extends { readonly tag: string }, T extends V["tag"]>(
	value: V,
	tag: T
): value is Extract<V, { readonly tag: T }> => value.tag === tag

const copyCheckWithin = (budget: { spent: number; readonly max: number }): CopyCheck => {
	const v = checkedWithin(budget)
	const c: CopyCheck = {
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
		text: (value, maxBytes, path) => wire.writeText(v.text(value, maxBytes, path)),
		textNfc: (value, maxBytes, path) => wire.writeText(v.textNfc(value, maxBytes, path)),
		int2: (value, path) => wire.writeInt2(v.int2(value, path)),
		int4: (value, path) => wire.writeInt4(v.int4(value, path)),
		int8: (value, path) => wire.writeInt8(v.int8(value, path)),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
		natural: (value, path) => wire.writeInt8(v.natural(value, path)),
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		natural: (value, path) => wire.writeInt8(v.natural(value, path)),
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		natural: (value, path) => wire.writeInt8(v.natural(value, path)),
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		natural: (value, path) => wire.writeInt8(v.natural(value, path)),
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		sha256: v.sha256,
		handle: (value, codes, path) =>
			Option.match(Rec.get(codes, value), {
				onNone: () => refuse(path, "one of its enumeration's handles"),
				onSome: (code) => {
					v.charge(2, path)
					return wire.writeInt2(code)
				}
			}),
		armField: (value, tag, oid, element) =>
			wire.writeArray(inArm(value, tag) ? [element(value, c)] : [], oid)
	}
	return c
}

/** The most documents one load stages: `__document` is an int4 numbering them from 1. */
const maxDocuments = 2_147_483_647

/**
 * The bytes of a stage tuple before its payload: its field count, then `__o` (int8), `__document` (int4) and `__settled`
 * (bool), each with its length. Two tuples of one document are equal rows exactly when their bytes past it are.
 */
const stagePrefix = 2 + (4 + 8) + (4 + 4) + (4 + 1)

/**
 * The PGCOPY stream a load COPYs into one stage, from its `documents` (the load's input, one call's input each): each
 * document's relation input `rowsOf(document)` (the member at `path`), in document order, each row its stage columns:
 * `__o` its place in the stream (from 1), `__document` its document's ordinal (from 1), `__settled` false, then its
 * fields checked and bound in binary by `cells`. Each document is held to `maxBytes` on its own, as its call would be,
 * and a row equal to an earlier one of its own document is refused (a relation input is a set); the same row in two
 * documents is two documents' rows, which the load's laws judge. A refusal's path starts at its document's index.
 */
export const copy = <D, A>(
	documents: ReadonlyArray<D>,
	rowsOf: (document: D) => ReadonlyArray<A>,
	path: ReadonlyArray<string>,
	maxBytes: number,
	cells: (row: A, c: CopyCheck, path: ReadonlyArray<string>) => ReadonlyArray<Uint8Array>
): Encoded<Iterable<Uint8Array>> => {
	try {
		if (documents.length > maxDocuments) {
			refuse([], `at most ${maxDocuments} documents`)
		}
		const unsettled = wire.writeBool(false)
		let o = 0n
		const tuples = Arr.flatMap(documents, (document, d) => {
			const c = copyCheckWithin({ spent: 0, max: maxBytes })
			const under = Arr.prepend(path, String(d))
			const ordinal = wire.writeInt4(d + 1)
			const rows = Arr.map(rowsOf(document), (row, i) => {
				o += 1n
				return wire.copyTuple(
					Arr.prependAll(cells(row, c, Arr.append(under, String(i))), [
						wire.writeInt8(o),
						ordinal,
						unsettled
					])
				)
			})
			refuseRepeated(
				Arr.map(rows, (t) => t.subarray(stagePrefix)),
				bytesOrder,
				under
			)
			return rows
		})
		return {
			tag: "Encoded",
			value: Arr.append(Arr.prepend(tuples, wire.copyHeader), wire.copyTrailer)
		}
	} catch (thrown) {
		if (thrown instanceof Refusal) {
			return { tag: "InputRefused", fault: thrown.fault }
		}
		throw thrown
	}
}

/** What a load's apply call decided for one document: Applied, or Refused in pass `pass` with its witness. */
export type Settled =
	| { readonly tag: "Applied" }
	| {
			readonly tag: "Refused"
			readonly pass: number
			readonly sqlstate: string
			readonly constraint: string
			readonly detail: string
	  }

const applied: Settled = { tag: "Applied" }

/**
 * Each of `count` documents' outcome, by the apply call's rows: one row per refused document, five cells by position
 * (its document's ordinal from 1, the pass that refused it, the SQLSTATE, the constraint and the DETAIL of the per-call
 * write's error for its first broken law), in document order; a document no row names was Applied. A row naming no
 * staged document, or a document twice, is a defect of the module.
 */
export const settled = (count: number, rows: ReadonlyArray<Cells>): ReadonlyArray<Settled> => {
	const out: Array<Settled> = Array.from({ length: count }, () => applied)
	let last = 0
	for (const row of rows) {
		if (row.length !== 5) {
			throw wire.unreadable(`a load's refused row of ${row.length} cells, not 5`)
		}
		const document = wire.int4(at(row, 0))
		if (document <= last || document > count) {
			throw wire.unreadable(
				`a load's refused row names document ${document} after ${last}, of ${count}`
			)
		}
		last = document
		out[document - 1] = {
			tag: "Refused",
			pass: wire.int4(at(row, 1)),
			sqlstate: at(row, 2),
			constraint: at(row, 3),
			detail: at(row, 4)
		}
	}
	return out
}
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

/** A positioned page's cursor after the row at `position`: the next position to read. */
export const nextPosition = (position: bigint): string => cursor([(position + 1n).toString()])

/** A key's text: a composite literal of its columns' texts (what a violating row's key answers). */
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
 * A statement's plan compared with the plan the compiler chose (`expected`, the plan document EXPLAIN (FORMAT JSON)
 * names it, holding only what the compiler decided: node types, relations, indexes, join order): every member of
 * `expected` must stand in the actual plan. Under mode Off the verdict is Agrees or Differs (the first departure);
 * under On, Matched or NotMatched.
 */
export const verdictOf =
	(expected: Json) =>
	(mode: PlanAdviceMode, explain: string): PlanVerdict => {
		const read = readJson(explain)
		const plan: Json =
			read.tag === "Read" && isArray(read.value)
				? Arr.head(read.value.items).pipe(
						Option.flatMap((first) =>
							isObject(first) ? Option.fromUndefinedOr(first.members.get("Plan")) : Option.none()
						),
						Option.getOrElse((): Json => false)
					)
				: false
		return Option.match(departure(expected, plan, "Plan"), {
			onNone: (): PlanVerdict => (mode === "Off" ? { tag: "Agrees" } : { tag: "Matched" }),
			onSome: (detail): PlanVerdict =>
				mode === "Off" ? { tag: "Differs", detail } : { tag: "NotMatched", items: [detail] }
		})
	}
