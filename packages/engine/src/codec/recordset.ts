/**
 * A relation input's encoding, a hot path: every execution that binds a relation input normalizes it and writes each
 * of its facts here, so the per-fact work is native loops with no closure or Option per element.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { compareCodePoints } from "@bjornpagen/grizzle-text/text"
import {
	arrayElementBytes,
	arrayHeaderBytes,
	columnSend,
	type ElementSend,
	measuredArray
} from "#compiler/codec/binary.ts"
import { columnOf, normalFacts } from "#compiler/codec/facts.ts"
import { encodeFailure, factPlace, slotPlace } from "#compiler/codec/fault.ts"
import { countParam, type ScalarCodec, scalarCodec, textParam } from "#compiler/codec/scalar.ts"
import { nominal } from "#compiler/core/brand.ts"
import type { CodecFault, EncodingFailure, EncodingPlace } from "#compiler/core/errors.ts"
import { sortPlaces } from "#compiler/core/order.ts"
import { isList } from "#compiler/core/record.ts"
import type { FactTally } from "#compiler/core/text.ts"
import type { BoundParam, ParamText } from "#compiler/core/wire.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import {
	type ValuesColumn,
	type FactsBound,
	factsBoundAt,
	type IdentityField,
	type KeyedFacts,
	type LiteralBound,
	type NormalFacts
} from "#compiler/ir/products.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { AdmittedBytes, DigestBook } from "#compiler/scalar/values/bytes.ts"
import {
	type AdmittedFact,
	admitted,
	againAt,
	canonicalText,
	digestFact,
	type HeadingField,
	hostOf,
	type HeadingPlan,
	headingPlan,
	type ReadFact,
	readAgain,
	readFact,
	readFactInto,
	carrierOrder
} from "#compiler/scalar/values/identity.ts"

interface RelationColumn {
	/** The fact field this column carries. */
	readonly field: string
	readonly type: ScalarType
}

declare const distinctColumnsBrand: unique symbol

/**
 * A relation input's columns, each field distinct: what every relation codec is built over, so building one refuses
 * nothing. Minted where a heading's columns become an input's columns (positionalColumns): a heading's names are
 * distinct, since the checker builds every heading from a record's keys or a relation's declared fields
 * (schema/record.ts).
 */
export type DistinctColumns = ReadonlyArray<RelationColumn> & {
	readonly [distinctColumnsBrand]: true
}

const distinctColumns = nominal<ReadonlyArray<RelationColumn>, DistinctColumns>()

/** A heading's columns in its order, which is the order of the input's arrays. */
export const positionalColumns = (
	heading: ReadonlyArray<{ readonly name: string; readonly type: ScalarType }>
): DistinctColumns => distinctColumns(heading.map((c) => ({ field: c.name, type: c.type })))

/** What an EncodingFailure reports before the field name: nothing, or the parameter or member it names. */
export type RelationSlot =
	| { readonly kind: "none" }
	| { readonly kind: "slot"; readonly name: string }

export interface RelationSpec {
	/** The relation's name, which a refusal of its columns locates. */
	readonly relation: string
	/** Every field of the facts, in the order of the input's arrays. */
	readonly columns: DistinctColumns
	readonly slot: RelationSlot
	/** The installation's codes, which a closed id's and a set's columns are written by. */
	readonly codes: Codebook
}

/**
 * A relation input read (scalar/values/identity.ts readFactInto), as columns, each field's values in the heading's
 * entries' order at their places, none of its bytes read yet, with what its binary arrays take at least
 * (codec/binary.ts): `together`, each bytes column's array over its facts of distinct parts, each bytes value's part its
 * length, which are distinct facts, so a statement that carries the whole input carries at least that.
 */
export interface ReadRelation {
	readonly count: number
	readonly columns: ReadonlyArray<Array<unknown>>
	readonly together: number
}

/**
 * A relation input's admission, a ChangeSet member's or a nested write's level's, in two steps, so its caller measures
 * it between them (write/normalize/normalize.ts): `read`, the null ban and each fact read, no bytes read; then `admit`,
 * each bytes value digested and held in its write's `book` (scalar/values/bytes.ts DigestBook), so a digest is one
 * value across the write, the facts deduplicated and put in canonical order. `columns` is how many arrays it travels
 * as, each one placeholder.
 */
export interface RelationNormalizer {
	readonly columns: number
	/** The heading as its facts are read (scalar/values/identity.ts HeadingPlan), planned once with the normalizer. */
	readonly plan: HeadingPlan
	/** The heading's field names in the order an admitted fact's identity holds their texts (scalar/values/identity.ts
	 * AdmittedFact): field-name order. */
	readonly fields: ReadonlyArray<string>
	/**
	 * An input's facts each read, none of their bytes read, then measured; each fact counted among those the call states
	 * (`stated`), the fact that takes the call past what the host holds of one refused as the FactsBound before it is
	 * read, so no map of the host holds it.
	 */
	readonly read: (
		facts: Iterable<unknown>,
		stated: FactTally
	) => Result.Result<ReadRelation, EncodingFailure | FactsBound>
	/**
	 * An input whose facts were read already, each by a normalizer of an equal heading (scalar/values/identity.ts
	 * samePlan), as the write takes it now: each read as it is but the values it takes again, a bytes value checked and a
	 * set or a vector copied (identity.ts readAgain), then measured as `read` measures it. A decoded array's kept reads
	 * are taken so (program/decode.ts).
	 */
	readonly kept: (
		reads: ReadonlyArray<ReadFact>,
		stated: FactTally
	) => Result.Result<ReadRelation, EncodingFailure | FactsBound>
	readonly admit: (
		read: ReadRelation,
		book: DigestBook
	) => Result.Result<NormalFacts, EncodingFailure>
	/**
	 * One fact read as `read` reads each, its refusal not yet placed in the input (RowRefusal): what a decoded row and a
	 * nested write's level are read by (program/decode.ts, runtime/write/nesting.ts), which place it where they stand.
	 */
	readonly readRow: (fact: unknown) => Result.Result<ReadFact, RowRefusal>
	/** One fact's read made earlier, as `kept` takes each (identity.ts readAgain), its refusal placed. */
	readonly again: (read: ReadFact) => Result.Result<ReadFact, EncodingFailure>
	/** A refusal of one fact's read placed in the input, at its field or at the input as a whole, as `read` places it. */
	readonly place: (refusal: RowRefusal) => EncodingFailure
	/** The bytes a read fact's binary arrays take with it alone: what a statement that carries it alone carries. */
	readonly alone: (read: ReadFact) => number
	/** A fact read alone admitted, as `admit` admits an input of it alone: its one normal fact, with its identity and
	 * each field's canonical text in `fields`' order, the one text the write works out of each of its values. */
	readonly admitOne: (
		read: ReadFact,
		book: DigestBook
	) => Result.Result<AdmittedFact, EncodingFailure>
}

/** A fact's refusal as its normalizer reads it: the codec's fault, and the field it is at, none for the fact as a whole. */
export interface RowRefusal {
	readonly fault: CodecFault
	readonly field: string | undefined
}

/** A relation parameter's normalization, its facts counted among those its call states (`stated`). */
export type ParameterNormalizer = (
	facts: Iterable<unknown>,
	stated: FactTally
) => Result.Result<NormalFacts, EncodingFailure | FactsBound>

interface BuiltColumn {
	readonly field: string
	readonly codec: ScalarCodec
	/** The column's element in the array binary format (codec/binary.ts). */
	readonly send: ElementSend<unknown>
}

/**
 * One column's array of admitted facts' values at the field `column`, as one placeholder carries it, or the column's
 * bound past which none can: `input` names the relation input, which a refusal names with the field.
 */
type ColumnArray = (
	input: string,
	column: string,
	values: ValuesColumn
) => Result.Result<BoundParam, LiteralBound>

/**
 * How a member's column travels: as the array its placeholder measures from its facts (`written`, columnArray); or, a
 * bytes column, as the binary array its member measured once for the whole write (ir/products.ts KeyedFacts), which its
 * placeholder carries, written once for every placeholder that carries it.
 */
type MemberForm =
	| { readonly kind: "written"; readonly array: ColumnArray }
	| { readonly kind: "binary" }

/**
 * The array a placeholder carries of a column's facts: one array in the array binary format of their values, each its
 * column's element (codec/binary.ts), whatever the column's type, which the statement reads as its domain's or its
 * column's array, measured here and written before its flight (core/wire.ts MeasuredArray). Built once per column, when
 * its placeholder is built, so no fact meets a choice.
 */
const columnArray =
	(column: BuiltColumn): ColumnArray =>
	(input, field, values) =>
		measuredArray(column.send, input, field, values)

/** A member's column's form: a bytes column's its member's binary array, any other's the array its facts write. */
const memberForm = (column: BuiltColumn): MemberForm =>
	column.codec.spec.carrier === "bytes"
		? { kind: "binary" }
		: { kind: "written", array: columnArray(column) }

interface BuiltSpec {
	readonly relation: string
	readonly columns: ReadonlyArray<BuiltColumn>
	readonly heading: ReadonlyArray<HeadingField>
	/** The heading as admitting a fact reads it, planned once with the spec. */
	readonly plan: HeadingPlan
	/** Its facts' identity, the plan's entries, each by its spec's canonical text and its order (identity.ts textOrder). */
	readonly identity: ReadonlyArray<IdentityField>
	readonly slot: RelationSlot
}

const buildSpec = (spec: RelationSpec): BuiltSpec => {
	const columns = spec.columns.map((column): BuiltColumn => {
		const codec = scalarCodec(column.type, spec.codes)
		return { field: column.field, codec, send: columnSend(column.type, spec.codes) }
	})
	const heading = columns.map((c): HeadingField => ({ name: c.field, spec: c.codec.spec }))
	const plan = headingPlan(heading)
	return {
		relation: spec.relation,
		columns,
		heading,
		plan,
		identity: plan.entries.map((f): IdentityField => {
			const text = (value: unknown): string => canonicalText(f.spec, admitted(f.spec, value))
			const order = carrierOrder(f.spec)
			return order.kind === "ordered"
				? { kind: "ordered", name: f.name, text, order: order.order }
				: { kind: "spelled", name: f.name, text }
		}),
		slot: spec.slot
	}
}

/** The place an EncodingFailure reports for `field` of the input, or for the input as a whole. */
const placeOf = (spec: BuiltSpec, field: string | undefined): EncodingPlace => {
	const slot = spec.slot
	if (slot.kind === "none") {
		return field === undefined ? factPlace : slotPlace(field)
	}
	return slotPlace(field === undefined ? slot.name : `${slot.name}.${field}`)
}

/**
 * Relation-valued inputs: the array encoder.
 *
 * An enumerated ChangeSet member and a relation parameter are one thing, a set of facts the input binds, whatever its
 * size. It travels as parallel arrays, one array in the array binary format per column (codec/binary.ts), each element
 * its value in its column's base type's binary format, every column's array one element per fact in the same order, or,
 * for an input of no column, as its count of facts (sql/ast.ts ArraysSource); every member travels this way. The host codec owns the set property and the null ban for these forms:
 *
 * - it parses every field exactly through its carrier (values/identity.ts parseValue), which refuses a value its
 *   column would store as another, numeric(5,2)'s 1.231 among them, so fact identity is the stored value's;
 * - it refuses any null member and any null field (nullValue), each fact by the first fault its one read meets, the
 *   fact's own (NULL, then its shape) before its fields', and its fields in name order (values/identity.ts readFact);
 * - it deduplicates complete facts by fact identity (values/identity.ts factIdentity: numeric 1.0 = 1.00, NaN = NaN,
 *   -0 = +0, uuid case), so the input is a set without a DISTINCT;
 * - it encodes canonically: facts in the canonical order of their identities (their texts' code point order, field by
 *   field, core/text.ts compareTextsIds), every column's array in that order, every element its admitted value's
 *   binary form, so equal inputs give byte-identical parameters whatever their order, and NaN and the infinities reach
 *   the element type's receive function exactly.
 *
 * Each array's element type is its column's base type, money's money in its minor units.
 *
 * A relation parameter given as a Stream is collected on the host before it reaches this codec (the shell's
 * adapter/reader/params.ts), and then normalized exactly like an array. A caller's retry replays the Stream.
 *
 * The one mint of normal facts is codec/facts.ts normalFacts: the facts' columns sorted and deduplicated by identity.
 */

/**
 * The normalizer of one relation input: admission, the null ban, deduplication, and canonical order. Facts of one
 * identity are one fact, so the facts never depend on input order. It writes no array: every placeholder's array is
 * written from the facts (`normalArray`, `memberArray`).
 */
export const relationNormalizer = (spec: RelationSpec): RelationNormalizer =>
	normalizerOf(buildSpec(spec))

const normalizerOf = (s: BuiltSpec): RelationNormalizer => {
	const { columns } = s
	const bytesAt = s.plan.entries.flatMap((f, at) => (f.spec.carrier === "bytes" ? [at] : []))
	/** The fields whose values a read made earlier gives again (identity.ts againAt). */
	const againFields = againAt(s.plan)
	/** The bytes one fact's value at bytes field `at` takes in its column's array, past the array's header. */
	const elements = (read: ReadFact, at: number): number => {
		const value = read.values[at]
		if (value instanceof AdmittedBytes) {
			return arrayElementBytes(value.bytes.length)
		}
		if (!(value instanceof Uint8Array)) {
			defect("a read fact's bytea field holds the caller's array")
		}
		return arrayElementBytes(value.length)
	}
	/** One fact read against the heading, each field once, its refusal unplaced: the first fault of the one read, the null
	 * ban's among them (scalar/values/identity.ts readFact). */
	const readRow = (fact: unknown): Result.Result<ReadFact, RowRefusal> => readFact(s.plan, fact)
	/** A refusal of one fact's read placed in the input. */
	const place = (refusal: RowRefusal): EncodingFailure =>
		encodeFailure(refusal.fault, placeOf(s, refusal.field))
	/** One fact's read made earlier as the write takes it now (identity.ts readAgain), its refusal placed. */
	const again = (one: ReadFact): Result.Result<ReadFact, EncodingFailure> => {
		const taken = readAgain(s.plan, one, againFields)
		return taken.ok ? taken : Result.err(place(taken.error))
	}
	/** The bytes a read fact's binary arrays take with it alone. */
	const alone = (one: ReadFact): number =>
		bytesAt.reduce((sum, at) => sum + arrayHeaderBytes(1) + elements(one, at), 0)
	/**
	 * An input's columns measured (ReadRelation): what its binary arrays take together, over its facts of distinct parts,
	 * each bytes value's part its length, found by sorting its facts' places by their parts and counting each run once. An
	 * input of no bytes column takes no binary array.
	 */
	const measured = (count: number, read: ReadonlyArray<Array<unknown>>): ReadRelation => {
		if (bytesAt.length === 0) {
			return { count, columns: read, together: 0 }
		}
		const lengthOf = (value: unknown): number => {
			if (value instanceof AdmittedBytes) {
				return value.bytes.length
			}
			if (!(value instanceof Uint8Array)) {
				defect("a read fact's bytea field holds the caller's array")
			}
			return value.length
		}
		const parts = s.plan.entries.map((f, at) => {
			const column = defined(read[at], "a read column")
			const field = defined(s.identity[at], "an identity field")
			return f.spec.carrier === "bytes"
				? (i: number, j: number) => lengthOf(column[i]) - lengthOf(column[j])
				: field.kind === "ordered"
					? (i: number, j: number) => field.order(column[i], column[j])
					: (i: number, j: number) =>
							compareCodePoints(field.text(column[i]), field.text(column[j]))
		})
		const byParts = (i: number, j: number): number => {
			for (const part of parts) {
				const order = part(i, j)
				if (order !== 0) {
					return order
				}
			}
			return 0
		}
		const places = Uint32Array.from({ length: count }, (_, at) => at)
		sortPlaces(places, (i, j) => byParts(i, j) || i - j)
		let together = 0
		for (const at of bytesAt) {
			const column = defined(read[at], "a bytes column")
			let distinct = 0
			for (let k = 0; k < places.length; k += 1) {
				const row = defined(places[k], "a sorted place")
				if (k === 0 || byParts(defined(places[k - 1], "the place before"), row) !== 0) {
					distinct += 1
					together += arrayElementBytes(lengthOf(column[row]))
				}
			}
			together += arrayHeaderBytes(distinct)
		}
		return { count, columns: read, together }
	}
	/**
	 * Columns of the heading's entries, one an entry, each of `size` slots: an input's facts' count where it is known
	 * before they are read, so each column is allocated once at its length, 4 B a slot, and filled where it stands; none
	 * where they are read off an iterator, each column then growing as V8 grows an array, by half its capacity and 16
	 * slots (JSArray::NewElementsCapacity), so at most 1.5 slots a value and 16. A size within what the call may still
	 * state (FactTally `room`, at most hostMapMaxEntries, 2^24) is below V8's longest fast array, 2^25 slots
	 * (JSArray::kMaxFastArrayLength), so a column is never a dictionary.
	 */
	const columnsOf = (size: number): Array<Array<unknown>> =>
		s.plan.entries.map(() => new Array<unknown>(size))
	const read = (
		facts: Iterable<unknown>,
		stated: FactTally
	): Result.Result<ReadRelation, EncodingFailure | FactsBound> => {
		const values = columnsOf(isList(facts) ? Math.min(facts.length, stated.room) : 0)
		let count = 0
		const put = (at: number, value: unknown): void => {
			defined(values[at], "a read column")[count] = value
		}
		for (const fact of facts) {
			if (!stated.add(1)) {
				return Result.err(factsBoundAt(stated.count))
			}
			const fault = readFactInto(s.plan, fact, put)
			if (fault !== undefined) {
				return Result.err(place(fault))
			}
			count += 1
		}
		for (const column of values) {
			column.length = count
		}
		return Result.ok(measured(count, values))
	}
	const kept = (
		reads: ReadonlyArray<ReadFact>,
		stated: FactTally
	): Result.Result<ReadRelation, EncodingFailure | FactsBound> => {
		if (!stated.add(reads.length)) {
			return Result.err(factsBoundAt(stated.count))
		}
		const values = columnsOf(reads.length)
		for (const [row, one] of reads.entries()) {
			const taken = againFields.length === 0 ? Result.ok(one) : again(one)
			if (!taken.ok) {
				return taken
			}
			for (const [at, value] of taken.value.values.entries()) {
				defined(values[at], "a read column")[row] = value
			}
		}
		return Result.ok(measured(reads.length, values))
	}
	/** A read fact digested, its bytes values each held in `book` as the one value of its digest. */
	const digested = (
		one: ReadFact,
		book: DigestBook
	): Result.Result<AdmittedFact, EncodingFailure> => {
		const admittedFact = digestFact(s.plan, one)
		for (const at of bytesAt) {
			const field = defined(s.plan.entries[at], "a bytea field of the heading").name
			if (!book.holds(hostOf("bytes", admittedFact.fact[field]))) {
				return Result.err(encodeFailure("byteaCollision", placeOf(s, field)))
			}
		}
		return Result.ok(admittedFact)
	}
	/**
	 * An input's columns admitted: each bytes value digested in its column, the caller's array as its admitted value
	 * (values/bytes.ts AdmittedBytes) held in `book` as the one value of its digest; then the facts normal, sorted and
	 * deduplicated by identity (codec/facts.ts normalFacts).
	 */
	const admit = (
		relation: ReadRelation,
		book: DigestBook
	): Result.Result<NormalFacts, EncodingFailure> => {
		for (let row = 0; row < relation.count; row += 1) {
			for (const at of bytesAt) {
				const field = defined(s.plan.entries[at], "a bytea field of the heading").name
				const column = defined(relation.columns[at], "a bytes column")
				const value = column[row]
				if (!(value instanceof AdmittedBytes || value instanceof Uint8Array)) {
					defect("a read fact's bytea field holds the caller's array")
				}
				const bytes = value instanceof AdmittedBytes ? value : new AdmittedBytes(value)
				if (!book.holds(bytes)) {
					return Result.err(encodeFailure("byteaCollision", placeOf(s, field)))
				}
				column[row] = bytes
			}
		}
		return Result.ok(
			normalFacts(
				relation.count,
				s.identity,
				new Map(
					s.plan.entries.map(
						(f, at) => [f.name, defined(relation.columns[at], "a read column")] as const
					)
				)
			)
		)
	}
	return {
		columns: columns.length,
		plan: s.plan,
		fields: s.plan.entries.map((f) => f.name),
		read,
		kept,
		admit,
		readRow,
		again,
		place,
		alone,
		admitOne: digested
	}
}

/**
 * One element of a text-format array literal (array_in, src/backend/utils/adt/arrayfuncs.c ReadArrayToken): the text
 * between double quotes, each backslash and double quote inside it after a backslash. Quoted, no element reads as
 * NULL, and no delimiter, brace, blank or backslash of the text is syntax, so the element type's input function reads
 * exactly the text: a range's `[1,5)`, a vector's `[1,2]`, a text holding `","` or `\\`. The delimiter is the comma,
 * every element type's but box's, which grizzle has none of. `overhead` is the text's elementOverhead, so a text with
 * nothing to escape is read once.
 */
const arrayElement = (text: string, overhead: number): string =>
	overhead === 2 ? `"${text}"` : `"${text.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`

/**
 * How many characters `arrayElement` adds to `text`: its two quotes, and a backslash before each backslash or quote;
 * two exactly when the text holds neither.
 */
const elementOverhead = (text: string): number => {
	let added = 2
	for (let at = text.indexOf("\\"); at >= 0; at = text.indexOf("\\", at + 1)) {
		added += 1
	}
	for (let at = text.indexOf('"'); at >= 0; at = text.indexOf('"', at + 1)) {
		added += 1
	}
	return added
}

/** An array literal of parameter texts, itself a parameter text: minted here, where each one is written. */
const arrayLiteral = nominal<string, ParamText>()

/**
 * A text[] parameter of `values`, each the text carrier's parameter text, as one text-format array literal: the
 * shell's catalog statements' arrays of names.
 */
export const textArrayParam = (values: ReadonlyArray<string>): ParamText =>
	arrayLiteral(
		`{${values
			.map((v) => {
				const text = textParam(v)
				return arrayElement(text, elementOverhead(text))
			})
			.join(",")}}`
	)

/**
 * The placeholder of `spec`'s column at `part`: the column, or none for an input of no column. Its columns are its
 * input's whole heading in the statement's order, which every statement over an input declares, so the facts it writes
 * are normal under the spec's heading.
 */
const placeholderOf = <F>(spec: RelationSpec, formOf: (column: BuiltColumn) => F) => {
	const columns = buildSpec(spec).columns.map((column) => ({
		field: column.field,
		form: formOf(column)
	}))
	return (part: number): { readonly field: string; readonly form: F } | undefined =>
		columns.length === 0
			? undefined
			: defined(columns[part], "a placeholder's column among its input's columns")
}

/**
 * The writer of a relation parameter's placeholder's array of normal facts under `spec` (ir/products.ts
 * RelationEncoder): of the facts written in the spec's column order, the array at a part, its column's array
 * (`columnArray`), or, of no column, their count. Each placeholder writes its own array and no other, and never admits
 * a fact again.
 */
export const normalArray = (
	spec: RelationSpec
): ((normal: NormalFacts, part: number) => Result.Result<BoundParam, LiteralBound>) => {
	const placeholder = placeholderOf(spec, columnArray)
	return (normal, part) => {
		const column = placeholder(part)
		return column === undefined
			? Result.ok(countParam(normal.count))
			: column.form(spec.relation, column.field, columnOf(normal, column.field))
	}
}

/**
 * The writer of a member placeholder's array (ir/products.ts MemberEncoder): a column's array its placeholder writes,
 * as a relation parameter's (`normalArray`), and a bytes column's binary array its member wrote once for the whole
 * write (ir/products.ts KeyedFacts), which every placeholder of the column carries.
 */
export const memberArray = (
	spec: RelationSpec
): ((normal: KeyedFacts, part: number) => Result.Result<BoundParam, LiteralBound>) => {
	const placeholder = placeholderOf(spec, memberForm)
	return (normal, part) => {
		const column = placeholder(part)
		if (column === undefined) {
			return Result.ok(countParam(normal.count))
		}
		return column.form.kind === "binary"
			? Result.ok(
					defined(
						normal.binary.get(column.field),
						`the binary array of ${column.field}, a bytes column`
					)
				)
			: column.form.array(spec.relation, column.field, columnOf(normal, column.field))
	}
}

/**
 * The normalizer of a relation parameter's input, a read's and a write's alike: the relation normalizer, each value
 * parsed exactly as its column's base carrier, its facts deduplicated and in canonical order, so equal inputs give equal
 * arrays whatever their order. A refined column's domain and pattern are PostgreSQL's: its array is bound as the
 * refinement's domain's array (sql/ast.ts ArrayColumn `check`), whose receive function checks every element as the
 * parameter is bound. No parameter is of bytes, so the book its admission holds bytes values in is its own and holds
 * none (scalar/values/bytes.ts DigestBook).
 */
export const parameterNormalizer = (spec: RelationSpec): ParameterNormalizer => {
	const normalize = relationNormalizer(spec)
	return (facts, stated) => {
		const read = normalize.read(facts, stated)
		return read.ok ? normalize.admit(read.value, new DigestBook()) : read
	}
}
