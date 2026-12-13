/**
 * A written relation as it stands at a document of an apply (lane BULK-C, the P2 of BULK-B's whole-set rule checks,
 * load/checks.ts): whether a row of its table stands at a document (`standsAt`), and, of a refilled relation, the rows
 * its refill withdrew or changed (`withdrawn`), each standing before the document that withdrew it (`withdrawnStandsAt`).
 *
 * The table stays an ordinary FROM item of the statement that reads it, so the read's key equalities bind to it and
 * probe its index; only the apply's change, its twin or its refill's delta, a session table, is read inside a
 * condition, by the key's equalities and the document, or as a derived table of its own, joined by the key, which the
 * binding reads whole and hashes (sql/bind.ts: a session table's NOT EXISTS an anti join of a derived table of its
 * columns, hashed). Nothing is NULL: a row of the table stands at d
 * unless the apply's change credits its key to a document past d, a NOT EXISTS, never an outer join's missing row.
 *
 * The packer's cut writes each key of a mutable or an upkeep unit by one document of an apply, so a key's rows change at
 * one document at most: an inserted key's row from its twin's document on; a refilled key's row as the refill holds it
 * (its delta's `added` row) from its document on, and as it stood (its `removed` row) before it.
 *
 * @module
 */
import {
	appendNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { stageOrdinals } from "#compiler/load/types.ts"
import type { Expr, ObjectName, OperandSelect } from "#compiler/sql/ast.ts"
import {
	and,
	col,
	eq,
	gt,
	lit,
	notExists,
	simpleSelect,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { namedQuery } from "#compiler/sql/naming.ts"
import { writtenSublink } from "#compiler/sql/written.ts"

/** The column of a twin and of a refill's delta holding a document's ordinal. */
const documentColumn = stageOrdinals.document

/** The column of a refill delta's row holding its side (load/derive.ts). */
const sideColumn = "load_side"

/**
 * A relation the apply writes, as a check reads it at a document (load/checks.ts Written): its table, its key's
 * columns, and where the apply's change of it stands: an inserted relation's twin (load/types.ts Twin), each key the
 * apply inserted credited to its document; a refilled one's delta (load/types.ts RefillDelta), each row of a key it
 * changed, `added` as the refill holds it and `removed` as it stood, credited to the document that changed it, and its
 * heading's columns, which its withdrawn rows are read in.
 */
export type Visible = Inserted | Refilled

interface Inserted {
	readonly kind: "inserted"
	readonly table: ObjectName
	readonly key: NonEmptyReadonlyArray<string>
	readonly twin: ObjectName
}

interface Refilled {
	readonly kind: "refilled"
	readonly relation: { readonly heading: NonEmptyReadonlyArray<{ readonly column: string }> }
	readonly table: ObjectName
	readonly key: NonEmptyReadonlyArray<string>
	readonly delta: ObjectName
}

/**
 * A column of an item at the reading level itself (the delta row's or a fenced carrier's document, a key value of the
 * row a read binds), never a value of an enclosing level or a parameter, which would make the change's scan a
 * parameterized inner its hash is rebuilt for at every rescan (sql/bind.ts refuses it).
 */
export interface LevelColumn {
	readonly alias: string
	readonly column: string
}

/** A refill delta's row of the side `side`, under `alias`. */
const sideIs = (alias: string, side: "added" | "removed"): Expr =>
	eq(col(alias, sideColumn), lit.text(side, types.text))

/**
 * Whether the row of `w`'s table read under `alias` stands at `document`: no row of its change at its key credits a
 * document past it, the twin's of an inserted relation, the delta's `added` of a refilled one:
 *
 *   NOT EXISTS (SELECT FROM <twin or delta> AS h WHERE [h.load_side = 'added' AND] h.<k> = <alias>.<k> AND …
 *     AND h.load_document > document)
 *
 * a conjunct of the level that reads the table, or of the ON of the LEFT join step it is the source of.
 */
export const standsAt = (w: Visible, alias: string, document: LevelColumn): Expr => {
	const held = `${alias}_h`
	return notExists(writtenSublink, () =>
		simpleSelect(
			[],
			[{ kind: "table", table: w.kind === "inserted" ? w.twin : w.delta, alias: held }],
			[
				...(w.kind === "inserted" ? [] : [sideIs(held, "added")]),
				...w.key.map((k) => eq(col(held, k), col(alias, k))),
				gt(col(held, documentColumn), col(document.alias, document.column))
			]
		)
	)
}

/** The column of `withdrawn`'s rows holding the document that withdrew the row, before which it stood. */
export const withdrawnColumn = "load_until"

/**
 * The rows of refilled `w` its refill withdrew or changed, as they stood, its heading's columns then `withdrawnColumn`:
 * its delta's `removed` rows, a read of the delta alone, which the binding reads whole and hashes:
 *
 *   SELECT p.<c>, …, p.load_document AS load_until FROM <delta> AS p WHERE p.load_side = 'removed'
 *
 * A withdrawn row read under an alias stands at a document before its `load_until` (`withdrawnStandsAt`); with the
 * table's rows standing there (`standsAt`), no key in both, it is the relation at that document.
 */
export const withdrawn = (w: Refilled): OperandSelect => {
	const heading = mapNonEmpty(w.relation.heading, (f) => f.column)
	const change = "load_p"
	return namedQuery(
		simpleSelect(
			[
				...heading.map((c) => target(col(change, c))),
				targetAs(col(change, documentColumn), withdrawnColumn)
			],
			[{ kind: "table", table: w.delta, alias: change }],
			[sideIs(change, "removed")]
		),
		[...heading, withdrawnColumn]
	)
}

/**
 * Whether the withdrawn row read under `alias` (`withdrawn`) is the row the read binds and stands at `document`: each
 * of `equalities` (a column of the relation, the reading level's column it equals, the read's key or the columns a
 * reference binds) then `<alias>.load_until > document`, so the binding hashes the delta on the equalities and the
 * document is a join filter beside them, never a join by the comparison alone:
 *
 *   <alias>.<c> = <e.alias>.<e.column> AND … AND <alias>.load_until > <document>
 */
export const withdrawnStandsAt = (
	alias: string,
	document: LevelColumn,
	equalities: NonEmptyReadonlyArray<{ readonly column: string; readonly equals: LevelColumn }>
): Expr =>
	and(
		appendNonEmpty(
			equalities.map((e) => eq(col(alias, e.column), col(e.equals.alias, e.equals.column))),
			gt(col(alias, withdrawnColumn), col(document.alias, document.column))
		)
	)
