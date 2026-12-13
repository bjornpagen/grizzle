import { keyCardinality, leastCardinality } from "#compiler/analysis/physical/cardinality.ts"
import { justify } from "#compiler/analysis/physical/fds.ts"
import type { LawCapability } from "#compiler/core/causes.ts"
import {
	blockSize,
	heapTupleHeaderBytes,
	itemIdBytes,
	pageHeaderBytes
} from "#compiler/core/page.ts"
import type { FieldDesc } from "#compiler/ir/desc.ts"
import type { TheoryRelation } from "#compiler/ir/law.ts"
import { alignUp, bitsPerByte, maxAlign } from "#compiler/schema/representability.ts"
import { datumBound, isFixedWidth } from "#compiler/schema/representability.ts"

/**
 * A TOAST pointer, TOAST_POINTER_SIZE: the in-line bytes a variable-length column's value moved out of line keeps in
 * its row, whatever the value's size, so the least a varlena column can cost a row.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope the in-line pointer of one variable-length value stored out of line
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/doc/src/sgml/storage.sgml#L436-L437
 * @quote the total size of an on-disk TOAST pointer datum is therefore 18 bytes regardless of the actual size of the
 *   represented value
 * @verified 2026-11-20
 */
const toastPointerBytes = 18

/**
 * The fewest tuples TOAST makes room for on one heap page, TOAST_TUPLES_PER_PAGE: a row longer than its share of a page
 * has its values moved out of line or compressed until it fits.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit tuples
 * @scope the heap tuples one page of a table holds before TOAST is tried on an insert or an update of one
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/include/access/heaptoast.h#L46
 * @quote #define TOAST_TUPLES_PER_PAGE 4
 * @verified 2026-11-26
 */
const toastTuplesPerPage = 4

/**
 * The longest heap tuple PostgreSQL stores as it is, TOAST_TUPLE_THRESHOLD: an insert or an update of a longer one has
 * its values moved out of line (heapam.c heap_prepare_insert, heap_update, then heaptoast.c heap_toast_insert_or_update),
 * which opens the table's TOAST relation and keeps it locked (toast_internals.c toast_save_datum); a row within it never
 * touches it.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope one heap tuple, its header and alignment padding included, as an insert or an update stores it
 * @derivation heaptoast.h's TOAST_TUPLE_THRESHOLD, MaximumBytesPerTuple(TOAST_TUPLES_PER_PAGE), "MAXALIGN_DOWN((BLCKSZ
 *   - MAXALIGN(SizeOfPageHeaderData + (tuplesPerPage) * sizeof(ItemIdData))) / (tuplesPerPage))"
 *   (https://github.com/postgres/postgres/blob/REL_19_0/src/include/access/heaptoast.h#L23-L26, verified 2026-11-26):
 *   a page less its header and the line pointers of its share of tuples, split among them, rounded down to the greatest
 *   alignment
 * @from {@link blockSize}, {@link pageHeaderBytes}, {@link toastTuplesPerPage}, {@link itemIdBytes}, {@link maxAlign}
 */
export const toastTupleThresholdBytes =
	Math.floor(
		(blockSize - alignUp(pageHeaderBytes + toastTuplesPerPage * itemIdBytes, maxAlign)) /
			toastTuplesPerPage /
			maxAlign
	) * maxAlign

/**
 * A heap row's size, as PostgreSQL stores it, for the one bound every relation's columns must fit: a row of its table
 * must fit one heap tuple, MaxHeapTupleSize, and a fixed-width column is never moved out of line, so a relation whose
 * fields and law columns together can exceed it holds rows PostgreSQL cannot store.
 *
 * One column of a row at the most bytes its caller's question costs it, at its alignment: the law model's, once every
 * variable-length value that can be is moved out of line (rowColumn), a fixed-width type at its typlen and alignment
 * and a variable-length one at its least in-line size, the smaller of its longest datum and a TOAST pointer, unaligned,
 * since both are held under a one-byte header; the lock count's, before any is (deploy/locks/demand.ts), each at its
 * longest datum in line. `nullable` marks a column that may hold NULL, which gives the row a null bitmap.
 */
export interface RowColumn {
	readonly bytes: number
	readonly align: number
	readonly nullable: boolean
}

/** A column of the descriptor `desc` as a row stores it at most (`RowColumn`). */
export const rowColumn = (desc: FieldDesc, nullable: boolean): RowColumn => {
	const bound = datumBound(desc)
	if (bound === undefined) {
		return { bytes: toastPointerBytes, align: 1, nullable }
	}
	return isFixedWidth(bound)
		? { bytes: bound.bytes, align: bound.align, nullable }
		: { bytes: Math.min(bound.bytes, toastPointerBytes), align: 1, nullable }
}

/**
 * The most bytes a row of these columns takes, each at the bytes `columns` gives it: its header, SizeofHeapTupleHeader
 * and a null bitmap of one bit per column when any column may be NULL, rounded up to the greatest alignment (t_hoff);
 * then each column at its alignment, in the order `columns` gives them, the order the row stores them, its attribute
 * numbers' (heaptuple.c heap_fill_tuple): a table's columns as its CREATE TABLE declares them, then each an ALTER adds,
 * so a narrower column before a wider one pads it.
 */
export const rowBytes = (columns: ReadonlyArray<RowColumn>): number => {
	const bitmap = columns.some((c) => c.nullable) ? Math.ceil(columns.length / bitsPerByte) : 0
	const header = alignUp(heapTupleHeaderBytes + bitmap, maxAlign)
	return columns.reduce((offset, c) => alignUp(offset, c.align) + c.bytes, header)
}

/**
 * The refusal of a relation whose rows can exceed `limit` bytes, MaxHeapTupleSize in the law model: its fields and every
 * law column on it, each NULL-able one held, take `rowBytes` of them; undefined for one whose every row fits.
 */
export const wideRow = (
	relation: string,
	columns: ReadonlyArray<RowColumn>,
	limit: number
): LawCapability | undefined => {
	const bytes = rowBytes(columns)
	return bytes > limit ? { kind: "wideRow", relation, limit, bytes } : undefined
}

/**
 * A stored table whose rows its keys bound (analysis/physical/cardinality.ts keyCardinality): its relation, the most
 * rows its keys' finite domains let it hold, and the most bytes a row takes (`rowBytes`), so the bytes it holds are at
 * most their product, which a reader prices a read of the whole table by.
 */
export interface HeapBound {
	readonly relation: string
	readonly rows: bigint
	readonly rowBytes: number
}

/**
 * Each stored table of `relations` (an ordinary relation's or a stored derived one's) a key of which bounds its rows:
 * the least bound any of its keys' domains gives (keyCardinality), with its heading's row bytes, each field at the most
 * it takes; a table no key bounds is none of them.
 */
export const heapBoundsOf = (
	relations: Readonly<Record<string, TheoryRelation>>
): ReadonlyArray<HeapBound> =>
	Object.values(relations).flatMap((r): ReadonlyArray<HeapBound> => {
		if (r.kind === "closed") {
			return []
		}
		const bound = leastCardinality(
			[r.primary, ...r.candidates].map((k) =>
				keyCardinality(
					k.fields.map((f) => f.type),
					justify({})
				)
			)
		)
		return bound.kind === "unbounded"
			? []
			: [
					{
						relation: r.name,
						rows: bound.rows,
						rowBytes: rowBytes(r.heading.map((f) => rowColumn(f.desc, false)))
					}
				]
	})
