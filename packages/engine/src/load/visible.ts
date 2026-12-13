/**
 * A written relation as it stands at each document of an apply, read whole-set (lane BULK-C, the P2 of BULK-B's
 * whole-set rule checks, load/checks.ts): every row of a relation the apply writes, each with the documents it stands at
 * (`spanned`), and whether a row stands at a document (`standsAt`).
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
 * key's equalities alone, a session table's read whole and hashed (sql/bind.ts), which PostgreSQL plans as a hash
 * anti-join; no read is correlated with a document, so nothing runs per document.
 *
 * @module
 */
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { stageOrdinals } from "#compiler/load/types.ts"
import type { Expr, ObjectName, OperandSelect } from "#compiler/sql/ast.ts"
import {
	and,
	binary,
	call,
	col,
	eq,
	lit,
	notExists,
	operandSelect,
	operandUnionAll,
	simpleSelect,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { namedQuery } from "#compiler/sql/naming.ts"
import { writtenSublink } from "#compiler/sql/written.ts"

/** The column of a spanned row holding the documents it stands at: an int4range, never NULL. */
export const spanColumn = "load_span"

/** The column of a twin and of a refill's delta holding a document's ordinal. */
const documentColumn = stageOrdinals.document

/** The column of a refill delta's row holding its side (load/derive.ts). */
const sideColumn = "load_side"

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
const before = (document: Expr): Expr => call("int4range", [lit.int(0, types.integer), document])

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
