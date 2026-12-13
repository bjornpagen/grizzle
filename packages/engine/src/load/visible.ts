/**
 * A written relation as it stands at each document of an apply, read whole-set (lane BULK-C, the P2 of BULK-B's
 * whole-set rule checks, load/checks.ts): every row of a relation the apply writes, each with the documents it stands at
 * (`spanned`), whether a row stands at a document (`standsAt`), and an aggregate of the relation at each document a
 * check asks (`aggregateAt`).
 *
 * A row's span is one int4range of documents (`spanColumn`), never NULL: '[0,)' for a row the apply leaves as it found
 * it, [d,) for a row document d writes, [0,d) for a row document d withdraws (empty at 0: it stands at no document of the
 * apply). Documents are numbered from 0 (load/types.ts DocOrdinal), so '[0,)' is every document, and [d,) is
 * '[0,)' - [0,d), which no NULL bound spells. The packer's cut writes each key of a mutable or an upkeep unit by one
 * document of an apply, so a key's rows change at one document at most: a refilled key's row as it stood until it, and
 * its row as the refill holds it from it.
 *
 * Every read is whole-set: each arm a plain core over the relation, its twin or its refill's delta, joined by its key's
 * equalities, so a read placed where a statement read the relation pulls the UNION ALL up as an appendrel and pushes
 * its key's equalities into each arm, a probe of the relation's index. No arm holds a sub-link but the anti-join on the
 * key's equalities alone, which PostgreSQL plans as a join; no read is correlated with a document, so nothing runs per
 * document.
 *
 * @module
 */
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { stageOrdinals } from "#compiler/load/types.ts"
import type { Cte, Expr, FromItem, ObjectName, OperandSelect } from "#compiler/sql/ast.ts"
import {
	and,
	asc,
	binary,
	call,
	col,
	cteRefAs,
	derived,
	eq,
	exists,
	lit,
	not,
	notExists,
	operandSelect,
	operandUnionAll,
	simpleSelect,
	target,
	targetAs,
	types,
	withOf
} from "#compiler/sql/build.ts"
import { namedQuery } from "#compiler/sql/naming.ts"
import { writtenSublink } from "#compiler/sql/written.ts"

/** The column of a spanned row holding the documents it stands at: an int4range, never NULL. */
export const spanColumn = "load_span"

/** The column of a twin, a refill's delta and a check's asked documents holding a document's ordinal. */
const documentColumn = stageOrdinals.document

/** The column of a refill delta's row holding its side (load/derive.ts). */
const sideColumn = "load_side"

/** The column of `aggregateAt`'s rows holding the aggregate. */
export const aggregateColumn = "load_count"

/**
 * A relation the apply writes, as `spanned` reads it (load/checks.ts Written): its heading's columns, its table, its
 * key's columns, and where the apply's change of it stands: an inserted relation's twin (load/types.ts Twin), each key
 * the apply inserted credited to its document; a refilled one's delta (load/types.ts RefillDelta), each row of a key it
 * changed, `added` as the refill holds it and `removed` as it stood, credited to the document that changed it.
 */
export type Spanned =
	| (SpannedTable & { readonly kind: "inserted"; readonly twin: ObjectName })
	| (SpannedTable & { readonly kind: "refilled"; readonly delta: ObjectName })

interface SpannedTable {
	readonly relation: { readonly heading: NonEmptyReadonlyArray<{ readonly column: string }> }
	readonly table: ObjectName
	readonly key: NonEmptyReadonlyArray<string>
}

/** Every document of the apply: '[0,)'. */
const everyDocument = (): Expr => lit.text("[0,)", types.int4range)

/** The documents before `document`: [0, document). */
const before = (document: Expr): Expr =>
	call("int4range", [lit.int(0, types.integer), document])

/** The documents from `document` on: '[0,)' - [0, document). */
const from = (document: Expr): Expr => binary("-", everyDocument(), before(document))

/**
 * `w`'s rows as they stand at any document, its heading's columns then `spanColumn`:
 *
 * - the rows the apply did not write, '[0,)': the table's rows with no row of the twin, or no `added` row of the delta,
 *   at their key (`SELECT o.<c>, …, '[0,)' FROM <T> AS o WHERE NOT EXISTS (SELECT FROM <twin or delta> AS h WHERE
 *   [h.load_side = 'added' AND] h.<k> = o.<k> AND …)`);
 * - the rows a document wrote, from it on: an inserted relation's, the table's rows at its twin's keys (`SELECT r.<c>, …,
 *   [a.load_document,) FROM <twin> AS a JOIN <T> AS r ON r.<k> = a.<k> AND …`); a refilled one's, its delta's `added`
 *   rows, which hold the row as the refill wrote it to the table;
 * - a refilled relation's rows a document withdrew or changed, as they stood, before it: its delta's `removed` rows,
 *   [0, p.load_document).
 */
export const spanned = (w: Spanned): OperandSelect => {
	const heading = mapNonEmpty(w.relation.heading, (f) => f.column)
	const stood = "load_o"
	const held = "load_h"
	const kept = simpleSelect(
		[...heading.map((c) => target(col(stood, c))), targetAs(everyDocument(), spanColumn)],
		[{ kind: "table", table: w.table, alias: stood }],
		[
			notExists(writtenSublink, () =>
				simpleSelect(
					[],
					[{ kind: "table", table: w.kind === "inserted" ? w.twin : w.delta, alias: held }],
					[
						...(w.kind === "inserted" ? [] : [sideIs(held, "added")]),
						...w.key.map((k) => eq(col(held, k), col(stood, k)))
					]
				)
			)
		]
	)
	return namedQuery(operandSelect(operandUnionAll([kept, ...written(w, heading)])), [
		...heading,
		spanColumn
	])
}

/** The arms of `spanned` stating the rows the apply's documents wrote and withdrew. */
const written = (
	w: Spanned,
	heading: NonEmptyReadonlyArray<string>
): readonly [OperandSelect, ...Array<OperandSelect>] => {
	switch (w.kind) {
		case "inserted": {
			const twin = "load_a"
			const row = "load_r"
			return [
				simpleSelect(
					[
						...heading.map((c) => target(col(row, c))),
						targetAs(from(col(twin, documentColumn)), spanColumn)
					],
					[
						{
							kind: "joins",
							first: { kind: "table", table: w.twin, alias: twin },
							steps: [
								{
									kind: "on",
									source: { kind: "table", table: w.table, alias: row },
									on: and(mapNonEmpty(w.key, (k) => eq(col(row, k), col(twin, k))))
								}
							]
						}
					],
					[]
				)
			]
		}
		case "refilled": {
			const change = "load_p"
			const side = (s: "added" | "removed", span: (document: Expr) => Expr): OperandSelect =>
				simpleSelect(
					[
						...heading.map((c) => target(col(change, c))),
						targetAs(span(col(change, documentColumn)), spanColumn)
					],
					[{ kind: "table", table: w.delta, alias: change }],
					[sideIs(change, s)]
				)
			return [side("added", from), side("removed", before)]
		}
	}
}

/** A refill delta's row of the side `side`, under `alias`. */
const sideIs = (alias: string, side: "added" | "removed"): Expr =>
	eq(col(alias, sideColumn), lit.text(side, types.text))

/** Whether the spanned row under `alias` (`spanned`) stands at `document`: `<alias>.load_span @> document`. */
export const standsAt = (alias: string, document: Expr): Expr =>
	binary("@>", col(alias, spanColumn), document)

/**
 * The aggregate `aggregate` of the spanned rows `spannedRows` (`spanned`, or any read of it keeping `spanColumn` and the
 * columns of `groupBy`) grouped by `groupBy`, at each document `documents` asks (its columns `load_document` then
 * `groupBy`'s): rows (load_document, <groupBy>…, load_count), load_count the number of the group's rows standing at the
 * document. Only a count is stated; an aggregate no check reads yet is no member of the type.
 *
 * One window over the events of the asked groups' rows, in document order, never a read per document:
 *
 *   WITH load_asked AS (<documents>),
 *     load_rows AS (SELECT r.<g>, …, r.load_span FROM (<spannedRows>) AS r WHERE NOT isempty(r.load_span) AND
 *       EXISTS (SELECT FROM load_asked AS q WHERE q.<g> = r.<g> AND …))
 *   SELECT e.load_document, e.<g>, …, e.load_count FROM (
 *     SELECT v.load_document, v.<g>, …, v.load_phase,
 *       sum(v.load_step) OVER (PARTITION BY v.<g>, … ORDER BY v.load_document) AS load_count
 *     FROM (SELECT lower(r.load_span), r.<g>, …, 1, 0 FROM load_rows AS r
 *       UNION ALL SELECT upper(r.load_span), r.<g>, …, -1, 0 FROM load_rows AS r WHERE NOT upper_inf(r.load_span)
 *       UNION ALL SELECT q.load_document, q.<g>, …, 0, 1 FROM load_asked AS q) AS v) AS e
 *   WHERE e.load_phase = 1
 *
 * A row stands at d iff lower ≤ d < upper, so its +1 at lower and its −1 at upper sum, over every event at or before an
 * ask's document (the window's default frame, through the ask's peers, every event at its document among them), to the
 * rows standing at the ask; `load_phase` marks the asks, whose step is 0. O(n log n) in the asked groups' rows and asks.
 * A span is empty only where a row is withdrawn at document 0 (`spanned`), which no document sees, and an upper bound
 * is infinite where no document withdraws the row: neither is an event, so no endpoint read is NULL.
 */
export const aggregateAt = (
	spannedRows: OperandSelect,
	groupBy: NonEmptyReadonlyArray<string>,
	_aggregate: "count",
	documents: OperandSelect
): OperandSelect => {
	const asked = "load_asked"
	const rows = "load_rows"
	const r = "load_r"
	const q = "load_q"
	const v = "load_v"
	const e = "load_e"
	const step = "load_step"
	const phase = "load_phase"
	const span = col(r, spanColumn)
	const int = (value: number): Expr => lit.int(value, types.integer)
	const rowsCte: Cte = {
		name: rows,
		materialized: "planner",
		query: namedQuery(
			simpleSelect(
				[...groupBy.map((g) => target(col(r, g))), target(span)],
				[derived(spannedRows, r, false)],
				[
					not(call("isempty", [span])),
					exists(writtenSublink, () =>
						simpleSelect(
							[],
							[cteRefAs(asked, q)],
							groupBy.map((g) => eq(col(q, g), col(r, g)))
						)
					)
				]
			),
			[...groupBy, spanColumn]
		)
	}
	const event = (
		at: Expr,
		source: FromItem,
		alias: string,
		stepOf: number,
		phaseOf: number,
		where: ReadonlyArray<Expr>
	): OperandSelect =>
		simpleSelect(
			[
				targetAs(at, documentColumn),
				...groupBy.map((g) => target(col(alias, g))),
				targetAs(int(stepOf), step),
				targetAs(int(phaseOf), phase)
			],
			[source],
			where
		)
	const events = namedQuery(
		operandSelect(
			operandUnionAll([
				event(call("lower", [span]), cteRefAs(rows, r), r, 1, 0, []),
				event(call("upper", [span]), cteRefAs(rows, r), r, -1, 0, [
					not(call("upper_inf", [span]))
				]),
				event(col(q, documentColumn), cteRefAs(asked, q), q, 0, 1, [])
			])
		),
		[documentColumn, ...groupBy, step, phase]
	)
	const counted = namedQuery(
		simpleSelect(
			[
				target(col(v, documentColumn)),
				...groupBy.map((g) => target(col(v, g))),
				target(col(v, phase)),
				targetAs(
					{
						kind: "call",
						fn: { kind: "builtin", name: "sum" },
						args: [col(v, step)],
						star: false,
						distinct: false,
						orderBy: [],
						withinGroup: [],
						over: {
							partitionBy: groupBy.map((g) => col(v, g)),
							orderBy: [asc(col(v, documentColumn))],
							frame: undefined
						}
					},
					aggregateColumn
				)
			],
			[derived(events, v, false)],
			[]
		),
		[documentColumn, ...groupBy, phase, aggregateColumn]
	)
	return {
		...namedQuery(
			simpleSelect(
				[
					target(col(e, documentColumn)),
					...groupBy.map((g) => target(col(e, g))),
					target(col(e, aggregateColumn))
				],
				[derived(counted, e, false)],
				[eq(col(e, phase), int(1))]
			),
			[documentColumn, ...groupBy, aggregateColumn]
		),
		with: withOf([
			{ name: asked, materialized: "planner", query: namedQuery(documents, [documentColumn, ...groupBy]) },
			rowsCte
		])
	}
}
