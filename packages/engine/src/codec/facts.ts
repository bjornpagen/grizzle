/**
 * Facts held as columns (ir/products.ts NormalFacts): a relation input's facts as the host normalizes them, each field's
 * values in one column, and no object of any one fact. Admission's columns are the call's snapshot of its facts, each
 * value as admission fixed it, once, in the caller's order (codec/recordset.ts read): a slot of 4 B a value, the value
 * itself shared with the caller where its carrier keeps it as stated. Normal facts read those columns through one order
 * index, a Uint32Array of their places, 4 B a fact (`PlacedColumn`), and copy no value: a call of millions of facts
 * holds, past its caller's own facts and its wire bytes, the snapshot's slots, the index, and, a field whose order is
 * its texts' (ir/products.ts IdentityField `spelled`), each value's text once; never a record, an identity or a map
 * entry a fact. No reader reads a caller's object again: every column reads what admission fixed.
 *
 * The algebra normalization runs on them, each a pass over the index, never over values:
 * - `normalFacts`, the one mint: admitted columns sorted by identity, canonical order, and each identity kept once, its
 *   first fact's: one scan and no sort where they already stand in order, otherwise their places sorted where they
 *   stand (core/order.ts sortPlaces) and the index read off them;
 * - `besides`, columns beside the facts' own or over them, the facts, their identities and their order kept;
 * - `concatenated`, the facts of several normal inputs of one heading as one normal input, the first fact of each
 *   identity kept, read through the inputs appended (`AppendedColumn`);
 * - `without`, the facts of one normal input whose identities another does not hold: a merge of the two orders, the
 *   kept facts' index composed with the input's;
 * - `factAt`, one fact as a record, for the few readers that read a fact whole (a refusal's witness, a family's fill).
 *
 * Two facts' identities are compared field by field in field-name order, each by its values' canonical texts' code
 * point order, a list before every list it begins: core/text.ts compareTextsIds's order of their identities, read off
 * the columns, each field by its own order where it has one (ir/products.ts IdentityField `ordered`), by the texts its
 * admission worked out once otherwise.
 */

import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { compareCodePoints } from "@bjornpagen/grizzle-text/text"
import { nominal } from "#compiler/core/brand.ts"
import { sha256Octets } from "#compiler/core/digest.ts"
import { sortPlaces } from "#compiler/core/order.ts"
import type {
	FactsColumn,
	ValuesColumn,
	FactRecord,
	IdentityColumn,
	IdentityField,
	NormalFacts
} from "#compiler/ir/products.ts"
import type { Carrier, ScalarType } from "#compiler/ir/scalar.ts"
import { admitted } from "#compiler/scalar/values/identity.ts"

/**
 * SHA-256 digests the host computed, one of each fact (a key generation's, runtime/write/normalize.ts filledFacts), each
 * its 32 bytes at its fact's place in one buffer of the column's own, as the column's array sends them: no object of
 * any one digest but a view a reader reads it through.
 */
class DigestColumn implements ValuesColumn {
	readonly bytes: Uint8Array
	/** The digests in `bytes`, 32 of its bytes each. */
	constructor(bytes: Uint8Array) {
		this.bytes = bytes
	}
	get length(): number {
		return this.bytes.length / sha256Octets
	}
	/** Digest `index`, a view of its bytes in the column's buffer. */
	at(index: number): Uint8Array {
		return this.bytes.subarray(index * sha256Octets, (index + 1) * sha256Octets)
	}
	/** Digest `index` set to `digest`'s 32 bytes, copied into the column's buffer. */
	set(index: number, digest: Uint8Array): void {
		if (digest.length !== sha256Octets) {
			defect("a SHA-256 digest of 32 bytes")
		}
		this.bytes.set(digest, index * sha256Octets)
	}
}

/** A column the host fills place by place, as its values come: each value set at its place, then read as a column of its
 * first `count`. */
export interface WrittenColumn {
	readonly set: (place: number, value: unknown) => void
	readonly column: (count: number) => ValuesColumn
}

/**
 * A written column of `size` places for values of `type`, held as its array sends them: a SHA-256 digest's each its 32
 * bytes in one buffer (`DigestColumn`), an int8's (a natural's among them) in one buffer of 64-bit integers, any other's
 * in an array of its values. The one way the host holds a column it fills: a key generation's (runtime/write/normalize.ts
 * filledFacts), a fresh member's drawn column and a fresh owner's (runtime/write/fresh.ts, bind.ts freshOwners).
 */
export const writtenColumn = (type: ScalarType, size: number): WrittenColumn => {
	const written: (size: number) => WrittenColumn = writtenColumns[type.carrier]
	return written(size)
}

/** A written column of a SHA-256 digest's values, each its 32 bytes in one buffer (`DigestColumn`). */
const writtenDigests = (size: number): WrittenColumn => {
	const digests = new DigestColumn(new Uint8Array(size * sha256Octets))
	return {
		set: (place, value) => {
			digests.set(place, admitted({ carrier: "sha256" }, value))
		},
		column: (count) => new DigestColumn(digests.bytes.subarray(0, count * sha256Octets))
	}
}

/** A written column of an int8's values (a natural's among them) in one buffer of 64-bit integers. */
const writtenIntegers = (size: number): WrittenColumn => {
	const values = new BigInt64Array(size)
	return {
		set: (place, value) => {
			if (typeof value !== "bigint") {
				defect("an int8 value the host filled")
			}
			values[place] = value
		},
		column: (count) => values.subarray(0, count)
	}
}

/** A written column of values held as they are, in an array. */
const writtenValues = (): WrittenColumn => {
	const values: Array<unknown> = []
	return {
		set: (place, value) => {
			values[place] = value
		},
		column: (count) => {
			values.length = count
			return values
		}
	}
}

/** Each carrier's written column (`writtenColumn`): a digest's and an int8's packed, every other's an array. */
const writtenColumns: { readonly [C in Carrier]: (size: number) => WrittenColumn } = {
	sha256: writtenDigests,
	int8: writtenIntegers,
	int2: writtenValues,
	int4: writtenValues,
	numeric: writtenValues,
	float4: writtenValues,
	float8: writtenValues,
	money: writtenValues,
	bool: writtenValues,
	uuid: writtenValues,
	date: writtenValues,
	inet: writtenValues,
	cidr: writtenValues,
	text: writtenValues,
	bytes: writtenValues,
	code: writtenValues,
	bits: writtenValues,
	range4: writtenValues,
	range8: writtenValues,
	rangeDate: writtenValues,
	vector: writtenValues,
	tsvector: writtenValues,
	exactInteger: writtenValues,
	exactMoney: writtenValues,
	variant: writtenValues
}

/** The brand's one claim, which only this module makes. */
const mintNormal = nominal<Pick<NormalFacts, "count" | "identity" | "columns">, NormalFacts>()

/** Facts' columns as normalOf takes them: `count` facts, their identity's columns, and every column by name. */
interface FactColumns {
	readonly count: number
	readonly identity: ReadonlyArray<IdentityColumn>
	readonly columns: ReadonlyMap<string, ValuesColumn>
}

/**
 * Admitted values in arrays, a column of each field by its name, each its fact's at its place in the read: what
 * normalFacts takes, the read's own arrays (codec/recordset.ts read), which no other holder reads, so normalFacts puts
 * their values in order where they stand.
 */
type AdmittedColumns = ReadonlyMap<string, Array<unknown>>

/** Place `k` of `places`, one of its indexes. */
const placeAt = (places: Uint32Array, k: number): number =>
	places[k] ?? defect("a place among the order index's")

/**
 * A column of normal facts read through their order index: value `k` its source's at `places[k]`, the source a read's
 * admitted column (or several inputs' appended, `AppendedColumn`), so normal facts hold no value of their own, only the
 * index, 4 B a fact, which every column of one ordering shares.
 */
class PlacedColumn<V> implements FactsColumn<V> {
	readonly source: FactsColumn<V>
	readonly places: Uint32Array
	/** `source`'s values at `places`, in their order. */
	constructor(source: FactsColumn<V>, places: Uint32Array) {
		this.source = source
		this.places = places
	}
	get length(): number {
		return this.places.length
	}
	at(k: number): V {
		return this.source.at(placeAt(this.places, k))
	}
}

/** Whether `column` is read through an order index already (`PlacedColumn`). */
const isPlaced = <V>(column: FactsColumn<V>): column is PlacedColumn<V> =>
	column instanceof PlacedColumn

/**
 * Several columns read as one, each after the one before (`concatenated`): value `p` the value of the part whose
 * places it falls among, found by a binary search of the parts' starts, so appending holds no value of its own.
 */
class AppendedColumn<V> implements FactsColumn<V> {
	readonly parts: ReadonlyArray<FactsColumn<V>>
	/** Each part's first place, then the places of all of them. */
	readonly starts: Uint32Array
	/** `parts` appended. */
	constructor(parts: ReadonlyArray<FactsColumn<V>>) {
		this.parts = parts
		this.starts = new Uint32Array(parts.length + 1)
		for (const [k, part] of parts.entries()) {
			this.starts[k + 1] = placeAt(this.starts, k) + part.length
		}
	}
	get length(): number {
		return placeAt(this.starts, this.parts.length)
	}
	at(p: number): V {
		let lo = 0
		let hi = this.parts.length - 1
		while (lo < hi) {
			const mid = (lo + hi + 1) >> 1
			if (placeAt(this.starts, mid) <= p) {
				lo = mid
			} else {
				hi = mid - 1
			}
		}
		return defined(this.parts[lo], "an appended part").at(p - placeAt(this.starts, lo))
	}
}

/** The texts of a spelled identity field as a column, each its fact's at its place, as many as the array holds now. */
const textsColumn = (texts: ReadonlyArray<string>): FactsColumn<string> => ({
	get length() {
		return texts.length
	},
	at: (row) => defined(texts[row], "a fact's text")
})

/**
 * The identity columns of facts admitted as `columns` under the identity `fields`, and the arrays of texts they spell:
 * each field's values its column itself, a `spelled` field's texts each worked out here, once, where the facts are
 * admitted, in an array of its own, and read by every comparison of them after.
 */
const identityColumns = (
	fields: ReadonlyArray<IdentityField>,
	columns: AdmittedColumns
): {
	readonly identity: ReadonlyArray<IdentityColumn>
	readonly texts: ReadonlyArray<Array<string>>
} => {
	const texts: Array<Array<string>> = []
	const identity = fields.map((field): IdentityColumn => {
		const values = defined(columns.get(field.name), `the column of identity field ${field.name}`)
		switch (field.kind) {
			case "ordered":
				return { field, values }
			case "spelled": {
				const spelled = values.map(field.text)
				texts.push(spelled)
				return { field, values, texts: textsColumn(spelled) }
			}
		}
	})
	return { identity, texts }
}

/**
 * How one identity column of a side of a comparison is read: by its values in their own order (`ordered`), where the
 * other side's column is of the same order, which spells its values one way; or by texts (`texts`), its own where it is
 * `spelled`, an `ordered` column's spelled from its values, which only a comparison with a column of another order
 * reads.
 */
type ColumnSide =
	| {
			readonly kind: "ordered"
			readonly order: (a: unknown, b: unknown) => -1 | 0 | 1
			readonly values: ValuesColumn
	  }
	| { readonly kind: "texts"; readonly text: (row: number) => string }

/** Identity column `own` as one side of a comparison with `other`. */
const sideOf = (own: IdentityColumn, other: IdentityColumn): ColumnSide => {
	if ("texts" in own) {
		const { texts } = own
		return { kind: "texts", text: (row) => texts.at(row) }
	}
	const { field, values } = own
	return other.field.kind === "ordered" && other.field.order === field.order
		? { kind: "ordered", order: field.order, values }
		: { kind: "texts", text: (row) => field.text(values.at(row)) }
}

/** A side's text of fact `row`, which a comparison reads only where the two sides are not of one order. */
const textOf = (side: ColumnSide, row: number): string =>
	side.kind === "texts"
		? side.text(row)
		: defect("an ordered side's text, read only against another order")

/** Two sides' order of fact `i` of `left` and `j` of `right`: one order's, or their texts' code points. */
const sidesOrder = (left: ColumnSide, right: ColumnSide, i: number, j: number): -1 | 0 | 1 =>
	left.kind === "ordered" && right.kind === "ordered"
		? left.order(left.values.at(i), right.values.at(j))
		: compareCodePoints(textOf(left, i), textOf(right, j))

/**
 * The order of fact `i` of `a` and fact `j` of `b` by identity: column by column, a list before every list it begins.
 * Each pair of columns is read as `sideOf` sides once, so a comparison reads two columns a field.
 */
const rowOrder = (
	a: ReadonlyArray<IdentityColumn>,
	b: ReadonlyArray<IdentityColumn>
): ((i: number, j: number) => -1 | 0 | 1) => {
	const shared = Math.min(a.length, b.length)
	const sides = Array.from({ length: shared }, (_, k) => {
		const x = defined(a[k], "an identity column")
		const y = defined(b[k], "an identity column")
		return { left: sideOf(x, y), right: sideOf(y, x) }
	})
	const tail: -1 | 0 | 1 = a.length < b.length ? -1 : a.length > b.length ? 1 : 0
	return (i, j) => {
		for (const { left, right } of sides) {
			const order = sidesOrder(left, right, i, j)
			if (order !== 0) {
				return order
			}
		}
		return tail
	}
}

/**
 * The facts of `facts` at `rows`, in their order, every column read through one order index and none copied: a column
 * read through an index already (`PlacedColumn`) through the index composed with `rows`, one array for every column of
 * one index, any other through `rows` itself; a column the facts hold twice, an identity column's values that are a
 * column itself, one view.
 */
const kept = (facts: FactColumns, rows: Uint32Array): NormalFacts => {
	const composed = new Map<Uint32Array, Uint32Array>()
	const placed = <V>(column: FactsColumn<V>): FactsColumn<V> =>
		isPlaced(column)
			? new PlacedColumn<V>(
					column.source,
					composed.getOrInsertComputed(column.places, (places) =>
						rows.map((row) => placeAt(places, row))
					)
				)
			: new PlacedColumn(column, rows)
	const views = new Map<ValuesColumn, ValuesColumn>()
	const at = (column: ValuesColumn): ValuesColumn =>
		views.getOrInsertComputed(column, () => placed(column))
	return mintNormal(
		Object.freeze({
			count: rows.length,
			identity: facts.identity.map((c): IdentityColumn =>
				"texts" in c
					? { ...c, values: at(c.values), texts: placed(c.texts) }
					: { ...c, values: at(c.values) }
			),
			columns: new Map(Array.from(facts.columns, ([name, column]) => [name, at(column)] as const))
		})
	)
}

/**
 * The places of `count` facts in identity order under `order`, each identity's first place only: none where the facts
 * stand strictly in order already, which one scan finds; otherwise every place sorted where it stands (core/order.ts
 * sortPlaces), ties by place, and each identity's first moved to the front of the array, `firsts` of them.
 */
const firstPlaces = (
	count: number,
	order: (i: number, j: number) => -1 | 0 | 1
):
	| { readonly kind: "ordered" }
	| { readonly kind: "sorted"; readonly places: Uint32Array; readonly firsts: number } => {
	let inOrder = true
	for (let at = 1; at < count; at += 1) {
		if (order(at - 1, at) >= 0) {
			inOrder = false
			break
		}
	}
	if (inOrder) {
		return { kind: "ordered" }
	}
	const places = new Uint32Array(count)
	for (let at = 0; at < count; at += 1) {
		places[at] = at
	}
	sortPlaces(places, (i, j) => order(i, j) || i - j)
	let firsts = 0
	for (let at = 0; at < places.length; at += 1) {
		const place = placeAt(places, at)
		if (firsts === 0 || order(placeAt(places, firsts - 1), place) !== 0) {
			places[firsts] = place
			firsts += 1
		}
	}
	return { kind: "sorted", places, firsts }
}

/**
 * normalFacts of facts whose identity columns are made already and whose columns are views of others' (several
 * inputs' appended): their first places in identity order (`firstPlaces`), and the facts read through them (`kept`).
 */
const normalOf = (facts: FactColumns): NormalFacts => {
	const firsts = firstPlaces(facts.count, rowOrder(facts.identity, facts.identity))
	return firsts.kind === "ordered"
		? mintNormal(Object.freeze({ ...facts }))
		: kept(facts, firsts.places.subarray(0, firsts.firsts))
}

/** The bit of a place that marks it some first place's source (`ordered`). */
const sourceBit = 0x80000000
/** The bit of a place that marks its slot written (`ordered`). */
const doneBit = 0x40000000
/** The bits of a place below its two marks: the place itself, below hostMapMaxEntries (2^24), which a call's facts are
 * held to (core/text.ts FactTally) before any place is made. */
const placeBits = 0x3fffffff

/**
 * `arrays`, each of one value a fact, put in the order `places` names, where they stand: slot `k` below `firsts` takes
 * the value at `places[k]`, and every array is cut to its first `firsts`, the values no first place names dropped. The
 * places name each fact at most once, so slots pulling from their places are paths and cycles: each path is walked
 * from its head, a slot no place names, whose own value no slot pulls, and each cycle from any slot, its first value
 * held aside, so every value is moved once and none is read after it is overwritten. Each place's two high bits mark it
 * a source and its slot written, so the walk holds nothing past `places` itself, which the sort held already.
 */
const ordered = (
	arrays: ReadonlyArray<Array<unknown>>,
	places: Uint32Array,
	firsts: number
): void => {
	const sourceOf = (k: number): number => placeAt(places, k) & placeBits
	const mark = (k: number, bit: number): void => {
		places[k] = (placeAt(places, k) | bit) >>> 0
	}
	const marked = (k: number, bit: number): boolean => (placeAt(places, k) & bit) !== 0
	places.fill(0, firsts)
	for (let k = 0; k < firsts; k += 1) {
		mark(sourceOf(k), sourceBit)
	}
	const move = (to: number, from: number): void => {
		for (const array of arrays) {
			array[to] = array[from]
		}
	}
	for (let head = 0; head < firsts; head += 1) {
		if (marked(head, sourceBit) || marked(head, doneBit)) {
			continue
		}
		for (let at = head; at < firsts && !marked(at, doneBit);) {
			const from = sourceOf(at)
			move(at, from)
			mark(at, doneBit)
			at = from
		}
	}
	for (let start = 0; start < firsts; start += 1) {
		if (marked(start, doneBit)) {
			continue
		}
		const held = arrays.map((array) => array[start])
		let at = start
		for (let from = sourceOf(at); from !== start; from = sourceOf(at)) {
			move(at, from)
			mark(at, doneBit)
			at = from
		}
		for (const [k, array] of arrays.entries()) {
			array[at] = held[k]
		}
		mark(at, doneBit)
	}
	for (const array of arrays) {
		array.length = firsts
	}
}

/**
 * The normal facts of `count` facts admitted as `columns`, their identity `fields` (ir/products.ts NormalFacts): in
 * identity order, each identity once, its first fact kept, as a stable sort and a scan of its runs leave them. Facts
 * already strictly in order, as a caller's often are, are found so by one scan and kept as they are; otherwise their
 * places are sorted where they stand (`firstPlaces`) and every array, each column and each spelled field's texts, put
 * in that order where it stands (`ordered`), the places dropped after: the facts' columns are the read's own arrays, in
 * canonical order, and normal facts hold nothing past them.
 */
export const normalFacts = (
	count: number,
	fields: ReadonlyArray<IdentityField>,
	columns: AdmittedColumns
): NormalFacts => {
	const { identity, texts } = identityColumns(fields, columns)
	const firsts = firstPlaces(count, rowOrder(identity, identity))
	if (firsts.kind === "ordered") {
		return mintNormal(Object.freeze({ count, identity, columns }))
	}
	ordered([...new Set([...columns.values(), ...texts])], firsts.places, firsts.firsts)
	return mintNormal(Object.freeze({ count: firsts.firsts, identity, columns }))
}

/**
 * `normal` with `columns` beside its own or over them, each `normal.count` long: its facts, their identities and their
 * order as they are, so still normal. A key generation's values the host filled, a slot's counts at their start, an
 * owner's counts and ends its fill drew.
 */
export const besides = (
	normal: NormalFacts,
	columns: ReadonlyMap<string, ValuesColumn>
): NormalFacts => {
	for (const [name, column] of columns) {
		if (column.length !== normal.count) {
			defect(`the column ${name} beside ${normal.count} normal facts, of ${column.length} values`)
		}
	}
	return mintNormal(
		Object.freeze({
			count: normal.count,
			identity: normal.identity,
			columns: new Map([...normal.columns, ...columns])
		})
	)
}

/**
 * The facts of `inputs`, normal inputs of one slot's heading, as one normal input: each identity once, the first input's
 * fact where two hold it. One input is itself. Every column of the inputs is read appended, input by input
 * (`AppendedColumn`), a column every input holds as one with another appended once, as one, and no value copied.
 */
export const concatenated = (
	inputs: readonly [NormalFacts, ...ReadonlyArray<NormalFacts>]
): NormalFacts => {
	const [first, ...rest] = inputs
	if (rest.length === 0) {
		return first
	}
	const names = [...first.columns.keys()]
	/** An input's columns in `names`' order, then each identity column's values. */
	const columnsOf = (input: NormalFacts): ReadonlyArray<ValuesColumn> => {
		if (input.columns.size !== names.length || input.identity.length !== first.identity.length) {
			defect("normal inputs of one slot of different headings")
		}
		return [
			...names.map((name) =>
				defined(input.columns.get(name), `the column ${name} of an input of the slot`)
			),
			...input.identity.map((c) => c.values)
		]
	}
	const each = inputs.map(columnsOf)
	const firstColumns = defined(each[0], "the first input's columns")
	/** The first place of a column every input holds as one with its column at `at`. */
	const laneOf = (at: number): number =>
		firstColumns.findIndex((_, k) => each.every((columns) => columns[k] === columns[at]))
	const lanes = new Map<number, ValuesColumn>()
	const appended = (at: number): ValuesColumn =>
		lanes.getOrInsertComputed(
			laneOf(at),
			(lane) =>
				new AppendedColumn(each.map((columns) => defined(columns[lane], "an input's column")))
		)
	const identity = first.identity.map((c, k): IdentityColumn => {
		const values = appended(names.length + k)
		if (!("texts" in c)) {
			return { ...c, values }
		}
		const texts = new AppendedColumn(
			inputs.map((input) => {
				const own = defined(input.identity[k], "an identity column of an input")
				return "texts" in own
					? own.texts
					: defect("normal inputs of one slot of different headings")
			})
		)
		return { ...c, values, texts }
	})
	return normalOf({
		count: inputs.reduce((n, input) => n + input.count, 0),
		identity,
		columns: new Map(names.map((name, at) => [name, appended(at)] as const))
	})
}

/**
 * The facts of `left` whose identities none of `rights` holds, in their order: a merge of each pair's orders. `left`
 * itself where none is dropped.
 */
export const without = (left: NormalFacts, rights: ReadonlyArray<NormalFacts>): NormalFacts => {
	const dropped = new Uint8Array(left.count)
	let drops = 0
	for (const right of rights) {
		const order = rowOrder(left.identity, right.identity)
		let j = 0
		for (let i = 0; i < left.count && j < right.count;) {
			const o = order(i, j)
			if (o < 0) {
				i += 1
			} else if (o > 0) {
				j += 1
			} else {
				if (dropped[i] === 0) {
					dropped[i] = 1
					drops += 1
				}
				i += 1
				j += 1
			}
		}
	}
	if (drops === 0) {
		return left
	}
	const rows = new Uint32Array(left.count - drops)
	let next = 0
	for (let at = 0; at < left.count; at += 1) {
		if (dropped[at] === 0) {
			rows[next] = at
			next += 1
		}
	}
	return kept(left, rows)
}

/** Two facts, `i` of `a` and `j` of `b`, by identity (`rowOrder`): what the host's checks order facts of two inputs by. */
export const factOrder = (a: NormalFacts, b: NormalFacts): ((i: number, j: number) => -1 | 0 | 1) =>
	rowOrder(a.identity, b.identity)

/** The texts `normal`'s admission worked out of identity field `field`'s values, where it is a `spelled` one. */
export const spelledTextsOf = (
	normal: NormalFacts,
	field: string
): FactsColumn<string> | undefined => {
	const column = normal.identity.find((c) => c.field.name === field)
	return column !== undefined && "texts" in column ? column.texts : undefined
}

/** Fact `row` of `normal` as a frozen record of every column's value, of no prototype, so a field named __proto__ is one. */
export const factAt = (normal: NormalFacts, row: number): FactRecord => {
	const record: Record<string, unknown> = {}
	Reflect.setPrototypeOf(record, null)
	for (const [name, column] of normal.columns) {
		record[name] = column.at(row)
	}
	return Object.freeze(record)
}

/** Every fact of `normal` as a record (`factAt`), in its order: what a reader that reads facts whole reads. */
export const factRecords = (normal: NormalFacts): ReadonlyArray<FactRecord> =>
	Array.from({ length: normal.count }, (_, row) => factAt(normal, row))

/** The column of `field` of `normal`: a field of its heading or one beside it. */
export const columnOf = (normal: NormalFacts, field: string): ValuesColumn =>
	defined(normal.columns.get(field), `the column of ${field} among normal facts`)
