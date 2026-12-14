/** What the properties of indexes.test.ts read: its spaces, models and helpers. */

import { assert, defined, nonEmpty } from "@bjornpagen/testing/assert"
import {
	array,
	boolean,
	constant,
	element,
	type Gen,
	int,
	map,
	shuffled,
	weighted,
	steeredAt,
	type Steered
} from "@bjornpagen/testing/gen"
import { matching } from "@bjornpagen/testing/pattern"
import { regex } from "arkregex"
import { Array as Arr, Equivalence, Option, Order } from "effect"
import type { CompileReasonTag } from "#compiler/core/errors.ts"
import { once } from "#compiler/core/lazy.ts"
import { defaultOpclass } from "#compiler/core/opclass.ts"
import { type Direction, directions } from "#compiler/core/order.ts"
import type { LawIndexKey, LawKeyBlock, NativeColumn, TheoryTable } from "#compiler/ir/law.ts"
import { type IndexRequest } from "#compiler/ir/products.ts"
import type { PlannedIndex } from "#compiler/physical/indexes/engine.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { indexMaxKeys } from "#compiler/schema/representability.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { wholeViewAlias } from "#compiler/sql/naming.ts"
import type { ReadPlan } from "#compiler/sql/plan.ts"
import { keysInOrder } from "#compiler/sql/requests.ts"
import {
	type AccessIndexRequest,
	type AccessUse,
	type IndexKey,
	keyTermText
} from "#compiler/sql/requests.ts"
import { everyRow } from "#compiler/sql/requests.ts"
import { accessKeys } from "#test/support/access-keys.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { contained, f, key, on, relation, type SchemaDesc } from "#test/support/fixtures/ir/desc.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { lawNamesOf, wild } from "#test/support/kernel/naming.ts"
import { owning } from "#test/support/policy.ts"
import { requesting } from "#test/support/unit/physical/fixtures.ts"

/** Event: a plain table under its primary key, with a vector column an HNSW request keys, its boolean live before its
 * uuids and bigints in its heading, so only the GiST order puts a column of few values last
 * (physical/indexes/engine.ts withinBlock). Booking: a range key, so a GiST index whose leading room column btree_gist
 * serves by equality. Deposit: the reverse lookup of its reference to Line on line, which its primary key (account,
 * line) cannot serve. Ledger: a key of two columns, (account, entry), and two columns besides, which a superkey seek
 * orders by. */
const Indexed: SchemaDesc = {
	name: "Indexed",
	relations: [
		relation(
			"Event",
			{
				id: f.id,
				live: f.boolean,
				tenant: f.id,
				account: f.id,
				created: f.bigint,
				unrelated: f.bigint,
				body: f.wildcard,
				embedding: { kind: "vector", dimensions: 3 }
			},
			["id"]
		),
		relation("Booking", { room: f.id, during: f.range(f.integer, undefined), id: f.id }, [
			"room",
			"during"
		]),
		relation("Line", { id: f.id }, ["id"]),
		relation("Deposit", { line: f.id, account: f.id }, ["account", "line"]),
		relation("Ledger", { account: f.id, entry: f.bigint, amount: f.bigint, posted: f.bigint }, [
			"account",
			"entry"
		])
	],
	statements: [contained(on("Deposit", ["line"]), on("Line", ["id"]))],
	bases: []
}

/** The columns a drawn B-tree request keys, per relation, each under its type's default operator class: a B-tree
 * request names no other. */
const columns: Readonly<Record<string, Arr.NonEmptyReadonlyArray<string>>> = {
	Event: ["tenant", "account", "created", "unrelated", "id"],
	Booking: ["room", "id"],
	Deposit: ["line", "account"]
}

const relations = ["Event", "Booking", "Deposit"] as const

const accessUses = [
	"key lookup",
	"equality lookup",
	"join key",
	"membership lookup",
	"write target",
	"range",
	"prefix search",
	"take seek",
	"page seek"
] as const satisfies ReadonlyArray<AccessUse>

/** The uses that look every key of a request up by equality, which a unique index of either method all of whose keys
 * they bind serves (physical/indexes/coverage.ts equalityPlacements): a key's B-tree, or a range key's GiST index. */
export const lookupUses: Arr.NonEmptyReadonlyArray<AccessUse> = [
	"key lookup",
	"equality lookup",
	"join key",
	"write target"
]

interface RequestSketch {
	readonly relation: (typeof relations)[number]
	readonly keys: ReadonlyArray<{ readonly column: string; readonly desc: boolean }>
	readonly law: boolean
	readonly use: AccessUse
	/** An HNSW request on Event's vector column instead, at 0, under the default class or the cosine class. */
	readonly vector: number
	readonly cosine: boolean
}

const requestGen: Gen<RequestSketch> = (source) => {
	const relation = source.draw(element(relations))
	const columnGen = element(defined(columns[relation]))
	return {
		relation,
		keys: source.draw(
			array((source) => ({ column: source.draw(columnGen), desc: source.draw(boolean) }), {
				min: 1,
				max: 3
			})
		),
		law: source.draw(boolean),
		use: source.draw(element(accessUses)),
		vector: source.draw(int(0, 3)),
		cosine: source.draw(boolean)
	}
}

/**
 * A law request's key column: the field's handle as Indexed's theory resolves it, which a law names its columns by
 * (ir/law.ts NativeColumn), resolved where a test first reads one.
 */
const theoryRelations = once(() => lawNamesOf(Indexed).model.theory.relations)

/** A relation of Indexed's theory by its handle, whose name a law request names it by (ir/law.ts LawIndexRequest). */
const theoryRelation = (relation: string): TheoryTable => {
	const r = defined(theoryRelations()[relation], relation)
	return r.kind === "closed"
		? assert.fail(`${relation} is a closed relation, which no law's index serves`)
		: r
}

const fieldColumn = (relation: string, field: string): NativeColumn => ({
	kind: "field",
	field: Option.getOrThrowWith(
		Arr.findFirst(theoryRelation(relation).fields, (f) => f.name === field),
		() => new Error(`${relation}.${field} is no field of Indexed's theory`)
	)
})

/**
 * How many of a request's keys, from the first, a path of its use binds by equality (AccessPath `fixed`): a lookup's,
 * a key lookup's, a join key's and a write target's every key, a range's and a prefix search's every key but its last,
 * and none of a seek's, which states no prefix here, nor of an approximate retrieval's, a range predicate's, a network
 * containment's or a predicate scan's.
 */
const fixedOf = (use: AccessUse, keys: number): number => {
	switch (use) {
		case "key lookup":
		case "equality lookup":
		case "join key":
		case "membership lookup":
		case "write target":
		case "row equality":
			return keys
		case "range":
		case "prefix search":
			return keys - 1
		case "take seek":
		case "page seek":
		case "range predicate":
		case "approximate vector retrieval":
		case "text search":
		case "pattern match":
		case "network containment":
		case "predicate scan":
			return 0
	}
}

/** The keys of a drawn request, which draws one at least. */
const nonEmptyKeys = <K>(keys: ReadonlyArray<K>): Arr.NonEmptyReadonlyArray<K> => {
	const [first, ...rest] = keys
	return first === undefined ? assert.fail("a drawn request has a key") : [first, ...rest]
}

/**
 * A law request's keys as the blocks it binds by equality (ir/law.ts LawIndexKeys `fixed`): one block of every key where
 * `split` cuts none of them, else the keys before the cut and those from it, as a unit-local law's read states its
 * unit's key first (physical/ddl/rules.ts routineRequests).
 */
const blocksOf = <K>(
	keys: Arr.NonEmptyReadonlyArray<K>,
	split: number
): Arr.NonEmptyReadonlyArray<Arr.NonEmptyReadonlyArray<K>> => {
	const [first] = keys
	const before = keys.slice(1, split)
	const [cut, ...after] = keys.slice(split)
	return split < 1 || cut === undefined
		? [keys]
		: [
				[first, ...before],
				[cut, ...after]
			]
}

const requestOf = (s: RequestSketch, i: number, split: number): IndexRequest => {
	if (s.vector === 0 && !s.law) {
		return {
			relation: "Event",
			keys: accessKeys(
				[
					{
						column: { kind: "field" as const, field: "embedding" },
						dir: "asc",
						opclass: s.cosine ? { kind: "vectorCosine", schema: "vector_ext" } : defaultOpclass
					}
				],
				0
			),
			method: "hnsw",
			role: "access",
			rows: everyRow,
			use: "approximate vector retrieval"
		}
	}
	const rel = s.relation
	const seen = new Set<string>()
	const keys = Arr.flatMap(s.keys, (k) => {
		const column = k.column
		if (seen.has(column)) {
			return []
		}
		seen.add(column)
		return [
			{
				column: { kind: "field" as const, field: column },
				dir: k.desc ? ("desc" as const) : ("asc" as const),
				opclass: defaultOpclass
			}
		]
	})
	return s.law
		? {
				relation: theoryRelation(rel).name,
				keys: {
					kind: "equality",
					fixed: blocksOf(
						nonEmptyKeys(
							Arr.map(keys, (k) => ({
								column: fieldColumn(rel, k.column.field),
								dir: "asc" as const,
								opclass: k.opclass
							}))
						),
						split
					)
				},
				method: "btree",
				role: "lawMaintenance",
				use: "reverse reference",
				justification: { kind: "law", law: wild.lawId(`l${i}`) }
			}
		: {
				relation: rel,
				keys: accessKeys(keys, fixedOf(s.use, keys.length)),
				method: "btree",
				role: "access",
				rows: everyRow,
				use: s.use
			}
}

/** Event's columns a B-tree or GiST request keys by equality, none of them text or a vector. */
const eventColumns: Arr.NonEmptyReadonlyArray<string> = [
	"tenant",
	"account",
	"created",
	"unrelated",
	"id"
]

/** Event's columns no installed index leads with (its primary key leads with id), so a request on them creates one. */
const unindexedColumns: Arr.NonEmptyReadonlyArray<string> = [
	"tenant",
	"account",
	"created",
	"unrelated"
]

/**
 * What each of Event's columns a GiST request keys holds, stated here from their types and never read from the engine:
 * live, a boolean, holds two values; the uuids and the bigints, many.
 */
export const valueClass: Readonly<Record<string, "few" | "many">> = {
	tenant: "many",
	account: "many",
	created: "many",
	unrelated: "many",
	live: "few"
}

/** Event's columns a GiST request over columns of few and many values keys. */
const gistColumns: Arr.NonEmptyReadonlyArray<string> = [...unindexedColumns, "live"]

/**
 * A request planted alone, in place of the drawn ones: one the engine cannot create (a B-tree key over a text column,
 * whose entry no limit bounds, after drawn columns; more keys than INDEX_MAX_KEYS; an expression key, a name no column
 * holds), each refused as a key is; or two requests on one drawn column list by two access methods, which it installs
 * as two indexes of two names.
 */
type Planted =
	| { readonly kind: "none" }
	| { readonly kind: "an unrepresentable entry"; readonly before: ReadonlyArray<string> }
	| { readonly kind: "too many keys"; readonly keys: ReadonlyArray<string> }
	| { readonly kind: "an expression key"; readonly expr: string }
	| {
			readonly kind: "a B-tree and a GiST index on one column list"
			readonly columns: ReadonlyArray<string>
	  }
	| {
			readonly kind: "a GiST index on columns of few and many values"
			readonly columns: ReadonlyArray<string>
	  }

type Broken = Extract<
	Planted["kind"],
	"an unrepresentable entry" | "too many keys" | "an expression key"
>

const plantedGen: Gen<Planted> = weighted<Planted>([
	[3, constant({ kind: "none" })],
	[
		1,
		map(shuffled(eventColumns, { min: 0, max: 2 }), (before) => ({
			kind: "an unrepresentable entry",
			before
		}))
	],
	[
		1,
		map(
			array(element(eventColumns), {
				min: indexMaxKeys + 1,
				max: indexMaxKeys + 4
			}),
			(keys) => ({ kind: "too many keys", keys })
		)
	],
	[1, map(matching(regex("^e[0-9]{1,3}$")), (expr) => ({ kind: "an expression key", expr }))],
	[
		1,
		map(shuffled(unindexedColumns, { min: 1, max: unindexedColumns.length }), (columns) => ({
			kind: "a B-tree and a GiST index on one column list",
			columns
		}))
	],
	[
		1,
		map(shuffled(gistColumns, { min: 2, max: gistColumns.length }), (columns) => ({
			kind: "a GiST index on columns of few and many values",
			columns
		}))
	]
])

const access = (keys: ReadonlyArray<string>, method: "btree" | "gist"): IndexRequest => ({
	relation: "Event",
	keys: accessKeys(
		Arr.map(keys, (field) => ({
			column: { kind: "field" as const, field },
			dir: "asc" as const,
			opclass: defaultOpclass
		})),
		0
	),
	method,
	role: "access",
	rows: everyRow,
	use: "page seek"
})

export const plantedRequests = (planted: Planted): ReadonlyArray<IndexRequest> => {
	switch (planted.kind) {
		case "none":
			return []
		case "an unrepresentable entry":
			return [access([...planted.before, "body"], "btree")]
		case "too many keys":
			return [access(planted.keys, "btree")]
		case "an expression key":
			return [access([planted.expr], "btree")]
		case "a B-tree and a GiST index on one column list":
			return [access(planted.columns, "btree"), access(planted.columns, "gist")]
		case "a GiST index on columns of few and many values":
			return [access(planted.columns, "gist")]
	}
}

export const expectedRefusal: Readonly<Record<Broken, CompileReasonTag>> = {
	"an unrepresentable entry": "UnrepresentableKey",
	"too many keys": "UnrepresentableKey",
	"an expression key": "UnsupportedOperation"
}

/** Whether two lists of key columns hold one set of columns, whatever their order: an index holds a block of columns in
 * its relation's heading order, whichever order a request states them in (physical/indexes/engine.ts withinBlock). */
export const sameColumns = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean =>
	Arr.makeEquivalence(Equivalence.String)(Arr.sort(a, Order.String), Arr.sort(b, Order.String))

/** A planned index key's field, or its law column's identifier. */
export const keyField = (k: PlannedIndex["keys"][number]): string => keyTermText(k.column)

/** A law request's key's text: its field's name, its law column's identifier, or its computed key's text, parenthesized. */
const lawKeyText = (k: LawIndexKey): string =>
	k.column.kind === "field"
		? k.column.field.name
		: k.column.kind === "computed"
			? `(${k.column.text})`
			: k.column.kind === "suffix"
				? `suffix(${k.column.of.field.name})`
				: k.column.column

/**
 * The columns a request binds by equality, by their key texts: an access request's first `fixed` keys, a law's
 * request's blocks' in order (ir/law.ts LawIndexKeys `fixed`), never a range's column or a suffix key it ranges past
 * them.
 */
export const boundColumns = (r: IndexRequest): ReadonlyArray<string> =>
	r.role === "lawMaintenance"
		? Arr.map(r.keys.fixed.flat(), lawKeyText)
		: Arr.map(r.keys.equality, (k) => keyTermText(k.column))

export const install = (requests: ReadonlyArray<IndexRequest>) => {
	const owned = owning(Indexed)
	return fixtureInstallation(owned, {
		...installOptions(owned, testKey, "pinned"),
		extensions: [requesting(requests)]
	})
}

export type IndexFeature =
	| "served by an installed index"
	| "served by a created index"
	| "a created index serving several requests"
	| "a GiST key serving a B-tree probe"
	| "a range key's GiST index serving a lookup of its every key"
	| "a membership lookup, served by a B-tree alone"
	| "an ordered request"
	| "a range request"
	| `${Broken} refused`
	| "a B-tree and a GiST index on one column list installed"
	| "two indexes on one column list"
	| "a GiST index on a column of few values stated before columns of many values installed"
	| "a law request of two blocks"
	| "a law request's blocks in another order than an index of its columns"

interface EngineSketch {
	readonly requests: ReadonlyArray<RequestSketch>
	readonly arrival: ReadonlyArray<number>
	readonly planted: Planted
	/** Where each request's keys are cut into two blocks, a law request's (`blocksOf`), by its position. */
	readonly splits: ReadonlyArray<number>
}

/** Drawn requests over the schema, in a drawn arrival order, beside a request planted to be refused or none. */
export const engineGen: Gen<EngineSketch> = (source) => ({
	requests: source.draw(array(requestGen, { min: 0, max: 6 })),
	arrival: source.draw(array(int(0, 2 ** 31 - 1), { min: 6, max: 6 })),
	planted: source.draw(plantedGen),
	splits: source.draw(array(int(0, 2), { min: 6, max: 6 }))
})

/** A sketch's requests, each law request's keys cut where its position's split cuts them. */
export const requestsOf = (sketch: EngineSketch): ReadonlyArray<IndexRequest> =>
	Arr.map(sketch.requests, (s, i) => requestOf(s, i, sketch.splits[i] ?? 0))

/**
 * An HNSW request on Event's vector column under the default class and another under the cosine class, among up to four
 * drawn requests: one column list no single index serves, so two indexes on it.
 */
const twoClassesGen: Gen<EngineSketch> = (source) => {
	const drawn = source.draw(engineGen)
	const hnsw = (cosine: boolean): RequestSketch => ({
		...source.draw(requestGen),
		vector: 0,
		law: false,
		cosine
	})
	return {
		...drawn,
		requests: [...Arr.take(drawn.requests, 4), hnsw(false), hnsw(true)],
		planted: { kind: "none" }
	}
}

/**
 * An equality lookup on Event's (tenant, account), whose index holds them in the heading's order, and a law's probe of
 * (account, tenant) whose blocks state account first, among up to four drawn requests: the probe's index leads with
 * account, so the lookup's index, which holds its columns as one block, serves it in no order its blocks take.
 */
const reversedBlocksGen: Gen<EngineSketch> = (source) => {
	const drawn = source.draw(engineGen)
	const kept = Arr.take(drawn.requests, 4)
	const on = (law: boolean, columns: readonly [string, string]): RequestSketch => ({
		relation: "Event",
		keys: Arr.map(columns, (column) => ({ column, desc: false })),
		law,
		use: "equality lookup",
		vector: 1,
		cosine: false
	})
	return {
		...drawn,
		requests: [...kept, on(false, ["tenant", "account"]), on(true, ["account", "tenant"])],
		planted: { kind: "none" },
		splits: [...Arr.take(drawn.splits, kept.length), 0, 1]
	}
}

/** The drawn engines, aimed at two indexes on one column list and at a law's blocks no index of its columns holds in order. */
/**
 * A membership lookup of Booking's room, among up to four drawn requests: the column Booking's range key's GiST index
 * leads, which serves an equality lookup of it by btree_gist and no membership (amsearcharray false).
 */
const membershipGen: Gen<EngineSketch> = (source) => {
	const drawn = source.draw(engineGen)
	const kept = Arr.take(drawn.requests, 4)
	return {
		...drawn,
		requests: [
			...kept,
			{
				relation: "Booking",
				keys: [{ column: "room", desc: false }],
				law: false,
				use: "membership lookup",
				vector: 1,
				cosine: false
			}
		],
		planted: { kind: "none" },
		splits: [...Arr.take(drawn.splits, kept.length), 0]
	}
}

/**
 * A lookup of Booking's range key, its room and its range during in a drawn order and its id or not, by a drawn use that
 * looks them up by equality, among up to four drawn requests: the key's GiST index, during WITHOUT OVERLAPS, finds at
 * most one row at them and serves the lookup, where no GiST index led by a range column places a B-tree request
 * (physical/indexes/coverage.ts gistLed), so the lookup is an insert's probe of its fact at its key.
 */
const rangeKeyLookupGen: Gen<EngineSketch> = (source) => {
	const drawn = source.draw(engineGen)
	const kept = Arr.take(drawn.requests, 4)
	const key = source.draw(shuffled(["room", "during"], { min: 2, max: 2 }))
	return {
		...drawn,
		requests: [
			...kept,
			{
				relation: "Booking",
				keys: Arr.map([...key, ...(source.draw(boolean) ? ["id"] : [])], (column) => ({
					column,
					desc: false
				})),
				law: false,
				use: source.draw(element(lookupUses)),
				vector: 1,
				cosine: false
			}
		],
		planted: { kind: "none" },
		splits: [...Arr.take(drawn.splits, kept.length), 0]
	}
}

export const engineSpace: Steered<EngineSketch, IndexFeature> = steeredAt(engineGen, {
	"two indexes on one column list": twoClassesGen,
	"a law request's blocks in another order than an index of its columns": reversedBlocksGen,
	"a membership lookup, served by a B-tree alone": membershipGen,
	"a range key's GiST index serving a lookup of its every key": rangeKeyLookupGen
})

/**
 * The columns of each block of a request's keys it binds by equality, in order, by their key texts: a law request's
 * blocks before any key it ranges (ir/law.ts LawIndexKeys `fixed`); an access request's leading `fixed` keys as one
 * block.
 */
export const boundBlocks = (r: IndexRequest): ReadonlyArray<ReadonlyArray<string>> =>
	r.role === "lawMaintenance"
		? Arr.map(r.keys.fixed, (block) => Arr.map(block, lawKeyText))
		: [Arr.map(r.keys.equality, (k) => keyTermText(k.column))]

/** Whether an index's keys lead with each block's columns in turn, each block's in any order among themselves. */
export const leadsWithBlocks = (
	keys: ReadonlyArray<string>,
	blocks: ReadonlyArray<ReadonlyArray<string>>
): boolean =>
	Arr.reduce(blocks, { at: 0, leads: true }, ({ at, leads }, block) => ({
		at: at + block.length,
		leads: leads && sameColumns(keys.slice(at, at + block.length), block)
	})).leads

/** The columns a shelf's second key field is drawn from (`shelfGen`). */
const shelfColumns = ["c", "d", "e", "f", "g", "h", "i", "j"] as const

/**
 * A shelf: Shelf, with two keys of two fields, b then a drawn column of `shelfColumns` each, stated in a drawn order,
 * and an equality lookup on b, which each key's index serves. Its primary key is id, or, where `primary`, the key of the
 * greater column, the other its one key besides.
 */
interface Shelf {
	readonly seconds: readonly [string, string]
	readonly flipped: boolean
	readonly primary: boolean
}

export const shelfGen: Gen<Shelf> = (source) => {
	const [first, second] = source.draw(shuffled(shelfColumns, { min: 2, max: 2 }))
	return {
		seconds: [defined(first, "a drawn column"), defined(second, "a drawn column")],
		flipped: source.draw(boolean),
		primary: source.draw(boolean)
	}
}

/** The shelf's key of the lesser and of the greater drawn column. */
export const shelfColumnsOf = (
	shelf: Shelf
): { readonly lesser: string; readonly greater: string } => {
	const [first, second] = shelf.seconds
	return first < second ? { lesser: first, greater: second } : { lesser: second, greater: first }
}

/** The shelf's equality lookup on b. */
export const shelfLookup: IndexRequest = {
	relation: "Shelf",
	keys: accessKeys(
		[{ column: { kind: "field" as const, field: "b" }, dir: "asc", opclass: defaultOpclass }],
		1
	),
	method: "btree",
	role: "access",
	rows: everyRow,
	use: "equality lookup"
}

/** The shelf's installation, its keys stated in the order drawn, with its lookup requested. */
export const installShelf = (shelf: Shelf) => {
	const { greater } = shelfColumnsOf(shelf)
	const keys = Arr.map(
		Arr.filter(shelf.seconds, (second) => !shelf.primary || second !== greater),
		(second) => key(on("Shelf", ["b", second]))
	)
	const owned = owning({
		name: "Shelved",
		relations: [
			relation(
				"Shelf",
				{
					id: f.id,
					b: f.id,
					c: f.id,
					d: f.id,
					e: f.id,
					f: f.id,
					g: f.id,
					h: f.id,
					i: f.id,
					j: f.id
				},
				shelf.primary ? ["b", greater] : ["id"]
			)
		],
		statements: shelf.flipped ? Arr.reverse(keys) : keys,
		bases: []
	})
	return fixtureInstallation(owned, {
		...installOptions(owned, testKey, "pinned"),
		extensions: [requesting([shelfLookup])]
	})
}

/** Rack's columns a rack's reads seek and look up by (`rackGen`), every field of it but its key id, in its heading's
 * order, which is their names' order. */
const rackColumns = ["c", "d", "e", "f", "g", "h"] as const

/**
 * A rack: Rack, keyed by id, read by two take seeks over the two columns of `pair`, the first ordering by `pair[0]`
 * then `pair[1]`, the second by `pair[1]` then `pair[0]`, each column in its direction of `dirs` in both, and by an
 * equality lookup on the two; the three arriving in the order of their places in `arrival`. The plan holds the two seeks
 * equal, each its one block, a set of the same keys (physical/indexes/engine.ts `canonical`), so the order they arrive
 * in is the order the walk creates their indexes in: `pair` and its reverse, no one index reading both orders, each of
 * which serves the lookup alike.
 */
interface Rack {
	readonly pair: readonly [string, string]
	readonly dirs: readonly [Direction, Direction]
	readonly arrival: ReadonlyArray<number>
}

export const rackGen: Gen<Rack> = (source) => {
	const [x, y] = source.draw(shuffled(rackColumns, { min: 2, max: 2 }))
	return {
		pair: [defined(x, "a seek's column"), defined(y, "a seek's column")],
		dirs: [source.draw(element(directions)), source.draw(element(directions))],
		arrival: source.draw(shuffled([0, 1, 2], { min: 3, max: 3 }))
	}
}

/** A key of Rack's `field` in direction `dir`, under its default operator class. */
const rackKey = (field: string, dir: Direction) => ({
	column: { kind: "field" as const, field },
	dir,
	opclass: defaultOpclass
})

/** A rack's reads: its two seeks, then its lookup. */
export const rackReads = (
	rack: Rack
): {
	readonly seeks: readonly [IndexRequest, IndexRequest]
	readonly lookup: IndexRequest
} => {
	const [x, y] = rack.pair
	const [xDir, yDir] = rack.dirs
	const seek = (keys: Arr.NonEmptyReadonlyArray<IndexKey>): IndexRequest => ({
		relation: "Rack",
		keys: { equality: [], ordered: keys },
		method: "btree",
		role: "access",
		rows: everyRow,
		use: "take seek"
	})
	return {
		seeks: [seek([rackKey(x, xDir), rackKey(y, yDir)]), seek([rackKey(y, yDir), rackKey(x, xDir)])],
		lookup: {
			relation: "Rack",
			keys: accessKeys([rackKey(x, "asc"), rackKey(y, "asc")], 2),
			method: "btree",
			role: "access",
			rows: everyRow,
			use: "equality lookup"
		}
	}
}

/** Rack's installation with `requests` requested. */
export const installRack = (requests: ReadonlyArray<IndexRequest>) => {
	const owned = owning({
		name: "Racked",
		relations: [
			relation("Rack", { id: f.id, c: f.id, d: f.id, e: f.id, f: f.id, g: f.id, h: f.id }, ["id"])
		],
		statements: [],
		bases: []
	})
	return fixtureInstallation(owned, {
		...installOptions(owned, testKey, "pinned"),
		extensions: [requesting(requests)]
	})
}

/**
 * A cover: Rack read by two take seeks, of (c, d) and of (c, e), whose orders no one index serves both of, so the plan
 * creates an index for each, and by an equality lookup on c, which the two serve alike, created indexes of its own
 * method, Rack's primary key serving it not; the lookup reading c and `read`, so the one of the two holding every column
 * it reads is the seek's of (c, `read`); the three reads arriving in the order of their places in `arrival`. The set's
 * one order puts (c, d) before (c, e) (physical/indexes/coverage.ts indexOrder), so where the lookup reads e the index
 * holding its columns is the set's second.
 */
export interface Cover {
	readonly read: "d" | "e"
	readonly arrival: readonly [number, number, number]
}

/** The box: each column the lookup reads beside c, by each order of the three reads' arrival. */
const coverBox: ReadonlyArray<Cover> = Arr.flatMap(["d", "e"] as const, (read) =>
	Arr.map(
		[
			[0, 1, 2],
			[0, 2, 1],
			[1, 0, 2],
			[1, 2, 0],
			[2, 0, 1],
			[2, 1, 0]
		] as const,
		(arrival) => ({ read, arrival })
	)
)

export const coverGen: Gen<Cover> = (source) =>
	source.draw(element(nonEmpty(coverBox, "the box holds a cover")))

/** A cover's reads in the order they arrive in, its lookup, and the installed columns the lookup reads. */
export const coverReads = (
	cover: Cover
): {
	readonly arrived: ReadonlyArray<IndexRequest>
	readonly lookup: IndexRequest
	readonly needs: ReadonlyArray<string>
} => {
	const seek = (second: string): IndexRequest => ({
		relation: "Rack",
		keys: accessKeys([rackKey("c", "asc"), rackKey(second, "asc")], 0),
		method: "btree",
		role: "access",
		rows: everyRow,
		use: "take seek"
	})
	const lookup: IndexRequest = {
		relation: "Rack",
		keys: accessKeys([rackKey("c", "asc")], 1),
		method: "btree",
		role: "access",
		rows: everyRow,
		use: "equality lookup"
	}
	const reads = [seek("d"), seek("e"), lookup]
	return {
		arrived: Arr.map(
			Arr.sort(
				Arr.map(reads, (r, i) => ({ r, place: defined(cover.arrival[i], "a read's place") })),
				Order.mapInput(Order.Number, (x: { readonly place: number }) => x.place)
			),
			({ r }) => r
		),
		lookup,
		needs: ["c", cover.read]
	}
}

/** Where a pin's read stands (`Pin`): what of Rack's indexes beside its search's landing is a path of it. */
export type PinFeature =
	| "a search keyed by its own index alone"
	| "a search's column keyed past its first by a second index"
	| "a search the read reads alone, which its index stores"
	| "a partial index on the relation"

/**
 * A pin: a bitmap read of Rack by the one search `search`, an equality lookup of one column, reading the installed
 * columns `needs`, installed beside the reads `beside`; and whether its bitmap is pinned to its search's landing
 * (physical/indexes/coverage.ts pinnedIn), which where it stands (`place`) decides.
 */
export interface Pin {
	readonly place: PinFeature
	readonly search: AccessIndexRequest
	readonly beside: ReadonlyArray<AccessIndexRequest>
	readonly needs: ReadonlyArray<string>
	readonly pinned: boolean
}

/** An equality lookup of Rack's `field`, every row's. */
const rackLookup = (field: string): AccessIndexRequest => ({
	relation: "Rack",
	keys: accessKeys([rackKey(field, "asc")], 1),
	method: "btree",
	role: "access",
	rows: everyRow,
	use: "equality lookup"
})

/** Rack's column `column`, unqualified, as a partial index's predicate states it. */
const rackColumn = (column: string): Expr => ({ kind: "column", table: undefined, column })

/** A take seek of Rack ordering by e then c, which the plan creates an index of (e, c) for: c keyed past its first. */
const eThenC: AccessIndexRequest = {
	relation: "Rack",
	keys: accessKeys([rackKey("e", "asc"), rackKey("c", "asc")], 0),
	method: "btree",
	role: "access",
	rows: everyRow,
	use: "take seek"
}

/** An equality lookup of Rack's e among the rows where c > d alone, which a partial index of e serves. */
const partialLookup: AccessIndexRequest = {
	...rackLookup("e"),
	rows: {
		kind: "partial",
		predicate: {
			expr: {
				kind: "binary",
				op: ">",
				left: rackColumn("c"),
				right: rackColumn("d"),
				schema: undefined
			},
			text: "c > d",
			reads: [
				{ kind: "field", field: "c" },
				{ kind: "field", field: "d" }
			]
		}
	}
}

/** The box: a search of Rack's c in each place. */
const pinBox: Arr.NonEmptyReadonlyArray<Pin> = [
	{
		place: "a search keyed by its own index alone",
		search: rackLookup("c"),
		beside: [rackLookup("d")],
		needs: ["c", "d", "e"],
		pinned: true
	},
	{
		place: "a search's column keyed past its first by a second index",
		search: rackLookup("c"),
		beside: [eThenC],
		needs: ["c", "d", "e"],
		pinned: false
	},
	{
		place: "a search the read reads alone, which its index stores",
		search: rackLookup("c"),
		beside: [],
		needs: ["c"],
		pinned: false
	},
	{
		place: "a partial index on the relation",
		search: rackLookup("c"),
		beside: [partialLookup],
		needs: ["c", "d", "e"],
		pinned: false
	}
]

export const pinGen: Gen<Pin> = (source) => source.draw(element(pinBox))

/**
 * A pin's read as a plan of one level: Rack read through the bitmap of its search, which binds its columns, none at no
 * value: each it binds by equality a uuid, whose `=` is identity (sql/bind.ts bindsAtValue); a search document's
 * match, no key lookup's (IndexSearch `keyed`).
 */
export const pinPlan = (pin: Pin): ReadPlan<AccessIndexRequest> => ({
	levels: [
		{
			kind: "joins",
			name: { kind: "top" },
			parallelism: "parallel",
			problem: {
				kind: "item",
				item: {
					alias: wholeViewAlias({ schema: "app", name: "rack" }),
					scan: {
						kind: "bitmap",
						searches: [
							{
								index: pin.search,
								bound: Arr.map(keysInOrder(pin.search.keys), (k) => keyTermText(k.column)),
								loose: [],
								keyed: false
							}
						],
						needs: pin.needs
					}
				}
			},
			appended: []
		}
	],
	instances: []
})

/**
 * `r` stated with the columns it binds by equality in the reverse order, every other key where it stands: an access
 * request's leading `fixed` keys, each block a law's request binds (ir/law.ts LawIndexKeys `fixed`). The same request,
 * which any index serving the one serves alike (physical/indexes/engine.ts withinBlock).
 */
export const restated = (r: IndexRequest): IndexRequest => {
	if (r.role === "lawMaintenance") {
		const reversed = (block: LawKeyBlock): LawKeyBlock => nonEmptyKeys(Arr.reverse(block))
		return {
			...r,
			keys:
				r.keys.kind === "equality"
					? { kind: "equality", fixed: Arr.map(r.keys.fixed, reversed) }
					: { ...r.keys, fixed: Arr.map(r.keys.fixed, reversed) }
		}
	}
	return { ...r, keys: { equality: Arr.reverse(r.keys.equality), ordered: r.keys.ordered } }
}

/** The relations a superkey seek is drawn on: each one's primary key, and its columns a seek may bind or order by
 * besides. */
const superkeyRelations = {
	Event: { key: ["id"], others: ["tenant", "account", "created", "unrelated"] },
	Ledger: { key: ["account", "entry"], others: ["amount", "posted"] }
} as const satisfies Readonly<
	Record<
		string,
		{
			readonly key: Arr.NonEmptyReadonlyArray<string>
			readonly others: Arr.NonEmptyReadonlyArray<string>
		}
	>
>

/**
 * A superkey seek: a take or page seek on Event, keyed by id, or Ledger, keyed by (account, entry), whose equalities bind
 * every column of the key and drawn others, all in a drawn order, then ordering by one or two of the rest, each in a
 * drawn direction.
 */
interface SuperkeySeek {
	readonly relation: keyof typeof superkeyRelations
	readonly fixed: ReadonlyArray<string>
	readonly ordered: ReadonlyArray<{ readonly column: string; readonly desc: boolean }>
	readonly use: "take seek" | "page seek"
}

export const superkeySeekGen: Gen<SuperkeySeek> = (source) => {
	const relation = source.draw(element(["Event", "Ledger"] as const))
	const { key, others } = superkeyRelations[relation]
	const extra = source.draw(shuffled(others, { min: 0, max: others.length - 1 }))
	const rest = Arr.filter(others, (c) => !extra.includes(c))
	const ordered = source.draw(shuffled(rest, { min: 1, max: Math.min(2, rest.length) }))
	const bound = [...key, ...extra]
	return {
		relation,
		fixed: source.draw(shuffled(bound, { min: bound.length, max: bound.length })),
		ordered: Arr.map(ordered, (column) => ({ column, desc: source.draw(boolean) })),
		use: source.draw(element(["take seek", "page seek"] as const))
	}
}

/** The superkey seek's request: its bound columns by equality, then the columns it orders by (AccessIndexRequest
 * `fixed`). */
export const superkeySeekRequest = (seek: SuperkeySeek): IndexRequest => ({
	relation: seek.relation,
	keys: accessKeys(
		[
			...Arr.map(seek.fixed, (column) => ({
				column: { kind: "field" as const, field: column },
				dir: "asc" as const,
				opclass: defaultOpclass
			})),
			...Arr.map(seek.ordered, ({ column, desc }) => ({
				column: { kind: "field" as const, field: column },
				dir: desc ? ("desc" as const) : ("asc" as const),
				opclass: defaultOpclass
			}))
		],
		seek.fixed.length
	),
	method: "btree",
	role: "access",
	rows: everyRow,
	use: seek.use
})

/** The columns of a superkey seek's relation's key (superkeyRelations). */
export const superkeyOf = (seek: SuperkeySeek): ReadonlyArray<string> =>
	superkeyRelations[seek.relation].key

export type ResolveFeature =
	| "a request resolved to an installed index"
	| "a request resolved to a created index"
	| "a request resolved to a GiST index"
	| "a request resolved to an HNSW index"

/** Whether an index of `method` over the schema's columns returns what it stores: a B-tree and a GiST index over no
 * network column do, an HNSW index never (physical/indexes/engine.ts returnsOf). */
export const returnsOver = (method: PlannedIndex["method"]): boolean =>
	method === "btree" || method === "gist"

/**
 * A read by Ledger's primary key, which no drawn request asks, Ledger being no relation the engine's requests draw: the
 * shape of a key probe a program compiled after its installation makes, a put's lookup of the facts it displaces or a
 * key check, which resolves to the key's index whether or not any request planned it.
 */
export const unplannedKeyRead: AccessIndexRequest = {
	relation: "Ledger",
	keys: accessKeys(
		[
			{ column: { kind: "field" as const, field: "account" }, dir: "asc", opclass: defaultOpclass },
			{ column: { kind: "field" as const, field: "entry" }, dir: "asc", opclass: defaultOpclass }
		],
		2
	),
	method: "btree",
	role: "access",
	rows: everyRow,
	use: "key lookup"
}

/** A lookup of Ledger by `amount`, which no index of Ledger leads and its key does not bind: served by none. */
export const unservedRead: AccessIndexRequest = {
	relation: "Ledger",
	keys: accessKeys(
		[{ column: { kind: "field" as const, field: "amount" }, dir: "asc", opclass: defaultOpclass }],
		1
	),
	method: "btree",
	role: "access",
	rows: everyRow,
	use: "equality lookup"
}

/** A plan whose one read is an index read of `unservedRead`, which no index of the installation serves. */
export const unservedPlan: ReadPlan<AccessIndexRequest> = {
	levels: [
		{
			kind: "joins",
			name: { kind: "top" },
			parallelism: "parallel",
			problem: {
				kind: "item",
				item: {
					alias: wholeViewAlias({ schema: "app", name: "ledger" }),
					scan: {
						kind: "index",
						index: unservedRead,
						bound: ["amount"],
						loose: [],
						keyed: false,
						needs: []
					}
				}
			},
			appended: []
		}
	],
	instances: []
}

/** A request over Event no drawn request asks: its key no column of Event's. */
export const unplannedRequest: AccessIndexRequest = {
	relation: "Event",
	keys: accessKeys(
		[
			{
				column: { kind: "field" as const, field: "unplanned" },
				dir: "asc",
				opclass: defaultOpclass
			}
		],
		1
	),
	method: "btree",
	role: "access",
	rows: everyRow,
	use: "equality lookup"
}
