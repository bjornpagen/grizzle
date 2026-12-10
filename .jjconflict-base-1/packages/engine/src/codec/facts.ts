/**
 * Facts held as columns (ir/products.ts NormalFacts): a relation input's facts as the host normalizes them, each field's
 * values in one column, and no object of any one fact. A call of millions of facts holds each value where its caller
 * stated it, once, plus one slot of a column a field and, a field whose order is its texts', each value's text once:
 * what forming the call costs beyond its caller's own facts and its wire bytes, never a record, an identity or a map
 * entry a fact.
 *
 * The algebra normalization runs on them, each a pass over columns:
 * - `normalFacts`, the one mint: admitted columns sorted by identity, canonical order, and each identity kept once, its
 *   first fact's: one scan and no sort where they already stand in order;
 * - `besides`, columns beside the facts' own or over them, the facts, their identities and their order kept;
 * - `concatenated`, the facts of several normal inputs of one heading as one normal input, the first fact of each
 *   identity kept;
 * - `without`, the facts of one normal input whose identities another does not hold: a merge of the two orders;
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
import type {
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

/** Admitted values in arrays, a column of each field by its name: what normalFacts takes. */
type AdmittedColumns = ReadonlyMap<string, ReadonlyArray<unknown>>

/**
 * The identity columns of facts admitted as `columns` under the identity `fields`: each field's values its column
 * itself, a `spelled` field's texts each worked out here, once, where the facts are admitted, and read by every
 * comparison of them after.
 */
const identityColumns = (
	fields: ReadonlyArray<IdentityField>,
	columns: AdmittedColumns
): ReadonlyArray<IdentityColumn> =>
	fields.map((field): IdentityColumn => {
		const values = defined(columns.get(field.name), `the column of identity field ${field.name}`)
		switch (field.kind) {
			case "ordered":
				return { field, values }
			case "spelled":
				return { field, values, texts: values.map(field.text) }
		}
	})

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
			readonly values: ReadonlyArray<unknown>
	  }
	| { readonly kind: "texts"; readonly text: (row: number) => string }

/** Identity column `own` as one side of a comparison with `other`. */
const sideOf = (own: IdentityColumn, other: IdentityColumn): ColumnSide => {
	if ("texts" in own) {
		const { texts } = own
		return { kind: "texts", text: (row) => defined(texts[row], "a fact's text") }
	}
	const { field, values } = own
	return other.field.kind === "ordered" && other.field.order === field.order
		? { kind: "ordered", order: field.order, values }
		: { kind: "texts", text: (row) => field.text(values[row]) }
}

/** A side's text of fact `row`, which a comparison reads only where the two sides are not of one order. */
const textOf = (side: ColumnSide, row: number): string =>
	side.kind === "texts"
		? side.text(row)
		: defect("an ordered side's text, read only against another order")

/** Two sides' order of fact `i` of `left` and `j` of `right`: one order's, or their texts' code points. */
const sidesOrder = (left: ColumnSide, right: ColumnSide, i: number, j: number): -1 | 0 | 1 =>
	left.kind === "ordered" && right.kind === "ordered"
		? left.order(left.values[i], right.values[j])
		: compareCodePoints(textOf(left, i), textOf(right, j))

/**
 * The order of fact `i` of `a` and fact `j` of `b` by identity: column by column, a list before every list it begins.
 * Each pair of columns is read as `sideOf` sides once, so a comparison reads two arrays a field.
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
 * The facts of `facts` at `rows`, in their order: every column, and every identity column's values and texts, gathered
 * once each, an identity column's values that are a column itself gathered with it, as one array.
 */
const kept = (facts: FactColumns, rows: ArrayLike<number>): NormalFacts => {
	const gathered = new Map<ValuesColumn, ReadonlyArray<unknown>>()
	const at = (column: ValuesColumn): ReadonlyArray<unknown> =>
		gathered.getOrInsertComputed(column, () =>
			Array.from({ length: rows.length }, (_, k) => column.at(defined(rows[k], "a kept fact")))
		)
	return mintNormal(
		Object.freeze({
			count: rows.length,
			identity: facts.identity.map((c): IdentityColumn => {
				if ("texts" in c) {
					const { texts } = c
					return {
						...c,
						values: at(c.values),
						texts: Array.from({ length: rows.length }, (_, k) =>
							defined(texts[defined(rows[k], "a kept fact")], "a kept fact's text")
						)
					}
				}
				return { ...c, values: at(c.values) }
			}),
			columns: new Map(Array.from(facts.columns, ([name, column]) => [name, at(column)] as const))
		})
	)
}

/** normalFacts of facts whose identity columns are made already: admitted ones, or several inputs' appended. */
const normalOf = (facts: FactColumns): NormalFacts => {
	const order = rowOrder(facts.identity, facts.identity)
	let ordered = true
	for (let at = 1; at < facts.count; at += 1) {
		if (order(at - 1, at) >= 0) {
			ordered = false
			break
		}
	}
	if (ordered) {
		return mintNormal(Object.freeze({ ...facts }))
	}
	const places = new Uint32Array(facts.count)
	for (let at = 0; at < facts.count; at += 1) {
		places[at] = at
	}
	places.sort((i, j) => order(i, j) || i - j)
	const firsts: Array<number> = []
	for (let at = 0; at < places.length; at += 1) {
		const place = defined(places[at], "a sorted place")
		if (at === 0 || order(defined(places[at - 1], "the place before"), place) !== 0) {
			firsts.push(place)
		}
	}
	return kept(facts, firsts)
}

/**
 * The normal facts of `count` facts admitted as `columns`, their identity `fields` (ir/products.ts NormalFacts): in
 * identity order, each identity once, its first fact kept, as a stable sort and a scan of its runs leave them. Facts
 * already strictly in order, as a caller's often are, are found so by one scan and kept as they are, their columns
 * themselves; otherwise the facts' places are sorted, ties by place, and every column gathered once at the places kept.
 */
export const normalFacts = (
	count: number,
	fields: ReadonlyArray<IdentityField>,
	columns: AdmittedColumns
): NormalFacts => normalOf({ count, identity: identityColumns(fields, columns), columns })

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
 * fact where two hold it. One input is itself. Every array of the inputs is appended, input by input, an array every
 * input holds as one with another appended once, as one.
 */
export const concatenated = (
	inputs: readonly [NormalFacts, ...ReadonlyArray<NormalFacts>]
): NormalFacts => {
	const [first, ...rest] = inputs
	if (rest.length === 0) {
		return first
	}
	const names = [...first.columns.keys()]
	/** An input's columns in `names`' order, then each identity column's values and its texts. */
	const arraysOf = (input: NormalFacts): ReadonlyArray<ValuesColumn> => {
		if (input.columns.size !== names.length || input.identity.length !== first.identity.length) {
			defect("normal inputs of one slot of different headings")
		}
		return [
			...names.map((name) =>
				defined(input.columns.get(name), `the column ${name} of an input of the slot`)
			),
			...input.identity.flatMap((c) => ("texts" in c ? [c.values, c.texts] : [c.values]))
		]
	}
	const each = inputs.map(arraysOf)
	const firstArrays = defined(each[0], "the first input's arrays")
	/** The first place of an array every input holds as one with its array at `at`. */
	const laneOf = (at: number): number =>
		firstArrays.findIndex((_, k) => each.every((arrays) => arrays[k] === arrays[at]))
	const lanes = new Map<number, Array<unknown>>()
	const out = firstArrays.map((_, at) => lanes.getOrInsertComputed(laneOf(at), () => []))
	for (const arrays of each) {
		for (const [lane, target] of lanes) {
			const own = defined(arrays[lane], "an input's array")
			for (let row = 0; row < own.length; row += 1) {
				target.push(own.at(row))
			}
		}
	}
	const array = (at: number): ReadonlyArray<unknown> => defined(out[at], "an appended array")
	let next = names.length
	const identity = first.identity.map((c): IdentityColumn => {
		const values = array(next)
		next += 1
		if (!("texts" in c)) {
			return { ...c, values }
		}
		const texts = array(next).map(String)
		next += 1
		return { ...c, values, texts }
	})
	return normalOf({
		count: inputs.reduce((n, input) => n + input.count, 0),
		identity,
		columns: new Map(names.map((name, at) => [name, array(at)] as const))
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
	const rows: Array<number> = []
	for (let at = 0; at < left.count; at += 1) {
		if (dropped[at] === 0) {
			rows.push(at)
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
): ReadonlyArray<string> | undefined => {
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
