/**
 * What the binding's property reads (bind.test.ts): its catalog of two stored tables, its space of statements over
 * them, each read of T stated where the binding meets it, and the read the specification says each binds.
 */

import { defined } from "@bjornpagen/testing/assert"
import { type Gen, boolean, element } from "@bjornpagen/testing/gen"
import { Array as Arr, Formatter, Option, Order, Record as Rec } from "effect"
import { exactParts } from "#compiler/core/decimal.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { defaultOpclass } from "#compiler/core/opclass.ts"
import type {
	Delete,
	PlBlock,
	Expr,
	FromItem,
	FromSource,
	JoinStep,
	LevelAccess,
	OperandBody,
	OperandSelect,
	ProbedKey,
	Select,
	SelectCore
} from "#compiler/sql/ast.ts"
import {
	bodyPositionNames,
	firstCore,
	levelConditions,
	nameKey,
	readConditions,
	selectColumns
} from "#compiler/sql/ast.ts"
import {
	type BindColumn,
	type BindTable,
	type BindView,
	type BoundStatement,
	bindView,
	type ColumnPgTypes,
	type ReadCatalog
} from "#compiler/sql/bind.ts"
import {
	and,
	arrayInside,
	arrayOf,
	asc,
	binary,
	call,
	cast,
	col,
	columnDefinition,
	compareRows,
	continuedAll,
	core,
	countStar,
	cteRef,
	cteRefAs,
	definedCte,
	definedRefAs,
	derived,
	distinctCore,
	eq,
	exists,
	exprText,
	grouped,
	isIn,
	keyedRead,
	keyedSet,
	lit,
	namedType,
	not,
	notExists,
	objectName,
	operandSelect,
	or,
	orderedLimit,
	param,
	provedCore,
	qualifiedCall,
	rowCount,
	sameTypeRef,
	select,
	setOperation,
	subquery,
	table,
	tableCol,
	target,
	targetAs,
	types,
	unionAll,
	whenFound,
	windowOf
} from "#compiler/sql/build.ts"
import type {
	JoinedMember,
	JoinMember,
	PlanItem,
	PlanLevel,
	PlanScan,
	ReadPlan
} from "#compiler/sql/plan.ts"
import { levelItems, planRequests, scannedItems } from "#compiler/sql/plan.ts"
import { printExpr } from "#compiler/sql/print.ts"
import { keysInOrder } from "#compiler/sql/requests.ts"
import { type AccessIndexRequest, keyTermText } from "#compiler/sql/requests.ts"
import { exprParams, holdsPlaceholder, identityHooks, Transform } from "#compiler/sql/transform.ts"
import { installationSchemas, installedTypes, vectorTypes } from "#compiler/sql/type-schemas.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { has, shapeOf } from "#test/support/kernel/shape.ts"
import { sourcesOf } from "#test/unit/sql/bind-among.fixtures.ts"

/** What a case of the property reaches: each way a read of T is bound, or is not. */
export type BindFeature =
	| "a seek at a literal"
	| "a seek's range past its bound columns"
	| "a whole read of few values alone"
	| "a probe driven by an earlier item"
	| "a read its level fixes closer than the item before it leads, that item probed at its key"
	| "a seek at an enclosing level's column"
	| "a seek beneath a window, at its partition"
	| "a whole read beneath a window, at no partition"
	| "an extension's equality bound"
	| "a column no B-tree holds left a filter"
	| "a derived table joined to an earlier item by a hash"
	| "a derived table over a stored read that no key of it binds, joined to an earlier item by a hash"
	| "a derived table read per earlier row at its stored read's key"
	| "a context source's row named by the scope, its level's one item"
	| "a world view's read planned under its body's aliases, the reader's qual pushed past its barrier"
	| "a world view's read whose qual its barrier keeps out"
	| "a UNION ALL's append level, each arm's one item a member"
	| "a derived UNION ALL's members appended to its reader's item"
	| "a derived UNION ALL in parentheses, its members appended to its reader's item"
	| "a NOT EXISTS of a set PostgreSQL anti-joins, hashed after its level's items"
	| "a NOT EXISTS whose level side its level fixes, anti-joined by a nested loop"
	| "an EXISTS of a set read through a fenced item, a subplan"
	| "a VALUES list fenced, planned apart under its alias"
	| "a reader's conjunct moved beneath a fence, binding the read there"
	| "a reader's conjunct over a column its derived table fixes, placed where the value is"
	| "a reader's conjunct over a column its derived table holds at two values, stated in its rows as written"
	| "a reader's equality restating the value its derived table fixes a column at, stated nowhere"
	| "a reader's conjunct moved through every arm of a fenced UNION nested in another's arm, binding the read there"
	| "a reader's numeric tag excludes an arm of a derived UNION ALL, its other arm the body, T read once"
	| "byte strings bound together, one equality of their row"
	| "one byte string bound alone, an equality lookup"
	| "a probe of a group in its order, an ordered seek of its group then its order"
	| "a probe of a group's last row, an ordered seek of its group then its order"
	| "a probe in an order no B-tree holds, an internal compiler error"
	| "a probe at a vector in an order past it, its ORDER BY led by the vector, whose `=` fixes no order"
	| "a probe at a vector in an order of it, an ordered seek of its group's other columns then its order"

export const bindFeatures = [
	"a seek at a literal",
	"a seek's range past its bound columns",
	"a whole read of few values alone",
	"a probe driven by an earlier item",
	"a read its level fixes closer than the item before it leads, that item probed at its key",
	"a seek at an enclosing level's column",
	"a seek beneath a window, at its partition",
	"a whole read beneath a window, at no partition",
	"an extension's equality bound",
	"a column no B-tree holds left a filter",
	"a derived table joined to an earlier item by a hash",
	"a derived table over a stored read that no key of it binds, joined to an earlier item by a hash",
	"a derived table read per earlier row at its stored read's key",
	"a context source's row named by the scope, its level's one item",
	"a world view's read planned under its body's aliases, the reader's qual pushed past its barrier",
	"a world view's read whose qual its barrier keeps out",
	"a UNION ALL's append level, each arm's one item a member",
	"a derived UNION ALL's members appended to its reader's item",
	"a derived UNION ALL in parentheses, its members appended to its reader's item",
	"a NOT EXISTS of a set PostgreSQL anti-joins, hashed after its level's items",
	"a NOT EXISTS whose level side its level fixes, anti-joined by a nested loop",
	"an EXISTS of a set read through a fenced item, a subplan",
	"a VALUES list fenced, planned apart under its alias",
	"a reader's conjunct moved beneath a fence, binding the read there",
	"a reader's conjunct over a column its derived table fixes, placed where the value is",
	"a reader's conjunct over a column its derived table holds at two values, stated in its rows as written",
	"a reader's equality restating the value its derived table fixes a column at, stated nowhere",
	"a reader's conjunct moved through every arm of a fenced UNION nested in another's arm, binding the read there",
	"a reader's numeric tag excludes an arm of a derived UNION ALL, its other arm the body, T read once",
	"byte strings bound together, one equality of their row",
	"one byte string bound alone, an equality lookup",
	"a probe of a group in its order, an ordered seek of its group then its order",
	"a probe of a group's last row, an ordered seek of its group then its order",
	"a probe in an order no B-tree holds, an internal compiler error",
	"a probe at a vector in an order past it, its ORDER BY led by the vector, whose `=` fixes no order",
	"a probe at a vector in an order of it, an ordered seek of its group's other columns then its order"
] as const

/** The domain T's e is declared by, `app.e_domain`, over integer. */
const eDomain: TypeRef = namedType(installedTypes("app"), "e_domain", [])

/** Another domain over integer, `app.e_other`, which e is not declared by. */
const eOther: TypeRef = namedType(installedTypes("app"), "e_other", [])

/** A roster's set domain, `app.s_bits`, over bit(8): a set of a roster's codes, which no hash class serves. */
export const sBits: TypeRef = namedType(installedTypes("app"), "s_bits", [])

/** The domain T's m is declared by, `app.m_money`, over money: of a fixed width, which no hash class serves. */
export const mMoney: TypeRef = namedType(installedTypes("app"), "m_money", [])

/**
 * The type each domain of the catalog holds its values as (sql/bind.ts ReadCatalog `namedBase`): e's domains integer,
 * the set domain bit(8), m's domain money; none for any other.
 */
const namedBase: ReadCatalog["namedBase"] = (type) => {
	const is = (ref: TypeRef): boolean =>
		ref.kind === "named" && ref.schema === type.schema && ref.name === type.name
	return is(sBits)
		? types.bit(8)
		: is(mMoney)
			? types.money
			: is(eDomain) || is(eOther)
				? types.integer
				: undefined
}

/**
 * The PostgreSQL types of a column of the type `type`, of no domain, its equality identity (sql/bind.ts ColumnPgTypes).
 */
const plain = (type: TypeRef): ColumnPgTypes => ({ own: type, base: type, identity: true })

/** pgvector's vector, of the extension's schema `vector_ext`, its `=` an identity (ir/scalar.ts equalityIsIdentity). */
const vector: TypeRef = namedType(vectorTypes("vector_ext"), "vector", [])

/**
 * T(a, b, f, v, d, e, m, g, x) keyed by a: a and b of many values, integers, f of few (a roster's handle, a smallint), v a
 * vector, of many, which pgvector's B-tree class keys by its own `=`, d none a B-tree holds (a text of no byte bound),
 * e of many, of the domain `app.e_domain` over integer (`eDomain`), m of many, of the domain `app.m_money` over money
 * (`mMoney`), whose 8 bytes a B-tree entry holds, and g of many, a double precision, whose equality is no identity
 * (-0 = 0), and x of many, a text of no byte bound, which a hash class serves and no B-tree entry holds (BindColumn
 * `bytes` unbounded), of no digest; S(k, w) keyed by k, both integers.
 */
const tTable: BindTable = {
	relation: "T",
	columns: new Map([
		[
			"a",
			{
				kind: "scalar",
				column: { kind: "field", field: "a" },
				types: plain(types.integer),
				holds: "many",
				fixesOrder: true
			}
		],
		[
			"b",
			{
				kind: "scalar",
				column: { kind: "field", field: "b" },
				types: plain(types.integer),
				holds: "many",
				fixesOrder: true
			}
		],
		[
			"f",
			{
				kind: "scalar",
				column: { kind: "field", field: "f" },
				types: plain(types.smallint),
				holds: "few",
				fixesOrder: true
			}
		],
		[
			"v",
			{
				kind: "vector",
				column: { kind: "field", field: "v" },
				types: plain(vector),
				holds: "many",
				fixesOrder: false,
				cosine: defaultOpclass
			}
		],
		[
			"e",
			{
				kind: "scalar",
				column: { kind: "field", field: "e" },
				types: { own: eDomain, base: types.integer, identity: true },
				holds: "many",
				fixesOrder: true
			}
		],
		[
			"m",
			{
				kind: "scalar",
				column: { kind: "field", field: "m" },
				types: { own: mMoney, base: types.money, identity: true },
				holds: "many",
				fixesOrder: true
			}
		],
		[
			"g",
			{
				kind: "scalar",
				column: { kind: "field", field: "g" },
				types: { own: types.double, base: types.double, identity: false },
				holds: "many",
				fixesOrder: true
			}
		],
		[
			"x",
			{
				kind: "text",
				column: { kind: "field", field: "x" },
				types: plain(types.text),
				holds: "many",
				fixesOrder: true,
				bytes: "unbounded"
			}
		]
	]),
	keys: [["a"]],
	hashRow: { kind: "none" },
	owed: new Map(),
	computed: new Map(),
	namedFamilies: new Map([
		[eDomain.name, "int4"],
		[mMoney.name, "money"]
	])
}

const sTable: BindTable = {
	relation: "S",
	columns: new Map([
		[
			"k",
			{
				kind: "scalar",
				column: { kind: "field", field: "k" },
				types: plain(types.integer),
				holds: "many",
				fixesOrder: true
			}
		],
		[
			"w",
			{
				kind: "scalar",
				column: { kind: "field", field: "w" },
				types: plain(types.integer),
				holds: "many",
				fixesOrder: true
			}
		]
	]),
	keys: [["k"]],
	hashRow: { kind: "none" },
	owed: new Map(),
	computed: new Map(),
	namedFamilies: new Map()
}

/**
 * Q(c, x), a table keyed by c, a closed id's roster code, of few values, x an integer of many: a key no column of many
 * values holds.
 */
const qTable: BindTable = {
	relation: "Q",
	columns: new Map([
		[
			"c",
			{
				kind: "scalar",
				column: { kind: "field", field: "c" },
				types: plain(types.smallint),
				holds: "few",
				fixesOrder: true
			}
		],
		[
			"x",
			{
				kind: "scalar",
				column: { kind: "field", field: "x" },
				types: plain(types.integer),
				holds: "many",
				fixesOrder: true
			}
		]
	]),
	keys: [["c"]],
	hashRow: { kind: "none" },
	owed: new Map(),
	computed: new Map(),
	namedFamilies: new Map()
}

/**
 * U(p, q, x), a stored derived relation's table of no key: p and q byte strings, which no B-tree entry holds, read
 * together through the hash index over their row, cast to its type `app.u_<columns>` (sql/bind.ts HashRow); x an
 * integer.
 */
const uTable: BindTable = {
	relation: "U",
	columns: new Map([
		[
			"p",
			{
				kind: "bytes",
				column: { kind: "field", field: "p" },
				types: plain(types.bytea),
				holds: "many",
				fixesOrder: true
			}
		],
		[
			"q",
			{
				kind: "bytes",
				column: { kind: "field", field: "q" },
				types: plain(types.bytea),
				holds: "many",
				fixesOrder: true
			}
		],
		[
			"x",
			{
				kind: "scalar",
				column: { kind: "field", field: "x" },
				types: plain(types.integer),
				holds: "many",
				fixesOrder: true
			}
		]
	]),
	keys: [],
	hashRow: {
		kind: "typed",
		type: (columns) => namedType(installedTypes("app"), `u_${Arr.join(columns, "_")}`, [])
	},
	owed: new Map(),
	computed: new Map(),
	namedFamilies: new Map()
}

/**
 * X(a, c1, k, s) keyed by k: a, c1 and k integers of many values each, one of them a field named as a derived table's
 * generated column, `c1`; s a search document, which a GIN index serves.
 */
const xTable: BindTable = {
	relation: "X",
	columns: new Map<string, BindColumn>([
		...Arr.map(
			["a", "c1", "k"],
			(f) =>
				[
					f,
					{
						kind: "scalar",
						column: { kind: "field", field: f },
						types: plain(types.integer),
						holds: "many",
						fixesOrder: true
					}
				] as const
		),
		["s", { kind: "search", column: { kind: "field", field: "s" }, types: plain(types.tsvector) }]
	]),
	keys: [["k"]],
	hashRow: { kind: "none" },
	owed: new Map(),
	computed: new Map(),
	namedFamilies: new Map()
}

/** The tables of the catalog alone: what a world view's body is bound over. */
const tablesOnly: ReadCatalog = {
	table: (key) =>
		key === nameKey({ schema: "app", name: "t" })
			? tTable
			: key === nameKey({ schema: "app", name: "s" })
				? sTable
				: key === nameKey({ schema: "app", name: "u" })
					? uTable
					: key === nameKey({ schema: "app", name: "q" })
						? qTable
						: key === nameKey({ schema: "app", name: "x" })
							? xTable
							: undefined,
	view: () => undefined,
	fired: () => undefined,
	domainContains: (sup, sub) =>
		(sameTypeRef(sub, eDomain) || sameTypeRef(sub, eOther)) && sameTypeRef(sup, sub),
	installed: installationSchemas(["app"], { kind: "none" }),
	namedBase,
	keyCarrier: "advice"
}

/** A world view's definition over T, every row's a and b, and its body bound under its view scope, the first. */
const worldDefinition = select(
	keyedSet(
		[target(col("t", "a")), target(col("t", "b"))],
		[table("app", "t", "t")],
		[],
		"T's world"
	)
)
const worldBody = bindView(worldDefinition, 1, tablesOnly)

/**
 * T's world view, `app.t_world`, its columns named `wa` and `wb` where its definition delivers T's a and b, and the same
 * view of wa's equality leaky, `app.t_leaky` (sql/bind.ts WorldBinding).
 */
const worldOf = (name: string, leaky: ReadonlyArray<string>): BindView => ({
	kind: "world",
	view: {
		name: { schema: "app", name },
		prepared: worldBody.prepared,
		ordinal: 1,
		minted: worldBody.minted,
		columns: ["wa", "wb"],
		leaky: new Set(leaky),
		instance: (k) => ({ name: { schema: "app", name: `${name}__${k}` }, ordinal: k })
	}
})

/**
 * The catalog of T and S, of the schema `app`, T's world views `app.t_world` and `app.t_leaky`, and no trigger
 * function.
 */
export const catalog: ReadCatalog = {
	table: tablesOnly.table,
	view: (key) =>
		key === nameKey({ schema: "app", name: "t_world" })
			? worldOf("t_world", [])
			: key === nameKey({ schema: "app", name: "t_leaky" })
				? worldOf("t_leaky", ["wa"])
				: undefined,
	fired: () => undefined,
	domainContains: tablesOnly.domainContains,
	installed: tablesOnly.installed,
	namedBase,
	keyCarrier: tablesOnly.keyCarrier
}

/** A session's context, one claim `sub` delivered as `c1`, read as `x`, its claims document's row written `m`. */
const contextSource: FromSource = {
	kind: "context",
	context: "Session",
	columns: [{ field: "sub", column: columnDefinition("c1", types.integer), judged: types.integer }],
	refusal: { kind: "qualified", schema: "app", name: "refuse", volatility: "VOLATILE" },
	claims: {
		kind: "verified",
		reader: { kind: "qualified", schema: "app", name: "claims", volatility: "VOLATILE" }
	},
	inner: "m",
	alias: "x"
}

/** The columns a case binds T at by a value its level fixes, each by a conjunct of T's WHERE. */
type FixedColumn = "a" | "b" | "f" | "v" | "d"

/**
 * Where a case reads T: its level's own top, its first literal equality stated twice; after S, joined to it at b; beneath S's EXISTS at a; through a window;
 * inside groups by b, a derived table S is joined to at b, over T itself or over a MATERIALIZED CTE of T's rows; or none, a
 * session's context read instead, its claims document's row written `m`; or in the first arm of a UNION ALL with S's, the statement's own or a derived
 * table its top reads; or in a MATERIALIZED CTE beside a read of S an EXISTS or a NOT EXISTS of its WHERE tests at b
 * against S's key, over that CTE or over a VALUES list (`exists`); or in a LATERAL derived table fenced by OFFSET 0
 * after S, its level equating its a with S's key (`fenced`), or its query fixing its a at S's key and its level
 * bounding that a, the bound alone or beside an equality of that a with S's key again (`fixed through`, `reader`); or
 * in a fenced arm of a UNION that is the second arm of a derived UNION S's EXISTS equates at a with S's key, each other
 * arm a read of S (`nested`), rule-whole's reach of a region's roots; or none, U read at a parameter of each of its
 * byte strings or of p alone (`hashed`); or after S, T's rows at b = S.k probed in an order of a or of d, every one or
 * the last (`ordered`), the stored group a write reads in its order (write/probe.ts probeGroup); or T's rows at b = S.k
 * and v = S.w probed in an order of a, or of v then a (`vector`), a vector's `=` fixing no order past it (sql/bind.ts
 * orderedIndex).
 */
type Place =
	| { readonly kind: "top" }
	| { readonly kind: "driven" }
	| { readonly kind: "sublink" }
	| { readonly kind: "window"; readonly at: "a" | "b" }
	| { readonly kind: "joined"; readonly over: "stored" | "cte" }
	| { readonly kind: "context" }
	| { readonly kind: "world"; readonly leaky: boolean }
	| { readonly kind: "union"; readonly at: "top" | "derived" | "parenthesized" }
	| {
			readonly kind: "exists"
			readonly not: boolean
			readonly over: "cte" | "values"
			/** Whether S's key, the level's side of the test's equality, is fixed at the level too, `s.k = 7`. */
			readonly pinned: boolean
	  }
	| { readonly kind: "fenced" }
	| { readonly kind: "fixed through"; readonly reader: "bound" | "key" }
	| { readonly kind: "nested" }
	| { readonly kind: "tagged" }
	| { readonly kind: "hashed"; readonly both: boolean }
	| { readonly kind: "ordered"; readonly how: "group" | "last"; readonly order: "a" | "d" }
	| { readonly kind: "vector"; readonly ordered: boolean }

interface BindCase {
	readonly place: Place
	readonly fixed: ReadonlyArray<FixedColumn>
	/**
	 * Whether T's level also orders its column b against a literal, `t.b >= 7`, at the top alone: a bound a fixed b's 7
	 * meets, so the level reads a row (sql/bind.ts contradictoryClass).
	 */
	readonly ranged: boolean
}

const fixedColumns = ["a", "b", "f", "v", "d"] as const satisfies ReadonlyArray<FixedColumn>

/** Every place a case reads T at (Place), each its own arm of the box. */
const places: Arr.NonEmptyReadonlyArray<Place> = [
	{ kind: "top" },
	{ kind: "driven" },
	{ kind: "sublink" },
	{ kind: "window", at: "a" },
	{ kind: "window", at: "b" },
	{ kind: "joined", over: "stored" },
	{ kind: "joined", over: "cte" },
	{ kind: "context" },
	{ kind: "world", leaky: false },
	{ kind: "world", leaky: true },
	{ kind: "union", at: "top" },
	{ kind: "union", at: "derived" },
	{ kind: "union", at: "parenthesized" },
	{ kind: "exists", not: true, over: "cte", pinned: false },
	{ kind: "exists", not: false, over: "cte", pinned: false },
	{ kind: "exists", not: true, over: "values", pinned: false },
	{ kind: "exists", not: true, over: "values", pinned: true },
	{ kind: "fenced" },
	{ kind: "fixed through", reader: "bound" },
	{ kind: "fixed through", reader: "key" },
	{ kind: "nested" },
	{ kind: "hashed", both: true },
	{ kind: "hashed", both: false },
	{ kind: "ordered", how: "group", order: "a" },
	{ kind: "ordered", how: "last", order: "a" },
	{ kind: "ordered", how: "last", order: "d" },
	{ kind: "vector", ordered: false },
	{ kind: "vector", ordered: true },
	{ kind: "tagged" }
]

/** A case reading T at `place`, its literal equalities drawn (BindCase). */
const caseAt =
	(place: Place): Gen<BindCase> =>
	(source) => ({
		place,
		fixed: place.kind === "window" ? [] : Arr.filter(fixedColumns, () => source.draw(boolean)),
		ranged: place.kind === "top" && source.draw(boolean)
	})

export const bindCaseGen: Gen<BindCase> = (source) =>
	source.draw(caseAt(source.draw(element(places))))

/**
 * The places only one arm of the box reaches, each aimed at by a case of that arm alone, so the floor stream and the
 * steered phase reach their situations whatever the box holds beside them: a probe's ordered seek, of its group or its
 * last row, its internal error, the nested fenced UNION's pushed conjunct, a read of T binding f, a column of few
 * values, alone, which the box's draw of every column at even odds reaches one case in thirty-two, and each place one
 * of the box's thirty-one arms alone reaches: a UNION ALL in parentheses, an EXISTS of a set, a NOT EXISTS beside its
 * level side's fixed value, a world view's read either side of its barrier, a bound over a column a derived table
 * fixes, and an equality restating the value it fixes the column at.
 */
export const bindAims = {
	"a probe of a group in its order, an ordered seek of its group then its order": caseAt({
		kind: "ordered",
		how: "group",
		order: "a"
	}),
	"a probe of a group's last row, an ordered seek of its group then its order": caseAt({
		kind: "ordered",
		how: "last",
		order: "a"
	}),
	"a probe in an order no B-tree holds, an internal compiler error": caseAt({
		kind: "ordered",
		how: "last",
		order: "d"
	}),
	"a probe at a vector in an order past it, its ORDER BY led by the vector, whose `=` fixes no order":
		caseAt({
			kind: "vector",
			ordered: false
		}),
	"a probe at a vector in an order of it, an ordered seek of its group's other columns then its order":
		caseAt({ kind: "vector", ordered: true }),
	"a reader's conjunct moved through every arm of a fenced UNION nested in another's arm, binding the read there":
		caseAt({ kind: "nested" }),
	"a reader's numeric tag excludes an arm of a derived UNION ALL, its other arm the body, T read once":
		caseAt({ kind: "tagged" }),
	"a whole read beneath a window, at no partition": caseAt({ kind: "window", at: "b" }),
	"a seek beneath a window, at its partition": caseAt({ kind: "window", at: "a" }),
	"a derived table over a stored read that no key of it binds, joined to an earlier item by a hash":
		(source): BindCase => ({
			place: { kind: "joined", over: "stored" },
			fixed: Arr.filter(fixedColumns, (f) => f !== "a" && f !== "b" && source.draw(boolean)),
			ranged: false
		}),
	"a derived table read per earlier row at its stored read's key": (source): BindCase => ({
		place: { kind: "joined", over: "stored" },
		fixed: [
			"a",
			...Arr.filter(fixedColumns, (f) => f !== "a" && f !== "b" && source.draw(boolean))
		],
		ranged: false
	}),
	"a probe driven by an earlier item": (source): BindCase => ({
		place: { kind: "driven" },
		fixed: Arr.filter(fixedColumns, (f) => (f === "f" || f === "d") && source.draw(boolean)),
		ranged: false
	}),
	"a read its level fixes closer than the item before it leads, that item probed at its key": (
		source
	): BindCase => ({
		place: { kind: "driven" },
		fixed: [
			source.draw(element(["a", "v"] as const)),
			...Arr.filter(fixedColumns, (f) => f !== "b" && source.draw(boolean))
		],
		ranged: false
	}),
	"a whole read of few values alone": (): BindCase => ({
		place: { kind: "top" },
		fixed: ["f"],
		ranged: false
	}),
	"a derived UNION ALL in parentheses, its members appended to its reader's item": caseAt({
		kind: "union",
		at: "parenthesized"
	}),
	"a world view's read planned under its body's aliases, the reader's qual pushed past its barrier":
		caseAt({
			kind: "world",
			leaky: false
		}),
	"a world view's read whose qual its barrier keeps out": caseAt({ kind: "world", leaky: true }),
	"an EXISTS of a set read through a fenced item, a subplan": caseAt({
		kind: "exists",
		not: false,
		over: "cte",
		pinned: false
	}),
	"a NOT EXISTS whose level side its level fixes, anti-joined by a nested loop": caseAt({
		kind: "exists",
		not: true,
		over: "values",
		pinned: true
	}),
	"a reader's conjunct over a column its derived table fixes, placed where the value is": (
		source
	): BindCase => ({
		place: { kind: "fixed through", reader: "bound" },
		fixed: Arr.filter(fixedColumns, (f) => f !== "a" && source.draw(boolean)),
		ranged: false
	}),
	"a reader's conjunct over a column its derived table holds at two values, stated in its rows as written":
		(source): BindCase => ({
			place: { kind: "fixed through", reader: "bound" },
			fixed: Arr.filter(fixedColumns, (f) => f === "a" || source.draw(boolean)),
			ranged: false
		}),
	"a reader's equality restating the value its derived table fixes a column at, stated nowhere": (
		source
	): BindCase => ({
		place: { kind: "fixed through", reader: "key" },
		fixed: Arr.filter(fixedColumns, (f) => f !== "a" && source.draw(boolean)),
		ranged: false
	})
} as const satisfies { readonly [S in BindFeature]?: Gen<BindCase> }

/** The conjunct of T's WHERE fixing `column`: a literal's, a placeholder's, and v's through pgvector's `=`. */
const fixing = (column: FixedColumn): Expr =>
	column === "v"
		? {
				kind: "binary",
				op: "=",
				left: col("t", "v"),
				right: param(1, types.integer),
				schema: "vector_ext"
			}
		: eq(col("t", column), lit.int(7, types.integer))

/** The statement of a case (see BindCase): every read of T under the alias `t`, of S under `s`. */
export const statementOf = (c: BindCase): Select => {
	const tRead = table("app", "t", "t")
	const sRead = table("app", "s", "s")
	const fixed = Arr.map(c.fixed, fixing)
	switch (c.place.kind) {
		case "top":
			return select(
				keyedSet(
					[target(col("t", "b"))],
					[tRead],
					[
						...fixed,
						...Arr.take(fixed, 1),
						...(c.ranged ? [binary(">=", col("t", "b"), lit.int(7, types.integer))] : [])
					],
					"a read of T"
				)
			)
		case "driven":
			return select(
				keyedSet(
					[target(col("t", "b"))],
					[sRead, tRead],
					[eq(col("t", "b"), col("s", "k")), ...fixed],
					"a read of T after S"
				)
			)
		case "sublink": {
			const probe: OperandSelect = operandSelect(
				keyedRead(
					[target(lit.int(1, types.integer))],
					[tRead],
					[eq(col("t", "a"), col("s", "k")), ...fixed]
				)
			)
			return select(
				keyedSet(
					[target(col("s", "w"))],
					[sRead],
					[exists(writtenSublink, () => probe)],
					"a read of S beside T"
				)
			)
		}
		case "window": {
			const ranked: OperandSelect = operandSelect(
				keyedRead(
					[
						target(col("t", "a")),
						target(col("t", "b")),
						targetAs(
							{ ...call("row_number", []), over: windowOf([col("t", "a")], [asc(col("t", "b"))]) },
							"n"
						)
					],
					[tRead],
					[]
				)
			)
			const w: FromSource = derived(ranked, "w", false)
			return select(
				keyedSet(
					[target(col("w", "n"))],
					[w],
					[eq(col("w", c.place.at), lit.int(7, types.integer))],
					"a read of T's window"
				)
			)
		}
		case "context":
			return select(provedCore("oneRow", [target(col("x", "c1"))], [contextSource], []))
		case "exists": {
			const tested: FromSource =
				c.place.over === "cte"
					? cteRefAs("t_rows", "x")
					: {
							kind: "values",
							rows: [[lit.int(1, types.integer)], [lit.int(2, types.integer)]],
							alias: "x",
							columns: ["b"]
						}
			const test = operandSelect(
				core([target(lit.int(1, types.integer))], [tested], [eq(col("x", "b"), col("s", "k"))])
			)
			return {
				...select(
					keyedSet(
						[target(col("s", "w"))],
						[sRead],
						[
							c.place.pinned
								? and([
										notExists(writtenSublink, () => test),
										eq(col("s", "k"), lit.int(7, types.integer))
									])
								: c.place.not
									? notExists(writtenSublink, () => test)
									: exists(writtenSublink, () => test)
						],
						"a read of S its rows' test reads"
					)
				),
				with: {
					kind: "ctes",
					recursive: false,
					ctes: [
						{
							name: "t_rows",
							materialized: "MATERIALIZED",
							query: operandSelect(core([target(col("t", "b"))], [tRead], fixed))
						}
					]
				}
			}
		}
		case "hashed":
			return select(
				keyedSet(
					[target(col("u", "x"))],
					[table("app", "u", "u")],
					[
						c.place.both
							? and([
									eq(col("u", "p"), param(1, types.bytea)),
									eq(col("u", "q"), param(2, types.bytea))
								])
							: eq(col("u", "p"), param(1, types.bytea))
					],
					"a read of U at its byte strings"
				)
			)
		case "fenced": {
			const inner: OperandSelect = {
				...operandSelect(keyedRead([target(col("t", "a")), target(col("t", "b"))], [tRead], fixed)),
				fence: "barrier"
			}
			return select(
				keyedSet(
					[target(col("d", "b"))],
					[sRead, derived(inner, "d", true)],
					[eq(col("d", "a"), col("s", "k"))],
					"a read of S beside T's fenced rows"
				)
			)
		}
		case "fixed through": {
			const inner: OperandSelect = {
				...operandSelect(
					keyedRead(
						[target(col("t", "a")), target(col("t", "b"))],
						[tRead],
						[eq(col("t", "a"), col("s", "k")), ...fixed]
					)
				),
				fence: "barrier"
			}
			return select(
				keyedSet(
					[target(col("d", "b"))],
					[sRead, derived(inner, "d", true)],
					[
						c.place.reader === "key"
							? and([
									binary("<", col("d", "a"), lit.int(10, types.integer)),
									eq(col("d", "a"), col("s", "k"))
								])
							: binary("<", col("d", "a"), lit.int(10, types.integer))
					],
					"a read of S beside T's rows at its key, bounded over T's"
				)
			)
		}
		case "ordered":
		case "vector": {
			const probed: FromSource = {
				kind: "probe",
				table: objectName("app", "t"),
				inner: "q",
				by:
					c.place.kind === "ordered"
						? {
								kind: c.place.how,
								columns: [
									{ key: { kind: "column", column: "b" }, value: col("s", "k"), schema: undefined }
								],
								order: [c.place.order]
							}
						: {
								kind: "group",
								columns: [
									{ key: { kind: "column", column: "b" }, value: col("s", "k"), schema: undefined },
									{ key: { kind: "column", column: "v" }, value: col("s", "w"), schema: undefined }
								],
								order: c.place.ordered ? ["v", "a"] : ["a"]
							},
				filter: [],
				columns: [{ read: "a", as: "x" }],
				alias: "pr"
			}
			/**
			 * A last probe reaches one row, a set; a group probe's rows may repeat (sql/build.ts readsSet), so its read is a
			 * set by its DISTINCT.
			 */
			const read =
				c.place.kind === "ordered" && c.place.how === "last"
					? keyedSet(
							[target(col("pr", "x"))],
							[sRead, probed],
							[],
							"a read of S and T's last row in order"
						)
					: distinctCore([target(col("pr", "x"))], [sRead, probed], [])
			return select(read)
		}
		case "nested": {
			/** A query fenced by OFFSET 0, which PostgreSQL pushes no qual past. */
			const fence = (fenced: SelectCore): OperandSelect => ({
				...operandSelect(fenced),
				fence: "barrier"
			})
			const roots = setOperation("UNION", [
				keyedRead(
					[target(col("f", "a"))],
					[derived(fence(keyedRead([target(col("t", "a"))], [tRead], fixed)), "f", false)],
					[]
				),
				keyedRead(
					[targetAs(col("g", "k"), "a")],
					[
						derived(
							fence(keyedRead([target(col("p", "k"))], [table("app", "s", "p")], [])),
							"g",
							false
						)
					],
					[]
				)
			])
			const reach = setOperation("UNION", [
				keyedRead([targetAs(col("o", "k"), "a")], [table("app", "s", "o")], []),
				keyedRead([target(col("n", "a"))], [derived(select(roots), "n", false)], [])
			])
			const test = operandSelect(
				core(
					[target(lit.int(1, types.integer))],
					[derived(select(reach), "u", false)],
					[eq(col("u", "a"), col("s", "k"))]
				)
			)
			return select(
				keyedSet(
					[target(col("s", "w"))],
					[sRead],
					[exists(writtenSublink, () => test)],
					"a read of S its reach tests"
				)
			)
		}
		case "tagged": {
			/** A tag, numeric: an integer literal cast to numeric, as a closed relation's tag is read. */
			const tag = (n: number) => cast(lit.int(n, types.integer), types.numeric)
			const tagged = continuedAll(
				"disjoint",
				keyedSet(
					[target(col("t", "b")), targetAs(tag(1), "g")],
					[tRead],
					fixed,
					"T's arm tagged 1"
				),
				keyedSet(
					[target(col("x", "b")), targetAs(tag(2), "g")],
					[table("app", "t", "x")],
					[],
					"T's arm tagged 2"
				)
			)
			return select(
				keyedSet(
					[target(col("u", "b"))],
					[derived(select(tagged), "u", false)],
					[eq(col("u", "g"), tag(1))],
					"a read of T's arm tagged 1"
				)
			)
		}
		case "union": {
			const united = continuedAll(
				"disjoint",
				keyedSet([target(col("t", "b"))], [tRead], fixed, "T's arm"),
				keyedSet([target(col("s", "w"))], [sRead], [], "S's arm")
			)
			return c.place.at === "top"
				? select(united)
				: select(
						keyedSet(
							[target(col("u", "b"))],
							[
								derived(
									c.place.at === "derived" ? select(united) : select(select(united)),
									"u",
									false
								)
							],
							[],
							"a read of T's and S's union"
						)
					)
		}
		case "world":
			return select(
				keyedSet(
					[target(col("w", "wb"))],
					[table("app", c.place.leaky ? "t_leaky" : "t_world", "w")],
					[eq(col("w", "wa"), lit.int(7, types.integer))],
					"a read of T's world view"
				)
			)
		case "joined": {
			const grouping = c.place.over === "stored" ? "t" : "c"
			const counted: OperandSelect = operandSelect(
				grouped(
					core(
						[target(col(grouping, "b")), targetAs(countStar(), "n")],
						[c.place.over === "stored" ? tRead : cteRefAs("t_rows", "c")],
						c.place.over === "stored" ? fixed : []
					),
					[col(grouping, "b")]
				)
			)
			const joined = select(
				keyedSet(
					[target(col("g", "n"))],
					[sRead, derived(counted, "g", false)],
					[eq(col("g", "b"), col("s", "k"))],
					"a read of S joined to groups by b"
				)
			)
			return c.place.over === "stored"
				? joined
				: {
						...joined,
						with: {
							kind: "ctes",
							recursive: false,
							ctes: [
								{
									name: "t_rows",
									materialized: "MATERIALIZED",
									query: operandSelect(core([target(col("t", "b"))], [tRead], fixed))
								}
							]
						}
					}
		}
	}
}

/**
 * A conjunct joining S to the groups of T by a column of many values and f: at that column (`grouped`), or at f, of few
 * values, which keys nothing (`few`).
 */
export type GroupJoin = "grouped" | "few"

/**
 * The column of many values T's groups are grouped by beside f: a, T's key, which the join's equality then binds whole,
 * or b, which no key of T holds, an index's alone.
 */
export type GroupColumn = "a" | "b"

/** Each grouping column of T's groups, and each order the WHERE joining S to them states its two conjuncts in. */
export const groupJoins: Arr.NonEmptyReadonlyArray<{
	readonly by: GroupColumn
	readonly order: ReadonlyArray<GroupJoin>
}> = [
	{ by: "a", order: ["grouped", "few"] },
	{ by: "a", order: ["few", "grouped"] },
	{ by: "b", order: ["grouped", "few"] },
	{ by: "b", order: ["few", "grouped"] }
]

/**
 * A read of S joined to the groups of T by `by` and f, `g`, at g.<by> = s.k and g.f = s.w, its WHERE stating them in
 * `order`: pushed into the groups, the two bind T's key whole where `by` is a, so a table read per row of S takes both,
 * and bind an index of b alone, no key, where `by` is b, so the groups are derived once and take neither.
 */
export const groupJoinStatement = (by: GroupColumn, order: ReadonlyArray<GroupJoin>): Select => {
	const groups: OperandSelect = operandSelect(
		grouped(
			core(
				[target(col("t", by)), target(col("t", "f")), targetAs(countStar(), "n")],
				[table("app", "t", "t")],
				[]
			),
			[col("t", by), col("t", "f")]
		)
	)
	return select(
		keyedSet(
			[target(col("g", "n"))],
			[table("app", "s", "s"), derived(groups, "g", false)],
			Arr.map(order, (j) =>
				j === "grouped" ? eq(col("g", by), col("s", "k")) : eq(col("g", "f"), col("s", "w"))
			),
			`a read of S joined to groups of T by ${by} and f`
		)
	)
}

/** The scans of an item that is no stored read: a derived table's rows, a CTE's or a function's produced rows. */
const unstoredScans: ReadonlySet<PlanScan<AccessIndexRequest>["kind"]> = new Set([
	"rows",
	"produced"
])

/**
 * How the bound statement joins the derived tables of its top level: each LATERAL or not, the top level's WHERE, which
 * holds a set join's condition, and whether the top level's plan joins an item that is no stored read by a hash, a
 * derived table's or a CTE scan's (`unstoredScans`).
 */
export const topJoins = (
	bound: Select,
	plan: ReadPlan<AccessIndexRequest>
): {
	readonly lateral: ReadonlyArray<boolean>
	readonly where: boolean
	readonly hashed: boolean
} => {
	const body = bound.body
	const from = body.kind === "core" ? body.from : []
	const sources = Arr.flatMap(from, (item): ReadonlyArray<FromSource> =>
		item.kind === "joins" ? [item.first, ...Arr.map(item.steps, (s) => s.source)] : [item]
	)
	return {
		lateral: Arr.flatMap(sources, (s) => (s.kind === "derived" ? [s.lateral !== false] : [])),
		where: body.kind === "core" && body.where.length > 0,
		hashed: Arr.some(
			plan.levels,
			(level) =>
				level.kind === "joins" &&
				level.name.kind === "top" &&
				Arr.some(
					joinedMembers(level.problem),
					(j) =>
						j.join === "hash" &&
						j.member.kind === "item" &&
						unstoredScans.has(j.member.item.scan.kind)
				)
		)
	}
}

/** Every member a join tree joins after a join's first, each join's in order, a member's own joins after it. */
export const joinedMembers = <I>(member: JoinMember<I>): ReadonlyArray<JoinedMember<I>> =>
	member.kind === "item"
		? []
		: [
				...joinedMembers(member.tree.first),
				...Arr.flatMap(member.tree.joined, (j) => [j, ...joinedMembers(j.member)])
			]

/** A join tree's driving item: its first member's, as far as a tree's first goes. */
export const firstItemOf = <I>(member: JoinMember<I>): PlanItem<I> =>
	member.kind === "item" ? member.item : firstItemOf(member.tree.first)

/** A read of a table the bound statement holds: its alias as the plan names it, and whether it is a probe's inner read. */
interface TableRead {
	readonly alias: string
	readonly probe: boolean
}

/** Every read of T or S (`name`) in the bound statement `bound`, each a read node's or a probe's inner read. */
export const readsOf = (bound: Select, name: "t" | "s"): ReadonlyArray<TableRead> => {
	const found: Array<TableRead> = []
	new Transform({
		...identityHooks,
		fromSource: (s) => {
			if (s.kind === "read" && typeof s.table !== "string" && s.table.name === name) {
				found.push({ alias: s.alias, probe: false })
			}

			if (s.kind === "probe" && typeof s.table !== "string" && s.table.name === name) {
				found.push({ alias: s.inner, probe: true })
			}
			return s
		}
	}).statement(bound)
	return found
}

/** The plan's item of `alias`, wherever its level stands. */
export const itemOf = (
	plan: ReadPlan<AccessIndexRequest>,
	alias: string
): Option.Option<PlanItem<AccessIndexRequest>> =>
	Arr.findFirst(Arr.flatMap(plan.levels, scannedItems), (item) => item.alias === alias)

/**
 * Whether T, read after S at b = S.k (Place `driven`), leads its level: where its level fixes it closer than it fixes S,
 * by the columns' declared facts (sql/read-reach.ts Reach), T at its key a, or at b or v, of many values, and S at its
 * key k only where b fixes it through the class b = k: S, unbound, would be read whole and T probed at each of its rows,
 * where T read first at the values its level fixes probes S at its key (sql/bind.ts #drivenOrder).
 */
export const leadsDriver = (c: BindCase): boolean => {
	const rank = { few: 0, many: 1, key: 2 } as const
	const t = Arr.contains(c.fixed, "a")
		? "key"
		: Arr.some(c.fixed, (f) => f === "b" || f === "v")
			? "many"
			: "few"
	const s = Arr.contains(c.fixed, "b") ? "key" : "few"
	return c.place.kind === "driven" && rank[t] > rank[s]
}

/** How the specification reads T: through an index at `bound`, a probe's or a seek's, or whole. */
type SpecifiedRead =
	| { readonly kind: "index"; readonly probe: boolean; readonly bound: ReadonlyArray<string> }
	| { readonly kind: "whole" }

/**
 * The read of T the specification states (CARRY-DOMAIN §1, sql/bind.ts): its bindings each an equality of a column a
 * B-tree holds with a value its level fixes, a literal, a placeholder, an enclosing level's column, or a column of an
 * item before it, read as the value its level fixes that column at where it does (sql/bind.ts Binder `#fixedLevel`, as
 * PostgreSQL reads a class holding a fixed value); a probe where one binding reads an item before it, every binding its
 * index's, unless its level fixes T closer than that item, which T then leads (`leadsDriver`), a seek at its fixed
 * values; else a key lookup where
 * its bindings hold T's key and one holds many values; else the one range past its bindings, of a column of many values
 * it does not bind, after every binding; else a seek where one bound column holds many values, every binding its
 * index's; else whole. Beneath a window, the reader's equality binds T only at a column every window partitions by.
 * Inside groups its level joins to an item before it: over T itself, the join binds T at b, the groups read per row of S
 * at its key, as a probe is; over a CTE of T's rows, it binds none of T's columns, the groups derived once and joined
 * by a hash.
 */
export const specified = (c: BindCase): SpecifiedRead => {
	const held = Arr.filter(c.fixed, (f) => f !== "d")
	const sorted = (columns: ReadonlyArray<string>) => Arr.sort(Arr.dedupe(columns), Order.String)
	switch (c.place.kind) {
		case "driven":
			return leadsDriver(c)
				? { kind: "index", probe: false, bound: sorted(held) }
				: { kind: "index", probe: !held.includes("b"), bound: sorted(["b", ...held]) }
		case "context":
		case "hashed":
		case "ordered":
		case "vector":
			return { kind: "whole" }
		case "world":
			return c.place.leaky ? { kind: "whole" } : { kind: "index", probe: false, bound: ["a"] }
		case "joined": {
			if (c.place.over === "stored" && Arr.contains(held, "a")) {
				return { kind: "index", probe: false, bound: sorted(["b", ...held]) }
			}
			const many = Arr.some(held, (f) => f !== "f")
			return many ? { kind: "index", probe: false, bound: sorted(held) } : { kind: "whole" }
		}
		case "sublink":
			return { kind: "index", probe: false, bound: sorted(["a", ...held]) }
		case "window":
			return c.place.at === "a" ? { kind: "index", probe: false, bound: ["a"] } : { kind: "whole" }
		case "fenced":
		case "fixed through":
		case "nested":
			return { kind: "index", probe: false, bound: sorted(["a", ...held]) }
		case "top":
		case "union":
		case "tagged":
		case "exists": {
			const many = Arr.some(held, (f) => f !== "f")
			if (many && Arr.contains(held, "a")) {
				return { kind: "index", probe: false, bound: sorted(held) }
			}
			if (c.ranged && !Arr.contains(held, "b")) {
				return { kind: "index", probe: false, bound: [...sorted(held), "b"] }
			}
			return many ? { kind: "index", probe: false, bound: sorted(held) } : { kind: "whole" }
		}
	}
}

/**
 * How the plan of a read through one of T's world views names it: the top level's items, by alias, and the items of
 * every level the scope named, each level's aliases in order.
 */
export const viewedLevels = (
	plan: ReadPlan<AccessIndexRequest>
): {
	readonly top: ReadonlyArray<PlanItem<AccessIndexRequest>>
	readonly named: ReadonlyArray<ReadonlyArray<string>>
} => ({
	top: Arr.flatMap(plan.levels, (level) => (level.name.kind === "top" ? levelItems(level) : [])),
	named: Arr.flatMap(plan.levels, (level) =>
		level.name.kind === "named" ? [Arr.map(levelItems(level), (i) => i.alias)] : []
	)
})

/** The context source the bound statement reads at its top, with the plan's level its alias names. */
export const contextLevel = (
	bound: Select,
	plan: ReadPlan<AccessIndexRequest>
): {
	readonly source: Option.Option<Extract<FromSource, { readonly kind: "context" }>>
	readonly levels: ReadonlyArray<ReadonlyArray<string>>
} => {
	const body = bound.body
	const [first] = body.kind === "core" ? body.from : []
	const source = first?.kind === "context" ? Option.some(first) : Option.none()
	return {
		source,
		levels: Option.match(source, {
			onNone: () => [],
			onSome: (s) =>
				Arr.flatMap(plan.levels, (level) =>
					level.name.kind === "named" && level.name.name === s.alias
						? [Arr.map(levelItems(level), (i) => i.alias)]
						: []
				)
		})
	}
}

/**
 * Whether the bound statement's top WHERE tests an EXISTS that reads one derived table fenced by OFFSET 0, which
 * PostgreSQL plans as a subplan, never a join of the level.
 */
export const existsFenced = (bound: Select): boolean => {
	const body = bound.body
	const [where, ...more] = body.kind === "core" ? body.where : []
	if (more.length > 0 || where?.kind !== "exists") {
		return false
	}
	const test = where.query.body
	const [first, ...others] = test.kind === "core" ? test.from : []
	return others.length === 0 && first?.kind === "derived" && first.query.fence === "barrier"
}

/** The access of the read the bound statement holds at its top, none where it holds no bound read there. */
export const boundAccess = (bound: Select): LevelAccess | undefined => {
	const body = bound.body
	const [first] = body.kind === "core" ? body.from : []
	return first?.kind === "read" ? first.access : undefined
}

/** The conditions of every seek's bindings the bound statement reads T by, each as printed. */
export const seekConditionsOf = (bound: Select): ReadonlyArray<string> => {
	const found: Array<string> = []
	new Transform({
		...identityHooks,
		fromSource: (s) => {
			if (s.kind === "read" && s.access.kind === "seek") {
				for (const b of s.access.bound) {
					found.push(printExpr(b.condition))
				}
			}
			return s
		}
	}).statement(bound)
	return found
}

/** The alias the world view's body names T by, which its bound body reads T under. */
export const worldTAlias = (): string =>
	defined(readsOf(worldBody.bound, "t")[0], "T's read in its world view's body").alias

/**
 * Where a statement reads one probe of T in two places (printedTwiceOf): two conjuncts of S's WHERE, the existence and
 * its negation; two arms of a union of S's rows; or a target of S's read and that read's order.
 */
const twicePlaces = ["two conjuncts", "two arms", "a target and the order"] as const

export type TwicePlace = (typeof twicePlaces)[number]

/** A case: where the probe stands twice, and whether its two places share one query or each builds its own. */
interface TwiceCase {
	readonly place: TwicePlace
	readonly shared: boolean
}

export const twiceCaseGen: Gen<TwiceCase> = (source) => ({
	place: source.draw(element(twicePlaces)),
	shared: source.draw(boolean)
})

/**
 * The statement of a case: S read with T's probe at S's key, `EXISTS (SELECT 1 FROM t WHERE t.a = s.k)`, in each of the
 * case's two places, one query object read in both where the case shares it, each place's own otherwise.
 */
export const printedTwiceOf = (c: TwiceCase): Select => {
	const probe = (): OperandSelect =>
		operandSelect(
			keyedRead(
				[target(lit.int(1, types.integer))],
				[table("app", "t", "t")],
				[eq(col("t", "a"), col("s", "k"))]
			)
		)
	const one = probe()
	const place = (): OperandSelect => (c.shared ? one : probe())
	const sRead = () => table("app", "s", "s")
	switch (c.place) {
		case "two conjuncts":
			return select(
				keyedSet(
					[target(col("s", "w"))],
					[sRead()],
					[exists(writtenSublink, () => place()), not(exists(writtenSublink, () => place()))],
					"S beside T and beside none"
				)
			)
		case "two arms":
			return select(
				unionAll("disjoint", [
					keyedSet(
						[target(col("s", "w"))],
						[sRead()],
						[exists(writtenSublink, () => place())],
						"S beside T"
					),
					keyedSet(
						[target(col("s", "w"))],
						[sRead()],
						[not(exists(writtenSublink, () => place()))],
						"S beside none"
					)
				])
			)
		case "a target and the order":
			return {
				...select(
					keyedSet(
						[
							target(col("s", "w")),
							targetAs(
								exists(writtenSublink, () => place()),
								"beside"
							)
						],
						[sRead()],
						[],
						"S, whether beside T"
					)
				),
				orderBy: [asc(exists(writtenSublink, () => place()))]
			}
	}
}

/** What a case of the excluded points' property reaches. */
export type ExcludedFeature =
	| "a range alone"
	| "one excluded point"
	| "two excluded points"
	| "three excluded points"
	| "four excluded points"
	| "a range of both sides"
	| "a point stated value first"

/**
 * A level of T at `t.f = $1 AND t.b >= $2`, `AND t.b <= $3` where the range has both sides (`upper`), and `points`
 * excluded points of b, `t.b <> $4`, `t.b <> $5`, ..., each stated value first, `$4 <> t.b`, where `valueFirst`.
 */
export interface ExcludedCase {
	readonly points: 0 | 1 | 2 | 3 | 4
	readonly upper: boolean
	readonly valueFirst: boolean
}

/**
 * A level of T at `f = $1 AND b >= $2 [AND b <= $3]` and `c.points` of `b <> $n`: $1 fixes f, $2 and, where the range
 * has both sides, $3 bound b's range, and the points' placeholders follow the range's, so the statement's placeholders
 * are $1 to its highest, each one of them read, as a statement PostgreSQL prepares has them.
 */
export const excludedStatement = (c: ExcludedCase): Select => {
	const b = col("t", "b")
	const range = [
		binary(">=", b, param(2, types.integer)),
		...(c.upper ? [binary("<=", b, param(3, types.integer))] : [])
	]
	const point = (i: number): Expr => {
		const value = param(2 + range.length + i, types.integer)
		return c.valueFirst ? binary("<>", value, b) : binary("<>", b, value)
	}
	return select(
		keyedSet(
			[target(col("t", "a")), target(b)],
			[table("app", "t", "t")],
			[
				eq(col("t", "f"), param(1, types.integer)),
				...range,
				...Array.from({ length: c.points }, (_, i) => point(i))
			],
			"a level of T's ranged b, some of its points excluded"
		)
	)
}

/** The conjuncts of `e`, an AND's every argument, nested ANDs flattened. */
const conjunctIn = (e: Expr): ReadonlyArray<Expr> =>
	e.kind === "and" ? Arr.flatMap(e.args, conjunctIn) : [e]

const conjunctsIn = (filter: ReadonlyArray<Expr>): ReadonlyArray<Expr> =>
	Arr.flatMap(filter, conjunctIn)

/** Every condition a query states of its rows, its WHERE's and its reads' (sql/ast.ts levelConditions), and those of the
 * derived tables it reads, each of its arms' where it is a set operation. */
const conditionsOf = (q: OperandSelect): ReadonlyArray<Expr> => bodyConditions(q.body)

const bodyConditions = (body: OperandBody): ReadonlyArray<Expr> => {
	if (body.kind === "select") {
		return conditionsOf(body)
	}
	if (body.kind === "setOp") {
		return Arr.flatMap(body.arms, bodyConditions)
	}
	return [
		...conjunctsIn(body.where),
		...levelConditions(body.from),
		...Arr.flatMap(body.from, (item) => (item.kind === "derived" ? conditionsOf(item.query) : []))
	]
}

/** The aliases `bound` reads app.`name` under: each of its reads, its sub-selects' among them. */
export const readAliasesOf = (bound: Select, name: string): ReadonlySet<string> => {
	const aliases = new Set<string>()
	new Transform({
		...identityHooks,
		fromSource: (source) => {
			if (source.kind === "read" && source.table.name === name) {
				aliases.add(source.alias)
			}
			return source
		}
	}).statement(bound)
	return aliases
}

/**
 * The seeks a bound level of T reads (`excludedStatement` bound): the arms of the UNION ALL its FROM's derived table
 * reads, each its conditions; one seek, the level's own, where its FROM reads T itself.
 */
export const seeksOf = (bound: Select): ReadonlyArray<ReadonlyArray<Expr>> => {
	const body = bound.body
	if (body.kind !== "core") {
		return []
	}
	const [item] = body.from
	return item?.kind === "derived" && item.query.body.kind === "setOp"
		? Arr.map(item.query.body.arms, bodyConditions)
		: [[...conjunctsIn(body.where), ...levelConditions(body.from)]]
}

/**
 * The filters each seek of a bound level of T states beside its read (`excludedStatement` bound, `seeksOf`): every
 * conjunct of the WHERE of each core of each arm of the UNION ALL its FROM's derived table reads, through the derived
 * tables each arm reads, none of them a condition of the read's access.
 */
export const seekFilters = (bound: Select): ReadonlyArray<ReadonlyArray<Expr>> => {
	const filters = (q: OperandSelect): ReadonlyArray<Expr> => bodyFilters(q.body)
	const bodyFilters = (body: OperandBody): ReadonlyArray<Expr> =>
		body.kind === "select"
			? filters(body)
			: body.kind === "setOp"
				? Arr.flatMap(body.arms, bodyFilters)
				: [
						...conjunctsIn(body.where),
						...Arr.flatMap(body.from, (item) =>
							item.kind === "derived" ? filters(item.query) : []
						)
					]
	const body = bound.body
	if (body.kind !== "core") {
		return []
	}
	const [item] = body.from
	return item?.kind === "derived" && item.query.body.kind === "setOp"
		? Arr.map(item.query.body.arms, bodyFilters)
		: [conjunctsIn(body.where)]
}

/** Whether `e` is the literal `false`, a condition no row meets. */
const statesFalse = (e: Expr): boolean =>
	e.kind === "literal" && e.value.kind === "bool" && !e.value.value

/** Whether some level of the bound statement states `false` among its WHERE's conjuncts, a level that reads no row. */
export const readsNoRow = (bound: Select): boolean => {
	let found = false
	new Transform({
		...identityHooks,
		core: (c) => {
			found ||= Arr.some(conjunctsIn(c.where), statesFalse)
			return c
		}
	}).statement(bound)
	return found
}

/** Whether the bound statement holds a set operation anywhere: a UNION, a UNION ALL, an INTERSECT or an EXCEPT. */
export const holdsSetOperation = (bound: Select): boolean => {
	const shape = shapeOf(bound)
	return Arr.some(["union", "union all", "intersect", "except"] as const, (op) => has(shape, op))
}

/** The numbers of the value placeholders the bound statement reads, each once, in ascending order. */
export const placeholdersRead = (bound: Select): ReadonlyArray<number> => {
	const found = new Set<number>()
	new Transform({
		...identityHooks,
		expr: (e) => {
			if (e.kind === "param") {
				found.add(e.slot.number)
			}
			return e
		}
	}).statement(bound)
	return Arr.sort([...found], Order.Number)
}

/** Whether `e` is the literal `true`, a condition every row meets. */
const statesTrue = (e: Expr): boolean =>
	e.kind === "literal" && e.value.kind === "bool" && e.value.value

/**
 * How a condition the bound statement states, true or reading a placeholder, stands: `true`, the literal; `true OR ..`,
 * a disjunction whose first arm it is, which PostgreSQL folds to true whatever its other arms read (clauses.c
 * simplify_or_arguments); `reads a placeholder`, a condition PostgreSQL evaluates.
 */
type StatedCondition = "true" | "true OR .." | "reads a placeholder"

/**
 * Each condition of the bound statement's levels, their WHERE's and their reads' (sql/ast.ts levelConditions), that it
 * states as true or that reads a placeholder (sql/transform.ts holdsPlaceholder), by how it stands (StatedCondition).
 */
export const trueOrReading = (bound: Select): ReadonlyArray<StatedCondition> => {
	let found: ReadonlyArray<StatedCondition> = []
	const standing = (e: Expr): ReadonlyArray<StatedCondition> =>
		statesTrue(e)
			? ["true"]
			: e.kind === "or" && statesTrue(e.args[0])
				? ["true OR .."]
				: holdsPlaceholder(e)
					? ["reads a placeholder"]
					: []
	new Transform({
		...identityHooks,
		core: (c) => {
			found = Arr.appendAll(
				found,
				Arr.flatMap([...conjunctsIn(c.where), ...levelConditions(c.from)], standing)
			)
			return c
		}
	}).statement(bound)
	return found
}

/**
 * Where the bound statement states a bound `x < 10`: how many of its top level's conditions are one, its WHERE's and its
 * reads', and how many of the conditions of the derived tables it reads, a join chain's among them (`sourcesOf`).
 */
export const boundsBelowTen = (
	bound: Select
): { readonly top: number; readonly derived: number } => {
	const below = (e: Expr): boolean =>
		e.kind === "binary" &&
		e.op === "<" &&
		e.right.kind === "literal" &&
		e.right.value.kind === "int" &&
		e.right.value.value === 10n
	const body = bound.body
	if (body.kind !== "core") {
		return { top: 0, derived: Arr.filter(bodyConditions(body), below).length }
	}
	return {
		top: Arr.filter([...conjunctsIn(body.where), ...levelConditions(body.from)], below).length,
		derived: Arr.filter(
			Arr.flatMap(sourcesOf(body.from), (source) =>
				source.kind === "derived" ? conditionsOf(source.query) : []
			),
			below
		).length
	}
}

/**
 * How many equalities the bound statement states of one value with itself (sql/build.ts exprText), `s.k = s.k`, each
 * a builtin `=` at any of its levels.
 */
export const selfEqualities = (bound: Select): number => {
	let found = 0
	new Transform({
		...identityHooks,
		expr: (e) => {
			if (
				e.kind === "binary" &&
				e.op === "=" &&
				e.schema === undefined &&
				exprText(e.left) === exprText(e.right)
			) {
				found += 1
			}
			return e
		}
	}).statement(bound)
	return found
}

/** A value the excluded points' evaluation reads: an integer, a Boolean, an array of integers, or SQL's NULL (`undefined`). */
export type Valued = number | boolean | undefined | ReadonlyArray<number | undefined>

/**
 * A direct evaluation of what a seek's conditions state of one row of T (its b `b`, its f the value $1 fixes) under the
 * placeholders `params` ($n the n-th, from $1), each column of a function's rows or a VALUES list's the value `rows`
 * holds under its alias: columns, placeholders, integer literals and casts of them, the comparison operators, AND,
 * LEAST and GREATEST of the arguments not NULL, an integer sum, a searched CASE, NULLIF, an IN list, and an `= ANY` of an
 * array, a placeholder's or the ARRAY of the elements of an unnest its WHERE keeps.
 */
export const evaluated = (
	e: Expr,
	b: number,
	params: ReadonlyArray<Valued>,
	rows: ReadonlyMap<string, Valued>
): Valued => {
	const value = (x: Expr): Valued => evaluated(x, b, params, rows)
	if (e.kind === "column") {
		return e.table !== undefined && rows.has(e.table)
			? rows.get(e.table)
			: e.column === "b"
				? b
				: e.column === "f"
					? params[0]
					: undefined
	}
	if (e.kind === "param") {
		return params[e.slot.number - 1]
	}
	if (e.kind === "cast") {
		return value(e.expr)
	}
	if (e.kind === "literal") {
		return e.value.kind === "int"
			? Number(e.value.value)
			: e.value.kind === "bool"
				? e.value.value
				: undefined
	}
	if (e.kind === "and") {
		return Arr.every(e.args, (a) => value(a) === true)
	}
	if (e.kind === "least" || e.kind === "greatest") {
		const least = e.kind === "least"
		return Arr.reduce(Arr.map(e.args, value), undefined, (acc: Valued, v): Valued =>
			typeof v !== "number"
				? acc
				: typeof acc !== "number"
					? v
					: least
						? Math.min(acc, v)
						: Math.max(acc, v)
		)
	}
	if (e.kind === "case") {
		return Option.match(
			Arr.findFirst(e.whens, (w) => value(w.when) === true),
			{
				onNone: () => value(e.else),
				onSome: (w) => value(w.result)
			}
		)
	}
	if (e.kind === "nullif") {
		const v = value(e.expr)
		return typeof v === "number" && v === value(e.absent) ? undefined : v
	}
	if (e.kind === "inList" && !e.not) {
		return membership(value(e.expr), Arr.map(e.list, value))
	}
	if (e.kind === "equalsAny") {
		const array = value(e.array)
		return typeof array === "object" ? membership(value(e.expr), array) : undefined
	}
	if (e.kind === "array") {
		const body = e.query.body
		const [from] = body.kind === "core" ? body.from : []
		const [delivered] = body.kind === "core" ? body.targets : []
		const [unnested] = from?.kind === "function" ? from.call.args : []
		if (
			body.kind !== "core" ||
			from?.kind !== "function" ||
			delivered === undefined ||
			unnested === undefined
		) {
			throw new Error("an ARRAY of an unnest's elements")
		}
		const array = value(unnested)
		return Arr.flatMap(typeof array === "object" ? array : [], (element) => {
			const at = new Map([...rows, [from.alias, element]])
			const kept = Arr.every(body.where, (w) => evaluated(w, b, params, at) === true)
			const v = evaluated(delivered.expr, b, params, at)
			return kept && (typeof v === "number" || v === undefined) ? [v] : []
		})
	}
	if (e.kind !== "binary") {
		throw new Error(`no ${e.kind} in a seek`)
	}
	const l = value(e.left)
	const r = value(e.right)
	if (e.op === "+") {
		return typeof l === "number" && typeof r === "number" ? l + r : undefined
	}
	const compare = comparisons[e.op]
	if (compare === undefined) {
		throw new Error(`no operator ${e.op} in a seek`)
	}
	return typeof l === "number" && typeof r === "number" ? compare(l, r) : undefined
}

/**
 * `x IN (items)`, `x = ANY (items)`: true where an item is x, NULL where none is and x or an item is NULL, x's NULL
 * against no item false, else false.
 */
const membership = (x: Valued, items: ReadonlyArray<Valued>): Valued =>
	Arr.some(items, (v) => typeof x === "number" && v === x)
		? true
		: (x === undefined && items.length > 0) || Arr.some(items, (v) => v === undefined)
			? undefined
			: false

/** The comparison operators a seek states, by their operator. */
const comparisons: Readonly<Partial<Record<string, (l: number, r: number) => boolean>>> = {
	"=": (l, r) => l === r,
	"<>": (l, r) => l !== r,
	"<": (l, r) => l < r,
	"<=": (l, r) => l <= r,
	">": (l, r) => l > r,
	">=": (l, r) => l >= r
}

/**
 * The rows a sub-select of an arm finds beside T's `row` under `params` (`armHeld`), each by its output's names: under
 * its one FROM item, S's rows (`armSRows`) or a derived table's, as the binder fences a sub-select, those its WHERE
 * and its read's own conditions (sql/ast.ts levelConditions) hold, each target's value.
 */
const armSelectRows = (
	query: OperandSelect,
	row: ArmRow,
	params: ReadonlyArray<number | undefined>
): ReadonlyArray<ArmRow> => {
	const core = firstCore(query.body)
	const [item, ...others] = core.from
	if (item === undefined || others.length > 0 || core.among.length > 0) {
		throw new Error("no sub-select of T's arms but one of a single FROM item")
	}
	const names = bodyPositionNames(query.body)
	const rows = item.kind === "derived" ? armSelectRows(item.query, row, params) : armSRows
	return Arr.flatMap(rows, (r): ReadonlyArray<ArmRow> => {
		const at = { ...row, ...r }
		return Arr.every(
			[...conjunctsIn(core.where), ...levelConditions(core.from)],
			(c) => armHeld(c, at, params) === true
		)
			? [
					Rec.fromEntries(
						Arr.map(core.targets, (t, i) => {
							const held = armHeld(t.expr, at, params)
							return [names[i] ?? String(i), typeof held === "number" ? held : undefined] as const
						})
					)
				]
			: []
	})
}

/** S's rows a sub-select of an arm reads (`armHeld`): one, at k = 1, so a placeholder 0 finds none and 1 finds it. */
const armSRows: ReadonlyArray<ArmRow> = [{ k: 1 }]

/**
 * The one value `armHeld` reads app.drawn(), the VOLATILE call of an arm, at: an arm holding it is no index's whole, so
 * the read is whole and its every seek and its condition evaluate the call where the statement does, once a row.
 */
const armDrawn = 0

/**
 * What a condition of a seek of T states of `row` under the placeholders `params` ($n the n-th, from $1, NULL where
 * `undefined`), in SQL's three values, its NULL `undefined`: T's columns, placeholders, Boolean and integer literals,
 * casts, the comparison operators, AND, OR, NOT, IS TRUE, a searched CASE and NULLIF, LEAST and GREATEST of the
 * arguments not NULL, NULL where every one is, an EXISTS and an `= ANY` of an ARRAY(...) over S's rows (`armSRows`),
 * the VOLATILE app.drawn() at one value (`armDrawn`), the forms `armedCondition`'s arms take, each later arm's exclusion of the
 * arms before it (sql/bind.ts excludedArm), `fixedStatement`'s conditions, each as written or read at a bound value
 * (sql/bind.ts Binder `#fixedLevel`), a binding among them gated at its points (sql/bind.ts gatedBinding), and the
 * gaps of a walk split around its points (`walkStatement`, sql/bind.ts pointGaps).
 */
export const armHeld = (
	e: Expr,
	row: ArmRow,
	params: ReadonlyArray<number | undefined>
): boolean | number | undefined => {
	const value = (x: Expr): boolean | number | undefined => armHeld(x, row, params)
	if (e.kind === "exists") {
		const any = armSelectRows(e.query, row, params).length > 0
		return e.not ? !any : any
	}
	if (e.kind === "equalsAny" && e.array.kind === "array") {
		const v = value(e.expr)
		const items = Arr.map(armSelectRows(e.array.query, row, params), (r) => Rec.values(r)[0])
		return items.length === 0
			? false
			: v === undefined
				? undefined
				: Arr.some(items, (i) => i === v)
					? true
					: Arr.some(items, (i) => i === undefined)
						? undefined
						: false
	}
	if (e.kind === "call" && !e.star && e.fn.kind === "qualified" && e.fn.volatility === "VOLATILE") {
		return armDrawn
	}
	if (e.kind === "column") {
		return row[e.column]
	}
	if (e.kind === "param") {
		return params[e.slot.number - 1]
	}
	if (e.kind === "literal" && e.value.kind === "bool") {
		return e.value.value
	}
	if (e.kind === "literal" && e.value.kind === "int") {
		return Number(e.value.value)
	}
	if (e.kind === "cast") {
		return value(e.expr)
	}
	if (e.kind === "case") {
		return Option.match(
			Arr.findFirst(e.whens, (w) => value(w.when) === true),
			{
				onNone: () => value(e.else),
				onSome: (w) => value(w.result)
			}
		)
	}
	if (e.kind === "nullif") {
		const v = value(e.expr)
		return v !== undefined && v === value(e.absent) ? undefined : v
	}
	if (e.kind === "and" || e.kind === "or") {
		const held = Arr.map(e.args, value)
		const decided = e.kind === "or"
		return Arr.some(held, (v) => v === decided)
			? decided
			: Arr.every(held, (v) => v === !decided)
				? !decided
				: undefined
	}
	if (e.kind === "not") {
		const v = value(e.expr)
		return typeof v === "boolean" ? !v : undefined
	}
	if (e.kind === "isTrue") {
		return value(e.expr) === true
	}
	if (e.kind === "least" || e.kind === "greatest") {
		const values = Arr.filter(Arr.map(e.args, value), (v) => typeof v === "number")
		return Arr.isReadonlyArrayNonEmpty(values)
			? e.kind === "least"
				? Arr.min(values, Order.Number)
				: Arr.max(values, Order.Number)
			: undefined
	}
	if (e.kind !== "binary") {
		throw new Error(`no ${e.kind} in a seek of T`)
	}
	const compare = comparisons[e.op]
	if (compare === undefined) {
		throw new Error(`no operator ${e.op} in a seek of T`)
	}
	const l = value(e.left)
	const r = value(e.right)
	return typeof l === "number" && typeof r === "number" ? compare(l, r) : undefined
}

/** Whether a seek's conditions are an index range alone: comparisons of T's columns with values, none a `<>`. */
export const rangeAlone = (conditions: ReadonlyArray<Expr>): boolean =>
	Arr.every(
		conditions,
		(c) =>
			c.kind === "binary" &&
			c.op !== "<>" &&
			(c.left.kind === "column" || c.right.kind === "column")
	)

/** What a case of the constant folder's input property reaches. */
export type FoldedInputFeature =
	| "a UUID spelling uuid_in reads"
	| "a UUID spelling uuid_in refuses"
	| "a UUID text cast to uuid"
	| "a numeric underflowing float8"
	| "a numeric float8 holds as a subnormal"

/** One UUID's canonical text, which every spelling below spells or misspells. */
const canonicalUuid = "a0eebc999c0b4ef8bb6d6bb9bd380a11"

/** Spellings of the canonical UUID, each by whether uuid_in (uuid.c string_to_uuid) reads it. */
export const uuidSpellings: ReadonlyArray<{ readonly text: string; readonly reads: boolean }> = [
	{ text: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11", reads: true },
	{ text: "A0EEBC99-9C0B-4EF8-BB6D-6BB9BD380A11", reads: true },
	{ text: "{a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11}", reads: true },
	{ text: canonicalUuid, reads: true },
	{ text: `{${canonicalUuid}}`, reads: true },
	{ text: "a0ee-bc99-9c0b-4ef8-bb6d-6bb9-bd38-0a11", reads: true },
	{ text: "-a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11", reads: false },
	{ text: "a0eebc99--9c0b-4ef8-bb6d-6bb9bd380a11", reads: false },
	{ text: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11-", reads: false },
	{ text: "a0e-ebc99-9c0b-4ef8-bb6d-6bb9bd380a11", reads: false },
	{ text: "{a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11", reads: false },
	{ text: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11}", reads: false },
	{ text: " a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11", reads: false },
	{ text: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a1", reads: false },
	{ text: "{a0ee}bc999c0b4ef8bb6d6bb9bd380a11", reads: false }
]

/** A case of the folder's inputs: a UUID spelling, read as a uuid literal or as a text cast to uuid, or a numeric's float8. */
export type FoldedInputCase =
	| { readonly kind: "uuid"; readonly at: number; readonly cast: boolean }
	| { readonly kind: "float"; readonly zeros: 309 | 399 }

/**
 * A level of T whose WHERE holds one constant conjunct: a spelling `<>` the canonical UUID, which folds to false, the
 * level read `WHERE false`, exactly where uuid_in reads the spelling; or 1 at `zeros` zeros past the point as numeric,
 * cast to float8: 1e-310 `= 0`, a subnormal float8in reads, folds to false; 1e-400 `<> 0` underflows, which float8in
 * refuses (22003), so it folds to nothing and stands as written, where read as zero it would fold to false.
 */
/** The spelling at `at`. */
const spelling = (at: number): string => defined(uuidSpellings[at], "a spelling").text

export const foldedInputStatement = (c: FoldedInputCase): Select => {
	const conjunct =
		c.kind === "uuid"
			? binary(
					"<>",
					c.cast
						? cast(lit.text(spelling(c.at), types.text), types.uuid)
						: lit.text(spelling(c.at), types.uuid),
					lit.text(canonicalUuid, types.uuid)
				)
			: binary(
					c.zeros === 309 ? "=" : "<>",
					cast(lit.decimal(exactParts(1n, c.zeros + 1), types.numeric), types.double),
					lit.float(0, types.double)
				)
	return select(
		keyedSet(
			[target(col("t", "a"))],
			[table("app", "t", "t")],
			[conjunct],
			"a level of one constant conjunct"
		)
	)
}

/**
 * A level of T at `f = $1 AND b > 100` and `b <> <point>`, a literal: 0, which the range's literal bound holds out, or
 * 150, inside it.
 */
export const literalPointStatement = (point: 0 | 150): Select =>
	select(
		keyedSet(
			[target(col("t", "a")), target(col("t", "b"))],
			[table("app", "t", "t")],
			[
				eq(col("t", "f"), param(1, types.integer)),
				binary(">", col("t", "b"), lit.int(100, types.integer)),
				binary("<>", col("t", "b"), lit.int(point, types.integer))
			],
			"a level of T's ranged b, a literal point excluded"
		)
	)

/**
 * A level of X read at a range of its key k minus a point, `x.k >= $1 AND x.k <> $2`, which the binding splits into the
 * seeks of the range's two gaps, beside a filter of X's column `filtered`, `x.<filtered> + 1 < $3`, which no seek's
 * index binds: every seek reads it of the same column.
 */
export const splitFilterStatement = (filtered: "a" | "c1"): Select =>
	select(
		keyedSet(
			[target(col("x", "a")), target(col("x", "c1"))],
			[table("app", "x", "x")],
			[
				binary(">=", col("x", "k"), param(1, types.integer)),
				binary("<>", col("x", "k"), param(2, types.integer)),
				binary(
					"<",
					binary("+", col("x", filtered), lit.int(1, types.integer)),
					param(3, types.integer)
				)
			],
			"a level of X's ranged k, a point excluded, beside a filter of one column"
		)
	)

/** What a case of the gated bindings' property reaches. */
export type GatedFeature =
	| "an equality"
	| "a membership of a list"
	| "a membership of an array"
	| "two excluded points"
	| "a binding and its points stated value first"
	| "an item grizzle folds no <> at"

/**
 * A level of T at a binding of b and points its level excludes b at: `open`, a binding of placeholders, `t.b = $1`,
 * `t.b IN ($1, $2)` or `t.b = ANY ($1::integer[])`, and `points` of `t.b <> $n`, the placeholders after the binding's,
 * the equality and each point stated value first, `$1 = t.b`, `$n <> t.b`, where `valueFirst`; `kept`, an equality of
 * an item whose `<>` folds to nothing grizzle folds, `t.b = abs(-1) AND t.b <> 1`.
 */
export type GatedCase =
	| {
			readonly kind: "open"
			readonly op: "=" | "in" | "any"
			readonly points: 1 | 2
			readonly valueFirst: boolean
	  }
	| { readonly kind: "kept" }

/** The placeholders an open case's binding reads, before its points'. */
export const gatedItems = (op: "=" | "in" | "any"): number => (op === "in" ? 2 : 1)

/** An open case's binding of `b`, its placeholders from $1, the equality stated value first where `valueFirst`. */
const gatedBindingOf = (op: "=" | "in" | "any", b: Expr, valueFirst: boolean): Expr => {
	switch (op) {
		case "=":
			return valueFirst ? eq(param(1, types.integer), b) : eq(b, param(1, types.integer))
		case "in":
			return isIn(b, [param(1, types.integer), param(2, types.integer)])
		case "any":
			return {
				kind: "equalsAny",
				expr: b,
				array: param(1, defined(arrayOf(types.integer), "integer's array")),
				schema: undefined
			}
	}
}

export const gatedStatement = (c: GatedCase): Select => {
	const b = col("t", "b")
	const conjuncts: Arr.NonEmptyReadonlyArray<Expr> =
		c.kind === "kept"
			? [
					eq(b, call("abs", [lit.int(-1, types.integer)])),
					binary("<>", b, lit.int(1, types.integer))
				]
			: [
					gatedBindingOf(c.op, b, c.valueFirst),
					...Array.from({ length: c.points }, (_, i) => {
						const value = param(gatedItems(c.op) + 1 + i, types.integer)
						return c.valueFirst ? binary("<>", value, b) : binary("<>", b, value)
					})
				]
	return select(
		keyedSet(
			[target(col("t", "a")), target(b)],
			[table("app", "t", "t")],
			conjuncts,
			"a level of T's bound b, some of its points excluded"
		)
	)
}

/** Whether `e` is a `<>`, a comparison that excludes one point. */
export const excludes = (e: Expr): boolean => e.kind === "binary" && e.op === "<>"

/** A case of the fixed reads' property whose condition no bound value is read in, stated as it is written. */
type KeptFixed =
	| "a value of another type"
	| "a condition of the bound column alone"
	| "a condition read at the value folding false"
	| "a float's column, whose -0 = 0"
	| "a binding an earlier item drives"
	| "a sublinked condition"
	| "a column bound at two values"

/** What a case of the fixed reads' property reaches. */
export type FixedFeature =
	| "a value of the column's base type"
	| "a value of the column's own domain"
	| "a binding and its condition stated value first"
	| "a condition read at the value a point of another binding"
	| "a condition read at the value folding true"
	| "a condition its read at the value states again, stated once"
	| "an equality with a column bound at two values, stated as written"
	| "an equality of two columns each fixed at one value, a fix restated, stated nowhere"
	| "a condition an ON states twice, read at the value once"
	| "a LEFT JOIN's column equated with a fixed column, read at the value, NULL where it matches no row"
	| "a fenced derived table's output of its LEFT JOIN's column equated with a fixed column, read at the value"
	| KeptFixed

/** Every case of the fixed reads' property whose condition stands as written (KeptFixed). */
export const keptFixed: Arr.NonEmptyReadonlyArray<KeptFixed> = [
	"a value of another type",
	"a condition of the bound column alone",
	"a condition read at the value folding false",
	"a float's column, whose -0 = 0",
	"a binding an earlier item drives",
	"a sublinked condition",
	"a column bound at two values"
]

/**
 * A level of T at a binding of one of its columns at a value its level fixes, beside a condition of the column and b:
 * - `read`: `e = $1` and `b > e`, $1 typed at e's base, integer, or at its own domain (`at`), the binding and the
 *   condition stated value first, `$1 = e` and `e < b`, where `valueFirst`;
 * - `pointed`: `g = $2::double precision`, `e = $1` and `g <> e`, g a float's, whose binding binds it at no value;
 * - `folded`: `e = 1` and `b > 0 OR e = 1`;
 * - `restated`: `e = $1`, `b > e` and `b > $1`, the second read `b > $1` at e's value, which the third states;
 * - `chained`: `e = $1`, `b = e` and `b = $2`, b held at $1 through e and at $2, so neither is read at a value;
 * - `equated`: `e = $1`, `b = $1` and `b = e`, the third read `$1 = $1`, a fix restated (sql/bind.ts restatesFix);
 * - `twice`: `e = $1` beside S joined to T on `b > e AND b > e`, the ON's one condition stated twice, each copy read
 *   `b > $1` (sql/bind.ts conjunctsOf);
 * - `outer`: `e = $1` beside S's rows at `s.w = $1` LEFT JOINed to T and `s.w = e`, read `s.w = $1`, which the ON's
 *   `s.w = $1` fixes where S matches alone, s.w NULL where it matches no row (`entry`); or beside a derived table
 *   fenced by OFFSET 0 delivering as w the s.w of T's rows so joined, and `d.w = e`, read `d.w = $1`, which its query
 *   fixes nowhere, d.w NULL where S matches no row (`derived`);
 * - `kept`, a condition no value is read in (KeptFixed): `e = $1::bigint` and `b > e`; `e = $1` and `e > $2`; `e = 1`
 *   and `(e > 1 AND b > 0) OR (e > 2 AND b > 1)`; `g = $1::double precision` and `b > g`; T read beside S at
 *   `e = s.k::integer` and `b > e`; `e = $1` and `EXISTS (SELECT 1 FROM S WHERE s.k = t.e AND s.w = t.b)`; and
 *   `e = $1`, `e = $2` and `b > e`.
 */
export type FixedCase =
	| { readonly kind: "read"; readonly at: "base" | "own"; readonly valueFirst: boolean }
	| { readonly kind: "pointed" }
	| { readonly kind: "folded" }
	| { readonly kind: "restated" }
	| { readonly kind: "chained" }
	| { readonly kind: "equated" }
	| { readonly kind: "twice" }
	| { readonly kind: "outer"; readonly through: "entry" | "derived" }
	| { readonly kind: "kept"; readonly why: KeptFixed }

/**
 * A fixed reads' case's level (FixedCase): its statement, the conjuncts its WHERE and its inner join's ON state, and
 * the column its binding binds at a value, which a kept case's condition beside it reads still.
 */
interface FixedLevel {
	readonly statement: Select
	readonly conjuncts: Arr.NonEmptyReadonlyArray<Expr>
	readonly column: "e" | "g"
}

/** A fixed reads' case's level (FixedLevel), every placeholder an integer but where the case types it otherwise. */
export const fixedStatement = (c: FixedCase): FixedLevel => {
	const [b, e, g] = [col("t", "b"), col("t", "e"), col("t", "g")]
	const [zero, one, two] = [
		lit.int(0, types.integer),
		lit.int(1, types.integer),
		lit.int(2, types.integer)
	]
	const level = (
		bindings: Arr.NonEmptyReadonlyArray<Expr>,
		condition: Expr,
		from: ReadonlyArray<FromItem>,
		column: "e" | "g"
	): FixedLevel => {
		const conjuncts: Arr.NonEmptyReadonlyArray<Expr> = [...bindings, condition]
		return {
			statement: select(
				keyedSet(
					[target(col("t", "a")), target(b)],
					from,
					conjuncts,
					"a level of T at a bound column, beside a condition of it"
				)
			),
			conjuncts,
			column
		}
	}
	const ofT: ReadonlyArray<FromItem> = [table("app", "t", "t")]
	/** T joined by `step`, the join chain T's level reads where the case states an ON. */
	const afterT = (step: JoinStep): FromItem => ({
		kind: "joins",
		first: table("app", "t", "t"),
		steps: [step]
	})
	const at = (type: TypeRef): Expr => eq(e, param(1, type))
	switch (c.kind) {
		case "read": {
			const value = param(1, c.at === "base" ? types.integer : eDomain)
			return c.valueFirst
				? level([eq(value, e)], binary("<", e, b), ofT, "e")
				: level([eq(e, value)], binary(">", b, e), ofT, "e")
		}
		case "pointed":
			return level([eq(g, param(2, types.double)), at(types.integer)], binary("<>", g, e), ofT, "e")
		case "folded":
			return level([eq(e, one)], or([binary(">", b, zero), eq(e, one)]), ofT, "e")
		case "restated":
			return level(
				[at(types.integer), binary(">", b, e)],
				binary(">", b, param(1, types.integer)),
				ofT,
				"e"
			)
		case "chained":
			return level([at(types.integer), eq(b, e)], eq(b, param(2, types.integer)), ofT, "e")
		case "equated":
			return level([at(types.integer), eq(b, param(1, types.integer))], eq(b, e), ofT, "e")
		case "twice": {
			const on = [binary(">", b, e), binary(">", b, e)] as const
			return {
				statement: select(
					keyedSet(
						[target(col("t", "a")), target(b)],
						[afterT({ kind: "on", source: table("app", "s", "s"), on: and(on) })],
						[at(types.integer)],
						"a level of T joined to S on a condition of T stated twice"
					)
				),
				conjuncts: [at(types.integer), ...on],
				column: "e"
			}
		}
		case "outer": {
			const matched: JoinStep = {
				kind: "left",
				source: table("app", "s", "s"),
				on: eq(col("s", "w"), param(1, types.integer))
			}
			if (c.through === "entry") {
				const conjuncts = [eq(col("s", "w"), e), at(types.integer)] as const
				return {
					statement: select(
						keyedSet(
							[target(b), target(col("s", "w"))],
							[afterT(matched)],
							conjuncts,
							"a level of T beside S's rows at $1, S's w equal to T's e"
						)
					),
					conjuncts,
					column: "e"
				}
			}
			const fenced: OperandSelect = {
				...operandSelect(
					keyedRead(
						[targetAs(col("s", "w"), "w")],
						[{ kind: "joins", first: table("app", "t", "u"), steps: [matched] }],
						[]
					)
				),
				fence: "barrier"
			}
			const conjuncts = [eq(col("d", "w"), e), at(types.integer)] as const
			return {
				statement: select(
					keyedSet(
						[target(b), target(col("d", "w"))],
						[table("app", "t", "t"), derived(fenced, "d", false)],
						conjuncts,
						"a level of T beside the w of S's rows at $1 beside T's, d's w equal to T's e"
					)
				),
				conjuncts,
				column: "e"
			}
		}
		case "kept":
			switch (c.why) {
				case "a value of another type":
					return level([at(types.bigint)], binary(">", b, e), ofT, "e")
				case "a condition of the bound column alone":
					return level([at(types.integer)], binary(">", e, param(2, types.integer)), ofT, "e")
				case "a condition read at the value folding false":
					return level(
						[eq(e, one)],
						or([
							and([binary(">", e, one), binary(">", b, zero)]),
							and([binary(">", e, two), binary(">", b, one)])
						]),
						ofT,
						"e"
					)
				case "a float's column, whose -0 = 0":
					return level([eq(g, param(1, types.double))], binary(">", b, g), ofT, "g")
				case "a binding an earlier item drives":
					return level(
						[eq(e, cast(col("s", "k"), types.integer))],
						binary(">", b, e),
						[table("app", "s", "s"), ...ofT],
						"e"
					)
				case "a sublinked condition":
					return level(
						[at(types.integer)],
						exists(writtenSublink, () =>
							operandSelect(
								keyedRead(
									[target(one)],
									[table("app", "s", "s")],
									[eq(col("s", "k"), e), eq(col("s", "w"), b)]
								)
							)
						),
						ofT,
						"e"
					)
				case "a column bound at two values":
					return level(
						[at(types.integer), eq(e, param(2, types.integer))],
						binary(">", b, e),
						ofT,
						"e"
					)
			}
	}
}

/** Whether `e` reads a column named `column`, at any depth of it. */
export const readsColumn = (e: Expr, column: string): boolean => {
	let found = false
	new Transform({
		...identityHooks,
		expr: (x) => {
			found ||= x.kind === "column" && x.column === column
			return x
		}
	}).expr(e)
	return found
}

/** Whether a probe's key (ProbedKey) binds a column `column`: the column itself, or a computed key's reading it. */
const keyBinds = (key: ProbedKey, column: string): boolean => {
	switch (key.kind) {
		case "column":
			return key.column === column
		case "computed":
			return key.columns.includes(column)
	}
}

/**
 * How many conditions of the bound statement read a column `column`, at every level of it: its WHERE's conjuncts, its
 * reads' (sql/ast.ts levelConditions), and each probe's, a key binding it and a filter.
 */
export const conditionsReading = (bound: Select, column: string): number => {
	let count = 0
	new Transform({
		...identityHooks,
		core: (c) => {
			count += Arr.filter([...conjunctsIn(c.where), ...levelConditions(c.from)], (x) =>
				readsColumn(x, column)
			).length
			return c
		},
		fromSource: (source) => {
			if (source.kind === "probe") {
				count +=
					Arr.filter(source.by.columns, (p) => keyBinds(p.key, column)).length +
					Arr.filter(source.filter, (x) => readsColumn(x, column)).length
			}
			return source
		}
	}).statement(bound)
	return count
}

/** Every row of T over the columns `fixedStatement`'s levels read, b, e and g, each 0, 1, 2 or NULL. */
export const fixedRows: ReadonlyArray<ArmRow> = Arr.flatMap([0, 1, 2, undefined], (b) =>
	Arr.flatMap([0, 1, 2, undefined], (e) => Arr.map([0, 1, 2, undefined], (g) => ({ b, e, g })))
)

/** Every value of `fixedStatement`'s two placeholders, $1 and $2, each 0, 1, 2 or NULL. */
export const fixedParams: ReadonlyArray<ReadonlyArray<number | undefined>> = Arr.flatMap(
	[0, 1, 2, undefined],
	(p1) => Arr.map([0, 1, 2, undefined], (p2) => [p1, p2])
)

/** The tables a joined level of the fixed reads' property reads (FixedCase `outer`): T's rows, and S's. */
interface FixedTables {
	readonly t: ReadonlyArray<ArmRow>
	readonly s: ReadonlyArray<ArmRow>
}

/** Every pair of tables a joined level reads: T of one row of `fixedRows`, S of none or of one, its w 0, 1, 2 or NULL. */
export const fixedTables: ReadonlyArray<FixedTables> = Arr.flatMap(fixedRows, (t) =>
	Arr.map([[], ...Arr.map([0, 1, 2, undefined], (w) => [{ k: 0, w }])], (s): FixedTables => ({
		t: [t],
		s
	}))
)

/** A row of a joined level: each entry's row by its alias, none for an entry a LEFT JOIN reads beside NULLs. */
type JoinedRow = ReadonlyMap<string, ArmRow>

/** `e` with each column named by its alias and its name, `"t.b"`, as `joinedHeld` holds a joined row's values. */
const qualifiedColumns = (e: Expr): Expr =>
	new Transform({
		...identityHooks,
		expr: (x) => {
			if (x.kind !== "column") {
				return x
			}
			if (x.table === undefined) {
				throw new Error(`a column of no alias, ${x.column}, in a joined level`)
			}
			return { kind: "column", table: undefined, column: `${x.table}.${x.column}` }
		}
	}).expr(e)

/** What `e` states of a joined row under `params`, each entry's column read by its alias (armHeld). */
const joinedHeld = (
	e: Expr,
	row: JoinedRow,
	params: ReadonlyArray<number | undefined>
): boolean | number | undefined =>
	armHeld(
		qualifiedColumns(e),
		Rec.fromEntries(
			Arr.flatMap([...row], ([alias, values]) =>
				Arr.map(Rec.toEntries(values), ([column, v]) => [`${alias}.${column}`, v] as const)
			)
		),
		params
	)

/** The rows of `source` a joined level reads beside `outer`, the row a LATERAL derived table reads. */
const sourceRows = (
	source: FromSource,
	tables: FixedTables,
	params: ReadonlyArray<number | undefined>,
	outer: JoinedRow
): { readonly alias: string; readonly rows: ReadonlyArray<ArmRow> } => {
	if (source.kind === "derived") {
		const names = selectColumns(source.query)
		return {
			alias: source.alias,
			rows: Arr.map(
				delivered(source.query, tables, params, source.lateral !== false ? outer : new Map()),
				(values) =>
					Rec.fromEntries(
						Arr.map(values, (v, at) => {
							if (typeof v === "boolean") {
								throw new Error("a derived table's Boolean output in a joined level")
							}
							return [defined(names[at], "an output name per target"), v] as const
						})
					)
			)
		}
	}
	if ((source.kind === "table" || source.kind === "read") && source.table.schema === "app") {
		const rows =
			source.table.name === "t" ? tables.t : source.table.name === "s" ? tables.s : undefined
		if (rows !== undefined) {
			return { alias: source.alias, rows }
		}
	}
	throw new Error(`no ${source.kind} but T's, S's and a derived table's rows in a joined level`)
}

/**
 * The rows a core of a joined level holds over `tables` under `params`, each beside `outer`'s: its FROM's items
 * crosswise, each join chain's steps as each joins, an inner join's rows those its ON holds of, a LEFT JOIN's each row
 * before it beside every row of its entry its ON holds of, or beside none, its entry's columns NULL; a stored read's
 * conditions where they print, its step's ON or its level's WHERE (sql/ast.ts readConditions, levelConditions); then
 * its WHERE.
 */
const coreRows = (
	c: SelectCore,
	tables: FixedTables,
	params: ReadonlyArray<number | undefined>,
	outer: JoinedRow
): ReadonlyArray<JoinedRow> => {
	const holds =
		(conditions: ReadonlyArray<Expr>) =>
		(row: JoinedRow): boolean =>
			Arr.every(conditions, (x) => joinedHeld(x, row, params) === true)
	const joined = (rows: ReadonlyArray<JoinedRow>, source: FromSource): ReadonlyArray<JoinedRow> =>
		Arr.flatMap(rows, (row) => {
			const read = sourceRows(source, tables, params, row)
			return Arr.map(read.rows, (r): JoinedRow => new Map([...row, [read.alias, r]]))
		})
	const stepped = (rows: ReadonlyArray<JoinedRow>, step: JoinStep): ReadonlyArray<JoinedRow> => {
		switch (step.kind) {
			case "cross":
				return joined(rows, step.source)
			case "on":
				return Arr.filter(
					joined(rows, step.source),
					holds([...conjunctsIn([step.on]), ...readConditions(step.source)])
				)
			case "left":
				return Arr.flatMap(rows, (row) => {
					const matched = Arr.filter(
						joined([row], step.source),
						holds([...conjunctsIn([step.on]), ...readConditions(step.source)])
					)
					return Arr.isReadonlyArrayNonEmpty(matched) ? matched : [row]
				})
		}
	}
	const rows = Arr.reduce(c.from, [outer], (before: ReadonlyArray<JoinedRow>, item) =>
		item.kind === "joins"
			? Arr.reduce(item.steps, joined(before, item.first), stepped)
			: joined(before, item)
	)
	return Arr.filter(rows, holds([...conjunctsIn(c.where), ...levelConditions(c.from)]))
}

/**
 * The values each row of `q`, a query of one core of no grouping, DISTINCT, order or limit, its offset none or 0,
 * delivers over `tables` under `params`, beside `outer`'s row: its targets, read at each row its core holds.
 */
const delivered = (
	q: OperandSelect,
	tables: FixedTables,
	params: ReadonlyArray<number | undefined>,
	outer: JoinedRow
): ReadonlyArray<ReadonlyArray<boolean | number | undefined>> => {
	const body = q.body
	if (
		body.kind !== "core" ||
		body.distinct !== false ||
		body.groupBy.length > 0 ||
		body.having.length > 0 ||
		body.among.length > 0 ||
		q.with.kind === "ctes" ||
		q.orderBy.length > 0 ||
		q.limit.kind === "count" ||
		(q.offset.kind === "count" && armHeld(q.offset.count, {}, params) !== 0)
	) {
		throw new Error("a joined level's query is one core of no grouping, DISTINCT, order or limit")
	}
	return Arr.map(coreRows(body, tables, params, outer), (row) =>
		Arr.map(body.targets, (t) => joinedHeld(t.expr, row, params))
	)
}

/** The rows a joined level's statement delivers over `tables` under `params`, each its values shown, in order. */
export const fixedJoinedRows = (
	statement: Select,
	tables: FixedTables,
	params: ReadonlyArray<number | undefined>
): ReadonlyArray<string> =>
	Arr.sort(
		Arr.map(delivered(statement, tables, params, new Map()), (values) => Formatter.format(values)),
		Order.String
	)

/**
 * A reader of a derived UNION ALL of two tagged arms, tag 0 every row of T and tag 1 T's rows at `b = $1`, at
 * `tag = <tag>`: the reader's conjunct, pushed into each arm, reads the arm's constant tag alone, and the arm it makes
 * false is proven empty. The tag-1 arm reads $1, which no other part of the statement reads.
 */
export const taggedUnionStatement = (tag: 0 | 1): Select => {
	const arm = (t: 0 | 1, alias: string, where: Expr | undefined) =>
		core(
			[targetAs(lit.int(t, types.integer), "tag"), targetAs(col(alias, "a"), "a")],
			[table("app", "t", alias)],
			where === undefined ? [] : [where]
		)
	return select(
		keyedSet(
			[target(col("d", "a"))],
			[
				derived(
					select(
						setOperation("UNION", [
							arm(0, "t0", undefined),
							arm(1, "t1", eq(col("t1", "b"), param(1, types.integer)))
						])
					),
					"d",
					false
				)
			],
			[eq(col("d", "tag"), lit.int(tag, types.integer))],
			"a reader of a tagged union"
		)
	)
}

/** Where a condition the binding reads as true stands: beside a binding that folds it, or pushed into every arm. */
type FoldedTrueAt = "binding" | "pushed"

/**
 * A condition the binding reads as true, beside `a = <read>`, `<read>` $1 where `reads` and the literal 2 where not:
 * T read at `e = 1` beside `e = 1 OR a = <read>`, which the binding's `e = 1` folds true (`binding`); or a reader of a
 * derived UNION of two tagged arms, tag 0 and tag 1, every row of T each, at `tag IN (0, 1) OR a = <read>`, which
 * every arm it is pushed into folds true (`pushed`). No other part of the statement reads a placeholder.
 */
export const foldedTrueStatement = (at: FoldedTrueAt, reads: boolean): Select => {
	const [zero, one] = [lit.int(0, types.integer), lit.int(1, types.integer)]
	const read = reads ? param(1, types.integer) : lit.int(2, types.integer)
	switch (at) {
		case "binding":
			return select(
				keyedSet(
					[target(col("t", "a"))],
					[table("app", "t", "t")],
					[eq(col("t", "e"), one), or([eq(col("t", "e"), one), eq(col("t", "a"), read)])],
					"a level of T at e = 1 beside a condition e = 1 folds true"
				)
			)
		case "pushed": {
			const arm = (t: 0 | 1, alias: string) =>
				core(
					[targetAs(lit.int(t, types.integer), "tag"), targetAs(col(alias, "a"), "a")],
					[table("app", "t", alias)],
					[]
				)
			return select(
				keyedSet(
					[target(col("d", "a"))],
					[derived(select(setOperation("UNION", [arm(0, "t0"), arm(1, "t1")])), "d", false)],
					[or([isIn(col("d", "tag"), [zero, one]), eq(col("d", "a"), read)])],
					"a reader of a tagged union at a conjunct every arm folds true"
				)
			)
		}
	}
}

/** A UNION of two reads of T, each at `b = 1 AND b = 2`, which its own conditions prove empty. */
export const emptyUnionStatement = (): Select => {
	const arm = (alias: string) =>
		core(
			[targetAs(col(alias, "a"), "a")],
			[table("app", "t", alias)],
			[
				eq(col(alias, "b"), lit.int(1, types.integer)),
				eq(col(alias, "b"), lit.int(2, types.integer))
			]
		)
	return select(
		keyedSet(
			[target(col("d", "a"))],
			[derived(select(setOperation("UNION", [arm("t0"), arm("t1")])), "d", false)],
			[],
			"a reader of a union every arm of which is empty"
		)
	)
}

/**
 * A refusal guard's query (write/refusal.ts sourcedRefusalGuard): a CTE w of a UNION ALL of one row over two reads of T,
 * each its rank and its a, sorted by rank then the a, its first row, read by the a. One arm is read `WHERE false`,
 * which its own conditions prove empty, the second where `secondKept` and the first where not, the other at `b = 1`.
 * The first arm names its outputs rank and detail, the union's names, and the second r2 and d2.
 */
export const collapsedGuardStatement = (secondKept: boolean): Select => {
	const arm = (names: readonly [string, string], rank: number, alias: string, empty: boolean) =>
		core(
			[targetAs(lit.int(rank, types.integer), names[0]), targetAs(col(alias, "a"), names[1])],
			[table("app", "t", alias)],
			[empty ? lit.bool(false) : eq(col(alias, "b"), lit.int(1, types.integer))]
		)
	return {
		...select(provedCore("oneRow", [target(col("w", "detail"))], [cteRef("w")], [])),
		with: {
			kind: "ctes",
			recursive: false,
			ctes: [
				{
					name: "w",
					materialized: "planner",
					query: {
						...select({
							kind: "setOp",
							op: "UNION ALL",
							rows: "oneRow",
							arms: [
								arm(["rank", "detail"], 1, "t0", secondKept),
								arm(["r2", "d2"], 2, "t1", !secondKept)
							]
						}),
						orderBy: [asc(tableCol("rank")), asc(tableCol("detail"))],
						limit: rowCount(lit.int(1, types.integer))
					}
				}
			]
		}
	}
}

/** A sorted query over a core (`coreSorts`): what its ORDER BY sorts by, beside the core's targets. */
interface CoreSort {
	readonly sortedBy: ReadonlyArray<Expr>
	readonly targets: ReadonlyArray<Expr>
}

/** Each sorted query of the bound statement over a core, at any depth of it (CoreSort). */
export const coreSorts = (bound: Select): ReadonlyArray<CoreSort> => {
	const found: Array<CoreSort> = []
	new Transform({
		...identityHooks,
		select: (q) => {
			if (q.body.kind === "core" && q.orderBy.length > 0) {
				found.push({
					sortedBy: Arr.map(q.orderBy, (item) => item.expr),
					targets: Arr.map(q.body.targets, (t) => t.expr)
				})
			}
			return q
		}
	}).statement(bound)
	return found
}

/**
 * A count of no group over a derived table of T's rows no fact of S holds at its a, read `WHERE false` at its top: the
 * level a provably false filter leaves no row (lower/conservative/expr ops.ts inMembers, the lowering's literal where
 * no fold reached the IN), over the derived table pulled up (`fenced` false) or behind OFFSET 0, which PostgreSQL never
 * pulls up (`fenced` true). PostgreSQL makes the false level's join a dummy relation (initsplan.c, a pseudoconstant of
 * the top join domain; joinrels.c restriction_is_constant_false), so it plans no read beneath it.
 */
export const falseOverDerivedStatement = (fenced: boolean): Select => {
	const inner = select(
		keyedSet(
			[targetAs(col("t1", "a"), "a")],
			[table("app", "t", "t1")],
			[
				notExists(writtenSublink, () =>
					operandSelect(
						core(
							[target(lit.int(1, types.integer))],
							[table("app", "s", "s1")],
							[eq(col("s1", "k"), col("t1", "a"))]
						)
					)
				)
			],
			"T's rows S holds no fact at"
		)
	)
	return select(
		provedCore(
			"oneRow",
			[targetAs(countStar(), "n")],
			[derived(fenced ? { ...inner, fence: "barrier" } : inner, "d", false)],
			[lit.bool(false)]
		)
	)
}

/**
 * A UNION of two fenced reads of T, each tagging its rows with a constant, `0::smallint` and `1::smallint`, and each
 * reading its own tag `IN (1, 3, 4, 2)`, as a lowering writes a reader's filter of tags into each arm with no push:
 * the tag-0 arm's conjunct folds false through its derived table's constant, so the arm is empty.
 */
export const fencedTagsStatement = (): Select => {
	const arm = (tag: 0 | 1, alias: string, inner: string) =>
		core(
			[targetAs(col(alias, "a"), "a")],
			[
				derived(
					{
						...select(
							keyedSet(
								[targetAs(lit.int(tag, types.smallint), "tag"), targetAs(col(inner, "a"), "a")],
								[table("app", "t", inner)],
								[],
								"a tagged read of T"
							)
						),
						fence: "barrier"
					},
					alias,
					false
				)
			],
			[
				isIn(col(alias, "tag"), [
					lit.int(1, types.smallint),
					lit.int(3, types.smallint),
					lit.int(4, types.smallint),
					lit.int(2, types.smallint)
				])
			]
		)
	return select(
		keyedSet(
			[target(col("d", "a"))],
			[
				derived(select(setOperation("UNION", [arm(0, "w0", "t0"), arm(1, "w1", "t1")])), "d", false)
			],
			[],
			"a reader of a union of fenced tagged reads"
		)
	)
}

/**
 * Where a read of T states an equality of two of its own columns beside what may join their class (sql/bind.ts
 * derivedEquality): a = b alone (`alone`); beside b's equality with a value, stated (`valued`), or held by every arm of
 * an OR as a NOT of `b <> $1` (`negated`) or as a row's item (`rowed`), which PostgreSQL lifts to the top as b = $1
 * (clauses.c negate_clause, parse_expr.c make_row_comparison_op, prepqual.c find_duplicate_ors), where the binding
 * reads a NOT or a row stated at the top as its equalities already (sql/bind.ts conjunctsOf), each arm beside an
 * inequality no index holds, of f or of e, so the read is whole (Binder #armed `wholly`); after b's equality with f, a
 * third column of the row, stated (`chained`) or as `b IN (f, f)`, whose two equalities PostgreSQL makes one
 * (parse_expr.c transformAExprIn, prepqual.c find_duplicate_ors) (`listed`); in a probe of T at b by S's key, a = f
 * (`probed`), or a = b, b the binding's (`bound`); and beside an EXISTS of S at b (`existing`) or a NOT EXISTS of it
 * (`excluded`), whose correlation s.k = b is its sub-select's, a level of its own, which joins no class of T's.
 */
type OwnEquality =
	| "alone"
	| "valued"
	| "negated"
	| "rowed"
	| "chained"
	| "listed"
	| "probed"
	| "bound"
	| "existing"
	| "excluded"

export const ownEqualities: Arr.NonEmptyReadonlyArray<OwnEquality> = [
	"alone",
	"valued",
	"negated",
	"rowed",
	"chained",
	"listed",
	"probed",
	"bound",
	"existing",
	"excluded"
]

/**
 * The predicate T's read asks where each place states its equality (`OwnEquality`), as printed: the equality, where its
 * class holds its two columns alone, which PostgreSQL derives again as stated (the read's a = b, the probe's a = f),
 * a sub-link's correlation joining none (the binding writes an EXISTS as a subplan, and a NOT EXISTS as one or as an
 * anti join, whose clause reading T is an outer join's, no equivalence); none where a value or a third column joins the
 * class: PostgreSQL holds the first as each member's equality with the value, the second as a chain of the members in
 * the order it meets them, here b = f then f = a, neither a = b.
 */
const ownEqualityPredicates: Readonly<Record<OwnEquality, string | undefined>> = {
	alone: '"a" = "b"',
	valued: undefined,
	negated: undefined,
	rowed: undefined,
	chained: undefined,
	listed: undefined,
	probed: '"a" = "f"',
	bound: undefined,
	existing: '"a" = "b"',
	excluded: '"a" = "b"'
}

/** The predicate T's read asks where `place` states its equality (`ownEqualityPredicates`). */
export const ownEqualityPredicate = (place: OwnEquality): string | undefined =>
	ownEqualityPredicates[place]

/** T read where `place` states an equality of its own columns (`OwnEquality`), S before it where it probes T. */
export const ownEqualityStatement = (place: OwnEquality): Select => {
	const ab = eq(col("t", "a"), col("t", "b"))
	const atS = eq(col("t", "b"), col("s", "k"))
	/** S's rows at T's b, the sub-select of `existing`'s EXISTS and `excluded`'s NOT EXISTS. */
	const sAtB: OperandSelect = operandSelect(
		keyedRead(
			[target(lit.int(1, types.integer))],
			[table("app", "s", "s")],
			[eq(col("s", "k"), col("t", "b"))]
		)
	)
	const where: Readonly<Record<OwnEquality, Arr.NonEmptyReadonlyArray<Expr>>> = {
		alone: [ab],
		valued: [ab, eq(col("t", "b"), param(1, types.integer))],
		negated: [
			ab,
			or([
				and([
					not(binary("<>", col("t", "b"), param(1, types.integer))),
					binary("<>", col("t", "f"), param(2, types.integer))
				]),
				and([
					not(binary("<>", col("t", "b"), param(1, types.integer))),
					binary("<>", col("t", "f"), param(3, types.integer))
				])
			])
		],
		rowed: [
			ab,
			or([
				and([
					compareRows("=", [
						[col("t", "b"), param(1, types.integer)],
						[col("t", "f"), param(2, types.integer)]
					]),
					binary("<>", col("t", "e"), param(4, types.integer))
				]),
				and([
					compareRows("=", [
						[col("t", "b"), param(1, types.integer)],
						[col("t", "f"), param(3, types.integer)]
					]),
					binary("<>", col("t", "e"), param(5, types.integer))
				])
			])
		],
		chained: [eq(col("t", "b"), col("t", "f")), ab],
		listed: [isIn(col("t", "b"), [col("t", "f"), col("t", "f")]), ab],
		probed: [atS, eq(col("t", "a"), col("t", "f"))],
		bound: [atS, ab],
		existing: [ab, exists(writtenSublink, () => sAtB)],
		excluded: [ab, notExists(writtenSublink, () => sAtB)]
	}
	return select(
		keyedSet(
			[target(col("t", "a"))],
			place === "probed" || place === "bound"
				? [table("app", "s", "s"), table("app", "t", "t")]
				: [table("app", "t", "t")],
			where[place],
			"a read of T at an equality of its own columns"
		)
	)
}

/**
 * A shape of an arm of an OR of T's conditions (sql/bind.ts Binder #armed), at placeholders of its own: an equality of
 * b, a column of many values (`keyed`), equalities of b and e, both of many (`paired`), and a range of e (`ranged`),
 * each the every condition of one index; b's equality beside d's, which no B-tree holds (`filtered`), or beside e's
 * inequality, which no index holds (`unequal`), each its index's in part, its second conjunct a filter past the index's
 * conditions; f's equality alone, a column of few values, which no index serves (`few`); b's equality beside e's
 * equality with a VOLATILE call (`volatile`), its index's in part, the call no index condition; b's equality beside an
 * EXISTS of S at a placeholder (`existing`), which reads no column of T, a gate of its seek, one index's whole; and b's
 * `= ANY` of an ARRAY(...) of S's keys (`arrayed`), a sublink its level fixes, one index's whole.
 */
type OrArm =
	| "keyed"
	| "paired"
	| "ranged"
	| "filtered"
	| "unequal"
	| "few"
	| "existing"
	| "volatile"
	| "arrayed"

export const orArms: Arr.NonEmptyReadonlyArray<OrArm> = [
	"keyed",
	"paired",
	"ranged",
	"filtered",
	"unequal",
	"few",
	"existing",
	"volatile",
	"arrayed"
]

/**
 * The columns the index search of each arm binds (sql/plan.ts PlanScan `index`), where one index holds its every
 * conjunct as a condition; none where its index holds it in part or no index serves it.
 */
const orArmSearches: Readonly<Record<OrArm, ReadonlyArray<string> | undefined>> = {
	keyed: ["b"],
	paired: ["b", "e"],
	ranged: ["e"],
	filtered: undefined,
	unequal: undefined,
	few: undefined,
	existing: ["b"],
	volatile: undefined,
	arrayed: ["b"]
}

/** The columns the index search of `arm` binds where one index holds it whole (`orArmSearches`). */
export const orArmSearch = (arm: OrArm): ReadonlyArray<string> | undefined => orArmSearches[arm]

/** Each arm's conjunction (`OrArm`), its placeholders from $`at`. */
const orArmAt: Readonly<Record<OrArm, (at: number) => Expr>> = {
	keyed: (at) => eq(col("t", "b"), param(at, types.integer)),
	paired: (at) =>
		and([
			eq(col("t", "b"), param(at, types.integer)),
			eq(col("t", "e"), param(at + 1, types.integer))
		]),
	ranged: (at) => binary(">", col("t", "e"), param(at, types.integer)),
	filtered: (at) =>
		and([
			eq(col("t", "b"), param(at, types.integer)),
			eq(col("t", "d"), param(at + 1, types.integer))
		]),
	unequal: (at) =>
		and([
			eq(col("t", "b"), param(at, types.integer)),
			binary("<>", col("t", "e"), param(at + 1, types.integer))
		]),
	few: (at) => eq(col("t", "f"), param(at, types.integer)),
	existing: (at) =>
		and([
			eq(col("t", "b"), param(at, types.integer)),
			exists(writtenSublink, () =>
				operandSelect(
					keyedRead(
						[target(lit.int(1, types.integer))],
						[table("app", "s", "s")],
						[eq(col("s", "k"), param(at + 1, types.integer))]
					)
				)
			)
		]),
	volatile: (at) =>
		and([
			eq(col("t", "b"), param(at, types.integer)),
			eq(
				col("t", "e"),
				qualifiedCall(
					{ kind: "qualified", schema: "app", name: "drawn", volatility: "VOLATILE" },
					[]
				)
			)
		]),
	arrayed: () => ({
		kind: "equalsAny",
		expr: col("t", "b"),
		array: arrayInside(writtenSublink, () =>
			select(keyedSet([target(col("s", "k"))], [table("app", "s", "s")], [], "S's keys"))
		),
		schema: undefined
	})
}

/**
 * T's OR of `arms` (`OrArm`), its first arm's placeholders from $1, its second's from the one after the first's last,
 * so the OR's placeholders are $1 to its highest, each one of them read, as a statement PostgreSQL prepares has them.
 */
export const armedCondition = (arms: readonly [OrArm, OrArm]): Expr => {
	const first = orArmAt[arms[0]](1)
	return or([first, orArmAt[arms[1]](exprParams(first) + 1)])
}

/** T read at its OR of `arms` (`armedCondition`). */
export const armedStatement = (arms: readonly [OrArm, OrArm]): Select =>
	select(
		keyedSet(
			[target(col("t", "a"))],
			[table("app", "t", "t")],
			[armedCondition(arms)],
			"a read of T at an OR of two arms"
		)
	)

/**
 * How a read of T beside an OR of e's arms, `e = $1` or `e > $1` then `e = $2` or `e > $2` (`soughtArms`), seeks T
 * first (sql/bind.ts besideArms): at b's equality with $3 (`equal`), b a column of many values and no key, or at b's
 * membership in ($3, $3) (`placeholders`) or in (0, 0) (`literals`), one value each written twice, which binds as that
 * value's equality (sql/build.ts isIn); or at a's equality with $3 (`key`), T's key, which finds one row at most.
 */
type ArmSeek = "equal" | "placeholders" | "literals" | "key"

export const armSeeks: Arr.NonEmptyReadonlyArray<ArmSeek> = [
	"equal",
	"placeholders",
	"literals",
	"key"
]

/**
 * An arm of `soughtStatement`'s OR: e's equality with its placeholder (`equal`), e above it (`above`), or x's equality
 * with it (`text`), a text of no byte bound and no digest, which no lookup beside the seek's equalities binds, they
 * holding no key (requests.ts undigestedTexts): qti-pie's upkeep of MatchedTitle, LangValue read at its package, path
 * and start beside an OR binding its value.
 */
type SoughtArm = "equal" | "above" | "text"

export const soughtArms: Arr.NonEmptyReadonlyArray<SoughtArm> = ["equal", "above", "text"]

/** T's OR of e's `arms`, the first at $1, the second at $2. */
const soughtCondition = (arms: readonly [SoughtArm, SoughtArm]): Expr =>
	or(
		Arr.map([arms[0], arms[1]] as const, (arm, at) => {
			switch (arm) {
				case "equal":
					return eq(col("t", "e"), param(1 + at, types.integer))
				case "above":
					return binary(">", col("t", "e"), param(1 + at, types.integer))
				case "text":
					return eq(col("t", "x"), param(1 + at, types.text))
			}
		})
	)

/** The seek `seek` states at $3, after the OR's two, as written (`written`), or as the equality it binds as. */
const seekOf = (seek: ArmSeek, written: boolean): Expr => {
	const three = param(3, types.integer)
	switch (seek) {
		case "equal":
			return eq(col("t", "b"), three)
		case "placeholders":
			return written ? isIn(col("t", "b"), [three, three]) : eq(col("t", "b"), three)
		case "literals":
			return written
				? isIn(col("t", "b"), [lit.int(0, types.integer), lit.int(0, types.integer)])
				: eq(col("t", "b"), lit.int(0, types.integer))
		case "key":
			return eq(col("t", "a"), three)
	}
}

/** T read at `seek` beside its OR of e's `arms` (`ArmSeek`, `soughtCondition`). */
export const soughtStatement = (seek: ArmSeek, arms: readonly [SoughtArm, SoughtArm]): Select =>
	select(
		keyedSet(
			[target(col("t", "a"))],
			[table("app", "t", "t")],
			[seekOf(seek, true), soughtCondition(arms)],
			"a read of T at a seek beside an OR of two arms"
		)
	)

/** `soughtStatement`'s condition, its seek the equality it binds as, which `armHeld` reads. */
export const soughtHeld = (seek: ArmSeek, arms: readonly [SoughtArm, SoughtArm]): Expr =>
	and([seekOf(seek, false), soughtCondition(arms)])

/** A row of T an OR's seeks are judged over (`armHeld`): each column's value, SQL's NULL where it holds none. */
type ArmRow = Readonly<Partial<Record<string, number>>>

/** Every row of T over the columns `armedCondition`'s arms read, b, d, e and f, each 0, 1 or NULL. */
export const armRows: ReadonlyArray<ArmRow> = Arr.flatMap([0, 1, undefined], (b) =>
	Arr.flatMap([0, 1, undefined], (d) =>
		Arr.flatMap([0, 1, undefined], (e) => Arr.map([0, 1, undefined], (f) => ({ b, d, e, f })))
	)
)

/** Every value of `armedCondition`'s four placeholders, $1 to $4, each 0 or 1. */
export const armParams: ReadonlyArray<ReadonlyArray<number>> = Arr.flatMap([0, 1], (p1) =>
	Arr.flatMap([0, 1], (p2) =>
		Arr.flatMap([0, 1], (p3) => Arr.map([0, 1], (p4) => [p1, p2, p3, p4]))
	)
)

/**
 * How a take of T in b's order, `SELECT a, b FROM T .. ORDER BY b, a LIMIT $n`, is filtered (`walkStatement`): by
 * nothing (`none`); by `e > a`, a condition of its row alone a partial index holds (`held`); by `e <> $1`, which none
 * holds (`unheld`); by S's EXISTS at `s.k = t.b` (`exists`); from `b > $2` beside `e <> $1` (`started`), and from a
 * page's seek `(b, a) > ($2, $3)` beside it (`paged`); at `e = $1` beside `d = $2`, d a column no B-tree holds
 * (`keyed`); at `e = $1` and `b <> $2` (`point`), and `b <> $3` too (`points`), from `b >= $2` at `b <> $3`
 * (`bounded`), and at `b <> $2` beside `d = $3` (`beside`); at `e = $1` and `b = $2 OR f = $3` (`arms`); and, its rows
 * DISTINCT, at `e = $1` and `b <> $2` (`distinct`).
 */
type WalkFilter =
	| "none"
	| "held"
	| "unheld"
	| "exists"
	| "started"
	| "paged"
	| "keyed"
	| "point"
	| "points"
	| "bounded"
	| "beside"
	| "arms"
	| "distinct"

export const walkFilters: Arr.NonEmptyReadonlyArray<WalkFilter> = [
	"none",
	"held",
	"unheld",
	"exists",
	"started",
	"paged",
	"keyed",
	"point",
	"points",
	"bounded",
	"beside",
	"arms",
	"distinct"
]

/** T's column `column` as the take reads it. */
const walkColumn = (column: string): Expr => col("t", column)

/** The take's integer placeholder $`at`. */
const walkAt = (at: number): Expr => param(at, types.integer)

/** The condition of the take under each filter (WalkFilter), none where it reads every row. */
const walkConditions: Readonly<Record<WalkFilter, Expr | undefined>> = {
	none: undefined,
	held: binary(">", walkColumn("e"), walkColumn("a")),
	unheld: binary("<>", walkColumn("e"), walkAt(1)),
	exists: exists(writtenSublink, () =>
		operandSelect(
			core(
				[target(lit.int(1, types.integer))],
				[table("app", "s", "s")],
				[eq(col("s", "k"), walkColumn("b"))]
			)
		)
	),
	started: and([binary(">", walkColumn("b"), walkAt(2)), binary("<>", walkColumn("e"), walkAt(1))]),
	paged: and([
		compareRows(">", [
			[walkColumn("b"), walkAt(2)],
			[walkColumn("a"), walkAt(3)]
		]),
		binary("<>", walkColumn("e"), walkAt(1))
	]),
	keyed: and([eq(walkColumn("e"), walkAt(1)), eq(walkColumn("d"), param(2, types.text))]),
	point: and([eq(walkColumn("e"), walkAt(1)), binary("<>", walkColumn("b"), walkAt(2))]),
	points: and([
		eq(walkColumn("e"), walkAt(1)),
		binary("<>", walkColumn("b"), walkAt(2)),
		binary("<>", walkColumn("b"), walkAt(3))
	]),
	bounded: and([
		eq(walkColumn("e"), walkAt(1)),
		binary(">=", walkColumn("b"), walkAt(2)),
		binary("<>", walkColumn("b"), walkAt(3))
	]),
	beside: and([
		eq(walkColumn("e"), walkAt(1)),
		binary("<>", walkColumn("b"), walkAt(2)),
		eq(walkColumn("d"), param(3, types.text))
	]),
	arms: and([
		eq(walkColumn("e"), walkAt(1)),
		or([eq(walkColumn("b"), walkAt(2)), eq(walkColumn("f"), walkAt(3))])
	]),
	distinct: and([eq(walkColumn("e"), walkAt(1)), binary("<>", walkColumn("b"), walkAt(2))])
}

/** The condition of the take under `filter` (`walkConditions`). */
export const walkCondition = (filter: WalkFilter): Expr | undefined => walkConditions[filter]

/** A case of the take: its filter (WalkFilter), and whether it states an OFFSET, `OFFSET $m`. */
export interface WalkCase {
	readonly filter: WalkFilter
	readonly offset: boolean
}

/**
 * The take of `c`: `SELECT a, b FROM T WHERE <filter> ORDER BY b, a LIMIT $n`, `OFFSET $m` where it states one, $n the
 * placeholder after its filter's and $m the one after $n (`walkLimitAt`), its rows DISTINCT under `distinct`, its LIMIT a
 * page's seek under `paged` and a take's under any other (sql/ast.ts AccessTag).
 */
export const walkStatement = (c: WalkCase): Select => {
	const orderBy = [asc(walkColumn("b")), asc(walkColumn("a"))]
	const targets = [target(walkColumn("a")), target(walkColumn("b"))] as const
	const from = [table("app", "t", "t")]
	const where = walkConditions[c.filter]
	return {
		...select(
			c.filter === "distinct"
				? distinctCore(targets, from, where === undefined ? [] : [where])
				: keyedSet(targets, from, where === undefined ? [] : [where], "a take of T in b's order")
		),
		orderBy,
		limit: orderedLimit(
			c.filter === "paged" ? "page seek" : "take seek",
			orderBy,
			param(walkLimitAt(c.filter), types.bigint)
		),
		offset: c.offset ? rowCount(param(walkLimitAt(c.filter) + 1, types.bigint)) : { kind: "none" }
	}
}

/**
 * The placeholder of the take's LIMIT under `filter`, the one after its filter's last, so the take's placeholders are $1
 * to its highest, each one of them read, as a statement PostgreSQL prepares has them; its OFFSET's is the one after it.
 */
export const walkLimitAt = (filter: WalkFilter): number => {
	const where = walkConditions[filter]
	return (where === undefined ? 0 : exprParams(where)) + 1
}

/** The values of each of the take's integer placeholders: 0, 1, 2 and NULL (`undefined`). */
const walkValues: ReadonlyArray<number | undefined> = [0, 1, 2, undefined]

/**
 * Every value of the take's integer placeholders, $1 to $3, each of `walkValues`: a NULL point, `b <> NULL`, holds of
 * no row, so a split around it reads none.
 */
export const walkParams: ReadonlyArray<ReadonlyArray<number | undefined>> = Arr.flatMap(
	walkValues,
	(p1) => Arr.flatMap(walkValues, (p2) => Arr.map(walkValues, (p3) => [p1, p2, p3]))
)

/**
 * Each scan of a bound plan's levels (sql/plan.ts scannedItems) printed: its kind, and an index's columns its search
 * binds where it binds any.
 */
export const scansOf = (plan: ReadPlan<AccessIndexRequest>): ReadonlyArray<string> => {
	const items: ReadonlyArray<PlanItem<AccessIndexRequest>> = Arr.flatMap(
		plan.levels,
		(level: PlanLevel<AccessIndexRequest>) => scannedItems(level)
	)
	return Arr.flatMap(items, (item): ReadonlyArray<string> => {
		switch (item.scan.kind) {
			case "index":
				return [
					Arr.isReadonlyArrayNonEmpty(item.scan.bound)
						? `${item.scan.kind} at ${Arr.join(item.scan.bound, ",")}`
						: item.scan.kind
				]
			case "bitmap":
				return Arr.map(item.scan.searches, (search) =>
					Arr.isReadonlyArrayNonEmpty(search.bound)
						? `${item.scan.kind} at ${Arr.join(search.bound, ",")}`
						: item.scan.kind
				)
			case "seq":
			case "tid":
			case "catalog":
				return [item.scan.kind]
			case "rows":
			case "input":
			case "produced":
				return []
		}
	})
}

/**
 * Each index request of a bound plan (sql/plan.ts planRequests) printed: its relation, its use, its keys, how many of
 * them its lookups fix, and its partial index's predicate where it asks one.
 */
export const requestsOf = (plan: ReadPlan<AccessIndexRequest>): ReadonlyArray<string> =>
	Arr.map(
		planRequests(plan),
		(r) =>
			`${r.relation} ${r.use} ${Arr.join(
				Arr.map(keysInOrder(r.keys), (k) => keyTermText(k.column)),
				","
			)} fixed ${String(r.keys.equality.length)}${r.rows.kind === "every" ? "" : ` where ${r.rows.predicate.text}`}`
	)

/**
 * How the take reads T under a filter (WalkFilter), as the specification says (sql/bind.ts Binder tableEntry): its
 * plan's scans (`scansOf`) and index requests (`requestsOf`), in no order, and the seeks its read is split into, each
 * taking its own rows where `takes` (`seekTakes`), one the level's own read where it is no split.
 */
interface WalkRead {
	readonly scans: ReadonlyArray<string>
	readonly requests: ReadonlyArray<string>
	readonly seeks: number
	readonly takes: boolean
}

/** A walk split into `seeks` seeks, each a search of T's index (e, b, a) at e that takes its own rows. */
const pointedWalk = (seeks: number): WalkRead => ({
	scans: Array.from({ length: seeks }, () => "index at e"),
	requests: Array.from({ length: seeks }, () => "T take seek e,b,a fixed 1"),
	seeks,
	takes: true
})

/**
 * The read of the take under each filter (WalkRead): T walked in b's order through its index (b, a), one read, where no
 * condition is a filter of the walk's entries (`none`), its partial index of `e > a` holding its one (`held`), from a
 * bound of b (`started`) or a page's seek (`paged`, a fenced walk of its own, a take of the index under a LIMIT no read
 * reaches: sql/bind.ts `unreachedLimit`), and its index (e, b, a) at `e = $1` (`keyed`), each a filter
 * its index condition starts or fixes, and beside an existence test alone (`exists`, S read at its key for each row it
 * walks); T read whole, a filter of every row, where no condition bounds a walk beside its filter (`unheld`); split into a walk of each gap between its points
 * (`point`, `points`, `bounded`, `beside`) and of each arm of its OR (`arms`), each taking its own rows; and a DISTINCT
 * level's range of (e, b) split into a seek of each gap, which take none (`distinct`).
 */
export const walkReads: Readonly<Record<WalkFilter, WalkRead>> = {
	none: { scans: ["index"], requests: ["T take seek b,a fixed 0"], seeks: 1, takes: false },
	held: {
		scans: ["index"],
		requests: ['T take seek b,a fixed 0 where "e" > "a"'],
		seeks: 1,
		takes: false
	},
	unheld: { scans: ["seq"], requests: [], seeks: 1, takes: false },
	exists: {
		scans: ["index at k", "index"],
		requests: ["S key lookup k fixed 1", "T take seek b,a fixed 0"],
		seeks: 1,
		takes: false
	},
	started: { scans: ["index"], requests: ["T take seek b,a fixed 0"], seeks: 1, takes: false },
	paged: { scans: ["index"], requests: ["T take seek b,a fixed 0"], seeks: 1, takes: false },
	keyed: { scans: ["index at e"], requests: ["T take seek e,b,a fixed 1"], seeks: 1, takes: false },
	point: pointedWalk(2),
	points: pointedWalk(3),
	bounded: pointedWalk(2),
	beside: pointedWalk(2),
	arms: {
		scans: ["index at b,e", "index at e,f"],
		requests: ["T take seek b,e,a fixed 2", "T take seek e,f,b,a fixed 2"],
		seeks: 2,
		takes: true
	},
	distinct: {
		scans: ["index at e,b", "index at e,b"],
		requests: ["T range e,b fixed 1", "T range e,b fixed 1"],
		seeks: 2,
		takes: false
	}
}

/**
 * What a seek of a split read takes of its own (sql/bind.ts Binder tableEntry `taking`): the columns its ORDER BY reads,
 * in order, and its LIMIT as printed, none where it states none.
 */
export interface SeekTake {
	readonly orderBy: ReadonlyArray<string>
	readonly limit: string | undefined
}

/**
 * What the seek `body` takes (SeekTake): the first query down its derived tables that orders or limits its rows, each
 * order item a column's name; none where none does.
 */
const seekTake = (body: OperandBody): SeekTake => {
	switch (body.kind) {
		case "select":
			return Arr.isReadonlyArrayNonEmpty(body.orderBy) || body.limit.kind === "count"
				? {
						orderBy: Arr.map(body.orderBy, (item) =>
							item.expr.kind === "column" ? item.expr.column : printExpr(item.expr)
						),
						limit: body.limit.kind === "all" ? undefined : printExpr(body.limit.count)
					}
				: seekTake(body.body)
		case "core": {
			const [item] = body.from
			return item?.kind === "derived" ? seekTake(item.query) : { orderBy: [], limit: undefined }
		}
		case "setOp":
			return { orderBy: [], limit: undefined }
	}
}

/**
 * What each seek of a bound level of T takes (`seekTake`): each arm of the UNION ALL its FROM's derived table reads;
 * none where its FROM reads T itself.
 */
export const seekTakes = (bound: Select): ReadonlyArray<SeekTake> => {
	const body = bound.body
	if (body.kind !== "core") {
		return []
	}
	const [item] = body.from
	return item?.kind === "derived" && item.query.body.kind === "setOp"
		? Arr.map(item.query.body.arms, seekTake)
		: []
}

/**
 * A cast of T's e a chain states (castChainStatement): to e's own domain, to its base type, to another domain over the
 * base, to a wider integer, each of which keeps e's value, or to numeric, a conversion.
 */
type CastStep = "own" | "base" | "other" | "widened" | "converted"

export const castSteps: Arr.NonEmptyReadonlyArray<CastStep> = [
	"own",
	"base",
	"other",
	"widened",
	"converted"
]

const castStepType: Readonly<Record<CastStep, TypeRef>> = {
	own: eDomain,
	base: types.integer,
	other: eOther,
	widened: types.bigint,
	converted: types.numeric
}

/**
 * Where a cast chain of T's e is compared (castChainStatement): in T's own level, `level`; of the output a derived table
 * fenced by OFFSET 0 delivers it as, `fenced`, the reader's conjunct moved beneath the fence (sql/bind.ts pushedInto);
 * or in the ON of T's LEFT JOIN, `joined`, T's own condition, which the binding never hoists into a level's WHERE, so
 * only the whole statement's comparisons (sql/bind.ts uncastStatement), never a level's (Binder `#uncast`), reach it.
 */
type CastPlace = "level" | "fenced" | "joined"

/**
 * T read at T's e under the casts `steps`, innermost first, equal to `value`, where `place` states the comparison: a
 * level of T, of a fenced derived table's output delivering the chain as `x`, or a LEFT JOIN of T to the rows the value
 * comes with, S's or the derived table's delivering it.
 */
export const castChainStatement = (
	steps: ReadonlyArray<CastStep>,
	place: CastPlace,
	value: ComparedValue
): Select => {
	const chain = Arr.reduce(steps, col("t", "e"), (e, step) => cast(e, castStepType[step]))
	const compared =
		value === "integer"
			? lit.int(7, types.integer)
			: value === "other"
				? param(1, eOther)
				: col("p", "v")
	/** A fenced derived table delivering $1 typed `app.e_other` as `v`, where the value is read through one. */
	const delivering: ReadonlyArray<FromSource> =
		value === "derived"
			? [
					derived(
						{
							...operandSelect(keyedRead([targetAs(param(1, eOther), "v")], [], [])),
							fence: "barrier"
						},
						"p",
						false
					)
				]
			: []
	if (place === "joined") {
		const joined: FromItem = {
			kind: "joins",
			first: delivering[0] ?? table("app", "s", "s"),
			steps: [{ kind: "left", source: table("app", "t", "t"), on: eq(chain, compared) }]
		}
		return select(
			keyedSet([target(col("t", "a"))], [joined], [], "a left join of T at a cast of e")
		)
	}
	if (place === "level") {
		return select(
			keyedSet(
				[target(col("t", "a"))],
				[...delivering, table("app", "t", "t")],
				[eq(chain, compared)],
				"a level of T at a cast of e"
			)
		)
	}
	const inner: OperandSelect = {
		...operandSelect(
			keyedRead([target(col("t", "a")), targetAs(chain, "x")], [table("app", "t", "t")], [])
		),
		fence: "barrier"
	}
	return select(
		keyedSet(
			[target(col("d", "a"))],
			[...delivering, derived(inner, "d", false)],
			[eq(col("d", "x"), compared)],
			"a level of T's fenced rows at a cast of e"
		)
	)
}

/**
 * What a cast chain of T's e is compared with: the literal 7, an integer; the placeholder $1 typed `app.e_other`; or a
 * fenced derived table's output delivering that placeholder, typed by what delivers it (sql/uncast.ts `delivered`).
 */
type ComparedValue = "integer" | "other" | "derived"

/**
 * Whether every cast of `steps` keeps e's value and raises nothing at a value e holds, compared with `value`
 * (sql/uncast.ts): each to e's own domain, its base or a wider integer, or to `app.e_other`, whose CHECK e's own domain
 * does not imply, only where the value it is compared with is typed `app.e_other`; none a conversion to numeric.
 */
export const keepsValue = (steps: ReadonlyArray<CastStep>, value: ComparedValue): boolean =>
	!steps.includes("converted") && (value !== "integer" || !steps.includes("other"))

/**
 * T read at T's g, a double precision, cast to integer, which rounds it, equal to a value typed integer: the
 * placeholder $1 where `placeholder`, else the literal 2.
 */
export const roundedStatement = (placeholder: boolean): Select =>
	select(
		keyedSet(
			[target(col("t", "a"))],
			[table("app", "t", "t")],
			[
				eq(
					cast(col("t", "g"), types.integer),
					placeholder ? param(1, types.integer) : lit.int(2, types.integer)
				)
			],
			"a level of T at a rounding of g"
		)
	)

/**
 * Whether PostgreSQL reads T's e under the casts `steps` as e itself, so its B-tree serves the equality: each a cast to
 * the type the value has, of which its parser makes no node, e's own domain while no cast has relabeled it, or a
 * domain's relabel to its base, and its base after; never a cast of the base back up to a domain, to another domain, to
 * a wider integer or to numeric, each a conversion (PostgreSQL 19.0's EXPLAIN over a B-tree of a domain-typed column:
 * `c::d1 = $1` and `c::text = $1` an index scan, `c::d2 = $1`, `(c::text)::d1 = $1` and `n::int8 = $1` of an int4 n a
 * sequential one).
 */
export const readsAsColumn = (steps: ReadonlyArray<CastStep>): boolean => {
	let based = false
	for (const step of steps) {
		if (step === "base") {
			based = true
		} else if (step !== "own" || based) {
			return false
		}
	}
	return true
}

/** How a world view's reader compares its output `x` with 7 (castWorldRead): an equality, or a range. */
type WorldComparison = "equality" | "range"

/** Each comparison a world view's reader states. */
export const worldComparisons: Arr.NonEmptyReadonlyArray<WorldComparison> = ["equality", "range"]

/**
 * A reader of a world view over T whose definition delivers T's e under the casts `steps` as `x`, at `x = 7` or at
 * `x > 7` (`comparison`), and the catalog that holds the view, `app.t_cast_world`: PostgreSQL pushes the reader's
 * conjunct past the view's barrier into the installed text as it stands, the casts with it (sql/bind.ts `#world`), so
 * the binding binds T's read where PostgreSQL reads the pushed conjunct as e, through the casts it makes no conversion
 * of (`relabeled`), an equality's binding (`keyOf`) and a range's key (`rangedKeyOf`) alike.
 */
export const castWorldRead = (
	steps: ReadonlyArray<CastStep>,
	comparison: WorldComparison
): { readonly statement: Select; readonly catalog: ReadCatalog } => {
	const chain = Arr.reduce(steps, col("t", "e"), (e, step) => cast(e, castStepType[step]))
	const definition = select(
		keyedSet(
			[target(col("t", "a")), targetAs(chain, "x")],
			[table("app", "t", "t")],
			[],
			"T's world under casts"
		)
	)
	const body = bindView(definition, 1, tablesOnly)
	const view: BindView = {
		kind: "world",
		view: {
			name: { schema: "app", name: "t_cast_world" },
			prepared: body.prepared,
			ordinal: 1,
			minted: body.minted,
			columns: ["a", "x"],
			leaky: new Set(),
			instance: (k) => ({ name: { schema: "app", name: `t_cast_world__${k}` }, ordinal: k })
		}
	}
	return {
		statement: select(
			keyedSet(
				[target(col("w", "a"))],
				[table("app", "t_cast_world", "w")],
				[binary(comparison === "equality" ? "=" : ">", col("w", "x"), lit.int(7, types.integer))],
				"a reader of T's world at x"
			)
		),
		catalog: {
			...tablesOnly,
			view: (key) => (key === nameKey({ schema: "app", name: "t_cast_world" }) ? view : undefined)
		}
	}
}

/** The value a reader's equality fixes an output at (`throughOutputStatement`): a placeholder, or a literal. */
export type ThroughOutput = "placeholder" | "literal"

/** Each value a reader fixes the output at. */
export const throughOutputs: Arr.NonEmptyReadonlyArray<ThroughOutput> = ["placeholder", "literal"]

/**
 * A reader's equality of an output its LATERAL derived table's query fixes at an earlier entry's column: d, T's groups
 * by b, then l, T's rows at d's b fenced (OFFSET 0), whose b its query fixes at d.b, the level equating l.b with a value
 * it fixes, `$1` or 7. Read through l's fix, the equality is d.b's, which binds d's read of T at b.
 */
export const throughOutputStatement = (value: ThroughOutput): Select => {
	const groups: OperandSelect = operandSelect(
		grouped(core([target(col("t", "b"))], [table("app", "t", "t")], []), [col("t", "b")])
	)
	const rows: OperandSelect = {
		...operandSelect(
			keyedRead(
				[target(col("u", "a")), target(col("u", "b"))],
				[table("app", "t", "u")],
				[eq(col("u", "b"), col("d", "b"))]
			)
		),
		fence: "barrier"
	}
	return select(
		keyedSet(
			[target(col("l", "a"))],
			[derived(groups, "d", false), derived(rows, "l", true)],
			[
				eq(
					col("l", "b"),
					value === "placeholder" ? param(1, types.integer) : lit.int(7, types.integer)
				)
			],
			"a read of T's rows at its groups' b, the reader fixing their b"
		)
	)
}

/**
 * Where a join pairs two items at a column no hash class serves: T's rows joined to T's groups by v, its vector,
 * through pgvector's `=` (`groups`), no key of T holding v; two scans of a MATERIALIZED CTE of T's v at that `=`
 * (`scans`); or two scans of a MATERIALIZED CTE of T's m, its money domain, at the builtin `=` (`money`), which
 * PostgreSQL marks mergeable and never hashable (pg_operator `oprcanhash` false), read at the aliases the binding mints;
 * or T's rows joined by v to the groups of a MATERIALIZED CTE of T's v (`cteGroups`), whose scan no index reaches.
 */
export type VectorJoin = "groups" | "scans" | "money" | "cteGroups"

/** Each join at a column no hash class serves. */
export const vectorJoins: Arr.NonEmptyReadonlyArray<VectorJoin> = [
	"groups",
	"scans",
	"money",
	"cteGroups"
]

/** pgvector's `=` of `left` and `right`. */
const vectorEq = (left: Expr, right: Expr): Expr => ({
	kind: "binary",
	op: "=",
	left,
	right,
	schema: "vector_ext"
})

/** The read of a join at a vector (VectorJoin). */
export const vectorJoinStatement = (join: VectorJoin): Select => {
	if (join === "groups") {
		const groups: OperandSelect = operandSelect(
			grouped(
				core([target(col("t", "v")), targetAs(countStar(), "n")], [table("app", "t", "t")], []),
				[col("t", "v")]
			)
		)
		return select(
			keyedSet(
				[target(col("g", "n"))],
				[table("app", "t", "x"), derived(groups, "g", false)],
				[vectorEq(col("g", "v"), col("x", "v"))],
				"a read of T's rows joined to T's groups by v"
			)
		)
	}
	if (join === "cteGroups") {
		const vectors = operandSelect(
			keyedSet(
				[target(col("t", "a")), target(col("t", "v"))],
				[table("app", "t", "t")],
				[],
				"T's v by its key"
			)
		)
		const scan = definedCte("t_vectors", ["a", "v"], vectors)
		const groups: OperandSelect = operandSelect(
			grouped(
				core([target(col("c", "v")), targetAs(countStar(), "n")], [definedRefAs(scan, "c")], []),
				[col("c", "v")]
			)
		)
		return {
			...select(
				keyedSet(
					[target(col("g", "n"))],
					[table("app", "t", "x"), derived(groups, "g", false)],
					[vectorEq(col("g", "v"), col("x", "v"))],
					"a read of T's rows joined to the groups of a CTE of T's v by v"
				)
			),
			with: {
				kind: "ctes",
				recursive: false,
				ctes: [{ name: "t_vectors", materialized: "MATERIALIZED", query: vectors }]
			}
		}
	}
	const column = join === "money" ? "m" : "v"
	const scanned = operandSelect(
		keyedSet(
			[target(col("t", "a")), target(col("t", column))],
			[table("app", "t", "t")],
			[],
			`T's ${column} by its key`
		)
	)
	const rows = definedCte("t_scanned", ["a", column], scanned)
	return {
		...select(
			keyedSet(
				[target(col("l", "a")), target(col("r", "a"))],
				[definedRefAs(rows, "l"), definedRefAs(rows, "r")],
				[
					join === "money"
						? eq(col("l", "m"), col("r", "m"))
						: vectorEq(col("l", "v"), col("r", "v"))
				],
				`two scans of T's ${column} joined by it`
			)
		),
		with: {
			kind: "ctes",
			recursive: false,
			ctes: [{ name: "t_scanned", materialized: "MATERIALIZED", query: scanned }]
		}
	}
}

/**
 * How a derived table's second read of T meets its first (`pairStatement`): at T's key a, by the first read's b
 * (`keyed`), one row for each of the first's; at b, of many values, no key (`unkeyed`), the rows its index finds at the
 * first's b; or at f alone, of few values (`few`), a roster code's share of T, which no index search bounds.
 */
export type PairJoin = "keyed" | "unkeyed" | "few"

/** Each way the second read meets the first. */
export const pairJoins: Arr.NonEmptyReadonlyArray<PairJoin> = ["keyed", "unkeyed", "few"]

/**
 * A read of S joined at g.a = s.k to g, two reads of T behind a fence (OFFSET 0), which PostgreSQL pulls up no query
 * past: t, which the join binds at its key a, and u, at its key a or at b by t's b (PairJoin).
 */
export const pairStatement = (join: PairJoin): Select => {
	const pair: OperandSelect = {
		...operandSelect(
			keyedSet(
				[target(col("t", "a")), targetAs(col("u", "a"), "ua")],
				[table("app", "t", "t"), table("app", "t", "u")],
				[
					join === "few"
						? eq(col("u", "f"), col("t", "f"))
						: eq(col("u", join === "keyed" ? "a" : "b"), col("t", "b"))
				],
				"two reads of T, the second at the first's b"
			)
		),
		fence: "barrier"
	}
	return select(
		keyedSet(
			[target(col("g", "ua"))],
			[table("app", "s", "s"), derived(pair, "g", false)],
			[eq(col("g", "a"), col("s", "k"))],
			"a read of S joined to two reads of T"
		)
	)
}

/**
 * How S is read before T's groups (`afterOneRowStatement`): at its key k = $1 (`key`), one row; at its w = $1
 * (`seek`), the rows one index search reaches; or whole (`whole`).
 */
export type DriverRead = "key" | "seek" | "whole"

/** Each way S is read before the groups. */
export const driverReads: Arr.NonEmptyReadonlyArray<DriverRead> = ["key", "seek", "whole"]

/**
 * A read of S (DriverRead) joined to T's groups by b, no key of T, at g.b = s.w, or at g.b = s.k where S is sought at w.
 */
export const afterOneRowStatement = (driver: DriverRead): Select => {
	const groups: OperandSelect = operandSelect(
		grouped(
			core([target(col("t", "b")), targetAs(countStar(), "n")], [table("app", "t", "t")], []),
			[col("t", "b")]
		)
	)
	return select(
		keyedSet(
			[target(col("g", "n"))],
			[table("app", "s", "s"), derived(groups, "g", false)],
			[
				and(
					driver === "seek"
						? [eq(col("g", "b"), col("s", "k")), eq(col("s", "w"), param(1, types.integer))]
						: [
								eq(col("g", "b"), col("s", "w")),
								...(driver === "key" ? [eq(col("s", "k"), param(1, types.integer))] : [])
							]
				)
			],
			"a read of S joined to T's groups by b"
		)
	)
}

/**
 * What a case binds a read at (ReachCase `bound`): T at f alone, of few values (`few`); T at b, of many values, and f
 * (`many`); T at its key a and f (`key`); or Q at its key c, a roster's code, of few values alone (`fewKey`).
 */
export type ReachBound = "few" | "many" | "key" | "fewKey"

/**
 * A read bound by equalities (ReachCase `bound`) to an earlier item's row, S's (`driven`), or to literals its level fixes
 * (`fixed`).
 */
export interface ReachCase {
	readonly by: "driven" | "fixed"
	readonly bound: ReachBound
}

/** Every case of a read bound by columns of few values alone, of many, or of a key (ReachCase). */
export const reachCases: Arr.NonEmptyReadonlyArray<ReachCase> = [
	{ by: "driven", bound: "few" },
	{ by: "driven", bound: "many" },
	{ by: "driven", bound: "key" },
	{ by: "driven", bound: "fewKey" },
	{ by: "fixed", bound: "few" },
	{ by: "fixed", bound: "many" },
	{ by: "fixed", bound: "key" },
	{ by: "fixed", bound: "fewKey" }
]

/** The relation and the columns a case binds (ReachBound), each with the column of S that drives it. */
const reachBinds = (
	bound: ReachBound
): {
	readonly name: "t" | "q"
	readonly columns: Arr.NonEmptyReadonlyArray<readonly [string, "k" | "w"]>
} => {
	switch (bound) {
		case "few":
			return { name: "t", columns: [["f", "w"]] }
		case "many":
			return {
				name: "t",
				columns: [
					["b", "k"],
					["f", "w"]
				]
			}
		case "key":
			return {
				name: "t",
				columns: [
					["a", "k"],
					["f", "w"]
				]
			}
		case "fewKey":
			return { name: "q", columns: [["c", "w"]] }
	}
}

/**
 * The read of a case (ReachCase): T or Q bound at its columns (`reachBinds`), each equated to S's column after it in a
 * level reading S first (`driven`), or to a literal (`fixed`), 1 for a column of few values, 7 for one of many.
 */
export const reachStatement = (c: ReachCase): Select => {
	const { name, columns } = reachBinds(c.bound)
	const few = (column: string) => column === "f" || column === "c"
	return select(
		keyedSet(
			[target(col(name, columns[0][0]))],
			c.by === "driven"
				? [table("app", "s", "s"), table("app", name, name)]
				: [table("app", name, name)],
			Arr.map(columns, ([column, driving]) =>
				eq(
					col(name, column),
					c.by === "driven"
						? col("s", driving)
						: few(column)
							? lit.int(1, types.smallint)
							: lit.int(7, types.integer)
				)
			),
			`a read of ${name} bound ${c.by} at ${Arr.join(
				Arr.map(columns, ([column]) => column),
				" and "
			)}`
		)
	)
}

/** How a read a case binds reaches its rows (`reachedOf`): a probe's or no probe's, and its index requests. */
export interface Reached {
	readonly probe: boolean
	readonly requests: ReadonlyArray<string>
}

/** Whether the bound statement reads a stored relation through a probe, and the index requests its plan asks. */
export const reachedOf = (bound: BoundStatement<Select>): Reached => {
	let probe = false
	new Transform({
		...identityHooks,
		fromSource: (s) => {
			probe ||= s.kind === "probe"
			return s
		}
	}).statement(bound.statement)
	return { probe, requests: requestsOf(bound.plan) }
}

/**
 * A read of X's world view, `app.x_world`, whose body reads X at a search document's match beside a bound of its a,
 * `x.s @@ plainto_tsquery('q') AND x.a > 0`, delivering k and a: read at `w.k = $1` where `restricted`, a leakproof
 * equality PostgreSQL pushes past the view's barrier onto X's key, else at no condition.
 */
export const searchWorldRead = (
	restricted: boolean
): { readonly statement: Select; readonly catalog: ReadCatalog } => {
	const definition = select(
		keyedSet(
			[target(col("x", "k")), target(col("x", "a"))],
			[table("app", "x", "x")],
			[
				binary("@@", col("x", "s"), call("plainto_tsquery", [lit.text("q", types.text)])),
				binary(">", col("x", "a"), lit.int(0, types.integer))
			],
			"X's world at a match"
		)
	)
	const body = bindView(definition, 1, tablesOnly)
	const view: BindView = {
		kind: "world",
		view: {
			name: { schema: "app", name: "x_world" },
			prepared: body.prepared,
			ordinal: 1,
			minted: body.minted,
			columns: ["k", "a"],
			leaky: new Set(),
			instance: (k) => ({ name: { schema: "app", name: `x_world__${k}` }, ordinal: k })
		}
	}
	return {
		statement: select(
			keyedSet(
				[target(col("w", "a"))],
				[table("app", "x_world", "w")],
				restricted ? [eq(col("w", "k"), param(1, types.integer))] : [],
				"a reader of X's world"
			)
		),
		catalog: {
			...tablesOnly,
			view: (key) => (key === nameKey({ schema: "app", name: "x_world" }) ? view : undefined)
		}
	}
}

/**
 * A reader of T's world view at its column wa, which delivers T's a: `w.wa + 1 = $1` where `computed`, the view's
 * column under int4pl, no leakproof function, else `w.wa = $1 + 1`, the column bare beside a computed placeholder.
 */
export const barrierReaderStatement = (computed: boolean): Select => {
	const wa = col("w", "wa")
	const one = lit.int(1, types.integer)
	return select(
		keyedSet(
			[target(col("w", "wb"))],
			[table("app", "t_world", "w")],
			[
				computed
					? eq(binary("+", wa, one), param(1, types.integer))
					: eq(wa, binary("+", param(1, types.integer), one))
			],
			"a reader of T's world at wa"
		)
	)
}

/**
 * A take of T in b's order, `ORDER BY b, a LIMIT $1`, at a comparison of its e with a sublink of the MATERIALIZED CTE
 * `rv` of S's keys at its b, `t.e > (SELECT rv.k FROM rv WHERE rv.k = t.b)`, the sublink's FROM naming the CTE by an
 * alias of its own, `rv AS y`, where `aliased`, else by its name alone.
 */
export const sublinkCteStatement = (aliased: boolean): Select => {
	const reader = aliased ? "y" : "rv"
	const orderBy = [asc(col("t", "b")), asc(col("t", "a"))]
	return {
		...select(
			keyedSet(
				[target(col("t", "a")), target(col("t", "b"))],
				[table("app", "t", "t")],
				[
					binary(
						">",
						col("t", "e"),
						subquery(writtenSublink, () =>
							operandSelect(
								core(
									[target(col(reader, "k"))],
									[aliased ? cteRefAs("rv", "y") : cteRef("rv")],
									[eq(col(reader, "k"), col("t", "b"))]
								)
							)
						)
					)
				],
				"a take of T its e's comparison with a sublink of a CTE filters"
			)
		),
		orderBy,
		limit: orderedLimit("take seek", orderBy, param(1, types.bigint)),
		with: {
			kind: "ctes",
			recursive: false,
			ctes: [
				{
					name: "rv",
					materialized: "MATERIALIZED",
					query: operandSelect(core([target(col("s", "k"))], [table("app", "s", "s")], []))
				}
			]
		}
	}
}

/**
 * A take of T, `SELECT a FROM T WHERE <condition> ORDER BY <order> LIMIT $n`, $n the placeholder after its condition's, of each walk the take seeks
 * (`WalkShape`): `b IN ($1, $2) ORDER BY a, b`, a membership behind the order's first column (`behind`);
 * `v = $1 AND a > $2 ORDER BY v, a`, a vector's equality leading the order before a range of its next column
 * (`led`); `v = $1 ORDER BY a, v`, a vector's equality the order names after another column (`named`).
 */
export type WalkShape = "behind" | "led" | "named"

/** The take of T of the walk `shape` (WalkShape). */
export const walkShapeStatement = (shape: WalkShape): Select => {
	const integer = (at: number) => param(at, types.integer)
	const [where, order] =
		shape === "behind"
			? [isIn(col("t", "b"), [integer(1), integer(2)]), ["a", "b"]]
			: shape === "led"
				? [and([eq(col("t", "v"), integer(1)), binary(">", col("t", "a"), integer(2))]), ["v", "a"]]
				: [eq(col("t", "v"), integer(1)), ["a", "v"]]
	const orderBy = Arr.map(order, (c) => asc(col("t", c)))
	const count = param(exprParams(where) + 1, types.bigint)
	return {
		...select(
			keyedSet(
				[target(col("t", "a"))],
				[table("app", "t", "t")],
				[where],
				"a take of T a walk reads"
			)
		),
		orderBy,
		limit: orderedLimit("take seek", orderBy, count)
	}
}

/**
 * A level of T beside S after it, `T, S WHERE t.b::text = $1 AND t.a::text = s.w::text`: two computed keys of T whose
 * values no bound sizes, which a hash index holds one alone, the one of the least text, a's, equated with a column of S,
 * the later item, and b's with a placeholder its level fixes.
 */
export const laterComputedKeyStatement = (): Select =>
	select(
		keyedSet(
			[target(col("t", "a")), target(col("s", "k"))],
			[table("app", "t", "t"), table("app", "s", "s")],
			[
				eq(cast(col("t", "b"), types.text), param(1, types.text)),
				eq(cast(col("t", "a"), types.text), cast(col("s", "w"), types.text))
			],
			"T beside S at two computed texts, the least of them equated with S's"
		)
	)

/**
 * A read of T joined to S's groups by S's key, `g.k = t.b`, the groups a derived table PostgreSQL plans apart (its
 * GROUP BY), the condition stated in the join's ON where `inOn`, `T JOIN (<groups>) AS g ON g.k = t.b`, else in the
 * level's WHERE: pushed in, it binds S's key whole, so each row of T reads its one group.
 */
export const joinedGroupsStatement = (inOn: boolean): Select => {
	const counted = operandSelect(
		grouped(
			core([target(col("s", "k")), targetAs(countStar(), "n")], [table("app", "s", "s")], []),
			[col("s", "k")]
		)
	)
	const groups = derived(counted, "g", false)
	const t = table("app", "t", "t")
	const on = eq(col("g", "k"), col("t", "b"))
	return select(
		keyedSet(
			[target(col("t", "a")), target(col("g", "n"))],
			inOn
				? [{ kind: "joins", first: t, steps: [{ kind: "on", source: groups, on }] }]
				: [t, groups],
			inOn ? [] : [on],
			"a read of T joined to S's groups by S's key"
		)
	)
}

/** A DELETE of T at a tuple id `$1`, `DELETE FROM app.t AS t WHERE t.ctid = $1`: an upkeep's removal of one stale row. */
export const tidDeleteStatement: Delete = {
	kind: "delete",
	with: { kind: "none" },
	table: { schema: "app", name: "t" },
	alias: "t",
	using: [],
	where: [eq(col("t", "ctid"), param(1, types.tid))],
	returning: []
}

/**
 * A read of U beside the UNION of T's a headed 1 and S's k headed 2, a derived table fenced apart, at `d.h = 3`: a
 * conjunct that excludes every arm of the query it reads.
 */
export const excludedUnionStatement = (): Select => {
	const arm = (h: number, t: string, c: string) =>
		keyedSet(
			[targetAs(col(t, c), "x"), targetAs(lit.int(h, types.integer), "h")],
			[table("app", t, t)],
			[],
			`${t}'s ${c} headed ${String(h)}`
		)
	const union = {
		...operandSelect(setOperation("UNION", [arm(1, "t", "a"), arm(2, "s", "k")])),
		fence: "apart" as const
	}
	return select(
		keyedSet(
			[target(col("d", "x"))],
			[table("app", "u", "u"), derived(union, "d", false)],
			[eq(col("d", "h"), lit.int(3, types.integer))],
			"U beside a union no arm of which its conjunct admits"
		)
	)
}

/** The shape of a take over a fenced projection (`foldedTakeStatement`). */
export type FoldedTake = "ordered" | "distinct" | "unordered"

/**
 * A take of T's a through a fenced projection, `SELECT d.a FROM (<projection>) AS d`: an ordered take of k of a plain
 * projection at f (`ordered`); an ordered take of one row of a DISTINCT projection at b (`distinct`); and a take of one
 * row in no order of that DISTINCT projection (`unordered`).
 */
export const foldedTakeStatement = (shape: FoldedTake): Select => {
	const inner =
		shape === "ordered"
			? keyedSet(
					[target(col("t", "a")), target(col("t", "b"))],
					[table("app", "t", "t")],
					[eq(col("t", "f"), param(1, types.smallint))],
					"T at f"
				)
			: distinctCore(
					[target(col("t", "a"))],
					[table("app", "t", "t")],
					[eq(col("t", "b"), param(1, types.integer))]
				)
	const projection = { ...operandSelect(inner), fence: "apart" as const }
	const orderBy = shape === "unordered" ? [] : [asc(col("d", "a"))]
	const count = shape === "ordered" ? param(2, types.bigint) : lit.int(1, types.bigint)
	return {
		...select(
			keyedSet(
				[target(col("d", "a"))],
				[derived(projection, "d", false)],
				[],
				"a take of a projection"
			)
		),
		orderBy,
		limit: shape === "unordered" ? rowCount(count) : orderedLimit("take seek", orderBy, count)
	}
}

/**
 * A DO block's one statement, a FOUND probe (sql/build.ts whenFound) of T's a at f = 1, its query ordered by a and
 * limited to 3 rows where `limited`, a query PostgreSQL plans as a level of its own under the probe's alias, else bare.
 */
export const foundProbeBlock = (limited: boolean): PlBlock => {
	const query = operandSelect(
		keyedSet(
			[target(col("t", "a"))],
			[table("app", "t", "t")],
			[eq(col("t", "f"), lit.int(1, types.smallint))],
			"T at f"
		)
	)
	return {
		declare: [],
		body: [
			whenFound(
				limited
					? { ...query, orderBy: [asc(col("t", "a"))], limit: rowCount(lit.int(3, types.bigint)) }
					: query,
				[{ kind: "raise", message: "a row of T at f", using: [] }]
			)
		]
	}
}
