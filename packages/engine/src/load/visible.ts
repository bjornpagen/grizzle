import { defect } from "@bjornpagen/grizzle-text/base/invariant"
/**
 * A written relation as it stands at a document of an apply (lane BULK-C, the P2 of BULK-B's whole-set rule checks,
 * load/checks.ts): whether a row of its table stands at a document (`standsAt`), and the row its change wrote or withdrew
 * at a key (`rowAt`).
 *
 * The table stays an ordinary FROM item of the statement that reads it, so the read's key equalities bind to it and
 * probe its index. The apply's change, its twin or its refill's delta, a session table, is read by no join beside it:
 * a statement builds the change's map once (`changeMap`, an uncorrelated scalar sub-query, PostgreSQL's InitPlan),
 * each key's text to its greatest credit, and each row of the table looks its key up in it, a binary search of a jsonb
 * object, so no plan PostgreSQL may choose reads the change per row. A key's text is its columns' jsonb array, which is
 * canonical and injective only for some carriers (`canonicalBases`); any other key is an internal compiler error
 * (`canonicalKey`). Nothing is NULL: a row of the table stands at d unless the map credits its key to a document past
 * d, a lookup guarded by the map's holding the key.
 *
 * The packer's cut writes each key of a mutable or an upkeep unit by one document of an apply, so a key's rows change at
 * one document at most: an inserted key's row from its twin's document on; a refilled key's row as the refill holds it
 * (its delta's `added` row) from its document on, and as it stood (its `removed` row) before it.
 *
 * @module
 */
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { Carrier } from "#compiler/ir/scalar.ts"
import { stageOrdinals } from "#compiler/load/types.ts"
import type { Expr, ObjectName, OperandSelect } from "#compiler/sql/ast.ts"
import {
	and,
	binary,
	call,
	cast,
	col,
	core,
	derived,
	eq,
	firstNonNull,
	grouped,
	gt,
	lit,
	not,
	select,
	simpleSelect,
	subquery,
	target,
	types
} from "#compiler/sql/build.ts"
import { namedQuery } from "#compiler/sql/naming.ts"
import { writtenSublink } from "#compiler/sql/written.ts"

/** The column of a twin and of a refill's delta holding a document's ordinal. */
const documentColumn = stageOrdinals.document

/** The column of a refill delta's row holding its side (load/derive.ts). */
const sideColumn = "load_side"

/**
 * A relation the apply writes, as a check reads it at a document (load/checks.ts Written): its name, its table, its
 * key's columns (`canonicalKey`), and where the apply's change of it stands: an inserted relation's twin (load/types.ts
 * Twin), each key the apply inserted credited to its document; a refilled one's delta (load/types.ts RefillDelta), each
 * row of a key it changed, `added` as the refill holds it and `removed` as it stood, credited to the document that
 * changed it; and its heading's columns at the types its change holds them at, which its change's rows are read in.
 */
export type Visible = Inserted | Refilled

interface VisibleTable {
	readonly relation: string
	readonly table: ObjectName
	readonly key: NonEmptyReadonlyArray<KeyColumn>
	/** The table's columns, each at the type its change holds it at (ir/physical.ts sessionTypeRef). */
	readonly heading: NonEmptyReadonlyArray<{ readonly column: string; readonly type: TypeRef }>
}

interface Inserted extends VisibleTable {
	readonly kind: "inserted"
	readonly twin: ObjectName
}

interface Refilled extends VisibleTable {
	readonly kind: "refilled"
	readonly delta: ObjectName
}

/**
 * The base type of each carrier whose value's jsonb text is canonical and injective, so two keys' texts are equal
 * exactly where SQL equality holds of them (ir/physical.ts baseTypeRef's, the type a session table holds a value at):
 * the integers, a boolean, a uuid, a text (NFC, compared bytewise under C.UTF-8), a byte string and a digest (bytea,
 * its hex text) and a closed id (its smallint code). A numeric's, a float's or a time's text is not (1.0 and 1.00, -0
 * and 0, an instant at two offsets), so no key of one is a KeyColumn.
 */
const canonicalBases = {
	int2: types.smallint,
	int4: types.integer,
	int8: types.bigint,
	bool: types.boolean,
	uuid: types.uuid,
	text: types.text,
	bytes: types.bytea,
	sha256: types.bytea,
	code: types.smallint
} as const satisfies Partial<Record<Carrier, TypeRef>>

/** A carrier whose value's jsonb text is canonical (`canonicalBases`). */
type CanonicalCarrier = keyof typeof canonicalBases

/** A key column of a relation the apply writes, by its column's name and its canonical carrier (`canonicalKey`). */
export interface KeyColumn {
	readonly column: string
	readonly carrier: CanonicalCarrier
}

const isCanonical = (carrier: Carrier): carrier is CanonicalCarrier => carrier in canonicalBases

/**
 * The key column `column` of `relation`, of the base carrier `carrier` (ir/scalar.ts baseOf), as a load's map reads it
 * (`changeMap`): an internal compiler error where its carrier's jsonb text is no canonical image of its value
 * (`canonicalBases`), naming the relation and the column, never a map whose texts disagree with SQL equality.
 */
export const canonicalKey = (relation: string, column: string, carrier: Carrier): KeyColumn =>
	isCanonical(carrier)
		? { column, carrier }
		: defect(
				`the key column ${column} of ${relation} is a ${carrier}, whose jsonb text is no canonical image of its value, so a load reads no map of its change`
			)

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
const sideIs = (alias: string, side: Side): Expr =>
	eq(col(alias, sideColumn), lit.text(side, types.text))

/**
 * A key column's value as its key text holds it: at its carrier's base type (`canonicalBases`), the type a session
 * table holds it at, so a key read from the table and from its change render alike; a byte string's and a digest's as
 * encode(v, 'hex'), a text no session's bytea_output decides.
 */
const keyValue = (k: KeyColumn, value: Expr): Expr => {
	const based = cast(value, canonicalBases[k.carrier])
	return k.carrier === "bytes" || k.carrier === "sha256"
		? call("encode", [based, lit.text("hex", types.text)])
		: based
}

/**
 * The most arguments a PostgreSQL function takes (FUNC_MAX_ARGS), so the most columns a key text's jsonb_build_array
 * renders.
 */
const keyTextColumns = 100

/**
 * The text of the key of `w` its columns `column` read hold: `jsonb_build_array(<v>, …)::text` of each column's value
 * (`keyValue`). A key of more columns than a function takes is an internal compiler error naming the relation (a key
 * that wide passes the B-tree's entry width long before).
 */
const keyText = (w: Visible, column: (name: string) => Expr): Expr =>
	w.key.length > keyTextColumns
		? defect(
				`the key of ${w.relation} has ${w.key.length} columns, more than the ${keyTextColumns} arguments jsonb_build_array takes, so a load reads no map of its change`
			)
		: cast(
				call(
					"jsonb_build_array",
					w.key.map((k) => keyValue(k, column(k.column)))
				),
				types.text
			)

/**
 * The map of `w`'s change, built once per statement (an uncorrelated scalar sub-query, PostgreSQL's InitPlan): each key
 * its change holds, as its text (`keyText`), to the greatest document crediting it, the twin's of an inserted relation,
 * the delta's `added` of a refilled one; '{}' where the change holds none (an ungrouped aggregate's empty answer, as
 * build.ts rowsArray states one):
 *
 *   COALESCE((SELECT jsonb_object_agg(x.k, x.d) FROM (SELECT <key text of h> AS k, max(h.load_document) AS d
 *     FROM <twin or delta> AS h [WHERE h.load_side = 'added'] GROUP BY <key text of h>) AS x), '{}'::jsonb)
 *
 * The greatest credit of a key is whether any credit is past a document, so the map answers what NOT EXISTS of a
 * credit past it answers, a twin keyed by (document, key) crediting one key twice included. Its size is the apply's
 * keys' texts, which the packer's byte cut bounds below jsonb's element limit (load/types.ts, F's cut invariant).
 */
const changeMap = (w: Visible): Expr => {
	const held = "load_h"
	const keys = "load_x"
	const text = keyText(w, (k) => col(held, k))
	const credits = namedQuery(
		select(
			grouped(
				core(
					[target(text), target(call("max", [col(held, documentColumn)]))],
					[{ kind: "table", table: w.kind === "inserted" ? w.twin : w.delta, alias: held }],
					w.kind === "inserted" ? [] : [sideIs(held, "added")]
				),
				[text]
			)
		),
		["k", "d"]
	)
	return firstNonNull([
		subquery(writtenSublink, () =>
			simpleSelect(
				[target(call("jsonb_object_agg", [col(keys, "k"), col(keys, "d")]))],
				[derived(credits, keys, false)],
				[]
			)
		),
		lit.text("{}", types.jsonb)
	])
}

/**
 * Whether the row of `w`'s table read under `alias` stands at `document`: no key of its change's map (`changeMap`) is
 * its key credited to a document past it, one lookup of a map the statement builds once, so no read of the change
 * stands beside the table's and none runs per row:
 *
 *   NOT COALESCE((<map> ->> <key text of alias>)::int4 > document, false)
 *
 * A key the map does not hold is no credit past any document: the lookup's missing value is false at once, so the
 * predicate is never NULL. A key text's equality is its bytes' (grizzle hard-assumes C.UTF-8, a deterministic
 * collation, under which text equality, GROUP BY and a jsonb object's keys all compare bytes), so the map's keys are the
 * change's keys exactly. One map and one binary search a row, not two (a second read of the map would be a second
 * InitPlan, PostgreSQL deduplicating no sub-link).
 */
export const standsAt = (w: Visible, alias: string, document: LevelColumn): Expr =>
	not(
		firstNonNull([
			gt(
				cast(
					binary(
						"->>",
						changeMap(w),
						keyText(w, (k) => col(alias, k))
					),
					types.integer
				),
				col(document.alias, document.column)
			),
			lit.bool(false)
		])
	)

/** The side of a relation's change a row read reads (`rowAt`): the rows its change wrote, or those it withdrew. */
export type Side = "added" | "removed"

/** The member of a change map's entry holding the document its row is credited to. */
const entryDocument = "d"

/** The member of a change map's entry holding its row. */
const entryRow = "row"

/** A row's columns as a change map's entry holds them, each as its type's text (`rowAt`). */
const rowObject = (w: Visible, alias: string): Expr =>
	call(
		"jsonb_build_object",
		w.heading.flatMap((c) => [
			lit.text(c.column, types.text),
			cast(col(alias, c.column), types.text)
		])
	)

/**
 * The map of `w`'s change at `side`, built once per statement (an uncorrelated scalar sub-query, PostgreSQL's InitPlan):
 * each key the side holds, as its text (`keyText`), to an entry of the document the side credits it to (`d`) and its
 * row (`row`, each column as its type's text, which PostgreSQL's type I/O reads back as the same value); '{}' where it
 * holds none:
 *
 * - a refilled relation's side, its delta's rows of that side:
 *
 *     COALESCE((SELECT jsonb_object_agg_unique(<key text of p>, jsonb_build_object('d', p.load_document, 'row', …))
 *       FROM <delta> AS p WHERE p.load_side = <side>), '{}'::jsonb)
 *
 *   At most one row a key: a refill's keyed MERGE reads one source row a key and writes each key once (physical/ddl/
 *   refill.ts keyedSource, MERGE refusing a second touch, 21000), so it logs at most one `added` row and one `removed`
 *   row a key (the old image of an update); its dropped DELETE removes only keys no derived row holds (refill.ts
 *   `unheld`), none of which the MERGE writes. jsonb_object_agg_unique refuses a second entry (22030) where that proof
 *   failed, never keeping one silently;
 * - an inserted relation's added side, its table's rows at its twin's keys, each credited to the greatest document its
 *   twin credits it to, as `standsAt` reads it, a key once by its GROUP BY:
 *
 *     COALESCE((SELECT jsonb_object_agg_unique(<key text of r>, jsonb_build_object('d', a.d, 'row', …)) FROM (SELECT
 *       h.<k>, …, max(h.load_document) AS d FROM <twin> AS h GROUP BY h.<k>, …) AS a JOIN <T> AS r ON r.<k> = a.<k>
 *       AND …), '{}'::jsonb)
 *
 * - an inserted relation's removed side: '{}', a load inserting into it and withdrawing nothing.
 */
const sideMap = (w: Visible, side: Side): Expr => {
	const empty = lit.text("{}", types.jsonb)
	const entry = (document: Expr, row: string): Expr =>
		call("jsonb_build_object", [
			lit.text(entryDocument, types.text),
			document,
			lit.text(entryRow, types.text),
			rowObject(w, row)
		])
	if (w.kind === "refilled") {
		const change = "load_p"
		return firstNonNull([
			subquery(writtenSublink, () =>
				simpleSelect(
					[
						target(
							call("jsonb_object_agg_unique", [
								keyText(w, (k) => col(change, k)),
								entry(col(change, documentColumn), change)
							])
						)
					],
					[{ kind: "table", table: w.delta, alias: change }],
					[sideIs(change, side)]
				)
			),
			empty
		])
	}
	if (side === "removed") {
		return empty
	}
	const held = "load_h"
	const credited = "load_a"
	const row = "load_r"
	const keys = w.key.map((k) => col(held, k.column))
	const credits = namedQuery(
		select(
			grouped(
				core(
					[...keys.map((k) => target(k)), target(call("max", [col(held, documentColumn)]))],
					[{ kind: "table", table: w.twin, alias: held }],
					[]
				),
				keys
			)
		),
		[...w.key.map((k) => k.column), entryDocument]
	)
	return firstNonNull([
		subquery(writtenSublink, () =>
			simpleSelect(
				[
					target(
						call("jsonb_object_agg_unique", [
							keyText(w, (k) => col(row, k)),
							entry(col(credited, entryDocument), row)
						])
					)
				],
				[
					{
						kind: "joins",
						first: derived(credits, credited, false),
						steps: [
							{
								kind: "on",
								source: { kind: "table", table: w.table, alias: row },
								on: and(mapNonEmpty(w.key, (k) => eq(col(row, k.column), col(credited, k.column))))
							}
						]
					}
				],
				[]
			)
		),
		empty
	])
}

/**
 * The row of `w`'s change at `side` at the key `key` binds (each key column the value it equals, a column of the
 * reading level or any value of an enclosing one: it is a lookup, no scan it parameterizes), its heading's columns at
 * their types then `load_document`, the document the side credits it to: at most one row (`sideMap`), one lookup of a
 * map the statement builds once, so no read of the change stands beside the reader's:
 *
 *   SELECT (m.e -> 'row' ->> '<c>')::<type>, …, (m.e ->> 'd')::int4 AS load_document
 *     FROM (SELECT <map> -> <key text of the bound values> AS e) AS m WHERE COALESCE(m.e ? 'd', false)
 *
 * A key the map does not hold has no entry, its lookup's missing value false at once, so no row and no NULL leaves it.
 * The reader states which documents it reads the row at (a withdrawn row stood before its document: `load_document >
 * d`).
 */
export const rowAt = (
	w: Visible,
	side: Side,
	key: NonEmptyReadonlyArray<{ readonly column: string; readonly equals: Expr }>
): OperandSelect => {
	const entry = "load_m"
	const e = col(entry, "e")
	const text = (value: string): Expr => lit.text(value, types.text)
	const bound = (name: string): Expr => {
		const equal = key.find((k) => k.column === name)
		return equal === undefined
			? defect(`the read of ${w.relation}'s ${side} rows binds no value of its key column ${name}`)
			: equal.equals
	}
	return namedQuery(
		simpleSelect(
			[
				...w.heading.map((c) =>
					target(cast(binary("->>", binary("->", e, text(entryRow)), text(c.column)), c.type))
				),
				target(cast(binary("->>", e, text(entryDocument)), types.integer))
			],
			[
				derived(
					namedQuery(
						simpleSelect([target(binary("->", sideMap(w, side), keyText(w, bound)))], [], []),
						["e"]
					),
					entry,
					false
				)
			],
			[firstNonNull([binary("?", e, text(entryDocument)), lit.bool(false)])]
		),
		[...w.heading.map((c) => c.column), documentColumn]
	)
}
