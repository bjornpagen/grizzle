/**
 * A stratum's fresh counted families as columns (runtime/write/bind.ts freshOwners): the members it appends to a
 * relation, read by row off their slots' columns and their nested rows (`MemberTable`); each family's members ordered by
 * the group they name and then the family's key, one permutation of their rows, each group a run of it
 * (`FamilyGroups`); and the members each fresh group's fill drew, as the family's statement sends them, in columns of its
 * fresh layout (`FreshMembers`): a column its members state read through their rows in the table, a column the fill drew
 * written as the fill draws it. A fill builds each owner's members of a group as it fills that owner and keeps none of
 * them, so forming a call of millions of members holds no object of any one member, only a slot of a column a member.
 */

import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { writtenColumn } from "#compiler/codec/facts.ts"
import { sortPlaces } from "#compiler/core/order.ts"
import { type ColumnKey, fieldColumnKey } from "#compiler/ir/law.ts"
import type { ValuesColumn } from "#compiler/ir/products.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import { type Columns, type Texts, textsWithout } from "#compiler/runtime/write/cells.ts"
import type { NestedRow } from "#compiler/runtime/write/nesting.ts"
import { hostOfLiteral } from "#compiler/scalar/compute/literal.ts"
import {
	admitted,
	type CarrierSpec,
	compareValues,
	type TextOrder
} from "#compiler/scalar/values/identity.ts"
import type { StatedIn } from "#compiler/write/frontend/compile.ts"

/**
 * One run of a relation's appended members (`MemberTable`): a slot's facts, each column by its position among the
 * relation's columns (`facts`); or a stratum's nested rows of the relation, each its walk's cells and texts (`rows`).
 */
type Segment =
	| {
			readonly kind: "facts"
			readonly count: number
			readonly columns: ReadonlyMap<number, ValuesColumn>
	  }
	| { readonly kind: "rows"; readonly rows: ReadonlyArray<NestedRow> }

/** The members of one segment. */
const sizeOf = (segment: Segment): number =>
	segment.kind === "facts" ? segment.count : segment.rows.length

/**
 * A slot's normal facts as a segment of its relation's members, stated in `stated`: each column of the facts at the
 * position of the field it writes, the relation's own by its name, a query entry's head field by the target field its
 * head binds it to and each field the entry fixes at its literal (runtime/write/witness.ts targetFact), as one value
 * every fact holds.
 */
export const factsSegment = (
	stated: StatedIn,
	columns: Columns,
	facts: { readonly count: number; readonly columns: ReadonlyMap<string, ValuesColumn> }
): Segment => {
	const at = (name: string): number => columns.at(fieldColumnKey({ name }))
	switch (stated.kind) {
		case "relation":
			return {
				kind: "facts",
				count: facts.count,
				columns: new Map(Array.from(facts.columns, ([name, column]) => [at(name), column] as const))
			}
		case "entry": {
			const out = new Map<number, ValuesColumn>()
			for (const [head, field] of stated.entry.head) {
				const column = facts.columns.get(head)
				if (column !== undefined) {
					out.set(at(field), column)
				}
			}
			for (const fixed of stated.entry.fixed) {
				const value = hostOfLiteral(fixed.type.carrier, fixed.literal)
				out.set(at(fixed.field), { length: facts.count, at: () => value })
			}
			return { kind: "facts", count: facts.count, columns: out }
		}
	}
}

/** A stratum's nested rows of a relation as a segment of its members. */
export const rowsSegment = (rows: ReadonlyArray<NestedRow>): Segment => ({ kind: "rows", rows })

/**
 * The members a stratum appends to one relation, its slots' facts then its nested rows, each by its row: its value at a
 * column's position (`cell`), none where it holds none; the texts the write holds of its cells (cells.ts Texts), a
 * nested row's its walk's, a fact's none yet; and the column of a position every member holds (`column`), which the
 * family's statement sends through its members' rows (`FreshMembers`), none where some member holds none.
 */
export interface MemberTable {
	readonly count: number
	readonly cell: (row: number, at: number) => unknown
	/** Member `row`'s cells at every position it holds (cells.ts Cells), made for the reader that asks. */
	readonly cells: (row: number) => Array<unknown>
	readonly texts: (row: number) => Texts
	readonly column: (at: number) => ValuesColumn | undefined
}

/** The members of `segments`, in their order (`MemberTable`). */
export const memberTable = (segments: ReadonlyArray<Segment>): MemberTable => {
	const starts = segments.map((_, k) =>
		segments.slice(0, k).reduce((n, segment) => n + sizeOf(segment), 0)
	)
	const count = segments.reduce((n, segment) => n + sizeOf(segment), 0)
	/** The segment row `row` is of, and its row there. */
	const placed = (row: number): { readonly segment: Segment; readonly at: number } => {
		let k = segments.length - 1
		while (k > 0 && row < defined(starts[k], "a segment's start")) {
			k -= 1
		}
		return {
			segment: defined(segments[k], "a segment of the members"),
			at: row - defined(starts[k], "a segment's start")
		}
	}
	const cell = (row: number, at: number): unknown => {
		const { segment, at: own } = placed(row)
		return segment.kind === "facts"
			? segment.columns.get(at)?.at(own)
			: defined(segment.rows[own], "a nested row").values[at]
	}
	const noTexts: Texts = []
	return {
		count,
		cell,
		cells: (row) => {
			const { segment, at } = placed(row)
			if (segment.kind === "rows") {
				return defined(segment.rows[at], "a nested row").values.slice()
			}
			const out: Array<unknown> = []
			for (const [position, column] of segment.columns) {
				out[position] = column.at(at)
			}
			return out
		},
		texts: (row) => {
			const { segment, at } = placed(row)
			return segment.kind === "facts" ? noTexts : defined(segment.rows[at], "a nested row").texts
		},
		column: (at) => {
			const [only, ...rest] = segments
			if (only !== undefined && rest.length === 0 && only.kind === "facts") {
				return only.columns.get(at)
			}
			const holds = segments.every((segment) =>
				segment.kind === "facts"
					? segment.columns.has(at)
					: segment.rows.every((row) => row.values[at] !== undefined)
			)
			return holds ? { length: count, at: (row) => cell(row, at) } : undefined
		}
	}
}

/** A group field of a counted family as its fresh fill matches a member to its owner by: its position on each side, and
 * its values' order, equal exactly where the group's texts are (scalar/values/identity.ts textOrder). */
export interface GroupField {
	readonly member: number
	readonly owner: number
	readonly order: TextOrder
}

/** A key field of a family's members, at its position, its values in their carrier's order (identity.ts compareValues). */
export interface KeyField {
	readonly at: number
	readonly spec: CarrierSpec
}

/**
 * A counted family's appended members by the group they name: their rows in the table ordered by group, then by the
 * family's key, then by row (`order`), each group a run of it; and the run of the group an owner names (`of`), read off
 * the owner's values at the group's owner positions, empty where it names none.
 */
export interface FamilyGroups {
	readonly order: Uint32Array
	readonly of: (owner: (at: number) => unknown) => { readonly lo: number; readonly hi: number }
}

/** A family's groups over `table` (`FamilyGroups`), by its `group` fields and its `key` fields. */
export const familyGroups = (
	table: MemberTable,
	group: ReadonlyArray<GroupField>,
	key: ReadonlyArray<KeyField>
): FamilyGroups => {
	const byGroup = (i: number, j: number): number => {
		for (const g of group) {
			const order = g.order(table.cell(i, g.member), table.cell(j, g.member))
			if (order !== 0) {
				return order
			}
		}
		return 0
	}
	const byKey = (i: number, j: number): number => {
		for (const k of key) {
			const order = compareValues(
				k.spec,
				admitted(k.spec, table.cell(i, k.at)),
				admitted(k.spec, table.cell(j, k.at))
			)
			if (order !== 0) {
				return order
			}
		}
		return 0
	}
	const order = Uint32Array.from({ length: table.count }, (_, row) => row)
	const by = (i: number, j: number): number => byGroup(i, j) || byKey(i, j) || i - j
	let ordered = true
	for (let k = 1; k < order.length; k += 1) {
		if (by(k - 1, k) >= 0) {
			ordered = false
			break
		}
	}
	if (!ordered) {
		sortPlaces(order, by)
	}
	/** A member's group against an owner's, field by field. */
	const against = (row: number, owner: (at: number) => unknown): number => {
		for (const g of group) {
			const o = g.order(table.cell(row, g.member), owner(g.owner))
			if (o !== 0) {
				return o
			}
		}
		return 0
	}
	/** The first place of `order` whose member's group is not below (`strict` false) or is above (`strict` true) the
	 * owner's. */
	const bound = (owner: (at: number) => unknown, strict: boolean): number => {
		let lo = 0
		let hi = order.length
		while (lo < hi) {
			const mid = (lo + hi) >>> 1
			const o = against(defined(order[mid], "a member's place"), owner)
			if (o < 0 || (strict && o === 0)) {
				lo = mid + 1
			} else {
				hi = mid
			}
		}
		return lo
	}
	return { order, of: (owner) => ({ lo: bound(owner, false), hi: bound(owner, true) }) }
}

/**
 * The members a family's fresh groups' fills drew, as its statement sends them (runtime/write/executions.ts
 * NestedCells): `count` members, each of its fresh layout's columns, its key's first, a column of their values; and
 * each member's cells at its relation's positions, its layout's columns among them (`cells`), and the texts the write
 * holds of them (`texts`, its table row's but those the fill wrote), which the rows a write inserts are judged at
 * (runtime/write/bind.ts `inserted`).
 */
export interface FreshMembers {
	readonly count: number
	readonly columns: ReadonlyArray<ValuesColumn>
	readonly cells: (member: number) => ReadonlyArray<unknown>
	readonly texts: (member: number) => Texts
}

/** The fresh members of no group, in a layout of `width` columns. */
export const noFreshMembers = (width: number): FreshMembers => ({
	count: 0,
	columns: Array.from({ length: width }, (): ValuesColumn => []),
	cells: () => [],
	texts: () => []
})

/**
 * A family's fresh members as its fills draw them (`FreshMembers`), over its appended members `table` and its groups'
 * `order`, its fresh layout's columns at `positions` of types `types`: each group's members kept once, where its first
 * owner's fill drew them, a later fill of the group drawing over them in place. A column every member holds is read
 * through the kept members' rows in the table; every other is written, member by member, as the fill draws it, a bigint
 * column's values in one buffer.
 */
export const freshKeeper = (
	table: MemberTable,
	order: Uint32Array,
	positions: ReadonlyArray<number>,
	types: ReadonlyArray<ScalarType>
) => {
	const rows = new Uint32Array(table.count)
	/** Each group's first kept member's place among the kept, plus one, by the group's first place in `order`. */
	const kept = new Uint32Array(table.count)
	let count = 0
	const written = positions.map((at, k) =>
		table.column(at) === undefined
			? writtenColumn(defined(types[k], "a fresh layout column's type"), table.count)
			: undefined
	)
	/** The positions of the columns the fill writes, whose texts the table's rows do not hold. */
	const writtenAt: ReadonlySet<number> = new Set(
		positions.filter((_, c) => written[c] !== undefined)
	)
	return {
		/** The members of the group at places `lo` to `hi` of `order`, drawn: `drawn(k)` the `k`th member's cells. A group of
		 * no member keeps none, and marks no place, which is another group's first. */
		keep: (lo: number, hi: number, drawn: (k: number) => ReadonlyArray<unknown>): void => {
			if (hi === lo) {
				return
			}
			const first = defined(kept[lo], "a group's kept place")
			const start = first === 0 ? count : first - 1
			if (first === 0) {
				kept[lo] = count + 1
				count += hi - lo
			}
			for (let k = 0; k < hi - lo; k += 1) {
				rows[start + k] = defined(order[lo + k], "a member's place")
				const cells = drawn(k)
				for (const [c, writer] of written.entries()) {
					writer?.set(start + k, cells[defined(positions[c], "a fresh layout position")])
				}
			}
		},
		done: (): FreshMembers => {
			const keptRows = rows.subarray(0, count)
			const columns = positions.map((at, c): ValuesColumn => {
				const writer = written[c]
				if (writer !== undefined) {
					return writer.column(count)
				}
				const source = defined(table.column(at), "a column every member holds")
				return {
					length: count,
					at: (member) => source.at(defined(keptRows[member], "a kept member's row"))
				}
			})
			return {
				count,
				columns,
				cells: (member) => {
					const cells = table.cells(defined(keptRows[member], "a kept member's row"))
					for (const [c, writer] of written.entries()) {
						if (writer !== undefined) {
							cells[defined(positions[c], "a fresh layout position")] = defined(
								columns[c],
								"a written column"
							).at(member)
						}
					}
					return cells
				},
				texts: (member) =>
					textsWithout(table.texts(defined(keptRows[member], "a kept member's row")), writtenAt)
			}
		}
	}
}

/** The positions of a fresh layout's columns among `columns`, its key's first. */
export const layoutPositions = (
	columns: Columns,
	layout: {
		readonly key: ReadonlyArray<{ readonly key: ColumnKey }>
		readonly columns: ReadonlyArray<{ readonly key: ColumnKey }>
	}
): ReadonlyArray<number> => [...layout.key, ...layout.columns].map((c) => columns.at(c.key))
