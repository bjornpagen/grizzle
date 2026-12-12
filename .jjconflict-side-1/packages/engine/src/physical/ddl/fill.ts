/**
 * Each table's storage parameters, derived from what the installation states of it, never from a workload's rates
 * (Bjorn's adopted rule, 2026-12-11: "heap fillfactor derived by construction"): a mutable relation's heap fill, its
 * fillfactor, and an immutable relation's freeze age at its first vacuum (frozenAtFirstVacuum); one object a table,
 * tableStorage (addTableStorage), since a table is one of the two or neither.
 *
 * PostgreSQL 19.0 updates a row in place, a heap-only tuple with no new index entry, only where its new version fits
 * the page the old one is on (heapam.c heap_update: the new tuple stays on its buffer when its MAXALIGNed length is at
 * most PageGetHeapFreeSpace, and is heap-only only there), and only where no index reads a column whose datum changed
 * (HeapDetermineColumnsInfo). An insert fills a page until its free space would fall below the fill's reserve
 * (hio.c RelationGetBufferForTuple: a page takes a tuple of `len` while len + saveFreeSpace fits its free space,
 * saveFreeSpace = RelationGetTargetPageFreeSpace, BLCKSZ * (100 - fillfactor) / 100), and a page is pruned of the
 * versions no snapshot sees on its next access once its free space falls below the larger of that reserve and a tenth
 * of the page (pruneheap.c heap_page_prune_opt). At the default fill, 100, inserts pack a page full: the first update of
 * any row on it finds no room, nothing to prune, and moves the row to another page with a new entry in every index.
 *
 * So a mutable relation's table some served write updates in place, where an update may change no column an index
 * reads, keeps room on each page for one new version of every row the page holds at its widest: the bound of one
 * generation, each row updated at most once while the snapshots its old version is visible to last. A row then needs,
 * at its widest, its live version, its new one and the redirecting line pointer a pruned heap-only chain leaves at its
 * root: two tuples of the widest row and three line pointers. The rows a page holds are the fewest of what its bytes and
 * its line pointers give (`rowsPerPage`), and the fill stops an insert past them (`reserveOf`). A page of rows narrower
 * than the widest holds more of them in the same bytes; each keeps room for its new version while the version is no
 * wider than the row it replaces, which an update keeping every unchanged field's stored datum (write/put/statement.ts)
 * grows only by the fields it changes.
 *
 * A table no write updates in place, a closed relation's or an open one whose every update changes a column an index
 * reads, keeps PostgreSQL's own fill, 100: no version of it is heap-only, so room on its page serves none. Nor does a
 * table whose widest row leaves no page room for two of its versions, nor one whose fill would fall below the least
 * PostgreSQL takes (HEAP_MIN_FILLFACTOR): no fill holds the bound there, so none is stated.
 */
import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { InstalledWrite } from "#compiler/core/certificate.ts"
import {
	blockSize,
	heapTupleHeaderBytes,
	itemIdBytes,
	pageHeaderBytes
} from "#compiler/core/page.ts"
import { type FieldDesc, isByteaDesc } from "#compiler/ir/desc.ts"
import type { LawField } from "#compiler/ir/law.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import { readColumns } from "#compiler/physical/indexes/coverage.ts"
import type { PlannedIndex } from "#compiler/physical/indexes/engine.ts"
import { enforcement } from "#compiler/physical/obligations/graph.ts"
import {
	alignUp,
	datumBound,
	bitsPerByte,
	type DatumBound,
	isFixedWidth,
	maxAlign
} from "#compiler/schema/representability.ts"
import type { StorageParameter } from "#compiler/sql/ast.ts"

/**
 * The most line pointers a heap page holds, MaxHeapTuplesPerPage: as many as tuples of a bare header fit its page.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0
 * @unit line pointers
 * @scope one page of a table
 * @derivation htup_details.h's MaxHeapTuplesPerPage, (BLCKSZ - SizeOfPageHeaderData) / (MAXALIGN(SizeofHeapTupleHeader)
 *   + sizeof(ItemIdData)), integer division
 * @from {@link blockSize}, {@link pageHeaderBytes}, {@link heapTupleHeaderBytes}, {@link itemIdBytes}, {@link maxAlign}
 */
const heapPageMaxItems = Math.floor(
	(blockSize - pageHeaderBytes) / (alignUp(heapTupleHeaderBytes, maxAlign) + itemIdBytes)
)

/**
 * The bytes a row's widest tuple may keep inline past the toaster: TOAST_TUPLE_THRESHOLD, past which heap_update and
 * heap_insert toast a tuple's varlenas, compressing then moving them out of line until it fits again.
 *
 * @limitKind derived
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope one heap tuple of a table
 * @derivation heaptoast.h's TOAST_TUPLE_THRESHOLD, MaximumBytesPerTuple(TOAST_TUPLES_PER_PAGE), TOAST_TUPLES_PER_PAGE 4:
 *   MAXALIGN_DOWN((BLCKSZ - MAXALIGN(SizeOfPageHeaderData + 4 * sizeof(ItemIdData))) / 4)
 * @from {@link blockSize}, {@link pageHeaderBytes}, {@link itemIdBytes}, {@link maxAlign}
 */
const toastTupleThreshold =
	Math.floor(
		Math.floor((blockSize - alignUp(pageHeaderBytes + 4 * itemIdBytes, maxAlign)) / 4) / maxAlign
	) * maxAlign

/**
 * A value the toaster moved out of line, as its tuple keeps it: the pointer's two-byte header and its varatt_external.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit bytes
 * @scope one out-of-line value in a heap tuple
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/include/varatt.h
 * @quote #define TOAST_POINTER_SIZE (VARHDRSZ_EXTERNAL + sizeof(varatt_external))
 * @verified 2026-12-11
 */
const toastPointerBytes = 18

/**
 * The least fill PostgreSQL takes for a table, HEAP_MIN_FILLFACTOR.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit percent of a page
 * @scope the fillfactor of one table
 * @constraint hard quota
 * @source https://github.com/postgres/postgres/blob/REL_19_0/src/include/utils/rel.h#L361
 * @quote #define HEAP_MIN_FILLFACTOR 10
 * @verified 2026-12-11
 */
const heapMinFill = 10

/** The datum a column holds at most (`bounded`), or no byte bound, a text or bytes of none (`unbounded`), a varlena the
 * toaster may move. */
type RowDatum =
	| { readonly kind: "bounded"; readonly bound: DatumBound }
	| { readonly kind: "unbounded" }

/** A column of a table's row, in the table's column order: the datum it holds at most, and whether it may hold NULL,
 * as a law column generated outside its guard may. */
interface RowColumn {
	readonly datum: RowDatum
	readonly nullable: boolean
}

/** The datum a field's column holds at most: its type's bound, none for bytes or a text of no byte bound. */
const rowDatum = (desc: FieldDesc): RowDatum => {
	const bound = isByteaDesc(desc) ? undefined : datumBound(desc)
	return bound === undefined ? { kind: "unbounded" } : { kind: "bounded", bound }
}

/** A column's datum in a tuple laid out inline: its bound, or no bound at all, of every byte, so the tuple has none
 * (alignUp keeps it infinite). */
const inlinePlace = (datum: RowDatum): { readonly align: number; readonly bytes: number } =>
	datum.kind === "bounded" ? datum.bound : { align: 1, bytes: Number.POSITIVE_INFINITY }

/** A column's datum once the toaster moved every varlena out of line: a fixed-width datum where it is, else its pointer. */
const outOfLinePlace = (datum: RowDatum): { readonly align: number; readonly bytes: number } =>
	datum.kind === "bounded" && isFixedWidth(datum.bound)
		? datum.bound
		: { align: 1, bytes: toastPointerBytes }

/**
 * A table's heap fill: PostgreSQL's own, 100, which a table states nothing for (`packed`); or one that reserves room on
 * each page for one new version of every row it holds (`reserved`), at least HEAP_MIN_FILLFACTOR and below 100, with the
 * rows a page holds under it.
 */
type HeapFill =
	| { readonly kind: "packed" }
	| { readonly kind: "reserved"; readonly fillfactor: number; readonly rows: number }

const packed: HeapFill = Object.freeze({ kind: "packed" })

/** A tuple's header: SizeofHeapTupleHeader, and a null bitmap where a column may be NULL, MAXALIGNed (t_hoff). */
const tupleHeader = (columns: ReadonlyArray<RowColumn>): number =>
	alignUp(
		heapTupleHeaderBytes +
			(columns.some((c) => c.nullable) ? Math.ceil(columns.length / bitsPerByte) : 0),
		maxAlign
	)

/** The end of a tuple's data laid out in column order from `header` (heaptuple.c heap_fill_tuple), each column's bytes
 * `bytes` at its alignment `align`. */
const laidOut = (
	header: number,
	columns: ReadonlyArray<RowColumn>,
	place: (c: RowColumn) => { readonly align: number; readonly bytes: number }
): number =>
	columns.reduce((at, c) => {
		const { align, bytes } = place(c)
		return alignUp(at, align) + bytes
	}, header)

/**
 * The widest tuple of a row as its page stores it, MAXALIGNed: each column at its longest in column order, a varlena's
 * four-byte header aligned, since a one-byte header is never aligned and never longer; where that passes
 * TOAST_TUPLE_THRESHOLD, no wider than the threshold or the row with every varlena out of line, whichever is wider, since
 * the toaster shrinks a tuple until it fits or nothing is left to move. A column of no byte bound is a varlena the
 * toaster may move.
 */
const widestTuple = (columns: ReadonlyArray<RowColumn>): number => {
	const header = tupleHeader(columns)
	const inline = laidOut(header, columns, (c) => inlinePlace(c.datum))
	if (inline <= toastTupleThreshold) {
		return alignUp(inline, maxAlign)
	}
	const outOfLine = laidOut(header, columns, (c) => outOfLinePlace(c.datum))
	return alignUp(Math.max(toastTupleThreshold, outOfLine), maxAlign)
}

/**
 * The rows a page holds with room for one new version of each (the bound of one generation): its bytes give each row two
 * tuples of the widest and a line pointer for each and for its pruned chain's redirect, and its line pointers three for
 * each row.
 */
const rowsPerPage = (widest: number): number =>
	Math.min(
		Math.floor((blockSize - pageHeaderBytes) / (2 * (widest + itemIdBytes) + itemIdBytes)),
		Math.floor(heapPageMaxItems / 3)
	)

/**
 * The bytes an insert must leave free on a page, so that a page holds no more than `rows` rows of the widest tuple:
 * hio.c RelationGetBufferForTuple places a tuple of `len` on a page while len + saveFreeSpace is at most its
 * PageGetHeapFreeSpace, the space between its line pointers and its tuples less one line pointer, so a page of `rows`
 * such rows takes one more exactly while the reserve is at most what `rows` + 1 of them leave free.
 */
const reserveOf = (rows: number, widest: number): number =>
	blockSize - pageHeaderBytes - (rows + 1) * (widest + itemIdBytes) + 1

/**
 * The fill of a table some served write updates in place where an update may change no column an index reads, from its
 * row's columns (see the module): the greatest fillfactor whose reserve, RelationGetTargetPageFreeSpace's
 * BLCKSZ * (100 - fillfactor) / 100 in integer division, is at least `reserveOf` the rows a page holds; PostgreSQL's own
 * where its widest row leaves a page room for no two versions, or where no fill PostgreSQL takes holds the bound.
 */
const heapFill = (columns: ReadonlyArray<RowColumn>): HeapFill => {
	const widest = widestTuple(columns)
	const rows = rowsPerPage(widest)
	if (rows === 0) {
		return packed
	}
	const reserve = reserveOf(rows, widest)
	if (reserve <= 0) {
		return packed
	}
	const fillfactor = 100 - Math.ceil((100 * reserve) / blockSize)
	return fillfactor < heapMinFill ? packed : Object.freeze({ kind: "reserved", fillfactor, rows })
}

/**
 * Whether a served write may update a column of `relation` in place: a served write of it that updates a row (core/
 * certificate.ts WrittenBy `updates`, a put of it or of an owner of a family it is the member of, or a write of a member
 * of a family it owns), or a role's direct UPDATE of it.
 */
const updatedInPlace = (writes: ReadonlyArray<InstalledWrite>, relation: string): boolean =>
	writes.some(
		(w) =>
			w.relation === relation &&
			(w.by.kind === "served" ? w.by.updates : w.privileges.includes("UPDATE"))
	)

/** Whether a field of a stored relation's row is one an update may write: its caller's payload, or a value grizzle draws,
 * accumulates or places for a family; never a key field, a value PostgreSQL generates, or an instant its insert stamps. */
const writable: Readonly<Record<LawField["writing"]["kind"], boolean>> = {
	caller: true,
	drawn: true,
	accumulated: true,
	place: true,
	instant: false,
	generated: false,
	keyGenerated: false
}

/** A table's row as fill.ts reads it: its columns in their order, its fields as declared, then its law columns, each
 * law column NULL where its guard leaves it. */
const rowOf = (
	fields: ReadonlyArray<readonly [unknown, { readonly desc: FieldDesc }]>,
	declared: number
) =>
	fields.map(([, field], at): RowColumn => ({
		datum: rowDatum(field.desc),
		nullable: at >= declared
	}))

/** Whether a row holds a varlena, a column of no fixed width, which a TOAST table of its table may hold out of line. */
const holdsVarlena = (columns: ReadonlyArray<RowColumn>): boolean =>
	columns.some((c) => c.datum.kind === "unbounded" || !isFixedWidth(c.datum.bound))

/**
 * The storage parameters of an immutable relation's table: its rows, which no write updates, deletes or locks once
 * committed, are frozen by the first vacuum that finds them visible to every snapshot, on the table and, where its row
 * holds a varlena, on its TOAST table, which PostgreSQL vacuums apart (vacuum.c vac_update_datfrozenxid counts it).
 * At PostgreSQL's own freeze age, 50M transaction ids, a page whose rows a read already set all-visible (heapam.c
 * heap_insert sets the page's prune hint, pruneheap.c heap_page_prune_opt sets the visibility map on a read-only
 * access) is skipped by every vacuum but an aggressive one, which then reads and dirties it a second time; at 0
 * (vacuum.c vacuum_get_cutoffs: FreezeLimit = OldestXmin), any vacuum that reads it freezes it, the one freeze its
 * rows ever need. A freeze age delays freezing only for a row a later write may change, which none of these is.
 */
const frozenAtFirstVacuum = (
	row: ReadonlyArray<RowColumn>
): NonEmptyReadonlyArray<StorageParameter> =>
	holdsVarlena(row)
		? [
				{ kind: "freezeAtFirstVacuum", of: "heap" },
				{ kind: "freezeAtFirstVacuum", of: "toast" }
			]
		: [{ kind: "freezeAtFirstVacuum", of: "heap" }]

/**
 * The storage parameters of a mutable relation's table (`heapFill`): a fill that keeps room on each page for one new
 * version of every row it holds, where some served write updates the table in place and an update may change no
 * column an index reads, a field it may write that no index of `indexes` reads; none otherwise, PostgreSQL's own fill.
 */
const filled = (
	writes: ReadonlyArray<InstalledWrite>,
	indexes: ReadonlyArray<PlannedIndex>,
	relation: string,
	stored: Extract<
		InstallBuilder["model"]["theory"]["relations"][string],
		{ readonly kind: "relation" }
	>,
	target: Extract<ReturnType<InstallBuilder["target"]>, { readonly kind: "built" }>,
	row: ReadonlyArray<RowColumn>
): ReadonlyArray<StorageParameter> => {
	if (!updatedInPlace(writes, relation)) {
		return []
	}
	const indexed = new Set(
		indexes
			.filter((i) => i.relation === relation)
			.flatMap((i) => i.keys.flatMap((k) => readColumns(k.column).map((c) => target.column(c))))
	)
	const key = new Set(stored.primary.fields.map((f) => f.name))
	const fields = stored.fields.filter((f) => !key.has(f.name) && writable[f.writing.kind])
	const hot = fields.some((f) => !indexed.has(target.column({ kind: "field", field: f.name })))
	if (!hot) {
		return []
	}
	const fill = heapFill(row)
	return fill.kind === "packed" ? [] : [{ kind: "fillfactor", percent: fill.fillfactor }]
}

/**
 * Every stored relation's table's storage parameters (sql/ast.ts StorageParameter), each table's that states one an
 * object of its own, `ALTER TABLE ... SET (...)` after its table: an immutable relation's frozen at its first vacuum
 * (frozenAtFirstVacuum), a mutable one's fill (filled). A table is one or the other or neither, so one object states
 * all of its parameters, and drift reads its options as that object's one fact.
 */
export const addTableStorage = (
	b: InstallBuilder,
	writes: ReadonlyArray<InstalledWrite>,
	indexes: ReadonlyArray<PlannedIndex>
): void => {
	for (const [relation, stored] of Object.entries(b.model.theory.relations)) {
		if (stored.kind !== "relation") {
			continue
		}
		const target = b.target(relation)
		if (target.kind !== "built") {
			continue
		}
		const row = rowOf(target.fields, stored.fields.length)
		const parameters = stored.mutable
			? filled(writes, indexes, relation, stored, target, row)
			: frozenAtFirstVacuum(row)
		if (!isNonEmpty(parameters)) {
			continue
		}
		b.add(
			{
				kind: "tableStorage",
				ident: b.qualifiedOf("tableStorage", relation, b.names.relationNamed(relation)),
				ddl: [
					{
						kind: "alterTable",
						table: b.names.relation(relation),
						actions: [{ kind: "storage", change: { kind: "set", parameters } }]
					}
				],
				reasons: [
					enforcement(
						stored.mutable
							? `the in-place updates of relation ${relation}`
							: `the immutable rows of relation ${relation}`
					)
				],
				phase: "structure"
			},
			[b.table(relation)]
		)
	}
}
