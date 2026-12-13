import { defect } from "@bjornpagen/grizzle-text/base/invariant"
/**
 * A written relation as it stands at a document of an apply (lane BULK-C, the P2 of BULK-B's whole-set rule checks,
 * load/checks.ts): whether a row of its table stands at a document (`standsAt`), and the row its change wrote or withdrew
 * at its key columns (`rowsAt`).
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
import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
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
 * The text of the key columns `at` of `w` that `column` reads hold: `jsonb_build_array(<v>, …)::text` of each
 * column's value (`keyValue`). More columns than a function takes is an internal compiler error naming the relation (a
 * key that wide passes the B-tree's entry width long before).
 */
const columnsText = (
	relation: string,
	at: NonEmptyReadonlyArray<KeyColumn>,
	column: (name: string) => Expr
): Expr =>
	at.length > keyTextColumns
		? defect(
				`the key of ${relation} has ${at.length} columns, more than the ${keyTextColumns} arguments jsonb_build_array takes, so a load reads no map of its change`
			)
		: cast(
				call(
					"jsonb_build_array",
					at.map((k) => keyValue(k, column(k.column)))
				),
				types.text
			)

/** The text of `w`'s whole key as `column` reads it (`columnsText`). */
const keyText = (w: Visible, column: (name: string) => Expr): Expr => columnsText(w.relation, w.key, column)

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
 * A set of key values of `relation` built once per statement (`keySet`): its key columns and its map, each value's key
 * text (`columnsText`) to `true`, or to its value (`keyValues`). Made by `keySet` and `keyValues` alone and read by
 * `inKeySet` and `valueAt` alone.
 */
export interface KeySet {
	readonly relation: string
	readonly keys: NonEmptyReadonlyArray<KeyColumn>
	/** Its map, built anew at each read of it: a statement prints each sub-query at one place (sql/print-once.ts). */
	readonly map: () => Expr
}

/**
 * The set of the rows `rows` builds, whose outputs are the key columns `keys` of `relation` in order, as a map built once
 * per statement (an uncorrelated scalar sub-query, PostgreSQL's InitPlan), each row's key text to `true`:
 *
 *   COALESCE((SELECT jsonb_object_agg(<key text of k>, true) FROM (<rows>) AS k), '{}'::jsonb)
 *
 * The one form a statement's read of a set it states itself (a CTE's rows: an insert's RETURNING, an EXCEPT of keys)
 * takes where a row is tested for membership in it: a reader that tests each of its rows by a correlated EXISTS over
 * the CTE scans it again for each row (a SubPlan under an OR, which PostgreSQL never makes a semi join), where one
 * lookup a row of a map built once costs a binary search (`inKeySet`).
 *
 * Its bytes: an entry is the key text and `true`, no more than a credit map's entry over the same columns
 * (load/ingest.ts mapBytesOf: the key text and an int4 numeric), so a set whose rows are rows a load's measure already
 * counts one credit entry each, over a key that covers `keys`, is bounded by that measure under derivedMapMaxBytes; a
 * caller states which rows those are.
 */
export const keySet = (
	relation: string,
	keys: NonEmptyReadonlyArray<KeyColumn>,
	rows: () => OperandSelect
): KeySet => ({
	relation,
	keys,
	map: () => keyedObject(relation, keys, rows, [], () => lit.bool(true))
})

/**
 * A map of `relation`'s key values `keys` to a value of type `type` each, built once per statement as a set is
 * (`keySet`): a set whose rows each carry a value, read as a set by `inKeySet` and its values by `valueAt`.
 */
export interface KeyValues extends KeySet {
	readonly type: TypeRef
}

/**
 * The map of the rows `rows` builds, whose outputs are the key columns `keys` of `relation` in order and then one value of
 * type `type`, each row's key text to its value, a key one row of `rows` (jsonb_object_agg keeps a repeated key's last
 * value, so a caller's rows hold each key once, as a GROUP BY of the key states):
 *
 *   COALESCE((SELECT jsonb_object_agg(<key text of k>, k.v) FROM (<rows>) AS k), '{}'::jsonb)
 *
 * Its bytes: an entry is the key text and the value's jsonb, a credit map's entry where the value is an int4 document
 * (load/ingest.ts mapBytesOf), so a map of a document a row of rows each a load's measure counts one credit entry for,
 * over a key that covers `keys`, is bounded by that measure under derivedMapMaxBytes, as a set is (`keySet`).
 */
export const keyValues = (
	relation: string,
	keys: NonEmptyReadonlyArray<KeyColumn>,
	rows: () => OperandSelect,
	type: TypeRef
): KeyValues => ({
	relation,
	keys,
	type,
	map: () => keyedObject(relation, keys, rows, [keyValueColumn], (row) => col(row, keyValueColumn))
})

/** The output of a map's rows past its key columns holding each row's value (`keyValues`). */
const keyValueColumn = "load_v"

/**
 * The value `map` holds at the key values `value` gives each of its key columns, at the map's type:
 * `(<map> ->> <key text>)::<type>`, one lookup of the map the statement builds once. It is a value only where the map
 * holds the key: a reader reads it under `inKeySet` of the same values, so it never reads a key the map lacks.
 */
export const valueAt = (map: KeyValues, value: (column: string) => Expr): Expr =>
	cast(binary("->>", map.map(), columnsText(map.relation, map.keys, value)), map.type)

/**
 * The jsonb object of the rows `rows` builds, anew at each build (sql/print-once.ts), read under one alias whose outputs are `keys`' columns and then `past`, each
 * row's key text (`columnsText`) to the value `value` reads of it, '{}' where `rows` holds none (an ungrouped
 * aggregate's empty answer, as `changeMap` states one): an uncorrelated scalar sub-query, PostgreSQL's InitPlan, so a
 * statement builds it once (`keySet`, `keyValues`).
 */
const keyedObject = (
	relation: string,
	keys: NonEmptyReadonlyArray<KeyColumn>,
	rows: () => OperandSelect,
	past: ReadonlyArray<string>,
	value: (row: string) => Expr
): Expr => {
	const row = "load_k"
	return firstNonNull([
		subquery(writtenSublink, () =>
			simpleSelect(
				[
					target(
						call("jsonb_object_agg", [columnsText(relation, keys, (k) => col(row, k)), value(row)])
					)
				],
				[derived(namedQuery(rows(), [...keys.map((k) => k.column), ...past]), row, false)],
				[]
			)
		),
		lit.text("{}", types.jsonb)
	])
}

/**
 * Whether the key values `value` gives each of `set`'s key columns are a row of `set`: `<map> ? <key text>`, one
 * lookup of the map the statement builds once, never NULL (the map is '{}' where the set is empty, and a key text is
 * never NULL where its values are not).
 */
export const inKeySet = (set: KeySet, value: (column: string) => Expr): Expr =>
	binary("?", set.map(), columnsText(set.relation, set.keys, value))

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

/** The side of a relation's change a row read reads (`rowsAt`): the rows its change wrote, or those it withdrew. */
export type Side = "added" | "removed"

/** The member of a change map's entry holding the document its row is credited to. */
const entryDocument = "d"

/** The member of a change map's entry holding its row. */
const entryRow = "row"

/** A row's columns as a change map's entry holds them, each as its type's text (`rowsAt`). */
const rowObject = (w: Visible, alias: string): Expr =>
	call(
		"jsonb_build_object",
		w.heading.flatMap((c) => [
			lit.text(c.column, types.text),
			cast(col(alias, c.column), types.text)
		])
	)

/**
 * The map of `w`'s change at `side` by its key columns `at`, built once per statement (an uncorrelated scalar
 * sub-query, PostgreSQL's InitPlan): each value of `at` the side holds, as its text (`columnsText`), to the array of
 * its entries, each the document the side credits a row to (`d`) and the row (`row`, each column as its type's text,
 * which PostgreSQL's type I/O reads back as the same value); '{}' where it holds none:
 *
 * - a refilled relation's side, its delta's rows of that side:
 *
 *     COALESCE((SELECT jsonb_object_agg(g.t, g.es) FROM (SELECT <text of p at> AS t,
 *       jsonb_agg(jsonb_build_object('d', p.load_document, 'row', …)) AS es FROM <delta> AS p
 *       WHERE p.load_side = <side> GROUP BY <text of p at>) AS g), '{}'::jsonb)
 *
 *   At most one row a key: a refill's upsert reads one staged row a key and writes each key once (physical/ddl/
 *   refill.ts keyedRefillOf, PostgreSQL refusing a second touch of one row, 21000), so it logs at most one `added` row
 *   and one `removed` row a key (the old image of an update), and an entry array at the whole key holds one row;
 * - an inserted relation's added side, its table's rows at its twin's keys, each credited to the greatest document its
 *   twin credits it to, as `standsAt` reads it, a key once by its GROUP BY:
 *
 *     COALESCE((SELECT jsonb_object_agg(g.t, g.es) FROM (SELECT <text of r at> AS t,
 *       jsonb_agg(jsonb_build_object('d', a.d, 'row', …)) AS es FROM (SELECT h.<k>, …, max(h.load_document) AS d
 *       FROM <twin> AS h GROUP BY h.<k>, …) AS a JOIN <T> AS r ON r.<k> = a.<k> AND … GROUP BY <text of r at>) AS g),
 *       '{}'::jsonb)
 *
 * - an inserted relation's removed side: '{}', a load inserting into it and withdrawing nothing.
 *
 * Each `at` a statement reads by is a map of its own, so a read binding the whole key reads arrays of one row and one
 * binding a key's leading columns reads every row under them, as an index on the key serves either.
 */
export const sideMap = (w: Visible, side: Side, at: NonEmptyReadonlyArray<KeyColumn>): Expr => {
	const empty = lit.text("{}", types.jsonb)
	const entry = (document: Expr, row: string): Expr =>
		call("jsonb_build_object", [
			lit.text(entryDocument, types.text),
			document,
			lit.text(entryRow, types.text),
			rowObject(w, row)
		])
	const groups = "load_g"
	/** The map of the entries `from` holds where `where`, each `entryOf` its row `row`, grouped by `at` of `row`. */
	const mapOf = (
		row: string,
		entryOf: Expr,
		from: Parameters<typeof simpleSelect>[1],
		where: Parameters<typeof simpleSelect>[2]
	): Expr => {
		const text = columnsText(w.relation, at, (k) => col(row, k))
		return firstNonNull([
			subquery(writtenSublink, () =>
				simpleSelect(
					[target(call("jsonb_object_agg", [col(groups, "t"), col(groups, "es")]))],
					[
						derived(
							namedQuery(
								select(
									grouped(core([target(text), target(call("jsonb_agg", [entryOf]))], from, where), [
										text
									])
								),
								["t", "es"]
							),
							groups,
							false
						)
					],
					[]
				)
			),
			empty
		])
	}
	if (w.kind === "refilled") {
		const change = "load_p"
		return mapOf(
			change,
			entry(col(change, documentColumn), change),
			[{ kind: "table", table: w.delta, alias: change }],
			[sideIs(change, side)]
		)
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
	return mapOf(
		row,
		entry(col(credited, entryDocument), row),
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
}

/** A map's bytes past its members' own, of each row it holds (`entryBytes`): its pair's two JEntries and its key's
 * alignment, its array's header and its element's JEntry, and its entry object's header, two pairs, their keys `d` and
 * `row`, the document's numeric at its widest, each value's alignment and its row object's header. */
const entryOverheadBytes = 64

/** A row object's bytes of each member past its key's and its value's text: its pair's two JEntries (`entryBytes`). */
const memberOverheadBytes = 8

/** A relation's change as its maps' measure reads it (`entryBytes`): its key's columns and its heading's. */
export interface Measured {
	readonly key: NonEmptyReadonlyArray<{ readonly column: string }>
	readonly heading: NonEmptyReadonlyArray<{ readonly column: string }>
}

/**
 * The most bytes the changed row of `m`, each column `c` read as `read(c)`, takes in any map of its side (`sideMap`), whatever key
 * columns the map is keyed by: its whole key's columns' jsonb text as each is (never shorter than its key text
 * `keyText` writes: a byte string's `"\\x…"` against its hex, every other carrier's alike), each column's name and its
 * value's text, and a fixed overhead an entry and each member pay (`entryOverheadBytes`, `memberOverheadBytes`), jsonb
 * storing a string's bytes as they are and a member's key and value by two 4-byte JEntries (src/include/utils/jsonb.h):
 *
 *   octet_length(jsonb_build_array(<read k>, …)::text) + Σ (8 + octet_length('<c>') + octet_length(<read c>::text)) + 64
 *
 * It reads no carrier, so a served write's upkeep measures a stored relation of any key by it (physical/ddl/rules.ts),
 * and a load's apply its refill's delta (load/derive.ts): the one measure both paths decide by (core/wire.ts
 * derivedFit). Summed over a side's rows it bounds each map of that side.
 */
export const entryBytes = (m: Measured, read: (column: string) => Expr): Expr =>
	m.heading.reduce<Expr>(
		(sum, c) =>
			binary(
				"+",
				sum,
				binary(
					"+",
					lit.int(memberOverheadBytes + utf8Length(c.column), types.bigint),
					cast(call("octet_length", [cast(read(c.column), types.text)]), types.bigint)
				)
			),
		binary(
			"+",
			cast(
				call("octet_length", [
					cast(
						call(
							"jsonb_build_array",
							m.key.map((k) => read(k.column))
						),
						types.text
					)
				]),
				types.bigint
			),
			lit.int(entryOverheadBytes, types.bigint)
		)
	)

/**
 * The rows of `w`'s change at `side` whose key columns `bound` binds equal its values (each a column of the reading
 * level or any value of an enclosing one: it is a lookup, no scan it parameterizes), their heading's columns at their
 * types then `load_document`, the document the side credits each to: one lookup of the map of those columns
 * (`sideMap`) the statement builds once, so no read of the change stands beside the reader's, its array's elements the
 * rows:
 *
 *   SELECT (m.e -> 'row' ->> '<c>')::<type>, …, (m.e ->> 'd')::int4 AS load_document
 *     FROM jsonb_array_elements(COALESCE(<map> -> <text of the bound values>, '[]'::jsonb)) AS m(e)
 *
 * A value the map does not hold has no entry, its lookup's missing array empty at once, so no row and no NULL leaves it.
 * `bound` names key columns only, each once (a column of no key is an internal compiler error). The reader states
 * which documents it reads the rows at (a withdrawn row stood before its document: `load_document > d`) and keeps its
 * own equalities, which the rows meet.
 */
export const rowsAt = (
	w: Visible,
	side: Side,
	bound: NonEmptyReadonlyArray<{ readonly column: string; readonly equals: Expr }>
): OperandSelect => {
	const entry = "load_m"
	const e = col(entry, "e")
	const text = (value: string): Expr => lit.text(value, types.text)
	for (const b of bound) {
		if (!w.key.some((k) => k.column === b.column)) {
			defect(`the read of ${w.relation}'s ${side} rows binds ${b.column}, a column of no key of it`)
		}
	}
	/** The bound key columns in the key's own order, so every read binding them reads one map. */
	const [k0, ...ks] = w.key.filter((k) => bound.some((b) => b.column === k.column))
	const at: NonEmptyReadonlyArray<KeyColumn> =
		k0 === undefined
			? defect(`the read of ${w.relation}'s ${side} rows binds no key column`)
			: [k0, ...ks]
	const value = (name: string): Expr =>
		bound.find((b) => b.column === name)?.equals ??
		defect(`the read of ${w.relation}'s ${side} rows binds no value of ${name}`)
	return namedQuery(
		simpleSelect(
			[
				...w.heading.map((c) =>
					target(cast(binary("->>", binary("->", e, text(entryRow)), text(c.column)), c.type))
				),
				target(cast(binary("->>", e, text(entryDocument)), types.integer))
			],
			[
				{
					kind: "function",
					call: call("jsonb_array_elements", [
						firstNonNull([
							binary("->", sideMap(w, side, at), columnsText(w.relation, at, value)),
							lit.text("[]", types.jsonb)
						])
					]),
					alias: entry,
					columns: { kind: "named", names: ["e"], ordinality: false },
					lateral: false,
					rows: "operand"
				}
			],
			[]
		),
		[...w.heading.map((c) => c.column), documentColumn]
	)
}
