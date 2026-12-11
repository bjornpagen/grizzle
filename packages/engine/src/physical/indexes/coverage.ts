/**
 * Coverage, the one rule of which index serves a request (`serves`, `landingIn`): where a request's columns may sit in
 * an index (IndexPlacement), each request as it states itself on its relation's table (`statedOf`, `coveredOf`), and the
 * index of an installation's set it lands on. The index engine plans an installation's indexes by it
 * (physical/indexes/engine.ts planIndexes), and a served compile under a snapshot lands each read of its program on an
 * index the snapshot records by it (deploy/snapshot/served.ts snapshotResolver), at the runtime, which loads no
 * installer: the rule is its own module, and the engine, which drafts and creates the indexes, is the installer's.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	concatNonEmpty,
	extendNonEmpty,
	isNonEmpty,
	lastNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { catchRefusal, refuse } from "#compiler/core/canonical.ts"
import type { ProseTag, UnservedWhy } from "#compiler/core/errors.ts"
import type { EntryRole, IndexMethod } from "#compiler/core/identity.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import {
	type IndexOpclass,
	indexOpclassText,
	sameIndexOpclass,
	vectorCosineOpclass
} from "#compiler/core/opclass.ts"
import {
	type Comparator,
	combineAll,
	compareBooleans,
	compareNumbers,
	compareStrings,
	listOrder,
	mapInput
} from "#compiler/core/order.ts"
import { type DirectedKey, keyedWithin, ledBy, ordersTogether } from "#compiler/ir/chains.ts"
import type { LawIndexKey, LawIndexKeys, LawKeyBlock, NativeColumn } from "#compiler/ir/law.ts"
import type { IndexRequest } from "#compiler/ir/products.ts"
import type { KeyIndex, KeyRole } from "#compiler/physical/ddl/tables.ts"
import type { IndexResolver, IndexServing, ReadNeeds } from "#compiler/physical/indexes/ref.ts"
import {
	type DatumBound,
	lookupEntry,
	pgDatumBound,
	unboundedColumn
} from "#compiler/schema/representability.ts"
import {
	type IndexLanding,
	type IndexRef,
	onlyIndex,
	type UnservedRequest
} from "#compiler/sql/index-ref.ts"
import {
	type AccessIndexRequest,
	type AccessUse,
	type ComputedKey,
	computedKeyType,
	everyRow,
	type IndexColumn,
	type IndexKey,
	type IndexRows,
	type KeyTerm,
	type KeyTyping,
	keysInOrder,
	keyTermText,
	readNames,
	recordedRows
} from "#compiler/sql/requests.ts"

/** A native object's column as an index names it, by its arm. */
export const indexColumnOf = (c: NativeColumn): IndexColumn =>
	c.kind === "field" ? { kind: "field", field: c.field.name } : c

/**
 * Whether two keys hold one thing: one field, one law column, the suffix key of one, which no equality reads, or one
 * computed key, by its printed expression (requests.ts ComputedKey `text`).
 */
export const sameColumn = (a: KeyTerm, b: KeyTerm): boolean => {
	if (a.kind === "suffix" || b.kind === "suffix") {
		return a.kind === "suffix" && b.kind === "suffix" && sameColumn(a.of, b.of)
	}
	switch (a.kind) {
		case "computed":
			return b.kind === "computed" && a.text === b.text
		case "field":
			return b.kind === "field" && a.field === b.field
		case "law":
			return b.kind === "law" && a.column === b.column
	}
}

/**
 * A suffix key's datum (sql/suffix.ts suffixKeyOf): its text's, which it holds reversed, and the sentinel U+0001
 * before it, one byte of UTF-8 more.
 */
const suffixDatum = (text: DatumBound): DatumBound => ({ ...text, bytes: text.bytes + 1 })

/** The column a key of a column reads: its own, or the column it is the suffix key of. */
export const readColumn = (c: Exclude<KeyTerm, ComputedKey>): IndexColumn =>
	c.kind === "suffix" ? c.of : c

/** The columns a key reads: its column (`readColumn`), or each a computed key's expression reads. */
export const readColumns = (c: KeyTerm): NonEmptyReadonlyArray<IndexColumn> =>
	c.kind === "computed" ? c.reads : [readColumn(c)]

/** What one of `relation`'s records (IndexedTable) holds at `key`, a column's text or a type's name: none for a key it
 * does not hold. */
const entryOf = <V>(record: Readonly<Record<string, V>>, key: string): V | undefined =>
	Object.hasOwn(record, key) ? record[key] : undefined

/** What a column of `relation` holds, by its text (`keyTermText`): none for a column it does not hold. */
const columnHolds = (relation: IndexedTable, column: IndexColumn): Holds | undefined =>
	entryOf(relation.holds, keyTermText(column))

/**
 * A computed key's type as coverage reads it on `relation` (sql/requests.ts KeyTyping): its datum, a builtin's by
 * pgDatumBound; a named type's by `types`, the datums of the named types of fixed-width base its relation's columns are
 * declared by (IndexedTable `types`), so a cast of a column of a domain over uuid or an integer through its base back to
 * the domain, a CoerceToDomain no index of the column serves (sql/bind.ts relabeled) and which a union's arm reads its
 * relation's column as, is the domain's base; and an endpoint's of a column of the key's by its range's (IndexedTable
 * `endpoints`), the column its expression reads by that name the key's read at the name's place (sql/requests.ts
 * readNames, RowExpression `reads`).
 */
const datumTyping = (relation: IndexedTable, key: ComputedKey): KeyTyping<DatumBound> => {
	const names = readNames(key.expr)
	return {
		builtin: pgDatumBound,
		named: (name) => entryOf(relation.types, name),
		endpoint: (column) => {
			const read = key.reads[names.indexOf(column)]
			return read === undefined ? undefined : entryOf(relation.endpoints, keyTermText(read))
		},
		family: (datum) => datum.family
	}
}

/** A key's widest datum on `relation`: its column's (IndexedTable `datums`), a suffix key's with the sentinel's byte
 * (`suffixDatum`), a computed key's by the type its expression states (sql/requests.ts computedKeyType, over the
 * relation, `datumTyping`); none for a text of no byte bound, a bytes field or a computed key of no fixed-width type,
 * which no entry holds. */
export const keyDatum = (relation: IndexedTable, k: IndexKey): DatumBound | undefined => {
	if (k.column.kind === "computed") {
		return computedKeyType(k.column.expr, datumTyping(relation, k.column))
	}
	const datum = entryOf(relation.datums, keyTermText(readColumn(k.column)))
	return k.column.kind === "suffix" && datum !== undefined ? suffixDatum(datum) : datum
}

/**
 * The entry of an index of `method` over `keys` on `relation`, each key in its role (`roleOf`), as lookupEntry holds it
 * (schema/representability.ts): the places of the keys it holds, each key it cannot hold or that overfills it left out
 * a filter beside it, or its fault. A law column, which a guard or a predecessor's first slot leaves NULL, gives the
 * entry its null bitmap; a field is NOT NULL.
 */
export const fittingKeys = (
	method: IndexMethod,
	relation: IndexedTable,
	keys: NonEmptyReadonlyArray<IndexKey>,
	roleOf: (k: IndexKey, at: number) => EntryRole
): ReturnType<typeof lookupEntry> =>
	lookupEntry(
		method,
		mapNonEmpty(keys, (k, at) => {
			const bound = keyDatum(relation, k)
			return {
				name: keyTermText(k.column),
				datum: bound === undefined ? unboundedColumn : { kind: "bounded", bound },
				nullable: k.column.kind === "computed" || readColumn(k.column).kind === "law",
				role: roleOf(k, at)
			}
		})
	)

/**
 * A request's keys as blocks, each key as a created index holds it, and what each key, in their order, is to its entry
 * (core/identity.ts EntryRole): every key its probe or path binds by equality an equality, a seek's fixed prefix among
 * them, and every key past them a prefix matched where it is a suffix key a law's probe ranges or a prefix search's,
 * and read in its order otherwise, a range's column.
 */
interface StatedKeys {
	readonly blocks: NonEmptyReadonlyArray<Block>
	readonly roles: ReadonlyArray<EntryRole>
}

/** A law's request's keys (ir/law.ts LawIndexKeys) stated (StatedKeys): its blocks, then each key it ranges, a block of
 * its own. */
const lawStated = (keys: LawIndexKeys): StatedKeys => {
	const block = (b: LawKeyBlock): Block => mapNonEmpty(b, indexKeyOf)
	const equalities = keys.fixed.flat().map((): EntryRole => "equality")
	switch (keys.kind) {
		case "equality":
		case "led":
			return { blocks: mapNonEmpty(keys.fixed, block), roles: equalities }
		case "ranged":
			return {
				blocks: concatNonEmpty(
					keys.fixed.map(block),
					mapNonEmpty(keys.ranged, (k): Block => [indexKeyOf(k)])
				),
				roles: [
					...equalities,
					...keys.ranged.map((k): EntryRole => (k.column.kind === "suffix" ? "prefix" : "order"))
				]
			}
	}
}

/** An access request's keys stated (StatedKeys): one block, its equality keys bound by equality, then its ordered ones
 * (AccessIndexRequest `keys`). */
const accessStated = (request: AccessIndexRequest, keys: Keys): StatedKeys => {
	const past: EntryRole = request.use === "prefix search" ? "prefix" : "order"
	return {
		blocks: [keys],
		roles: [
			...request.keys.equality.map((): EntryRole => "equality"),
			...request.keys.ordered.map(() => past)
		]
	}
}

/**
 * What a column holds, by its field's type: a scalar of few values, a closed id's roster code or a boolean (fewValued);
 * a scalar of many values; or a range. A GiST index names btree_gist's class for a scalar,
 * whose equality and comparison operators search a B-tree's conditions, and the range type's own for a range; it places
 * an entry by its first column of many values, a scalar's or a range's, so a column of few values places none, and a
 * scan descends once per value of one before that column that its condition leaves unbound.
 */
export type Holds = "few" | "many" | "range"

/** What serving reads of an index (see engine.ts `planIndexes`): its relation, access method, keys in index order, and whether it
 * holds at most one row per key; and its rows, every row or a partial index's, by the text of its predicate (requests.ts
 * AccessIndexRequest `rows`), which serves only the requests of that predicate (`indexRowsOf`). */
export interface KeyedIndex {
	readonly relation: string
	readonly method: IndexMethod
	readonly keys: ReadonlyArray<IndexKey>
	readonly unique: boolean
	readonly rows: IndexRows<string>
	/**
	 * Its columns it holds no entry for a row NULL at (physical/ddl/tables.ts KeyIndex `skipsNull`), a key's over law
	 * columns NULL outside a selection: it serves only a request binding each by equality, whose strict operator
	 * PostgreSQL proves the column not NULL by. None for any other index.
	 */
	readonly skipsNull: ReadonlyArray<IndexColumn>
}

/**
 * The text of the predicate of the partial index that serves `r` (requests.ts AccessIndexRequest `predicate`): an
 * access request's that states one; none for any other, a law's among them, which an index of every row serves.
 */
export const predicateText = (r: IndexRequest): string | undefined =>
	r.role === "access" && r.rows.kind === "partial" ? r.rows.predicate.text : undefined

/** The rows of the index that serves `r` (KeyedIndex `rows`): an access request's, a partial index's by its
 * predicate's text (`recordedRows`); every row for any other. */
export const indexRowsOf = (r: IndexRequest): IndexRows<string> =>
	r.role === "access" ? recordedRows(r.rows) : everyRow

/** Whether two indexes' rows (KeyedIndex `rows`) are one: every row, or one predicate's by its text. */
export const sameRows = (a: IndexRows<string>, b: IndexRows<string>): boolean =>
	a.kind === "every" ? b.kind === "every" : b.kind === "partial" && a.predicate === b.predicate

/**
 * What coverage reads of the table a relation's indexes are on (see engine.ts `planIndexes`): what each column an index of it may
 * name holds (Holds), a field by its name and a law column by its identifier (`keyTermText`); each such column's widest
 * datum in an index entry, but a text's of no byte bound and a bytes field's, which no B-tree entry holds; the datum of
 * each named type of fixed-width base its fields are declared by (ir/physical.ts fieldColumnType: a declared domain,
 * named by its definition's digest, a closed id's roster domain, by its roster), by the type's name, which names it in
 * every installation, whatever schema holds it: a value of one is its base's, whatever the type's CHECK admits, as a
 * computed key's cast to the type is (`datumTyping`); the datum of each range column's endpoints, its range's subtype's
 * (sql/requests.ts rangeSubtype), by the column's text, which a computed key's `lower` or `upper` of it is; and whether
 * it is a stored derived relation's table, a lookup of which by equalities of columns no B-tree entry holds reads a hash
 * index.
 */
export interface IndexedTable {
	readonly holds: Readonly<Record<string, Holds>>
	readonly datums: Readonly<Record<string, DatumBound>>
	readonly types: Readonly<Record<string, DatumBound>>
	readonly endpoints: Readonly<Record<string, DatumBound>>
	readonly stored: boolean
}

/**
 * What an index stands as among the indexes that serve a request (`hostOrder`): its relation's primary key's or another
 * key's, which the schema's statements state, or one the engine created. Never when the plan created it: a request lands
 * by what each index is (`indexOrder`), so its landing is a function of the request, the columns its read reads and the
 * index set alone.
 */
export type Standing = { readonly kind: KeyRole } | { readonly kind: "created" }

/** An index the installation holds as coverage reads it: what serving reads of it, how it stands, and the reference a plan
 * names it by. */
export interface InstalledIndex extends KeyedIndex {
	readonly standing: Standing
	readonly ref: IndexRef
}

/**
 * The installation's indexes as coverage reads them, in their one order (`indexOrder`), with the table of every relation
 * one is on (see engine.ts `planIndexes`): the one input of resolution (`resolverOf`), planning's over the indexes it
 * planned and every served compile's over the ones its snapshot records (deploy/snapshot/types.ts SnapshotDerived
 * `indexSet`), so a read resolves to one index whichever compile binds it.
 */
export interface IndexSet {
	readonly indexes: ReadonlyArray<InstalledIndex>
	readonly relations: Readonly<Record<string, IndexedTable>>
}

/** A function declaration, so that control flow knows a call never returns. */
export function fail(tag: ProseTag, label: string, capability: string): never {
	return refuse(tag, SourceLoc(label, []), capability)
}

export const requestLabel = (r: IndexRequest): string => {
	const predicate = predicateText(r)
	return `${r.role} index request on ${r.relation}(${requestColumns(r).map(keyTermText).join(", ")})${predicate === undefined ? "" : ` where ${predicate}`} for ${r.use}`
}

/** The keys a request states, in key order, each column by its arm: a law's blocks, flattened, or an access request's
 * own. */
export const statedKeys = (r: IndexRequest): ReadonlyArray<IndexKey> =>
	r.role === "lawMaintenance" ? lawStated(r.keys).blocks.flat() : keysInOrder(r.keys)

/** The columns a request's keys name, in key order (statedKeys). */
const requestColumns = (r: IndexRequest): ReadonlyArray<KeyTerm> =>
	statedKeys(r).map((k) => k.column)

export type Keys = NonEmptyReadonlyArray<IndexKey>

/** What each key of a request's relation holds (Holds), by field. */
export interface Columns {
	readonly holds: (column: KeyTerm) => Holds
}

/** A run of columns that lead an index together, in any order among themselves. */
export type Block = NonEmptyReadonlyArray<IndexKey>

/** A law's request's key (ir/law.ts LawIndexKey) as an index holds it: an index column, a suffix key over one, or a
 * computed key over them. */
const indexKeyOf = (k: LawIndexKey): IndexKey => ({
	column:
		k.column.kind === "suffix"
			? { kind: "suffix", of: indexColumnOf(k.column.of) }
			: k.column.kind === "computed"
				? { ...k.column, reads: mapNonEmpty(k.column.reads, indexColumnOf) }
				: indexColumnOf(k.column),
	dir: k.dir,
	opclass: k.opclass
})

/** An ordered request's order keys, whose directions its index takes up to reversal (BlocksPlacement `directed`), or
 * "undirected" for a request no order directs. */
export type Directed = Keys | "undirected"

/**
 * Columns leading an index as blocks, each block's columns in any order among themselves, an ordered request's order
 * keys in their directions or all opposite: a B-tree's, which narrows its scan by its leading columns in order whatever
 * values they hold; the one column of a hash or an HNSW index; or a GiST index's leading columns where its first block
 * holds a column of many values, which places its entries (`gistLed`), so a scan binding that block descends once.
 */
interface BlocksPlacement {
	readonly kind: "blocks"
	readonly method: IndexMethod
	readonly blocks: NonEmptyReadonlyArray<Block>
	/**
	 * An ordered request's order keys, those past the columns it fixes by equality, each a block of its own after them,
	 * whose directions its index takes up to reversal (`together`); "undirected" for any other request, and none for a
	 * fixed column, which one value holds within the seek, so any direction serves it.
	 */
	readonly directed: Directed
}

/**
 * A GiST index whose first column of many values is one of `lead`, every column of few values before it one of `bound`,
 * holding each of `bound`: GiST places an entry by that column (see engine.ts `planIndexes`), and its scan descends once per value
 * of a column of few values before it that the request leaves unbound, so a request binding every one of them reads, in
 * one descent, the entries its condition on that column selects, and searches every other condition within the index.
 */
interface PlacedPlacement {
	readonly kind: "placed"
	readonly lead: Keys
	readonly bound: Keys
}

/** A unique index of `method` all of whose keys are among `within`: it finds at most one row, on which PostgreSQL
 * rechecks the request's other columns. */
interface KeyedPlacement {
	readonly kind: "keyed"
	readonly method: KeyIndex["method"]
	readonly within: Keys
}

/** Where a request's columns sit in a serving index (see engine.ts `planIndexes`), each by the access method that holds them so:
 * blocks leading an index, a GiST index placed by one of them and holding the rest, which serves a GiST request alone, or,
 * for a unique index, its every key among some of them. */
export type IndexPlacement = BlocksPlacement | PlacedPlacement | KeyedPlacement

/** The access method of the indexes that hold a placement. */
export const methodOf = (placement: IndexPlacement): IndexMethod => {
	switch (placement.kind) {
		case "blocks":
		case "keyed":
			return placement.method
		case "placed":
			return "gist"
	}
}

/** A request's placements: the one an index created for it takes, and every other one an index may hold to serve it. */
interface Placements {
	readonly own: BlocksPlacement | PlacedPlacement
	readonly others: ReadonlyArray<IndexPlacement>
}

/** The columns of `fixed` that place an entry, of many values or a range: any may be a GiST index's first column of many
 * values. */
const placingOf = (fixed: ReadonlyArray<IndexKey>, columns: Columns): ReadonlyArray<IndexKey> =>
	fixed.filter((k) => columns.holds(k.column) !== "few")

/**
 * A GiST index leading with `blocks`, a B-tree request's own, as a B-tree would (`placementsOf`), where its first block
 * holds a column of many values, which places the index's entries, so the request's scan descends once, and btree_gist
 * searches each of its columns by its equality and comparison operators, a scalar under the default class.
 */
const gistLed = (
	blocks: NonEmptyReadonlyArray<Block>,
	columns: Columns
): ReadonlyArray<IndexPlacement> =>
	isNonEmpty(placingOf(blocks[0], columns)) &&
	blocks.every((block) =>
		block.every((k) => columns.holds(k.column) !== "range" && k.opclass.kind === "default")
	)
		? [{ kind: "blocks", method: "gist", blocks, directed: "undirected" }]
		: []

/**
 * A law's lookup, which PostgreSQL's RI trigger or the rule judge runs once per row a write touches (ri_triggers.c,
 * RI_FKey_noaction_del), its keys of the role `equality` bound by equality and each past them, a range's column or a
 * suffix key, ranged within the rows they find (ir/law.ts LawIndexKeys): an index whose leading columns are its blocks in order,
 * a B-tree's or a GiST index's (`gistLed`), so its scan reads the range within the equalities' rows, or a unique B-tree
 * all of whose keys its equalities bind, which finds at most one row. A key it ranges binds no unique index's column:
 * one leading it reads every value the range admits, each value's rows of every unit.
 */
const lawPlacements = (
	blocks: NonEmptyReadonlyArray<Block>,
	keys: Keys,
	roles: ReadonlyArray<EntryRole>,
	columns: Columns
): Placements => {
	const bound = keys.filter((_, at) => roles[at] === "equality")
	return {
		own: { kind: "blocks", method: "btree", blocks, directed: "undirected" },
		others: [
			...(isNonEmpty(bound)
				? [{ kind: "keyed" as const, method: "btree" as const, within: bound }]
				: []),
			...gistLed(blocks, columns)
		]
	}
}

/** An equality lookup on every column: an index whose leading columns are exactly its set, or a unique index of either
 * method all of whose keys it binds, which finds at most one row: a key's B-tree, or a range key's GiST index (its range
 * WITHOUT OVERLAPS, or a range-only key's exclusion constraint), which searches its scalars by btree_gist's equality and
 * its range by range_ops' (a stored range is never empty, physical/range/storage.ts, so two at one value overlap), as
 * the key's DDL states it serves the range key's lookups (physical/ddl/tables.ts). So a key lookup is served by its
 * key's own index whatever the key, and planning never drafts a B-tree beside a range key's for one. */
const equalityPlacements = (keys: Keys, columns: Columns): Placements => ({
	own: { kind: "blocks", method: "btree", blocks: [keys], directed: "undirected" },
	others: [
		{ kind: "keyed", method: "btree", within: keys },
		{ kind: "keyed", method: "gist", within: keys },
		...gistLed([keys], columns)
	]
})

/** A lookup binding a key by membership (AccessUse `membership lookup`): an equality lookup's B-tree placements alone,
 * no GiST index led by its keys, which reads the membership as a filter (amsearcharray). */
const membershipPlacements = (keys: Keys): Placements => ({
	own: { kind: "blocks", method: "btree", blocks: [keys], directed: "undirected" },
	others: [{ kind: "keyed", method: "btree", within: keys }]
})

/** An equality prefix and one range column, `keys` the prefix and then the range column: an index whose leading columns
 * are exactly the prefix's set and then the range column, or a unique B-tree all of whose keys the prefix binds. */
const prefixedRangePlacements = (
	prefix: Keys,
	bounded: IndexKey,
	columns: Columns
): Placements => ({
	own: { kind: "blocks", method: "btree", blocks: [prefix, [bounded]], directed: "undirected" },
	others: [
		{ kind: "keyed", method: "btree", within: prefix },
		...gistLed([prefix, [bounded]], columns)
	]
})

/** One range column alone: an index led by it. */
const bareRangePlacements = (bounded: IndexKey, columns: Columns): Placements => ({
	own: { kind: "blocks", method: "btree", blocks: [[bounded]], directed: "undirected" },
	others: gistLed([[bounded]], columns)
})

/** An equality prefix and one range column: the prefix places a GiST index's entries, or, empty, the range column. */
const rangePlacements = (keys: Keys, columns: Columns): Placements => {
	const prefix = keys.slice(0, -1)
	const bounded = lastNonEmpty(keys)
	return isNonEmpty(prefix)
		? prefixedRangePlacements(prefix, bounded, columns)
		: bareRangePlacements(bounded, columns)
}

/**
 * An order, which only a B-tree has, its first `fixed` keys bound by equality: a B-tree leading with those keys as one
 * block, in any order and any direction, since one value holds each within the seek, then each order key after them in
 * its direction, or each opposite (BlocksPlacement `directed`), so two seeks that differ only in their fixed keys' order
 * or directions ask for one index; or, a superkey seek, a unique B-tree all of whose keys those equalities bind, which
 * finds at most one row, in every order, so the seek asks for no index of its own beside the key's.
 */
const orderedPlacements = (keys: Keys, fixed: number): Placements => {
	const bound = keys.slice(0, fixed)
	const order = keys.slice(fixed)
	return {
		own: {
			kind: "blocks",
			method: "btree",
			blocks: isNonEmpty(bound)
				? extendNonEmpty<Block>(
						[bound],
						order.map((k): Block => [k])
					)
				: mapNonEmpty(keys, (k): Block => [k]),
			directed: isNonEmpty(order) ? order : "undirected"
		},
		others: isNonEmpty(bound) ? [{ kind: "keyed", method: "btree", within: bound }] : []
	}
}

/** A GiST probe binding every column, a scalar by equality through btree_gist and a range by overlap or equality: a GiST
 * index holding them all, placed by one of theirs of many values, a range's at least, or a unique index all of whose keys
 * the probe binds and the index applies the probe to, a GiST index any, a B-tree its scalars. A probe binding no range
 * and no scalar of many values places no GiST entry: no request extraction or the law model makes is one. */
const gistPlacements = (keys: Keys, columns: Columns, label: string): Placements => {
	const lead = placingOf(keys, columns)
	const scalars = keys.filter((k) => columns.holds(k.column) !== "range")
	return {
		own: isNonEmpty(lead)
			? { kind: "placed", lead, bound: keys }
			: fail(
					"MalformedDescription",
					label,
					"a GiST request binding a range or a column of many values"
				),
		others: [
			{ kind: "keyed", method: "gist", within: keys },
			...(isNonEmpty(scalars)
				? [{ kind: "keyed" as const, method: "btree" as const, within: scalars }]
				: [])
		]
	}
}

/**
 * An equality probe that no B-tree entry holds, which only a hash index serves: on its one column, or, a row equality,
 * on the row of its columns (engine.ts `createIndex`), its one hash code the row's: no B-tree, GiST or HNSW request ever lands on
 * a hash index, nor a hash request on another.
 */
const hashPlacements = (keys: Keys): Placements => ({
	own: { kind: "blocks", method: "hash", blocks: [keys], directed: "undirected" },
	others: []
})

/**
 * The documents a query matches, which only a GIN index on the search document's column finds: tsvector's default GIN
 * class indexes each lexeme a document holds, so a match reads the documents of the query's lexemes and no other row.
 */
const textSearchPlacements = (keys: Keys): Placements => ({
	own: { kind: "blocks", method: "gin", blocks: [keys], directed: "undirected" },
	others: []
})

/**
 * The values of a network column that contain, lie within or overlap a known value, which only a GiST index on the
 * column under inet_ops finds for every one of the three: a B-tree reads a column's networks within a constant as a
 * range, but none containing it.
 */
const containmentPlacements = (keys: Keys): Placements => ({
	own: { kind: "placed", lead: keys, bound: keys },
	others: []
})

/** The nearest vectors, which only an HNSW index on the column under its class finds. */
const nearestPlacements = (keys: Keys): Placements => ({
	own: { kind: "blocks", method: "hnsw", blocks: [keys], directed: "undirected" },
	others: []
})

/** What each workload use asks of a B-tree (`accessUses` names them): every column fixed by equality, or by membership
 * too, which a B-tree alone serves, an equality prefix and one range column, or an order, a predicate scan's its first
 * key's, whose every entry it reads; none of a range predicate, GiST's, or an approximate retrieval, HNSW's, which
 * extraction never asks of a B-tree. */
const btreeNeeds: Readonly<
	Record<AccessUse, "lookup" | "membership" | "range" | "order" | "none">
> = {
	"key lookup": "lookup",
	"equality lookup": "lookup",
	"join key": "lookup",
	"membership lookup": "membership",
	"write target": "lookup",
	range: "range",
	"prefix search": "range",
	"take seek": "order",
	"page seek": "order",
	"range predicate": "none",
	"approximate vector retrieval": "none",
	"text search": "none",
	"network containment": "none",
	"row equality": "none",
	"predicate scan": "order"
}

/** A workload B-tree request's placements, by what its use asks of a B-tree (btreeNeeds), its first `fixed` keys bound
 * by equality (AccessIndexRequest `fixed`). */
const btreeAccessPlacements = (
	use: AccessUse,
	keys: Keys,
	fixed: number,
	columns: Columns,
	label: string
): Placements => {
	switch (btreeNeeds[use]) {
		case "lookup":
			return equalityPlacements(keys, columns)
		case "membership":
			return membershipPlacements(keys)
		case "range":
			return rangePlacements(keys, columns)
		case "order":
			return orderedPlacements(keys, fixed)
		case "none":
			return fail("MalformedDescription", label, `a use a B-tree serves; ${use} is none`)
	}
}

/** A request's placements, its keys those it states over `columns`, read once from its access method, role and use: a
 * row equality binds the row of its columns, a GiST request binds every column, an HNSW request asks the nearest
 * vectors, a law's B-tree probe looks its fixed columns up by equality and ranges the rest within them, and a workload
 * B-tree request needs what its use does; a led probe is served besides by any index one of its keys leads
 * (`ledPlacements`). */
const placementsOf = (
	request: IndexRequest,
	keys: Keys,
	blocks: NonEmptyReadonlyArray<Block>,
	roles: ReadonlyArray<EntryRole>,
	columns: Columns,
	label: string
): Placements => {
	const placements = methodPlacements(request, keys, blocks, roles, columns, label)
	return request.role === "lawMaintenance" && request.keys.kind === "led"
		? { own: placements.own, others: [...placements.others, ...ledPlacements(keys, columns)] }
		: placements
}

/**
 * The placements of an index one key of a led probe leads (ir/law.ts LawIndexKeys `led`): a B-tree's or a hash index's
 * whose first key it is, or a GiST index's where it holds one of many values (`gistLed`), so the probe's scan reads the
 * rows of its value of that key and PostgreSQL rechecks its other keys on them. A range leads none: its probe binds it
 * by equality, which a GiST index led by it serves only as its own placement does.
 */
const ledPlacements = (keys: Keys, columns: Columns): ReadonlyArray<IndexPlacement> =>
	keys.flatMap((k): ReadonlyArray<IndexPlacement> =>
		columns.holds(k.column) === "range"
			? []
			: [
					{ kind: "blocks", method: "btree", blocks: [[k]], directed: "undirected" },
					{ kind: "blocks", method: "hash", blocks: [[k]], directed: "undirected" },
					...gistLed([[k]], columns)
				]
	)

/** A request's placements by its access method, role and use (`placementsOf`), before a led probe's. */
const methodPlacements = (
	request: IndexRequest,
	keys: Keys,
	blocks: NonEmptyReadonlyArray<Block>,
	roles: ReadonlyArray<EntryRole>,
	columns: Columns,
	label: string
): Placements => {
	if (request.role === "access" && request.use === "row equality") {
		return hashPlacements(keys)
	}
	switch (request.method) {
		case "gist":
			return request.role === "access" && request.use === "network containment"
				? containmentPlacements(keys)
				: gistPlacements(keys, columns, label)
		case "hnsw":
			return nearestPlacements(keys)
		case "gin":
			return textSearchPlacements(keys)
		case "hash":
			return hashPlacements(keys)
		case "btree":
			return request.role === "lawMaintenance"
				? lawPlacements(blocks, keys, roles, columns)
				: btreeAccessPlacements(request.use, keys, request.keys.equality.length, columns, label)
	}
}

/** Whether two keys name one column under one class. */
export const sameKey = (a: IndexKey, b: IndexKey): boolean =>
	sameColumn(a.column, b.column) && sameIndexOpclass(a.opclass, b.opclass)

/** Whether two lists of keys take one direction on the columns they share (`ordersTogether`): an index
 * holds an order (BlocksPlacement `directed`) when its keys and the order are together, its blocks having placed the
 * order's columns. */
export const together = (a: ReadonlyArray<IndexKey>, b: ReadonlyArray<IndexKey>): boolean =>
	ordersTogether(a.map(orderKeyOf), b.map(orderKeyOf))

/** A key as an order's key (ir/chains.ts DirectedKey): its identity in a chain's sets, and its direction. */
export const orderKeyOf = (k: IndexKey): DirectedKey => ({ key: keyIdentity(k), dir: k.dir })

/** Whether an index's keys hold a placement (see engine.ts `planIndexes`), over `columns`, what its relation's columns hold. */
const placed = (index: KeyedIndex, placement: IndexPlacement, columns: Columns): boolean => {
	const keys = index.keys
	switch (placement.kind) {
		case "placed": {
			const at = keys.findIndex((l) => columns.holds(l.column) !== "few")
			const first = keys[at]
			return (
				first !== undefined &&
				placement.lead.some((c) => sameKey(first, c)) &&
				keys.slice(0, at).every((l) => placement.bound.some((c) => sameKey(l, c))) &&
				placement.bound.every((c) => keys.some((l) => sameKey(l, c)))
			)
		}
		case "keyed":
			return keyedWithin(sameKey)(index, placement.within)
		case "blocks":
			return (
				ledBy(sameKey)(keys, placement.blocks) &&
				(placement.directed === "undirected" || together(keys, placement.directed))
			)
	}
}

/**
 * A request as its statement reads on its relation's table (`statedOf`): its keys as it states them (`statedKeys`), each
 * a column `relation` holds; their blocks, each key as a created index holds it, and what each key, in their order, is
 * to its entry (StatedKeys); what each column holds; and its placements as its access method, role and use
 * read them (`placementsOf`).
 */
export interface Stated {
	readonly request: IndexRequest
	readonly relation: IndexedTable
	readonly keys: Keys
	readonly blocks: NonEmptyReadonlyArray<Block>
	readonly roles: ReadonlyArray<EntryRole>
	readonly columns: Columns
	readonly placements: Placements
	readonly label: string
}

/**
 * `request` as it reads on `relation`, its relation's table (Stated): a request naming a column the table does not hold,
 * or one its access method, role and use place nowhere, refused as its asker's malformed description.
 */
export const statedOf = (request: IndexRequest, relation: IndexedTable, label: string): Stated => {
	const stated = statedKeys(request)
	if (!isNonEmpty(stated)) {
		return fail("MalformedDescription", label, "an index request with a key")
	}
	const held = (column: IndexColumn): Holds =>
		columnHolds(relation, column) ??
		fail(
			"UnsupportedOperation",
			label,
			`a key column of ${request.relation}; ${keyTermText(column)} is none, and expression keys are the workload compiler's`
		)
	for (const key of stated) {
		if (key.column.kind !== "computed") {
			held(readColumn(key.column))
		}
	}
	const { blocks, roles } =
		request.role === "lawMaintenance" ? lawStated(request.keys) : accessStated(request, stated)
	const keys = extendNonEmpty(blocks[0], blocks.slice(1).flat())
	const columns: Columns = {
		holds: (column) =>
			column.kind === "suffix" || column.kind === "computed" ? "many" : held(column)
	}
	return {
		request,
		relation,
		keys,
		blocks,
		roles,
		columns,
		placements: placementsOf(request, keys, blocks, roles, columns, label),
		label
	}
}

/**
 * A request as coverage reads it (see engine.ts `planIndexes`): as it states itself on its relation's table (Stated), its
 * placements those an index serving it holds, and the keys an index of its own leaves out of its entry, each a
 * key its reads apply as a filter beside the index (`fittingKeys`), a B-tree's that overfill it and a GiST
 * index's of a type no GiST class serves among them, none where every key fits: an index holding the rest serves it too.
 */
export interface Covered extends Stated {
	readonly filtered: ReadonlyArray<IndexKey>
}

/**
 * A stated request as coverage reads it (Covered): its entry's keys judged by its own index's access method; a lookup of
 * a stored derived relation's table by equalities of one column no B-tree entry holds, or of any table by the equality of
 * one computed key alone (requests.ts ComputedKey), whose value no bound sizes, reads a hash index on it, its entry the
 * value's 4-byte hash code, a computed key beside other equalities a filter beside the B-tree over them, the binder
 * asking no computed key no index holds (sql/requests.ts holdsEquality), of a type no hash class serves that no bound
 * sizes, a bit string's of a set's union among them, which `computedKeyType` sizes none of, nor two such keys of one
 * read (requests.ts boundComputedKeys); and the binding states a lookup of several such columns as one equality of
 * their row (AccessUse `row equality`), which a hash index over the row serves, so no lookup of several reaches here:
 * one is an internal compiler error. The one derivation of what serves a request, planning's and resolution's
 * (`resolverOf`).
 */
export const coveredOf = (stated: Stated): Covered => {
	const { request, relation, keys, roles, placements, label } = stated
	const entry = fittingKeys(methodOf(placements.own), relation, keys, (_, at) =>
		defined(roles[at], "a role per key")
	)
	if (
		!entry.ok &&
		entry.error.kind === "unboundedText" &&
		roles.every((role) => role === "equality") &&
		(relation.stored || (keys.length === 1 && keys[0].column.kind === "computed"))
	) {
		return isNonEmpty(keys.slice(1))
			? defect(
					`${label}: a lookup of the stored relation ${request.relation} binding ${keys.map((k) => keyTermText(k.column)).join(", ")}, each of no byte bound, by an equality of each, which the binding states as one equality of their row (sql/bind.ts HashRow, AccessUse "row equality")`
				)
			: { ...stated, placements: hashPlacements(keys), filtered: [] }
	}
	return {
		...stated,
		filtered: entry.ok ? keys.filter((_, at) => !entry.value.includes(at)) : []
	}
}

/** The access method of the index a planned request creates. */
export const ownMethod = (planned: Covered): IndexMethod => methodOf(planned.placements.own)

/** Whether an index's relation, access method and keys serve a request (see engine.ts `planIndexes`): it holds one of the
 * request's placements, as an index of that placement's method, or one of them without the keys the request's entry
 * leaves out as filters (`leavingOut`); its rows are the request's (`indexRowsOf`), a partial index's those of its own
 * predicate alone, an index of every row a request of none; and the request binds by equality each column the index
 * holds no NULL entry of (KeyedIndex `skipsNull`). */
export const serves = (index: KeyedIndex, planned: Covered): boolean =>
	index.relation === planned.request.relation &&
	sameRows(index.rows, indexRowsOf(planned.request)) &&
	index.skipsNull.every((c) =>
		planned.keys.some((k, at) => planned.roles[at] === "equality" && sameColumn(k.column, c))
	) &&
	[planned.placements.own, ...planned.placements.others].some((p) => {
		const holds = (at: IndexPlacement): boolean =>
			methodOf(at) === index.method && placed(index, at, planned.columns)
		const fitting = isNonEmpty(planned.filtered) ? leavingOut(p, planned.filtered) : undefined
		return holds(p) || (fitting !== undefined && holds(fitting))
	})

/** `keys` but each of `left`. */
export const without = (
	keys: ReadonlyArray<IndexKey>,
	left: ReadonlyArray<IndexKey>
): ReadonlyArray<IndexKey> => keys.filter((k) => !left.some((l) => sameKey(k, l)))

/**
 * A placement without the keys `left`, those a request's entry leaves out as filters (Covered `filtered`): an index that
 * holds the rest serves the request, its reads applying the filters beside it; none where no key would place it. A
 * unique index's placement leaves nothing out, since fewer keys to hold its every key among admit no unique index more,
 * and an order's keys stay directed (BlocksPlacement `directed`): the entry leaves an order key out only with every key
 * after it (schema/representability.ts lookupEntry), so the index keeps the order of those before it, and one it leaves
 * out is a key of no index, whose direction `together` compares with none.
 */
export const leavingOut = (
	p: IndexPlacement,
	left: ReadonlyArray<IndexKey>
): IndexPlacement | undefined => {
	switch (p.kind) {
		case "blocks": {
			const blocks = p.blocks.flatMap((block): ReadonlyArray<Block> => {
				const kept = without(block, left)
				return isNonEmpty(kept) ? [kept] : []
			})
			return isNonEmpty(blocks) ? { ...p, blocks } : undefined
		}
		case "placed": {
			const lead = without(p.lead, left)
			const bound = without(p.bound, left)
			return isNonEmpty(lead) && isNonEmpty(bound) ? { ...p, lead, bound } : undefined
		}
		case "keyed":
			return p
	}
}

/** The plan's fixed orders compare structurally: strings by code unit; lists elementwise, the longer first on a common
 * prefix (core/order.ts listOrder); a key's default operator class after any named one. */
const opclassOrder: Comparator<IndexOpclass> = (a, b) =>
	a.kind === "default"
		? b.kind === "default"
			? 0
			: 1
		: b.kind === "default"
			? -1
			: compareStrings(`${a.schema}.${vectorCosineOpclass}`, `${b.schema}.${vectorCosineOpclass}`)

export const keyOrder: Comparator<IndexKey> = combineAll([
	mapInput(compareStrings, (k: IndexKey) => keyTermText(k.column)),
	mapInput(compareStrings, (k: IndexKey) => k.dir),
	mapInput(opclassOrder, (k: IndexKey) => k.opclass)
])

/**
 * The one order of a planned index set (IndexSet `indexes`), by what each index is: its relation, then its keys with
 * their directions, the fewest first, then in key order (listOrder), then its name, which its content mints and no two
 * indexes of a relation share. Planning orders its set by it (engine.ts `planIndexes`), the snapshot records the set in
 * it (deploy/snapshot/build.ts), and a request's landing breaks its last ties by it (`hostOrder`), so neither the order
 * the plan created its indexes in nor the order its requests arrived in reaches the set, its snapshot or a landing.
 */
export const indexOrder: Comparator<InstalledIndex> = combineAll([
	mapInput(compareStrings, (c: InstalledIndex) => c.relation),
	mapInput(compareNumbers, (c: InstalledIndex) => c.keys.length),
	mapInput(listOrder(keyOrder), (c: InstalledIndex) => c.keys),
	mapInput(compareStrings, (c: InstalledIndex) => c.ref.name.name)
])

/** The serving indexes a request lands on first (see engine.ts `planIndexes`): a key or enforcement index before a created one, so
 * a request a key serves adds nothing; then one of the request's own access method before one standing in for it; then
 * its relation's primary key before another key; then, where the columns the request's read reads are given (`needs`),
 * one holding every one of them (sql/index-ref.ts onlyIndex) before one that does not, since a read through it is an
 * index-only scan, which fetches no heap row, where a read through the other fetches the heap row of every entry it
 * reads; then, of created indexes as of keys, by what the index is (`indexOrder`), never by the order the plan created
 * it in nor the order its statement stands in. So a request lands alike in every installation that holds the same
 * indexes, whatever order the plan created them in, and a read on the cheaper of two indexes that serve it alike, never
 * on the one the set's order puts first. */
const hostOrder = (entry: Covered, needs: ReadNeeds): Comparator<InstalledIndex> =>
	combineAll([
		mapInput(compareBooleans, (c: InstalledIndex) => c.standing.kind === "created"),
		mapInput(compareBooleans, (c: InstalledIndex) => c.method !== ownMethod(entry)),
		mapInput(compareBooleans, (c: InstalledIndex) => c.standing.kind !== "primary"),
		mapInput(
			compareBooleans,
			(c: InstalledIndex) => needs !== "planning" && !onlyIndex(c.ref, needs)
		),
		indexOrder
	])

/** An index of an IndexSet with its place among the set's indexes. */
interface Hosted {
	readonly index: InstalledIndex
	readonly at: number
}

/**
 * An IndexSet as a request's landing reads it (`hostIn`): the set, and its indexes by their relation, each with its
 * place, in the set's order, built once per set (`indexHosts`), so a request reads its own relation's indexes alone, the
 * only ones that can serve it (`serves`), never every index of the installation; and which of them stand to be landed
 * on (`admits`): every one of the set, or those a migration's data step finds standing where it runs (`admitting`).
 */
export interface IndexHosts {
	readonly set: IndexSet
	readonly byRelation: ReadonlyMap<string, ReadonlyArray<Hosted>>
	readonly admits: (index: InstalledIndex) => boolean
}

/** `set` as a request's landing reads it (IndexHosts), every index of it admitted. */
export const indexHosts = (set: IndexSet): IndexHosts => {
	const byRelation = new Map<string, Array<Hosted>>()
	for (const [at, index] of set.indexes.entries()) {
		byRelation.getOrInsertComputed(index.relation, () => []).push({ index, at })
	}
	return { set, byRelation, admits: () => true }
}

/** `hosts` admitting the indexes `admits` holds alone, of those it admits: a request lands among them as among a set
 * of them alone, without building one (deploy/render/advise.ts StepReading `at`). */
export const admitting = (
	hosts: IndexHosts,
	admits: (index: InstalledIndex) => boolean
): IndexHosts => ({ ...hosts, admits: (index) => hosts.admits(index) && admits(index) })

/** The index of `hosts` a request lands on (see engine.ts `planIndexes`): the first by `hostOrder` of those of its relation that
 * `hosts` admits and that serve it, read with the columns its read reads (`needs`), none given where planning lands it;
 * none where none serves it. */
export const hostIn = (hosts: IndexHosts, entry: Covered, needs: ReadNeeds): Hosted | undefined => {
	const order = hostOrder(entry, needs)
	const [host] = (hosts.byRelation.get(entry.request.relation) ?? [])
		.filter((c) => serves(c.index, entry) && hosts.admits(c.index))
		.toSorted((x, y) => order(x.index, y.index))
	return host
}

/**
 * `request` on the relation it is installed as (analysis/schema.ts CheckedSchema installedAs): an access request's of an
 * alias of one definition on its canonical relation, any other as it was asked. A law's request names the stored
 * relation of the theory it reads, which is installed as itself: the theory holds a stored derived relation by its
 * canonical relation's name alone.
 */
export const installedRequest = (
	request: IndexRequest,
	installedAs: (relation: string) => string
): IndexRequest => {
	if (request.role === "lawMaintenance") {
		return request
	}
	const relation = installedAs(request.relation)
	return relation === request.relation ? request : { ...request, relation }
}

/**
 * Where a request lands among the indexes of a set (IndexSet, read as `hosts` holds it), its relation read as it is
 * installed (`installedAs`, analysis/schema.ts CheckedSchema installedAs), read with the columns its read reads where
 * they are given (`needs`): the index it lands on (`hostIn`), read through
 * the one derivation of what serves a request (`statedOf`, `coveredOf`) on the table the set records of its relation, as
 * planning lands every request it plans; else why no index serves it: its relation one the set holds no index of, a
 * request its table cannot state, or one no index of the table serves. The one landing `servingOf` and `resolverOf`
 * read, the latter planning's and a served compile's under a snapshot (deploy/snapshot/served.ts snapshotResolver)
 * alike; each builds `hosts` once for its set.
 */
const landingIn = (
	hosts: IndexHosts,
	installedAs: (relation: string) => string,
	request: IndexRequest,
	needs: ReadNeeds
): IndexLanding => {
	const asked = installedRequest(request, installedAs)
	const relation = asked.relation
	const unserved = (why: UnservedWhy): UnservedRequest => ({
		kind: "unserved",
		label: requestLabel(asked),
		relation,
		why
	})
	const table = Object.hasOwn(hosts.set.relations, relation)
		? hosts.set.relations[relation]
		: undefined
	if (table === undefined) {
		return unserved({ kind: "unindexed" })
	}
	const covered = catchRefusal(() => coveredOf(statedOf(asked, table, requestLabel(asked))))
	if (!covered.ok) {
		return unserved({ kind: "refused", refusal: covered.error.reason })
	}
	const host = hostIn(hosts, covered.value, needs)
	return host === undefined
		? unserved({ kind: "unheld" })
		: { kind: "served", index: host.index.ref }
}

/**
 * Whether a bitmap read of the search `request`, read with the installed columns `needs`, reads through its landing
 * alone (`landingIn`) among the indexes `hosts` admits of its relation. Its advice names no index (BITMAP_HEAP_SCAN,
 * contrib/pg_plan_advice/README, its section "Scan Advice"), so PostgreSQL's costs choose its bitmap among every bitmap
 * path of the read, ANDed or alone (indxpath.c create_index_paths, choose_bitmap_and), and these are its landing's
 * alone where:
 * - the request's keys are keys of no index of the relation but its landing: a path of the search is one of each index
 *   a condition of it matches at any of its key columns, a B-tree's past its first among them (match_clauses_to_index);
 * - no index of the relation stores every column the read reads (sql/index-ref.ts onlyIndex): its full scan is then a
 *   path of the read (check_index_only, build_index_paths `index_only_scan`), a bitmap's too where it is unordered
 *   (get_index_paths);
 * - no index of the relation is partial: its full scan is a path wherever the read's conditions imply its predicate
 *   (`useful_predicate`), which predtest.c proves and coverage models none of.
 * Else the read is whole (sql/plan.ts resolvePlan).
 */
const pinnedIn = (
	hosts: IndexHosts,
	installedAs: (relation: string) => string,
	request: IndexRequest,
	needs: ReadonlyArray<string>
): boolean => {
	const standing = (hosts.byRelation.get(installedAs(request.relation)) ?? [])
		.map((c) => c.index)
		.filter(hosts.admits)
	const keyed = standing.filter((index) =>
		index.keys.some((k) => requestColumns(request).some((c) => sameColumn(c, k.column)))
	)
	return (
		keyed.length === 1 &&
		standing.every(
			(index) =>
				index.rows.kind === "every" && index.skipsNull.length === 0 && !onlyIndex(index.ref, needs)
		)
	)
}

/**
 * The index of `hosts` each request lands on (`landingIn`), by the request alone, none where no index it admits serves it:
 * what a migration's data step reads through, its requests planned no index (sql/bind.ts BoundReads `whole`), each read
 * at a constant sought where an index serves it and read whole beside its filter where none does, which its binding asks
 * before it knows the columns the read reads.
 */
export const servingOf =
	(hosts: IndexHosts, installedAs: (relation: string) => string): IndexServing =>
	(request) => {
		const landing = landingIn(hosts, installedAs, request, "planning")
		return landing.kind === "served" ? landing.index : undefined
	}

/**
 * The resolver of `hosts` (IndexHosts): where each request lands (`landingIn`), read with the columns its read reads
 * where they are given, as `servingOf` finds it where none are, on none where no index `hosts` admits serves it, never an
 * index guessed; and whether a bitmap read is pinned to its landing (`pinnedIn`).
 */
export const resolverOf = (
	hosts: IndexHosts,
	installedAs: (relation: string) => string
): IndexResolver => ({
	index: (request, needs) => landingIn(hosts, installedAs, request, needs),
	pinned: (request, needs) => pinnedIn(hosts, installedAs, request, needs)
})

/** A key's identity in a chain's sets: its column's text and its class. */
export const keyIdentity = (k: IndexKey): string =>
	`${keyTermText(k.column)}\u0000${indexOpclassText(k.opclass) ?? ""}`
