/**
 * The physical binding: the one pass that turns a statement as the lowering and the builders state it, its reads
 * logical (FromSource `table`, the WHERE and ON its levels state), into the statement PostgreSQL is sent, every read of a
 * stored relation stating how it is reached, and the plan (sql/plan.ts ReadPlan) the same pass proved, whose advice
 * (sql/advice.ts) holds PostgreSQL to it. Logical reads, then the logical rewrites (sql/print-once.ts printedOnce, the
 * CTEs PostgreSQL inlines printed in place and the sub-queries it pulls up flattened, and sql/print.ts foldedCore, the
 * pass-through projections folded), then this pass, then the same-row fold of the bound statement and its plan
 * (sql/same-row.ts sameRowBound), then codegen: the bound statement (`BoundStatement`) is the only form anything prints
 * or plans from, and no analysis reads a binding back off printed SQL.
 *
 * Level by level, as PostgreSQL plans them, each read of a stored table becomes:
 * - a seek (FromSource `read`, LevelAccess `seek`): bound by equalities to values its level fixes, a parameter, a
 *   literal, a PL variable, a column of an enclosing level, an `= ANY` of an array sublink that reads nothing of the
 *   level (an InitPlan, the keys a write holds among them, write/probe.ts amongHeld, but one an equality the read keeps
 *   implies, `impliedBy`), and past them by the one range of the least column it orders against such a value (`<`,
 *   `<=`, `>=`, `>`), its request's key after the fixed ones, a field or a law column alike (BindColumn), and by each
 *   its level's comparisons imply of that column through other items' columns (`orderingOf`) but one its own state;
 *   each moved out of the level's WHERE or ON into the read, an inner join's ON conjunct that reads none of its
 *   own step a conjunct of the level (`innerHoisted`), an implied one stated there alone, and printed back as one of
 *   its level's conjuncts, where PostgreSQL makes it an index condition of its scan;
 * - a probe (FromSource `probe`): bound by an equality to a column of an earlier item of its level, a keyed read of a
 *   second relation, or past its equalities by the one range of a B-tree column or the one Allen relation of a range
 *   column an earlier item drives (`rangedOf`, `drivenAllen`), a containment of its scalar column in an earlier item's
 *   range among the ranges (`containedBounds`), printed `LATERAL (SELECT … WHERE <bindings> LIMIT 1 | OFFSET 0)`,
 *   which PostgreSQL never flattens, so every bound column is an index condition, never a join filter
 *   (CARRY-THE-PLAN finding 5);
 * - a whole read (`read`, `whole`): no binding, or one of columns of few values alone, a roster's share of the rows;
 * - a write's target bound by another item of its statement: read at the tuple id a probe of it at that binding found
 *   (`tid`), sound where its relation is insert-only or the transaction holds the unit its rows sit under exclusively
 *   (a unit delete's, write/delete/unit.ts; an upkeep's, under the judge's borrows), so no other transaction moves the
 *   row between the probe and the write; or the inner of a nested loop over those items, by the index its bindings
 *   lead (`written`).
 * A world view's or an apart view's read is a view (FromSource `view`), its rows PostgreSQL's to plan from the view's
 * text, a world's reader's conjuncts pushed past its barrier (Binder `#world`).
 * Every other item of a level (a derived table, a CTE's scan, a function's, arrays' or VALUES rows) is planned apart
 * under its alias: a derived table PostgreSQL would pull up is fenced (sql/ast.ts Fence: a barrier, OFFSET 0, in a
 * served statement's text; apart, an unread WITH, in a world view's body, Binder `#fence`), each conjunct of its reader that reads
 * it beside values its place fixes, and that its query takes, pushed into it first, which binds its reads where it
 * fixes their columns; a conjunct joining it to an earlier item of its level is pushed only where it keys a stored
 * read of the table's query, the table then read per row at that key, and otherwise stays the level's, a set join's, so
 * the table is derived once and joined by a hash where PostgreSQL keeps a clause to hash on, never derived again for
 * each row before it. Every sublink and every set operation's arm reads its relations through one item of its own, its
 * whole query a derived table fenced the same way, so no target names a level PostgreSQL names itself (`exists_N`,
 * `expr_N`, `array_N`, `any_N`, `setop_N`). Every alias is minted again from the advice scope (sql/naming.ts
 * AdviceScope). A statement that reads what it reads whole, once (a stored relation's fill, a data step's re-check),
 * joins its reads by hash, each read whole or at the values it fixes, never by a probe per row.
 *
 * The pass is total and exact: it changes no result, and every binding it moves into a read node is an equality, a
 * comparison or an Allen relation that was in a WHERE or an ON, or a containment of a scalar column in a range restated
 * as the range of the column it is (`containedBounds`: `x >= lower(R) AND x < upper(R)`, every range value nonempty,
 * bounded and half-open). A conjunct it states nowhere it reads as true, stated beside its placeholders alone
 * (`foldedText`): a membership of a held CTE's keys that an equality the read keeps to a row of the same CTE implies
 * (`impliedMembership`), a probe's, a seek's or a driven write target's (`impliedBy`), which excludes no row the
 * equality admits; a `<>` its range excludes (`outsideRange`); a condition its bindings fold true (`asCondition`). A
 * read it cannot classify is an internal compiler error.
 */
import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	concatNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { KeyCarrier } from "#compiler/core/advice.ts"
import { nominal } from "#compiler/core/brand.ts"
import { int8Max } from "#compiler/core/integers.ts"
import type { LiteralValue, TypeName, TypeRef } from "#compiler/core/literal.ts"
import {
	defaultOpclass,
	type IndexedOperand,
	type IndexOpclass,
	isRangeOperator,
	rangeOpsServes
} from "#compiler/core/opclass.ts"
import { compareStrings, type Direction } from "#compiler/core/order.ts"
import {
	type FoldedNumber,
	type FoldTarget,
	foldCast,
	foldCompare
} from "#compiler/scalar/compute/cast.ts"
import { neg } from "#compiler/scalar/compute/numeric.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import { compareValues } from "#compiler/scalar/values/identity.ts"
import { uuidIn } from "#compiler/scalar/values/uuid.ts"
import {
	type AccessTag,
	type Among,
	type AmongOne,
	type BinaryOperator,
	bodyPositionNames,
	clauseFree,
	closedSearchPath,
	type ContextClaims,
	type CreateFunction,
	type Cte,
	type CteBody,
	type Delete,
	type DrivenColumn,
	type Expr,
	type Fence,
	fenceStated,
	type FromItem,
	type FromSource,
	type Insert,
	isSetQuery,
	isValuesTarget,
	isVolatileCall,
	type JoinStep,
	type LevelAccess,
	type Limit,
	type Merge,
	type NameKey,
	nameKey,
	type ObjectName,
	type OperandBody,
	type OperandSelect,
	type OrderedColumn,
	type OrderedUse,
	type OrderItem,
	type OverRows,
	overRowsOf,
	type PlBlock,
	type PlStatement,
	type ProbeBy,
	type ProbeColumn,
	probedColumns,
	type ProbedKey,
	type QualifiedFunctionRef,
	type RangeUse,
	readConditions,
	returnsSet,
	type RowOperator,
	type SeekBinding,
	type Select,
	selectColumns,
	type SelectCore,
	selectNames,
	type SetArm,
	type SetOperand,
	sourceQualifier,
	type SqlStatement,
	type Target,
	targetColumnName,
	type Update,
	type With,
	type InsertAlias,
	type Offset,
	ctesOfWith
} from "#compiler/sql/ast.ts"
import {
	accessed,
	amongArray,
	amongCondition,
	amongOne,
	amongRows,
	amongRowsInside,
	and,
	arrayInside,
	asc,
	binary,
	builtinType,
	call,
	col,
	core,
	derived,
	distinctConjuncts,
	distinctCore,
	eq,
	exprText,
	keyedRead,
	lit,
	nestedConjuncts,
	noNegativeZero,
	not,
	keyedSet,
	operandSelect,
	operandUnionAll,
	or,
	qualifiedCall,
	rewrittenInside,
	sameTypeRef,
	select,
	rowCount,
	subquery,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { withAmong } from "#compiler/sql/identity.ts"
import {
	type Alias,
	type AdviceScope,
	internal,
	namedQuery,
	type Scope,
	ViewScope
} from "#compiler/sql/naming.ts"
import type {
	IndexSearch,
	JoinedMember,
	JoinMember,
	JoinMethod,
	PlanItem,
	Parallelism,
	PlanLevel,
	PlanName,
	PlanScan,
	ReadPlan
} from "#compiler/sql/plan.ts"
import { printedBlock, printedOnce } from "#compiler/sql/print-once.ts"
import {
	foldedCore,
	passesThrough,
	printExpr,
	printObjectName,
	printPlannedQuery,
	printStatement
} from "#compiler/sql/print.ts"
import { fenced, simpleCore } from "#compiler/sql/pull-up.ts"
import {
	leastReach,
	type Reach,
	reachAbove,
	reachesAt,
	readReach
} from "#compiler/sql/read-reach.ts"
import {
	type AccessIndexRequest,
	type AccessKeys,
	type AccessUse,
	boundComputedKeys,
	everyRow,
	type IndexKey,
	computedKeyType,
	holdsEquality,
	holdsKeyOf,
	type ComputedKey,
	type IndexColumn,
	type KeyTyping,
	keyTermText,
	rangeSubtype,
	readNames,
	type RowExpression,
	rowCondition,
	rowFunction,
	undigestedTexts,
	unhashedType,
	unhashedValue
} from "#compiler/sql/requests.ts"
import { type Identical, type Keyed, sameRowBound } from "#compiler/sql/same-row.ts"
import { apartBlock, apartStatement } from "#compiler/sql/scope.ts"
import { suffixKeyText } from "#compiler/sql/suffix.ts"
import {
	callsVolatile,
	exprParams,
	identityHooks,
	inertVisitor,
	placeholderReadings,
	Transform,
	transformExpr,
	visitExpr,
	visitLevelExpr,
	aggregatesAll
} from "#compiler/sql/transform.ts"
import { digestedHooks } from "#compiler/sql/type-schemas.ts"
import {
	type ColumnTyping,
	columnTypes,
	type Uncast,
	uncastComparisons
} from "#compiler/sql/uncast.ts"
import { writtenSublink } from "#compiler/sql/written.ts"

/** What a B-tree holds of a column the binding classifies: many values, or few (a roster's codes, a boolean), whose share
 * of the rows no index bounds, a filter beside a binding; a range's is its own kind (BindColumn `range`). */
type Holds = "many" | "few"

/**
 * A column of a stored table an index can serve, by its installed name, `column` the field or the law column it is, a
 * request's key, by its arm (physical/ddl/context.ts IndexColumn), and its kind, which closes the operators a read of it
 * is classified by (`accessOf`):
 * - a B-tree's, with what it holds (`holds`): a scalar's, a text's (whose range on both sides is a prefix search), a
 *   network's (an inet or a cidr, whose containment GiST serves under inet_ops), a vector's (whose distance HNSW serves
 *   under the cosine class `cosine`, and whose own `=` pgvector's B-tree class keys); bound by `=`, `IN`, `= ANY` and,
 *   past the equalities, ranged by `<`, `<=`, `>=`, `>` and BETWEEN;
 * - a range's, which no B-tree keys: GiST under range_ops serves its Allen relations, its scalar prefix through
 *   btree_gist;
 * - a search document's, which no B-tree keys: GIN serves its match.
 * - a byte string's (`bytes`), which no B-tree entry holds: a read binding it alone asks for it as a scalar's, which a
 *   hash index on it serves, and a read binding several, each by equality, binds their row (BindTable `hashRow`).
 * - a column no index holds the value of (requests.ts holdsEquality), which no B-tree entry holds alone and no hash
 *   class serves, so no B-tree keys it: a scalar's, a set's bit string, which a key counts at the most codes a roster
 *   numbers; a vector's past one entry, whose distance HNSW serves all the same. Its equality binds nothing, a filter
 *   beside the read's other bindings, or of the read whole (docs/limits.md "Keys and indexes").
 * A text of no byte bound (`bytes` unbounded) is a text's like any other: a read binding one asks for it, and the index
 * engine decides what serves the request or refuses it (physical/indexes/engine.ts refusedUndigested), by the one rule
 * of what serves a value no B-tree entry holds and a hash class serves (requests.ts undigestedTexts), which an OR's arm
 * is read by too (Binder `#armed`).
 * A B-tree's column states whether an `=` binding it fixes an order past it (`fixesOrder`, its type's mergeableEquality,
 * ir/scalar.ts capabilities): PostgreSQL holds a column a mergejoinable `=` binds to a value in an equivalence class with
 * the value and drops it from every index order past it (pathkeys.c pathkey_is_redundant), and keeps a vector's, whose
 * `=` merges nothing, so an order past a bound vector is no order of the index (`orderedIndex`).
 * Every stored column states its PostgreSQL types (`types`), a field's, a law column's and a bookkeeping table's alike,
 * so the binding reads each cast of it and fixes it at a value by its types (`relabeled`, `bindsAtValue`). A computed
 * key, which no column of the table stores, is none of them: its table holds it apart (BindTable `computed`).
 */
export type BindColumn =
	| {
			readonly kind: "scalar" | "network" | "bytes"
			readonly column: IndexColumn
			readonly types: ColumnPgTypes
			readonly holds: Holds
			readonly fixesOrder: boolean
	  }
	| {
			/**
			 * A text, its bytes within a B-tree entry's (`bounded`) or of no byte bound (`unbounded`), which a hash class
			 * serves and no B-tree entry holds, so a lookup binding it by equality is the index engine's to serve by its
			 * digest or refuse (requests.ts undigestedTexts).
			 */
			readonly kind: "text"
			readonly column: IndexColumn
			readonly types: ColumnPgTypes
			readonly holds: Holds
			readonly fixesOrder: boolean
			readonly bytes: "bounded" | "unbounded"
	  }
	| {
			readonly kind: "vector"
			readonly column: IndexColumn
			readonly types: ColumnPgTypes
			readonly holds: Holds
			readonly fixesOrder: boolean
			readonly cosine: IndexOpclass
	  }
	| {
			/** A range: GiST serves its Allen relations, a B-tree its equality and its order (range_ops). */
			readonly kind: "allen"
			readonly column: IndexColumn
			readonly types: ColumnPgTypes
			readonly holds: Holds
			readonly fixesOrder: boolean
	  }
	| { readonly kind: "search"; readonly column: IndexColumn; readonly types: ColumnPgTypes }
	| { readonly kind: "scalar"; readonly column: IndexColumn; readonly types: ColumnPgTypes }
	| {
			readonly kind: "vector"
			readonly column: IndexColumn
			readonly types: ColumnPgTypes
			readonly cosine: IndexOpclass
	  }

/**
 * The PostgreSQL types of a stored column (BindColumn `types`), what a cast of it is read against (`relabeled`): its
 * own, the type its table declares it by, a domain among them; and its base, a domain's base type, its own for a column
 * of no domain. With them, whether its equality is identity (ir/scalar.ts equalityIsIdentity), two values it holds
 * equal one value, so a row its equality holds at a value holds that very value (`bindsAtValue`): every column's but a
 * float's, whose -0 = 0.
 */
export interface ColumnPgTypes {
	readonly own: TypeRef
	readonly base: TypeRef
	readonly identity: boolean
}

/**
 * A key a B-tree holds, by the name a binding binds it by: a stored column (BindColumn), or a computed key its table
 * holds (BindTable `computed`), of many values, whose `=` fixes the order past it, as a scalar's.
 */
type BTreeColumn =
	| Extract<BindColumn, { readonly holds: Holds }>
	| {
			readonly kind: "computed"
			readonly column: ComputedKey
			readonly holds: "many"
			readonly fixesOrder: true
	  }

/** `table`'s key `column` where a B-tree holds it (BTreeColumn): what an equality binds and a range ranges. */
const btreeColumn = (table: BindTable, column: string): BTreeColumn | undefined => {
	const c = table.columns.get(column)
	if (c !== undefined) {
		return "holds" in c ? c : undefined
	}
	const k = table.computed.get(column)
	return k === undefined
		? undefined
		: { kind: "computed", column: k.key, holds: "many", fixesOrder: true }
}

/**
 * What an index key of `table` named `column` holds: a stored column's installed column (BindColumn `column`), or a
 * computed key's expression (BindTable `computed`); none for a name it holds neither by.
 */
const keyColumnOf = (table: BindTable, column: string): IndexColumn | ComputedKey | undefined =>
	table.columns.get(column)?.column ?? table.computed.get(column)?.key

/**
 * A stored table as the binding reads it: its relation, as the installation plans its indexes; each installed column an
 * index can serve, with its kind and its PostgreSQL types (BindColumn); every unique key, each its installed columns, a
 * read binding one whole reaching one row; each column whose value determines another column's (OwedColumn), by its
 * installed name; and each named type of fixed-width base its fields are declared by, by its name, with the
 * family of its values' datum, its base's, as coverage reads it (physical/indexes/coverage.ts IndexedTable `types`), by
 * which a computed key's cast to one is a value a bound sizes (`keyTyping`). Apart from its columns, each computed key a
 * read's conjuncts bind or range that an index holds (`withComputedKeys`), by the name its bindings bind it by
 * (`computedName`), which no column bears (HeldComputedKey): none in the catalog's table, which no read has bound.
 */
export type BindTable = StoredTable | SessionTable

/** What every table the binding reads holds, a stored one and a session's alike (BindTable). */
interface TableShape {
	readonly relation: string
	readonly columns: ReadonlyMap<string, BindColumn>
	readonly computed: ReadonlyMap<string, HeldComputedKey>
	readonly hashRow: HashRow
	readonly owed: ReadonlyMap<string, OwedColumn>
	readonly namedFamilies: ReadonlyMap<string, string>
}

/** An installation's stored table (BindTable): its unique keys, each its installed columns, a read binding one whole
 * reaching one row. */
export interface StoredTable extends TableShape {
	readonly kind: "stored"
	readonly keys: ReadonlyArray<ReadonlyArray<string>>
}

/**
 * A table of a load's session (load/checks.ts temporaryTables: a stage, a twin, the refusals, a refill's delta or staged
 * rows), which holds no key and no index (sql/print.ts printAddedColumns): emptied at every COMMIT, an indexed one would
 * rebuild its indexes there and invalidate every cached plan over it. So no read binds it as a probe, and it is never
 * the inner side of a nested loop (`levelJoins`): it leads its join, driving probes into stored relations, or is the
 * hashed side of a hash join.
 */
export interface SessionTable extends TableShape {
	readonly kind: "session"
}

/** The unique keys of `table`, a session's none (SessionTable). */
const keysOf = (table: BindTable): ReadonlyArray<ReadonlyArray<string>> =>
	table.kind === "stored" ? table.keys : []

/**
 * A computed key a table holds for its read (BindTable `computed`): the key its index request asks (requests.ts
 * ComputedKey), and the names of the columns it reads, in their first occurrence's order (ComputedSide `names`), which
 * a probe binding it delivers (sql/ast.ts ProbedKey).
 */
export interface HeldComputedKey {
	readonly key: ComputedKey
	readonly names: NonEmptyReadonlyArray<string>
}

/**
 * The column another column's value fixes, by the column it fixes (BindTable `owed`), so a read binding the one by
 * equality binds the other beside it (`owedEqualities`): its installed name, and how a value of the binding column gives
 * the value it holds (`owedValue`):
 * - `digest`: the digest column of a text column, whose generation is the text's SHA-256 (ir/law.ts textDigestsOf),
 *   computed by `digest` (core/library.ts LibraryFn `textDigest`): a text's digest, which a B-tree holds where the text
 *   may not fit one;
 * - `source`: the integer field a generated integer field is a shift of, `g = s - shift` exactly (physical/access/
 *   catalog.ts shiftedSourceOf), the value s holds at each value of g a row holds, g + shift: s, a key's field, where g
 *   is no field any index of the read leads with. A value of g past `clamp`'s bound, whose g + shift its carrier holds
 *   no value of, is g of no row and is clamped to it, so the equality raises nothing there and finds a row the binding
 *   column's own equality, kept beside it, rejects.
 */
export type OwedColumn =
	| { readonly kind: "digest"; readonly column: string; readonly digest: QualifiedFunctionRef }
	| {
			readonly kind: "source"
			readonly column: string
			readonly shift: bigint
			readonly clamp: { readonly kind: "least" | "greatest"; readonly bound: bigint }
			readonly type: TypeRef
	  }

/** The value `owed`'s column holds where the column it is owed by equals `value` (OwedColumn). */
const owedValue = (owed: OwedColumn, value: Expr): Expr => {
	switch (owed.kind) {
		case "digest":
			return qualifiedCall(owed.digest, [value])
		case "source":
			return binary(
				"+",
				{ kind: owed.clamp.kind, args: [value, lit.int(owed.clamp.bound, owed.type)] },
				lit.int(owed.shift, owed.type)
			)
	}
}

/**
 * How a read binds several byte strings of a table by equality, each a column no B-tree entry holds (BindColumn
 * `bytes`): through the hash index the installation makes of their row, cast to its own composite type, which `type`
 * names for the bound columns, in the table's column order (physical/indexes/engine.ts hashedRow), a stored derived
 * relation's table's (`typed`); none for any other table, whose read binding several is refused by the index engine.
 */
export type HashRow =
	| { readonly kind: "none" }
	| { readonly kind: "typed"; readonly type: (columns: NonEmptyReadonlyArray<string>) => TypeRef }

/**
 * A role's view as the binding reads it (ReadCatalog `view`); a relation a role holds whole is no view, its statements
 * reading its table (physical/ddl/names.ts worldNames):
 * - `world`: a role's query entry's, behind a security barrier, which PostgreSQL plans apart under the reference's alias,
 *   its body's relations planned there under the aliases its view scope mints (WorldBinding);
 * - `apart`: any other view, planned apart under the reference's alias by PostgreSQL's choice, whose body no plan names.
 */
export type BindView =
	| { readonly kind: "world"; readonly view: WorldBinding }
	| { readonly kind: "apart" }

/**
 * A role's world view as the binding reads it (BindView `world`): its name; its definition after its logical rewrites
 * (`prepared`, sql/print-once.ts printedOnce), its top core as the binding reads it, each pass-through projection it
 * begins with folded (`readCore`), the body its installation creates and PostgreSQL plans, which its installation binds
 * (`bindView`) and a reader binds again with the reader's quals PostgreSQL pushes past its barrier pushed into that
 * core, as PostgreSQL pushes them; its place among its role's query entries, whose view scope its body's aliases come
 * from (sql/naming.ts ViewScope); how many that binding mints; its
 * columns, as the view names them, each its definition's output at its place, which a reader's qual reads; its
 * columns whose equality PostgreSQL holds leaky (physical/access/catalog.ts leakyEquality), no qual of which passes its
 * barrier; and its `k`-th instance, from the second, a view of its own its installation creates beside it, its body
 * bound under an ordinal of its own (WorldInstance): a statement that reads the view with levels of its own more than
 * once reads each read but its first through the next instance, so PostgreSQL names no level twice (Binder #world).
 */
export interface WorldBinding {
	readonly name: ObjectName
	readonly prepared: Select
	readonly ordinal: number
	readonly minted: number
	readonly columns: NonEmptyReadonlyArray<string>
	readonly leaky: ReadonlySet<string>
	readonly instance: (k: number) => WorldInstance
}

/** An instance of a world view past its first (WorldBinding `instance`): its name, and the ordinal its body is bound
 * under, its view scope's (sql/naming.ts ViewScope), whose names no other view of its role mints. */
export interface WorldInstance {
	readonly name: ObjectName
	readonly ordinal: number
}

/**
 * Whether a relation is one of PostgreSQL's system catalogs, of its schema pg_catalog (sql/ast.ts closedSearchPath's
 * first): a read of it is planned by PostgreSQL's costs over the catalog's real statistics (sql/plan.ts PlanScan
 * `catalog`). A read of any other relation the binding's catalog holds no table of is an internal compiler error
 * (Binder tableEntry): one of grizzle's own tables the catalog lacked was read whole whatever bound it, its advice a
 * hash join over every row it held, as a sealed unit's founding table was at each statement of its members' seal
 * guards (physical/ddl/seal.ts), O(N) a statement as the table grew.
 */
const systemCatalog = (name: ObjectName): boolean => name.schema === closedSearchPath[0]

/**
 * What the binding reads of an installation, by the keys of the names a statement reads (sql/ast.ts nameKey): each
 * stored table, and each role's view (BindView). A relation of neither, a session's table of a judge or one of the
 * catalog's, is read as it is written, at no binding, and its plan states no scan of it, PostgreSQL's choice, since no
 * index of the installation's serves it and only the session or the catalog knows the indexes it holds; a catalog's
 * relation its plan states no NO_GATHER of either (`systemCatalog`).
 */
export interface ReadCatalog {
	readonly table: (key: NameKey) => BindTable | undefined
	readonly view: (key: NameKey) => BindView | undefined
	/**
	 * The columns of the table a trigger function fires on, by the key of the function's name, each its type: what its
	 * NEW and OLD fields are as PL/pgSQL hands a query reading them to the planner (`plannedOf`). None for a function
	 * no trigger fires.
	 */
	readonly fired: (fn: NameKey) => ReadonlyMap<string, TypeRef> | undefined
	/**
	 * Whether every value of the domain `sub` is a value of the domain `sup` (ir/scalar.ts subsumes: `sup` is `sub` or an
	 * ancestor along its domain chain; or, of two text refinements, check/refinement/index.ts guarantees: `sub`'s
	 * language within its bound lies inside `sup`'s and within its bound), each a domain a stored column's type is or
	 * refines: so a cast of a column of `sub` to `sup` judges a CHECK every value of the column meets (sql/uncast.ts).
	 * False for any other pair.
	 */
	readonly domainContains: (sup: TypeRef, sub: TypeRef) => boolean
	/**
	 * The installation's schemas, each level's (ir/physical.ts PhysicalNames installed): what a computed key's identity
	 * reads its expression apart from (`withComputedKeys`, sql/type-schemas.ts digestedHooks), so a key over a function or
	 * a type of the installation's names one index in every installation, whatever its schemas are named.
	 */
	readonly installed: ReadonlySet<string>
	/**
	 * The type a named type of the installation holds its values as (core/literal.ts TypeName): a roster's domain's
	 * smallint, a set's bits domain's bit(n) at its roster's width, the digest domain's bytea, the base a session holds a
	 * declared domain's or a text refinement's value as, each a stored field's own; the vector extension's vector itself,
	 * which is no domain; none for any other, a variant's composite and its domain among them. What a computed key's type
	 * is judged by (requests.ts unhashedType, `withComputedKeys`), as a stored column's is (physical/access/catalog.ts
	 * columnOf): an equality of a value no index holds is a filter (requests.ts holdsEquality).
	 */
	readonly namedBase: (type: TypeName) => TypeRef | undefined
	/**
	 * What carries the index of a read bound at a walked row in the statements bound over it (core/advice.ts KeyCarrier,
	 * Binder `#walkedKey`): a served statement's by its installation's PlanAdvice (servedCarrierUnder), an installed
	 * one's by installedCarrierUnder.
	 */
	readonly keyCarrier: KeyCarrier
}

declare const boundBrand: unique symbol

/** A statement the binding made (see the header), with the plan it proved: minted here alone. */
export interface BoundStatement<S extends SqlStatement = SqlStatement> {
	readonly statement: S
	readonly plan: ReadPlan<AccessIndexRequest>
	readonly [boundBrand]: true
}

/** The name a FROM source's columns are read by where it is written: its alias, or an unaliased CTE read's CTE name. */
const writtenOf = (source: FromSource): string | undefined => sourceQualifier(source)

/**
 * The names a relation delivers its columns under: each its written name (`written`); or, for a stored read the binding
 * made the derived table of its seeks (Binder `tableEntry`), each column the statement names of it as the generated
 * c<n> its seeks deliver it as, as every derived table does (`generated`), where no other column is read.
 */
type Delivered =
	| { readonly kind: "written" }
	| { readonly kind: "generated"; readonly names: ReadonlyMap<string, string> }

/** The columns of a relation that delivers each under its written name. */
const writtenNames: Delivered = { kind: "written" }

/** The name `delivered` delivers the column written `column` under. */
const deliveredName = (delivered: Delivered, column: string): string =>
	delivered.kind === "written"
		? column
		: (delivered.names.get(column) ??
			defect(
				`a column ${column} of a read split into seeks that its seeks deliver none of (Binder tableEntry \`delivered\`)`
			))

/**
 * A relation a place sees by its written name: its new alias, its level's depth, its place among the level's, the
 * names it delivers its columns under (`columns`); and, for a read of a CTE its statement computes once (Binder
 * `#once`), that CTE's new name (`cte`), so every row it delivers is a row of what each read of that CTE reads
 * (`impliedMembership`).
 */
interface Declared {
	readonly alias: Alias
	readonly depth: number
	readonly place: number
	readonly columns: Delivered
	readonly reads: Reads
}

/**
 * What a declared relation's rows are: those of a CTE its statement computes once (Binder `#once`), under that CTE's
 * new name, or any other relation's: a stored table's, a derived table's or a function's, a NOT MATERIALIZED CTE's, a
 * recursive CTE's read of itself.
 */
type Reads = { readonly kind: "other" } | { readonly kind: "onceCte"; readonly cte: Alias }

const otherReads: Reads = { kind: "other" }

/** A row's tuple id, the system column a write's target is read at where its condition states it (Binder `written`). */
const tupleId = "ctid"

/**
 * What PostgreSQL reads of a write's target through an index (sql/plan.ts PlanScan `needs`): the columns `columns` the
 * statement reads of it and its tuple id, at which the write finds each row it updates or deletes, which no index
 * stores, so the target is never read by an index-only scan (sql/advice.ts onlyIndex), which PostgreSQL never plans for
 * one: its advice asking for one would fail, the scan disabled.
 */
const writtenNeeds = (columns: ReadonlyArray<string>): ReadonlyArray<string> =>
	[...columns, tupleId].toSorted()

/** The relations and CTEs a place sees, by their written names, the innermost binding of a name winning. */
interface Env {
	readonly relations: ReadonlyMap<string, Declared>
	readonly ctes: ReadonlyMap<string, Alias>
	readonly depth: number
}

const topEnv: Env = { relations: new Map(), ctes: new Map(), depth: 0 }

/**
 * `env` with `written` bound to `alias` at its place `place` of the level of depth `depth`, a relation of no CTE its
 * statement computes once (Declared `reads`).
 */
const withRelation = (
	env: Env,
	written: string,
	alias: Alias,
	depth: number,
	place: number
): Env => ({
	...env,
	relations: new Map([
		...env.relations,
		[written, { alias, depth, place, columns: writtenNames, reads: otherReads }]
	])
})

/** Whether `a` names an item of `env`'s level before the place `place`. */
const earlierIn =
	(env: Env, place: number) =>
	(a: string): boolean => {
		const d = env.relations.get(a)
		return d?.depth === env.depth && d.place < place
	}

/** Whether `a` names a relation of a level enclosing `env`'s, whose columns the level reads as values it fixes. */
const enclosingIn =
	(env: Env) =>
	(a: string): boolean => {
		const d = env.relations.get(a)
		return d !== undefined && d.depth < env.depth
	}

/**
 * Whether an expression reads, outside its sublinks' own items, only relations `enclosing` holds: values its level
 * fixes, where `enclosing` holds its enclosing levels' relations (`fixedIn`).
 */
const fixedBy =
	(enclosing: (a: string) => boolean) =>
	(e: Expr): boolean =>
		[...freeQualifiersOf(e)].every(enclosing)

/** Whether an expression reads, outside its sublinks' own items, only relations of levels enclosing `env`'s. */
const fixedIn = (env: Env): ((e: Expr) => boolean) => fixedBy(enclosingIn(env))

/**
 * Whether an expression reads, outside its sublinks' own items, only the read `written` and values its level fixes,
 * relations `enclosing` holds: what a seek of a split read may state (Split), a fenced level whose one item is the read.
 */
const ownRead = (written: string, enclosing: (a: string) => boolean): ((e: Expr) => boolean) =>
	fixedBy((a) => a === written || enclosing(a))

/** The conjuncts of an entry's ON (`conjunctsOf`), an inner or a LEFT join's; none for an item's or a cross join's. */
const onConjuncts = (entry: Entry): Array<Expr> =>
	entry.join === "on" || entry.join === "left" ? [...conjunctsOf([entry.on])] : []

/**
 * The negator of each builtin comparison of two scalars (pg_operator `oprnegate`), by which PostgreSQL reads a NOT of
 * one as the comparison it is (clauses.c negate_clause): `NOT a <> b` is `a = b`, true, false or null alike.
 */
const negators: Partial<Readonly<Record<BinaryOperator, BinaryOperator>>> = {
	"=": "<>",
	"<>": "=",
	"<": ">=",
	">=": "<",
	">": "<=",
	"<=": ">"
}

/**
 * A conjunct as PostgreSQL reads it: a NOT of a builtin comparison of two scalars, the negated comparison (`negators`),
 * which an index serves as any comparison; any other itself.
 */
const asRead = (e: Expr): Expr => {
	if (e.kind !== "not" || e.expr.kind !== "binary" || e.expr.schema !== undefined) {
		return e
	}
	const negator = negators[e.expr.op]
	return negator === undefined ? e : { ...e.expr, op: negator }
}

/**
 * The conjuncts a conjunct is, column by column, as a qualification reads it, so no binding meets an equality it states
 * of a row's columns whole (Binder `#keyedWhole`):
 * - `(a, b) = (c, d)`, two rows of one arity, is `a = c AND b = d` through the row's operator (parse_expr.c
 *   make_row_comparison_op), true, false or null alike;
 * - `NOT (a, b) <> (c, d)` is the same equalities: the row `<>` is `a <> c OR b <> d`, whose NOT is, by De Morgan and
 *   each pair's negator, `a = c AND b = d`, true, false or null alike;
 * - `e IS TRUE` is `e`: a qualification keeps a row where its condition is true alone, so false and null, which IS TRUE
 *   makes false, reject the row alike, and every condition read here is a WHERE's or an ON's (`conjunctsOf`);
 * - `x BETWEEN low AND high` is `x >= low AND x <= high`, as PostgreSQL's parser writes it (parse_expr.c
 *   transformAExprBetween), so each bound is a side of a range that binds where its terms are bound before a read's
 *   scan (`rangedOf`): a bound read from a relation joined later ranges that relation's read, a probe per row of this
 *   one (Binder `probeEntry`), and the other the read's own range (`rangeSideOf`). A NOT BETWEEN, which the parser
 *   writes as `x < low OR x > high`, is left as it is, as a filter.
 * None for any other expression, which asRead reads.
 */
const decomposed = (e: Expr): ReadonlyArray<Expr> | undefined => {
	if (e.kind === "isTrue") {
		return [e.expr]
	}
	if (e.kind === "between" && !e.not) {
		return [
			{ kind: "binary", op: ">=", left: e.expr, right: e.low, schema: undefined },
			{ kind: "binary", op: "<=", left: e.expr, right: e.high, schema: undefined }
		]
	}
	const [comparison, op]: readonly [Expr, RowOperator] =
		e.kind === "not" ? [e.expr, "<>"] : [e, "="]
	return comparison.kind === "rowCompare" && comparison.op === op
		? pairEqualities(comparison.pairs)
		: undefined
}

/** The equality of each of two rows' pairs (Expr `rowCompare`), its two items' builtin `=`. */
const pairEqualities = (pairs: NonEmptyReadonlyArray<readonly [Expr, Expr]>): ReadonlyArray<Expr> =>
	pairs.map(([left, right]): Expr => ({ kind: "binary", op: "=", left, right, schema: undefined }))

/** Whether a decimal literal's text is the number `digit`, zero or one, at any scale: `0`, `-0.00`, `1`, `01.0`. */
const decimalIs = (text: string, digit: "0" | "1"): boolean => {
	const unsigned = digit === "0" && text.startsWith("-") ? text.slice(1) : text
	const point = unsigned.indexOf(".")
	const whole = point < 0 ? unsigned : unsigned.slice(0, point)
	const fraction = point < 0 ? "" : unsigned.slice(point + 1)
	let lead = 0
	while (lead < whole.length - 1 && whole[lead] === "0") {
		lead++
	}
	for (let i = 0; i < fraction.length; i++) {
		if (fraction[i] !== "0") {
			return false
		}
	}
	return whole.slice(lead) === digit
}

/** Whether `e` is a number literal of the value `digit`: an integer's, a numeric's or a float's zero or one. */
const isNumber = (e: Expr, digit: "0" | "1"): boolean => {
	if (e.kind !== "literal") {
		return false
	}
	switch (e.value.kind) {
		case "int":
			return e.value.value === (digit === "0" ? 0n : 1n)
		case "float":
			return e.value.value === (digit === "0" ? 0 : 1)
		case "decimal":
			return decimalIs(e.value.value, digit)
		case "bool":
		case "floatSpecial":
		case "text":
		case "bits":
			return false
	}
}

/**
 * An operand of a comparison as the comparison reads it: through every identity of arithmetic with a number literal,
 * `x + 0`, `0 + x`, `x - 0`, `x * 1` and `1 * x`, each of which compares as `x` does: an integer's and a numeric's is
 * `x`'s value (a numeric's display scale, which `* 1.00` may raise, no comparison reads), and a float's is `x` but for
 * -0 written +0 (lower/conservative/expr/ops.ts canonicalForm), which float comparison holds equal, every other value,
 * NaN among them, as it is. So a comparison of a column's identity is one of the column, which a binding reads and an
 * index of the column serves, where its arithmetic is an expression no index of the column serves.
 */
const comparedOperand = (e: Expr): Expr => {
	if (e.kind !== "binary") {
		return e
	}
	const identity = e.op === "+" || e.op === "-" ? "0" : e.op === "*" ? "1" : undefined
	if (identity === undefined) {
		return e
	}
	if (isNumber(e.right, identity)) {
		return comparedOperand(e.left)
	}
	return e.op !== "-" && isNumber(e.left, identity) ? comparedOperand(e.right) : e
}

/**
 * A conjunct whose comparison reads its operands as a comparison does (`comparedOperand`): a builtin comparison of two
 * scalars, an IN list's or an `= ANY`'s probe; any other itself.
 */
const asCompared = (e: Expr): Expr => {
	if (e.kind === "inList" || e.kind === "equalsAny") {
		return { ...e, expr: comparedOperand(e.expr) }
	}
	if (e.kind === "among") {
		const [column] = e.among.columns
		return {
			...e,
			among: { ...e.among, columns: [{ ...column, expr: comparedOperand(column.expr) }] }
		}
	}
	return e.kind !== "binary" || e.schema !== undefined || negators[e.op] === undefined
		? e
		: { ...e, left: comparedOperand(e.left), right: comparedOperand(e.right) }
}

/** The AND of `conjuncts`, TRUE for none: a condition that must be stated, a join's ON or an arm's, of its conjuncts. */
const allOf = (conjuncts: ReadonlyArray<Expr>): Expr =>
	isNonEmpty(conjuncts) ? and(conjuncts) : lit.bool(true)

const conjunctsIn = (e: Expr): ReadonlyArray<Expr> =>
	e.kind === "and"
		? e.args.flatMap(conjunctsIn)
		: (decomposed(e)?.flatMap(conjunctsIn) ?? [asCompared(asRead(e))])

/**
 * The conjuncts of a filter (its own conjuncts), each AND's arguments in turn, each as PostgreSQL reads it (`asRead`), each once
 * (sql/build.ts distinctConjuncts, one that holds a sublink or a VOLATILE call, `opaque`, every time): a conjunct a
 * lowering states twice binds one read once, never an index condition and a filter of one column beside it (Law 2).
 * Each is taken once before its level reads it at the values it fixes (Binder `#fixedLevel`), which knows the `=`
 * that fixes a column by identity (Fix `by`), so a copy reads apart from the one it copies: beside `e0.x = $1`, a first
 * `e0.x = e2.x` fixes e2.x and reads `$1 = e2.x`, and a second, e2.x fixed by the first, reads `$1 = $1`, a fix
 * restated (`restatesFix`).
 */
const conjunctsOf = (filter: ReadonlyArray<Expr>): ReadonlyArray<Expr> =>
	distinctConjuncts(filter.flatMap(conjunctsIn), opaque)

/**
 * The arms a read reads a conjunct by (Binder `#armed`), each arm's conjuncts (`conjunctsOf`), as PostgreSQL reads an
 * OR by a BitmapOr of an index path of each arm (indxpath.c generate_bitmap_or_paths): none where the conjunct is no
 * OR. An arm's sublink or VOLATILE call (`opaque`) is its own conjunct's to judge, as every classifier of a conjunct
 * judges one: no binding or range holds it, so its arm is no index's whole (`wholly`) and its OR a filter of the read
 * whole, but a sublink's ARRAY(...) a key is `= ANY` of (`bindingBy`), whose value its level fixes, a seek of its
 * arm's index as it is of a conjunct's: its arm's seek and a later arm's exclusion of it (`excludedArm`) each read the
 * array as an InitPlan once, one value under the statement's snapshot. A key an arm
 * ranges or binds is a key of the read's table as any conjunct's is (`withComputedKeys`), so the index an arm asks is
 * one its table holds.
 */
const armsOf = (c: Expr): ReadonlyArray<ReadonlyArray<Expr>> =>
	c.kind === "or" ? c.args.map((arm) => conjunctsOf([arm])) : []

/**
 * A column of `alias`, read in `table`, a side of a comparison is as PostgreSQL reads it: through a collation, which
 * keeps the column's order, and through each cast PostgreSQL makes no conversion of, its own type at each (`at`): a
 * cast to the type the value already has, of which its parser makes no node (parse_coerce.c coerce_type returns its
 * input as it is), and a domain's cast to its base type, a binary-compatible relabel (a RelabelType) its index matching
 * strips (indxpath.c match_index_to_operand), so a B-tree of the column serves the comparison as it serves the bare
 * column. A cast of the base back up to the domain is a conversion (a CoerceToDomain, which judges the domain's CHECK
 * and which no index matching strips), as is any other cast: the comparison is of a computed value, which no index of
 * the column serves (PostgreSQL 19.0's EXPLAIN: `c::d1 = $1` and `c::text = $1` read d1's c by its B-tree, `c::d2 = $1`
 * and `(c::text)::d1 = $1` whole). None for any other expression.
 */
const relabeled = (
	e: Expr,
	alias: string,
	table: BindTable | undefined
): { readonly ref: ColumnRef; readonly at: "own" | "base" } | undefined => {
	if (e.kind === "collate") {
		return relabeled(e.expr, alias, table)
	}
	if (e.kind === "column") {
		return e.table === alias ? { ref: { table: alias, column: e.column }, at: "own" } : undefined
	}
	if (e.kind !== "cast" || table === undefined) {
		return undefined
	}
	const inner = relabeled(e.expr, alias, table)
	const pg = inner === undefined ? undefined : columnTypes(table, inner.ref.column)
	if (inner === undefined || pg === undefined) {
		return undefined
	}
	if (sameTypeRef(e.type, inner.at === "own" ? pg.own : pg.base)) {
		return inner
	}
	return sameTypeRef(e.type, pg.base) ? { ref: inner.ref, at: "base" } : undefined
}

/** A column reference a side of an equality is, through a collation, which keeps the column's order. */
const columnOf = (e: Expr): { readonly table: string; readonly column: string } | undefined => {
	if (e.kind === "collate") {
		return columnOf(e.expr)
	}
	return e.kind === "column" && e.table !== undefined
		? { table: e.table, column: e.column }
		: undefined
}

/**
 * A computed key a side of an equality or a range is (requests.ts ComputedKey), before its columns are read as the
 * table's: the side's expression with its columns unqualified, as CREATE INDEX states them, that expression as printed,
 * the name its bindings bind it by (`computedName`), and the columns it reads by their installed names, in their first
 * occurrence's order. None for a column, through a collation (`columnOf`), a row, whose items an index holds as
 * columns, one by one (a row equality decomposed, a row's membership the missed index it is), a suffix key, which a
 * range ranges (`rangedKeyOf`), and any side no function of `alias`'s columns alone (requests.ts rowFunction). A column
 * of `alias` through a cast PostgreSQL makes no conversion of is a function of its columns, which `keyOf` judges the
 * column before it asks for a computed key (`relabeled`), so no key of a binding or a range is both.
 */
interface ComputedSide {
	readonly expr: Expr
	readonly text: string
	readonly names: NonEmptyReadonlyArray<string>
}

/** Each side's computed key by the alias it was asked for (`computedSideOf`), read once: bindingOf asks it at every level. */
const computedSides = new WeakMap<Expr, Map<string, ComputedSide | undefined>>()

/** The computed key `e` is of `alias` (ComputedSide), asked once per side and alias (`computedSides`). */
const computedSideOf = (e: Expr, alias: string): ComputedSide | undefined =>
	computedSides
		.getOrInsertComputed(e, () => new Map())
		.getOrInsertComputed(alias, (): ComputedSide | undefined => {
			if (columnOf(e) !== undefined || suffixKeyText(e) !== undefined || !rowFunction(e, alias)) {
				return undefined
			}
			const expr = new Transform({
				...identityHooks,
				expr: (x) => (x.kind === "column" && x.table === alias ? { ...x, table: undefined } : x)
			}).expr(e)
			const [n0, ...ns] = readNames(expr)
			return n0 === undefined ? undefined : { expr, text: printExpr(expr), names: [n0, ...ns] }
		})

/**
 * The name a binding of a computed key binds it by, its expression as printed (ComputedSide `text`), parenthesized, which
 * no column holds: the name one binding reads, never the key's identity, which its request's text is (requests.ts
 * keyTermText, `withComputedKeys`).
 */
const computedName = (side: ComputedSide): string => `(${side.text})`

/**
 * A computed key's type as the binding reads it on `table` (requests.ts KeyTyping): the family of its value's datum, a
 * builtin's its own name, a named type's its base's where a field of the table is declared by it (BindTable
 * `namedFamilies`), and an endpoint's of a column the subtype of the range its base is (BindColumn `types`,
 * requests.ts rangeSubtype), so the binding judges a computed key's width as coverage does over the same table.
 */
const keyTyping = (table: BindTable): KeyTyping<string> => ({
	builtin: (type) => type,
	named: (name) => table.namedFamilies.get(name),
	endpoint: (column) => rangeSubtype(columnTypes(table, column)?.base),
	family: (type) => type
})

/**
 * The computed key a conjunct over `alias` compares with a value reading none of it, its key's (SideKey `computed`),
 * and how: by an equality its binding binds (`bindingOf`), which a hash index on the key serves where no B-tree entry
 * holds its value; or by a range (`rangeSideOf`), which a B-tree entry alone serves, ordering the key's values, so a
 * range's key is one a B-tree entry holds (`rangedKeyOf`); and whether the read's scan has bound its value before it
 * (`scope`, `scanBinds`). None where the key is a column (`keyOf`).
 */
const comparedSideOf = (
	c: Expr,
	alias: string,
	table: BindTable,
	scope: ScanScope
): { readonly side: ComputedSide; readonly bound: boolean } | undefined => {
	const b = bindingOf(c, alias, table)
	if (b !== undefined) {
		return b.kind === "computed" ? { side: b.computed, bound: scanBinds(scope, b) } : undefined
	}
	const r = rangeSideOf(c, alias, table)
	return r?.key.kind === "computed"
		? { side: r.key.computed, bound: scope.before(r.value) }
		: undefined
}

/**
 * What a read's scan has bound before it (Binder `tableEntry`, `written`): `before`, whether a value an equality or a
 * range compares a key of the read with is (its level fixes it, or an earlier item's row drives the read); `fixed`,
 * whether a membership's values are, which its level alone fixes, never a driving row.
 */
interface ScanScope {
	readonly before: (e: Expr) => boolean
	readonly fixed: (e: Expr) => boolean
}

/** Whether a binding binds where its read's scan stands (ScanScope): its values each bound before the scan. */
const scanBinds = (scope: ScanScope, b: Binding): boolean =>
	valuesOf(b).every(b.op === "=" ? scope.before : scope.fixed)

/**
 * `table` with a column for each computed key `conjuncts` and the arms of each OR of them (`armsOf`) equate with or
 * range by a value reading none of `alias` (`comparedSideOf`; BindColumn, a scalar's of many values), named as its
 * bindings bind it (`computedName`), so a read binds or ranges it as it does a column, an arm's at the arm's own access
 * (Binder `#armed`), its request a key of the computed key's expression (requests.ts ComputedKey), whose text, the
 * key's identity, is the expression read in no schema of the catalog's `installed`, the installation's
 * (sql/type-schemas.ts digestedHooks): so the index of a key over a function or a type of the installation, a cast to
 * one of its domains among them, is named alike in every installation, a fresh install of a migrated history under
 * another name naming it as the history did.
 * `table` itself where none does, where a column the key reads is none of the table's, a computed key's or a search
 * document's, or where no index holds the key's value (requests.ts holdsEquality): a value no bound sizes (`keyTyping`),
 * which no B-tree entry is proved to hold, of a type no hash class serves (requests.ts unhashedValue, by the catalog's
 * `namedBase`), a set's union of a code's bit with a constant set among them, or a range's of any type, which no hash
 * index orders, so its comparison is a filter, never a
 * binding, and the read whole beside it as before any computed key was bound (docs/limits.md "Keys and indexes"). Of
 * the keys whose value no bound sizes, which a hash index holds one alone, the table holds one, the least by its text of
 * its conjuncts', else of its arms', by the canonical rule requests.ts boundComputedKeys states, whatever order the
 * conjuncts state them in, among those whose value its scan has bound before it alone (`scope`): a later item's
 * equality binds nothing of the scan, so it claims no key a bound one would; the others' equalities filters beside the
 * read, which asks one index in every compile. No
 * range ranges such a key (`rangedKeyOf`), so an arm's equality of one holds it as a conjunct's does, and another arm's
 * range of it is a filter of its arm.
 */
const withComputedKeys = (
	table: BindTable,
	alias: string,
	conjuncts: ReadonlyArray<Expr>,
	scope: ScanScope,
	catalog: Pick<ReadCatalog, "installed" | "namedBase">
): BindTable => {
	const digested = new Transform(digestedHooks(catalog.installed))
	const typing = keyTyping(table)
	const candidatesOf = (c: Expr): ReadonlyArray<readonly [string, HeldComputedKey, boolean]> => {
		const compared = comparedSideOf(c, alias, table, scope)
		if (compared === undefined) {
			return []
		}
		const side = compared.side
		const entry = computedKeyType(side.expr, typing) !== undefined
		if (
			!holdsEquality({
				entry,
				hashed: !unhashedValue(
					side.expr,
					(column) => columnTypes(table, column)?.base,
					catalog.namedBase
				)
			})
		) {
			return []
		}
		const reads = side.names.map((n) => {
			const read = table.columns.get(n)
			return read?.kind === "search" ? undefined : read?.column
		})
		const [r0, ...rs] = reads
		return r0 === undefined || rs.some((r) => r === undefined)
			? []
			: [
					[
						computedName(side),
						{
							key: {
								kind: "computed",
								expr: side.expr,
								text: printExpr(digested.expr(side.expr)),
								reads: [r0, ...rs.flatMap((r) => (r === undefined ? [] : [r]))]
							},
							names: side.names
						},
						compared.bound
					] as const
				]
	}
	const own = conjuncts.flatMap(candidatesOf)
	const armed = conjuncts.flatMap((c) => armsOf(c).flat()).flatMap(candidatesOf)
	const tier = (of: ReadonlyArray<readonly [string, HeldComputedKey, boolean]>, bound: boolean) =>
		of.filter(([, , b]) => b === bound).map(([, held]) => held.key)
	const kept = new Set(
		boundComputedKeys(
			[tier(own, true), tier(own, false), tier(armed, true), tier(armed, false)],
			typing
		)
	)
	const added = [...own, ...armed].flatMap(
		([name, held]): ReadonlyArray<readonly [string, HeldComputedKey]> =>
			kept.has(held.key) ? [[name, held] as const] : []
	)
	return added.length === 0 ? table : { ...table, computed: new Map([...table.computed, ...added]) }
}

/** The column of `table` a partial index's predicate reads by `name`: a field or a law column it holds. */
const predicateColumn = (table: BindTable, name: string): IndexColumn | undefined =>
	table.columns.get(name)?.column

/**
 * Every equality `e` may hold at its top once PostgreSQL has normalized it, each an `=`: each `=` and `<>` it holds
 * anywhere at its own query level and each item of an IN list, its probe's comparison with the item (parse_expr.c
 * transformAExprIn), as the `=` a NOT of a `<>` and an OR's common arm reach the top as (clauses.c negate_clause,
 * prepqual.c find_duplicate_ors), a comparison of two rows as its pairs' (`pairEqualities`). The classes made of a
 * read's conditions' (`levelClasses`) so hold every member and value PostgreSQL's may (`derivedEquality`). A sub-link's
 * query is a level of its own, whose equalities no class of this level's holds as the binding writes it: an EXISTS a
 * subplan, one PostgreSQL would make a semi join, whose WHERE's equalities would join the level's classes (initsplan.c
 * deconstruct_recurse, a semi join's quals in its parent's join domain), read through one item of the scope's
 * (Binder `#renamerUnder`), its correlation then beneath a fence, which subselect.c convert_EXISTS_sublink_to_join
 * refuses; a NOT EXISTS a subplan or an anti join (Binder `#anti`), whose clauses reading the level's items are an
 * outer join's, never an equivalence (initsplan.c distribute_qual_to_rels, a clause of the join's nonnullable side).
 */
const walkedEqualities = (e: Expr): ReadonlyArray<Expr> => {
	const found: Array<Expr> = []
	visitLevelExpr(e, (x) => {
		const stated: ReadonlyArray<Expr> =
			x.kind === "inList"
				? x.list.map((item) => ({
						kind: "binary",
						op: "=",
						left: x.expr,
						right: item,
						schema: undefined
					}))
				: x.kind === "binary" && (x.op === "=" || x.op === "<>")
					? [{ ...x, op: "=" }]
					: x.kind === "rowCompare" && (x.op === "=" || x.op === "<>")
						? pairEqualities(x.pairs)
						: []
		for (const c of stated) {
			found.push(c)
		}
	})
	return found
}

/**
 * Each expression's equalities (`walkedEqualities`), found once and kept by the expression, as its facts are
 * (`factsOf`): every read of a level makes its classes of the level's conditions (`levelClasses`), and equalities found
 * again at each read would be new expressions, each walked again for its facts there, a level's walks growing with its
 * reads times its conditions (bind-work.test.ts).
 */
const equalitiesFound = new WeakMap<Expr, ReadonlyArray<Expr>>()

/** `e`'s equalities (`walkedEqualities`), found at its first question (`equalitiesFound`). */
const equalitiesIn = (e: Expr): ReadonlyArray<Expr> =>
	equalitiesFound.getOrInsertComputed(e, walkedEqualities)

/**
 * Whether `c` is an equality of two columns of the row of `alias` that PostgreSQL derives again as `c` states it, so the
 * predicate of a partial index states it (requests.ts AccessIndexRequest `predicate`): an `=` of two columns, a function
 * of the row alone (requests.ts rowFunction), whose class among the read's own conditions, `classes` (`levelClasses` of
 * the equalities they may hold, `equalitiesIn`, over the row alone, so a side reading anything else is a value), holds
 * no value and no third member. PostgreSQL holds such a class's one equality of the row as its two members' (equivclass.c
 * generate_base_implied_equalities_no_const), `c` itself or its commuted form, either of which proves a predicate that
 * states `c` (predtest.c operator_predicate_proof); a class of a value it holds as each member's equality with the value
 * instead, which states no `c`, and one of a third member as a chain of its members in the order it meets them, which
 * states `c` only where that order sets its two columns side by side (`b = f AND a = b` is `b = f AND f = a`), so is
 * read as stating none (requests.ts rowCondition).
 */
const derivedEquality = (c: Expr, alias: string, classes: LevelClasses): boolean => {
	if (
		c.kind !== "binary" ||
		c.op !== "=" ||
		c.left.kind !== "column" ||
		c.right.kind !== "column" ||
		!rowFunction(c, alias)
	) {
		return false
	}
	const root = classes.root(`${alias}.${c.left.column}`)
	return (
		!classes.fixed.has(root) &&
		[...classes.reads.keys()].filter((m) => classes.root(m) === root).length === 2
	)
}

/**
 * The conjuncts of `conjuncts`, a read's own conditions its access binds none of, that the partial index serving the
 * read states as its predicate (requests.ts AccessIndexRequest `predicate`): each a condition of the row of `table`,
 * written `alias`, alone that PostgreSQL holds as stated (requests.ts rowCondition), or an equality of two of its
 * columns PostgreSQL derives again as stated in `classes`, the classes of the read's own conditions (`derivedEquality`),
 * reading columns the table holds (`predicateColumn`). A conjunct whose facts (`exprFacts`, read once a conjunct) say it
 * reads anything but `alias`, or nothing, is neither, and is walked no further here: each read of a level weighs every
 * conjunct of the level, so only a conjunct of its own row is walked again at it (bind-work.test.ts).
 */
const rowConjuncts = (
	table: BindTable,
	alias: string,
	conjuncts: ReadonlyArray<Expr>,
	classes: LevelClasses
): ReadonlyArray<Expr> =>
	conjuncts.filter(
		(c) =>
			qualifiersOf(c).size === 1 &&
			qualifiersOf(c).has(alias) &&
			(rowCondition(c, alias) || derivedEquality(c, alias, classes)) &&
			exprFacts(c).columns.every((r) => predicateColumn(table, r.column) !== undefined)
	)

/**
 * The predicate of the partial index a read of `table`, written `alias`, reaches its rows through (requests.ts
 * AccessIndexRequest `predicate`): the conjunction of `held`, its row's conjuncts (`rowConjuncts`), each read
 * unqualified, as CREATE INDEX states it, once, in the order of their texts, so the read asks one predicate whatever
 * order it states them in; its text read in no schema of the catalog's `installed`, as a computed key's is
 * (`withComputedKeys`). None where it holds none, read with no Transform made for it. The conjuncts stay the scan's own
 * conditions, each as the read states it, which PostgreSQL proves the predicate by.
 */
const predicateOf = (
	table: BindTable,
	alias: string,
	held: ReadonlyArray<Expr>,
	catalog: Pick<ReadCatalog, "installed">
): RowExpression | undefined => {
	if (held.length === 0) {
		return undefined
	}
	const digested = new Transform(digestedHooks(catalog.installed))
	const unqualified = new Transform({
		...identityHooks,
		expr: (x) => (x.kind === "column" && x.table === alias ? { ...x, table: undefined } : x)
	})
	const stated = [
		...new Map(
			held
				.map((c) => {
					const expr = unqualified.expr(c)
					return [printExpr(digested.expr(expr)), { expr, read: c }] as const
				})
				.toSorted(([a], [b]) => compareStrings(a, b))
		).values()
	]
	const [r0, ...rs] = [
		...new Map(
			stated.flatMap((s) =>
				exprFacts(s.read).columns.flatMap((r) => {
					const column = predicateColumn(table, r.column)
					return column === undefined ? [] : [[keyTermText(column), column] as const]
				})
			)
		).values()
	]
	if (!isNonEmpty(stated) || r0 === undefined) {
		return undefined
	}
	const expr = and(mapNonEmpty(stated, (s) => s.expr))
	return { expr, text: printExpr(digested.expr(expr)), reads: [r0, ...rs] }
}

/**
 * The key a probe of `table` binds by the binding of `column` (sql/ast.ts ProbedKey): the column itself, or the computed
 * key the table holds under that name (`withComputedKeys`), its expression and the columns it reads.
 */
const probedKeyOf = (table: BindTable, column: string): ProbedKey => {
	const held = table.computed.get(column)
	return held === undefined
		? { kind: "column", column }
		: { kind: "computed", expr: held.key.expr, columns: held.names }
}

/** A column reference an expression holds, by its qualifier and its column. */
interface ColumnRef {
	readonly table: string
	readonly column: string
}

/**
 * What the binder asks of an expression, at its own level and in its sublinks, read off one walk of it (`exprFacts`):
 * every column reference in the order the walk meets it (`columns`), the qualifiers of those that name no item a sublink
 * of it binds itself (`free`), so an uncorrelated sublink, which PostgreSQL plans once as an InitPlan, has none and a
 * correlated one the items of the levels it reads around it; whether it holds a sublink (`sublinked`), and whether a
 * VOLATILE call, each evaluation of which may differ (`volatile`).
 */
interface ExprFacts {
	readonly columns: ReadonlyArray<ColumnRef>
	readonly qualifiers: ReadonlySet<string>
	readonly free: ReadonlySet<string>
	readonly sublinked: boolean
	readonly volatile: boolean
	/**
	 * Whether it matches a column as a regex pattern (`x ~ r.c`): a relation parameter's Text.patternColumn, whose rows
	 * its lowering orders by their patterns before it tests them (lower/conservative/filter, semi-join/exists.ts
	 * patternMajor), so PostgreSQL compiles each pattern once.
	 */
	readonly patternRead: boolean
}

/** An expression's facts (ExprFacts), read by one plain walk of it and every query it holds (transform.ts visitExpr). */
const walkedFacts = (e: Expr): ExprFacts => {
	const columns: Array<ColumnRef> = []
	const bound = new Set<string>()
	let sublinked = false
	let volatile = false
	let patternRead = false
	visitExpr(e, {
		...inertVisitor,
		expr: (x) => {
			if (x.kind === "column" && x.table !== undefined) {
				columns.push({ table: x.table, column: x.column })
			}
			sublinked ||=
				x.kind === "exists" || x.kind === "subquery" || x.kind === "array" || x.kind === "among"
			volatile ||= x.kind === "call" && !x.star && isVolatileCall(x)
			patternRead ||= x.kind === "binary" && x.op === "~" && x.right.kind === "column"
		},
		fromItem: (item) => {
			const written = item.kind === "joins" ? undefined : writtenOf(item)
			if (written !== undefined) {
				bound.add(written)
			}
		}
	})
	const qualifiers = new Set(columns.map((c) => c.table))
	return {
		columns,
		qualifiers,
		free: new Set([...qualifiers].filter((a) => !bound.has(a))),
		sublinked,
		volatile,
		patternRead
	}
}

/**
 * Each expression's facts, read once (walkedFacts) and kept by the expression, which no pass alters: every question the
 * binder asks of a conjunct, at every level, candidate and step it weighs it at, reads them, where each question walked
 * the conjunct again through a Transform of its own, about 1,300 a bound statement (the page_keys draft's 172 bound
 * statements made 223,000).
 */
const factsOf = new WeakMap<Expr, ExprFacts>()

/** `e`'s facts (ExprFacts), walked at its first question (`factsOf`). */
const exprFacts = (e: Expr): ExprFacts => factsOf.getOrInsertComputed(e, walkedFacts)

/** Every column reference of an expression, at its own level and in its sublinks, as `f` meets it. */
const eachColumn = (e: Expr, f: (table: string, column: string) => void): void => {
	for (const c of exprFacts(e).columns) {
		f(c.table, c.column)
	}
}

/** The qualifiers of every column reference of an expression (ExprFacts `qualifiers`). */
const qualifiersOf = (e: Expr): ReadonlySet<string> => exprFacts(e).qualifiers

/** Whether an expression holds a VOLATILE call, at its level or in its sublinks: each evaluation of it may differ. */
const volatile = (e: Expr): boolean => exprFacts(e).volatile

/** The free qualifiers of an expression (ExprFacts `free`). */
const freeQualifiersOf = (e: Expr): ReadonlySet<string> => exprFacts(e).free

/** Whether an expression holds a sublink. */
const sublinked = (e: Expr): boolean => exprFacts(e).sublinked

/**
 * Whether an expression holds a sublink, a VOLATILE call or a match of a column as a pattern (ExprFacts `patternRead`),
 * which no binding or pushed conjunct carries: a pattern's match stays where its lowering wrote it, on rows in the order
 * of their patterns.
 */
const opaque = (e: Expr): boolean => sublinked(e) || volatile(e) || exprFacts(e).patternRead

/** Columns by the alias they are columns of. */
type ColumnsByAlias = ReadonlyMap<string, ReadonlySet<string>>

/**
 * What a statement reads of each written alias, by the alias. `named`: every column a reference of it names, anywhere
 * in it, what a probe made of a table delivers and a view's read selects, since the statement's text names each; an
 * alias two items declare names the columns of both. `read`: the columns PostgreSQL reads of it, the named ones but those
 * only a target of a derived table names that no reference outside the table reads (`readBy`), what a read's index-only
 * scan must store.
 */
interface Needs {
	readonly named: ColumnsByAlias
	readonly read: ColumnsByAlias
}

/** What a statement reads of each written alias (Needs). */
const neededColumns = (statement: SqlStatement): Needs => neededBy((t) => t.statement(statement))

/** What `walk`'s walk reads of each relation (Needs), by its alias. */
const neededBy = (walk: (t: Transform) => unknown): Needs => ({
	named: namedBy(walk),
	read: readBy(walk)
})

/** A walk that counts each column a reference names into its map, by its alias. */
class ColumnCount extends Transform {
	readonly #out: Map<string, Set<string>>

	constructor(out: Map<string, Set<string>>) {
		super(identityHooks)
		this.#out = out
	}

	override readonly expr = (x: Expr): Expr => {
		if (x.kind === "column" && x.table !== undefined) {
			this.#out.getOrInsertComputed(x.table, () => new Set<string>()).add(x.column)
		}
		return this.exprChildren(x)
	}
}

/** Every column a reference of `walk`'s walk names (Needs `named`), by its alias. */
const namedBy = (walk: (t: Transform) => unknown): ColumnsByAlias => {
	const out = new Map<string, Set<string>>()
	walk(new ColumnCount(out))
	return out
}

/** A column reference (Expr `column`). */
type ColumnExpr = Extract<Expr, { readonly kind: "column" }>

/**
 * `e` with each column reference `as` gives an expression for read as that expression, at its own level and in its
 * sublinks, every other column reference as it stands: the one rewrite of what a conjunct reads, through a derived
 * table's targets or outputs, a projection's, a renaming, or a value its level fixes.
 */
const columnsRead = (e: Expr, as: (column: ColumnExpr) => Expr | undefined): Expr =>
	new Transform({
		...identityHooks,
		expr: (x) => (x.kind === "column" ? (as(x) ?? x) : x)
	}).expr(e)

/**
 * The columns of `table` a level reads of its read written `written` (Binder `#keyFenced`): those the statement names of
 * it, `named`, and those its conjuncts still in its level read, `conjuncts`, at any depth of them, each a column of the
 * table, in name order.
 */
const readOf = (
	table: BindTable,
	written: string,
	named: NonEmptyReadonlyArray<string>,
	conjuncts: ReadonlyArray<Expr>
): NonEmptyReadonlyArray<string> => {
	const read = new Set<string>(named)
	for (const c of conjuncts) {
		columnsRead(c, (x) => {
			if (x.table === written && table.columns.has(x.column)) {
				read.add(x.column)
			}
			return undefined
		})
	}
	const [r0, ...rs] = [...read].toSorted(compareStrings)
	return r0 === undefined ? defect("a read delivering a column at least") : [r0, ...rs]
}

/** Every name `query` writes a FROM source under, or reads a column of, at any depth of it. */
const namesIn = (query: OperandSelect): ReadonlySet<string> => {
	const names = new Set(namedBy((t) => t.select(query)).keys())
	new Transform({
		...identityHooks,
		fromSource: (source) => {
			const written = writtenOf(source)
			if (written !== undefined) {
				names.add(written)
			}
			return source
		}
	}).select(query)
	return names
}

/**
 * Names apart from `taken`, one per name it is asked for, the same each time it is asked for one: `e1`, `e2` and on,
 * each the first of them neither in `taken` nor given already.
 */
const apartFrom = (taken: ReadonlySet<string>): ((name: string) => string) => {
	const given = new Map<string, string>()
	let next = 1
	return (name) =>
		given.getOrInsertComputed(name, () => {
			while (taken.has(`e${next}`)) {
				next += 1
			}
			const apart = `e${next}`
			next += 1
			return apart
		})
}

/**
 * Whether PostgreSQL may leave unread a target of a derived table over `query` that no reference outside the table
 * reads: a plain core's, neither a set operation nor DISTINCT, whose rows no GROUP BY, HAVING or ORDER BY reads by its
 * targets. allpaths.c remove_unused_subquery_outputs sets each such target to a NULL of its type (one a sort or a group
 * names it keeps, and a set operation or plain DISTINCT it leaves whole), and a subquery pulled up into its reader
 * leaves it unreferenced.
 */
const outputsDroppable = (query: OperandSelect): boolean =>
	query.body.kind === "core" &&
	query.body.distinct === false &&
	query.body.groupBy.length === 0 &&
	query.body.having.length === 0 &&
	query.orderBy.length === 0

/** A target of a derived table held unread (readBy): the table's alias, the column the target names, its expression. */
interface HeldTarget {
	readonly table: string
	readonly column: string
	readonly expr: Expr
}

/**
 * ColumnCount's walk but at a derived table whose outputs PostgreSQL may leave unread (outputsDroppable): each target
 * it may leave unread handed to `hold` rather than counted, which readBy counts once a reference reads its column. One
 * class, where each readBy made a class of its own.
 */
class HeldTargetCount extends ColumnCount {
	readonly #hold: (target: HeldTarget) => void

	constructor(out: Map<string, Set<string>>, hold: (target: HeldTarget) => void) {
		super(out)
		this.#hold = hold
	}

	override source(source: FromSource): FromSource {
		if (source.kind !== "derived" || !outputsDroppable(source.query)) {
			return super.source(source)
		}
		const query = source.query
		const body = query.body
		if (body.kind !== "core" || body.distinct !== false) {
			return super.source(source)
		}
		const names = selectNames(query)
		const kept = body.targets.filter((t, i) => {
			const column = names[i]
			if (column === undefined || opaque(t.expr) || returnsSet(t.expr)) {
				return true
			}
			this.#hold({ table: source.alias, column, expr: t.expr })
			return false
		})
		super.source({ ...source, query: { ...query, body: { ...body, targets: kept } } })
		return source
	}
}

/**
 * The columns PostgreSQL reads of each relation of `walk`'s walk (Needs `read`), by its alias: each a reference names,
 * but those a target of a derived table names (outputsDroppable) that no reference outside the table reads, the table's
 * column of the target's name never read, nor a reference of a target this one's reading makes read, to the fixed point:
 * a target is read once a reference reads its column. A target that is volatile, holds a sublink or returns a set is read
 * whatever reads it, as allpaths.c keeps it.
 */
const readBy = (walk: (t: Transform) => unknown): ColumnsByAlias => {
	const out = new Map<string, Set<string>>()
	/** The targets held unread, each the derived table's alias and the column it names. */
	let held: Array<HeldTarget> = []
	const count = new HeldTargetCount(out, (h) => {
		held.push(h)
	})
	walk(count)
	const isRead = (h: { readonly table: string; readonly column: string }): boolean =>
		out.get(h.table)?.has(h.column) === true
	let reached = held.filter(isRead)
	while (reached.length > 0) {
		held = held.filter((h) => !isRead(h))
		for (const h of reached) {
			count.expr(h.expr)
		}
		reached = held.filter(isRead)
	}
	return out
}

/**
 * A binding of `alias`'s key a conjunct states (SideKey, a column or a computed key), its key `side` as the conjunct
 * writes it: an equality of the key with a value that reads no column of `alias` (`=`), its membership in a list of such
 * values (`in`), or its equality with an element of such an array (`any`).
 */
type Binding = SideKey & {
	readonly conjunct: Expr
	readonly side: Expr
	readonly schema: string | undefined
} & (
		| { readonly op: "="; readonly value: Expr }
		| { readonly op: "in"; readonly list: Extract<Expr, { readonly kind: "inList" }>["list"] }
		| { readonly op: "any"; readonly value: Expr }
		| { readonly op: "among"; readonly value: Expr; readonly among: AmongOne }
	)

/** A binding of a key by its equality with one value (Binding `=`), what a row equality and a tuple id bind. */
type Equality = Extract<Binding, { readonly op: "=" }>

/**
 * The walked equalities of a stored read whose index the statement's shape carries (Binder `#walkedKey`): `key`, each
 * an equality of a column of its own with a column of a walked row, and `order`, the columns of the table's key they
 * lead, the order its fence walks that key's index in (Binder `#keyFenced`).
 */
interface WalkedKey {
	readonly table: BindTable
	readonly key: NonEmptyReadonlyArray<Equality>
	readonly order: NonEmptyReadonlyArray<string>
}

/**
 * The values a binding reads (Binding), each a value its key is bound by, so the binding is fixed where each is: an
 * equality's value, a list of one; a membership's list; an `= ANY`'s array.
 */
const valuesOf = (b: Binding): NonEmptyReadonlyArray<Expr> => (b.op === "in" ? b.list : [b.value])

/**
 * A key of `alias` a side of a conjunct is (`keyOf`), by the name a binding binds it by (`column`): a column, whose name
 * is its own, or a computed key (`computed`), by its name (`computedName`).
 */
type SideKey =
	| { readonly kind: "column"; readonly column: string }
	| { readonly kind: "computed"; readonly column: string; readonly computed: ComputedSide }

/**
 * The key of `alias`, read in `table`, a side of a conjunct over it is (SideKey), as a binding binds it, a range ranges
 * it (`rangedKeyOf`) and an index holds it (`indexHeld`), the one judgement of which key a side is: a column of `alias`
 * as PostgreSQL reads it (`relabeled`, through a collation and the casts it makes no conversion of), by its name; a
 * computed key of `alias` (`computedSideOf`) where the comparison is the builtin one (`schema` none), which a computed
 * key's expression index reads, by its name (`computedName`); none for any other side. `columns` alone reads no
 * computed key.
 */
const keyOf = (
	e: Expr,
	alias: string,
	table: BindTable | undefined,
	schema: string | undefined,
	keys: "columns" | "keys"
): SideKey | undefined => {
	const ref = relabeled(e, alias, table)?.ref
	if (ref !== undefined) {
		return { kind: "column", column: ref.column }
	}
	const side = keys === "keys" && schema === undefined ? computedSideOf(e, alias) : undefined
	return side === undefined
		? undefined
		: { kind: "computed", column: computedName(side), computed: side }
}

/**
 * A conjunct as a binding of the read of `alias`: an equality of one of its keys (`keyOf`, its columns alone for
 * `columns`, its computed keys too for `keys`), an IN list, an `= ANY` of an array, a sublink's ARRAY(...) among them,
 * or a membership (Expr `among`), whose value its level fixes where the sublink or the rows read nothing of the level
 * (`freeQualifiersOf`), an InitPlan PostgreSQL runs once, so a seek reads the rows at the array's values; none for a
 * conjunct holding any other sublink or a VOLATILE call (`opaque`).
 */
const bindingBy = (
	c: Expr,
	alias: string,
	table: BindTable | undefined,
	keys: "columns" | "keys"
): Binding | undefined => {
	if (c.kind === "equalsAny") {
		const key = opaque(c.expr) ? undefined : keyOf(c.expr, alias, table, c.schema, keys)
		return key !== undefined &&
			(c.array.kind === "array" || !opaque(c.array)) &&
			!freeQualifiersOf(c.array).has(alias)
			? { conjunct: c, ...key, side: c.expr, value: c.array, schema: c.schema, op: "any" }
			: undefined
	}
	if (c.kind === "among") {
		const [column] = c.among.columns
		const key = opaque(column.expr)
			? undefined
			: keyOf(column.expr, alias, table, column.schema, keys)
		const value = amongArray(c.among)
		return key !== undefined && !freeQualifiersOf(value).has(alias)
			? {
					conjunct: c,
					...key,
					side: column.expr,
					value,
					schema: column.schema,
					op: "among",
					among: c.among
				}
			: undefined
	}
	if (opaque(c)) {
		return undefined
	}
	if (c.kind === "binary" && c.op === "=") {
		const left = keyOf(c.left, alias, table, c.schema, keys)
		if (left !== undefined && !qualifiersOf(c.right).has(alias)) {
			return { conjunct: c, ...left, side: c.left, value: c.right, schema: c.schema, op: "=" }
		}
		const right = keyOf(c.right, alias, table, c.schema, keys)
		if (right !== undefined && !qualifiersOf(c.left).has(alias)) {
			return { conjunct: c, ...right, side: c.right, value: c.left, schema: c.schema, op: "=" }
		}
		return undefined
	}
	if (c.kind === "inList" && !c.not) {
		const key = keyOf(c.expr, alias, table, undefined, keys)
		return key !== undefined && !c.list.some((x) => qualifiersOf(x).has(alias))
			? { conjunct: c, ...key, side: c.expr, list: c.list, schema: undefined, op: "in" }
			: undefined
	}
	return undefined
}

/** A conjunct as a binding of a column of `alias` (`bindingBy`). */
const columnBindingOf = (
	c: Expr,
	alias: string,
	table: BindTable | undefined
): Binding | undefined => bindingBy(c, alias, table, "columns")

/**
 * A conjunct as a binding of the read of `alias` (Binding): of a column or of a computed key (`bindingBy`), a computed
 * key bound by its name (`computedName`), which only a table that holds the key as a column of its own binds
 * (`withComputedKeys`).
 */
const bindingOf = (c: Expr, alias: string, table: BindTable | undefined): Binding | undefined =>
	bindingBy(c, alias, table, "keys")

/**
 * The bindings `pool` states of `alias`'s columns, read in `table` (`bindingOf`), each of a column a B-tree holds
 * (`btreeColumn`): what a seek, a lookup or a probe of the read binds.
 */
const btreeBindings = (
	pool: ReadonlyArray<Expr>,
	alias: string,
	table: BindTable
): ReadonlyArray<Binding> =>
	pool.flatMap((c) => {
		const b = bindingOf(c, alias, table)
		return b !== undefined && btreeColumn(table, b.column) !== undefined ? [b] : []
	})

/** Whether a read's `access` reaches its rows through an index (Served), never whole. */
const throughIndex = (access: OneAccess): access is Served => access.kind !== "whole"

/**
 * Whether `access` reaches an OR's arm through one index search that answers every conjunct of the arm, `conjuncts`
 * (`answered`). Rows past an index condition that a filter of anything else removes are rows no page bound holds
 * (Binder `#armed`).
 */
const wholly =
	(conjuncts: ReadonlyArray<Expr>) =>
	(access: OneAccess): access is Served =>
		throughIndex(access) && conjuncts.every((c) => answered(access).includes(c))

/**
 * Whether the index engine serves the lookup `access` asks (requests.ts undigestedTexts): no text of no byte bound it
 * binds by equality is left undigested where its other equalities bind no key of `table`. An OR's arm whose lookup it
 * would refuse is no arm its OR is read by (Binder `#armed`): the OR stays the filter it is.
 */
const representable = (table: BindTable, access: Served): boolean => {
	const equal = boundEqualities(access)
	return !isNonEmpty(
		undigestedTexts(equal, {
			unbounded: (c) => {
				const column = table.columns.get(c)
				return column?.kind === "text" && column.bytes === "unbounded"
			},
			digested: (c) => {
				const owed = table.owed.get(c)
				return owed?.kind === "digest" && equal.includes(owed.column)
			},
			keyed: (others) => holdsKey(table, new Set(others))
		})
	)
}

/** The columns a read's `access` binds by equality, the lookup's own: its bindings, a row's columns; none of a search. */
const boundEqualities = (access: Served): ReadonlyArray<string> => {
	switch (access.kind) {
		case "seek":
		case "ordered":
		case "range":
		case "allen":
			return columnsOf(access.eq)
		case "row":
			return access.columns
		case "nearest":
		case "network":
		case "search":
			return []
	}
}

/**
 * The conjuncts one search of a read's `access` answers (OneAccess): its index's conditions (`accessConjuncts`), and an
 * Allen relation's rechecks (`rechecks`), the atoms of its range and their NOTs, which test its GiST descent's
 * candidates.
 *
 * The page law judges such a read as it judges a strict cell's: a keyed read, 2 × (S × h + R) pages for its S searches
 * and R rows (test/pg/physical/page-law.ts). The candidates its rechecks discard count as no rows of its own. No
 * B-tree bounds a box (docs/open-work.md ALLEN-2D-CELLS).
 */
const answered = (access: OneAccess): ReadonlyArray<Expr> =>
	access.kind === "allen"
		? [...accessConjuncts(access), ...access.rechecks]
		: accessConjuncts(access)

/**
 * Whether an index of `alias`, read in `table`, holds `e`: a key of it (`keyOf`), a column as PostgreSQL reads it or a
 * computed key the table holds as a column of its own (`computedName`), which a binding of the read states
 * (`withComputedKeys`). A computed key the table holds no column for, whose value no index holds (requests.ts
 * holdsEquality, a set's union among them) or one beside the read's least unbounded key (requests.ts
 * boundComputedKeys), is a filter, never a missed index.
 */
const indexHeld = (e: Expr, alias: string, table: BindTable): boolean => {
	const key = keyOf(e, alias, table, undefined, "keys")
	return (
		key !== undefined && (key.kind === "column" || btreeColumn(table, key.column) !== undefined)
	)
}

/**
 * The first of `conjuncts` that equates a key of `alias` with a value `driving` says its level drives (an earlier
 * item's column, an enclosing level's, a parameter, a constant), which no binding of the read states (`bindingOf`), its
 * conjunct normalization (`decomposed`) leaving it whole: an `=` of a side an index of `alias` holds (`indexHeld`) and a
 * side reading none of it, or such a side's membership in a list
 * or an array of such values; none where the value is VOLATILE, which no index condition reads. A side that reads
 * `alias` beside a parameter, a clock or an outer value is no key an index holds: its comparison is a filter. A keyed read of the table whole beside one asks no index of the read (Binder
 * `#keyedWhole`).
 */
const undecomposedEquality = (
	conjuncts: ReadonlyArray<Expr>,
	alias: string,
	table: BindTable,
	driving: (value: Expr) => boolean
): Expr | undefined =>
	conjuncts.find((c) => {
		if (columnBindingOf(c, alias, table) !== undefined) {
			return false
		}
		const sides: ReadonlyArray<readonly [Expr, ReadonlyArray<Expr>]> =
			c.kind === "binary" && c.op === "="
				? [
						[c.left, [c.right]],
						[c.right, [c.left]]
					]
				: c.kind === "equalsAny"
					? [[c.expr, [c.array]]]
					: c.kind === "among"
						? [[c.among.columns[0].expr, [amongArray(c.among)]]]
						: c.kind === "inList" && !c.not
							? [[c.expr, c.list]]
							: []
		return sides.some(
			([own, values]) =>
				indexHeld(own, alias, table) &&
				values.every(
					(value) => !qualifiersOf(value).has(alias) && !volatile(value) && driving(value)
				)
		)
	})

/** Whether `e` is the column `column` of `alias`, bare: no collation, no cast. */
const isBareColumn = (e: Expr, alias: string, column: string): boolean =>
	e.kind === "column" && e.table === alias && e.column === column

/**
 * Whether the binding `by` of the read `written` implies its binding `b`, so a read at `by`'s value reads only rows `b`
 * admits: `b` the membership (Expr `among`) of a column, bare, among one column, bare, of every row of a CTE,
 * `x.k = ANY (ARRAY(SELECT DISTINCT h.c FROM n AS h))`; `by` the equality of the same column, bare, at the same
 * operator, with the same column of a relation `here` sees as a read of the same CTE, one its statement computes once
 * (Declared `cte`), `x.k = d.c`. Each row `d` delivers is a row of `n`, so a value of `x.k` equal to its `c` is among
 * `n`'s values of `c`, at the operator and collation of the same two columns: the membership is a fact the equality
 * implies (write/probe.ts amongHeld states it beside the equality so a set join reaches the stored rows by index). A
 * read the equality drives or fixes reaches its rows at the equality's value, once a row, where the membership an index
 * condition or filter beside it would read the array's every element again at each (btree preprocessing an `= ANY`
 * array at each rescan, nbtutils.c _bt_preprocess_array_keys): its work the product of the read's rows and the CTE's,
 * where the equality's is the read's alone. So the binding states no implied membership (`impliedBy`). Any other pair:
 * false.
 */
const impliedMembership = (b: Binding, by: Binding, written: string, here: Env): boolean => {
	if (
		b.op !== "among" ||
		by.op !== "=" ||
		b.column !== by.column ||
		b.schema !== by.schema ||
		!isBareColumn(b.side, written, b.column) ||
		!isBareColumn(by.side, written, by.column) ||
		by.value.kind !== "column" ||
		by.value.table === undefined
	) {
		return false
	}
	const reads = here.relations.get(by.value.table)?.reads
	const [from, ...froms] = b.among.from
	return (
		reads?.kind === "onceCte" &&
		b.among.where.length === 0 &&
		from?.kind === "cte" &&
		froms.length === 0 &&
		here.ctes.get(from.name) === reads.cte &&
		isBareColumn(b.among.columns[0].key, sourceQualifier(from), by.value.column)
	)
}

/**
 * The bindings among `bindings` of the read `written` that one of `by`, the equalities that drive or fix it, implies
 * (`impliedMembership`): the memberships its binding drops, each conjunct stated neither in the read's access nor its
 * filter, so the read reaches its rows at the equality's value and reads no array again at each. The one predicate of
 * every read an earlier item or an enclosing level binds: a SELECT's probe or seek (Binder `tableEntry`, `by` its
 * bindings) and a write's target the items beside it drive (Binder `written`, `by` its driven bindings), an UPDATE's
 * FROM, a DELETE's USING. A read no equality drives or fixes, a whole one joined by hash, keeps its membership, its
 * access path to the stored rows by index.
 */
const impliedBy = <B extends Binding>(
	bindings: ReadonlyArray<B>,
	by: ReadonlyArray<Binding>,
	written: string,
	here: Env
): ReadonlyArray<B> =>
	bindings.filter((b) => by.some((d) => impliedMembership(b, d, written, here)))

/**
 * The equalities `pool`, conjuncts of the level that reads `written`, owes for the columns it binds (BindTable `owed`),
 * each binding judged where the read's scan stands (`scope`, `scanBinds`), so a later item's equality owes nothing and
 * binds nothing: for each equality of a column of `written` with a value bound before the scan, where another column's
 * value is fixed by it (OwedColumn), that column's equality with the value it holds there, `<column> = <its value>`
 * (`owedValue`), unless a binding of the pool binds that column already. Each is implied by the equality it is owed by,
 * so it changes no result; it binds a column an index holds where the binding column is the residual check beside it:
 * a text's digest, a 32-byte key a B-tree holds (physical/indexes/engine.ts refusedUndigested), or the key field a
 * generated field shifts, which the relation's key leads with. The one derivation of such a binding, whoever wrote the
 * equality: a rule, a navigation, an upkeep matching a stored row back to its sources, a write's target.
 */
const owedEqualities = (
	table: BindTable,
	written: string,
	pool: Array<Expr>,
	scope: ScanScope
): void => {
	if (table.owed.size === 0) {
		return
	}
	const scoped = (c: Expr): Binding | undefined => {
		const b = bindingOf(c, written, table)
		return b !== undefined && scanBinds(scope, b) ? b : undefined
	}
	const bound = new Set(
		pool.flatMap((c) => {
			const b = scoped(c)
			return b === undefined ? [] : [b.column]
		})
	)
	const owed = pool.flatMap((c): ReadonlyArray<Expr> => {
		const b = scoped(c)
		if (b?.op !== "=") {
			return []
		}
		const fixed = table.owed.get(b.column)
		if (fixed === undefined || bound.has(fixed.column)) {
			return []
		}
		bound.add(fixed.column)
		return [eq(col(written, fixed.column), owedValue(fixed, b.value))]
	})
	appendAll(pool, owed)
}

/** Whether a set of bound columns holds a unique key of `table` whole, so its read reaches one row at most. */
const holdsKey = (table: BindTable, bound: ReadonlySet<string>): boolean =>
	holdsKeyOf(keysOf(table), (c) => bound.has(c))

/**
 * What equalities binding the columns `bound` of `table` reach of its rows (sql/read-reach.ts Reach): `key` where they
 * hold a unique key of it whole, `many` where one of them is a column of many values (BindColumn `holds`: a key's, a
 * reference's or any field's of a type of many values), else `few`. The one judgement of a read's equalities, fixed
 * (Binder `#oneAccess`) or driven by an earlier item's row (`tableEntry`).
 */
const reachOf = (table: BindTable, bound: ReadonlyArray<string>): Reach =>
	readReach(
		holdsKey(table, new Set(bound)),
		bound.flatMap((c) => {
			const held = btreeColumn(table, c)
			return held === undefined ? [] : [held.holds]
		})
	)

/** The request of a read of `table` at `bound`, its installed columns, each a key it binds by equality. */
const requestOf = (
	table: BindTable,
	bound: NonEmptyReadonlyArray<string>,
	trailing: ReadonlyArray<string>,
	use: AccessUse
): AccessIndexRequest => {
	const key = (c: string): IndexKey => {
		const column = keyColumnOf(table, c)
		return column === undefined
			? defect(`a bound column of ${table.relation} a B-tree holds; ${c} is none`)
			: { column, dir: "asc", opclass: defaultOpclass }
	}
	return {
		relation: table.relation,
		keys: { equality: bound.map(key), ordered: trailing.map(key) },
		method: "btree",
		role: "access",
		use,
		rows: everyRow
	}
}

/**
 * How a read a driving row reaches meets the rows at its bound columns (sql/ast.ts ProbeBy, `#driven`): at a key, at
 * most one row (`key`); every row there in no order (`rows`); or every row there, or only the last, in an order of its
 * columns past the bound ones (`ordered`), which the index it reads through must hold after them.
 */
type DrivenReach =
	| { readonly kind: "key" }
	| { readonly kind: "rows" }
	| { readonly kind: "ordered"; readonly order: NonEmptyReadonlyArray<string> }

/**
 * The index a driven read at `bound` of `table` asks for (`#driven`): a key's lookup; a lookup of its rows, every
 * bound column fixed by equality in any order; or an ordered seek, its bound columns fixed and then its order's, an
 * index holding that order after them, each of which a B-tree of the table must hold: a read in an order no index holds
 * sorts every row of its group for each driving row, so an order column the catalog holds no B-tree column of is an
 * internal compiler error, as a missed index is.
 */
const drivenRequest = (
	table: BindTable,
	bound: NonEmptyReadonlyArray<string>,
	reach: DrivenReach
): AccessIndexRequest => {
	switch (reach.kind) {
		case "key":
			return requestOf(table, bound, [], "key lookup")
		case "rows":
			return requestOf(table, bound, [], "join key")
		case "ordered":
			return orderedRequest(
				table,
				walkOf(
					table,
					bound,
					reach.order.map((column) =>
						btreeColumn(table, column) === undefined
							? defect(
									`an ordered read of ${table.relation} in an order of ${column}, which no B-tree column of its table holds`
								)
							: { column, dir: "asc" as const }
					)
				),
				"take seek"
			)
	}
}

/**
 * The index a walk of `table` reads, its columns `equal` bound by `=`, in the order `order` (`orderedIndex`,
 * `drivenRequest`), the one rule of it: first the columns whose equality fixes an order past them (BindColumn
 * `fixesOrder`), in `equal`'s order; then the walked order: each column whose `=` fixes none (a vector's) first
 * (`leading`, but those the order already begins with), then `order` past the fixed columns and the leading ones, each
 * column once. PostgreSQL drops from an index's order a column a mergejoinable `=` binds to a value and keeps every other
 * (pathkeys.c pathkey_is_redundant), so a vector's `=` leaves its column in the index's order; it has one value in every
 * row the read returns, its B-tree class's `=` the equality it binds (vector_ops), so an ORDER BY led by it orders the
 * rows as the read's own does, wherever the order names it, and its statement states it first (LevelAccess `ordered`
 * `leading`, ProbeBy `order`), which the index's order then is, no Sort above it. The walk's boundary is the first
 * column of its walked order no `=` binds (`boundary`): where it starts, the one column past its equalities a
 * membership or a range of the walk may bind; none where every walked column is equal.
 */
const walkOf = (
	table: BindTable,
	equal: ReadonlyArray<string>,
	order: ReadonlyArray<OrderedColumn>
): OrderedIndex => {
	const equated = (fixes: boolean) => [
		...new Set(equal.filter((c) => btreeColumn(table, c)?.fixesOrder === fixes))
	]
	const fixed = equated(true)
	const unfixing = equated(false)
	const stated = order.filter(
		(o, at) => !fixed.includes(o.column) && order.findIndex((p) => p.column === o.column) === at
	)
	const head = stated.findIndex((o) => !unfixing.includes(o.column))
	const begun = head === -1 ? stated : stated.slice(0, head)
	const leading = unfixing.filter((c) => !begun.some((o) => o.column === c))
	const walked = [
		...leading.map((column) => ({ column, dir: "asc" as const })),
		...stated.filter((o) => !leading.includes(o.column))
	]
	return {
		fixed,
		leading,
		order: walked,
		boundary: walked.find((o) => !unfixing.includes(o.column))?.column
	}
}

/**
 * The index an ordered read of `table` reads, at `bound`, its bindings' columns each by its operator, in the order
 * `order` (`orderedOf`): its walk at the columns an `=` binds (`walkOf`). None where a membership binds a column other
 * than the walk's boundary: its rows hold each of its values, so no order past it is the rows', and behind the
 * boundary its values are an index condition PostgreSQL 19 reads by a skip scan, a descent for each distinct value of
 * the columns before it; nor where a column would lead an ORDER BY that none may lead (`leads`, a DISTINCT's): a read
 * that seeks its bound columns instead and sorts the rows they reach.
 */
const orderedIndex = (
	table: BindTable,
	bound: ReadonlyArray<Pick<Binding, "column" | "op">>,
	order: ReadonlyArray<OrderedColumn>,
	leads: boolean
): OrderedIndex | undefined => {
	const index = walkOf(
		table,
		bound.filter((b) => b.op === "=").map((b) => b.column),
		order
	)
	return (leads || index.leading.length === 0) &&
		bound.every((b) => b.op === "=" || b.column === index.boundary)
		? index
		: undefined
}

/**
 * An ordered read's index (`walkOf`): its fixed columns, then its order, its leading columns first, which its
 * statement's ORDER BY states ahead of its own, and its boundary, the first column of its order no `=` binds.
 */
interface OrderedIndex {
	readonly fixed: ReadonlyArray<string>
	readonly leading: ReadonlyArray<string>
	readonly order: ReadonlyArray<OrderedColumn>
	readonly boundary: string | undefined
}

/**
 * Whether a walk of `index` starts at `key`, the key the read ranges (Binder `#oneAccess`; a read that ranges none
 * starts its walk at its fixed columns' first entry): its boundary (OrderedIndex `boundary`), which the range then
 * bounds as an index condition, so the walk starts at the range's first entry and stops once k rows are out, 2 × (h + k) pages. A range of
 * any other key bounds no start: PostgreSQL 19 reads it by a skip scan (nbtpreprocesskeys.c, a skip array of each
 * column before it), a descent for each distinct value of those columns until k rows are out, or as a filter of each
 * entry the walk passes, h + k pages where the range is wide but up to the whole index where it is selective, past the
 * one search the page law holds such a scan to (test/pg/physical/page-law.ts searchesOf). So the read ranges its key
 * and sorts the M rows it matches instead, 2 × (h + M) pages, the bound of a scan that returns them, wide or
 * selective. Its ceiling is M, not k, past h + k where the range is wide and the take small: no one index of the read
 * both bounds its range and orders it, so none reaches h + k for both, the walk's pages h + k or the whole index, the
 * seek's h + M. A page's read walks past such a range all the same (`pageWalksPast`), fenced from it: its windows
 * together read each entry of the walk once, where a seek of the range reads its M rows for every window.
 */
const walksFrom = (index: Pick<OrderedIndex, "boundary">, key: RangedKey): boolean =>
	key.kind !== "suffix" && key.column === index.boundary

/** The request of an ordered read of `table` through `index`, a B-tree's, its fixed columns ascending, then its order. */
const orderedRequest = (
	table: BindTable,
	index: OrderedIndex,
	use: AccessUse
): AccessIndexRequest =>
	keyedRequest(
		table,
		"btree",
		{
			equality: ascending(index.fixed),
			ordered: index.order.map((o) => ({
				column: o.column,
				term: "column" as const,
				dir: o.dir,
				opclass: defaultOpclass
			}))
		},
		use
	)

/**
 * Whether PostgreSQL pushes the conjunct `c` past a security barrier into the view `written` reads (allpaths.c
 * subquery_push_qual under security_barrier, clauses.c contain_leaked_vars): a comparison of a column of the view by the
 * builtin `=`, `<`, `<=`, `>=` or `>`, a list or array membership by `=`, holding no sublink and no VOLATILE call, of no
 * column whose equality is leaky (`leaky`), each of whose operands is leak-free (`leakFree`); the binding reads no other
 * qual past one.
 */
const passesBarrier = (c: Expr, written: string, leaky: ReadonlySet<string>): boolean => {
	if (opaque(c)) {
		return false
	}
	const operands =
		c.kind === "binary" && c.schema === undefined && (c.op === "=" || rangeOperators.has(c.op))
			? [c.left, c.right]
			: c.kind === "inList" && !c.not
				? [c.expr, ...c.list]
				: c.kind === "equalsAny" && c.schema === undefined
					? [c.expr, c.array]
					: undefined
	if (operands === undefined || !operands.every(leakFree)) {
		return false
	}
	let passes = true
	eachColumn(c, (table, column) => {
		passes &&= table !== written || !leaky.has(column)
	})
	return passes
}

/**
 * Whether an operand of a comparison a security barrier's reader states is leak-free as contain_leaked_vars_walker
 * (PostgreSQL 19's clauses.c) judges it: a column through collations alone (a Var, or the Param an enclosing level's
 * column is read as, a CollateExpr above it), which calls nothing; or a value that reads no column, whose calls read no
 * Var and no Param but a statement's own placeholders, which contain_var_or_representative passes. Any call, operator
 * or cast over a column is held leaky, as pg_proc holds int4pl (`v.a + 1`) and lower (`lower(v.s)`), none of them
 * proleakproof: PostgreSQL keeps such a qual above the barrier, a filter of the view's scan.
 */
const leakFree = (e: Expr): boolean => columnOf(e) !== undefined || qualifiersOf(e).size === 0

/** The comparisons PostgreSQL reads as a B-tree's range of one column (nbtree's strategies `<`, `<=`, `>=`, `>`). */
const rangeOperators: ReadonlySet<string> = new Set(["<", "<=", ">", ">="])

/**
 * A key a range of a read ranges: a key a binding binds (SideKey, `keyOf`), a column of it or a computed key of it,
 * which only a table that holds the key (BindTable `computed`) ranges (`withComputedKeys`); or the suffix key of a text
 * column of it (sql/suffix.ts suffixKeyOf), by the column's name, which a judged read's suffix test states as a range
 * (sql/suffix.ts seekingSuffixes).
 */
type RangedKey = SideKey | { readonly kind: "suffix"; readonly column: string }

/**
 * The key of `alias`, read in `table`, a side of a range is (RangedKey): the key a binding of the side binds (`keyOf`),
 * a column through a collation or a cast PostgreSQL makes no conversion of, or a computed key a B-tree entry holds, its
 * value one a bound sizes (requests.ts computedKeyType, as `keyTyping` reads `table`), so a side ranges the key it binds;
 * else its column's suffix key, which no binding binds. None for a computed key no bound sizes: a hash index on it,
 * which serves its equality alone (`withComputedKeys`), orders nothing, and a B-tree no entry of which is proved to hold
 * it is refused (physical/indexes/engine.ts createIndex), so its range is a filter, whatever key its table holds.
 */
const rangedKeyOf = (e: Expr, alias: string, table: BindTable): RangedKey | undefined => {
	const bound = keyOf(e, alias, table, undefined, "keys")
	if (bound !== undefined) {
		return bound.kind === "column" ||
			computedKeyType(bound.computed.expr, keyTyping(table)) !== undefined
			? bound
			: undefined
	}
	const text = suffixKeyText(e)
	const of = text === undefined ? undefined : columnOf(text)
	return of?.table === alias ? { kind: "suffix", column: of.column } : undefined
}

/** Whether a ranged key is its column's suffix key (RangedKey `suffix`), else the key a binding binds: a request's term. */
const termOfRanged = (key: RangedKey): KeyTerm => (key.kind === "suffix" ? "suffix" : "column")

/** Whether two ranged keys are one key. */
const sameRanged = (a: RangedKey, b: RangedKey): boolean =>
	a.column === b.column && termOfRanged(a) === termOfRanged(b)

/**
 * A range of a key of `alias`, read in `table`, a conjunct states (`rangedKeyOf`): an ordering comparison of it with a
 * value reading no column of it, the key's side (`keyed`) and the value's. Its operator is the one its type resolves,
 * pg_catalog's or the extension's that defines the type (ir/compare.ts operatorSchemaOf), as an equality's is: a
 * vector's `<`, `<=`, `>=` and `>` are pgvector's, which its B-tree class orders by, so they range it as a builtin
 * type's do.
 */
const rangeOf = (
	c: Expr,
	alias: string,
	table: BindTable
):
	| {
			readonly conjunct: Expr & { readonly kind: "binary" }
			readonly key: RangedKey
			readonly keyed: Expr
			readonly value: Expr
	  }
	| undefined => {
	if (c.kind !== "binary" || !rangeOperators.has(c.op) || opaque(c)) {
		return undefined
	}
	const left = rangedKeyOf(c.left, alias, table)
	if (left !== undefined && !qualifiersOf(c.right).has(alias)) {
		return { conjunct: c, key: left, keyed: c.left, value: c.right }
	}
	const right = rangedKeyOf(c.right, alias, table)
	return right !== undefined && !qualifiersOf(c.left).has(alias)
		? { conjunct: c, key: right, keyed: c.right, value: c.left }
		: undefined
}

/** Which side of a range a conjunct bounds its column on. */
type RangeSide = "lower" | "upper"

/** The side `op` bounds its left operand on, by nbtree's strategies. */
const leftSide = (op: string): RangeSide => (op === ">" || op === ">=" ? "lower" : "upper")

/**
 * The side of `alias`'s key a range conjunct bounds (`rangeOf`), with the key and its value, and whether the bound is
 * strict (`<` or `>`): one comparison, a BETWEEN among them read as its two (`decomposed`), so each bound binds where
 * its own value is bound.
 */
const rangeSideOf = (
	c: Expr,
	alias: string,
	table: BindTable
):
	| {
			readonly key: RangedKey
			readonly keyed: Expr
			readonly value: Expr
			readonly side: RangeSide
			readonly strict: boolean
	  }
	| undefined => {
	const r = rangeOf(c, alias, table)
	if (r === undefined) {
		return undefined
	}
	const side = leftSide(r.conjunct.op)
	return {
		key: r.key,
		keyed: r.keyed,
		value: r.value,
		side: r.keyed === r.conjunct.left ? side : side === "lower" ? "upper" : "lower",
		strict: r.conjunct.op === "<" || r.conjunct.op === ">"
	}
}

/**
 * The one range of a read of `alias`, read in `table`, past its equalities `bindings` (Binder `#oneAccess`, `probeEntry`):
 * of each conjunct that ranges a key of it (`rangeSideOf`) against a term `bound` holds bound before the read's scan, a
 * B-tree column none of them binds or a text column's suffix key, the key bounded on both sides first, then the least
 * by name, where a column it or they bind holds many values; its conjuncts, those of the key, and its use, a text
 * column bounded on both sides a prefix search. Beside `conjuncts`, the read's, each comparison its level implies of it
 * (`offered`, Ordering `implied`) that so ranges a key, but one a conjunct of it states, which the range states where it
 * takes it, beside any the read's own conjuncts state of that side: PostgreSQL's B-tree keeps the tightest of a side's
 * bounds at each scan (nbtree's _bt_preprocess_keys). None where no conjunct so ranges a key.
 */
const rangedOf = (
	table: BindTable,
	alias: string,
	conjuncts: ReadonlyArray<Expr>,
	bindings: ReadonlyArray<Binding>,
	bound: (e: Expr) => boolean,
	offered: ReadonlyArray<Expr>
): Omit<Extract<OneAccess, { readonly kind: "range" }>, "kind" | "eq"> | undefined => {
	const equal = new Set(bindings.map((b) => b.column))
	const holds = (column: string) => btreeColumn(table, column)?.holds
	const many = bindings.some((b) => holds(b.column) === "many")
	const rangesIn = (cs: ReadonlyArray<Expr>) =>
		cs.flatMap((c) => {
			const r = rangeSideOf(c, alias, table)
			if (r === undefined || !bound(r.value)) {
				return []
			}
			const column = btreeColumn(table, r.key.column)
			const ranging =
				r.key.kind !== "suffix"
					? column !== undefined && !equal.has(r.key.column)
					: column?.kind === "text"
			return ranging ? [{ conjunct: c, ...r }] : []
		})
	const stated = rangesIn(conjuncts)
	/** A bound of a range, by its key, its side, whether it is strict and its value's text: one a conjunct states once. */
	const boundText = (r: (typeof stated)[number]): string =>
		`${termOfRanged(r.key)} ${r.key.column} ${r.side} ${r.strict} ${exprText(r.value)}`
	const statedBounds = new Set(stated.map(boundText))
	const ranges = [...stated, ...rangesIn(offered).filter((o) => !statedBounds.has(boundText(o)))]
	const ranged = ranges
		.map((r) => r.key)
		.filter((key, at, keys) => keys.findIndex((k) => sameRanged(k, key)) === at)
		.map((key) => {
			const sides = new Set(ranges.filter((r) => sameRanged(r.key, key)).map((r) => r.side))
			return { key, both: sides.has("lower") && sides.has("upper") }
		})
		.filter((r) => many || holds(r.key.column) === "many")
		.toSorted((x, y) =>
			x.both === y.both
				? compareStrings(x.key.column, y.key.column) ||
					compareStrings(termOfRanged(x.key), termOfRanged(y.key))
				: x.both
					? -1
					: 1
		)[0]
	if (ranged === undefined) {
		return undefined
	}
	const [c0, ...cs] = ranges.filter((r) => sameRanged(r.key, ranged.key)).map((r) => r.conjunct)
	return c0 === undefined
		? defect("a ranged key of a range conjunct")
		: {
				key: ranged.key,
				conjuncts: [c0, ...cs],
				use:
					ranged.both &&
					ranged.key.kind !== "suffix" &&
					table.columns.get(ranged.key.column)?.kind === "text"
						? "prefix search"
						: "range"
			}
}

/**
 * The matches of a column an operator other than a B-tree's makes against a value its level fixes (BindColumn): a
 * range's Allen relation, a network's containment, a search document's lexemes, a text's call pattern.
 */
type MatchKind = "allen" | "network" | "search" | "pattern"

/** The kind of column each match reads (BindColumn `kind`): a call pattern's a text's. */
const matchedColumn: { readonly [K in MatchKind]: BindColumn["kind"] } = {
	allen: "allen",
	network: "network",
	search: "search",
	pattern: "text"
}

/**
 * Whether an index of each kind of column serves the operator `op` with the column its operand `indexed`, against a
 * value its level fixes beside the equality a B-tree serves (BindColumn), as match_opclause_to_indexcol (PostgreSQL 19's
 * indxpath.c) takes a clause: its operator in the index's class with the column first, or its commutator (oprcom) in it
 * with the column second. A range's Allen relations, the range operators GiST's range_ops serves where the range has a
 * spelling first (core/opclass.ts `rangeOpsServes`, pointIn's `@>` among them), never `&<` or `&>` of a range second;
 * its `=` among them, though an equality like any column's joins its read's bindings first, and the B-tree seek or
 * lookup they ask (range_ops' B-tree class), which no match reads (`#oneAccess`); a network's containments, which
 * inet_ops serves on either side; a search document's match, the document first; a text's `~` of a pattern, the text
 * first, which gin_trgm_ops serves (core/opclass.ts trigramOpclass), its pattern a call's alone (`ginMatchesOf`). Any
 * other operator on such a column is a filter, never an access.
 */
const servedOperand: {
	readonly [K in MatchKind]: (op: string, indexed: IndexedOperand) => boolean
} = {
	allen: rangeOpsServes,
	network: (op) => op === "<<=" || op === "<<" || op === ">>=" || op === ">>" || op === "&&",
	search: (op, indexed) => op === "@@" && indexed === "first",
	pattern: (op, indexed) => op === "~" && indexed === "first"
}

/**
 * A match of `alias`'s column of `kind` a conjunct states, its operator one `serves` takes with the column the operand it
 * is (an index of the kind's, `servedOperand`): the column as a key's side is (`relabeled`, through a collation or a
 * cast PostgreSQL makes no conversion of), and a value reading no column of `alias` on the other side.
 */
const matchOf = (
	c: Expr,
	alias: string,
	kind: MatchKind,
	table: BindTable,
	serves: (op: string, indexed: IndexedOperand) => boolean
): { readonly column: string; readonly value: Expr } | undefined => {
	if (c.kind !== "binary" || c.schema !== undefined || opaque(c)) {
		return undefined
	}
	for (const [side, other, indexed] of [
		[c.left, c.right, "first"],
		[c.right, c.left, "second"]
	] as const) {
		const ref = relabeled(side, alias, table)?.ref
		if (
			ref !== undefined &&
			table.columns.get(ref.column)?.kind === matchedColumn[kind] &&
			serves(c.op, indexed) &&
			!qualifiersOf(other).has(alias)
		) {
			return { column: ref.column, value: other }
		}
	}
	return undefined
}

/**
 * What a probe reaches its rows by past its equalities (Binder `probeEntry`): its bindings alone, a seek of them; the one
 * range of a B-tree column after them that an earlier item drives (`rangedOf`); or the one Allen relation of a range
 * column an earlier item drives (`drivenAllen`), through its GiST index.
 */
type PastBindings =
	| { readonly kind: "bindings" }
	| {
			readonly kind: "range"
			readonly range: Omit<Extract<OneAccess, { readonly kind: "range" }>, "kind" | "eq">
	  }
	| ({ readonly kind: "allen" } & DrivenAllen)

/** A read's Allen relation an earlier item drives (`drivenAllen`): its range column, its conjunct and their rechecks. */
interface DrivenAllen {
	readonly column: string
	readonly conjunct: Expr
	readonly rechecks: ReadonlyArray<Expr>
}

/**
 * The Allen relation of a read of `alias`, read in `table`, that an earlier item of its level drives: a conjunct among
 * `conjuncts` that reads an earlier item (`drives`) and states a range operator range_ops serves with a range column of
 * the read (`matchOf`, `servedOperand.allen`) against a term bound before its scan (`before`), the least column's
 * first; with the read's atoms of that column, the NOT of each, which its GiST descent's candidates are tested by, as a
 * relation at a fixed value's are (OneAccess `allen` `rechecks`). A probe of its range column through its GiST index
 * for each row of the item, never a whole read a nested loop filters by the relation after joining (Law 2).
 */
const drivenAllen = (
	table: BindTable,
	alias: string,
	conjuncts: ReadonlyArray<Expr>,
	before: (e: Expr) => boolean,
	drives: (c: Expr) => boolean
): DrivenAllen | undefined => {
	const [first] = conjuncts
		.flatMap((c) => {
			const m = matchOf(c, alias, "allen", table, servedOperand.allen)
			return m !== undefined && drives(c) && before(m.value)
				? [{ conjunct: c, column: m.column }]
				: []
		})
		.toSorted((x, y) => compareStrings(x.column, y.column))
	return first === undefined
		? undefined
		: {
				column: first.column,
				conjunct: first.conjunct,
				rechecks: conjuncts.filter(
					(c) =>
						matchOf(c.kind === "not" ? c.expr : c, alias, "allen", table, isRangeOperator)
							?.column === first.column
				)
			}
}

/**
 * A containment of a scalar column of the read of `alias` in a range term that reads no column of the read and is bound
 * before its scan (`R @> x`, `x <@ R`), as the range of the column it is: `x >= lower(R)` and `x < upper(R)`. Every value
 * of a range type is nonempty, bounded and half-open (physical/range/storage.ts boundedShape, check/allen.ts), so the
 * two hold exactly where the containment does; rangedOf takes them as the one range of the column an earlier item
 * drives, a probe of its B-tree for each driving row, never a whole read a nested loop filters by the containment after
 * joining (Law 2). None for any other conjunct.
 */
const containedBounds = (
	c: Expr,
	alias: string,
	table: BindTable,
	before: (e: Expr) => boolean
): readonly [Expr, Expr] | undefined => {
	if (c.kind !== "binary" || c.schema !== undefined || opaque(c)) {
		return undefined
	}
	const sides =
		c.op === "@>"
			? { point: c.right, range: c.left }
			: c.op === "<@"
				? { point: c.left, range: c.right }
				: undefined
	const ref = sides === undefined ? undefined : relabeled(sides.point, alias, table)?.ref
	return sides === undefined ||
		ref === undefined ||
		table.columns.get(ref.column)?.kind !== "scalar" ||
		qualifiersOf(sides.range).has(alias) ||
		!before(sides.range)
		? undefined
		: [
				binary(">=", sides.point, call("lower", [sides.range])),
				binary("<", sides.point, call("upper", [sides.range]))
			]
}

/**
 * The index order a level's LIMIT states of the read its ORDER BY orders (sql/ast.ts AccessTag), with that ORDER BY: the
 * level's driving read, which the binding reads it into (LevelAccess `ordered`, `nearest`).
 */
interface OrderIntent {
	readonly tag: AccessTag
	readonly orderBy: ReadonlyArray<OrderItem>
	/**
	 * Whether the ORDER BY may be led by a column of one value (`orderedIndex`): a level of no DISTINCT, whose ORDER BY
	 * PostgreSQL holds to its targets (42P10).
	 */
	readonly leads: boolean
	/** The count each seek of the read's split takes where the level's rows are the read's alone (`seekTake`). */
	readonly take: Expr | undefined
	/**
	 * Whether the read walks its order's index past a key its conditions range that its walk does not start at
	 * (`pageWalksPast`, `walksFrom`): a page's, fenced from that range (Binder `tableEntry`).
	 */
	readonly walksPast: boolean
}

/**
 * Whether a level reads its one entry in no order of its own (Binder `#unordered`): no membership, no window call and a
 * GROUP BY of terms that read no relation, so no target leans on a key's functional dependency, which PostgreSQL
 * derives of a table and never of a derived one (its columns' grouping, 42803), its rows reaching its reader as a set
 * however the entry is read, deduplicated or aggregated above it, never
 * cut by a LIMIT of its own, which a level's order intent states and this level is read under none, nor ordered by an
 * ORDER BY of its own (Binder `#ordered`), which an index of that order serves.
 */
/**
 * How a level reads its one entry in no order of its own (`unorderedLevel`): every row of it for its aggregates
 * (`aggregated`), so a range its seek takes is read whole as well; or as the set of its rows (`set`), an arm's, a
 * DISTINCT's.
 */
type UnorderedLevel = "aggregated" | "set"

const unorderedLevel = (c: SelectCore): UnorderedLevel | undefined => {
	if (
		c.among.length > 0 ||
		entriesOf(c.from).length !== 1 ||
		!c.groupBy.every((e) => freeQualifiersOf(e).size === 0)
	) {
		return undefined
	}
	const calls: Array<OverRows> = []
	for (const t of c.targets) {
		visitLevelExpr(t.expr, (x) => {
			const over = overRowsOf(x)
			if (over !== undefined) {
				calls.push(over)
			}
		})
	}
	return calls.includes("window") ? undefined : calls.includes("aggregate") ? "aggregated" : "set"
}

/**
 * Whether a value is unknown where its statement is planned: it reads a parameter or a column, so a generic plan
 * estimates an equality at it by its column's distinct values alone (selfuncs.c var_eq_non_const), never by the value's
 * own frequency, which a literal's estimate reads (var_eq_const).
 */
const unknownAtPlanning = (e: Expr): boolean => {
	const read: Array<Expr> = []
	visitLevelExpr(e, (x) => {
		if (x.kind === "param" || x.kind === "column") {
			read.push(x)
		}
	})
	return read.length > 0
}

/**
 * The LIMIT a walk of its order's index states of itself (Binder `tableEntry`: a page's fenced walk, a few-key read's
 * walk): the largest bigint, which no read reaches, as a scalar sub-select PostgreSQL plans as an InitPlan, so planning
 * reads no count, its order a take's seek (AccessTag). A LIMIT whose count planning cannot read makes PostgreSQL plan
 * the walk for a tenth of its rows (planner.c preprocess_limit) and charge each path its startup and a tenth of its run
 * (pathnode.c adjust_limit_rows_costs), whatever its reader asks of it: a reader's ORDER BY passes the walk no share
 * (allpaths.c set_subquery_pathlist), and its own LIMIT then plans the walk, where an OFFSET 0 left it to plan every row
 * and sort them. A LIMIT also fences it as OFFSET 0 does (prepjointree.c is_simple_subquery, allpaths.c
 * subquery_is_pushdown_safe), so its reader's conditions stay above it.
 */
const unreachedLimit = (): Limit =>
	accessed(
		{ kind: "ordered", use: "take seek" },
		subquery(writtenSublink, () =>
			operandSelect(core([target(lit.int(int8Max, types.bigint))], [], []))
		)
	)

/**
 * The order a read its level reads in no order of its own walks its index in (Binder `tableEntry`): where the read's
 * equalities at values fixed before its scan (`own`) bind only columns of few values (BindColumn `holds`), one at a value
 * unknown at planning (`unknownAtPlanning`), whose generic estimate is one value's share whatever the value, and its
 * access is their roster's share alone (`whole`), its first key's columns past them; or, at a level that aggregates it
 * (`level`), a range past them, the column its range bounds. None for any other read, a range a level reads as a set
 * among them (a split's seek, already its index range), or where the key holds none past them.
 */
const fewKeyWalkOrder = (
	table: BindTable,
	shaping: OneAccess,
	own: ReadonlyArray<Binding>,
	level: UnorderedLevel
): NonEmptyReadonlyArray<string> | undefined => {
	const equal = own.flatMap((b) => (b.op === "=" ? [b] : []))
	if (
		!isNonEmpty(equal) ||
		!equal.every((b) => btreeColumn(table, b.column)?.holds === "few") ||
		!equal.some((b) => unknownAtPlanning(b.value))
	) {
		return undefined
	}
	if (shaping.kind === "range") {
		return level === "aggregated" &&
			shaping.key.kind === "column" &&
			shaping.eq.every((b) => equal.some((e) => e.column === b.column))
			? [shaping.key.column]
			: undefined
	}
	if (shaping.kind !== "whole") {
		return undefined
	}
	const past = (keysOf(table)[0] ?? []).filter((k) => !equal.some((b) => b.column === k))
	return isNonEmpty(past) ? past : undefined
}

/**
 * Whether a FROM source is rows the statement's arrays carry (FromSource `arrays`: a relation parameter's columns or a
 * write's input unnested together), which no stored table holds and no entry of its level binds.
 */
const parameterRows = (source: FromSource): boolean => source.kind === "arrays"

/**
 * Whether a page's read of `written`, a level of one read whose rows are its own (OrderIntent `take`, `seekTake`), walks
 * its order's index past a range of a key its walk does not start at (`walksFrom`), every item of its ORDER BY the read's
 * own (`seekOrders`, the read's columns and values its enclosing levels `enclosing` fix). A page is read window after
 * window, each past the last's anchor: walked, the windows of a range of n entries of its order's index read each entry
 * once among them, the range a filter of each, h + n pages for every window together, where a seek of the range reads
 * its M rows and sorts them for every window, M pages each, M²/k for the M rows read k at a time. So the read is a
 * fenced walk (Binder `tableEntry`), its range and its take above the fence, which no other index of the read serves.
 * A take of k rows is read once, and seeks its range (`walksFrom`).
 */
const pageWalksPast = (
	order: OrderIntent,
	written: string,
	enclosing: (a: string) => boolean
): boolean =>
	order.tag.kind === "ordered" &&
	order.tag.use === "page seek" &&
	order.take !== undefined &&
	order.orderBy.every((item) => seekOrders(item, (a) => a === written || enclosing(a)))

/**
 * The count each seek of a level's split read takes (OrderIntent `take`, Binder `tableEntry`): the level's LIMIT
 * `limit` past its OFFSET `offset`, where the level `c` orders one read's rows alone,
 * a simple core (sql/pull-up.ts simpleCore: no DISTINCT, grouping, aggregate, window or set-returning target) of one
 * entry and no membership among its items. The first k rows of a UNION ALL of disjoint seeks in an order lie among
 * the first k of each seek in that order (lower/shapes/union armBoundedUnion's argument), so each seek may take them
 * itself, an index walk that stops once k rows are out. None for any other level, whose rows its other entries or its
 * own clauses make past the read's.
 */
const seekTake = (c: SelectCore, limit: Expr, offset: Offset): Expr | undefined =>
	simpleCore(operandSelect(c)) !== undefined &&
	entriesOf(c.from).length === 1 &&
	c.among.length === 0
		? offset.kind === "none"
			? limit
			: binary("+", limit, offset.count)
		: undefined

/**
 * Whether each seek of a split read states its level's order item `item` as its own (Binder `tableEntry`, `taking`):
 * no literal, which an ORDER BY reads as a target's place, each seek's targets its own; at its own level no unqualified
 * column, a target's name, no call over rows (an aggregate or a window call) and no set-returning call; no VOLATILE
 * call, each evaluation of which may differ, so each seek orders its rows as its level does; and reading, outside its
 * sublinks' own items, only the relations `own` holds, the read's and its enclosing levels' (`fixedBy`).
 */
const seekOrders = (item: OrderItem, own: (a: string) => boolean): boolean => {
	if (item.expr.kind === "literal" || volatile(item.expr)) {
		return false
	}
	const unordered: Array<Expr> = []
	visitLevelExpr(item.expr, (x) => {
		if (
			(x.kind === "column" && x.table === undefined) ||
			overRowsOf(x) !== undefined ||
			returnsSet(x)
		) {
			unordered.push(x)
		}
	})
	return unordered.length === 0 && fixedBy(own)(item.expr)
}

/**
 * The value a conjunct excludes `alias`'s column `column`, read in `table`, at: a builtin `<>` of the column as a key's
 * side is (`relabeled`, through a collation or a cast PostgreSQL makes no conversion of) and a value reading no column
 * of `alias`, the one point of the column's values the conjunct removes; none for any other conjunct.
 */
const excludedPoint = (
	c: Expr,
	alias: string,
	column: string,
	table: BindTable | undefined
): Expr | undefined => {
	if (c.kind !== "binary" || c.op !== "<>" || c.schema !== undefined || opaque(c)) {
		return undefined
	}
	for (const [side, value] of [
		[c.left, c.right],
		[c.right, c.left]
	] as const) {
		if (relabeled(side, alias, table)?.ref.column === column && !qualifiersOf(value).has(alias)) {
			return value
		}
	}
	return undefined
}

/** A point a conjunct of a level excludes a column at (`excludedPoint`): the conjunct, its `<>`, and the value. */
interface Point {
	readonly conjunct: Expr
	readonly value: Expr
}

/**
 * The points `conjuncts`, a level's, exclude `alias`'s column `column` at (`excludedPoint`), each a value the level fixes
 * (`fixed`): the values the read of the column reaches no row at, which a range of it splits around (Binder
 * `tableEntry`) and a binding of it reads no item at (`gates`).
 */
const excludedPoints = (
	conjuncts: ReadonlyArray<Expr>,
	alias: string,
	column: string,
	table: BindTable | undefined,
	fixed: (e: Expr) => boolean
): ReadonlyArray<Point> =>
	conjuncts.flatMap((c) => {
		const value = excludedPoint(c, alias, column, table)
		return value !== undefined && fixed(value) ? [{ conjunct: c, value }] : []
	})

/** `e` with `alias`'s column `column` read as `as` (`columnsRead`), every other column reference as it stands. */
const readAs = (e: Expr, alias: string, column: string, as: Expr): Expr =>
	columnsRead(e, (x) => (x.table === alias && x.column === column ? as : undefined))

/**
 * Whether the range `bounds`, conjuncts over `alias`'s column `column`, holds the point `point` out: a bound of the
 * range that, the column read as the point (`readAs`), folds to false (`foldedConstant`), as a literal the range already
 * excludes does. Such a point is no point of the range, its `<>` implied by the range, so the read is the range alone,
 * one seek, its `<>` stated as true (`foldedText`), as a check the schema already proves emits nothing; split around
 * it, the read was a seek of the range's values below the point beside one above it, the first holding no value the
 * range reaches (judge-size's chain of unions: `kind > 100 AND kind < 0` read beside `kind > 100 AND kind > 0`, Node
 * read five times where four).
 */
const outsideRange = (
	point: Expr,
	bounds: ReadonlyArray<Expr>,
	alias: string,
	column: string
): boolean => bounds.some((c) => foldedConstant(readAs(c, alias, column, point)) === false)

/**
 * The items a binding of a column reads it at (Binding), each a value the column's points gate (`gatedBinding`): its
 * values (`valuesOf`), but an array's element where its value is an array, as the array's unnest under `elements`
 * delivers it.
 */
const itemsOf = (b: Binding, elements: string): NonEmptyReadonlyArray<Expr> => {
	switch (b.op) {
		case "any":
			return [col(elements, "e")]
		case "among":
			return [b.among.columns[0].key]
		case "=":
		case "in":
			return valuesOf(b)
	}
}

/**
 * Whether a condition admits the rows of the read that states it, as the binding folds it (`foldedConstant`): it folds
 * true or stays open, a run's values deciding it. Not where it folds false, NULL or to a constant the binding does not
 * fold (`unfoldable`), which PostgreSQL folds the read by as well, a Result of a false one-time filter no advice names
 * (PostgreSQL 19.0's EXPLAIN of `h = CASE WHEN 0 <> 0 THEN 0 ELSE NULLIF(0, 0) END`), so the condition it would be read
 * in place of stays as it stands (`gates`, Binder `#fixedLevel`).
 */
const admits = (e: Expr): boolean => {
	const f = foldedConstant(e)
	return f === true || f === open
}

/**
 * A condition as its read states it: where it folds true (`foldedConstant`), a fact of every row, its text as true
 * (`foldedText`); else itself.
 */
const asCondition = (e: Expr): readonly [] | readonly [Expr] =>
	foldedConstant(e) === true ? foldedText(true, [e]) : [e]

/**
 * Whether a binding of `alias`'s column gates a point a `<>` of the column excludes (`excludedPoints`), its array's
 * elements read under `elements`: the `<>` read at each item the binding reads the column at (`itemsOf`, `readAs`)
 * admits the read's rows (`admits`), true, no item the point, or open, a run's values deciding it, so the binding
 * restated reaches no row at the point (`gatedBinding`) and the `<>` holds of every row it reaches. Not where one folds
 * false, NULL or to a constant the binding does not fold: the gated item a NULL, an equality with it NULL and the read
 * no scan at all, so its `<>` stays the read's filter.
 */
const gates = (b: Binding, p: Point, alias: string, elements: string): boolean =>
	itemsOf(b, elements).every((item) => admits(readAs(p.conjunct, alias, b.column, item)))

/**
 * Whether a point's `<>`, read at an item of a membership list (`readAs`), folds false or NULL (`foldedConstant`): the
 * item is the point, or NULL, so the list reaches no row the `<>` keeps at it, and the list without it reaches exactly
 * the rows the two reach together (`gatedBinding`), `x IN ($a, 9) AND x <> 9` read as `x = $a`.
 */
const dropsItem = (gate: Expr): boolean => {
	const f = foldedConstant(gate)
	return f === false || f === null
}

/**
 * A binding of the read `alias` restated to reach no row at the points `points` of its column, each one it gates
 * (`gates`), its array's elements read under `elements`: each item it reads the column at (`itemsOf`) read
 * where the `<>` of each point holds of it, the column read as the item (`readAs`), and a NULL of its type where one
 * does not, which no row's column equals, `CASE WHEN <item> <> <point> THEN <item> ELSE NULLIF(<item>, <item>) END`, an
 * item whose every `<>` folds true and reads no placeholder (`asCondition`) as it stands; an array's elements those its
 * unnest delivers where each `<>` holds of them,
 * `= ANY (ARRAY(SELECT DISTINCT e FROM unnest(<array>) AS <elements>(e) WHERE e <> <point>))`, an InitPlan PostgreSQL
 * runs once, the array's NULL elements and a NULL point excluded as the `<>` excludes them. So the read's access path
 * reaches only rows its `<>`s admit, the column read once, by its index condition, never again in a filter beside it at
 * each row the index finds (Law 2), where the read at a point read and discarded each; and the binding restated reads
 * every placeholder of each `<>`, which its level then states nowhere (`excluding`).
 */
const gatedBinding = (
	b: Binding,
	points: NonEmptyReadonlyArray<Point>,
	alias: string,
	elements: string
): Binding => {
	const gate = (item: Expr): ReadonlyArray<Expr> =>
		points.flatMap((p) => asCondition(readAs(p.conjunct, alias, b.column, item)))
	const gated = (item: Expr): Expr => {
		const when = gate(item)
		return isNonEmpty(when)
			? {
					kind: "case",
					whens: [{ when: and(when), result: item }],
					else: { kind: "nullif", expr: item, absent: item }
				}
			: item
	}
	switch (b.op) {
		case "=": {
			const value = gated(b.value)
			return {
				...b,
				value,
				conjunct: { kind: "binary", op: "=", left: b.side, right: value, schema: b.schema }
			}
		}
		case "in": {
			const [i0, i1, ...is] = b.list
			const list = [gated(i0), gated(i1), ...is.map(gated)] as const
			return { ...b, list, conjunct: { kind: "inList", expr: b.side, list, not: false } }
		}
		case "any": {
			const [element] = itemsOf(b, elements)
			const value = arrayInside(writtenSublink, () =>
				select(
					distinctCore(
						[target(element)],
						[
							{
								kind: "function",
								call: call("unnest", [b.value]),
								alias: elements,
								columns: { kind: "named", names: ["e"], ordinality: false },
								lateral: false,
								rows: "operand"
							}
						],
						gate(element)
					)
				)
			)
			return {
				...b,
				value,
				conjunct: { kind: "equalsAny", expr: b.side, array: value, schema: b.schema }
			}
		}
		case "among": {
			const among = rewrittenInside(b.among, (a) => ({
				...a,
				where: [...a.where, ...gate(a.columns[0].key)]
			}))
			return { ...b, among, value: amongArray(among), conjunct: { kind: "among", among } }
		}
	}
}

/**
 * A binding of the read `alias` beside the points `points` its level excludes its column at (`excludedPoints`): the
 * binding restated to reach no row at each point it gates (`gates`, `gatedBinding`), itself where it gates none; and
 * the `<>`s it gates, each a fact of every row it reaches, which the read states nowhere but in the restated binding,
 * which reads each of their placeholders.
 */
const excluding = (
	b: Binding,
	points: ReadonlyArray<Point>,
	alias: string
): { readonly binding: Binding; readonly holds: ReadonlyArray<Expr> } => {
	const elements = `${alias}_elements`
	const narrowed = b.op === "in" ? narrowedMembership(b, points, alias) : b
	const gated = points.filter((p) => gates(narrowed, p, alias, elements))
	return {
		binding: isNonEmpty(gated) ? gatedBinding(narrowed, gated, alias, elements) : narrowed,
		holds: gated.map((p) => p.conjunct)
	}
}

/**
 * A membership `b` narrowed by the points `points` its level excludes its column at, each in turn: a point at which some
 * item the membership still reads drops (`dropsItem`: its `<>` read at the item folds false or NULL, the item the point
 * or NULL) and every other admits (`admits`) narrows it to the items left, whose `IN` reaches exactly the rows the two
 * reached together; one that would drop the last item left narrows nothing. The membership of the items left, at least
 * one by construction, an equality where one is left, which each point then gates as any binding (`gates`,
 * `gatedBinding`): an item a run's value decides still read where its `<>` holds of it.
 */
const narrowedMembership = (
	b: Extract<Binding, { readonly op: "in" }>,
	points: ReadonlyArray<Point>,
	alias: string
): Binding => {
	let left: NonEmptyReadonlyArray<Expr> = b.list
	for (const p of points) {
		const at = (item: Expr) => readAs(p.conjunct, alias, b.column, item)
		const kept = left.filter((item) => !dropsItem(at(item)))
		if (isNonEmpty(kept) && kept.every((item) => admits(at(item)))) {
			left = kept
		}
	}
	const [i0, i1, ...is] = left
	if (i1 === undefined) {
		return {
			...b,
			op: "=",
			value: i0,
			conjunct: { kind: "binary", op: "=", left: b.side, right: i0, schema: b.schema }
		}
	}
	const list = [i0, i1, ...is] as const
	return { ...b, list, conjunct: { kind: "inList", expr: b.side, list, not: false } }
}

/**
 * The ranges a column's values fall in once the points `values`, k of them, are excluded from them, each strictly:
 * below every point, between each two in their order, and above every point, k points k + 1 ranges, pairwise disjoint,
 * whose union is every value but the points; equal points stand side by side, so the range between two of them holds no
 * value. One point bounds the range below it and the range above; of two and more, the ranges past the first and the
 * last state a bound at each point, which B-tree's preprocessing narrows to the tightest (nbtpreprocesskeys.c
 * _bt_preprocess_keys), and the range between the i-th and the (i + 1)-th, from 0, is above the i-th of them in their
 * order (`ranked`), the least at the first (LEAST), and below the (i + 1)-th, the greatest at the last (GREATEST): each
 * bound a value of the points alone, no sublink, so the seek's index condition holds it as it holds a placeholder.
 * A NULL point excludes every value, as its `<>` holds of no row: each range past the first or the last reads it, a
 * bound of none, and the i-th point in order is NULL wherever a point is, so each range between two is empty too, where
 * LEAST and GREATEST, which pass a NULL over, read the values between the points not NULL.
 */
const pointGaps = (
	column: Expr,
	values: NonEmptyReadonlyArray<Expr>
): NonEmptyReadonlyArray<ReadonlyArray<Expr>> => {
	const above = (p: Expr) => binary(">", column, p)
	const below = (p: Expr) => binary("<", column, p)
	const [only, ...rest] = values
	if (!isNonEmpty(rest)) {
		return [[below(only)], [above(only)]]
	}
	const lower = (at: number): Expr =>
		at === 0 ? { kind: "least", args: values } : ranked(values, at)
	const upper = (at: number): Expr =>
		at === rest.length ? { kind: "greatest", args: values } : ranked(values, at)
	return [
		values.map((v) => below(v)),
		...rest.map((_, at) => [above(lower(at)), below(upper(at + 1))]),
		values.map((v) => above(v))
	]
}

/**
 * The `at`-th of the points `values` in their order, from 0, as a value of them alone: the point whose rank is `at`,
 * its rank the count of the points before it, each point below it and each equal one stated before it (so equal points
 * take ranks side by side, each rank one point's), `LEAST(CASE WHEN <every point present> AND <rank of p> = at THEN p
 * ELSE NULLIF(p, p) END, ...)`, the LEAST of the one point of that rank; NULL where a point is NULL (`p = p`, which a
 * NULL holds not), of k points k² comparisons, an expression the planner folds nothing of and the executor evaluates
 * once a scan.
 */
const ranked = (values: NonEmptyReadonlyArray<Expr>, at: number): Expr => {
	const one = lit.int(1, types.integer)
	const none = lit.int(0, types.integer)
	const present = and(mapNonEmpty(values, (v) => eq(v, v)))
	const rankOf = (j: number, v: Expr): Expr =>
		values
			.flatMap((w, k): ReadonlyArray<Expr> =>
				k === j
					? []
					: [
							{
								kind: "case",
								whens: [{ when: binary(k < j ? "<=" : "<", w, v), result: one }],
								else: none
							}
						]
			)
			.reduce((sum, term) => binary("+", sum, term))
	return {
		kind: "least",
		args: mapNonEmpty(values, (v, j) => ({
			kind: "case",
			whens: [{ when: and([present, eq(rankOf(j, v), lit.int(at, types.integer))]), result: v }],
			else: { kind: "nullif", expr: v, absent: v }
		}))
	}
}

/**
 * A read of `written` split around the points `excluded` its level excludes its column `column` at (Split, Binder
 * `tableEntry`): a seek of each gap between them (`pointGaps`), each beside the conjuncts `kept` its index condition
 * holds and its own bounds, which the split takes from its level with the points' `<>`s.
 */
const pointSplit = (
	kept: ReadonlyArray<Expr>,
	column: string,
	excluded: NonEmptyReadonlyArray<Point>,
	written: string
): Split => {
	const gaps = pointGaps(
		col(written, column),
		mapNonEmpty(excluded, (p) => p.value)
	)
	return {
		taken: [...kept, ...excluded.map((p) => p.conjunct)],
		seeks: mapNonEmpty(gaps, (bounds) => [...kept, ...bounds]),
		column
	}
}

/**
 * The range a driven split of a read keeps (`drivenSplit`): `unranged`, a read its probe ranges by no key; `ranged`, the
 * one range a probe of the read takes past its bindings (`rangedOf`), by its key and its conjuncts.
 */
type SplitRange =
	| { readonly kind: "unranged" }
	| ({ readonly kind: "ranged" } & Omit<
			Extract<OneAccess, { readonly kind: "range" }>,
			"kind" | "eq"
	  >)

/**
 * A read of `table` under `written` split around the points an earlier item of its level drives (`drives`, `before`):
 * the column a `<>` of `conjuncts`, the read's own, excludes at a value reading an earlier item (`excludedPoint`), one a
 * B-tree ranges past the equalities `bindings` bind (`rangeSideOf` of its gap, `btreeColumn`): the column of `range`
 * (SplitRange), the one range a probe of the read takes past them (`rangedOf`), where it has one, and else the least such
 * column by name; split at every point `conjuncts` exclude it at that is bound before its scan (`excludedPoints`), each a
 * gap's bound, by `pointSplit`, each seek its bindings, `range`'s bounds and its gap's, so a probe of each gap's B-tree
 * range
 * for each driving row reads the rows the `<>`s hold of and no other. Every value of a B-tree's type is below, equal to
 * or above any other of it, one of the three (nbtree's strategies), so `x < v` and `x > v` hold of disjoint rows whose
 * union is exactly those `x <> v` holds of, none where `v` or `x` is NULL: O(log m + k) per driving row for its k rows,
 * where a nested loop filtering the `<>` after joining reads every row of the read for each, Θ(nm) whatever the pairs
 * (Law 2). None where its `=` bindings hold a unique key whole, a key probe whose one row the `<>` re-checks; where no
 * driven `<>` so excludes a column; or where `range` ranges another column, which the read's B-tree ranges past its
 * bindings in its place: the `<>` then a filter of the probe.
 */
const drivenSplit = (
	table: BindTable,
	written: string,
	conjuncts: ReadonlyArray<Expr>,
	bindings: ReadonlyArray<Binding>,
	range: SplitRange,
	before: (e: Expr) => boolean,
	drives: (c: Expr) => boolean
): Split | undefined => {
	const equal = new Set(bindings.map((b) => b.column))
	if (holdsKey(table, new Set(bindings.flatMap((b) => (b.op === "=" ? [b.column] : []))))) {
		return undefined
	}
	const ranges = (column: string, value: Expr): boolean =>
		btreeColumn(table, column) !== undefined &&
		!equal.has(column) &&
		rangeSideOf(binary("<", col(written, column), value), written, table) !== undefined
	const columns =
		range.kind === "unranged"
			? [...table.columns.keys()]
			: range.key.kind === "suffix"
				? []
				: [range.key.column]
	const [column] = columns
		.filter((c) =>
			conjuncts.some((x) => {
				const value = excludedPoint(x, written, c, table)
				return value !== undefined && drives(x) && before(value) && ranges(c, value)
			})
		)
		.toSorted(compareStrings)
	if (column === undefined) {
		return undefined
	}
	const bounds = range.kind === "unranged" ? [] : range.conjuncts
	const excluded = excludedPoints(conjuncts, written, column, table, before).filter(
		(p) => !outsideRange(p.value, bounds, written, column)
	)
	return isNonEmpty(excluded)
		? pointSplit([...bindings.map((b) => b.conjunct), ...bounds], column, excluded, written)
		: undefined
}

/**
 * The conjuncts of `conjuncts` that bound where a walk (OneAccess `ordered`) of `table`, read under `written`, starts:
 * each an order comparison of its boundary column (OneAccess `ordered` `boundary`) and a value its level fixes (a
 * relation `enclosing` holds), the column as its range's key is (`rangedKeyOf`, through a collation or a cast
 * PostgreSQL makes no conversion of), alone (`rangeSideOf`, whatever values the column holds) or leading a row
 * comparison (a page's seek, lower/shapes/page/seek.ts rangePredicate), which its index condition reads; and each
 * reading the read and values its level fixes alone (`ownRead`), as every condition of a seek does, since a split
 * states each bound in every seek (`pointSplit`), a fenced level of its own whose one item is the read: a row
 * comparison led by the boundary column but reading another item of the level, a cross join's other read under a
 * page's seek of both, is a filter of its level.
 */
const walkBounds = (
	table: BindTable,
	written: string,
	walk: Extract<OneAccess, { readonly kind: "ordered" }>,
	conjuncts: ReadonlyArray<Expr>,
	enclosing: (a: string) => boolean
): ReadonlyArray<Expr> => {
	const fixed = fixedBy(enclosing)
	const bounds = (key: RangedKey | undefined, value: Expr): boolean =>
		key !== undefined && key.kind !== "suffix" && key.column === walk.boundary && fixed(value)
	return conjuncts.filter(ownRead(written, enclosing)).filter((c) => {
		if (c.kind === "rowCompare") {
			const [[left, right]] = c.pairs
			return (
				c.op !== "=" &&
				c.op !== "<>" &&
				(bounds(rangedKeyOf(left, written, table), right) ||
					bounds(rangedKeyOf(right, written, table), left))
			)
		}
		const r = rangeSideOf(c, written, table)
		return r !== undefined && bounds(r.key, r.value)
	})
}

/**
 * The conjuncts a page's fenced walk `walk` of `table`'s read under `written` keeps inside its fence (Binder
 * `tableEntry` `walk`): the bounds of where it starts (`walkBounds`), and each comparison of a column of its index with a
 * value its enclosing levels fix, which its scan tests on the index's entries as an index condition, past its
 * equalities and bounds, as unfenced; never `apart`, a range of a key the walk does not start at that the fence holds
 * out of every index (`pageWalksPast`). Every other conjunct of its level, an existence test, a pattern of its row, a
 * column no entry of the index holds, is a filter above the fence.
 */
const walkHeld = (
	table: BindTable,
	written: string,
	walk: Extract<OneAccess, { readonly kind: "ordered" }>,
	conjuncts: ReadonlyArray<Expr>,
	enclosing: (a: string) => boolean,
	apart: ReadonlyArray<Expr>
): ReadonlyArray<Expr> => {
	const fixed = fixedBy(enclosing)
	const columns = new Set<string>([
		...walk.eq.map((b) => b.column),
		...walk.fixed,
		...walk.leading,
		...walk.order.map((o) => o.column)
	])
	const indexed = (key: RangedKey, value: Expr): boolean =>
		key.kind !== "suffix" && columns.has(key.column) && fixed(value)
	const bounds = walkBounds(table, written, walk, conjuncts, enclosing)
	return [
		...bounds,
		...conjuncts
			.filter(ownRead(written, enclosing))
			.filter(
				(c) => !bounds.includes(c) && !apart.includes(c) && !walk.eq.some((b) => b.conjunct === c)
			)
			.filter((c) => {
				const r = c.kind === "rowCompare" ? undefined : rangeSideOf(c, written, table)
				return r !== undefined && indexed(r.key, r.value)
			})
	]
}

/**
 * The column of a read whose points its level excludes split it into seeks (Binder `tableEntry`, `pointSplit`), the
 * bounds its index condition reads the column by (`bounds`), which hold some points out (`outsideRange`), and the
 * conjuncts each seek keeps beside its gap's bounds (`kept`).
 */
interface Pointed {
	readonly column: string
	readonly bounds: ReadonlyArray<Expr>
	readonly kept: ReadonlyArray<Expr>
}

/**
 * The column a read of `table` under `written` reaching its rows by `access` is split at (Pointed): a range's key
 * column, its bounds the range's, each seek beside its equalities and them; a walk's boundary column (`boundary`)
 * where no equality or membership of the walk binds it, its bounds those of where the walk starts among `conjuncts`
 * (`walkBounds`), each seek beside its equalities and them, from its gap's bound on (`walksFrom`). Walked whole, the
 * scan reads each entry at a point and its filter discards it, as many as the index holds at the point before k rows
 * are out, past the 2 × (h + k) pages a take's walk is held to (test/pg/physical/page-law.ts); each gap's walk discards
 * none. None for a suffix key's range, whose column no point is of, and any other access.
 */
const pointedOf = (
	table: BindTable,
	written: string,
	access: OneAccess,
	conjuncts: ReadonlyArray<Expr>,
	enclosing: (a: string) => boolean
): Pointed | undefined => {
	switch (access.kind) {
		case "range":
			return access.key.kind !== "suffix"
				? {
						column: access.key.column,
						bounds: access.conjuncts,
						kept: [...access.eq.map((b) => b.conjunct), ...access.conjuncts]
					}
				: undefined
		case "ordered": {
			const column = access.boundary
			if (column === undefined || access.eq.some((b) => b.column === column)) {
				return undefined
			}
			const bounds = walkBounds(table, written, access, conjuncts, enclosing)
			return { column, bounds, kept: [...access.eq.map((b) => b.conjunct), ...bounds] }
		}
		case "whole":
		case "seek":
		case "row":
		case "nearest":
		case "allen":
		case "network":
		case "search":
			return undefined
	}
}

/**
 * Whether `access` is a walk (OneAccess `ordered`) that no condition of its read `conjuncts` bounds, read in `table`
 * under `written`: no equality or membership it binds, and no bound of where it starts (`walkBounds`). Such a walk
 * starts at its index's first entry, its index condition none, and reads every entry it passes before k rows are out.
 */
const unboundedWalk = (
	table: BindTable,
	written: string,
	access: OneAccess,
	conjuncts: ReadonlyArray<Expr>,
	enclosing: (a: string) => boolean
): boolean =>
	access.kind === "ordered" &&
	access.eq.length === 0 &&
	walkBounds(table, written, access, conjuncts, enclosing).length === 0

/**
 * How a stored read reaches its rows, classified (Binder `#classified`): through one index, the equalities it binds
 * (`eq`), each a Binding, a seek's an equality lookup's at values its level fixes or a join key's at an earlier item's
 * (`equal`, a probe's, Binder `probeEntry`), then what its LevelAccess states past them, every conjunct it takes the
 * read's own, a search document's match (`search`) through a bitmap of its GIN index's one search, which serves the
 * match by a bitmap alone, any other through its index's scan; or whole.
 */
type OneAccess =
	| { readonly kind: "whole" }
	| { readonly kind: "seek"; readonly eq: NonEmptyReadonlyArray<Binding>; readonly use: SeekUse }
	| {
			readonly kind: "row"
			readonly eq: NonEmptyReadonlyArray<Equality>
			readonly columns: NonEmptyReadonlyArray<string>
			readonly type: TypeRef
	  }
	| {
			readonly kind: "ordered"
			readonly eq: ReadonlyArray<Binding>
			readonly fixed: ReadonlyArray<string>
			readonly leading: ReadonlyArray<string>
			readonly order: NonEmptyReadonlyArray<OrderedColumn>
			readonly boundary: string | undefined
			readonly use: OrderedUse
	  }
	| { readonly kind: "nearest"; readonly column: string; readonly cosine: IndexOpclass }
	| {
			readonly kind: "range"
			readonly eq: ReadonlyArray<Binding>
			readonly key: RangedKey
			readonly conjuncts: NonEmptyReadonlyArray<Expr>
			readonly use: RangeUse
	  }
	| {
			readonly kind: "allen"
			readonly eq: ReadonlyArray<Binding>
			readonly column: string
			readonly conjunct: Expr
			/**
			 * The read's atoms of `column`, `conjunct` among them, and the NOT of each: a range operator of the column on
			 * either side (`matchOf`, core/opclass.ts isRangeOperator), an Allen mask's disjunct (allen/lower.ts buildAllen),
			 * each tested on the candidates the one descent of `conjunct` finds, an index condition where range_ops serves it
			 * and a filter where it is a NOT or of the column second, as `B &< A`, which no index takes. An OR's arms read
			 * the values their level fixes alone (Binder `#armed`), so each arm's rechecks are tested in its scan.
			 */
			readonly rechecks: ReadonlyArray<Expr>
	  }
	| { readonly kind: "network"; readonly column: string; readonly conjunct: Expr }
	| {
			readonly kind: "search"
			readonly conjunct: Expr
			readonly matches: NonEmptyReadonlyArray<GinMatch>
	  }

/**
 * A GIN index's match of one column (OneAccess `search`), of the class its index holds: a search document's of a
 * query's lexemes (`lexemes`, tsvector's default class); or a text's of a call's pattern (`trigrams`, gin_trgm_ops,
 * core/opclass.ts trigramOpclass), `pattern` the number of the pattern's placeholder, which a read reads through the
 * index only where the pattern's seek gates it (Binder `#seekSplit`). A read's access is one class's matches alone.
 */
type GinMatch =
	| { readonly class: "lexemes"; readonly column: string }
	| { readonly class: "trigrams"; readonly column: string; readonly pattern: number }

/** The classes of a GIN match (GinMatch). */
type GinClass = GinMatch["class"]

/**
 * The GIN match `c` states of `alias`'s column (GinMatch), against a value its level fixes: a search document's match of
 * a query, or a text's `~` of a call's pattern, its operand that pattern's placeholder; none of a stored or a constant
 * pattern, a filter of each row.
 */
const ginMatchOf = (
	c: Expr,
	alias: string,
	table: BindTable,
	fixed: (e: Expr) => boolean
): GinMatch | undefined => {
	const document = matchOf(c, alias, "search", table, servedOperand.search)
	if (document !== undefined) {
		return fixed(document.value) ? { class: "lexemes", column: document.column } : undefined
	}
	const text = matchOf(c, alias, "pattern", table, servedOperand.pattern)
	return text?.value.kind === "param"
		? { class: "trigrams", column: text.column, pattern: text.value.slot.number }
		: undefined
}

/**
 * The GIN matches of class `cls` a conjunct `c` is (GinMatch): one match, or an OR every arm of which is one, each a
 * Bitmap Index Scan of its column's GIN index, ORed (indxpath.c generate_bitmap_or_paths), so the read's bitmap holds
 * every row some arm matches; none where an arm is any other condition.
 */
const ginMatchesOf = (
	c: Expr,
	alias: string,
	table: BindTable,
	fixed: (e: Expr) => boolean,
	cls: GinClass
): NonEmptyReadonlyArray<GinMatch> | undefined => {
	const matches = (c.kind === "or" ? c.args : [c]).map((arm) =>
		ginMatchOf(arm, alias, table, fixed)
	)
	const [m0, ...ms] = matches.flatMap((m) => (m?.class === cls ? [m] : []))
	return m0 !== undefined && ms.length + 1 === matches.length ? [m0, ...ms] : undefined
}

/**
 * A read through one index (OneAccess), which makes one index search (`searchOf`), as each arm of an OR read by its
 * arms does (Binder `#armed`).
 */
type Served = Exclude<OneAccess, { readonly kind: "whole" }>

/**
 * A read split into seeks (Binder `tableEntry`), their UNION ALL its rows, each seek a read of the table as a source of
 * its own: the conjuncts of its level the seeks state in its place (`taken`), the conditions of each seek (`seeks`),
 * and a column every seek reads, delivered where the statement names none of the read's (`column`). A range or a walk
 * split around the points its level excludes its column at (`pointedOf`, `excludedPoints`), a seek of each gap between
 * them (`pointSplit`); or an OR read by its arms (Binder `#armed`), a seek of each arm.
 */
interface Split {
	readonly taken: ReadonlyArray<Expr>
	readonly seeks: NonEmptyReadonlyArray<ReadonlyArray<Expr>>
	readonly column: string
}

/**
 * An arm of an OR that its later arms exclude (Binder `#armed`): its conjuncts' conjunction, TRUE of none, not true,
 * false and null alike, `NOT (… IS TRUE)`, which PostgreSQL holds as `(…) IS NOT TRUE` (clauses.c negate_clause), so a
 * row the OR admits is read by the first arm that holds it alone. No index holds it (test/support/advice.ts
 * indexable), a filter of each later arm's scan.
 */
const excludedArm = (arm: ReadonlyArray<Expr>): Expr => not({ kind: "isTrue", expr: allOf(arm) })

/**
 * The index order a level's LIMIT states of `table`'s read under `written` (OrderIntent), where its ORDER BY orders that
 * read: an approximate search's distance, `<=>`, of one of its vectors from a fixed one (`nearest`); the longest leading
 * prefix of a take's or a page's ORDER BY that is B-tree columns of the read, past the ones its `bindings` fix, as
 * `orderedIndex` reads them (`ordered`), none where one they bind stands between those and the prefix, nor where the
 * read ranges a key its walk does not start at (`ranged`, `walksFrom`). A prefix short of the whole ORDER BY is the
 * order-prefix proof: the first k rows in the whole order are among the rows of the read's first tie groups in the
 * prefix's, so read through an index in that order, PostgreSQL sorts each tie group alone (an Incremental Sort, which
 * enable_sort never disables: costsize.c cost_incremental_sort) and stops once k rows are out, its work the tie groups
 * it reaches times what each row joins, never the whole input sorted. None where the ORDER BY's first key is not such a
 * column, a sort over rows no index of the read orders. A float's zero-sign key (sql/ast.ts OrderItem) is no column's
 * order, so it ends the prefix: the zeros of one value are one tie group, which the Incremental Sort orders by their
 * signs.
 */
const orderedOf = (
	table: BindTable,
	written: string,
	order: OrderIntent,
	bindings: ReadonlyArray<Binding>,
	fixed: (e: Expr) => boolean,
	ranged: RangedKey | undefined
):
	| Extract<OneAccess, { readonly kind: "nearest" }>
	| Omit<Extract<OneAccess, { readonly kind: "ordered" }>, "eq">
	| undefined => {
	switch (order.tag.kind) {
		case "nearest": {
			const [only, ...more] = order.orderBy
			const d = only?.expr
			if (d === undefined || more.length > 0 || d.kind !== "binary" || d.op !== "<=>") {
				return undefined
			}
			for (const [side, other] of [
				[d.left, d.right],
				[d.right, d.left]
			] as const) {
				const ref = columnOf(side)
				const column = ref?.table === written ? table.columns.get(ref.column) : undefined
				if (ref !== undefined && column?.kind === "vector" && fixed(other)) {
					return { kind: "nearest", column: ref.column, cosine: column.cosine }
				}
			}
			return undefined
		}
		case "ordered": {
			const columns: Array<OrderedColumn> = []
			for (const item of order.orderBy) {
				const ref = item.zeroSign === "none" ? relabeled(item.expr, written, table)?.ref : undefined
				if (ref === undefined || btreeColumn(table, ref.column) === undefined) {
					break
				}
				columns.push({ column: ref.column, dir: item.direction === "ASC" ? "asc" : "desc" })
			}
			const index = orderedIndex(
				table,
				bindings.toSorted((x, y) => compareStrings(x.column, y.column)),
				columns,
				order.leads
			)
			const [c0, ...cs] = index?.order ?? []
			return index === undefined ||
				c0 === undefined ||
				!(ranged === undefined || walksFrom(index, ranged) || order.walksPast)
				? undefined
				: {
						kind: "ordered",
						fixed: index.fixed,
						leading: index.leading,
						order: [c0, ...cs],
						boundary: index.boundary,
						use: order.tag.use
					}
		}
	}
}

/** Whether a key of a read's request is its column itself or the column's suffix key (RangedKey `suffix`). */
type KeyTerm = "column" | "suffix"

/** A key of a read's request by its column's name: the column itself or its suffix key (KeyTerm). */
interface NamedKey {
	readonly column: string
	readonly term: KeyTerm
	readonly dir: Direction
	readonly opclass: IndexOpclass
}

/**
 * A request of a read of `table` by `method` at `keys`, its installed columns in key order, each the column itself or
 * its suffix key (KeyTerm), those it binds by equality, then those past them (AccessKeys).
 */
const keyedRequest = (
	table: BindTable,
	method: AccessIndexRequest["method"],
	keys: AccessKeys<NamedKey>,
	use: AccessUse
): AccessIndexRequest => {
	const key = (k: NamedKey): IndexKey => {
		const installed =
			k.term === "column" ? keyColumnOf(table, k.column) : table.columns.get(k.column)?.column
		if (installed === undefined) {
			return defect(`a key column of ${table.relation} an index serves; ${k.column} is none`)
		}
		return {
			column:
				k.term === "column"
					? installed
					: installed.kind === "field"
						? { kind: "suffix", of: installed }
						: defect(
								`a suffix key of ${keyTermText(installed)} of ${table.relation}, no field, which no text read ranges`
							),
			dir: k.dir,
			opclass: k.opclass
		}
	}
	return {
		relation: table.relation,
		keys: { equality: keys.equality.map(key), ordered: keys.ordered.map(key) },
		method,
		role: "access",
		use,
		rows: everyRow
	}
}

/** Keys in ascending order under the default class, of `columns`, each the column itself. */
const ascending = (columns: ReadonlyArray<string>): ReadonlyArray<NamedKey> =>
	columns.map((column) => ({ column, term: "column", dir: "asc", opclass: defaultOpclass }))

/** Keys none of which a read binds by equality, each read in its order or matched (AccessKeys `ordered`). */
const unbound = (ordered: ReadonlyArray<NamedKey>): AccessKeys<NamedKey> => ({
	equality: [],
	ordered
})

/** The use of a seek's lookup (OneAccess `seek`, `lookupUse`). */
type SeekUse = Extract<
	AccessUse,
	"membership lookup" | "key lookup" | "equality lookup" | "join key"
>

/**
 * The use of a lookup at `fixing`, decided once where its seek is made (Binder `#oneAccess`, `probeEntry`): a
 * membership lookup where one binds its column by membership, which a B-tree alone serves (ir/products.ts AccessUse);
 * else a key's where its columns hold one (`keyed`), else `equal`, an equality's at values its level fixes or a join
 * key's at an earlier item's.
 */
const lookupUse = (
	fixing: ReadonlyArray<Binding>,
	keyed: boolean,
	equal: "equality lookup" | "join key"
): SeekUse =>
	fixing.some((b) => b.op !== "=") ? "membership lookup" : keyed ? "key lookup" : equal

/** The columns equalities bind, each once, in name order. */
const columnsOf = (fixing: ReadonlyArray<Binding>): ReadonlyArray<string> =>
	[...new Set(fixing.map((b) => b.column))].toSorted()

/** The columns of `columns` an `=` binds at no value in `table` (`bindsAtValue`), in their order. */
const atNoValue = (table: BindTable, columns: ReadonlyArray<string>): ReadonlyArray<string> =>
	columns.filter((c) => !bindsAtValue(columnTypes(table, c)))

/** The columns of `table` the equalities `fixing` bind at no value (`atNoValue`), each once, in name order. */
const looseOf = (table: BindTable, fixing: ReadonlyArray<Binding>): ReadonlyArray<string> =>
	atNoValue(table, columnsOf(fixing.filter((b) => b.op === "=")))

/**
 * The search through `index` that binds `bound`, `loose` of them at no value (IndexSearch): keyed where `index` is a key
 * lookup's, its equalities a key of its table whole (`lookupUse`, `holdsKey`), so it reaches one row at most.
 */
const searchAt = (
	index: AccessIndexRequest,
	bound: ReadonlyArray<string>,
	loose: ReadonlyArray<string>
): IndexSearch<AccessIndexRequest> => ({ index, bound, loose, keyed: index.use === "key lookup" })

/**
 * The index search of a read through one index by `access` (Served, Binder `tableEntry`, `searchAt`): the request of
 * the index it reads through, the columns its index condition binds (IndexSearch `bound`) and those its equalities bind
 * at no value (`loose`, `looseOf`), which the plan law reads it by; a range's key, an Allen relation's, a network's or a
 * search document's column, which no equality binds, is none of them.
 */
const searchOf = (table: BindTable, access: Searched): IndexSearch<AccessIndexRequest> => {
	switch (access.kind) {
		case "seek": {
			const [c0, ...cs] = columnsOf(access.eq)
			return c0 === undefined
				? defect("a seek binding a column at least")
				: searchAt(
						requestOf(table, [c0, ...cs], [], access.use),
						[c0, ...cs],
						looseOf(table, access.eq)
					)
		}
		case "row":
			return searchAt(
				requestOf(table, access.columns, [], "row equality"),
				access.columns,
				looseOf(table, access.eq)
			)
		case "ordered":
			return searchAt(
				orderedRequest(table, access, access.use),
				columnsOf(access.eq),
				looseOf(table, access.eq)
			)
		case "nearest":
			return searchAt(
				keyedRequest(
					table,
					"hnsw",
					unbound([{ column: access.column, term: "column", dir: "asc", opclass: access.cosine }]),
					"approximate vector retrieval"
				),
				[],
				[]
			)
		case "range":
			return searchAt(
				keyedRequest(
					table,
					"btree",
					{
						equality: ascending(columnsOf(access.eq)),
						ordered: [
							{
								column: access.key.column,
								term: termOfRanged(access.key),
								dir: "asc",
								opclass: defaultOpclass
							}
						]
					},
					access.use
				),
				[...columnsOf(access.eq), access.key.column],
				looseOf(table, access.eq)
			)
		case "allen": {
			const bound = [...columnsOf(access.eq), access.column]
			return searchAt(
				keyedRequest(
					table,
					"gist",
					{ equality: ascending(columnsOf(access.eq)), ordered: ascending([access.column]) },
					"range predicate"
				),
				bound,
				looseOf(table, access.eq)
			)
		}
		case "network":
			return searchAt(
				keyedRequest(table, "gist", unbound(ascending([access.column])), "network containment"),
				[access.column],
				[]
			)
	}
}

/** A read through one index by any access but a GIN match's, whose searches are its matches' (`searchesOf`). */
type Searched = Exclude<Served, { readonly kind: "search" }>

/**
 * The index searches of a read through `access` (Served): a GIN match's, one search of each match's column's GIN index
 * (GinMatch), whose class the index's key derives from the column's type (physical/indexes/engine.ts createIndex), the
 * bitmaps PostgreSQL ORs; any other's, its one search (`searchOf`).
 */
const searchesOf = (
	table: BindTable,
	access: Served
): NonEmptyReadonlyArray<IndexSearch<AccessIndexRequest>> =>
	access.kind === "search"
		? mapNonEmpty(access.matches, (m) =>
				searchAt(
					keyedRequest(
						table,
						"gin",
						unbound(ascending([m.column])),
						m.class === "lexemes" ? "text search" : "pattern match"
					),
					[m.column],
					[]
				)
			)
		: [searchOf(table, access)]

/** The conjuncts a read's `access` binds (OneAccess), its index's conditions; none for a whole or a nearest read. */
const accessConjuncts = (access: OneAccess): ReadonlyArray<Expr> => {
	switch (access.kind) {
		case "whole":
		case "nearest":
			return []
		case "seek":
		case "row":
		case "ordered":
			return access.eq.map((b) => b.conjunct)
		case "range":
			return [...access.eq.map((b) => b.conjunct), ...access.conjuncts]
		case "allen":
			return [...access.eq.map((b) => b.conjunct), access.conjunct]
		case "network":
		case "search":
			return [access.conjunct]
	}
}

/**
 * The ORs of a read's conditions it reads by their arms (Binder `#armed`), by how its access reaches its rows (OneAccess),
 * and the conjuncts each arm's seek states beside the arm's own: a whole read's every OR, a filter of each row it
 * reaches, none beside; a range's ORs that read a column its index condition binds (IndexSearch `bound`), which its scan
 * would read again in a filter at each entry its condition finds (Law 2), its index's conditions beside each arm
 * (`accessConjuncts`), so each seek reads the column once, by the range and its arm; a walk's ORs that read the read, a
 * filter of each entry the walk passes, which reads every entry the OR rejects before k rows are out, past the
 * 2 × (h + k) pages a take's walk is held to (test/pg/physical/page-law.ts), its equalities beside each arm; a seek's
 * ORs that read the read where its bindings hold no unique key whole (`holdsKey`), a filter of each of the many rows
 * its equalities find, its equalities beside each arm, so each arm's search answers them and the arm alike, where the
 * seek's search answered its equalities alone; none of a key lookup, which finds one row at most, nor of any other
 * access, whose OR stays a filter.
 */
const besideArms = (
	table: BindTable,
	written: string,
	access: OneAccess
): { readonly arms: (c: Expr) => boolean; readonly conjuncts: ReadonlyArray<Expr> } => {
	/** Every OR that reads the read, its arms each beside the access's own conditions: a walk's, a seek's of many rows. */
	const besideEach = () => ({
		arms: (c: Expr) => exprFacts(c).columns.some((x) => x.table === written),
		conjuncts: accessConjuncts(access)
	})
	switch (access.kind) {
		case "whole":
			return { arms: () => true, conjuncts: [] }
		case "range": {
			const bound = new Set(searchOf(table, access).bound)
			return {
				arms: (c) => exprFacts(c).columns.some((x) => x.table === written && bound.has(x.column)),
				conjuncts: accessConjuncts(access)
			}
		}
		case "ordered":
			return besideEach()
		case "seek":
			return holdsKey(table, new Set(access.eq.map((b) => b.column)))
				? { arms: () => false, conjuncts: [] }
				: besideEach()
		case "row":
		case "nearest":
		case "allen":
		case "network":
		case "search":
			return { arms: () => false, conjuncts: [] }
	}
}

/**
 * The conjuncts an OR's arm `arm` reads beside it (`besideArms`), as its seek states them: each read at the columns of
 * `written` the arm fixes (`equalityFixes`, `fixedRead`), as a level reads its conditions at the values it fixes
 * (Binder `#fixedLevel`), each as its read states it (`asCondition`). Every row the arm reaches holds its column at
 * that value, so a comparison of it there is the same comparison of the value: beside `x = $3`, a range's `x >= $1 AND
 * x <= $2` is `$3 >= $1 AND $3 <= $2`, a condition of the value alone, which reads no row, a gate PostgreSQL tests once
 * above the arm's scan (createplan.c create_gating_plan), no index's to answer (Binder `#armed`). So the arm's scan
 * reads x once, by its equality, where the range stood a filter of each entry the equality found, the column read again
 * (Law 2), and no arm was read by a seek.
 */
const besideArm = (
	beside: ReadonlyArray<Expr>,
	arm: ReadonlyArray<Expr>,
	written: string,
	typing: ColumnTyping
): ReadonlyArray<Expr> => {
	const read = new Set([written])
	const fixes = equalityFixes(new Map(), read, arm, read, typing)
	return beside.flatMap((c) => asCondition(fixedRead(c, fixes, c)))
}

/**
 * One entry of a level's FROM, flattened from its items and join chains in order: its source, and how it joins the
 * entries before it, a FROM list's item or a chain's first (`item`), an inner join on a condition, a LEFT JOIN on one,
 * or a cross join.
 */
type Entry =
	| { readonly join: "item" | "cross"; readonly source: FromSource }
	| { readonly join: "on" | "left"; readonly source: FromSource; readonly on: Expr }

const entriesOf = (from: ReadonlyArray<FromItem>): ReadonlyArray<Entry> =>
	from.flatMap((item): ReadonlyArray<Entry> =>
		item.kind === "joins"
			? [{ join: "item", source: item.first }, ...item.steps.map(stepEntry)]
			: [{ join: "item", source: item }]
	)

/** The names a level's entries are written under, each of a source that names one (`writtenOf`). */
const writtenAliases = (entries: ReadonlyArray<Entry>): ReadonlySet<string> =>
	new Set(
		entries.flatMap((e) => {
			const written = writtenOf(e.source)
			return written === undefined ? [] : [written]
		})
	)

const stepEntry = (step: JoinStep): Entry =>
	step.kind === "cross"
		? { join: "cross", source: step.source }
		: { join: step.kind, source: step.source, on: step.on }

/**
 * A level's entries with every conjunct of an inner join's ON that reads none of its own step's columns (`writtenOf`,
 * by its free qualifiers) moved into the level's WHERE, `where`, as PostgreSQL distributes an inner join's quals to the
 * lowest level that reads them, so the read of an earlier entry an `= ANY` of a held array restricts binds it there; a
 * step left with no conjunct of its own is a cross join. A LEFT join's ON, and a step whose source names no alias, keep
 * theirs.
 */
const innerHoisted = (entries: ReadonlyArray<Entry>, where: Array<Expr>): ReadonlyArray<Entry> =>
	entries.map((entry): Entry => {
		if (entry.join !== "on") {
			return entry
		}
		const own = writtenOf(entry.source)
		if (own === undefined) {
			return entry
		}
		const conjuncts = conjunctsOf([entry.on])
		const kept = conjuncts.filter((c) => freeQualifiersOf(c).has(own))
		if (kept.length === conjuncts.length) {
			return entry
		}
		for (const c of conjuncts) {
			if (!freeQualifiersOf(c).has(own)) {
				where.push(c)
			}
		}
		return isNonEmpty(kept)
			? { join: "on", source: entry.source, on: and(kept) }
			: { join: "cross", source: entry.source }
	})

/**
 * The written alias of a membership of several columns the binding reads as an item (`amongEntries`), the item bound
 * under `bound`, the alias its scope mints it: one no lowering writes, as a wrapper's (`wrapperAlias`), and no other
 * item of the statement's, since the scope mints each alias once. A conjunct equating a column with an item's output
 * moves into a query beneath the item's level (Binder `derivedEntry`, `pushedInto`), a LATERAL step whose own level may
 * hold items too, and reads the item there by its written alias, which no item beneath it writes again.
 */
const amongAlias = (bound: Alias): string => `__among_${bound}`

/**
 * A level's entries with each membership it holds (sql/ast.ts Among) read as the binding reads it, each condition it
 * states pushed onto `where`, so a bound statement holds none. One of one column is its `= ANY (ARRAY(<rows>))`
 * (sql/build.ts amongCondition), a binding of its read's index where one serves it. One of several is an item of the
 * level, `(<rows>) AS __among_<alias>` (`amongAlias`), its rows' query (sql/build.ts amongRows), its outputs `c1` …
 * `ck`, each column equal to its output at the column's equality, before every other entry, so it drives the read its
 * columns are of: the read seeks its index once per distinct row of its rows, its advice stating the item first, the
 * read's nested loop and its index scan, where an `= ANY` of each column alone admits every combination of their values
 * (sql/build.ts amongCondition). Under a level's index order (`ordered`, OrderIntent) the first entry stays first, so
 * each such item follows every entry, joined to them as a set. Each item is bound under the alias its scope mints it
 * here (`mint`), which `minted` holds at its written alias.
 */
const amongEntries = (
	entries: ReadonlyArray<Entry>,
	among: ReadonlyArray<Among>,
	where: Array<Expr>,
	ordered: boolean,
	mint: () => Alias
): { readonly entries: ReadonlyArray<Entry>; readonly minted: ReadonlyMap<string, Alias> } => {
	const items: Array<Entry> = []
	const minted = new Map<string, Alias>()
	for (const a of among) {
		const one = amongOne(a)
		if (one !== undefined) {
			where.push({ kind: "among", among: one })
			continue
		}
		const bound = mint()
		const alias = amongAlias(bound)
		minted.set(alias, bound)
		const names = a.columns.map((_, i) => `c${i + 1}`)
		items.push({ join: "item", source: derived(namedQuery(amongRows(a), names), alias, false) })
		for (const [i, column] of a.columns.entries()) {
			where.push({
				kind: "binary",
				op: "=",
				left: column.expr,
				right: col(alias, defined(names[i], "an output name per column")),
				schema: column.schema
			})
		}
	}
	return { entries: ordered ? [...entries, ...items] : [...items, ...entries], minted }
}

/**
 * A column of a level's entry fixed at a value (`levelFixes`): the value, which every row the level reaches holds
 * there, and the conjunct of the level that fixes it, none for a derived table's output its own query fixes
 * (`outputFixes`).
 */
interface Fix {
	readonly value: Expr
	readonly by: Expr | undefined
}

/** The columns of a level's entries each fixed at a value (Fix), by the entry's written alias, then the column. */
type Fixes = ReadonlyMap<string, ReadonlyMap<string, Fix>>

/**
 * Whether an `=` binds a column of the types `pg` at a value, the one definition the binder fixes a column by
 * (`fixesAt`) and a plan states the columns its index search's equalities bind at no value by (sql/plan.ts IndexSearch
 * `loose`), which the plan laws read (test/support/advice.ts, Law 2): the column's equality is identity (ColumnPgTypes
 * `identity`), so every row it holds equal to the value holds that very value. Not a float's column, whose -0 = 0: a
 * row an `=` holds at 0 holds -0 or 0, its sign read only by the column itself; nor a computed key's or a column of no
 * table's, of no types.
 */
const bindsAtValue = (pg: ColumnPgTypes | undefined): pg is ColumnPgTypes => pg?.identity === true

/**
 * Whether a column of the types `pg` is fixed at `value` where an `=` holds the two equal: the `=` binds it at the
 * value (`bindsAtValue`), and the value is typed as written (ColumnTyping `typedAt`) at the column's own type or its
 * base, so an operator that reads the column reads the value by the same operator, PostgreSQL resolving one of a domain
 * at its base's (parse_oper.c). Not at a value of another type, an int4 column at an int8, whose operators differ, nor
 * of a type its writing states not.
 */
const fixesAt = (pg: ColumnPgTypes | undefined, value: Expr, typing: ColumnTyping): boolean => {
	const at = typing.typedAt(value)
	return (
		bindsAtValue(pg) && at !== undefined && (sameTypeRef(at, pg.own) || sameTypeRef(at, pg.base))
	)
}

/**
 * `c` with each column `fixes` fixes read as its value (`columnsRead`), but a column the conjunct `by` fixes (Fix
 * `by`), so the `=` that fixes a column keeps it and reads its value side through the others; an opaque one (`opaque`)
 * as it stands, whose sublinks and VOLATILE calls no rewrite reads into.
 */
const fixedRead = (c: Expr, fixes: Fixes, by: Expr): Expr =>
	opaque(c)
		? c
		: columnsRead(c, (x) => {
				const fix = x.table === undefined ? undefined : fixes.get(x.table)?.get(x.column)
				return fix === undefined || fix.by === by ? undefined : fix.value
			})

/**
 * Whether `read`, a conjunct its level read at the values it fixes (`fixedRead`), restates a fix: a builtin `=` of one
 * value with itself (`exprText`), each side the value or a column fixed at it. The `=` that fixed the column held it
 * equal to the value at every row the level reaches, so the value is no NULL there, and the column's equality is
 * identity (`bindsAtValue`): the read is true of every such row, a fact the fix states already, so it is stated
 * nowhere, as `b = $1` beside `b = $1` is stated once. Every column so fixed is an inner entry's, or a derived table's
 * output its own inner entries fix (`outputFixes`), never a LEFT JOIN's entry's, NULL at a row it matches none of: a
 * LEFT JOIN's ON fixes its entry within that ON alone (Binder `#fixedLevel`), so beside `t.e = $1` and S LEFT JOINed
 * on `s.w = $1`, `s.w = t.e` reads `s.w = $1`, false where S matches no row. The README's topModels read
 * `r9.c30 = r8.c11`, r9's c30 its LATERAL query fixes at r8.c11, as `r8.c11 = r8.c11`, true of every row of r8 that
 * r9 joins, r9 joining none at NULL.
 */
const restatesFix = (read: Expr): boolean =>
	read.kind === "binary" &&
	read.op === "=" &&
	read.schema === undefined &&
	exprText(read.left) === exprText(read.right)

/**
 * The columns of `entries`, a level's, that `stated`, its conjuncts, fix (Fixes), each value reading none of `level`'s
 * aliases: each derived table's outputs its own query fixes (`outputFixes`), and past them each column the conjuncts'
 * equalities fix (`equalityFixes`).
 */
const levelFixes = (
	entries: ReadonlyArray<Entry>,
	stated: ReadonlyArray<Expr>,
	level: ReadonlySet<string>,
	typing: ColumnTyping
): Fixes =>
	equalityFixes(
		new Map(
			entries.flatMap((e) =>
				e.source.kind === "derived"
					? [[e.source.alias, outputFixes(e.source.query, typing)] as const]
					: []
			)
		),
		writtenAliases(entries),
		stated,
		level,
		typing
	)

/**
 * A side of a builtin `=` among a level's conjuncts that is a column of an alias the level fixes (`equalityFixes`): the
 * `=`, the column, and the other side, which the `=` holds the column equal to.
 */
interface Equated {
	readonly by: Expr
	readonly ref: ColumnRef
	readonly other: Expr
}

/**
 * The columns of the aliases `fixable` that `stated`, conjuncts, fix past those `fixed` fixes (Fixes), each value
 * reading none of `level`'s aliases, the one reading of what a conjunct fixes, a level's (`levelFixes`) and an OR's
 * arm's (`besideArm`): each column a builtin `=` of the conjuncts holds equal to a value, read through the columns
 * fixed so far (`fixedRead`), at that value where it fixes the column (`fixesAt`), its conjunct the fix's, until no `=`
 * fixes another, so an `=` of two columns, one of them fixed, fixes the other at the same value, as PostgreSQL reads an
 * equivalence class holding a constant (equivclass.c generate_base_implied_equalities_const), where a fenced derived
 * table or a probe hides the class from it. A column `fixed` fixes is a fact before the conjuncts, a derived table's
 * output its own query fixes (`outputFixes`): no `=` fixes it again, each read through its fix, so a reader's
 * `g.c = $1` over an output its query fixes at an earlier entry's column `s.k` reads `s.k = $1`, binding that entry,
 * never a second value of g.c that would leave both unfixed. A column the conjuncts hold at two values (`exprText`),
 * `e = $1 AND e = $2`, holds both at every row the level reaches, either standing for it, so only the order of the
 * conjuncts would pick one: it is fixed at none, nor is a column an `=` equates with it, directly or through others
 * (`e = $1 AND b = e AND b = $2`, b held at $1 through e), each condition of them stated as written.
 */
const equalityFixes = (
	fixed: Fixes,
	fixable: ReadonlySet<string>,
	stated: ReadonlyArray<Expr>,
	level: ReadonlySet<string>,
	typing: ColumnTyping
): Fixes => {
	const equated = stated.flatMap((c): ReadonlyArray<Equated> => {
		if (c.kind !== "binary" || c.op !== "=" || c.schema !== undefined || opaque(c)) {
			return []
		}
		const sides = [
			[c.left, c.right],
			[c.right, c.left]
		] as const
		return sides.flatMap(([side, other]) => {
			const ref = columnOf(side)
			return ref === undefined ||
				!fixable.has(ref.table) ||
				fixed.get(ref.table)?.has(ref.column) === true
				? []
				: [{ by: c, ref, other }]
		})
	})
	const valueOf = (e: Equated, fixes: Fixes): Expr | undefined => {
		const value = fixedRead(e.other, fixes, e.by)
		const fixing =
			![...freeQualifiersOf(value)].some((a) => level.has(a)) &&
			fixesAt(typing.types({ kind: "column", ...e.ref }), value, typing)
		return fixing ? value : undefined
	}
	const refused = new Map<string, Set<string>>()
	const isRefused = (ref: ColumnRef): boolean => refused.get(ref.table)?.has(ref.column) === true
	const refuse = (ref: ColumnRef): boolean => {
		const columns = refused.getOrInsertComputed(ref.table, () => new Set())
		const fresh = !columns.has(ref.column)
		columns.add(ref.column)
		return fresh
	}
	const fixedPast = (): Fixes => {
		const fixes = new Map(
			[...fixed].map(
				([table, columns]) =>
					[
						table,
						new Map([...columns].filter(([column]) => !isRefused({ table, column })))
					] as const
			)
		)
		for (let grew = true; grew;) {
			grew = false
			for (const e of equated) {
				if (isRefused(e.ref) || fixes.get(e.ref.table)?.has(e.ref.column) === true) {
					continue
				}
				const value = valueOf(e, fixes)
				if (value !== undefined) {
					fixes
						.getOrInsertComputed(e.ref.table, () => new Map())
						.set(e.ref.column, { value, by: e.by })
					grew = true
				}
			}
		}
		return fixes
	}
	const found = fixedPast()
	for (const e of equated) {
		const value = valueOf(e, found)
		const fix = found.get(e.ref.table)?.get(e.ref.column)
		if (value !== undefined && fix !== undefined && exprText(value) !== exprText(fix.value)) {
			refuse(e.ref)
		}
	}
	for (let grew = refused.size > 0; grew;) {
		grew = false
		for (const e of equated) {
			const reads = [e.ref, ...exprFacts(e.other).columns.filter((x) => fixable.has(x.table))]
			if (reads.some(isRefused)) {
				for (const x of reads) {
					grew = refuse(x) || grew
				}
			}
		}
	}
	return refused.size === 0 ? found : fixedPast()
}

/**
 * The outputs of a derived table its own query fixes, by their names: each a column of an inner entry of its core's
 * FROM, never a LEFT JOIN's, NULL where it matches no row, it delivers as itself, which its core's conjuncts, its
 * WHERE's and its inner joins' ONs, fix (`levelFixes`) at a value reading none of that FROM's relations, an earlier
 * entry's column, an enclosing level's, a parameter or a literal. Within every row its reader joins it at, the output
 * is that value, whichever of its rows its LIMIT, ORDER BY, OFFSET, DISTINCT or GROUP BY keep. None of a set
 * operation's, nor one its core holds at two values (`equalityFixes`), `t.a = s.k AND t.a = 7`, whose reader's
 * conditions of it stand as written.
 */
const outputFixes = (q: OperandSelect, typing: ColumnTyping): ReadonlyMap<string, Fix> => {
	const body = q.body
	if (body.kind !== "core") {
		return new Map()
	}
	const entries = entriesOf(body.from)
	const inner = entries.filter((e) => e.join !== "left")
	const level = writtenAliases(entries)
	const fixes = levelFixes(
		inner,
		[...conjunctsOf(body.where), ...inner.flatMap(onConjuncts)],
		level,
		typing
	)
	const names = selectColumns(q)
	return new Map(
		body.targets.flatMap((t, at): ReadonlyArray<readonly [string, Fix]> => {
			const name = names[at]
			const fix =
				t.expr.kind === "column" && t.expr.table !== undefined
					? fixes.get(t.expr.table)?.get(t.expr.column)
					: undefined
			return name === undefined ||
				fix === undefined ||
				[...freeQualifiersOf(fix.value)].some((a) => level.has(a))
				? []
				: [[name, { value: fix.value, by: undefined }]]
		})
	)
}

/** How a bound entry joins the entries before it, in the join chain of its level: crosswise, or on its ON. */
type Step = { readonly join: "cross" } | { readonly join: "on" | "left"; readonly on: Expr }

/**
 * How a bound entry joins what its level joins before it: by a nested loop, read again per row before it (a probe, a
 * LATERAL item, a function's or arrays' rows, a write's target at tuple ids); by a hash, hashed whole (a MERGE's source,
 * on the ON its outer join keeps); once for each distinct value of what it reads of the entries before it (`perValue`,
 * sql/ast.ts Lateral), memoized where its level lets PostgreSQL key the cache by them alone, else a nested loop; or as
 * a set join (`set`); the last two methods its level decides once every entry of it is bound (`levelJoins`), from the
 * join clauses PostgreSQL keeps of the level's printed conditions.
 */
type Joining = Exclude<JoinMethod, "memoize"> | "perValue" | "set"

/** A bound entry: its source, its step, and its plan item and how it joins what its level joins before it. */
interface BoundEntry {
	readonly source: FromSource
	readonly step: Step
	readonly item: PlanItem<AccessIndexRequest>
	readonly method: Joining
	/**
	 * The members of the UNION ALL the item reads, which PostgreSQL flattens into the item's append relation at its level
	 * (prepjointree.c pull_up_simple_union_all), each its arm's one item: none for any other item.
	 */
	readonly appended: ReadonlyArray<PlanItem<AccessIndexRequest>>
}

/**
 * What a bound entry reads of its relation, by what its plan proves (EntryRows): one row at most, by a unique key its
 * bindings hold whole, a key lookup (IndexSearch `keyed`) or a probe at its key (ProbeBy `key`); the rows one index
 * search reaches at its bindings, a seek or a probe of any other reach (`sought`); or every row it holds, whole.
 */
type EntryRows = "one" | "sought" | "whole"

const rowsOf = (read: BoundEntry): EntryRows => {
	if (read.source.kind === "probe") {
		return read.source.by.kind === "key" ? "one" : "sought"
	}
	const scan = read.item.scan
	switch (scan.kind) {
		case "index":
			return scan.keyed ? "one" : "sought"
		case "bitmap":
			return "sought"
		case "seq":
		case "tid":
		case "rows":
		case "produced":
		case "input":
		case "catalog":
			return "whole"
	}
}

/** What a stored read reaches through `access` (EntryRows): one row at a key lookup, every row whole, else sought. */
const accessRows = (access: OneAccess): EntryRows =>
	access.kind === "whole"
		? "whole"
		: access.kind === "seek" && access.use === "key lookup"
			? "one"
			: "sought"

/** A level's FROM, one join chain: its first entry, every other a step, each joined as it states. */
const fromOf = (entries: ReadonlyArray<BoundEntry>): ReadonlyArray<FromItem> => {
	const [first, ...rest] = entries
	if (first === undefined) {
		return []
	}
	const steps = rest.map((e): JoinStep => {
		const step = e.step
		return step.join === "cross"
			? { kind: "cross", source: e.source }
			: { kind: step.join, source: e.source, on: step.on }
	})
	return isNonEmpty(steps) ? [{ kind: "joins", first: first.source, steps }] : [first.source]
}

/**
 * A level's equivalence classes, as PostgreSQL makes them of the equalities its level states (equivclass.c
 * process_equivalence): each `=` of two sides, neither holding a VOLATILE call, unites them; a side is a column of an
 * item of the level, by its alias and name, or a member of its own where it reads an item of the level otherwise, or a
 * value the level fixes where it reads none (a parameter, a literal, a PL variable, an enclosing level's column, which
 * PostgreSQL plans as a parameter of the level), one member by its text however many sides state it. `reads` holds each
 * member's items, `fixed` the roots of the classes holding a fixed value (ec_has_const), each with the values it holds.
 * The one model of PostgreSQL's equivalence classes: a level's join clauses (`keysJoin`) and the constants a WHERE
 * proves unequal (`contradictoryClass`) read it alike.
 */
interface LevelClasses {
	readonly root: (member: string) => string
	readonly reads: ReadonlyMap<string, ReadonlySet<string>>
	readonly fixed: ReadonlyMap<string, ReadonlyArray<Expr>>
}

const levelClasses = (
	equalities: ReadonlyArray<Expr>,
	items: ReadonlySet<string>
): LevelClasses => {
	const parent = new Map<string, string>()
	const reads = new Map<string, ReadonlySet<string>>()
	const root = (member: string): string => {
		const up = parent.get(member)
		if (up === undefined) {
			return member
		}
		const top = root(up)
		parent.set(member, top)
		return top
	}
	/** The members holding a value the level fixes, each by its text, with the first side that states it. */
	const values = new Map<string, Expr>()
	/** A side's member: a column of an item by its alias and name, any other side reading an item one of its own, and a
	 * value the level fixes one member by its text, of every side that states it (equivclass.c process_equivalence
	 * finds an equal() member of a class, so two columns equal to one parameter share a class). */
	const member = (side: Expr, own: string): string => {
		const read = new Set([...qualifiersOf(side)].filter((a) => items.has(a)))
		if (read.size === 0) {
			const key = `= ${exprText(side)}`
			values.getOrInsert(key, side)
			return key
		}
		const column = columnOf(side)
		const key = column === undefined ? own : `${column.table}.${column.column}`
		reads.set(key, read)
		return key
	}
	for (const [at, c] of equalities.entries()) {
		if (c.kind !== "binary" || c.op !== "=" || volatile(c)) {
			continue
		}
		const [l, r] = [root(member(c.left, `${at}<`)), root(member(c.right, `${at}>`))]
		if (l !== r) {
			parent.set(l, r)
		}
	}
	const fixed = new Map<string, Array<Expr>>()
	for (const [key, value] of values) {
		fixed.getOrInsertComputed(root(key), () => []).push(value)
	}
	return { root, reads, fixed }
}

/** Whether every item a member reads is among `among`, and it reads one at least. */
const readsWithin = (read: ReadonlySet<string> | undefined, among: ReadonlySet<string>): boolean =>
	read !== undefined && read.size > 0 && [...read].every((a) => among.has(a))

/**
 * Whether an outer join's equalities `on` (a LEFT JOIN's ON, an anti join's WHERE) leave PostgreSQL a clause pairing
 * `inner`'s items with `outer`'s to hash on: an equality of those two sides whose outer side is no member of a class of
 * `classes` holding a fixed value. Where it is one, PostgreSQL states the value's equality with the inner side, a
 * restriction of the inner relation, and throws back TRUE for the clause (equivclass.c reconsider_outer_join_clauses),
 * so the join pairs its sides by nothing, a nested loop's alone.
 */
const outerJoinKeys = (
	classes: LevelClasses,
	on: ReadonlyArray<Expr>,
	inner: ReadonlySet<string>,
	outer: ReadonlySet<string>
): boolean => {
	const read = (e: Expr) =>
		new Set([...qualifiersOf(e)].filter((a) => inner.has(a) || outer.has(a)))
	const fixedSide = (e: Expr): boolean => {
		const column = columnOf(e)
		return (
			column !== undefined && classes.fixed.has(classes.root(`${column.table}.${column.column}`))
		)
	}
	return on.some(
		(c) =>
			c.kind === "binary" &&
			c.op === "=" &&
			!volatile(c) &&
			(
				[
					[c.left, c.right],
					[c.right, c.left]
				] as const
			).some(
				([i, o]) => readsWithin(read(i), inner) && readsWithin(read(o), outer) && !fixedSide(o)
			)
	)
}

/**
 * Whether PostgreSQL keeps a join clause pairing `inner`'s items with `outer`'s, one a hash join is keyed by: two members
 * of one class of no fixed value, one reading `outer`'s items alone and one `inner`'s (equivclass.c
 * generate_join_implied_equalities, which draws no clause from a class holding a fixed value, stating each member's
 * equality with the value instead, generate_base_implied_equalities_const); or an outer join's equality of its ON
 * (`kept`) that PostgreSQL keeps (`outerJoinKeys`).
 */
const keysJoin = (
	classes: LevelClasses,
	kept: ReadonlyArray<Expr>,
	inner: ReadonlySet<string>,
	outer: ReadonlySet<string>
): boolean => {
	const sides = new Map<string, { inner: boolean; outer: boolean }>()
	for (const [m, read] of classes.reads) {
		const r = classes.root(m)
		if (classes.fixed.has(r)) {
			continue
		}
		const side = sides.getOrInsertComputed(r, () => ({ inner: false, outer: false }))
		side.inner ||= readsWithin(read, inner)
		side.outer ||= readsWithin(read, outer)
	}
	return (
		[...sides.values()].some((s) => s.inner && s.outer) ||
		outerJoinKeys(classes, kept, inner, outer)
	)
}

/**
 * PostgreSQL's join_collapse_limit, its default: the most members of a level's explicit joins it folds into one join
 * problem (initsplan.c deconstruct_recurse). A level's FROM is one chain of explicit joins, its first item then each
 * joined one in order (`fromOf`), and each NOT EXISTS PostgreSQL makes an anti join wraps it whole: so its problem
 * gathers the chain's members in order until it holds this many, and the next member then joins that problem as one
 * member of a problem of its own, nested, as far as the chain goes (`levelJoins`). The planner settings stay
 * PostgreSQL's own: grizzle sets none, its join orders following the default.
 */
const joinCollapseLimit = 8

/** The least of `places`, a unit's first in the FROM's order. */
const leastPlace = (places: Iterable<number>): number => {
	let least = Number.POSITIVE_INFINITY
	for (const p of places) {
		least = Math.min(least, p)
	}
	return least
}

/**
 * An anti join PostgreSQL makes of a NOT EXISTS conjunct of a level (`#anti`): its item, and the conjuncts of its
 * sublink's WHERE, its outer join's clauses, by which its level decides its method (`levelJoins`, `outerJoinKeys`).
 */
interface AntiJoin {
	readonly item: PlanItem<AccessIndexRequest>
	readonly on: ReadonlyArray<Expr>
	/** Whether the item reads a session table (SessionTable), which a nested loop never puts on its inner side. */
	readonly session: boolean
}

/** What a level's join tree orders (`levelJoins`): the entries of the level at `places`, joined as `member`. */
interface JoinUnit {
	readonly places: ReadonlySet<number>
	readonly member: JoinMember<AccessIndexRequest>
}

/**
 * A level's join problem as the tree PostgreSQL's join search builds (joinrels.c join_search_one_level), over its bound
 * entries and then the items of its anti joins (`antis`), and each join's method. Its clauses are the level's printed
 * conditions (sql/print.ts levelWhere, stepCondition): its WHERE `where`, every bound read's conditions and every inner
 * join's ON, one conjunction PostgreSQL makes its equivalence classes of (`levelClasses`), and each LEFT JOIN's ON,
 * its entry's alone.
 *
 * Two entries are linked where PostgreSQL considers joining them: a clause reads both, a class holds a member of each
 * (have_relevant_eclass_joinclause, a class holding a fixed value among them), one reads the other laterally
 * (have_join_order_restriction), or the later is a LEFT JOIN, whose ON joins it to every entry before it. A join of a
 * set of entries to an entry linked to none of them is a clauseless join, which PostgreSQL builds only where the set is
 * linked to nothing at all; so the tree is built from the first entry in the order of the FROM, each step joining the
 * first entry not yet joined that is linked to those joined and whose lateral reads they hold, left-deep. Where none
 * is, the first entry linked to those joined reads laterally an entry not yet joined, which nothing joined is linked
 * to: it is joined in a group, the entries it reads that are not yet joined, as far as their own reads go, and itself,
 * a tree of its own built the same way beneath what is joined, which PostgreSQL builds as the join's inner side, its
 * lateral reads its parameters. Entries linked to none of the rest are a component of their own, each built so and
 * joined to the ones before it as a cross product, which PostgreSQL builds only where those are linked to nothing
 * outside them: the components linked to no entry past their problem join first, in the FROM's order (`problem`).
 * The anti joins join last, each by a hash where its clauses leave PostgreSQL one to hash on (`outerJoinKeys`), else
 * by a nested loop.
 *
 * A join's method: a member's own where it states one (a probe's nested loop), memoized an entry's read once a value of
 * the joined entries where PostgreSQL keys its cache by those values alone (`memoized`), or of a group reading the
 * joined entries laterally a nested loop; else a set join's, a hash where PostgreSQL keeps a join clause pairing the
 * member's entries with the joined ones (`keysJoin`), else a nested loop.
 *
 * Past join_collapse_limit the chain's first members are a problem of their own, which joins the next problem as its
 * first member (`joinCollapseLimit`); a problem's tree is built of its members alone.
 */
const levelJoins = (
	bound: NonEmptyReadonlyArray<BoundEntry>,
	where: ReadonlyArray<Expr>,
	antis: ReadonlyArray<AntiJoin>,
	hashes: (equality: Expr) => boolean,
	session: (entry: BoundEntry) => boolean
): JoinMember<AccessIndexRequest> => {
	const aliases = bound.map((b) => writtenOf(b.source))
	const placeOf = new Map(
		aliases.flatMap((a, at): ReadonlyArray<readonly [string, number]> =>
			a === undefined ? [] : [[a, at]]
		)
	)
	const items = new Set(placeOf.keys())
	const placesOf = (read: Iterable<string>): ReadonlySet<number> =>
		new Set(
			[...read].flatMap((a) => {
				const p = placeOf.get(a)
				return p === undefined ? [] : [p]
			})
		)
	const aliasesAt = (places: Iterable<number>): ReadonlySet<string> =>
		new Set(
			[...places].flatMap((p) => {
				const a = aliases[p]
				return a === undefined ? [] : [a]
			})
		)
	const ownConditions = (b: BoundEntry): ReadonlyArray<Expr> => [
		...readConditions(b.source),
		...(b.step.join === "cross" ? [] : conjunctsOf([b.step.on]))
	]
	const innerClauses = [
		...conjunctsOf(where),
		...bound.flatMap((b) => (b.step.join === "left" ? [] : ownConditions(b)))
	]
	/** Every clause of the level: its inner clauses, then each LEFT JOIN's ON. */
	const clauses = [
		...innerClauses,
		...bound.flatMap((b) => (b.step.join === "left" ? ownConditions(b) : []))
	]
	const classes = levelClasses(innerClauses, items)
	/**
	 * The classes a hash join is keyed by: those of the level's equalities a hash class serves (`hashes`), as
	 * PostgreSQL hashes a join clause only at an operator of a hash family (pathkeys.c, hashjoinable clauses); a
	 * class of pgvector's `=`, which a B-tree orders and no hash class serves, links its entries and hashes none.
	 */
	const hashClasses = levelClasses(innerClauses.filter(hashes), items)
	/** Each entry's lateral reads: the entries before it it reads in its source. */
	const reads: ReadonlyArray<ReadonlySet<number>> = bound.map((b, at) => {
		const read = placesOf(namedBy((t) => t.source(b.source)).keys())
		return new Set([...read].filter((p) => p < at))
	})
	const linked: ReadonlyArray<Set<number>> = bound.map(() => new Set<number>())
	const link = (places: Iterable<number>): void => {
		const all = [...places]
		for (const a of all) {
			for (const b of all) {
				if (a !== b) {
					linked[a]?.add(b)
				}
			}
		}
	}
	for (const c of clauses) {
		link(placesOf(qualifiersOf(c)))
	}
	const classReads = new Map<string, Set<string>>()
	for (const [m, read] of classes.reads) {
		const into = classReads.getOrInsertComputed(classes.root(m), () => new Set<string>())
		for (const a of read) {
			into.add(a)
		}
	}
	for (const read of classReads.values()) {
		link(placesOf(read))
	}
	bound.forEach((b, at) => {
		for (const p of reads[at] ?? []) {
			link([p, at])
		}
		if (b.step.join === "left") {
			for (let p = 0; p < at; p++) {
				link([p, at])
			}
		}
	})
	const linkedTo = (unit: JoinUnit, to: ReadonlySet<number>): boolean =>
		[...unit.places].some((p) => [...(linked[p] ?? [])].some((q) => to.has(q)))
	/** A unit's lateral reads outside it. */
	const readsOf = (unit: JoinUnit): ReadonlySet<number> =>
		new Set(
			[...unit.places].flatMap((p) => [...(reads[p] ?? [])]).filter((p) => !unit.places.has(p))
		)
	/** The aliases of entries at `places` and of the anti joins `after`, in the order of their range-table entries: the
	 * FROM's, then each anti join's PostgreSQL pulls up into the level (prepjointree.c pull_up_sublinks), then each
	 * whole view's table it pulls up after (pull_up_subqueries), an entry whose item is not the relation it reads. */
	const rangeOrder = (
		places: ReadonlySet<number>,
		after: ReadonlyArray<AntiJoin>
	): NonEmptyReadonlyArray<Alias> => {
		const entries = [...places]
			.toSorted((a, b) => a - b)
			.flatMap((p) => {
				const b = bound[p]
				return b === undefined ? [] : [b]
			})
		const own = (b: BoundEntry) => b.item.alias === writtenOf(b.source)
		const [a0, ...as] = [
			...entries.filter(own).map((b) => b.item.alias),
			...after.map((a) => a.item.alias),
			...entries.filter((b) => !own(b)).map((b) => b.item.alias)
		]
		return a0 === undefined ? defect("a join of an item at least") : [a0, ...as]
	}
	/**
	 * Whether PostgreSQL keys a cache of `unit`'s entry, read once a value of what it reads of the entries `before` it
	 * (BoundEntry `perValue`), by those values alone, its lateral variables (joinpath.c get_memoize_path,
	 * paraminfo_get_equal_hashops): it reads entries of `before` alone, one at least; no clause of the level reads it
	 * beside one of them, nor does a class of no fixed value hold a member of each (`keysJoin`), a join clause no
	 * parameter of the entry's scan holds, beside which PostgreSQL builds no cache where it proves the entry's rows
	 * unique for the join (get_memoize_path's `inner_unique`; analyzejoins.c innerrel_is_unique, a sub-query of one row
	 * or distinct at the clause's columns), so none is kept; and no clause reading it calls a VOLATILE function, whose
	 * calls a cache hit would skip. Each value it reads is of a type a hash class serves (lower/conservative/context.ts
	 * LowerContext sourcePerValue).
	 */
	const memoized = (unit: JoinUnit, before: ReadonlySet<number>): boolean => {
		const own = aliasesAt(unit.places)
		const earlier = aliasesAt(before)
		const lateral = readsOf(unit)
		return (
			lateral.size > 0 &&
			[...lateral].every((p) => before.has(p)) &&
			!keysJoin(classes, [], own, earlier) &&
			clauses.every((c) => {
				const read = [...qualifiersOf(c)]
				return !read.some((a) => own.has(a)) || (!volatile(c) && !read.some((a) => earlier.has(a)))
			})
		)
	}
	/** How `unit` joins the entries `before` it (see the header). */
	const joinedOf = (
		unit: JoinUnit,
		before: ReadonlySet<number>
	): JoinedMember<AccessIndexRequest> => {
		const member = unit.member
		const [only, ...others] = unit.places
		const entry = only === undefined || others.length > 0 ? undefined : bound[only]
		if (entry?.method === "perValue") {
			return member.kind === "item" && memoized(unit, before)
				? { member, join: "memoize" }
				: { member, join: "nestedLoop" }
		}
		if (entry !== undefined && entry.method !== "set") {
			return { member, join: entry.method }
		}
		if (entry === undefined && [...readsOf(unit)].some((p) => before.has(p))) {
			return { member, join: "nestedLoop" }
		}
		return {
			member,
			join: keysJoin(
				hashClasses,
				entry?.step.join === "left" ? ownConditions(entry).filter(hashes) : [],
				aliasesAt(unit.places),
				aliasesAt(before)
			)
				? "hash"
				: "nestedLoop"
		}
	}
	/** The group `reaching` joins in (see the header): the units of `left` it reads, as far as their reads go, and itself,
	 * in the FROM's order. */
	const groupOf = (
		reaching: JoinUnit,
		left: ReadonlyArray<JoinUnit>
	): NonEmptyReadonlyArray<JoinUnit> => {
		const group = new Set([reaching])
		for (let grew = true; grew;) {
			grew = false
			for (const u of left) {
				if (!group.has(u) && [...group].some((g) => [...readsOf(g)].some((p) => u.places.has(p)))) {
					group.add(u)
					grew = true
				}
			}
		}
		const [g0, ...gs] = left.filter((u) => group.has(u))
		return g0 === undefined ? defect("a group of the unit that reaches it") : [g0, ...gs]
	}
	/** A join's spine: the entries it joins, its first unit and the members joined after it, by their methods. */
	interface Spine {
		readonly places: ReadonlySet<number>
		readonly first: JoinUnit
		readonly joined: ReadonlyArray<JoinedMember<AccessIndexRequest>>
	}
	/** A spine as one unit, the anti joins `after` joined last: a tree, or its first unit's member where it joins none. */
	const unitOf = (spine: Spine, after: ReadonlyArray<AntiJoin>): JoinUnit => {
		const all = [
			...spine.joined,
			...after.map((a): JoinedMember<AccessIndexRequest> => ({
				member: { kind: "item", item: a.item },
				join: outerJoinKeys(hashClasses, a.on.filter(hashes), new Set([a.item.alias]), items)
					? "hash"
					: "nestedLoop"
			}))
		]
		return {
			places: spine.places,
			member: isNonEmpty(all)
				? {
						kind: "tree",
						tree: { first: spine.first.member, joined: all },
						range: rangeOrder(spine.places, after)
					}
				: spine.first.member
		}
	}
	/** The spine of `units`, in the FROM's order, beneath the entries `outer` holds (see the header). */
	const spineOf = (units: NonEmptyReadonlyArray<JoinUnit>, outer: ReadonlySet<number>): Spine => {
		const [first, ...rest] = units
		const joinedPlaces = new Set(first.places)
		const joined: Array<JoinedMember<AccessIndexRequest>> = []
		let left = rest
		while (isNonEmpty(left)) {
			const held = (u: JoinUnit) =>
				[...readsOf(u)].every((p) => joinedPlaces.has(p) || outer.has(p))
			const reaching = left.find((u) => linkedTo(u, joinedPlaces))
			const next =
				left.find((u) => held(u) && linkedTo(u, joinedPlaces)) ??
				(reaching === undefined
					? undefined
					: unitOf(spineOf(groupOf(reaching, left), new Set([...outer, ...joinedPlaces])), [])) ??
				left.find(held) ??
				defect("an entry whose lateral reads its level's joined entries hold")
			joined.push(joinedOf(next, joinedPlaces))
			for (const p of next.places) {
				joinedPlaces.add(p)
			}
			left = left.filter((u) => ![...u.places].some((p) => next.places.has(p)))
		}
		return { places: joinedPlaces, first, joined }
	}
	type Link =
		| { readonly kind: "unit"; readonly unit: JoinUnit }
		| { readonly kind: "anti"; readonly anti: AntiJoin }
	const chain: ReadonlyArray<Link> = [
		...bound.map((b, at): Link => ({
			kind: "unit",
			unit: { places: new Set([at]), member: { kind: "item", item: b.item } }
		})),
		...antis.map((anti): Link => ({ kind: "anti", anti }))
	]
	/**
	 * A join problem of `members` (see the header): its units' components, the units linked among themselves apart from
	 * the rest, each a spine of its own; joined left-deep, those linked to no entry past the problem first, in the
	 * FROM's order, so each cross product among them joins a set of entries linked to nothing outside it, which
	 * PostgreSQL makes a clauseless join of (joinrels.c join_search_one_level: an entry linked past its problem holds
	 * that link's clause in the problem, joining nothing by it there); then those linked to one, the largest first, each
	 * joined where no other set of its size is linked within the problem, by PostgreSQL's last-ditch clauseless join of
	 * every set of the size below to every entry (join_search_one_level's "last-ditch effort"); then the anti joins.
	 */
	const problem = (members: ReadonlyArray<Link>): JoinUnit => {
		const units = members.flatMap((m) => (m.kind === "unit" ? [m.unit] : []))
		const inside = new Set(units.flatMap((u) => [...u.places]))
		let components: ReadonlyArray<ReadonlyArray<JoinUnit>> = []
		for (const u of units) {
			const reached = components.filter((c) => c.some((v) => linkedTo(u, v.places)))
			components = [
				...components.filter((c) => !reached.includes(c)),
				[...reached.flat(), u].toSorted((a, b) => leastPlace(a.places) - leastPlace(b.places))
			]
		}
		const past = (c: ReadonlyArray<JoinUnit>) =>
			c.some((u) => [...u.places].some((p) => [...(linked[p] ?? [])].some((q) => !inside.has(q))))
		const placesIn = (c: ReadonlyArray<JoinUnit>) => c.flatMap((u) => [...u.places])
		const byPlace = (a: ReadonlyArray<JoinUnit>, b: ReadonlyArray<JoinUnit>) =>
			leastPlace(placesIn(a)) - leastPlace(placesIn(b))
		const bySize = (a: ReadonlyArray<JoinUnit>, b: ReadonlyArray<JoinUnit>) =>
			placesIn(b).length - placesIn(a).length || byPlace(a, b)
		const [c0, ...cs] = [
			...components.filter((c) => !past(c)).toSorted(byPlace),
			...components.filter(past).toSorted(bySize)
		].flatMap((c) => {
			const [u0, ...us] = c
			return u0 === undefined ? [] : [spineOf([u0, ...us], new Set())]
		})
		if (c0 === undefined) {
			return defect("a join problem of an entry at least")
		}
		const spine = cs.reduce(
			(joinedSoFar: Spine, next: Spine): Spine => ({
				places: new Set([...joinedSoFar.places, ...next.places]),
				first: joinedSoFar.first,
				joined: [...joinedSoFar.joined, joinedOf(next.first, joinedSoFar.places), ...next.joined]
			}),
			c0
		)
		return unitOf(
			spine,
			members.flatMap((m) => (m.kind === "anti" ? [m.anti] : []))
		)
	}
	let built = problem(chain.slice(0, joinCollapseLimit))
	for (let at = joinCollapseLimit; at < chain.length; at += joinCollapseLimit - 1) {
		built = problem([{ kind: "unit", unit: built }, ...chain.slice(at, at + joinCollapseLimit - 1)])
	}
	const sessions = [
		...new Set([
			...bound.flatMap((b) => (session(b) ? [b.item.alias] : [])),
			...antis.flatMap((a) => (a.session ? [a.item.alias] : []))
		])
	]
	/** Each item of the level named for a refusal: its alias, and what it reads, a stored or session table by name. */
	const named = new Map<string, string>([
		...bound.map((b): readonly [string, string] => [b.item.alias, `${b.item.alias} (${sourceNamed(b.source)})`]),
		...antis.map((a): readonly [string, string] => [a.item.alias, `${a.item.alias} (an anti join's item)`])
	])
	const name = (alias: string): string => named.get(alias) ?? alias
	const site = `, at the level of ${[...named.values()].join(", ")}`
	sessionsUnparameterized([...clauses, ...antis.flatMap((a) => a.on)], sessions, items, classes, name, site)
	return sessionsHashed(built.member, sessions, name, site)
}

/**
 * The alias a deleteEach's cursor locks (sql/ast.ts PlStatement `deleteEach` `lockOf`), as the bound query `query`
 * names it: the one item of its top level that reads `table`, as itself or through a derived table whose query reads it,
 * into which PostgreSQL carries the row mark. None, or two, is an internal compiler error.
 */
const lockedAlias = (query: Select, table: ObjectName): string => {
	const body = query.body
	if (body.kind !== "core") {
		return defect("a deleteEach's query, a core")
	}
	const reads = (source: FromSource): boolean => {
		if (source.kind === "read" || source.kind === "table" || source.kind === "probe") {
			return source.table.schema === table.schema && source.table.name === table.name
		}
		if (source.kind !== "derived") {
			return false
		}
		let found = false
		new Transform({
			...identityHooks,
			fromSource: (inner) => {
				found ||= (inner.kind === "read" || inner.kind === "table" || inner.kind === "probe") && inner.table.schema === table.schema && inner.table.name === table.name
				return inner
			}
		}).select(source.query)
		return found
	}
	const [only, ...others] = entriesOf(body.from).filter((e) => reads(e.source))
	const alias = only === undefined ? undefined : writtenOf(only.source)
	return alias !== undefined && others.length === 0
		? alias
		: defect(`a deleteEach's query reads ${printObjectName(table)} at ${String(others.length + (only === undefined ? 0 : 1))} items of its top level, where its cursor locks one`)
}

/** What a bound source reads, as a refusal names it: a table by its name, else its kind. */
const sourceNamed = (source: FromSource): string =>
	source.kind === "read" || source.kind === "table" || source.kind === "probe"
		? printObjectName(source.table)
		: `a ${source.kind}`

/**
 * Whether every session table of a level (`sessions`, their aliases) is read free of any parameter: no clause reads one
 * (a sub-link's held at its own levels) beside values of enclosing levels alone (no other item of the level, `items`), and no column of one is in a class an
 * enclosing level's value fixes (`classes`); a literal or a statement's parameter, the same at every rescan, is none. PostgreSQL applies such a clause, or the class's equality with its value, to the session
 * table's own scan (initsplan.c distribute_qual_to_rels; equivclass.c generate_base_implied_equalities_const), which
 * then changes at each value: the hash built of it is built again at every rescan of a LATERAL or a sub-link that holds
 * it (nodeHashjoin.c ExecReScanHashJoin keeps it only where its inner side's parameters are unchanged), the session
 * table read whole for each row before the level. An internal compiler error naming it.
 */
const sessionsUnparameterized = (
	clauses: ReadonlyArray<Expr>,
	sessions: ReadonlyArray<string>,
	items: ReadonlySet<string>,
	classes: LevelClasses,
	name: (alias: string) => string,
	site: string
): void => {
	for (const c of clauses.filter((x) => !sublinked(x))) {
		const read = [...qualifiersOf(c)]
		const session = read.find((a) => sessions.includes(a))
		if (session !== undefined && read.some((a) => !items.has(a)) && read.every((a) => a === session || !items.has(a))) {
			defect(
				`the session table ${name(session)} read at a value of an enclosing level, a parameter of its scan, which a hash of it is built again at: state the value as a column of an item of its level, a join clause (sql/bind.ts SessionTable)${site}`
			)
		}
	}
	for (const [m, read] of classes.reads) {
		const session = [...read].find((a) => sessions.includes(a))
		const values = classes.fixed.get(classes.root(m)) ?? []
		if (session !== undefined && values.some((v) => qualifiersOf(v).size > 0)) {
			defect(
				`the session table ${name(session)} read at a value of an enclosing level its class fixes, a parameter of its scan (sql/bind.ts SessionTable)${site}`
			)
		}
	}
}

/** The aliases of the items a join member joins. */
const memberAliases = (member: JoinMember<AccessIndexRequest>): ReadonlyArray<string> =>
	member.kind === "item"
		? [member.item.alias]
		: [member.tree.first, ...member.tree.joined.map((j) => j.member)].flatMap(memberAliases)

/**
 * `member`, every session table of which (`sessions`, their aliases) leads its join or is the hashed side of a hash
 * join: a session table on the inner side of a nested loop, plain or memoized, is read whole again for each row before
 * it, O(rows × rows), where it holds no index to probe (SessionTable), so the binding that puts one there is an internal
 * compiler error naming it.
 */
const sessionsHashed = (
	member: JoinMember<AccessIndexRequest>,
	sessions: ReadonlyArray<string>,
	name: (alias: string) => string,
	site: string
): JoinMember<AccessIndexRequest> => {
	if (member.kind === "tree") {
		sessionsHashed(member.tree.first, sessions, name, site)
		for (const j of member.tree.joined) {
			sessionsHashed(j.member, sessions, name, site)
			const inner = memberAliases(j.member).filter((a) => sessions.includes(a))
			if (j.join !== "hash" && isNonEmpty(inner)) {
				return defect(
					`the session table ${inner.map(name).join(", ")} on the inner side of a ${j.join === "memoize" ? "memoized " : ""}nested loop, read whole for each row before it: a session table leads its join or is the hashed side of a hash join, joined to an item of its level by an equality (sql/bind.ts SessionTable)${site}`
				)
			}
		}
	}
	return member
}

/** A query's ORDER BY, LIMIT and OFFSET, which read its body's FROM. */
type Tail = Pick<OperandSelect, "orderBy" | "limit" | "offset">

/**
 * The core `b` as the binding reads it under its query's ORDER BY `orderBy` (Binder `body`): as written where the ORDER BY
 * reads the core's own FROM by name, which a fold would take away; else each pass-through projection it begins with
 * folded into the core it reads (sql/print.ts foldedCore), as its printer prints it and PostgreSQL plans it.
 */
const readCore = (b: SelectCore, orderBy: ReadonlyArray<OrderItem>): SelectCore =>
	orderBy.length > 0 ? b : foldedCore(b, true)

/** The count an integer literal states, an OFFSET's or a LIMIT's; none for any other expression. */
const countOf = (e: Expr): bigint | undefined =>
	e.kind === "literal" && e.value.kind === "int" ? e.value.value : undefined

/** Whether a LIMIT is the literal 1, a take of one row. */
const oneRowLimit = (e: Expr): boolean => countOf(e) === 1n

/**
 * How a take's fold carries the projection it reads (`takenThrough`): a plain projection's columns or literals as
 * they are (`plain`); a DISTINCT one under a take of one row, its DISTINCT dropped, since the first row of any order is
 * a distinct one (`oneRow`); a DISTINCT one under any take whose every ORDER BY key and every target it delivers is a
 * column of the DISTINCT's own output, every one of them delivered (`distinct`), its DISTINCT kept at the take's level.
 * A zero-sign key (sql/ast.ts OrderItem) orders by whether its column is -0, an expression no target of the DISTINCT
 * is, which PostgreSQL refuses under it, so `distinct` asks that each one's column be a float in its canonical form, no
 * -0 in any row (sql/build.ts noNegativeZero), whose zero sign orders nothing, which the print leaves out (sql/print.ts
 * queryOrder).
 */
type ProjectionFold = "plain" | "oneRow" | "distinct"

/**
 * How the projection `body` under the alias `alias`, delivering `columns`, folds under the take `taken` ordered by
 * `orderBy` (ProjectionFold), its LIMIT of one row `one`; none where it does not. A projection of computed targets folds only by
 * keeping its DISTINCT: SELECT DISTINCT evaluates each target once per row, and PostgreSQL matches each ORDER BY key to
 * the target it equals (parse_clause.c transformDistinctClause, its sort group reference), so each computed target is
 * still computed once, where a WHERE that read one would compute it again; so `distinct` asks that the take's WHERE read
 * only the columns and literals among them.
 */
const foldOf = (
	taken: SelectCore,
	body: SelectCore,
	alias: string,
	columns: ReadonlyMap<string, Expr | undefined>,
	orderBy: ReadonlyArray<OrderItem>,
	one: boolean
): ProjectionFold | undefined => {
	const simple = (e: Expr | undefined): boolean =>
		e !== undefined && (e.kind === "column" || e.kind === "literal")
	const plain = body.targets.every((t) => simple(t.expr))
	if (body.distinct === false) {
		return plain ? "plain" : undefined
	}
	if (body.distinct !== true) {
		return undefined
	}
	if (one && plain) {
		return "oneRow"
	}
	/** The projection's column `e` names, read bare; none for any other expression. */
	const own = (e: Expr): string | undefined =>
		e.kind === "column" && e.table === alias && columns.has(e.column) ? e.column : undefined
	/** Whether `o` keys the DISTINCT's own output: a column's value, or the zero sign of a column no row holds -0 in. */
	const keysOwn = (o: OrderItem): boolean => {
		const column = own(o.expr)
		const read = column === undefined ? undefined : columns.get(column)
		return (
			column !== undefined &&
			(o.zeroSign === "none" || (read !== undefined && noNegativeZero(read)))
		)
	}
	const delivered = new Set(taken.targets.map((t) => own(t.expr)))
	const whereReads: Array<string> = []
	for (const condition of [
		...taken.where,
		...taken.among.flatMap((a) => a.columns.map((c) => c.expr))
	]) {
		eachColumn(condition, (table, column) => {
			if (table === alias) {
				whereReads.push(column)
			}
		})
	}
	return taken.targets.every((t) => own(t.expr) !== undefined) &&
		[...columns.keys()].every((c) => delivered.has(c)) &&
		orderBy.every(keysOwn) &&
		whereReads.every((c) => simple(columns.get(c)))
		? "distinct"
		: undefined
}

/** The projection `body` folded as `fold` says (ProjectionFold), delivering `targets` under `where`. */
const projectionFolded = (
	body: SelectCore,
	fold: ProjectionFold,
	targets: ReadonlyArray<Target>,
	where: ReadonlyArray<Expr>
): SelectCore => {
	switch (fold) {
		case "plain":
			return body.distinct === false
				? { ...body, targets, where }
				: defect("a plain fold of a projection of no DISTINCT")
		case "oneRow":
			return { ...body, distinct: false, rows: "oneRow", targets, where }
		case "distinct": {
			const [t0, ...ts] = targets
			return t0 === undefined
				? defect("a DISTINCT fold delivering every target of its projection, one at least")
				: { ...body, distinct: true, targets: [t0, ...ts], where }
		}
	}
}

/**
 * A take's core (a LIMIT that states its level's B-tree order, sql/ast.ts AccessTag `ordered`, or a LIMIT of one row
 * under no ORDER BY) with no fence between its ORDER BY and the stored read it orders, and its ORDER BY read through the
 * fold: each projection it begins with folded into the core it reads, the projection's OFFSET 0 fence with it, where
 * the take's core reads that one derived table alone, under no GROUP BY, HAVING or DISTINCT, and the derived table's
 * query is one core of no WITH, ORDER BY, LIMIT, DISTINCT ON, GROUP BY or HAVING, and an OFFSET of 0 or none, folding
 * as `foldOf` allows: each target a column or a literal (a column of its own FROM, or a value an enclosing level
 * fixes); under a take of one row (`one`, a LIMIT of 1), a projection's plain DISTINCT folds with it, since the first
 * row of any order is a distinct one (Unmoved's upkeep: its witness, a take of one over the DISTINCT of the session's
 * unmoved items, read every shown item of the session for the first, 22 rows where 6 bound it); and under a take of any
 * k, a DISTINCT whose every column the take delivers and whose columns its every ORDER BY key is, so the folded SELECT
 * DISTINCT … ORDER BY … LIMIT k is the first k distinct rows in that order, as the take of the fenced DISTINCT was, and
 * its keys reach the stored read they order (SERVTOPK: a take of 3 over the DISTINCT of a self cross product of 20,000
 * rows, ordered first by the first read's columns, hashed and sorted every one of its 4·10^8 pairs behind the fence,
 * where read in its order through the index on them it reads the first read's leading tie group times the second
 * read, 20,001 pairs). Where the take reads a column it does not deliver, or orders by a key no column of the DISTINCT
 * is, a zero-sign key of a column that may hold -0 among them, the fence stands: a DISTINCT over fewer columns, or an
 * ORDER BY outside its targets, is another query; the zero-sign key of a float in its canonical form orders nothing
 * and the print leaves it out (sql/print.ts queryOrder). The core's WHERE, read through the projection, joins the projection's own. The take's LIMIT plans its level apart, so the fold
 * keeps every level PostgreSQL plans but the projections', and the rows are the same: an OFFSET of 0 skips none, a
 * filter over a projection of columns is the filter of what it projects, and a column read twice is read once. Each
 * target keeps the name it delivered. So the take's level reads the stored table its ORDER BY orders, which its read is
 * bound by in that order (`orderedOf`), one descent of the index and k entries, where each fenced projection kept
 * PostgreSQL from reading the index in the take's order and it read every row of the unit and sorted them (STOREDFIX:
 * Latest's upkeep loop read 23 rows where 7 bound it, and Range's 24 where 8 did, growing with the unit). None where no
 * projection folds.
 */
const takenThrough = (
	taken: SelectCore,
	orderBy: ReadonlyArray<OrderItem>,
	one: boolean
): { readonly core: SelectCore; readonly orderBy: ReadonlyArray<OrderItem> } | undefined => {
	const [source, ...more] = taken.from
	if (
		source?.kind !== "derived" ||
		source.lateral !== false ||
		more.length > 0 ||
		taken.groupBy.length > 0 ||
		taken.having.length > 0 ||
		taken.distinct !== false
	) {
		return undefined
	}
	const inner = source.query
	const body = inner.body
	if (
		inner.with.kind !== "none" ||
		inner.orderBy.length > 0 ||
		inner.limit.kind !== "all" ||
		inner.offset.kind !== "none" ||
		body.kind !== "core" ||
		body.groupBy.length > 0 ||
		body.having.length > 0
	) {
		return undefined
	}
	const columns = new Map(
		selectColumns(inner).map((name, at) => [name, body.targets[at]?.expr] as const)
	)
	const alias = source.alias
	const fold = foldOf(taken, body, alias, columns, orderBy, one)
	if (fold === undefined) {
		return undefined
	}
	/** `e` with each column of the projection read as the target that delivers it; none where one delivers none. */
	const through = (e: Expr): Expr | undefined => {
		const missing = new Set<string>()
		const out = columnsRead(e, (x) => {
			if (x.table !== alias) {
				return undefined
			}
			const to = columns.get(x.column)
			if (to === undefined) {
				missing.add(x.column)
			}
			return to
		})
		return missing.size === 0 ? out : undefined
	}
	const targets: Array<Target> = []
	for (const t of taken.targets) {
		const expr = through(t.expr)
		if (expr === undefined) {
			return undefined
		}
		const name = targetColumnName(t)
		targets.push(
			name !== undefined && targetColumnName(target(expr)) !== name
				? targetAs(expr, name)
				: { ...t, expr }
		)
	}
	const ordered: Array<OrderItem> = []
	for (const o of orderBy) {
		const expr = through(o.expr)
		if (expr === undefined) {
			return undefined
		}
		ordered.push({ ...o, expr })
	}
	const where = taken.where.map(through)
	if (!isDefinedEach(where)) {
		return undefined
	}
	const among: Array<Among> = []
	for (const a of taken.among) {
		const read = a.columns.map((c) => {
			const expr = through(c.expr)
			return expr === undefined ? undefined : { ...c, expr }
		})
		if (!isDefinedEach(read) || !isNonEmpty(read)) {
			return undefined
		}
		among.push({ ...a, columns: read })
	}
	const conditions = [...nestedConjuncts(body.where), ...nestedConjuncts(where)]
	const folded = withAmong(projectionFolded(body, fold, targets, conditions), among)
	return takenThrough(folded, ordered, one) ?? { core: folded, orderBy: ordered }
}

/** The written alias a wrapper takes (`wrapped`): one no lowering writes, whose scope's alias the binding mints. */
const wrapperAlias = "__wrapped"

/**
 * Whether a query reads its relations at its own level where that level is one PostgreSQL names itself, a sublink's or a
 * set operation's arm's: a core reading two items or more, a membership of several columns its binding reads as an item
 * among them (Binder `core`), or a stored table or a view; any other query reads through one item already planned apart
 * under the scope's alias, or reads none.
 */
const readsAtOwnLevel = (q: OperandSelect): boolean => {
	const body = q.body
	if (body.kind !== "core") {
		return false
	}
	const entries = entriesOf(body.from)
	return (
		entries.length + body.among.filter((a) => a.columns.length > 1).length > 1 ||
		entries.some((e) => e.source.kind === "table")
	)
}

/**
 * A query a level PostgreSQL names reads through one item of the scope's (see the header): where it reads at its own
 * level (`readsAtOwnLevel`), the query whole is a derived table under a fresh alias, fenced by the scope's fence
 * (Binder `#fence`) where it states none of its own (`fenceStated`), so neither PostgreSQL nor the fold of pass-through
 * projections (sql/print.ts foldedCore) takes it into
 * the wrapper, its outputs given fresh names `c<n>` and read back under their own where its reader reads them by name
 * (`named`), a set operation's arm's, and bare where it reads them by place, a sublink's, so its rows, its multiplicity
 * and every name a reader reads are the query's.
 */
const wrapped = (q: OperandSelect, named: boolean, fence: Fence): OperandSelect =>
	readsAtOwnLevel(q) ? wrapper(q, named, fence) : q

/**
 * Whether PostgreSQL pulls a set operation's arm up into the append relation of its UNION ALL as its one item
 * (prepjointree.c is_safe_append_member, is_simple_subquery): a simple query (sql/pull-up.ts simpleCore), as the
 * binding reads it once its pass-through projections fold (sql/print.ts foldedCore), of no WHERE that reads one item,
 * no stored table or view, whose relation is then the member.
 */
const appendMember = (q: OperandSelect): boolean => {
	const simple = simpleCore(q)
	if (simple === undefined) {
		return false
	}
	const body = foldedCore(simple, true)
	if (simpleCore({ ...q, body }) === undefined || body.where.length > 0 || body.among.length > 0) {
		return false
	}
	const [entry, ...others] = entriesOf(body.from)
	return entry !== undefined && others.length === 0 && entry.source.kind !== "table"
}

/**
 * A set operation's arm as it is bound (see `appendMember`): as it stands where it is an append member, else read
 * through one item of the scope's (`wrapper`), so the arm is one under every set operation, its item the member
 * PostgreSQL pulls up into a UNION ALL's append relation, and a level of the scope's where PostgreSQL plans it apart.
 */
const armed = (q: OperandSelect, fence: Fence): OperandSelect =>
	appendMember(q) ? q : wrapper(q, true, fence)

/**
 * Whether PostgreSQL pulls the derived table of this query up into its reader's level as an append relation
 * (prepjointree.c is_simple_union_all, pull_up_simple_union_all): a UNION ALL of no WITH, ORDER BY, LIMIT or OFFSET,
 * every arm one item (`armed`), each a member of the relation at the reader's level; or such a query in parentheses
 * of none of them, `((… UNION ALL …))`, which PostgreSQL's parser reads as the UNION ALL itself (gram.y
 * select_with_parens), so its members stand at the reader's level too, never at a level of the derived table's own.
 */
const pulledUnion = (q: OperandSelect): boolean =>
	clauseFree(q) &&
	(q.body.kind === "select"
		? pulledUnion(q.body)
		: q.body.kind === "setOp" && q.body.op === "UNION ALL")

/** Whether the query `q` reads the CTE written `name`: a recursive CTE's body that reads itself. */
const readsCte = (q: OperandSelect, name: string): boolean => {
	let reads = false
	new Transform({
		...identityHooks,
		fromSource: (source) => {
			reads ||= source.kind === "cte" && source.name === name
			return source
		}
	}).select(q)
	return reads
}

/**
 * The output names a wrapper reads a query by where its reader reads them by name (`wrapper`): the query's own, where
 * each output has one and no two share one, so the wrapper reads each as itself and renames nothing; none where an
 * output has no name or shares one.
 */
const ownNames = (
	outputs: ReadonlyArray<string | undefined>
): ReadonlyArray<string> | undefined => {
	const named = outputs.filter((o) => o !== undefined)
	return named.length === outputs.length && new Set(named).size === named.length ? named : undefined
}

/**
 * The query `q` read through one item of the scope's, whatever it reads, fenced by `fence` (`wrapped`): read by its own
 * output names where its reader reads them by name and they name each output once (`ownNames`), each read as itself,
 * so no output is renamed; else its outputs named `c<n>`, each read back under its own name where its reader reads
 * them by name and as `c<n>` where it reads them by place.
 */
const wrapper = (q: OperandSelect, named: boolean, fence: Fence): OperandSelect => {
	const outputs = bodyPositionNames(q.body)
	const own = named ? ownNames(outputs) : undefined
	const names = own ?? outputs.map((_, i) => `c${i + 1}`)
	const inner = own === undefined ? namedQuery(q, names) : q
	const targets = names.map((n, i) => {
		const output = outputs[i]
		return output === undefined || !named || output === n
			? target(col(wrapperAlias, n))
			: targetAs(col(wrapperAlias, n), output)
	})
	const apart = fenceStated(inner, fence) ? inner : { ...inner, fence }
	return operandSelect(keyedRead(targets, [derived(apart, wrapperAlias, false)], []))
}

/**
 * Whether a derived table's query takes a conjunct of its reader pushed into it (allpaths.c subquery_push_qual's
 * conditions, as grizzle's queries meet them), and the query with it pushed (`pushedThrough`): the conjunct holds no
 * sublink and no VOLATILE call, and reads `alias`, each column it reads of `alias` at that column's place among
 * `names`, the names its reader reads the query's outputs by, position by position. A conjunct that leaves the query no row (`noRow`), every arm of it excluded, is pushed nowhere: it
 * stays its reader's, above the fence PostgreSQL pushes no qual past, so PostgreSQL plans every read the binding plans
 * and the reader's filter takes the rows to none, where a query of none pushed in would let PostgreSQL prove the whole
 * level empty and plan no read the advice carries.
 */
const pushedInto = (
	q: OperandSelect,
	alias: string,
	names: ReadonlyArray<string>,
	c: Expr,
	folds: boolean
): OperandSelect | undefined => {
	if (opaque(c) || !qualifiersOf(c).has(alias)) {
		return undefined
	}
	const pushed = pushedThrough(q, alias, c, (column) => names.indexOf(column), folds)
	return pushed === noRow ? undefined : pushed
}

/** What a query pushed a conjunct takes no row of (`pushedBody`): one PostgreSQL plans no read of. */
const noRow = "no row"

/**
 * The restrictions a conjunct of a world view's reader pushed past its barrier (Binder `#world`) puts on the body's
 * stored reads, where PostgreSQL's planning of the installed text applies it, each added to `into` under the table read
 * it restricts: none at a query of a LIMIT or OFFSET (allpaths.c subquery_is_pushdown_safe), where it is a filter of
 * its reader's scan, but past a WITH, which keeps PostgreSQL from pulling the query up (prepjointree.c
 * is_simple_subquery) and never from pushing a qual into it (a world view's body that reads a claim holds the claims'
 * MATERIALIZED CTE), the walk never entering a CTE, which no qual is pushed into, and past every fence, each apart in a
 * world view's body (Binder `#fence`); in each arm of a set operation but an EXCEPT (recurse_push_qual), an append
 * member's and a wrapped arm's alike, whose wrapper passes it to the arm as written; through a pass-through projection
 * (`passesThrough`), which PostgreSQL pulls up and the print folds, to its one item; and through any other core's targets where they let it
 * (`pushedCore`), to the one item it then reads, a derived table's query or a table read, where it reads one item
 * alone, else none, a filter or a join clause of the level. The restrictions never reach the body's text: the body is
 * bound as its installation bound it, its structure and its names its installation's by construction, and each
 * restriction only lets its table read's access path take what it fixes (Binder `tableEntry`), as an index condition
 * where an index serves it.
 */
const restrictionsPast = (
	q: OperandSelect,
	alias: string,
	c: Expr,
	into: Map<FromSource, Array<Expr>>
): void => {
	if (
		opaque(c) ||
		!qualifiersOf(c).has(alias) ||
		q.limit.kind !== "all" ||
		q.offset.kind !== "none"
	) {
		return
	}
	const names = selectColumns(q)
	const at = (column: string) => names.indexOf(column)
	/** The conjunct read through a query of the same outputs, by place, under that query's names. */
	const renamedFor = (inner: OperandSelect): Expr => {
		const innerNames = selectColumns(inner)
		return columnsRead(c, (x) =>
			x.table === alias ? { ...x, column: innerNames[at(x.column)] ?? x.column } : undefined
		)
	}
	/** The conjunct read through a core's targets, on to the one derived item it reads alone. */
	const throughItem = (level: SelectCore): void => {
		const [item, ...others] = level.from
		const translated = throughTargets(level, alias, c, at)
		if (item?.kind === "derived" && others.length === 0 && translated !== undefined) {
			restrictionsPast(item.query, item.alias, translated, into)
		}
	}
	const body = q.body
	switch (body.kind) {
		case "select":
			restrictionsPast(body, alias, renamedFor(body), into)
			return
		case "setOp":
			if (body.op === "EXCEPT") {
				return
			}
			for (const o of body.arms) {
				const arm = o.kind === "core" ? operandSelect(o) : o
				restrictionsPast(arm, alias, renamedFor(arm), into)
			}
			return
		case "core": {
			if (passesThrough(body)) {
				throughItem(body)
				return
			}
			const translated =
				pushedCore(body, alias, c, at, false) === undefined
					? undefined
					: throughTargets(body, alias, c, at)
			if (translated === undefined) {
				return
			}
			const items = entriesOf(body.from)
			const written = writtenAliases(items)
			const [only, ...more] = [...qualifiersOf(translated)].filter((a) => written.has(a))
			const item = items.find((e) => writtenOf(e.source) === only)?.source
			if (only === undefined || more.length > 0 || item === undefined) {
				return
			}
			if (item.kind === "derived") {
				restrictionsPast(item.query, item.alias, translated, into)
			} else if (item.kind === "table") {
				into.getOrInsertComputed(item, () => []).push(translated)
			}
		}
	}
}

/**
 * The conjunct `c` with each column of `alias` it reads the target of `level` at the place `at` gives, or undefined where
 * one names no target.
 */
const throughTargets = (
	level: SelectCore,
	alias: string,
	c: Expr,
	at: (column: string) => number
): Expr | undefined => {
	const read = namedBy((t) => t.expr(c)).get(alias) ?? new Set<string>()
	if (![...read].every((column) => level.targets[at(column)] !== undefined)) {
		return undefined
	}
	return columnsRead(c, (x) => (x.table === alias ? level.targets[at(x.column)]?.expr : undefined))
}

/**
 * A query with a conjunct of its reader pushed into its body (`pushedBody`), each column of `alias` it reads its output
 * at the place `at` gives: a query of no WITH, LIMIT or OFFSET, and through its fence (sql/ast.ts Fence), which skips no
 * row: an apart one PostgreSQL pushes its reader's quals past too, a barrier none, so the binding moves the conjunct
 * past it itself.
 */
const pushedThrough = (
	q: OperandSelect,
	alias: string,
	c: Expr,
	at: (column: string) => number,
	folds: boolean
): OperandSelect | typeof noRow | undefined => {
	if (q.with.kind !== "none" || q.offset.kind !== "none" || q.limit.kind !== "all") {
		return undefined
	}
	const body = pushedBody(q.body, alias, c, at, folds)
	return body === undefined || body === noRow
		? body
		: { ...q, body, orderBy: sortOver(q.orderBy, q.body, body) }
}

/**
 * A query body with a conjunct of its reader pushed into it, each column of `alias` it reads the body's output at the
 * place `at` gives: a core's WHERE takes it (`pushedCore`); a set operation's every arm does, as PostgreSQL pushes a
 * qual into each leaf of a set operation (allpaths.c recurse_push_qual), the arm's output at that place standing for the
 * column, through every set operation an arm's query holds, however deep, and through each arm's fence, so the stored
 * read of every arm is bound where it stands; a nested query's body does. A conjunct one arm cannot take stays its
 * reader's, pushed into no arm, since its reader's filter must hold the rows of every arm alike. An arm the conjunct
 * excludes (`pushedCore`), as one arm of a union of tagged rules is excluded by a reader's filter of tags its constant
 * is not, takes no row, and PostgreSQL plans no read of it (allpaths.c set_append_rel_size,
 * relation_excluded_by_constraints), so the binding folds it away and plans and advises none: a UNION or a UNION ALL
 * keeps its other arms, an INTERSECT takes no row, an EXCEPT takes none where its first arm is excluded and keeps its
 * other arms; one arm kept is the body, deduplicated where its operator deduplicated it (`distinctOf`), and none kept
 * takes no row.
 */
const pushedBody = (
	b: OperandBody,
	alias: string,
	c: Expr,
	at: (column: string) => number,
	folds: boolean
): OperandBody | typeof noRow | undefined => {
	switch (b.kind) {
		case "core":
			return pushedCore(b, alias, c, at, folds)
		case "select":
			return pushedThrough(b, alias, c, at, folds)
		case "setOp": {
			const operand = (o: SetOperand): SetOperand | typeof noRow | undefined =>
				o.kind === "core"
					? pushedCore(o, alias, c, at, folds)
					: pushedThrough(o, alias, c, at, folds)
			const arms = b.arms.map(operand)
			if (!isDefinedEach(arms)) {
				return undefined
			}
			return keptArms(b, arms)
		}
	}
}

/**
 * A set operation over its arms, each kept or taking `noRow`, an arm PostgreSQL plans no read of (allpaths.c
 * set_append_rel_size, relation_excluded_by_constraints): the arms it plans (`plannedArms`), over which it is the
 * operation (`setOver`), and none kept takes no row. The one judgement of an arm proven empty, whether a reader's
 * conjunct pushed into it leaves it no row (`pushedCore`) or its own conditions do (`emptyArm`). What it keeps names its
 * outputs as the set operation did (`namedAs`), whichever arm is kept.
 */
const keptArms = (
	b: Extract<OperandBody, { readonly kind: "setOp" }>,
	arms: ReadonlyArray<SetOperand | typeof noRow>
): OperandBody | typeof noRow => {
	const [k0, ...ks] = plannedArms(b, arms)
	return k0 === undefined ? noRow : namedAs(b, setOver(b, [k0, ...ks]))
}

/**
 * The arms of a set operation PostgreSQL plans, of its arms each kept or taking `noRow`, as they stand: a UNION's or a
 * UNION ALL's kept arms, which skip an arm of no row (prepunion.c, allpaths.c set_append_rel_size); none of an
 * INTERSECT one of whose arms takes none, or of an EXCEPT whose first takes none, which PostgreSQL plans as no row
 * whatever its other arms are, else its kept arms.
 */
const plannedArms = (
	b: Extract<OperandBody, { readonly kind: "setOp" }>,
	arms: ReadonlyArray<SetOperand | typeof noRow>
): ReadonlyArray<SetOperand> => {
	const kept = arms.filter((arm): arm is SetOperand => arm !== noRow)
	switch (b.op) {
		case "INTERSECT":
			return kept.length < arms.length ? [] : kept
		case "EXCEPT":
			return arms[0] === noRow ? [] : kept
		case "UNION":
		case "UNION ALL":
			return kept
	}
}

/**
 * A set operation over arms of its own, `kept`, in order: the operation over them where two or more; the one alone,
 * deduplicated where its operator deduplicates (`distinctOf`) and a set where a UNION ALL's proof requires one of each
 * arm (`setArm`).
 */
const setOver = (
	b: Extract<OperandBody, { readonly kind: "setOp" }>,
	kept: NonEmptyReadonlyArray<SetOperand>
): OperandBody => {
	const [k0, k1, ...ks] = kept
	if (b.op !== "UNION ALL") {
		return k1 === undefined ? distinctOf(k0) : { ...b, arms: [k0, k1, ...ks] }
	}
	if (b.rows === "oneRow" || b.rows === "operand") {
		return k1 === undefined ? k0 : { ...b, arms: [k0, k1, ...ks] }
	}
	return k1 === undefined ? setArm(k0) : { ...b, arms: [setArm(k0), setArm(k1), ...ks.map(setArm)] }
}

/**
 * A set operation as its text states it, by the one judgement of its arms (`judgedArms`) PostgreSQL plans it by
 * (`plannedArms`): each arm PostgreSQL plans, as it stands, and each other arm that reads a placeholder, read beneath
 * an empty level (`beneathEmpty`), `WHERE false` beside its placeholders, so every placeholder stays a slot the text
 * uses; where it states neither, its first arm read so, which delivers its heading and no row. An arm read so is one
 * PostgreSQL plans no read of, a dummy child its set operation skips, and the text it stands in is no row where no
 * arm is planned (prepunion.c, allpaths.c set_append_rel_size); its own conditions prove it empty (`emptyArm`), so
 * Binder `body` plans no member of it. Over them the set operation (`setOver`), its outputs named as it named them
 * (`namedAs`), whichever arm leads.
 */
const statedSetOp = (b: Extract<OperandBody, { readonly kind: "setOp" }>): OperandBody => {
	const planned = plannedArms(b, judgedArms(b, "binding"))
	const [s0, ...ss] = b.arms
		.map((a) => (planned.includes(a) ? a : unplanned(a)))
		.filter((a): a is SetOperand => a !== noRow)
	return namedAs(b, setOver(b, s0 === undefined ? [beneathEmpty(b.arms[0])] : [s0, ...ss]))
}

/**
 * The body `to` that takes the place of the body `from` (`keptArms`), its outputs named as `from` named them, position by
 * position (bodyPositionNames, the one reading of a level's output names), so a reader of the level, a CTE's or a
 * derived table's or the statement's heading, reads the columns it read whichever arm is kept: where one differs, by
 * the one function that names a query's outputs (sql/naming.ts namedQuery), and as it stands where none does, so a
 * kept first arm prints as it did. An output `from` names by no rule grizzle states keeps the name `to` gives it, which
 * nothing reads; one neither names stays unnamed.
 */
const namedAs = (from: OperandBody, to: OperandBody): OperandBody => {
	const own = bodyPositionNames(to)
	const heading = bodyPositionNames(from).map((name, at) => name ?? own[at])
	return isDefinedEach(heading) && heading.some((name, at) => name !== own[at])
		? namedQuery(operandSelect(to), heading).body
		: to
}

/**
 * A sort over the outputs of the body `from`, read over the body `to` that takes its place (`keptArms`, an arm read
 * `WHERE false` for it), each output it names unqualified read at its position in `from` (bodyPositionNames): over a
 * core, which ORDER BY reads by its FROM (sql/scope.ts), as the core's target there; over a query or a set operation,
 * which ORDER BY reads by its outputs, as it stands, `to` naming them as `from` did (`namedAs`). So a set operation's
 * ORDER BY collapsed to its one kept core sorts by what it sorted by, never by an output name the core's level does not
 * read (42703): a refusal guard of two arms, one folding false, sorted by rank and DETAIL (write/refusal.ts
 * sourcedRefusalGuard). A sort over a core's FROM names no output and reads as it stands.
 */
const sortOver = (
	orderBy: ReadonlyArray<OrderItem>,
	from: OperandBody,
	to: OperandBody
): ReadonlyArray<OrderItem> => {
	const names = bodyPositionNames(from)
	const output = (at: number): Expr | undefined => {
		switch (to.kind) {
			case "core":
				return to.targets[at]?.expr
			case "select":
			case "setOp":
				return undefined
		}
	}
	return orderBy.map((item) => ({
		...item,
		expr: columnsRead(item.expr, (x) =>
			x.table === undefined ? output(names.indexOf(x.column)) : undefined
		)
	}))
}

/**
 * The constant an expression folds to (`foldedConstant`), as PostgreSQL's equivalence classes compare constants
 * (`constantsCompare`); none for one a run knows, one the binding does not fold, or NULL.
 */
const constantOf = (e: Expr): Exclude<Folded, null> | undefined => {
	const v = foldedConstant(e)
	return v === open || v === unfoldable || v === null ? undefined : v
}

/**
 * A builtin comparison the binding folds (`comparisons`), holding no sublink or VOLATILE call (`opaque`), as an
 * equivalence class and a bound of one read it (`contradictoryClass`).
 */
type Compared = Extract<Expr, { readonly kind: "binary" }> & { readonly op: Comparison }

/** Each comparison with its operands swapped: `a op b` is `b converse[op] a`. */
const converse: { readonly [O in Comparison]: Comparison } = {
	"=": "=",
	"<>": "<>",
	"<": ">",
	"<=": ">=",
	">": "<",
	">=": "<="
}

/** A bound of a class's members (`contradictoryClass`): every value of the class stands in `op` to `constant`. */
interface Bound {
	readonly op: Comparison
	readonly constant: Exclude<Folded, null>
}

/**
 * The comparison two bounds' constants stand in wherever a value meets both (`meets`), by the bounds' operators, the
 * first's then the second's: a fixed value `= a` meets a bound `op b` only where `a op b`; an upper bound `< a` or
 * `<= a` meets a lower one `> b` or `>= b` only where `a > b`, or `a >= b` where both are closed. None for any other
 * pair, which values of any type may meet both of: two upper bounds, two lower ones, a `<>` beside any bound but a fixed
 * value; and none of a lower bound first, which `contradictoryClass` reads in both orders, so its upper one first.
 */
const meeting: { readonly [O in Comparison]: Partial<Record<Comparison, Comparison>> } = {
	"=": { "=": "=", "<>": "<>", "<": "<", "<=": "<=", ">": ">", ">=": ">=" },
	"<>": {},
	"<": { ">": ">", ">=": ">" },
	"<=": { ">": ">", ">=": ">=" },
	">": {},
	">=": {}
}

/**
 * Whether a value may meet both bounds: no comparison of their constants decides it (`meeting`), or their constants
 * stand in it, or the binding compares no such pair (`constantsCompare`).
 */
const meets = (x: Bound, y: Bound): boolean => {
	const op = meeting[x.op][y.op]
	return op === undefined || constantsCompare(x.constant, y.constant, op) !== false
}

/**
 * Who proves an arm of a set operation empty (`emptyArm`). The binding (`binding`), which states each arm it proves
 * empty `WHERE false` (`statedSetOp`, `unplanned`), so PostgreSQL plans no read of it, by every bound of a class it
 * reads (`contradictoryClass`). PostgreSQL alone (`postgres`), of a world view's body, whose text stands as its
 * installation states it (Binder `#text`): two unequal constants of one class (equivclass.c
 * generate_base_implied_equalities_const) and a conjunct folding to false, but no bound of another comparison, which
 * PostgreSQL refutes by the others only of an append relation's member (plancat.c relation_excluded_by_constraints,
 * constraint_exclusion `partition`), where no arm's own conditions stand (prepjointree.c is_safe_append_member: a
 * member pulled up holds no WHERE), so it plans the arm: a world view's seek of `no >= 0 AND no < 0`.
 */
type Prover = "binding" | "postgres"

/**
 * The fence a level stands apart by (sql/ast.ts Fence), by who places its reader's conjuncts (Prover): where the
 * binding does, a barrier, past which PostgreSQL pushes none the binding did not (`pushedInto`, past `fences`), so its
 * plan is the binding's; where PostgreSQL alone does, a world view's body, apart, which takes every qual PostgreSQL
 * pushes past the view's barrier at the table reads beneath it (`restrictionsPast`), so a keyed read of the view seeks
 * each arm's table at its key where a barrier left PostgreSQL a whole read of it under a filter.
 */
const fenceBy: { readonly [P in Prover]: Fence } = { binding: "barrier", postgres: "apart" }

/** The comparisons whose bounds a prover reads (`contradictoryClass`): the binding's every one, PostgreSQL's `=`. */
const provingComparisons: { readonly [P in Prover]: ReadonlySet<Comparison> } = {
	binding: new Set(["=", "<>", "<", "<=", ">", ">="]),
	postgres: new Set(["="])
}

/**
 * Whether a core's WHERE holds a class whose bounds no value meets: the classes of its builtin `=` conjuncts
 * (`levelClasses`), as PostgreSQL's equivalence classes make them, and each comparison of a member column with a value
 * that folds to a constant (`constantOf`), `=`, `<>`, `<`, `<=`, `>` or `>=` (Compared), a bound of the column's class
 * (Bound), read with the column first (`converse`); two bounds of one class that no value meets both of (`meets`). So
 * two unequal constants (`Bool = 1 AND Bool = 0`, equivclass.c generate_base_implied_equalities_const's false
 * `const = const`), a constant a `<>` excludes (`Bool = 0 AND Bool <> 0`, the class's constant read into the `<>`), a
 * constant outside a bound (`k = 5 AND k < 3`), and a lower bound above an upper one, or equal to it where either is
 * open (`u >= 'ffff…' AND u <= 'a0ee…'`), which PostgreSQL does not prove, so the binding reads its level `WHERE false`
 * (`emptyArm`), and PostgreSQL plans no read of it. Of these PostgreSQL proves the first alone, where the text stands
 * as written (Prover `postgres`): the bounds read are the prover's comparisons' (`provingComparisons`).
 */
const contradictoryClass = (where: ReadonlyArray<Expr>, prover: Prover): boolean => {
	const conjuncts = conjunctsOf(where)
	return orderingOf(
		conjuncts,
		new Set(conjuncts.flatMap((c) => [...qualifiersOf(c)])),
		() => undefined
	).contradictory(prover)
}

/**
 * A level's order over its terms (`orderingOf`): whether a class of it holds bounds no value meets
 * (`contradictoryClass`), and the comparisons it implies of a read's columns with terms bound before the read's scan,
 * which the read's access may take (Binder `tableEntry`).
 */
interface Ordering {
	readonly contradictory: (prover: Prover) => boolean
	readonly implied: (alias: string, bound: (e: Expr) => boolean) => ReadonlyArray<Expr>
}

/** The order of a level that states no condition: no contradiction, and no comparison implied. */
const unordered: Ordering = { contradictory: () => false, implied: () => [] }

/** The edges of a level's order from a term (`orderingOf`): each term it stands below, or above, and whether strictly. */
type Edges = Map<string, Array<{ readonly to: string; readonly strict: boolean }>>

/**
 * The order the builtin comparisons of a level's `conjuncts` (Compared) hold over its terms (Ordering), `items` the
 * level's items, `typeOf` the type an item's column is declared by (ColumnPgTypes `own`), none where the binding knows
 * none. A term is a class of the level (`levelClasses`), or a value the level fixes that no `=` joins to one, by its
 * text. A class is typed where every side of a comparison that reads an item and stands in it is a bare column of one
 * declared type; a value is an endpoint, typed by the comparison that reads it. Each `<`, `<=`, `>`, `>=` of two terms,
 * typed alike or a typed term and a value, is an edge from its lesser to its greater, strict for `<` and `>`.
 *
 * - `contradictory`, to a prover (Prover): each comparison it reads (`provingComparisons`) of a column with a value
 *   that folds to a constant (`constantOf`) is a bound of the column's class (Bound), read with the column first
 *   (`converse`); two bounds of one class that no value meets both of (`meets`) contradict.
 * - `implied`: of each bare column of `alias` a comparison reads, on each side, each term holding a member `bound` holds
 *   that the edges reach from its class through typed terms, the column compared with that member, strict where an
 *   edge on the way is: `x <= y AND y < $1` gives `x < $1`, and `x <= y AND y <= $1 AND x <= z AND z <= $2` gives both
 *   `x <= $1` and `x <= $2`, which the binding cannot rank, and PostgreSQL's B-tree keeps the tighter of at each scan
 *   (nbtree's _bt_preprocess_keys). A value ends a path, and so does a term holding a bound member: every term past it
 *   stands past it in each row the level passes, so the comparison with it implies theirs (`x <= y AND y <= $1`, y an
 *   earlier read's, gives `x <= y` alone), where a chain of n reads, each compared with the one before, offered each
 *   read a comparison with every read before it, the square of n. A column of an untyped class reaches none, no edge
 *   touching its class; one its class binds by equality is ranged by none (`rangedOf`).
 *
 * An implied comparison is true of every row the level passes, so stating it changes no result: a WHERE, or an inner
 * join's ON, passes a row only where each of its conjuncts is TRUE, so every operand of a comparison is non-null; and
 * PostgreSQL's B-tree order of one type is total, a float's NaN above every other value and a text's by its code points
 * (every column's collation pg_c_utf8), so the order of one type is transitive, `=` its equality. PostgreSQL derives
 * no inequality by transitivity (equivclass.c derives equalities alone), so a read's index condition holds an implied
 * comparison only where the binding states it.
 */
const orderingOf = (
	conjuncts: ReadonlyArray<Expr>,
	items: ReadonlySet<string>,
	typeOf: (column: { readonly table: string; readonly column: string }) => TypeRef | undefined
): Ordering => {
	const compared = conjuncts.filter(
		(c): c is Compared =>
			c.kind === "binary" && comparisons[c.op] !== undefined && c.schema === undefined && !opaque(c)
	)
	const classes = levelClasses(
		compared.filter((c) => c.op === "="),
		items
	)
	/** Whether a side reads no item of the level: a value the level fixes. */
	const fixedSide = (side: Expr): boolean => ![...qualifiersOf(side)].some((a) => items.has(a))
	/** A side's term, as `levelClasses` keys its members: a value by its text, a column of an item by its alias and name. */
	const termOf = (side: Expr): string | undefined => {
		const column = columnOf(side)
		if (fixedSide(side)) {
			return classes.root(`= ${exprText(side)}`)
		}
		return column === undefined ? undefined : classes.root(`${column.table}.${column.column}`)
	}
	/** Each term's members a comparison reads: its values, and its items' bare columns. */
	const members = new Map<string, Array<Expr>>()
	/** Each term's sides reading an item, each by its column's type, none for one no bare column of a known type. */
	const sideTypes = new Map<string, Array<TypeRef | undefined>>()
	/** Each item's bare columns a comparison reads, by its alias. */
	const columns = new Map<string, Set<string>>()
	for (const c of compared.filter((d) => d.op !== "<>")) {
		for (const side of [c.left, c.right]) {
			const term = c.op === "=" ? (termOf(c.left) ?? termOf(c.right)) : termOf(side)
			const bare =
				side.kind === "column" && side.table !== undefined
					? { table: side.table, column: side.column }
					: undefined
			if (term !== undefined && fixedSide(side)) {
				members.getOrInsertComputed(term, () => []).push(side)
			} else if (term !== undefined) {
				sideTypes
					.getOrInsertComputed(term, () => [])
					.push(bare === undefined ? undefined : typeOf(bare))
				if (bare !== undefined) {
					members.getOrInsertComputed(term, () => []).push(side)
					columns.getOrInsertComputed(bare.table, () => new Set()).add(bare.column)
				}
			}
		}
	}
	/** A term's one type: of every side reading an item in it, each a bare column of a known type. */
	const typed = (term: string): TypeRef | undefined => {
		const [t0, ...ts] = sideTypes.get(term) ?? []
		return t0 !== undefined && ts.every((t) => t !== undefined && sameTypeRef(t, t0))
			? t0
			: undefined
	}
	/** Whether two terms are ordered alike: both typed by one type, or one typed and the other a value. */
	const alike = (x: string, y: string): boolean => {
		const [tx, ty] = [typed(x), typed(y)]
		return tx !== undefined && ty !== undefined
			? sameTypeRef(tx, ty)
			: (tx !== undefined && !sideTypes.has(y)) || (ty !== undefined && !sideTypes.has(x))
	}
	const up: Edges = new Map()
	const down: Edges = new Map()
	for (const c of compared) {
		const [l, r] = [termOf(c.left), termOf(c.right)]
		if (!rangeOperators.has(c.op) || l === undefined || r === undefined || !alike(l, r)) {
			continue
		}
		const strict = c.op === "<" || c.op === ">"
		const [lesser, greater] = c.op === "<" || c.op === "<=" ? [l, r] : [r, l]
		up.getOrInsertComputed(lesser, () => []).push({ to: greater, strict })
		down.getOrInsertComputed(greater, () => []).push({ to: lesser, strict })
	}
	/**
	 * The terms `edges` reach from `start` through typed terms `ends` holds no end, each with whether a strict edge is on
	 * its way, in the order first reached; a term reached loosely first and strictly after is strict.
	 */
	const reached = (
		edges: Edges,
		start: string,
		ends: (term: string) => boolean
	): ReadonlyMap<string, boolean> => {
		const strictly = new Map<string, boolean>()
		const walk = (term: string, strict: boolean): void => {
			for (const e of edges.get(term) ?? []) {
				const s = strict || e.strict
				const was = strictly.get(e.to)
				if (e.to !== start && (was === undefined || (s && !was))) {
					strictly.set(e.to, s)
					if (typed(e.to) !== undefined && !ends(e.to)) {
						walk(e.to, s)
					}
				}
			}
		}
		walk(start, false)
		return strictly
	}
	return {
		contradictory: (prover) => {
			const bounds = new Map<string, Array<Bound>>()
			for (const c of compared.filter((x) => provingComparisons[prover].has(x.op))) {
				for (const [side, value, op] of [
					[c.left, c.right, c.op],
					[c.right, c.left, converse[c.op]]
				] as const) {
					const column = columnOf(side)
					const constant = constantOf(value)
					if (column !== undefined && constant !== undefined) {
						bounds
							.getOrInsertComputed(classes.root(`${column.table}.${column.column}`), () => [])
							.push({ op, constant })
					}
				}
			}
			return [...bounds.values()].some((held) => held.some((x) => held.some((y) => !meets(x, y))))
		},
		implied: (alias, bound) => {
			const boundIn = (term: string): Expr | undefined => members.get(term)?.find(bound)
			/** Whether a term holds a member bound before the scan, which ends each path through it. */
			const ends = (term: string): boolean => boundIn(term) !== undefined
			return [...(columns.get(alias) ?? [])].flatMap((column) =>
				(
					[
						[up, "<", "<="],
						[down, ">", ">="]
					] as const
				).flatMap(([edges, strict, loose]) =>
					[...reached(edges, classes.root(`${alias}.${column}`), ends)].flatMap(
						([term, s]): ReadonlyArray<Expr> => {
							const member = boundIn(term)
							return member === undefined
								? []
								: [
										{
											kind: "binary",
											op: s ? strict : loose,
											left: col(alias, column),
											right: member,
											schema: undefined
										}
									]
						}
					)
				)
			)
		}
	}
}

/**
 * Whether a WHERE holds a conjunct PostgreSQL folds to false or NULL (`foldedConstant`), which no row holds: a rule's
 * `true = false` the lowering folded already to `false` (Rel0x0's second rule, `Bool = true AND Bool = false`).
 */
const constantFalse = (where: ReadonlyArray<Expr>): boolean =>
	conjunctsOf(where).some((c) => {
		const value = foldedConstant(c)
		return value === false || value === null
	})

/**
 * Whether a body reads a placeholder, at any depth, a relation input's arrays among them (sql/transform.ts
 * placeholderReadings): a statement's every placeholder is a parameter slot its text uses, so an arm reading one is
 * never pruned from the text, only read as `WHERE false` (`unplanned`).
 */
const readsPlaceholder = (b: OperandBody): boolean =>
	placeholderReadings(b.kind === "select" ? b : operandSelect(b)).length > 0

/**
 * An arm proven empty as the text states it, one PostgreSQL plans no read of (`pushedCore`'s folded false and its
 * `emptyArm`, `statedSetOp`'s): where it reads a placeholder, read beneath an empty level (`beneathEmpty`), `WHERE false`
 * beside its placeholders, so every placeholder stays a slot the text uses; else `noRow`, gone from the text.
 */
const unplanned = <B extends OperandBody>(b: B): B | typeof noRow =>
	readsPlaceholder(b) ? beneathEmpty(b) : noRow

/**
 * The text of a condition the binding reads as the constant `value`, the one way a condition leaves a level's text: one
 * it folds (`foldedConstant`), one its access holds of every row it reaches (an implied membership, a `<>` its range
 * excludes), a level's conditions it proves empty (`emptyWhere`). True states nothing, false `false`; and beside the
 * constant, where the condition reads placeholders, `num_nonnulls(<each of them>) >= 0`, `true OR ..` and `false AND ..`,
 * each read at the type its text casts it to, a relation input's arrays a sub-query of them reads among them
 * (sql/transform.ts placeholderReadings), which reads no relation. So every placeholder stays a slot the text uses and
 * typed, while PostgreSQL folds the connective to its constant (clauses.c simplify_or_arguments, simplify_and_arguments)
 * and plans the level as it plans the constant: no qual for true, a Result of a false one-time filter for false, reading
 * nothing the condition reads (no relation, no sublink). A condition dropped by any other way took its placeholders
 * with it, a slot the statement declares and its text never uses: `x = 0 AND (x = 0 OR y = $5)` read at its binding's
 * `x = 0` folds true, and was stated nowhere.
 */
const foldedText = (
	value: boolean,
	condition: ReadonlyArray<Expr>
): readonly [] | readonly [Expr] => {
	const placeholders = placeholderReadings(operandSelect(core([], [], condition))).map(
		(p) => p.read
	)
	const constant = lit.bool(value)
	if (!isNonEmpty(placeholders)) {
		return value ? [] : [constant]
	}
	const read = binary(">=", call("num_nonnulls", placeholders), lit.int(0, types.integer))
	return [(value ? or : and)([constant, read])]
}

/**
 * The WHERE of a level its own conditions prove empty: its conditions read as false (`foldedText`), so PostgreSQL plans
 * a Result of a false one-time filter.
 */
const emptyWhere = (where: ReadonlyArray<Expr>): ReadonlyArray<Expr> => foldedText(false, where)

/**
 * A body read beneath a level its conditions prove empty: every core of it, each arm of a set operation's among them,
 * read `WHERE false` beside its placeholders (`emptyWhere`), as PostgreSQL plans no read beneath a level a constant-false
 * qual makes a dummy relation: a lone entry's false restriction excludes it before its subquery is planned
 * (allpaths.c set_rel_size, plancat.c relation_excluded_by_constraints), and a join's is a dummy join
 * (joinrels.c restriction_is_constant_false). So every level beneath reads as empty (`core`) and none is advised.
 */
const beneathEmpty = <B extends OperandBody>(b: B): B => {
	switch (b.kind) {
		case "core":
			return { ...b, where: emptyWhere(b.where) }
		case "select":
			return { ...b, body: beneathEmpty(b.body) }
		case "setOp": {
			const [a0, a1, ...as] = b.arms
			return { ...b, arms: [beneathEmpty(a0), beneathEmpty(a1), ...as.map(beneathEmpty)] }
		}
	}
}

/** An entry of a level its conditions prove empty: a derived table's query read beneath it (`beneathEmpty`). */
const entryBeneathEmpty = (e: Entry): Entry =>
	e.source.kind === "derived"
		? {
				...e,
				source: {
					...e.source,
					query: { ...e.source.query, body: beneathEmpty(e.source.query.body) }
				}
			}
		: e

/**
 * Whether PostgreSQL plans every read of a FROM source beneath the level that holds it, so a constant-false qual of the
 * level excludes it unplanned (allpaths.c set_rel_size, plancat.c relation_excluded_by_constraints; a join's,
 * joinrels.c restriction_is_constant_false) and its reads are bound beneath the empty level (`entryBeneathEmpty`), none
 * advised: a stored table, a transition table, and a derived table whose query holds no WITH and whose every level is
 * so (`plannedBeneathBody`). Not so: a CTE's reference, the statement's own WITH or an enclosing one's, which PostgreSQL
 * plans apart before any level (subselect.c SS_process_ctes); a probe and a context source, whose level the binding
 * states and advises apart whatever its reader's conditions (`#driven`, Binder `entry`); a function's call, rows as
 * arrays and a VALUES list, whose expressions PostgreSQL preprocesses with the level's own before it excludes any
 * relation (planner.c preprocess_expression), a sublink among them planned whatever the level; and a bound read or a
 * bound view, which only the binding makes.
 */
const plannedBeneath = (source: FromSource): boolean => {
	switch (source.kind) {
		case "table":
		case "transition":
			return true
		case "derived":
			return source.query.with.kind === "none" && plannedBeneathBody(source.query.body)
		case "cte":
		case "enclosing":
		case "probe":
		case "context":
		case "function":
		case "arrays":
		case "values":
		case "read":
		case "view":
			return false
	}
}

/**
 * How PostgreSQL makes a context source's one row (sql/ast.ts ContextClaims): a verified read's, the claims document's
 * subquery, by a plan of its own choosing; an entered read's, its function scan of the settings, at the scan itself,
 * which no partial path reads (sql/plan.ts PlanScan `produced`).
 */
const contextRowScan = (
	claims: ContextClaims
): Extract<PlanScan<AccessIndexRequest>, { readonly kind: "rows" | "produced" }> => {
	switch (claims.kind) {
		case "verified":
			return { kind: "rows" }
		case "entered":
			return { kind: "produced" }
	}
}

/**
 * Whether every level of a derived table's body is planned beneath its reader (`plannedBeneath`): each core's entries
 * are, and no target of it reads a sublink, which PostgreSQL plans with the targets wherever it pulls the core up.
 */
const plannedBeneathBody = (b: OperandBody): boolean => {
	switch (b.kind) {
		case "core":
			return (
				entriesOf(b.from).every((e) => plannedBeneath(e.source)) &&
				!b.targets.some((t) => sublinked(t.expr))
			)
		case "select":
			return b.with.kind === "none" && plannedBeneathBody(b.body)
		case "setOp":
			return b.arms.every(plannedBeneathBody)
	}
}

/** Whether a WHERE states the literal `false` among its conjuncts, a level that reads no row. */
const statesFalse = (where: ReadonlyArray<Expr>): boolean =>
	conjunctsOf(where).some((c) => c.kind === "literal" && c.value.kind === "bool" && !c.value.value)

/**
 * Whether an arm of a set operation is proven empty by its own conditions to `prover` (Prover), so PostgreSQL plans no
 * read of it: a core whose WHERE holds a class of two unequal constants (`contradictoryClass`) or a conjunct folding to
 * false (`constantFalse`), or which inner-joins a derived table proven empty, and which aggregates nothing outside a
 * GROUP BY (an aggregate of no rows is one row); a query whose body is; a set operation PostgreSQL plans no arm of
 * (`plannedArms`).
 */
const emptyArm = (b: OperandBody, prover: Prover): boolean => {
	switch (b.kind) {
		case "select":
			return emptyArm(b.body, prover)
		case "setOp":
			return plannedArms(b, judgedArms(b, prover)).length === 0
		case "core": {
			const where = throughConstants(b)
			return (
				!aggregatesAll(b) &&
				(contradictoryClass(where, prover) ||
					constantFalse(where) ||
					entriesOf(b.from).some(
						(e) =>
							e.join !== "left" &&
							e.source.kind === "derived" &&
							emptyArm(e.source.query.body, prover)
					))
			)
		}
	}
}

/**
 * A core's WHERE with each column of an inner-joined derived table that delivers a constant read as that constant, as
 * PostgreSQL pulls the derived table up and folds the conjunct, and as a reader's conjunct pushed into the derived
 * table reads it (`pushedCore`): so `emptyArm` proves an arm empty by the one fold however the constant reaches its
 * WHERE, `w.tag IN (1, 3, 4, 2)` over a derived table delivering `0::smallint` as `tag` among them. A derived table
 * whose query is no plain core (a set operation, a grouping, a LIMIT or OFFSET but a fence) delivers no constant here.
 */
const throughConstants = (c: SelectCore): ReadonlyArray<Expr> => {
	const constants = new Map<string, Map<string, Expr>>()
	for (const e of entriesOf(c.from)) {
		const q = e.source.kind === "derived" && e.join !== "left" ? e.source.query : undefined
		if (
			q?.body.kind !== "core" ||
			q.with.kind !== "none" ||
			q.limit.kind !== "all" ||
			q.offset.kind !== "none" ||
			q.body.groupBy.length > 0 ||
			q.body.having.length > 0
		) {
			continue
		}
		const targets = q.body.targets
		const delivered = new Map<string, Expr>()
		for (const [at, name] of selectColumns(q).entries()) {
			const delivery = targets[at]
			const value = delivery === undefined ? open : foldedConstant(delivery.expr)
			if (delivery !== undefined && value !== open && value !== unfoldable) {
				delivered.set(name, delivery.expr)
			}
		}
		if (delivered.size > 0 && e.source.kind === "derived") {
			constants.set(e.source.alias, delivered)
		}
	}
	return constants.size === 0
		? c.where
		: new Transform({
				...identityHooks,
				expr: (x) =>
					x.kind === "column" && x.table !== undefined
						? (constants.get(x.table)?.get(x.column) ?? x)
						: x
			}).exprs(c.where)
}

/** The arms of a set operation, each its own conditions prove empty to `prover` (`emptyArm`) taking no row. */
const judgedArms = (
	b: Extract<OperandBody, { readonly kind: "setOp" }>,
	prover: Prover
): ReadonlyArray<SetOperand | typeof noRow> => b.arms.map((a) => (emptyArm(a, prover) ? noRow : a))

/**
 * The one arm a UNION or an EXCEPT keeps of its arms (`pushedBody`), deduplicated as the operator deduplicated it: an arm
 * whose rows are a set already as it stands, an operand core under DISTINCT.
 */
const distinctOf = (arm: SetOperand): SetOperand => {
	if (arm.kind !== "core") {
		return isSetQuery(arm)
			? arm
			: defect("an operand query left the one arm of a set operation that deduplicates it")
	}
	if (arm.distinct !== false || arm.rows !== "operand") {
		return arm
	}
	const [t0, ...ts] = arm.targets
	return t0 === undefined
		? defect("a set operation's arm of no target")
		: {
				kind: "core",
				from: arm.from,
				where: arm.where,
				among: arm.among,
				groupBy: arm.groupBy,
				having: arm.having,
				distinct: true,
				targets: [t0, ...ts]
			}
}

/** Whether every element of `xs` is defined, read back as the array of them. */
const isDefinedEach = <A>(xs: ReadonlyArray<A | undefined>): xs is ReadonlyArray<A> =>
	xs.every((x) => x !== undefined)

/**
 * A core with a conjunct of its reader pushed into its WHERE, each column of `alias` it reads the core's target at the
 * place `at` gives: each such target reading no aggregate, window, set-returning or VOLATILE call, in a grouped core
 * one it groups by, under DISTINCT ON one it distinguishes, and in a core that calls a window function one every window
 * partitions by, a conjunct of which keeps each partition whole (check_output_expressions,
 * targetIsInAllPartitionLists): an attachment's take ranked per partition of its input, read at the partition its
 * parent row binds, reads that partition's rows alone. The pushed conjunct reads each column's target in its place, a
 * WHERE conjunct of the core. In a query the binding prints (`folds`), one that reads only constants there is folded
 * (`foldedConstant`), as PostgreSQL folds it: true, it holds of every row and stands as true (`foldedText`), nothing
 * but beside its placeholders; false or NULL, it holds of none and the core is `noRow`, an arm PostgreSQL plans no read
 * of, which the printed query drops, or read empty where it reads a placeholder (`unplanned`); a constant the binding
 * does not fold (`unfoldable`) is pushed into no arm, the conjunct standing above the fence PostgreSQL pushes no qual
 * past, so no arm's fate turns on a value the binding does not hold. A world view's body, which the binding binds under
 * the view's own names, its installation's and a reader's (sql/naming.ts ViewScope), keeps every arm and the conjunct
 * as it stands, each arm minting the names the installed body's did.
 */
const pushedCore = (
	body: SelectCore,
	alias: string,
	c: Expr,
	at: (column: string) => number,
	folds: boolean
): SelectCore | typeof noRow | undefined => {
	const grouped = body.groupBy.length > 0 || aggregatesAll(body)
	const text = exprText
	const groups = new Set(body.groupBy.map(text))
	const distinguished =
		typeof body.distinct === "object" ? new Set(body.distinct.on.map(text)) : undefined
	/** Each window a target's window call reads the level's rows by, whose partitions a pushed conjunct keeps whole. */
	const windows: Array<ReadonlyArray<string>> = []
	for (const t of body.targets) {
		visitLevelExpr(t.expr, (x) => {
			if (x.kind === "call" && x.over !== undefined) {
				windows.push(x.over.partitionBy.map(text))
			}
		})
	}
	const read: Array<string> = []
	eachColumn(c, (table, column) => {
		if (table === alias) {
			read.push(column)
		}
	})
	const columns = new Map<string, Expr>()
	for (const column of read) {
		const t = body.targets[at(column)]
		if (
			t === undefined ||
			opaque(t.expr) ||
			overRowsOf(t.expr) !== undefined ||
			returnsSet(t.expr) ||
			(grouped && !groups.has(text(t.expr))) ||
			(distinguished !== undefined && !distinguished.has(text(t.expr))) ||
			!windows.every((w) => w.includes(text(t.expr)))
		) {
			return undefined
		}
		columns.set(column, t.expr)
	}
	const substituted = columnsRead(c, (x) => (x.table === alias ? columns.get(x.column) : undefined))
	const value = folds ? foldedConstant(substituted) : open
	if (value === unfoldable) {
		return undefined
	}
	if (value === true) {
		return {
			...body,
			where: [...conjunctsOf(body.where), ...foldedText(true, [substituted])]
		}
	}
	const pushed: SelectCore = {
		...body,
		where: distinctConjuncts([...conjunctsOf(body.where), substituted], opaque)
	}
	/**
	 * Whether the pushed conjunct proves the arm empty, which is then read empty here, where the proof is made
	 * (`unplanned`), so no later binding has to prove it again.
	 */
	const proven = value !== open || (folds && emptyArm(pushed, "binding"))
	return proven ? unplanned(pushed) : pushed
}

/**
 * A constant the binding folds (`foldedConstant`), by its value as PostgreSQL holds it: a number of the numeric family
 * by its carrier, an integer's, a numeric's or a float's (scalar/compute/cast.ts FoldedNumber, whose casts and
 * comparisons are PostgreSQL's own); a boolean; a text or a UUID by its spelling (`Spelled`); or SQL's NULL.
 */
type Folded = FoldedNumber | boolean | Spelled | null

/**
 * A text or a UUID by its literal's text, a UUID's in uuid_out's one spelling of it (scalar/values/uuid.ts uuidIn), so
 * two of one kind are equal exactly where their texts are, and ordered as their type orders them (`spelledOrders`).
 */
interface Spelled {
	readonly kind: "text" | "uuid"
	readonly text: string
}

/** A folded constant's number, where it is one of the numeric family (FoldedNumber). */
const numberOf = (v: Exclude<Folded, null>): FoldedNumber | undefined =>
	typeof v === "object" && "carrier" in v ? v : undefined

/** What `foldedConstant` gives an expression whose value a run alone knows, which PostgreSQL folds to no constant. */
const open: unique symbol = Symbol("open")

/**
 * What `foldedConstant` gives a constant PostgreSQL folds and the binding does not: one of a function's, of a domain's,
 * of a form the binding reads no value of. A conjunct that folds so in an arm is pushed into no arm (`pushedCore`), so
 * it stands above the derived table's fence, which PostgreSQL pushes no qual past, and no arm's fate turns on it.
 */
const unfoldable: unique symbol = Symbol("unfoldable")

/** A constant folded, or what is no constant the binding holds (`open`, `unfoldable`). */
type Fold = Folded | typeof open | typeof unfoldable

/**
 * The kinds of expression whose value a run alone knows, which PostgreSQL folds to no constant: a column, a parameter,
 * a PL/pgSQL name, the clock, a sublink, the session's user.
 */
const runKinds: ReadonlySet<Expr["kind"]> = new Set([
	"column",
	"excluded",
	"returning",
	"param",
	"clock",
	"exists",
	"subquery",
	"array",
	"domainValue",
	"user",
	"plVar",
	"plSpecial",
	"field"
])

/** Whether `e` reads a value a run alone knows (`runKinds`), at any depth of its level. */
const readsRun = (e: Expr): boolean => {
	let reads = false
	visitLevelExpr(e, (x) => {
		reads ||= runKinds.has(x.kind)
	})
	return reads
}

/**
 * The value of `e` as PostgreSQL folds an expression of constants (clauses.c eval_const_expressions): `open` where it
 * reads a value a run alone knows (`readsRun`) and holds no constant that decides it, as a conjunction with a false
 * conjunct is false and a disjunction with a true one true whatever else they read; `unfoldable` where PostgreSQL folds
 * it to a constant the binding reads no value of (a call, a cast to a domain, which PostgreSQL sees through only where
 * the domain has no constraint, a form below no case here).
 */
const foldedConstant = (e: Expr): Fold => {
	/** `e` read as a form the binding folds no value of: open where it reads a run's value, else unfoldable. */
	const unread = (): Fold => (readsRun(e) ? open : unfoldable)
	switch (e.kind) {
		case "literal":
			return literalFolded(e.value, e.type)
		case "cast": {
			const v = foldedConstant(e.expr)
			if (v === open || v === unfoldable || v === null) {
				return v
			}
			return e.type.kind === "builtin" && !e.type.array
				? (castFolded(v, e.type) ?? unfoldable)
				: unfoldable
		}
		case "collate":
			return foldedConstant(e.expr)
		case "negate": {
			const v = foldedConstant(e.expr)
			if (v === open || v === unfoldable || v === null) {
				return v
			}
			const n = numberOf(v)
			return n === undefined ? unfoldable : (negated(n) ?? unfoldable)
		}
		case "not": {
			const v = foldedConstant(e.expr)
			return v === open || v === unfoldable || v === null
				? v
				: typeof v === "boolean"
					? !v
					: unfoldable
		}
		case "isTrue": {
			const v = foldedConstant(e.expr)
			return v === open || v === unfoldable ? v : v === true
		}
		case "isNotNull": {
			const v = foldedConstant(e.expr)
			return v === open || v === unfoldable ? v : v !== null
		}
		case "and":
			return connective(e.args.map(foldedConstant), false)
		case "or":
			return connective(e.args.map(foldedConstant), true)
		case "binary": {
			const op = comparisons[e.op]
			return op === undefined
				? unread()
				: comparedFold(foldedConstant(e.left), foldedConstant(e.right), op)
		}
		case "between": {
			const x = foldedConstant(e.expr)
			const within = connective(
				[
					comparedFold(x, foldedConstant(e.low), ">="),
					comparedFold(x, foldedConstant(e.high), "<=")
				],
				false
			)
			return e.not && typeof within === "boolean" ? !within : within
		}
		case "inList": {
			const x = foldedConstant(e.expr)
			const member = connective(
				e.list.map((item) => comparedFold(x, foldedConstant(item), "=")),
				true
			)
			return e.not && typeof member === "boolean" ? !member : member
		}
		case "access":
		case "array":
		case "attribute":
		case "call":
		case "case":
		case "simpleCase":
		case "exhaustiveCase":
		case "clock":
		case "coalesce":
		case "column":
		case "complement":
		case "composite":
		case "domainValue":
		case "equalsAny":
		case "among":
		case "excluded":
		case "exists":
		case "field":
		case "greatest":
		case "imageDiffers":
		case "least":
		case "lowerAscii":
		case "nullif":
		case "param":
		case "plSpecial":
		case "plVar":
		case "regclass":
		case "returning":
		case "rowCompare":
		case "rowJson":
		case "subquery":
		case "subscript":
		case "user":
			return unread()
	}
}

/** A literal's value by the type it is a literal of (`Folded`), unfoldable where the binding reads none of it. */
const literalFolded = (value: LiteralValue, type: TypeRef): Fold => {
	if (type.kind !== "builtin" || type.array) {
		return unfoldable
	}
	switch (value.kind) {
		case "bool":
			return type.name === "boolean" ? value.value : unfoldable
		case "int":
			return castFolded({ carrier: "int8", value: value.value }, type) ?? unfoldable
		case "decimal": {
			const d = Numeric.fromString(value.value)
			return d.ok
				? (castFolded({ carrier: "numeric", value: d.value }, type) ?? unfoldable)
				: unfoldable
		}
		case "float":
			return type.name === "double precision" || type.name === "real"
				? (castFolded({ carrier: "float8", value: value.value }, type) ?? unfoldable)
				: unfoldable
		case "text":
			return type.name === "text"
				? { kind: "text", text: value.value }
				: type.name === "uuid"
					? (castFolded({ kind: "text", text: value.value }, type) ?? unfoldable)
					: unfoldable
		case "floatSpecial":
		case "bits":
			return unfoldable
	}
}

/** The carrier of each builtin type of the numeric family but numeric, whose typmod its cast coerces to (foldTargetOf). */
const foldCarriers: ReadonlyMap<string, FoldTarget> = new Map([
	["smallint", { carrier: "int2" }],
	["integer", { carrier: "int4" }],
	["bigint", { carrier: "int8" }],
	["real", { carrier: "float4" }],
	["double precision", { carrier: "float8" }]
])

/**
 * The carrier a builtin type of the numeric family folds to (scalar/compute/cast.ts FoldTarget), a numeric's with its
 * typmod; none for a type of no such carrier.
 */
const foldTargetOf = (
	type: Extract<TypeRef, { readonly kind: "builtin" }>
): FoldTarget | undefined =>
	type.name === "numeric"
		? {
				carrier: "numeric",
				typmod: "precision" in type ? { precision: type.precision, scale: type.scale } : undefined
			}
		: foldCarriers.get(type.name)

/**
 * The constant `v` cast to the builtin `type` as PostgreSQL's cast computes it at planning: a number of the numeric
 * family by the cast scalar/compute/cast.ts foldCast states, a boolean to a boolean, a text to a text, and a text or a
 * UUID to a UUID by uuid_in (scalar/values/uuid.ts uuidIn); none where the cast fails, as PostgreSQL's fails at
 * planning, or is one the binding does not compute.
 */
const castFolded = (v: Exclude<Folded, null>, type: TypeRef): Exclude<Folded, null> | undefined => {
	if (type.kind !== "builtin" || type.array) {
		return undefined
	}
	const carrier = foldTargetOf(type)
	if (carrier !== undefined) {
		const n = numberOf(v)
		const cast = n === undefined ? undefined : foldCast(n, carrier)
		return cast?.ok === true ? cast.value : undefined
	}
	if (type.name === "boolean") {
		return typeof v === "boolean" ? v : undefined
	}
	if (typeof v !== "object" || !("kind" in v)) {
		return undefined
	}
	if (type.name === "text") {
		return v.kind === "text" ? v : undefined
	}
	if (type.name === "uuid") {
		const uuid = uuidIn(v.text)
		return uuid.ok ? { kind: "uuid", text: uuid.value } : undefined
	}
	return undefined
}

/**
 * A number negated as its carrier's unary minus computes it: an integer held to its carrier's range (int2um and its
 * kin raise 22003 past it), a numeric by numeric_uminus, a float exactly; none where PostgreSQL raises.
 */
const negated = (n: FoldedNumber): FoldedNumber | undefined => {
	switch (n.carrier) {
		case "int2":
		case "int4":
		case "int8": {
			const cast = foldCast({ carrier: n.carrier, value: -n.value }, { carrier: n.carrier })
			return cast.ok ? cast.value : undefined
		}
		case "numeric": {
			const d = neg(n.value)
			return d.ok ? { carrier: "numeric", value: d.value } : undefined
		}
		case "float4":
		case "float8":
			return { carrier: n.carrier, value: -n.value }
	}
}

/** A comparison of the order two values stand in, which the binding folds of constants (`comparisons`). */
type Comparison = "=" | "<>" | "<" | "<=" | ">" | ">="

/** The comparisons the binding folds, each by the order it holds between its operands. */
const comparisons: Partial<Record<BinaryOperator, Comparison>> = {
	"=": "=",
	"<>": "<>",
	"<": "<",
	"<=": "<=",
	">": ">",
	">=": ">="
}

/**
 * The comparison `op` of two folds: open where either reads a run's value, which no constant then decides; unfoldable
 * where either is a constant the binding does not fold; NULL where either is; else the comparison's truth
 * (`constantsCompare`), unfoldable where the binding compares no such pair.
 */
const comparedFold = (l: Fold, r: Fold, op: Comparison): Fold =>
	l === open || r === open
		? open
		: l === unfoldable || r === unfoldable
			? unfoldable
			: l === null || r === null
				? null
				: (constantsCompare(l, r, op) ?? unfoldable)

/**
 * Whether two constants stand in the comparison `op`, as PostgreSQL's operator for their types compares them: two
 * numbers of the numeric family by scalar/compute/cast.ts foldCompare; booleans by false before true; texts and UUIDs of
 * one kind by their type's order (`spelledOrders`); undefined for any other pair.
 */
const constantsCompare = (
	l: Exclude<Folded, null>,
	r: Exclude<Folded, null>,
	op: Comparison
): boolean | undefined => {
	const order = constantsOrder(l, r)
	if (order === undefined) {
		return undefined
	}
	switch (op) {
		case "=":
			return order === 0
		case "<>":
			return order !== 0
		case "<":
			return order < 0
		case "<=":
			return order <= 0
		case ">":
			return order > 0
		case ">=":
			return order >= 0
	}
}

/**
 * The order of two spelled constants of one kind (Spelled), their type's, as scalar/values/identity.ts compareValues
 * holds it of their carrier: a text's its code points', the order of pg_c_utf8, every grizzle column's and expression's
 * collation, and of C.UTF-8, the database's default a literal compares under (sql/ast.ts Collation, sql/uncast.ts); a
 * UUID's its sixteen bytes', uuid_cmp's memcmp, which its one spelling, lowercase hex digits at fixed hyphens, orders
 * alike.
 */
const spelledOrders: { readonly [K in Spelled["kind"]]: (a: string, b: string) => -1 | 0 | 1 } = {
	text: (a, b) => compareValues({ carrier: "text" }, a, b),
	uuid: (a, b) => compareValues({ carrier: "uuid" }, a, b)
}

/**
 * How `l` stands against `r` (`constantsCompare`): −1, 0 or 1 where their type orders them, a spelled constant's by its
 * kind's order (`spelledOrders`); undefined for a pair of no common type, or two numbers PostgreSQL's comparison of
 * raises on.
 */
const constantsOrder = (l: Exclude<Folded, null>, r: Exclude<Folded, null>): number | undefined => {
	if (typeof l === "boolean" || typeof r === "boolean") {
		return typeof l === "boolean" && typeof r === "boolean" ? Number(l) - Number(r) : undefined
	}
	const ln = numberOf(l)
	const rn = numberOf(r)
	if (ln !== undefined || rn !== undefined) {
		const order = ln === undefined || rn === undefined ? undefined : foldCompare(ln, rn)
		return order?.ok === true ? order.value : undefined
	}
	return "kind" in l && "kind" in r && l.kind === r.kind
		? spelledOrders[l.kind](l.text, r.text)
		: undefined
}

/**
 * A conjunction's (`decider` false) or a disjunction's (`decider` true) value over its operands' (`foldedConstant`):
 * the decider where one operand is it; else unfoldable where one is, which may fold to the decider; else open where
 * one is; else NULL where one is; else the other value.
 */
const connective = (values: ReadonlyArray<Fold>, decider: boolean): Fold =>
	values.includes(decider)
		? decider
		: values.includes(unfoldable)
			? unfoldable
			: values.includes(open)
				? open
				: values.includes(null)
					? null
					: !decider

/**
 * The binding of the statements of one scope (see the header). Local mutable state owned by one binding: the plan's
 * levels in the order the walk meets them; the columns each written alias is read at; the scope, the catalog and how
 * its reads are bound (BoundReads); and whether the statement reads what it reads whole, once (`#whole`).
 */
/**
 * How a renamer binds each sublink it meets (Renamer): an EXISTS, a scalar sub-query and an ARRAY(...)'s query; and how
 * it records each column reference it reads at a relation's new alias (`renamed`), the reference as written and as
 * read, so what is known of the written column is known of the bound one (Binder `#boundTypes`).
 */
interface SublinkBinding {
	readonly renamed: (written: ColumnExpr, bound: ColumnExpr) => void
	readonly existing: (q: OperandSelect) => OperandSelect
	readonly sublink: (q: OperandSelect) => OperandSelect
	readonly array: (q: OperandSelect) => Select
}

/** A bound column reference's key among the types the renamer recorded (Binder `#boundTypes`): its alias and column. */
const boundKey = (e: ColumnExpr): string => `${e.table ?? ""}.${e.column}`

/**
 * The renamer under one env of a binding (Binder `renamer`): each column reference read at its relation's new alias,
 * each sublink's query bound by `binding` in place of a walk of it, and each membership (Expr `among`) lowered to the
 * `= ANY` of its rows' array it prints as (sql/build.ts amongCondition), the rows bound as an array's, so a bound
 * statement holds none. One class, so every renamer shares its shape, where
 * each was a class of its own, made at each call, whose every field's store met a shape no other renamer had.
 */
class Renamer extends Transform {
	readonly #env: Env
	readonly #binding: SublinkBinding

	constructor(env: Env, binding: SublinkBinding) {
		super(identityHooks)
		this.#env = env
		this.#binding = binding
	}

	override readonly expr = (x: Expr): Expr => {
		if (x.kind === "column") {
			const declared = x.table === undefined ? undefined : this.#env.relations.get(x.table)
			if (declared === undefined) {
				return x
			}
			const bound = {
				...x,
				table: declared.alias,
				column: deliveredName(declared.columns, x.column)
			}
			this.#binding.renamed(x, bound)
			return bound
		}
		if (x.kind === "access") {
			return defect(
				"an index order stated where no level's LIMIT holds it (sql/ast.ts AccessTag), which the binding reads there alone"
			)
		}
		if (x.kind === "exists") {
			return { ...x, query: rewrittenInside(x.query, (q) => this.#binding.existing(q)) }
		}
		if (x.kind === "subquery") {
			return { ...x, query: rewrittenInside(x.query, (q) => this.#binding.sublink(q)) }
		}
		if (x.kind === "array") {
			return { ...x, query: rewrittenInside(x.query, (q) => this.#binding.array(q)) }
		}
		if (x.kind === "among") {
			const among = x.among
			const [column] = among.columns
			return {
				kind: "equalsAny",
				expr: this.expr(column.expr),
				array: {
					kind: "array",
					query: rewrittenInside(amongRowsInside(among), (q) => this.#binding.array(q))
				},
				schema: column.schema
			}
		}
		return this.exprChildren(x)
	}
}

/**
 * The parallelism PostgreSQL plans a query of `with` in (sql/plan.ts Parallelism): serial where its WITH holds a
 * data-modifying statement (planner.c standard_planner, `hasModifyingCTE`), which PostgreSQL takes at a query's top
 * level alone (parse_cte.c), else parallel.
 */
const queryParallelism = (query: { readonly with: With }): Parallelism =>
	ctesOfWith(query.with).some((cte) => cte.query.kind !== "select") ? "serial" : "parallel"
class Binder {
	readonly #scope: Scope

	/**
	 * Who places a reader's conjuncts in this scope's text, and so proves an arm empty by them (Prover): PostgreSQL alone
	 * in a world view's body (ViewScope), whose text no reader changes; the binding elsewhere, which writes its text.
	 */
	get #prover(): Prover {
		return this.#scope instanceof ViewScope ? "postgres" : "binding"
	}

	/** The fence each level this scope stands apart takes (`fenceBy`), by who places its reader's conjuncts. */
	get #fence(): Fence {
		return fenceBy[this.#prover]
	}
	readonly #catalog: ReadCatalog
	readonly #reads: BinderReads
	readonly #levels: Array<PlanLevel<AccessIndexRequest>> = []
	/**
	 * What each entry bound so far reads (`rowsOf`), by its alias, which decides how a derived table after it is read
	 * (`derivedEntry`).
	 */
	readonly #rows = new Map<Alias, EntryRows>()
	/**
	 * What each stored read bound so far reads by its own conditions alone (`tableEntry`: its own access, `shaping`, or
	 * its probe's own key), never a world view reader's restrictions, which change how a read is reached and never the
	 * levels its body makes (Binder `#world`): the rows a derived table after it is judged by (`#rows`).
	 */
	readonly #ownRows = new Map<Alias, EntryRows>()
	/**
	 * The rows of a relation parameter bound so far (`parameterRows`), the call's list, by their aliases: what a per-key
	 * test's equalities at the call's values read (`#walkedKey`).
	 */
	readonly #listRows = new Set<Alias>()
	/**
	 * The reads a level reads in no order of its own (`unorderedLevel`), each its one entry: read as a walk of its index's
	 * range where a few-valued key leads its seek (Binder `tableEntry`, `fewKeyWalkOrder`).
	 */
	readonly #unordered = new Map<Alias, UnorderedLevel>()
	/**
	 * The cores whose own level orders their rows (an ORDER BY of their query's), each read in that order where an index
	 * holds it, never walked in another (`unorderedLevel`).
	 */
	readonly #ordered = new WeakSet<SelectCore>()
	/**
	 * The type each bound column reference is typed at as written, by its new alias and column (`boundKey`), recorded as
	 * the renamer reads it (SublinkBinding `renamed`): the statement's typing names its written aliases, and a level's
	 * plan reads its clauses at the new ones (`#boundHashes`).
	 */
	readonly #boundTypes = new Map<string, TypeRef>()
	#needs: Needs = { named: new Map(), read: new Map() }
	/**
	 * The parallelism of the planning the binding is in (sql/plan.ts Parallelism): each query PostgreSQL plans on its own
	 * sets it (`statement`, `selectOf`, `#planned`), and every level it binds carries it.
	 */
	#parallelism: Parallelism = "parallel"
	#whole = false
	/** Whether an asked binding (BinderReads `asked`) left a PL/pgSQL block of whole reads unbound. */
	#leftWhole = false
	/**
	 * The reads so far of each world view whose body holds levels of its own, by the view's name, and the instances past
	 * each view's first they read through (`#world`), which the plan states (ReadPlan `instances`).
	 */
	readonly #worldReads = new Map<NameKey, number>()
	/**
	 * The restrictions a reader of a world view puts on the body's table reads (`restrictionsPast`), by the read: each
	 * lets that read's access path take what it fixes, and nothing else of the binding reads it (Binder `#world`).
	 */
	#restrictions: ReadonlyMap<FromSource, ReadonlyArray<Expr>> = new Map()
	/**
	 * The statement bound compared bare (sql/uncast.ts): its hooks, which a conjunct the binding itself writes of a column
	 * read through a target is compared by, each level's condition after it reads each fixed column as its value
	 * (`#fixedLevel`) and after its reader's conjuncts are moved beneath a fence into it (`pushedInto`), the identity for
	 * a world view's body, which the binding reads as its installation states it and never rewrites; and the types of its
	 * columns, which judge the values a level fixes its columns at (`fixesAt`).
	 */
	readonly #uncast: Uncast
	readonly #instances: Array<ObjectName> = []
	/**
	 * The bodies of the recursive CTEs the walk is in, each the UNION of its recursion, which PostgreSQL plans as a
	 * recursion, never an append relation (prepjointree.c flatten_simple_union_all).
	 */
	readonly #recursions = new Set<OperandBody>()
	/**
	 * The names each bound alias delivers its columns under where they are not the written ones (Declared `columns`):
	 * a stored read the binding made the derived table of its seeks (`tableEntry`).
	 */
	readonly #delivered = new Map<Alias, Delivered>()
	/**
	 * The new name of each CTE the statement computes once, so every read of it reads the same rows: every CTE of a WITH
	 * (`with`) but a NOT MATERIALIZED one, which PostgreSQL may inline at each read, each then its own evaluation (a LIMIT
	 * with no ORDER BY may take other rows at each), and a recursive one that reads itself, whose reads in its own step
	 * are its working table's rows alone (Declared `cte`, `impliedMembership`).
	 */
	readonly #once = new Set<Alias>()
	/**
	 * The new name of each NOT MATERIALIZED CTE, which PostgreSQL may inline at each read, so a read of it is a subquery's
	 * rows, never a CTE Scan's (`#cteScanned`); every other CTE a statement prints PostgreSQL scans as one, the CTEs it would
	 * inline printed in place (sql/print-once.ts).
	 */
	readonly #inlinable = new Set<Alias>()
	/**
	 * Every missed index the binding met (`#keyedWhole`), each its defect's text, in the order met: the binding goes on
	 * past each to the next, so its one defect names every missed index of the statement (`settle`), where it named the
	 * first.
	 */
	readonly #missed = new Set<string>()
	/** The rows read after each stored table of a level, by its written alias (`#drivenOrder`, `tableEntry`). */
	readonly #rowsAfter = new Map<string, ReadonlySet<string>>()
	/** How the statement takes the seek of a call's pattern (SeekMint), which licenses a read through its trigrams. */
	readonly #seeks: SeekMint

	constructor(
		scope: Scope,
		catalog: ReadCatalog,
		reads: BinderReads,
		uncast: Uncast,
		seeks: SeekMint
	) {
		this.#scope = scope
		this.#catalog = catalog
		this.#reads = reads
		this.#uncast = uncast
		this.#seeks = seeks
	}

	/**
	 * Each call pattern a conjunct of `conjuncts` gates the read by, by its placeholder's number: the pattern's seek
	 * (SeekMint), true where its admission found the pattern Seekable, so the read is the arm of its seek split that reads
	 * the pattern's matches through their trigrams (`#seekSplit`), `seekable`; or its negation, the arm that reads them
	 * as it reads any filter, `unseekable`.
	 */
	#gatesIn(conjuncts: ReadonlyArray<Expr>): ReadonlyMap<number, "seekable" | "unseekable"> {
		const sides = new Map<number, "seekable" | "unseekable">()
		if (this.#seeks.kind === "fixed") {
			return sides
		}
		const gated = this.#seeks.gated
		for (const c of conjuncts) {
			const [gate, side] =
				c.kind === "not" ? ([c.expr, "unseekable"] as const) : ([c, "seekable"] as const)
			const pattern = gate.kind === "param" ? gated.get(gate.slot.number) : undefined
			if (pattern !== undefined) {
				sides.set(pattern, side)
			}
		}
		return sides
	}

	/** The conjuncts of `conjuncts` that gate a read by a call pattern's seek (`#gatesIn`), the seek or its negation. */
	#gateConjuncts(conjuncts: ReadonlyArray<Expr>): ReadonlyArray<Expr> {
		return conjuncts.filter((c) => this.#gatesIn([c]).size > 0)
	}

	/** The call patterns `conjuncts` gate Seekable (`#gatesIn`), whose matches a read may read through their trigrams. */
	#licensedIn(conjuncts: ReadonlyArray<Expr>): ReadonlySet<number> {
		return new Set(
			[...this.#gatesIn(conjuncts)].flatMap(([pattern, side]) =>
				side === "seekable" ? [pattern] : []
			)
		)
	}

	/**
	 * Whether a read at the values it fixes reaches its rows through the index `request` asks: a keyed binding's, every
	 * request of it one index planning lands (physical/indexes/engine.ts planIndexes), but where the statement reads what
	 * it reads whole, once (`#whole`), a stored table's fill or a data step's re-check (physical/ddl/recheck.ts), for
	 * which no index stands alone: that read asks none, and its routine is bound once the installation's indexes stand
	 * (bindWholeRoutine), its read sought where one of them serves it; a whole binding's where an index serves it
	 * (BoundReads `whole`).
	 */
	#serves(request: AccessIndexRequest): boolean {
		return this.#reads.kind === "whole" ? this.#reads.serves(request) : !this.#whole
	}

	/**
	 * Whether the binding's requests are planned an index each (`#serves`): a keyed binding's, but where the statement
	 * reads what it reads whole, once (`#whole`). Its reads alone ask a partial index of their row's conjuncts
	 * (requests.ts AccessIndexRequest `predicate`); a whole binding's are served by the indexes that stand, every row in
	 * each.
	 */
	#planning(): boolean {
		return this.#reads.kind !== "whole" && !this.#whole
	}

	/**
	 * A keyed binding's whole read of the stored table `table`, written `alias`, in a write's target or an item of a
	 * level: an internal compiler error, kept to the binding's end (`#missed`, `settle`), where one of `conjuncts` equates its columns with a value its level drives
	 * (`driving`, of the value's qualifiers) that no binding states (`undecomposedEquality`), since that read asks no
	 * index, so index planning never refuses the index it lacks, and its advice holds PostgreSQL to a sequential scan
	 * at each row that drives it: a keyed read without an index covering its bound columns is an internal compiler error
	 * (the missed-index law, physical/indexes/coverage.ts), and an equality the binding cannot read is one. A whole
	 * binding's reads (`#whole`) are whole by design, joined by hash, and a read no conjunct relates to a driving value is
	 * whole by its level's own statement.
	 */
	#keyedWhole(
		table: BindTable,
		conjuncts: ReadonlyArray<Expr>,
		alias: string,
		driving: (qualifier: string) => boolean
	): void {
		if (this.#whole) {
			return
		}
		const missed = undecomposedEquality(conjuncts, alias, table, (value) =>
			[...freeQualifiersOf(value)].every(driving)
		)
		if (missed !== undefined) {
			this.#missed.add(
				`a keyed read of ${table.relation} as ${alias} read whole beside ${printExpr(missed)}, an equality of its columns with a value its level drives that no binding reads, which asks no index of the read: a missed index`
			)
		}
	}

	/**
	 * The binding's end: an internal compiler error naming every missed index it met (`#missed`), each a keyed read
	 * without an index covering its bound columns (the missed-index law, physical/indexes/coverage.ts); nothing where it
	 * met none.
	 */
	settle(): void {
		if (this.#missed.size > 0) {
			defect([...this.#missed].join("; and "))
		}
	}

	/**
	 * A read of `table` through one index by `access`, as its binding reaches it: its search served (`searchOf`,
	 * `#serves`), else whole, its conjuncts its filters.
	 */
	#reached(table: BindTable, access: OneAccess): OneAccess {
		return access.kind === "whole" ||
			searchesOf(table, access).every((search) => this.#serves(search.index))
			? access
			: { kind: "whole" }
	}

	/**
	 * The plan of what the binding bound: its levels, in order, and the world view instances past their first they read
	 * (`#world`). PostgreSQL names no two levels of a statement alike (planner.c choose_plan_name numbers a level whose
	 * name another holds, `_1` on, which no target of the advice names), so a level named twice is an internal compiler
	 * error naming it (Law 3).
	 */
	plan(): ReadPlan<AccessIndexRequest> {
		this.settle()
		return this.#unsettled()
	}

	/** The plan of what the binding bound (`plan`), the missed indexes it met left to the binding that holds it. */
	#unsettled(): ReadPlan<AccessIndexRequest> {
		const named = new Set<Alias>()
		for (const level of this.#levels) {
			if (level.name.kind === "named") {
				if (named.has(level.name.name)) {
					defect(
						`a plan that names the level ${level.name.name} twice, whose second PostgreSQL names apart from every target the advice names (Law 3)`
					)
				}
				named.add(level.name.name)
			}
		}
		return { levels: [...this.#levels], instances: [...this.#instances] }
	}

	/** Whether an asked binding left a block of whole reads unbound (`#leftWhole`). */
	leftWhole(): boolean {
		return this.#leftWhole
	}

	/** The statement bound (see the header), its columns' needs read off it first; a whole one's reads joined by hash. */
	statement(s: SqlStatement): SqlStatement {
		this.#needs = neededColumns(s)
		this.#whole = this.#reads.kind === "whole"
		this.#parallelism = s.kind === "select" ? queryParallelism(s) : "serial"
		const top: PlanName = { kind: "top" }
		if (s.kind === "select") {
			return this.setQuery(s, topEnv, top)
		}
		if (s.kind === "insert") {
			return this.insert(s, topEnv, top)
		}
		if (s.kind === "update") {
			return this.update(s, topEnv, top)
		}
		if (s.kind === "delete") {
			return this.delete(s, topEnv, top)
		}
		if (s.kind === "merge") {
			return this.merge(s, topEnv, top)
		}
		if (s.kind === "fillStored") {
			this.#whole = true
			return { ...s, query: this.setQuery(s.query, topEnv, top) }
		}
		return s.kind === "createFunction" ? this.routine(s) : s
	}

	/** Whether PostgreSQL reads the CTE named `name` by a CTE Scan or a WorkTable Scan, of no partial path (`#inlinable`). */
	#cteScanned(name: Alias): boolean {
		return !this.#inlinable.has(name)
	}

	#alias(written: string): Alias {
		return this.#scope.alias(internal(`bound ${written}`))
	}

	/**
	 * `env` with the relation written `written` bound under `alias`, delivering its columns as `#delivered` names them,
	 * its rows `reads` (`#onceRead`).
	 */
	#declared(
		env: Env,
		written: string,
		alias: Alias,
		depth: number,
		place: number,
		reads: Reads
	): Env {
		const columns = this.#delivered.get(alias) ?? writtenNames
		return {
			...env,
			relations: new Map([...env.relations, [written, { alias, depth, place, columns, reads }]])
		}
	}

	/**
	 * What the rows of the item `source` are, `env` seeing it (Declared `reads`): the new name of the CTE it reads where
	 * its statement computes it once (`#once`), so every row the item delivers is a row of what each read of it reads.
	 */
	#onceRead(source: FromSource, env: Env): Reads {
		const cte = source.kind === "cte" ? env.ctes.get(source.name) : undefined
		return cte !== undefined && this.#once.has(cte) ? { kind: "onceCte", cte } : otherReads
	}

	/**
	 * How a bound entry joins the entries before it (Step), each conjunct of its ON `ons` read under `self`, the env its
	 * own alias is bound in: crosswise for an item or a cross join.
	 */
	#stepOf(entry: Entry, ons: ReadonlyArray<Expr>, self: Env): Step {
		return entry.join === "on" || entry.join === "left"
			? { join: entry.join, on: allOf(ons.map((c) => this.expr(c, self))) }
			: { join: "cross" }
	}

	/** Every column the statement names of the written alias `alias` (Needs `named`), in name order. */
	#needed(alias: string): ReadonlyArray<string> {
		return [...(this.#needs.named.get(alias) ?? [])].toSorted()
	}

	/** Every column PostgreSQL reads of the written alias `alias` (Needs `read`), in name order. */
	#read(alias: string): ReadonlyArray<string> {
		return [...(this.#needs.read.get(alias) ?? [])].toSorted()
	}

	/** The stored table the name `name` a FROM source reads; none for a world view, a session's or the catalog's
	 * relation. */
	#stored(name: ObjectName): BindTable | undefined {
		return this.#catalog.table(nameKey(name))
	}

	/**
	 * The order a level's `conjuncts` hold over its terms (`orderingOf`), its items `entries`, each column of a stored
	 * table among them typed by the type its table declares it by (ColumnPgTypes `own`).
	 */
	#ordering(conjuncts: ReadonlyArray<Expr>, entries: ReadonlyArray<Entry>): Ordering {
		const tables = new Map(
			entries.flatMap((e) => {
				const stored = e.source.kind === "table" ? this.#stored(e.source.table) : undefined
				return stored === undefined ? [] : [[e.source.alias, stored] as const]
			})
		)
		return orderingOf(conjuncts, writtenAliases(entries), ({ table, column }) => {
			const stored = tables.get(table)
			return stored === undefined ? undefined : columnTypes(stored, column)?.own
		})
	}

	/**
	 * A level's entries in the order its reads are bound, so a stored table a cross product keys is driven by what keys
	 * it wherever the FROM states it: each stored table of an item or a cross join that its level's equalities `where`
	 * bind at no key of it from the entries before it, a value of an enclosing level `here` or the level's fixed ones
	 * (`fixedIn`), but at a key from the entries up to a later one, moved to just after the first such entry, so it is a
	 * probe of that entry's row (`tableEntry`, a binding `driven` by an earlier item), never a whole read a nested loop
	 * filters, its table read once for each row of the entry: `EXISTS (SELECT FROM t AS r1, unnest(<delta>) AS r2 WHERE
	 * r1.k = r2.k)`, a row probe's check that the row it judges still stands (physical/ddl/rules.ts `standing`), reads t
	 * at its key once for each delta row, where as written it read t whole. A cross product of inner joins is the same
	 * set in any order, so the move changes no result; it moves a table past items and cross joins alone, none of which
	 * reads the table (a lateral source's), so every entry reads only entries before it still and every ON keeps its
	 * operands, and none a stored table or a derived table a conjunct of the level joins to it, which the binding drives
	 * by it as it stands (a probe, or a derived table read per row at its stored read's key, `derivedEntry`), so no two
	 * drivable entries trade places and each moves once: it moves past rows no earlier item binds, a function's, arrays',
	 * a CTE's or VALUES. The level's first entry stays first where its ORDER BY states the order of its read
	 * (OrderIntent), and a
	 * level read whole (`#whole`) joins by hash, no read driven, so it keeps its FROM's order. One rule of the binding, so
	 * no generator's FROM order can make a keyed read a whole one. First of all, the level's closest read leads: at each
	 * position, the later stored table of the run of items and cross joins from it whose reach (`reachOf`, its declared
	 * keys and columns alone) from the entries before the position, the level's fixed values and the run's free rows
	 * (`freeRows`) that bind it at a value of theirs alone is above the stored table there moves to it, those rows just
	 * before it, so every binding its reach counted stands before it: the closest of them, the first among equals; so a
	 * table a literal or a value binds only at a roster's code (`few`) never drives a table those values bind at a column
	 * of many values or at a key, which it would then probe at each of its rows: Timeback's LiveEntry at its kind `"test"`
	 * read whole before MetadataFacet at the call's (facet, value). Ties keep the FROM's order, and each position is moved
	 * to once, by a table of strictly closer reach. Then a relation parameter's rows (`parameterRows`),
	 * which read no entry of the level, move to just before the first stored table they bind by equality at a column of
	 * many values, so the table is a probe of each row at those columns (`tableEntry`, `probeEntry`), its index requested
	 * there as a parameter's equality requests it, never a whole read the rows hash-join or a nested loop filters by them;
	 * rows binding only columns of few values (a roster's code, a boolean) leave the table as it stands, a probe there a
	 * value's share for each row. After it, the rows each stored table is still read before are recorded (`#rowsAfter`),
	 * which its read judges: one its access reads whole beside an equality of a column of many values with such rows is a
	 * missed index.
	 */
	#drivenOrder(
		entries: ReadonlyArray<Entry>,
		where: ReadonlyArray<Expr>,
		here: Env,
		order: OrderIntent | undefined
	): ReadonlyArray<Entry> {
		if (this.#whole) {
			return entries
		}
		const out = [...entries]
		const enclosing = enclosingIn(here)
		const crosswise = (e: Entry): boolean => e.join === "item" || e.join === "cross"
		const tableOf = (e: Entry) =>
			e.source.kind === "table" && crosswise(e) ? this.#stored(e.source.table) : undefined
		/** The columns of `written`'s `table` the level's equalities bind from values reading only `from`'s aliases. */
		const boundFrom = (
			table: BindTable,
			written: string,
			from: (alias: string) => boolean
		): ReadonlySet<string> =>
			new Set(
				btreeBindings(where, written, table)
					.filter((b) => b.op === "=" && fixedBy((a) => from(a) || enclosing(a))(b.value))
					.map((b) => b.column)
			)
		/** Whether an entry is rows no stored table holds that read no entry of the level (`parameterRows`): free to lead. */
		const freeRows = (e: Entry): boolean => {
			const levelAliases = new Set(out.flatMap((o) => writtenOf(o.source) ?? []))
			return (
				crosswise(e) &&
				parameterRows(e.source) &&
				![...namedBy((t) => t.source(e.source)).keys()].some((a) => levelAliases.has(a))
			)
		}
		for (let at = order === undefined ? 0 : 1; at < out.length; at += 1) {
			const entry = defined(out[at], "an entry of its level")
			const table = tableOf(entry)
			if (table === undefined || entry.source.kind !== "table") {
				continue
			}
			/** The aliases of the entries before `at`. */
			const beforeAt = (a: string): boolean =>
				out.some((e, p) => p < at && writtenOf(e.source) === a)
			/** The end of the run of items and cross joins from `at`: no entry moves past a join of its own. */
			const run = out.findIndex((e, p) => p > at && !crosswise(e))
			const end = run < 0 ? out.length : run
			/**
			 * What a stored table reaches bound from the entries before `at`, the level's fixed values and each free rows'
			 * entry of the run (`freeRows`) that binds a column of it at a value read of those rows alone, beside them; and
			 * the positions of those rows, which lead with it.
			 */
			const lead = (
				t: BindTable,
				w: string
			): { readonly reach: Reach; readonly rows: ReadonlyArray<number> } => {
				const fixed = boundFrom(t, w, beforeAt)
				const byRows = out.slice(at + 1, end).flatMap((e, i) => {
					const r = writtenOf(e.source)
					const gained =
						r === undefined || !freeRows(e)
							? []
							: [...boundFrom(t, w, (a) => beforeAt(a) || a === r)].filter((c) => !fixed.has(c))
					return isNonEmpty(gained) ? [{ at: at + 1 + i, gained }] : []
				})
				return {
					reach: reachOf(t, [...fixed, ...byRows.flatMap((b) => b.gained)]),
					rows: byRows.map((b) => b.at)
				}
			}
			let best = { at, ...lead(table, entry.source.alias) }
			for (let past = at + 1; past < end; past += 1) {
				const next = defined(out[past], "an entry of its level")
				const nextTable = tableOf(next)
				if (nextTable !== undefined && next.source.kind === "table") {
					const led = lead(nextTable, next.source.alias)
					if (reachAbove(led.reach, best.reach)) {
						best = { at: past, ...led }
					}
				}
			}
			if (best.at > at) {
				const moved = [
					...best.rows.filter((p) => p < best.at),
					best.at,
					...best.rows.filter((p) => p > best.at)
				]
				const leading = moved.map((p) => defined(out[p], "an entry that leads its level"))
				for (const p of moved.toSorted((x, y) => y - x)) {
					out.splice(p, 1)
				}
				for (const [i, e] of leading.entries()) {
					out.splice(at + i, 0, e)
				}
			}
		}
		for (let at = order === undefined ? 0 : 1; at < out.length; at += 1) {
			const entry = defined(out[at], "an entry of its level")
			const table = tableOf(entry)
			if (table === undefined || entry.source.kind !== "table") {
				continue
			}
			const written = entry.source.alias
			const levelAliases = new Set(out.flatMap((e) => writtenOf(e.source) ?? []))
			const driver = out.findIndex((next, past) => {
				const nextWritten = writtenOf(next.source)
				if (
					past <= at ||
					!crosswise(next) ||
					nextWritten === undefined ||
					!parameterRows(next.source) ||
					[...namedBy((t) => t.source(next.source)).keys()].some((a) => levelAliases.has(a))
				) {
					return false
				}
				return btreeBindings(where, written, table).some(
					(b) =>
						b.op === "=" &&
						btreeColumn(table, b.column)?.holds === "many" &&
						fixedBy((a) => a === nextWritten || enclosing(a))(b.value) &&
						freeQualifiersOf(b.value).has(nextWritten)
				)
			})
			if (driver > at) {
				const [rows] = out.splice(driver, 1)
				out.splice(at, 0, defined(rows, "the rows that drive a stored table"))
				at += 1
			}
		}
		for (let at = order === undefined ? 0 : 1; at < out.length; at += 1) {
			const entry = defined(out[at], "an entry of its level")
			const table = tableOf(entry)
			if (table === undefined || entry.source.kind !== "table") {
				continue
			}
			const written = entry.source.alias
			/** The aliases of the entries before `upTo`, this one's apart. */
			const before =
				(upTo: number) =>
				(a: string): boolean =>
					out.some((e, p) => p < upTo && p !== at && writtenOf(e.source) === a)
			if (holdsKey(table, boundFrom(table, written, before(at)))) {
				continue
			}
			for (let past = at + 1; past < out.length; past += 1) {
				const next = defined(out[past], "an entry of its level")
				const nextWritten = writtenOf(next.source)
				if (
					!crosswise(next) ||
					namedBy((t) => t.source(next.source)).has(written) ||
					((next.source.kind === "table" || next.source.kind === "derived") &&
						nextWritten !== undefined &&
						where.some((c) => {
							const read = freeQualifiersOf(c)
							return read.has(written) && read.has(nextWritten)
						}))
				) {
					break
				}
				if (holdsKey(table, boundFrom(table, written, before(past + 1)))) {
					out.splice(at, 1)
					out.splice(past, 0, entry)
					at -= 1
					break
				}
			}
		}
		for (const [at, entry] of out.entries()) {
			if (tableOf(entry) !== undefined && entry.source.kind === "table") {
				this.#rowsAfter.set(
					entry.source.alias,
					new Set(
						out.slice(at + 1).flatMap((e) => {
							const w = writtenOf(e.source)
							return w !== undefined && parameterRows(e.source) && crosswise(e) ? [w] : []
						})
					)
				)
			}
		}
		return out
	}

	/**
	 * The renamer under each env the binding met (`renamer`), made at its first expression: every expression of a level
	 * is renamed by its level's one, where each made a Transform of its own, a class and twenty-odd closures an expression.
	 */
	readonly #renamers = new WeakMap<Env, Transform>()

	/** A transform under `env`: each column reference read at its relation's new alias, each sublink bound (`#renamers`). */
	renamer(env: Env): Transform {
		return this.#renamers.getOrInsertComputed(env, (under) => this.#renamerUnder(under))
	}

	/** The renamer under `env` (`renamer`). */
	#renamerUnder(env: Env): Transform {
		const sublink = (q: OperandSelect) => this.sublink(q, env)
		/**
		 * An EXISTS no anti join of its level reads (`#anti`), read through one item of the scope's wherever PostgreSQL
		 * would make it a join (`#joinedBy`), which it then plans as a subplan: a semi join's plan, whose unique form
		 * PostgreSQL weighs by cost, is no plan the binding states.
		 */
		const existing = (q: OperandSelect) =>
			this.#joinedBy(q, env) === undefined
				? this.sublink(q, env)
				: this.query(wrapper(q, false, this.#fence), env, undefined)
		const array = (q: OperandSelect) =>
			this.setQuery(wrapped(q, false, this.#fence), env, undefined)
		const renamed = (written: ColumnExpr, bound: ColumnExpr) => {
			const type = this.#uncast.typing.typedAt(written)
			if (type !== undefined) {
				this.#boundTypes.set(boundKey(bound), type)
			}
		}
		return new Renamer(env, { existing, sublink, array, renamed })
	}

	/** An expression under `env` (`renamer`). */
	expr(e: Expr, env: Env): Expr {
		return this.renamer(env).expr(e)
	}

	/** A sublink's query under the env its reader's place gives it: a level PostgreSQL names itself (`wrapped`). */
	sublink(q: OperandSelect, env: Env): OperandSelect {
		return this.query(wrapped(q, false, this.#fence), env, undefined)
	}

	/** A set query bound, a set still: every rebuild of it keeps its body's proof. */
	setQuery(
		q: OperandSelect & { readonly body: OperandSelect["body"] },
		env: Env,
		name: PlanName | undefined
	) {
		const bound = this.query(q, env, name)
		return isSetQuery(bound) ? bound : defect("a set query bound a set still")
	}

	/**
	 * A query: its WITH's CTEs, each a level its new name names, then its body under `name` (none for a level PostgreSQL
	 * names itself), then its ORDER BY, LIMIT and OFFSET over the body's FROM.
	 */
	query(q: OperandSelect, env: Env, name: PlanName | undefined): OperandSelect {
		return this.#bound(q, env, name).query
	}

	/**
	 * A query bound (`query`), with the items its level reads: its core's entries', a nested query's, or each arm's one
	 * item of a set operation.
	 */
	#bound(
		q: OperandSelect,
		env: Env,
		name: PlanName | undefined
	): {
		readonly query: OperandSelect
		readonly items: ReadonlyArray<PlanItem<AccessIndexRequest>>
	} {
		const { with: w, env: inner } = this.with(q.with, env)
		const body = this.body(q.body, inner, name, {
			orderBy: q.orderBy,
			limit: q.limit,
			offset: q.offset
		})
		return { query: { ...q, with: w, body: body.body, ...body.tail }, items: body.items }
	}

	/** A WITH: each CTE under its new name, each a level that name names, a recursive one's every CTE seen in each. */
	with(w: With, env: Env): { readonly with: With; readonly env: Env } {
		if (w.kind === "none") {
			return { with: w, env }
		}
		const ctes = new Map(env.ctes)
		const names = w.ctes.map((cte) => this.#alias(cte.name))
		if (w.recursive) {
			for (const [i, cte] of w.ctes.entries()) {
				ctes.set(cte.name, names[i] ?? defect("a name for each CTE"))
			}
		}
		const bound = w.ctes.map((cte, i): Cte => {
			const name = names[i] ?? defect("a name for each CTE")
			const recursion =
				w.recursive && cte.query.kind === "select" && readsCte(cte.query, cte.name)
					? cte.query.body
					: undefined
			if (recursion !== undefined) {
				this.#recursions.add(recursion)
			} else if (cte.materialized !== "NOT MATERIALIZED") {
				this.#once.add(name)
			} else {
				this.#inlinable.add(name)
			}
			const query = this.cteBody(cte.query, { ...env, ctes: new Map(ctes) }, name)
			ctes.set(cte.name, name)
			return { ...cte, name, query }
		})
		return isNonEmpty(bound)
			? { with: { ...w, ctes: bound }, env: { ...env, ctes } }
			: defect("a WITH of at least one CTE")
	}

	cteBody(body: CteBody, env: Env, name: Alias): CteBody {
		const level: PlanName = { kind: "named", name }
		switch (body.kind) {
			case "select":
				return this.query(body, env, level)
			case "insert":
				return this.insert(body, env, level)
			case "update":
				return this.update(body, env, level)
			case "delete":
				return this.delete(body, env, level)
			case "merge":
				return this.merge(body, env, level)
		}
	}

	/**
	 * A query body under `env`, its query's ORDER BY, LIMIT and OFFSET read under the env its body binds. A LIMIT that
	 * states its level's index order (sql/ast.ts AccessTag) states it of the core's driving read (`core`), and is read
	 * as the LIMIT it tags: no bound statement holds a tag.
	 */
	body(
		b: OperandBody,
		env: Env,
		name: PlanName | undefined,
		stated: Tail
	): {
		readonly body: OperandBody
		readonly tail: Tail
		readonly items: ReadonlyArray<PlanItem<AccessIndexRequest>>
	} {
		/**
		 * A set operation as PostgreSQL plans it (`#text`): its text states each arm PostgreSQL plans, each a member of its
		 * append relation, and an arm its own conditions prove empty only where it reads a placeholder, read `WHERE false`,
		 * no member (`arm`); the one arm it states is the body, sorted as the operation sorted (`sortOver`). A world view's
		 * body states every arm as its installation does, each judged all the same (`#judges`), an empty one no member.
		 */
		const judges = this.#judges(b)
		const text = this.#text(b)
		if (text.kind !== b.kind) {
			return this.body(text, env, name, { ...stated, orderBy: sortOver(stated.orderBy, b, text) })
		}
		const limit = stated.limit
		/**
		 * A take's core with its fences folded away under its ORDER BY (`takenThrough`): an ordered take's, or that of a
		 * take of one row that orders nothing, its order cut to no key (logical/order.ts keyedPrefix): its one row is any
		 * order's first, so a DISTINCT folds under it as under an ordered take of one. A pinned head's one witness
		 * (analysis/theory/navigate.ts oneWitness) is such a take: Unmoved's upkeep read every shown item of the session
		 * once its order was cut away, 23 rows where 7 bound it.
		 */
		const access: { readonly tag: AccessTag; readonly take: Expr } | undefined =
			limit.kind === "count" && limit.count.kind === "access"
				? { tag: limit.count.access, take: limit.count.expr }
				: undefined
		const taken =
			text.kind !== "core"
				? undefined
				: access?.tag.kind === "ordered"
					? takenThrough(text, stated.orderBy, oneRowLimit(access.take))
					: limit.kind === "count" && stated.orderBy.length === 0 && oneRowLimit(limit.count)
						? takenThrough(text, stated.orderBy, true)
						: undefined
		const orderBy = taken?.orderBy ?? stated.orderBy
		const tail: Tail =
			access === undefined
				? stated
				: {
						...stated,
						orderBy,
						limit: { kind: "count", count: access.take }
					}
		const tailUnder = (under: Env): Tail => {
			const rename = this.renamer(under)
			return {
				orderBy: rename.orderItems(tail.orderBy),
				limit: rename.limit(tail.limit),
				offset: rename.offset(tail.offset)
			}
		}
		switch (text.kind) {
			case "core": {
				const folded = taken?.core ?? readCore(text, tail.orderBy)
				if (tail.orderBy.length > 0) {
					this.#ordered.add(folded)
				}
				const bound = this.core(
					folded,
					env,
					name,
					access === undefined
						? undefined
						: {
								tag: access.tag,
								orderBy,
								leads: folded.distinct === false,
								take: seekTake(folded, access.take, stated.offset),
								walksPast: false
							}
				)
				const under = tailUnder(bound.env)
				return {
					body: bound.core,
					tail: {
						...under,
						orderBy: [...bound.leading, ...under.orderBy]
					},
					items: bound.items
				}
			}
			case "select": {
				const bound = this.#bound(text, env, name)
				return { body: bound.query, tail: tailUnder(env), items: bound.items }
			}
			case "setOp": {
				const [a0, a1, ...as] = text.arms
				const one = this.arm(a0, env, judges)
				const two = this.arm(a1, env, judges)
				const rest = as.map((a) => this.arm(a, env, judges))
				const arms = [one.arm, two.arm, ...rest.map((a) => a.arm)] as const
				const members = [one, two, ...rest].flatMap((a) => a.items)
				if (
					text.op === "UNION ALL" &&
					name !== undefined &&
					!this.#recursions.has(text) &&
					isNonEmpty(members)
				) {
					this.#levels.push({ kind: "append", name, parallelism: this.#parallelism, members })
				}
				if (text.op === "UNION ALL" && text.rows !== "oneRow" && text.rows !== "operand") {
					return {
						body: {
							...text,
							arms: [setArm(arms[0]), setArm(arms[1]), ...arms.slice(2).map(setArm)]
						},
						tail: tailUnder(env),
						items: members
					}
				}
				return { body: { ...text, arms }, tail: tailUnder(env), items: members }
			}
		}
	}

	/**
	 * Whether the binding judges the arms of the body `b` as PostgreSQL plans them (`emptyArm`, Binder `arm`), a set
	 * operation's: every one but a recursion, which PostgreSQL plans as a recursion, each arm planned. A world view's body
	 * (ViewScope) is judged as PostgreSQL proves its text as it stands (Prover `postgres`), which keeps every arm
	 * (`#text`).
	 */
	#judges(b: OperandBody): b is Extract<OperandBody, { readonly kind: "setOp" }> {
		return b.kind === "setOp" && !this.#recursions.has(b)
	}

	/**
	 * The body `b` as PostgreSQL plans it, the text the binding states: a set operation it judges (`#judges`) as stated
	 * (`statedSetOp`), any other as it stands; and a world view's body (ViewScope) as it stands, every arm minting the
	 * names its installation's did, so its text is its installed view's.
	 */
	#text(b: OperandBody): OperandBody {
		return this.#judges(b) && !(this.#scope instanceof ViewScope) ? statedSetOp(b) : b
	}

	/**
	 * A derived table's query as PostgreSQL plans it, by which its reader's level reads it (Binder `derivedEntry`): a
	 * query of no clause (`clauseFree`), its body as the binding states it (`#text`), through the parentheses of one that
	 * holds a query (gram.y select_with_parens); any other as it stands, which PostgreSQL never pulls up, whatever its
	 * body (prepjointree.c is_simple_subquery). So a UNION ALL its own conditions leave one arm of reads as that arm, a
	 * level of its own and never an append relation, fenced where PostgreSQL would pull it up (`pulledUnion`, `fenced`).
	 */
	#derivedText(q: OperandSelect): OperandSelect {
		if (!clauseFree(q)) {
			return q
		}
		const body = this.#text(q.body)
		return { ...q, body: body.kind === "select" ? this.#derivedText(body) : body }
	}

	/**
	 * A set operation's arm, its one item with it (`armed`): a level PostgreSQL names itself, or pulls up into the append
	 * relation of a UNION ALL, so it reads its relations through that item. Of a set operation whose arms the binding
	 * judges (`judged`, Binder `#judges`), the item is a member where PostgreSQL plans the arm; where the arm's own
	 * conditions prove it empty (`emptyArm`), to the binding, or in a world view's body, whose text stands, to PostgreSQL
	 * alone (Prover), a dummy child the set operation skips (prepunion.c, allpaths.c set_append_rel_size), it is none,
	 * and no level its binding planned is the plan's: the arm is bound all the same, so it mints the names its text
	 * reads, which states it only for its placeholders (`statedSetOp`) or, in a world view's body, as its installation
	 * states it (`#text`), and PostgreSQL plans no read of it.
	 */
	arm(
		arm: SetOperand,
		env: Env,
		judged: boolean
	): { readonly arm: SetOperand; readonly items: ReadonlyArray<PlanItem<AccessIndexRequest>> } {
		const query = arm.kind === "core" ? operandSelect(arm) : arm
		const planned = this.#levels.length
		const bound = this.#bound(armed(query, this.#fence), env, undefined)
		const [item, ...others] = bound.items
		if (item === undefined || others.length > 0) {
			return defect("a set operation's arm reading one item")
		}
		const dummy = judged && emptyArm(arm, this.#prover)
		if (dummy) {
			this.#levels.splice(planned)
		}
		const q = bound.query
		return {
			arm: arm.kind === "core" && clauseFree(q) && q.body.kind === "core" ? q.body : q,
			items: dummy ? [] : [item]
		}
	}

	/**
	 * A level's entries `entries` and its WHERE, `where`, read at the values the level fixes its entries' columns at
	 * (`levelFixes`, each value reading none of the entries nor of `beside`, a write's target), as PostgreSQL reads a
	 * class holding a fixed value, where a fenced derived table or a probe hides the class from it: each conjunct of
	 * the WHERE and of each inner join's ON with every column of an inner entry fixed read as its value (`fixedRead`),
	 * and each LEFT JOIN's ON with its own entry's alone, whose columns are NULL where it matches no row; each compared
	 * bare (`#uncast`) and stated in place of the conjunct where it still reads an entry of the level and admits its
	 * rows (`admits`), taken where it folds true (`asCondition`), stated nowhere where it restates a fix
	 * (`restatesFix`), a conjunct that fixes a column keeping it; and every conjunct of the WHERE, each stated once
	 * (`conjunctsOf`), compared bare, read at the values or not, each once
	 * (sql/build.ts distinctConjuncts, an `opaque` one every time), so a conjunct its read at the values states again
	 * (`y > x AND y > $1` beside `x = $1`, the first read `y > $1`, the second as written) binds one read once, never
	 * an index condition and a filter of one column beside it (Law 2). So a conjunct is placed by what it reads once
	 * each fixed column is its value, and a read reads its fixed column once, by its index condition, never again in a
	 * filter beside it at each row the index finds (Law 2): `x = $1 AND r @> x` reads `x = $1 AND r @> $1`; one that
	 * reads only an earlier entry then is that entry's, never pushed into a derived table, a probe's filter over a
	 * column its query fixes (page-keys' email window: the page's bound `number <= $2 AND (number < $2 OR number = $2
	 * AND status > $3)` over a probe of assignment at (child, number) = r86's is r86's); and one equating the fixed
	 * column with another entry's then fixes that one's column, pushed into its query, never a join's filter of the two
	 * (serving's SpgTextLeafConsistent: `r25.bool = r27.bool` beside r25's bool fixed to the enclosing level's
	 * r21.c103). A conjunct that reads no entry once read at the values, `e = $1 AND e > $2` read `$1 > $2`, stays as
	 * it stands, as one does whose read folds false, a false one-time filter no advice names.
	 */
	/**
	 * A level's entries as its binding reads them, a query's level's and a write's items' alike (`core`, `written`): each
	 * column its level fixes read as its value (`#fixedLevel`, `beside` the write's target), each inner join's ON
	 * conjunct that reads none of its step's own alias moved to the WHERE (`innerHoisted`), and each keyed read after the
	 * items that drive it (`#drivenOrder`), so no FROM's form decides how a read is reached; and the level's order, of its
	 * conjuncts read at its fixed values, its WHERE's and its inner joins' ONs', before any read takes one (`#ordering`).
	 */
	#levelEntries(
		entries: ReadonlyArray<Entry>,
		where: Array<Expr>,
		beside: ReadonlyArray<string>,
		here: Env,
		order: OrderIntent | undefined
	): { readonly ordered: ReadonlyArray<Entry>; readonly ordering: Ordering } {
		const hoisted = innerHoisted(this.#fixedLevel(entries, where, beside), where)
		return {
			ordered: this.#drivenOrder(hoisted, where, here, order),
			ordering: this.#ordering(
				[...where, ...hoisted.flatMap((e) => (e.join === "on" ? onConjuncts(e) : []))],
				hoisted
			)
		}
	}

	#fixedLevel(
		entries: ReadonlyArray<Entry>,
		where: Array<Expr>,
		beside: ReadonlyArray<string>
	): ReadonlyArray<Entry> {
		const typing = this.#uncast.typing
		const level = writtenAliases(entries)
		const free = new Set([...level, ...beside])
		/**
		 * Each entry beside its ON's conjuncts, taken once (`onConjuncts` takes each anew, `asRead`), so the `=` that
		 * fixes a column is the very conjunct read beside it (Fix `by`), never a copy reading its own column at its value.
		 */
		const taken = entries.map((entry) => ({ entry, on: onConjuncts(entry) }))
		const inner = taken.filter((t) => t.entry.join !== "left")
		const fixes = levelFixes(
			inner.map((t) => t.entry),
			[...where, ...inner.flatMap((t) => t.on)],
			free,
			typing
		)
		const compared = (c: Expr): Expr => transformExpr(c, this.#uncast.hooks)
		const read = (c: Expr, by: Fixes): ReadonlyArray<Expr> => {
			const fixed = fixedRead(c, by, c)
			const r = compared(fixed)
			if (fixed !== c && restatesFix(r)) {
				return []
			}
			return fixed !== c && [...qualifiersOf(r)].some((a) => level.has(a)) && admits(r)
				? asCondition(r)
				: [c]
		}
		const stated = distinctConjuncts(where.flatMap((c) => read(c, fixes)).map(compared), opaque)
		where.splice(0, where.length)
		for (const c of stated) {
			where.push(c)
		}
		const fixedEntry = ({ entry, on: conjuncts }: (typeof taken)[number]): Entry => {
			switch (entry.join) {
				case "item":
				case "cross":
					return entry
				case "on": {
					const on = conjuncts.flatMap((c) => read(c, fixes))
					return isNonEmpty(on)
						? { join: "on", source: entry.source, on: and(on) }
						: { join: "cross", source: entry.source }
				}
				case "left": {
					const own = levelFixes([entry], conjuncts, free, typing)
					return {
						join: "left",
						source: entry.source,
						on: allOf(conjuncts.flatMap((c) => read(c, own)))
					}
				}
			}
		}
		return taken.map(fixedEntry)
	}

	/**
	 * One level (see the header): a core under `env`, planned under `name`, none for one PostgreSQL names itself. Its
	 * FROM is walked in order, each entry seeing the ones before it; each stored table's bindings are taken from the
	 * conjuncts that may bind it, moved into its read, and the rest of the level is read under every entry's new alias.
	 */
	core(
		stated: SelectCore,
		env: Env,
		name: PlanName | undefined,
		order: OrderIntent | undefined
	): {
		readonly core: SelectCore
		readonly env: Env
		readonly items: ReadonlyArray<PlanItem<AccessIndexRequest>>
		/** The items its ORDER BY states first: its ordered read's leading columns (LevelAccess `ordered`). */
		readonly leading: ReadonlyArray<OrderItem>
	} {
		const c = this.#sessionFenced(stated)
		const depth = env.depth + 1
		/**
		 * A level PostgreSQL plans as a query of its own (PlanName: the statement's top level, or a level planned apart,
		 * a fenced derived table's or a CTE's) whose conditions prove it empty (`emptyArm`): it reads `WHERE false`, which
		 * PostgreSQL plans, in the planning of that query alone, as a Result of a false one-time filter and no scan
		 * (plancat.c relation_excluded_by_constraints of each of its relations, the class of two unequal constants
		 * equivclass.c generate_base_implied_equalities_const makes false among them), so the plan names none of its reads
		 * and the advice carries none, whoever reads the level. Every entry of it is planned beneath it (`plannedBeneath`:
		 * a stored table, or a derived table such as a take's, whose own conditions may be the ones that prove it empty),
		 * its targets read no sublink and no aggregate stands outside a GROUP BY (`emptyArm`), so no read of it is planned
		 * elsewhere. A level PostgreSQL names itself (no PlanName: a sublink's, or one it pulls up into its reader) keeps
		 * its reads: what PostgreSQL makes of it is its reader's planning. Every derived table an empty level reads is read
		 * beneath it (`entryBeneathEmpty`), empty itself, so no read beneath an empty level is advised.
		 */
		const marked = !(this.#scope instanceof ViewScope) && statesFalse(c.where)
		const empty =
			marked ||
			(name !== undefined &&
				!(this.#scope instanceof ViewScope) &&
				emptyArm(c, "binding") &&
				entriesOf(c.from).every((e) => plannedBeneath(e.source)) &&
				!c.targets.some((t) => sublinked(t.expr)))
		const where: Array<Expr> = empty ? [] : [...conjunctsOf(c.where)]
		let here: Env = { ...env, depth }
		const bound: Array<BoundEntry> = []
		const among = amongEntries(
			entriesOf(c.from),
			empty ? [] : c.among,
			where,
			order !== undefined,
			() => this.#alias("among")
		)
		const { ordered, ordering } = this.#levelEntries(among.entries, where, [], here, order)
		for (const [place, logical] of ordered.entries()) {
			const entry = empty ? entryBeneathEmpty(logical) : logical
			const written = writtenOf(entry.source)
			const alias =
				(written === undefined ? undefined : among.minted.get(written)) ??
				this.#alias(written ?? "source")
			const setRead = unorderedLevel(c)
			if (
				place === 0 &&
				order === undefined &&
				!empty &&
				!this.#ordered.has(c) &&
				setRead !== undefined
			) {
				this.#unordered.set(alias, setRead)
			}
			const read = this.entry(
				entry,
				place,
				where,
				here,
				env,
				alias,
				place === 0 ? order : undefined,
				ordering
			)
			bound.push(read)
			this.#rows.set(alias, this.#ownRows.get(alias) ?? rowsOf(read))
			if (parameterRows(read.source)) {
				this.#listRows.add(alias)
			}
			if (written !== undefined) {
				here = this.#declared(
					here,
					written,
					alias,
					depth,
					place,
					this.#onceRead(entry.source, here)
				)
			}
		}
		const rename = this.renamer(here)
		const antis: Array<AntiJoin> = []
		const conjuncts = where.map((w) => this.#anti(w, here, antis) ?? rename.expr(w))
		const frame = {
			kind: "core",
			from: fromOf(bound),
			where: !empty ? conjuncts : emptyWhere(c.where),
			among: [],
			groupBy: rename.exprs(c.groupBy),
			having: rename.exprs(c.having)
		} as const
		if (!empty) {
			this.#level(name, bound, frame.where, antis)
		}
		const items = bound.map((b) => b.item)
		const first = bound[0]?.source
		const leading =
			first?.kind === "read" && first.access.kind === "ordered"
				? first.access.leading.map((column): OrderItem => asc(col(first.alias, column)))
				: []
		if (c.distinct === false) {
			return {
				core: { ...frame, distinct: false, rows: c.rows, targets: rename.targets(c.targets) },
				env: here,
				items,
				leading
			}
		}
		const [t0, ...ts] = rename.targets(c.targets)
		if (t0 === undefined) {
			return defect("a DISTINCT core of a target at least")
		}
		const distinct = c.distinct === true ? true : { on: rename.nonEmptyExprs(c.distinct.on) }
		return {
			core: { ...frame, distinct, targets: [t0, ...ts] },
			env: here,
			items,
			leading
		}
	}

	/**
	 * Whether a hash class serves the comparison of `c`, written as the statement states it, an `=` a hash join may then
	 * pair its sides by (`derivedEntry`): an extension's operator, the only one an equality names a schema of
	 * (ir/compare.ts operatorSchemaOf), is pgvector's vector `=`, which a B-tree orders and no hash class serves; a
	 * builtin's serves its sides' type where some hash class does (requests.ts unhashedType: not money's, a bit
	 * string's or a tsvector's, whose `=` PostgreSQL marks mergeable and never hashable), each typed as written, a type
	 * the binding does not hold judged hashed as every key is. No hash class serves any other conjunct, a range among
	 * them: it keys no hash join and holds as it stands, so a derived table only such conjuncts join to the items before
	 * it is read per row at them, where its read's index holds them.
	 */
	readonly #hashes = (c: Expr): boolean => this.#hashedAt(c, (e) => this.#uncast.typing.typedAt(e))

	/**
	 * Whether a hash class serves `c`, a clause of a bound level, its columns read at their new aliases (`#hashes`): each
	 * column side typed as the renamer recorded its written reference (`#boundTypes`), any other side as written.
	 */
	readonly #boundHashes = (c: Expr): boolean =>
		this.#hashedAt(c, (e) =>
			e.kind === "column" ? this.#boundTypes.get(boundKey(e)) : this.#uncast.typing.typedAt(e)
		)

	/** Whether a hash class serves `c` (`#hashes`), its sides typed by `typedAt`. */
	#hashedAt(c: Expr, typedAt: (e: Expr) => TypeRef | undefined): boolean {
		if (c.kind !== "binary" || c.op !== "=") {
			return false
		}
		const type = typedAt(c.left) ?? typedAt(c.right)
		return (
			c.schema === undefined && (type === undefined || !unhashedType(type, this.#catalog.namedBase))
		)
	}

	/**
	 * Whether `source` reads a session table (SessionTable) as itself, which a nested loop never puts on its inner side.
	 * A derived table reading one, LATERAL or not, is held at its own levels: each session table of them leads its join
	 * or is hashed, free of any parameter (`sessionsUnparameterized`), so a rescan of the table keeps its hash.
	 */
	#session(source: FromSource): boolean {
		return (source.kind === "read" || source.kind === "table") && this.#sessionTable(source.table)
	}

	/**
	 * The level `c` with each stored table its conditions fix where a session table joins it read through a fenced derived
	 * table of the columns the level reads of it, its fixing conditions inside: `(SELECT … FROM t WHERE t.k = $v OFFSET 0)
	 * AS t`. PostgreSQL puts `t.k = $v` and a session table's `h.k = t.k` in one equivalence class and states each member's
	 * equality with the value, dropping the join clause (equivclass.c generate_base_implied_equalities_const), so the
	 * session table would be read at the value for each row before it, its scan parameterized; fenced, the level's class is
	 * {h.k, t.k} of no fixed value, `h.k = t.k` its hash join's clause, the session table hashed once (SessionTable), and t
	 * still read through its index at the value inside the fence. A session table joins t where the level equates one of
	 * its columns with t's (its WHERE), or a NOT EXISTS of the level whose one entry is a session table does (its WHERE);
	 * t is fixed where a conjunct of the level equates that column with a term reading no entry of the level.
	 */
	#sessionFenced(stated: SelectCore): SelectCore {
		const c = this.#sessionJoined(stated)
		const entries = entriesOf(c.from)
		const aliases = writtenAliases(entries)
		const sessions = new Set(
			entries.flatMap((e) =>
				(e.source.kind === "table" && this.#sessionTable(e.source.table)) ||
				(e.source.kind === "derived" && e.source.lateral === false && this.#readsSession(e.source.query))
					? [e.source.alias]
					: []
			)
		)
		/** The columns of the level's entries an equality joins to a session table's, `alias.column`. */
		const joined = new Set<string>()
		const equated = (x: Expr, sessionsOf: ReadonlySet<string>) => {
			if (x.kind !== "binary" || x.op !== "=") {
				return
			}
			const [l, r] = [columnOf(x.left), columnOf(x.right)]
			if (l === undefined || r === undefined) {
				return
			}
			if (sessionsOf.has(l.table) && aliases.has(r.table) && !sessionsOf.has(r.table)) {
				joined.add(`${r.table}.${r.column}`)
			}
			if (sessionsOf.has(r.table) && aliases.has(l.table) && !sessionsOf.has(l.table)) {
				joined.add(`${l.table}.${l.column}`)
			}
		}
		const conjuncts = conjunctsOf(c.where)
		for (const x of conjuncts) {
			equated(x, sessions)
			if (x.kind === "exists" && x.not && x.query.body.kind === "core") {
				const [only, ...others] = entriesOf(x.query.body.from)
				if (
					only !== undefined &&
					others.length === 0 &&
					only.source.kind === "table" &&
					this.#sessionTable(only.source.table)
				) {
					for (const y of conjunctsOf(x.query.body.where)) {
						equated(y, new Set([only.source.alias]))
					}
				}
			}
		}
		/** The conjuncts fixing each joined column: an equality of it with a term that reads no entry of the level. */
		const fixing = (x: Expr): { readonly table: string; readonly conjunct: Expr } | undefined => {
			if (x.kind !== "binary" || x.op !== "=" || volatile(x)) {
				return undefined
			}
			for (const [side, other] of [
				[x.left, x.right],
				[x.right, x.left]
			] as const) {
				const column = columnOf(side)
				if (
					column !== undefined &&
					joined.has(`${column.table}.${column.column}`) &&
					![...qualifiersOf(other)].some((a) => aliases.has(a))
				) {
					return { table: column.table, conjunct: x }
				}
			}
			return undefined
		}
		const fixed = new Map<string, Array<Expr>>()
		for (const x of conjuncts) {
			const f = fixing(x)
			if (f !== undefined) {
				fixed.getOrInsertComputed(f.table, () => []).push(f.conjunct)
			}
		}
		const fenceable = entries.flatMap((e) =>
			e.join !== "left" &&
			e.source.kind === "table" &&
			fixed.has(e.source.alias) &&
			!this.#sessionTable(e.source.table)
				? [e.source]
				: []
		)
		if (!isNonEmpty(fenceable)) {
			return c
		}
		/** The columns the level reads of `alias`, each once. */
		const levelReads = (alias: string): ReadonlyArray<string> => {
			const columns = new Set<string>()
			new Transform({
				...identityHooks,
				expr: (x) => {
					if (x.kind === "column" && x.table === alias) {
						columns.add(x.column)
					}
					return x
				}
			}).core({ ...c, from: [] })
			return [...columns]
		}
		const moved = new Set(fenceable.flatMap((source) => fixed.get(source.alias) ?? []))
		const fencedOf = new Map<FromSource, FromSource>(
			fenceable.map((source) => {
				const held = this.#catalog.table(nameKey(source.table))
				const key = held === undefined ? [] : (keysOf(held)[0] ?? [])
				const read = [...new Set([...key, ...levelReads(source.alias)])]
				const query = operandSelect(
					keyedSet(
						read.map((column) => targetAs(col(source.alias, column), column)),
						[source],
						fixed.get(source.alias) ?? [],
						`the fenced read of ${source.alias}, which a session table joins`
					)
				)
				return [
					source,
					{
						kind: "derived",
						query: fenced(query, this.#fence),
						alias: source.alias,
						lateral: false
					} satisfies FromSource
				] as const
			})
		)
		const from = new Transform({
			...identityHooks,
			fromSource: (source) => fencedOf.get(source) ?? source
		}).fromItems(c.from)
		return { ...c, from, where: conjuncts.filter((x) => !moved.has(x)) }
	}

	/**
	 * The level `c` with each EXISTS conjunct whose one entry is a session table `h`, correlated to the level by equalities
	 * of h's columns alone, read as a join: the session table's rows at those columns, `(SELECT DISTINCT <its columns>
	 * FROM h WHERE <its own conditions> OFFSET 0) AS h`, an item of the level, its correlations the level's join clauses,
	 * so the level semi-joins it by a hash built once (SessionTable), where an EXISTS PostgreSQL keeps a subplan of
	 * (Binder `existing`) would read the session table again for each row; distinct at its columns, so no row of the level
	 * is repeated. The NOT EXISTS of one is its anti join (`#sessionDerived`): one construction for either polarity. An
	 * EXISTS correlated by anything but an equality of a column of h stays a sub-link, whose scan takes a parameter
	 * (`sessionsUnparameterized`).
	 */
	#sessionJoined(c: SelectCore): SelectCore {
		const joined: Array<FromSource> = []
		const taken = new Set(writtenAliases(entriesOf(c.from)))
		const where = conjunctsOf(c.where).flatMap((x): ReadonlyArray<Expr> => {
			if (x.kind !== "exists" || x.not || x.query.body.kind !== "core") {
				return [x]
			}
			const body = x.query.body
			const [only, ...others] = body.from
			if (
				only?.kind !== "table" ||
				others.length > 0 ||
				!this.#sessionTable(only.table) ||
				taken.has(only.alias) ||
				x.query.with.kind !== "none" ||
				body.groupBy.length > 0 ||
				body.having.length > 0 ||
				body.among.length > 0
			) {
				return [x]
			}
			const h = only.alias
			const own = (y: Expr) => [...qualifiersOf(y)].every((a) => a === h)
			const correlated = conjunctsOf(body.where).filter((y) => !own(y))
			const columns = correlated.flatMap((y) => {
				if (y.kind !== "binary" || y.op !== "=" || volatile(y)) {
					return []
				}
				const sides = [
					[columnOf(y.left), y.right],
					[columnOf(y.right), y.left]
				] as const
				return sides.flatMap(([column, other]) =>
					column?.table === h && !qualifiersOf(other).has(h) ? [column.column] : []
				)
			})
			const [c0, ...cs] = [...new Set(columns)]
			if (c0 === undefined || columns.length !== correlated.length) {
				return [x]
			}
			taken.add(h)
			joined.push({
				kind: "derived",
				query: fenced(
					operandSelect(
						distinctCore(
							[targetAs(col(h, c0), c0), ...cs.map((column) => targetAs(col(h, column), column))],
							[only],
							conjunctsOf(body.where).filter(own)
						)
					),
					this.#fence
				),
				alias: h,
				lateral: false
			})
			return correlated
		})
		return isNonEmpty(joined) ? { ...c, from: [...c.from, ...joined], where } : c
	}

	/** Whether the table `name` is a session table (SessionTable). */
	#sessionTable(name: ObjectName): boolean {
		return this.#catalog.table(nameKey(name))?.kind === "session"
	}

	/** Whether the query `q` reads a session table anywhere beneath it (SessionTable). */
	#readsSession(q: OperandSelect): boolean {
		let reads = false
		new Transform({
			...identityHooks,
			fromSource: (source) => {
				reads ||= (source.kind === "table" || source.kind === "read") && this.#sessionTable(source.table)
				return source
			}
		}).select(q)
		return reads
	}

	/**
	 * A NOT EXISTS's query whose one entry is a session table read as itself, `t`, read instead through a derived table
	 * of all its columns, `(SELECT … FROM t) AS <its alias>`, which PostgreSQL makes the anti join of its level
	 * (`#joinedBy`, which a stored read's NOT EXISTS is not, PostgreSQL's plan of it a subplan probing that read per row):
	 * its correlation then a join clause, the session table hashed (SessionTable), never read whole again for each row.
	 * Any other query as it stands.
	 */
	#sessionDerived(q: OperandSelect): OperandSelect {
		const body = q.body
		if (body.kind !== "core" || body.from.length !== 1) {
			return q
		}
		const [only] = body.from
		if (only?.kind !== "table" || !this.#sessionTable(only.table)) {
			return q
		}
		const columns = [...defined(this.#catalog.table(nameKey(only.table)), "a session table").columns.keys()]
		return {
			...q,
			body: {
				...body,
				from: [
					{
						kind: "derived",
						query: operandSelect(
							core(
								columns.map((c) => targetAs(col(only.alias, c), c)),
								[only],
								[]
							)
						),
						alias: only.alias,
						lateral: false
					}
				]
			}
		}
	}

	/**
	 * A level's plan, where the scope names it: its join problem over its bound entries (`levelJoins`), under `where`,
	 * the conditions its WHERE states beside its bound reads', then the items of the anti joins PostgreSQL makes of its
	 * NOT EXISTS conjuncts (`#anti`).
	 */
	#level(
		name: PlanName | undefined,
		bound: ReadonlyArray<BoundEntry>,
		where: ReadonlyArray<Expr>,
		antis: ReadonlyArray<AntiJoin>
	): void {
		const [catalog] = bound.flatMap((b) => (b.item.scan.kind === "catalog" ? [b.item.alias] : []))
		if (catalog !== undefined && bound.length + antis.length > 1) {
			return defect(
				`a level reading the system catalog's relation ${catalog} alone, which no plan of grizzle's joins to another; it joins ${bound.length + antis.length - 1} more`
			)
		}
		if (name === undefined || !isNonEmpty(bound)) {
			return
		}
		this.#levels.push({
			kind: "joins",
			name,
			parallelism: this.#parallelism,
			problem: levelJoins(bound, where, antis, this.#boundHashes, (b) => this.#session(b.source)),
			appended: bound.flatMap((b) => b.appended)
		})
	}

	/**
	 * The one entry the EXISTS of `q`, a conjunct of the level `here`, reads where PostgreSQL makes the EXISTS a join of
	 * that level (subselect.c convert_EXISTS_sublink_to_join, simplify_EXISTS_query): a core of no WITH, grouping,
	 * aggregate, window, set-returning target or OFFSET, its LIMIT none or a literal, of one entry no stored table or
	 * view (a stored read's sublink reads it through one item of the scope's, `wrapped`), whose FROM as written reads no
	 * relation of an enclosing level, and whose WHERE reads one of this level's and calls nothing VOLATILE; none for any
	 * other, which PostgreSQL plans as a subplan. A conjunct its binding pushes into the entry's derived table can make
	 * the FROM read one, a subplan too (`#anti`).
	 */
	#joinedBy(q: OperandSelect, here: Env): Entry | undefined {
		const body = q.body
		if (
			q.with.kind !== "none" ||
			q.fence !== "none" ||
			q.offset.kind !== "none" ||
			(q.limit.kind === "count" && q.limit.count.kind !== "literal") ||
			body.kind !== "core" ||
			body.distinct !== false ||
			body.groupBy.length > 0 ||
			body.having.length > 0 ||
			body.among.some((a) => a.columns.length > 1) ||
			!body.targets.every((t) => overRowsOf(t.expr) === undefined && !returnsSet(t.expr))
		) {
			return undefined
		}
		const [entry, ...others] = entriesOf(body.from)
		if (entry === undefined || others.length > 0 || entry.source.kind === "table") {
			return undefined
		}
		const outer = (a: string) => here.relations.has(a)
		if ([...namedBy((t) => t.fromItem(entry.source)).keys()].some(outer)) {
			return undefined
		}
		const conjuncts = [...conjunctsOf(body.where), ...body.among.map(amongCondition)]
		const level = (a: string) => here.relations.get(a)?.depth === here.depth
		return conjuncts.some((c) => [...qualifiersOf(c)].some(level)) && !conjuncts.some(opaque)
			? entry
			: undefined
	}

	/**
	 * A NOT EXISTS conjunct of the level `here` of the form PostgreSQL makes an anti join of the level (`#joinedBy`),
	 * bound, and the anti join of the item it joins pushed onto `antis` where its FROM as bound reads no relation `here`
	 * sees: its one entry's, read after every item of the level, with its WHERE's conjuncts, its join's clauses, from
	 * which the level decides its method (`levelJoins`). A conjunct the entry's derived table takes that reads one
	 * (Binder `derivedEntry`) makes its FROM read it, and PostgreSQL keeps the NOT EXISTS a subplan it runs again for each
	 * row (subselect.c convert_EXISTS_sublink_to_join), the table's reads bound at that row's values, its plan
	 * PostgreSQL's at a level it names as any sublink's (test/pg/lower-shapes/existence-witness, the fold by its count:
	 * its key pushed into the fold, which the level's advice joined by a hash that matched nothing). None for any other
	 * conjunct.
	 */
	#anti(stated: Expr, here: Env, antis: Array<AntiJoin>): Expr | undefined {
		if (stated.kind !== "exists" || !stated.not) {
			return undefined
		}
		const c = { ...stated, query: rewrittenInside(stated.query, (q) => this.#sessionDerived(q)) }
		const entry = this.#joinedBy(c.query, here)
		const written = entry === undefined ? undefined : writtenOf(entry.source)
		if (entry === undefined || written === undefined) {
			return undefined
		}
		const bound = this.#bound(c.query, here, undefined)
		const [item, ...others] = bound.items
		if (item === undefined || others.length > 0) {
			return defect("an anti join's sublink reading one item")
		}
		const body = bound.query.body
		const seen = new Set<string>(Array.from(here.relations.values(), (d) => d.alias))
		if (
			body.kind === "core" &&
			![...namedBy((t) => t.fromItems(body.from)).keys()].some((a) => seen.has(a))
		) {
			antis.push({
				item,
				on: conjunctsOf(body.where),
				session:
					this.#session(entry.source) ||
					(entry.source.kind === "derived" && this.#readsSession(entry.source.query))
			})
		}
		return { ...c, query: rewrittenInside(c.query, () => bound.query) }
	}

	/**
	 * One entry of a level at `place`, under `here` (its enclosing levels' relations and its level's entries before it)
	 * and `outer` (its enclosing levels' alone): its source bound under `alias`, the conjuncts of `where` it binds or
	 * takes moved out of it, a stored table's access by its level's order `ordering` too (`tableEntry`), none where its
	 * level states no condition (`unordered`, a MERGE's source).
	 */
	entry(
		entry: Entry,
		place: number,
		where: Array<Expr>,
		here: Env,
		outer: Env,
		alias: Alias,
		order: OrderIntent | undefined,
		ordering: Ordering
	): BoundEntry {
		const source = entry.source
		const writtenAlias = writtenOf(source)
		const self =
			writtenAlias === undefined ? here : withRelation(here, writtenAlias, alias, here.depth, place)
		const step = (): Step =>
			entry.join === "on" || entry.join === "left"
				? { join: entry.join, on: this.expr(entry.on, self) }
				: { join: "cross" }
		const rowsAs =
			(
				scan: Extract<
					PlanScan<AccessIndexRequest>,
					{ readonly kind: "rows" | "input" | "produced" }
				>
			) =>
			(s: FromSource, method: Joining): BoundEntry => ({
				source: s,
				step: step(),
				item: { alias, scan },
				method,
				appended: []
			})
		/** Rows PostgreSQL reads by a plan of its own choosing (sql/plan.ts PlanScan `rows`). */
		const rows = rowsAs({ kind: "rows" })
		/** Rows the scan itself makes, which no partial path reads (sql/plan.ts PlanScan `produced`). */
		const produced = rowsAs({ kind: "produced" })
		switch (source.kind) {
			case "table": {
				const view = this.#catalog.view(nameKey(source.table))
				switch (view?.kind) {
					case "world":
						return rows(
							{
								kind: "view",
								view: this.#world(entry, source.alias, where, outer, alias, view.view),
								alias
							},
							"set"
						)
					case "apart":
						return rows({ kind: "view", view: source.table, alias }, "set")
					case undefined:
						return this.tableEntry(entry, source, place, where, ordering, here, outer, alias, order)
				}
			}
			case "derived":
				return this.derivedEntry(
					entry,
					source,
					selectColumns(source.query),
					place,
					where,
					here,
					outer,
					alias
				)
			case "cte": {
				const name = here.ctes.get(source.name)
				return name === undefined
					? defect(`a CTE ${source.name} a WITH in reach binds`)
					: (this.#cteScanned(name) ? produced : rows)(
							{ ...source, name, alias: { kind: "as", alias } },
							"set"
						)
			}
			case "probe":
				return this.statedProbe(source, here, alias, step())
			case "read":
			case "view":
				return defect(`a ${source.kind} source the lowering stated, which the binding alone makes`)
			case "enclosing": {
				const name =
					here.ctes.get(source.name) ??
					defect(`a CTE ${source.name} an enclosing statement's WITH in reach binds`)
				return (this.#cteScanned(name) ? produced : rows)({ ...source, name, alias }, "nestedLoop")
			}
			case "transition":
				return produced({ ...source, alias }, "set")
			case "context": {
				const inner = this.#alias(source.inner)
				this.#levels.push({
					kind: "joins",
					name: { kind: "named", name: alias },
					parallelism: this.#parallelism,
					problem: { kind: "item", item: { alias: inner, scan: contextRowScan(source.claims) } },
					appended: []
				})
				return rows({ ...source, inner, alias }, "set")
			}
			case "function":
				return produced(
					{
						...source,
						alias,
						call: { ...source.call, args: this.renamer(here).exprs(source.call.args) }
					},
					"nestedLoop"
				)
			case "arrays": {
				const arrays = source.source
				const renamer = this.renamer(here)
				switch (arrays.kind) {
					case "count":
						return produced({ ...source, alias }, "nestedLoop")
					case "columns":
						return rows({ ...source, alias }, "nestedLoop")
					case "input": {
						const stage = this.#alias(arrays.scan)
						return rowsAs({ kind: "input", stage })(
							{ ...source, alias, source: { ...arrays, scan: stage } },
							"nestedLoop"
						)
					}
					case "carried":
					case "setting":
						return rows(
							{
								...source,
								alias,
								source: {
									...arrays,
									columns: mapNonEmpty(arrays.columns, (c) => ({
										...c,
										array: renamer.expr(c.array)
									}))
								}
							},
							"nestedLoop"
						)
				}
			}
			case "values":
				return rows(
					{ ...source, alias, rows: mapNonEmpty(source.rows, (r) => this.renamer(outer).exprs(r)) },
					"set"
				)
		}
	}

	/**
	 * A read a driving row reaches that the lowering stated (FromSource `probe` and `met`), planned apart at each driving
	 * row under its alias: its inner read under a fresh alias of the scope, every value and filter read under `here` and
	 * the inner read, and its level the read of its table through the index its bound columns lead, a key's, a group's
	 * or a met row's, the group's order after them, at the columns it delivers. A table the catalog holds no B-tree
	 * column of it binds, a range key's probe read by its overlap among them, is a level of its own the plan states no scan
	 * of, PostgreSQL's choice by cost.
	 */
	#driven(
		table: ObjectName,
		written: string,
		bound: ReadonlyArray<string>,
		reach: DrivenReach,
		delivered: ReadonlyArray<string>,
		alias: Alias
	): { readonly inner: Alias; readonly inside: (env: Env) => Env } {
		const inner = this.#alias(written)
		const catalogTable = this.#stored(table)
		const held =
			catalogTable === undefined
				? []
				: bound.filter((c) => btreeColumn(catalogTable, c) !== undefined)
		const [h0, ...hs] = held
		this.#levels.push({
			kind: "joins",
			name: { kind: "named", name: alias },
			parallelism: this.#parallelism,
			problem: {
				kind: "item",
				item: {
					alias: inner,
					scan:
						catalogTable === undefined || h0 === undefined || held.length !== bound.length
							? { kind: "rows" }
							: {
									kind: "index",
									...searchAt(
										drivenRequest(catalogTable, [h0, ...hs], reach),
										held,
										atNoValue(catalogTable, held)
									),
									needs: [...new Set([...delivered, ...held])].toSorted()
								}
				}
			},
			appended: []
		})
		return {
			inner,
			inside: (env) => withRelation(env, written, inner, env.depth + 1, 0)
		}
	}

	/** A probe the lowering stated (`#driven`): its key's, its rows', its group's or its group's last row's. */
	statedProbe(
		source: Extract<FromSource, { readonly kind: "probe" }>,
		here: Env,
		alias: Alias,
		step: Step
	): BoundEntry {
		const by = source.by
		const columns = by.columns.map((c) =>
			c.key.kind === "column"
				? c.key.column
				: defect(
						`a stated probe of ${source.table.name} by a computed key, which only a binding states`
					)
		)
		const table = this.#stored(source.table)
		/** A group's order, led by each column it binds whose `=` fixes no order (`orderedIndex`). */
		const ordered = (order: NonEmptyReadonlyArray<string>): NonEmptyReadonlyArray<string> => {
			const index =
				table === undefined
					? undefined
					: orderedIndex(
							table,
							columns.map((column) => ({ column, op: "=" as const })),
							order.map((column) => ({ column, dir: "asc" as const })),
							true
						)
			return concatNonEmpty(index?.leading ?? [], order)
		}
		const { inner, inside } = this.#driven(
			source.table,
			source.inner,
			columns,
			by.kind === "group" || by.kind === "last"
				? { kind: "ordered", order: ordered(by.order) }
				: { kind: by.kind === "arbiter" ? "key" : by.kind },
			source.columns.map((c) => c.read),
			alias
		)
		const value = (c: ProbeColumn): ProbeColumn => ({ ...c, value: this.expr(c.value, here) })
		const bound: ProbeBy =
			by.kind === "group" || by.kind === "last"
				? { kind: by.kind, columns: mapNonEmpty(by.columns, value), order: ordered(by.order) }
				: { kind: by.kind, columns: by.columns.map(value) }
		return {
			source: {
				...source,
				inner,
				by: bound,
				filter: source.filter.map((f) => this.expr(f, inside(here))),
				alias
			},
			step,
			item: { alias, scan: { kind: "rows" } },
			method: "nestedLoop",
			appended: []
		}
	}

	/**
	 * A stored table's entry (see the header): a probe where an earlier item binds it, a seek, or a whole read, its
	 * level's order `ordering`.
	 */
	tableEntry(
		entry: Entry,
		source: Extract<FromSource, { readonly kind: "table" }>,
		place: number,
		where: Array<Expr>,
		ordering: Ordering,
		here: Env,
		outer: Env,
		alias: Alias,
		order: OrderIntent | undefined
	): BoundEntry {
		const written = source.alias
		const stored = this.#stored(source.table)
		const ons = onConjuncts(entry)
		const stated: ReadonlyArray<Array<Expr>> = entry.join === "left" ? [ons] : [where, ons]
		/**
		 * What a world view's reader fixes of this read (`#restrictions`), which its access path alone takes: an index
		 * condition of the read as its installed text states it, never a range split at points into seeks, which would
		 * be levels that text lacks.
		 */
		const restricted: ReadonlyArray<Expr> = this.#restrictions.get(source) ?? []
		const pools: ReadonlyArray<Array<Expr>> = [...stated, [...restricted]]
		/** The read's conditions as they stand before its access takes any (`take`). */
		const untaken = pools.flat()
		/**
		 * The classes of the equalities the read's own conditions may hold (`equalitiesIn`) over its row alone
		 * (`levelClasses`), of its conditions as they stand before its access takes any (`untaken`), which judge the
		 * equalities of its columns PostgreSQL derives again as stated (`derivedEquality`); made only where the read asks a
		 * predicate.
		 */
		const classes = (): LevelClasses =>
			levelClasses(untaken.flatMap(equalitiesIn), new Set([written]))
		const earlier = earlierIn(here, place)
		const enclosing = enclosingIn(here)
		const fixed = fixedIn(here)
		/**
		 * Whether a term the read compares a key of its with is bound before its scan, the one judgement of its equalities
		 * and its ranges alike: a value its level fixes (`fixedIn`), or, where the binding reads by row (never `#whole`),
		 * one that reads its level's earlier items and enclosing levels' relations alone, an earlier item's row driving
		 * the read (`drives`), so the read is a probe of it per driving row (`probeEntry`).
		 */
		const before = (e: Expr): boolean =>
			fixed(e) ||
			(!this.#whole && [...freeQualifiersOf(e)].every((a) => earlier(a) || enclosing(a)))
		const scan: ScanScope = { before, fixed }
		/**
		 * The stored table, with a column for each computed key its conjuncts and their arms compare at values bound before
		 * its scan (`withComputedKeys`), and the equalities each pool owes (`owedEqualities`).
		 */
		const table =
			stored === undefined
				? undefined
				: withComputedKeys(stored, written, pools.flat(), scan, this.#catalog)
		if (table !== undefined) {
			for (const pool of pools) {
				owedEqualities(table, written, pool, scan)
			}
		}
		/** Whether a conjunct reads an earlier item of the read's level, whose row then drives the read. */
		const drives = (c: Expr): boolean => [...freeQualifiersOf(c)].some(earlier)
		/**
		 * The comparisons the level implies of the read's columns with terms bound before its scan (Ordering `implied`,
		 * `before`), each a range its access may take beside its own (`rangedOf`), stated only where
		 * its access takes it. A LEFT JOIN's read is offered them too: each is implied by a comparison of its column in the
		 * level's WHERE or an inner join's ON, which passes no row the LEFT JOIN extends with nulls, so a row of it the
		 * implied comparison holds out leaves only such a row, which that comparison rejects.
		 */
		const offered = ordering.implied(written, before)
		/**
		 * The bindings of the read `pool` states, each of a B-tree's column: an equality at a value bound before its scan,
		 * a membership at values its level fixes, never an earlier item's, whose elements no probe binds.
		 */
		const statedBy = (pool: ReadonlyArray<Expr>): ReadonlyArray<Binding> =>
			table === undefined
				? []
				: btreeBindings(pool, written, table).filter((b) => scanBinds(scan, b))
		const own = stated.flatMap(statedBy)
		const restricting = statedBy(restricted)
		const stating = [...own, ...restricting]
		const delivers = this.#needed(written)
		const reads = this.#read(written)
		const needs = reads
		/** `conjunct` out of the pool that holds it, `by` in its place. */
		const take = (conjunct: Expr, ...by: ReadonlyArray<Expr>) => {
			for (const pool of pools) {
				const at = pool.indexOf(conjunct)
				if (at >= 0) {
					pool.splice(at, 1, ...by)
				}
			}
		}
		/**
		 * The read's bindings but each membership one of them implies (`impliedBy`), whose conjunct the read states as
		 * true (`foldedText`), neither its access nor a filter: an equality the read keeps drives or fixes it, so it
		 * reaches its rows at the equality's value, and the membership would be read again at each of them, its array's
		 * every element, for no row it excludes. A membership whose equality the read does not keep (a whole read's,
		 * joined by hash) is the read's access path still, the stored rows reached by its index.
		 */
		const implied = impliedBy(stating, stating, written, here)
		for (const b of implied) {
			take(b.conjunct, ...foldedText(true, [b.conjunct]))
		}
		/**
		 * The read's own bindings, its level's conjuncts' (`stated`), each beside the points its level excludes its column
		 * at (`excluding`): restated to reach no row at a point it gates, its pool holding the restatement in place of its
		 * conjunct, and every `<>` it gates taken, so the read reads its column once, by its access path. A
		 * binding a world view's reader restricts the read by (`restricted`) is its access path's as the reader states it,
		 * beside a text every reader shares, never restated.
		 */
		const owned = own
			.filter((b) => !implied.includes(b))
			.map((b) => {
				const { binding, holds } = excluding(
					b,
					excludedPoints(stated.flat(), written, b.column, table, fixed),
					written
				)
				take(b.conjunct, binding.conjunct)
				for (const c of holds) {
					take(c)
				}
				return binding
			})
		const bindings = [...owned, ...restricting.filter((b) => !implied.includes(b))]
		/**
		 * The read's tuple id its condition states equal to a value its level fixes (a PL variable, a parameter, an
		 * enclosing level's column) or an earlier item's column, so the table is read at that tid, one heap fetch a row
		 * before it by a TID condition of its scan, never through an index or whole.
		 */
		const atTid =
			stored === undefined
				? undefined
				: pools
						.flat()
						.map((c) => bindingOf(c, written, stored))
						.find(
							(b): b is Equality =>
								b?.op === "=" &&
								b.column === tupleId &&
								([...qualifiersOf(b.value)].some(earlier) || fixed(b.value))
						)
		if (stored !== undefined && atTid !== undefined) {
			take(atTid.conjunct)
			const self = this.#declared(here, written, alias, here.depth, place, otherReads)
			return {
				source: {
					kind: "read",
					table: source.table,
					alias,
					access: { kind: "tid", at: this.expr(atTid.value, self) }
				},
				step: this.#stepOf(entry, ons, self),
				item: { alias, scan: { kind: "tid" } },
				method: "nestedLoop",
				appended: []
			}
		}
		/**
		 * Each containment of a scalar column of the read in a range bound before its scan, one its level fixes or an
		 * earlier item drives, beside the range of the column it is (`containedBounds`), which takes its place in its
		 * pool, so the range it is binds the read as any range bound there does.
		 */
		const contained =
			table === undefined
				? []
				: pools.flat().flatMap((c) => {
						const bounds = containedBounds(c, written, table, before)
						return bounds === undefined ? [] : [{ conjunct: c, bounds }]
					})
		for (const { conjunct, bounds } of contained) {
			take(conjunct, bounds[0], bounds[1])
		}
		/**
		 * The one range of the read past its bindings at terms bound before its scan (`rangedOf`, `before`): a probe's past
		 * its equalities, its index condition after them, so a range an earlier item drives makes the read a probe as a
		 * driven equality does, each of its terms then a parameter of the probe's scan.
		 */
		const range =
			table === undefined
				? undefined
				: rangedOf(table, written, pools.flat(), bindings, before, offered)
		/**
		 * Whether the read is a probe, decided by its own conditions alone (`stated`, `owned`), never a world view reader's
		 * restrictions, which change how a read is reached and never the levels it makes (Binder `#world`): its own range
		 * or its own bindings' reach (`reachOf`), past a roster's code, at terms an earlier item drives.
		 */
		const ownRange =
			!isNonEmpty(restricted) || table === undefined
				? range
				: rangedOf(table, written, stated.flat(), owned, before, offered)
		/**
		 * The read split into seeks (Split), the UNION ALL of them a derived table under the read's alias, every column the
		 * statement names of it its own: PostgreSQL's append relation of them at the read's level, LATERAL where a seek
		 * reads an earlier item (`drives`, a driven split's, `drivenSplit`), so each seek is a probe of its range for each
		 * driving row.
		 */
		const splitRead = (split: Split): BoundEntry => {
			for (const c of split.taken) {
				take(c)
			}
			/**
			 * The take each seek states where its level orders this read's rows alone (OrderIntent `take`, `seekTake`), no
			 * world view's reader restricting the read, and its ORDER BY reads the read and values its level fixes alone
			 * (`seekOrders`): each seek is its own ORDER BY and LIMIT of its own (sql/ast.ts AccessTag), every condition of
			 * the read its own beside the split's, none left above the seeks, so each seek's first k rows are those of its
			 * part of the read and its walk stops once they are out, and the level's take merges them (PostgreSQL's Merge
			 * Append of the seeks' Limits). None else: the seeks read every row of their parts, which the level sorts.
			 */
			const ownAlias = (a: string): boolean => a === written || enclosing(a)
			const taking =
				order?.take !== undefined &&
				!isNonEmpty(restricted) &&
				order.orderBy.every((item) => seekOrders(item, ownAlias))
					? { tag: order.tag, orderBy: order.orderBy, limit: order.take }
					: undefined
			const rest =
				taking === undefined ? [] : stated.flat().filter((c) => freeQualifiersOf(c).has(written))
			for (const c of rest) {
				take(c)
			}
			const delivered = isNonEmpty(delivers) ? delivers : [split.column]
			const targets = delivered.map((c, at) => targetAs(col(written, c), `c${String(at + 1)}`))
			this.#delivered.set(alias, {
				kind: "generated",
				names: new Map(delivered.map((c, at) => [c, `c${String(at + 1)}`]))
			})
			/**
			 * Each seek reads the table as a source of its own, which no restriction keys: a seek is read through its
			 * wrapper, fenced (`armed`), which PostgreSQL pushes no qual past, so a world view reader's restriction is a
			 * filter above the seeks, never a condition of their reads.
			 */
			const seek = (conditions: ReadonlyArray<Expr>): SetOperand => {
				const read = core(targets, [{ ...source }], [...conditions, ...rest])
				return taking === undefined
					? read
					: {
							...operandSelect(read),
							orderBy: taking.orderBy,
							limit: accessed(taking.tag, taking.limit)
						}
			}
			const seeks: Extract<FromSource, { readonly kind: "derived" }> = {
				kind: "derived",
				query: operandSelect(operandUnionAll(mapNonEmpty(split.seeks, seek))),
				alias: written,
				lateral: split.seeks.some((s) => s.some(drives))
			}
			const on = allOf(ons)
			return this.derivedEntry(
				entry.join === "on" || entry.join === "left"
					? { join: entry.join, source: seeks, on }
					: { join: entry.join, source: seeks },
				seeks,
				delivered,
				place,
				where,
				here,
				outer,
				alias
			)
		}
		/**
		 * The read split around the points its `<>`s exclude its column at, one an earlier item drives among them
		 * (`drivenSplit`): each seek a probe of its gap's B-tree range for each driving row, never a whole read a nested
		 * loop filters by the `<>` after joining (Law 2).
		 */
		const driven =
			table === undefined || table.kind === "session" || isNonEmpty(restricted)
				? undefined
				: drivenSplit(
						table,
						written,
						stated.flat(),
						bindings,
						ownRange === undefined ? { kind: "unranged" } : { ...ownRange, kind: "ranged" },
						before,
						drives
					)
		if (driven !== undefined) {
			this.#ownRows.set(alias, "sought")
			return splitRead(driven)
		}
		if (
			table !== undefined &&
			table.kind !== "session" &&
			(ownRange !== undefined || reachOf(table, columnsOf(owned)) !== "few") &&
			[...owned.map((b) => b.conjunct), ...(ownRange?.conjuncts ?? [])].some(drives)
		) {
			this.#ownRows.set(alias, holdsKey(table, new Set(columnsOf(owned))) ? "one" : "sought")
			return this.probeEntry(
				entry,
				source,
				table,
				bindings,
				range === undefined ? { kind: "bindings" } : { kind: "range", range },
				ons,
				where,
				here,
				alias,
				delivers,
				take
			)
		}
		/**
		 * The read's own Allen relation an earlier item drives (`drivenAllen`): a range operator range_ops serves with the
		 * read's range column against a term that reads an earlier item, so the read is a probe of that item's row through
		 * its GiST index, as a range an earlier item drives makes it one through its B-tree.
		 */
		const allen =
			table === undefined || table.kind === "session"
				? undefined
				: drivenAllen(table, written, stated.flat(), before, drives)
		if (table !== undefined && allen !== undefined) {
			this.#ownRows.set(alias, "sought")
			return this.probeEntry(
				entry,
				source,
				table,
				bindings,
				{ kind: "allen", ...allen },
				ons,
				where,
				here,
				alias,
				delivers,
				take
			)
		}
		const self = this.#declared(here, written, alias, here.depth, place, otherReads)
		/**
		 * How the read reaches its rows under `intent`, the index order its level's LIMIT states of it, if any: its access
		 * (`#classified`); the access its own conjuncts give it, the restrictions a world view's reader puts on it aside,
		 * what shapes the read, a split into seeks or none, as its installation bound it, so a restriction changes the
		 * access path of the read the installed text holds and never its levels (Binder `#world`, the minted names); the
		 * points of the column its access is split at (`pointedOf`, `excludedPoints`), each its bounds hold out
		 * (`outsideRange`) a `<>` they imply, the others the points the read is split around; and the read split into
		 * seeks (Split), as its own conjuncts shape it, each seek through one index, its index condition that index's
		 * alone:
		 * - a range or a walk around the points its level's conjuncts also exclude its column at, `<>` a value the level
		 *   fixes (`pointSplit`): the column's values the read reaches are its bounds' minus the points, k points k + 1
		 *   disjoint ranges, each one seek of the index the read asks, its equalities, its bounds and its gap's its index
		 *   condition alone (a float's range split around 0 is `k < 0` beside `k > 0`, excluding -0 as `k <> 0` does,
		 *   since -0 = 0), each gap's walk starting at its gap's bound; the excluded points no filter of any scan reads,
		 *   where one scan read the column in its index condition and again in its filter, or one walk passed each entry
		 *   at a point, each read and discarded (Law 2);
		 * - a read no one index serves, a range beside an OR that reads a column it binds, or a walk beside an OR that
		 *   reads the read, of an OR of its conditions each of whose arms one index holds whole beside the range or the
		 *   walk's equalities (`#armed`), a seek of each arm beside the arms before it excluded.
		 * The read is the UNION ALL of the seeks, a derived table under the read's alias, every column the statement names
		 * of it its own, PostgreSQL's append relation of them at the read's level.
		 */
		const reach = (intent: OrderIntent | undefined) => {
			const access: OneAccess =
				table === undefined
					? { kind: "whole" }
					: this.#classified(
							table,
							written,
							pools,
							bindings,
							enclosingIn(here),
							intent,
							offered,
							this.#licensedIn(pools.flat())
						)
			const shaping: OneAccess =
				table === undefined || !isNonEmpty(restricted)
					? access
					: this.#classified(
							table,
							written,
							stated,
							owned,
							enclosingIn(here),
							intent,
							offered,
							this.#licensedIn(stated.flat())
						)
			const pointed =
				table === undefined
					? undefined
					: pointedOf(table, written, shaping, stated.flat(), enclosing)
			const points =
				pointed === undefined
					? []
					: excludedPoints(stated.flat(), written, pointed.column, table, fixed).map((p) => ({
							...p,
							outside: outsideRange(p.value, pointed.bounds, written, pointed.column)
						}))
			const excluded = points.filter((p) => !p.outside)
			const split: Split | undefined =
				table === undefined
					? undefined
					: pointed !== undefined && isNonEmpty(excluded)
						? pointSplit(pointed.kept, pointed.column, excluded, written)
						: (this.#armed(table, written, stated, enclosingIn(here), shaping) ??
							(this.#unordered.has(alias)
								? this.#seekSplit(table, written, stated, owned, enclosingIn(here), offered)
								: undefined))
			/**
			 * The search document's match the read reads alone where its own conjuncts make it one beside another
			 * conjunct reading the read (`shaping`, as its installation bound it, so a world view reader's restriction that
			 * keys the read never changes its levels): a level of its own, a fenced derived table under the read's alias
			 * delivering every column the statement names of it, each under its own name, its other conjuncts above it. A
			 * bitmap heap scan's advice names no index (pg_plan_advice's README), and PostgreSQL ANDs into a bitmap every
			 * index a restriction of the relation matches (indxpath.c choose_bitmap_and), so a read whose level also held its
			 * filters was free to range them through a B-tree beside the GIN index, as matching's read of Lesson ranged its
			 * subject's grades through ofSubject's (subject, grade) index, every lesson of the subject a read of that index;
			 * fenced, the bitmap's one restriction is the match, which only the GIN index serves, and the read touches its
			 * descent and the heap pages of its matches alone.
			 */
			const apart =
				shaping.kind === "search" &&
				stated.flat().some((c) => c !== shaping.conjunct && qualifiersOf(c).has(written))
					? shaping.conjunct
					: undefined
			/**
			 * A page's walk of its order's index (`pageWalksPast`), always: a level of its own, a derived table under the
			 * read's alias whose conditions are the walk's alone, its equalities, the bounds of where it starts and each
			 * comparison its index tests (`walkHeld`), its rows every one in the level's order under a LIMIT no read reaches
			 * (`unreachedLimit`), its level's other conjuncts, a range its walk does not start at, an existence test of each
			 * key, a filter of its own row, above it with the level's ORDER BY and LIMIT. Unfenced, each of them was a bet on
			 * the generic plan's price of its share, the walk or a scan of every key filtered and sorted. PostgreSQL pulls no
			 * such query up (prepjointree.c is_simple_subquery) and pushes no condition past its LIMIT (allpaths.c
			 * subquery_is_pushdown_safe), so no index of the range serves the read; its own LIMIT, whose count planning cannot
			 * read, plans it for a tenth of its rows whatever its reader asks, the walk the cheaper read of that share wherever
			 * the index's entries cost less than the heap's pages. Its level keeps its ORDER BY, which the walk's order
			 * already holds, so no Sort is planned above it and a reader of the level that orders by its columns reads that
			 * order (subquery pathkeys, which a level of no ORDER BY drops), and a join the level makes of it (an anti join of
			 * a NOT EXISTS) is sorted again where it emits rows in another order. Under the level's LIMIT the walk stops once
			 * k rows pass it, each entry it passes read by this window alone, the next starting past its anchor.
			 */
			const walk =
				table !== undefined &&
				intent !== undefined &&
				shaping.kind === "ordered" &&
				pageWalksPast(intent, written, enclosing)
					? {
							order: intent,
							conjuncts: [
								...shaping.eq.map((b) => b.conjunct),
								...walkHeld(
									table,
									written,
									shaping,
									stated.flat(),
									enclosing,
									ownRange === undefined || walksFrom(shaping, ownRange.key)
										? []
										: ownRange.conjuncts
								)
							]
						}
					: undefined
			return { access, shaping, points, split, apart, walk }
		}
		/**
		 * The read as its level's index order reaches it (`reach`), but where that is a take's walk no condition of its read
		 * bounds (`unboundedWalk`), which no split takes, beside a condition its scan reads as a filter of each entry
		 * (`#walkFilter`): such a walk reads every entry the filter rejects before k rows are out, as many as its index
		 * holds, where the page law holds the take's walk to the rows its own conditions admit, the k it returns where its
		 * filter tests its own row, 2 × (h + k) pages (test/pg/physical/page-law.ts ownKey, admitted); so the walk is
		 * refused, and the read is reached as no order shapes it, its rows sorted above it. A walk whose filter is an
		 * existence test alone walks: it tests the rows its own conditions admit, which the law pays. Read whole, the scan
		 * reads at most the heap's pages, the bound of a scan asked every row; through its partial index (`predicate`),
		 * every row it admits and no other; split, each seek through its index (TAKE-WALK-OTHER-BOUNDS in
		 * docs/open-work.md). A walk its conditions bound keeps its filter: read in no order, the range they bound reads
		 * each entry the filter rejects as well, and sorts every row it keeps, where the walk stops once k rows are out. A
		 * page walks, fenced (`walk`): a scan of every row the filter rejects reads each as the walk does, and sorts the
		 * rest, where the walk stops once k rows are out.
		 */
		/**
		 * A session table's read is whole, always (SessionTable): it holds no index, so its equalities stay its level's
		 * join clauses, which hash it, and its own conditions filter its one sequential scan.
		 */
		const sessionRead = {
			access: { kind: "whole" },
			shaping: { kind: "whole" },
			points: [],
			split: undefined,
			apart: undefined,
			walk: undefined
		} as const satisfies ReturnType<typeof reach>
		const ordered = table?.kind === "session" ? sessionRead : reach(order)
		const { access, shaping, points, split, apart, walk } =
			table !== undefined &&
			table.kind !== "session" &&
			ordered.walk === undefined &&
			ordered.split === undefined &&
			unboundedWalk(table, written, ordered.access, pools.flat(), enclosing) &&
			this.#walkFilter(table, written, pools.flat(), stated.flat(), classes, enclosing)
				? reach(undefined)
				: ordered
		this.#ownRows.set(alias, accessRows(shaping))
		const after = this.#rowsAfter.get(written) ?? new Set<string>()
		const unboundAfter =
			table === undefined || table.kind === "session" || shaping.kind !== "whole" || this.#whole
				? undefined
				: btreeBindings(untaken, written, table).find(
						(b) =>
							b.op === "=" &&
							btreeColumn(table, b.column)?.holds === "many" &&
							[...freeQualifiersOf(b.value)].some((a) => after.has(a))
					)
		if (table !== undefined && unboundAfter !== undefined) {
			const unread = `a keyed read of ${table.relation} as ${written} read whole before the rows that bind its ${unboundAfter.column}, beside an equality no index serves: a missed index`
			this.#missed.add(unread)
		}
		for (const p of points.filter((q) => q.outside)) {
			take(p.conjunct, ...foldedText(true, [p.conjunct]))
		}
		if (split !== undefined) {
			return splitRead(split)
		}
		if (walk !== undefined) {
			for (const c of walk.conjuncts) {
				take(c)
			}
			const [t0, ...ts] = delivers.map((c) => targetAs(col(written, c), c))
			const walked: OperandSelect = {
				...operandSelect(
					core(
						t0 === undefined ? [targetAs(lit.int(1, types.integer), "one")] : [t0, ...ts],
						[{ ...source }],
						walk.conjuncts
					)
				),
				orderBy: walk.order.orderBy,
				limit: unreachedLimit()
			}
			return {
				source: {
					kind: "derived",
					query: this.query(walked, outer, { kind: "named", name: alias }),
					alias,
					lateral: false
				},
				step: this.#stepOf(entry, ons, self),
				item: { alias, scan: { kind: "rows" } },
				method: "set",
				appended: []
			}
		}
		/**
		 * A read its level reads in no order of its own (`#unordered`) at a seek led by few-valued keys alone (`fewKeyWalkOrder`): its
		 * index's range walked in the index's order inside a derived table, every condition of the read in it, under a
		 * LIMIT of the largest bigint, which no read reaches, stated as a scalar sub-select PostgreSQL plans as an
		 * InitPlan, so planning reads no count. A generic plan estimates the seek's equality at the share of one of the
		 * key's few values (selfuncs.c var_eq_non_const, 1/n_distinct), the same for every value, so the plain read
		 * races a sequential scan of every value's rows by that share and the visibility map. The LIMIT whose count
		 * planning cannot read makes PostgreSQL plan the walk for a tenth of its rows (planner.c preprocess_limit) and
		 * charge each path its startup and a tenth of its run (pathnode.c adjust_limit_rows_costs): a scan in no order
		 * pays a Sort of every row it keeps before its first row, its whole cost, where the walk of the index that holds
		 * the order pays a descent and a tenth of its range, so the range is read whatever the statistics state, and its
		 * level reads every row of it, as it states them.
		 */
		const setRead = this.#unordered.get(alias)
		const walkOrder =
			table === undefined || table.kind === "session" || restricted.length > 0 || setRead === undefined
				? undefined
				: fewKeyWalkOrder(table, shaping, own, setRead)
		if (walkOrder !== undefined) {
			const conjuncts = stated.flat()
			for (const c of conjuncts) {
				take(c)
			}
			const [t0, ...ts] = delivers.map((c, at) => targetAs(col(written, c), `c${String(at + 1)}`))
			this.#delivered.set(alias, {
				kind: "generated",
				names: new Map(delivers.map((c, at) => [c, `c${String(at + 1)}`]))
			})
			const walked: OperandSelect = {
				...operandSelect(
					core(
						t0 === undefined ? [targetAs(lit.int(1, types.integer), "c1")] : [t0, ...ts],
						[{ ...source }],
						conjuncts
					)
				),
				orderBy: walkOrder.map((c) => asc(col(written, c))),
				limit: unreachedLimit()
			}
			return {
				source: {
					kind: "derived",
					query: this.query(walked, outer, { kind: "named", name: alias }),
					alias,
					lateral: false
				},
				step: this.#stepOf(entry, ons, self),
				item: { alias, scan: { kind: "rows" } },
				method: "set",
				appended: []
			}
		}
		if (apart !== undefined) {
			/**
			 * The seek gates of the read (`#gateConjuncts`) go with its match: the seek that licensed its trigrams is a
			 * condition of the fenced level that reads them, so its binding reads the match gated, never split by the seek
			 * again, and PostgreSQL tests the gate above the bitmap's heap scan.
			 */
			const seekGates = this.#gateConjuncts(stated.flat())
			for (const c of [apart, ...seekGates]) {
				take(c)
			}
			const [t0, ...ts] = delivers.map((c) => targetAs(col(written, c), c))
			const matchedAlone = operandSelect(
				core(
					t0 === undefined ? [targetAs(lit.int(1, types.integer), "one")] : [t0, ...ts],
					[{ ...source }],
					[apart, ...seekGates]
				)
			)
			return {
				source: {
					kind: "derived",
					query: this.query(fenced(matchedAlone, this.#fence), outer, {
						kind: "named",
						name: alias
					}),
					alias,
					lateral: false
				},
				step: this.#stepOf(entry, ons, self),
				item: { alias, scan: { kind: "rows" } },
				method: "set",
				appended: []
			}
		}
		/** A conjunct the read binds or matches, moved out of its level into the read, read under the read's alias. */
		const moved = (conjunct: Expr): Expr => {
			take(conjunct)
			return this.expr(conjunct, self)
		}
		/**
		 * The predicate of the partial index the read asks (requests.ts AccessIndexRequest `predicate`), in a binding that
		 * plans an index of each read (`#planning`): its own conditions that its access binds none of and that are
		 * conditions of its row alone PostgreSQL holds as stated (`rowConjuncts`), each its level's conjunct still, which
		 * PostgreSQL reads the read's scan by; none where its access binds a key whole, whose own index finds its one row
		 * at each value.
		 */
		const binds = accessConjuncts(access)
		const predicate =
			table === undefined ||
			!this.#planning() ||
			holdsKey(
				table,
				new Set(bindings.filter((b) => binds.includes(b.conjunct)).map((b) => b.column))
			)
				? undefined
				: predicateOf(
						table,
						written,
						rowConjuncts(
							table,
							written,
							stated.flat().filter((c) => !binds.includes(c)),
							classes()
						),
						this.#catalog
					)
		/** The read's search, of the partial index of its predicate where it has one. */
		const asked = (search: IndexSearch<AccessIndexRequest>): IndexSearch<AccessIndexRequest> =>
			predicate === undefined
				? search
				: { ...search, index: { ...search.index, rows: { kind: "partial", predicate } } }
		const sought = (fixing: ReadonlyArray<Binding>): ReadonlyArray<SeekBinding> =>
			fixing.map((b) => ({ column: b.column, condition: moved(b.conjunct) }))
		const read = (levelAccess: LevelAccess): FromSource => ({
			kind: "read",
			table: source.table,
			alias,
			access: levelAccess
		})
		/**
		 * The read through an index scan of `search`, its access `levelAccess`: never a search document's match, which its
		 * GIN index serves by a bitmap alone (`case "search"`).
		 */
		const indexed = (
			levelAccess: Exclude<LevelAccess, { readonly kind: "search" }>,
			search: IndexSearch<AccessIndexRequest>
		): { readonly source: FromSource; readonly scan: PlanItem<AccessIndexRequest>["scan"] } => ({
			source: read(levelAccess),
			scan: { kind: "index", ...asked(search), needs }
		})
		/** A seek bound at a walked row whose index the statement's shape carries (`#walkedKey`), fenced at that key. */
		const walkedKey =
			table === undefined || access.kind !== "seek"
				? undefined
				: this.#walkedKey(table, written, access.eq, here)
		if (table !== undefined && access.kind === "seek" && walkedKey !== undefined) {
			return this.#keyFenced(
				source,
				walkedKey,
				{ kind: "index", ...asked(searchOf(table, access)), needs },
				this.#stepOf(entry, ons, self),
				here,
				alias,
				delivers,
				pools,
				take
			)
		}
		const bound = ((): {
			readonly source: FromSource
			readonly scan: PlanItem<AccessIndexRequest>["scan"]
		} => {
			if (table === undefined) {
				return systemCatalog(source.table)
					? { source: read({ kind: "whole" }), scan: { kind: "catalog" } }
					: defect(
							`the read of ${source.table.schema}.${source.table.name}, a table the catalog holds (physical/access/catalog.ts installCatalog)`
						)
			}
			/** The read through the one index search `served` makes (`searchOf`), a search document's match's none. */
			const through = (
				levelAccess: Exclude<LevelAccess, { readonly kind: "search" }>,
				served: Searched
			) => indexed(levelAccess, searchOf(table, served))
			switch (access.kind) {
				case "whole": {
					this.#keyedWhole(table, pools.flat(), written, (q) => earlier(q) || enclosingIn(here)(q))
					/**
					 * A whole read of a predicate reads every row it admits and no other, through the partial B-tree of its
					 * table's first key (AccessUse `predicate scan`); a table of no key, the judge's marker, has none.
					 */
					const key = keysOf(table).find(isNonEmpty)
					return predicate === undefined || key === undefined
						? { source: read({ kind: "whole" }), scan: { kind: "seq" } }
						: indexed(
								{ kind: "whole" },
								searchAt(
									keyedRequest(table, "btree", unbound(ascending(key)), "predicate scan"),
									[],
									[]
								)
							)
				}
				case "seek": {
					const [b0, ...bs] = sought(access.eq)
					if (b0 === undefined) {
						return defect("a seek binding a column at least")
					}
					return through({ kind: "seek", bound: [b0, ...bs] }, access)
				}
				case "row": {
					for (const b of access.eq) {
						take(b.conjunct)
					}
					const valueOf = (column: string): Expr =>
						this.expr(
							defined(
								access.eq.find((b) => b.column === column),
								`the binding of ${column}, a column of the row`
							).value,
							self
						)
					return through(
						{
							kind: "row",
							type: access.type,
							columns: access.columns,
							values: mapNonEmpty(access.columns, valueOf)
						},
						access
					)
				}
				case "ordered":
					return through(
						{
							kind: "ordered",
							bound: sought(access.eq),
							leading: access.leading,
							order: access.order,
							use: access.use
						},
						access
					)
				case "nearest":
					return through({ kind: "nearest", column: access.column }, access)
				case "range": {
					const [c0, ...cs] = access.conjuncts
					return through(
						{
							kind: "range",
							bound: sought(access.eq),
							column: access.key.column,
							conditions: [moved(c0), ...cs.map(moved)],
							use: access.use
						},
						access
					)
				}
				case "allen":
					return through(
						{
							kind: "allen",
							bound: sought(access.eq),
							column: access.column,
							condition: moved(access.conjunct)
						},
						access
					)
				case "network":
					return through(
						{
							kind: "network",
							bound: [],
							column: access.column,
							condition: moved(access.conjunct)
						},
						access
					)
				case "search": {
					/**
					 * The read of a search document's match, the condition its Bitmap Heap Scan reads, its bitmap built by its
					 * GIN index's one search (`searchOf`, PlanScan `bitmap`).
					 */
					const match = read({
						kind: "search",
						columns: mapNonEmpty(access.matches, (m) => m.column),
						condition: moved(access.conjunct)
					})
					return {
						source: match,
						scan: { kind: "bitmap", searches: mapNonEmpty(searchesOf(table, access), asked), needs }
					}
				}
			}
		})()
		return {
			source: bound.source,
			step: this.#stepOf(entry, ons, self),
			item: { alias, scan: bound.scan },
			method: "set",
			appended: []
		}
	}

	/**
	 * Whether a walk of `table`, written `written`, reads a conjunct of `conjuncts` as a filter of each entry it passes
	 * (Binder `tableEntry`): a conjunct of the read's own row and values its level fixes alone, those of the relations
	 * `enclosing` holds, that no partial index of the read's predicate holds (`rowConjuncts` of its own conjuncts
	 * `stated`, where the binding asks one, `#planning`). An existence test (`exists`, an EXISTS or a NOT EXISTS) is no
	 * such filter: it tests each row the walk reaches against another relation's rows, as a SubPlan of the walk's filter
	 * (Binder `#renamerUnder` `existing`) or, for some NOT EXISTS, as an anti join whose outer input the walk is
	 * (`#anti`), and every plan of the read tests each row its own conditions admit, so the walk pays for exactly the
	 * rows the test must read (test/pg/physical/page-law.ts `admitted`, `ownKey` under a Limit).
	 */
	#walkFilter(
		table: BindTable,
		written: string,
		conjuncts: ReadonlyArray<Expr>,
		stated: ReadonlyArray<Expr>,
		classes: () => LevelClasses,
		enclosing: (a: string) => boolean
	): boolean {
		const held = this.#planning() ? rowConjuncts(table, written, stated, classes()) : []
		return conjuncts.some(
			(c) =>
				c.kind !== "exists" &&
				freeQualifiersOf(c).has(written) &&
				ownRead(written, enclosing)(c) &&
				!held.includes(c)
		)
	}

	/**
	 * How a stored read reaches its rows (`tableEntry`) as its binding reaches it (`#reached`), its level's enclosing
	 * levels' relations `enclosing`, whose columns it fixes, `offered` the comparisons its level implies of it: through one
	 * index (`#oneAccess`), else whole.
	 */
	#classified(
		table: BindTable,
		written: string,
		pools: ReadonlyArray<ReadonlyArray<Expr>>,
		bindings: ReadonlyArray<Binding>,
		enclosing: (a: string) => boolean,
		order: OrderIntent | undefined,
		offered: ReadonlyArray<Expr>,
		licensed: ReadonlySet<number>
	): OneAccess {
		return this.#reached(
			table,
			this.#oneAccess(
				table,
				written,
				pools,
				bindings,
				fixedBy(enclosing),
				order === undefined
					? undefined
					: { ...order, walksPast: pageWalksPast(order, written, enclosing) },
				offered,
				licensed
			)
		)
	}

	/**
	 * A read of a call pattern's GIN matches split by the pattern's seek (SeekMint), where the read reaches its rows
	 * through those matches once the seek licenses them (`#oneAccess`, `trigrams`): its first condition, by its first
	 * match's column, whose matches (`ginMatchesOf`) read a pattern no condition of the read gates (`#gatesIn`), the first
	 * such pattern's seek minted (SeekMint `seekOf`); two seeks, each stating every condition of the read's own beside
	 * the gate, the seek's (`seekable`) and its negation (`unseekable`). PostgreSQL tests the gate once, above its seek's
	 * scan (createplan.c create_gating_plan), so one call runs exactly one seek: a Seekable pattern's, its read a Bitmap
	 * Heap Scan of the bitmap the trigram indexes' searches OR, its work bounded by the trigram candidates of every match
	 * (contrib/pg_trgm trgm_regexp.c createTrgmNFA); an Unseekable pattern's, its read the read the pattern's matches
	 * leave it, unchanged, since such a pattern extracts no trigram and its GIN search reads every entry of its index
	 * (trgm_gin.c gin_extract_query_trgm, GIN_SEARCH_MODE_ALL). None where the statement's placeholders are fixed
	 * (SeekMint `fixed`), where every pattern the read matches is gated, or where its seek would not read the read
	 * through those matches: its level's order, a key lookup or a search document's match reach it first. Its caller asks
	 * it only of a read its level reads in no order of its own (`#unordered`): an ordered level's read, a page's window
	 * or its whole read, reads its match as a filter of its walk (docs/open-work.md TRGM-PAGES).
	 */
	#seekSplit(
		table: BindTable,
		written: string,
		stated: ReadonlyArray<ReadonlyArray<Expr>>,
		owned: ReadonlyArray<Binding>,
		enclosing: (a: string) => boolean,
		offered: ReadonlyArray<Expr>
	): Split | undefined {
		const seeks = this.#seeks
		if (seeks.kind === "fixed") {
			return undefined
		}
		const conditions = stated.flat()
		const own = conditions.filter(ownRead(written, enclosing))
		const sided = this.#gatesIn(conditions)
		const [ungated] = own
			.flatMap((c) => {
				const matches = ginMatchesOf(c, written, table, fixedBy(enclosing), "trigrams")
				const patterns = new Set(
					(matches ?? []).flatMap((m) => (m.class === "trigrams" ? [m.pattern] : []))
				)
				const [pattern, ...others] = patterns
				return matches === undefined ||
					pattern === undefined ||
					isNonEmpty(others) ||
					!seeks.patterns.has(pattern) ||
					sided.has(pattern)
					? []
					: [{ conjunct: c, column: matches[0].column, pattern }]
			})
			.toSorted((x, y) => compareStrings(x.column, y.column))
		if (ungated === undefined) {
			return undefined
		}
		const gated = this.#classified(
			table,
			written,
			stated,
			owned,
			enclosing,
			undefined,
			offered,
			new Set([...this.#licensedIn(conditions), ungated.pattern])
		)
		if (gated.kind !== "search" || gated.conjunct !== ungated.conjunct) {
			return undefined
		}
		const gate: Expr = {
			kind: "param",
			slot: { placeholder: "value", number: seeks.seekOf(ungated.pattern) },
			type: types.boolean
		}
		return {
			taken: own,
			seeks: [
				[gate, ...own],
				[not(gate), ...own]
			],
			column: ungated.column
		}
	}

	/**
	 * A read no one index serves split by the arms of an OR of its conditions (Split), the arms PostgreSQL 19 reads an OR
	 * by (indxpath.c generate_bitmap_or_paths, build_paths_for_OR), each read by an index scan of its own: the first OR
	 * of `pools` read by its arms (`armsOf`), reading the read's columns and values its level fixes alone, each of whose
	 * arms reaches its rows through one index (`#oneAccess`), its conjuncts its own, the computed keys it compares the
	 * table's (`withComputedKeys`), its bindings their B-tree ones (`btreeBindings`), is served (`#reached`) and answers
	 * every conjunct of its arm that reads a row of the read (`wholly`), the conjuncts beside it read at the values it
	 * fixes (`besideArm`), one that reads no row a gate its seek states, which PostgreSQL tests once; an arm an OR of its
	 * own is a filter of its arm, never arms. An Allen mask's disjunct is such an arm. Its GiST descent reads one atom,
	 * and the disjunct's other atoms of the range recheck that descent's candidates (OneAccess `allen` `rechecks`), so
	 * its read is judged by its rows. A seek of each arm, its conjuncts and the ones it reads beside it, beside each arm
	 * before it excluded (`excludedArm`), so a row the OR admits is read once, by the first arm that holds it; its column
	 * the first its first arm's index condition binds. Each seek is read through the index its advice names
	 * (INDEX_SCAN), where a BitmapOr's heap scan names none (BITMAP_HEAP_SCAN), so the read is pinned to its arms'
	 * indexes by construction. An Append reads its members in turn (nodeAppend.c), so a take's first rows read the first
	 * arms alone; read through, a later arm reads the rows of the arms before it that its index condition matches and
	 * its exclusion discards, the seeks' work the sum of the arms' matches, at most k times the read's rows for k arms.
	 * None else, the read whole: an arm no index serves leaves its OR a filter of every row, and one its index serves in
	 * part, past an Allen relation's rechecks, reads the rows its filter removes, unbounded.
	 */
	#armed(
		table: BindTable,
		written: string,
		pools: ReadonlyArray<ReadonlyArray<Expr>>,
		enclosing: (a: string) => boolean,
		access: OneAccess
	): Split | undefined {
		const fixed = fixedBy(enclosing)
		const own = ownRead(written, enclosing)
		const beside = besideArms(table, written, access)
		const conditions = pools.flat().filter(own).filter(beside.arms)
		const [split] = conditions.flatMap((c): ReadonlyArray<Split> => {
			const arms = armsOf(c)
			const served = arms.flatMap((arm) => {
				const stated = [...besideArm(beside.conjuncts, arm, written, this.#uncast.typing), ...arm]
				const conjuncts = stated.filter((s) => qualifiersOf(s).has(written))
				return [
					this.#reached(
						table,
						this.#oneAccess(
							table,
							written,
							[conjuncts],
							btreeBindings(conjuncts, written, table),
							fixed,
							undefined,
							[],
							this.#licensedIn(conjuncts)
						)
					)
				]
					.filter(wholly(conjuncts))
					.filter((reached) => representable(table, reached))
					.map((reached) => ({ conjuncts: arm, stated, access: reached }))
			})
			return isNonEmpty(served) && served.length === arms.length
				? [
						{
							taken: [c, ...beside.conjuncts],
							seeks: mapNonEmpty(served, (arm, at) => [
								...arm.stated,
								...served.slice(0, at).map((before) => excludedArm(before.conjuncts))
							]),
							column: defined(
								searchesOf(table, served[0].access)[0].bound[0],
								"a column the first arm's index condition binds"
							)
						}
					]
				: []
		})
		return split
	}

	/**
	 * How a stored read reaches its rows through one index (`#classified`), each conjunct of `pools` classified by its
	 * operator and its column's kind (BindColumn), against a value its level fixes, but its equalities `bindings`, which
	 * no match reads (a range's `=` is its B-tree's equality, never an Allen relation), and the index order its level's
	 * LIMIT states of it (`order`), in this order of what reaches the fewest rows by construction:
	 * - its equalities where they hold a unique key whole, at one row (`seek`, a key lookup);
	 * - a search document's match (`search`), its rows those its query's lexemes hold, every row the read delivers among
	 *   them, its other conjuncts filters above them, the match a level of its own (`tableEntry`): the match drives its
	 *   read, and no index is asked of the relation for the filters beside it (docs/reads-and-writes.md "Full text search");
	 * - its level's index order: a take's or a page's ORDER BY of its B-tree columns past the ones its equalities fix,
	 *   after them (`ordered`), where the one range it would take below, if any, bounds where the walk starts
	 *   (`walksFrom`), or an approximate search's distance from a fixed vector (`nearest`), the equalities then filters;
	 * - a range's Allen relation, after its equalities through btree_gist (`range`), a range's own equality among them, as
	 *   range_ops' GiST class serves it, and a membership of none: a GiST
	 *   index searches no array (gist.c amsearcharray), so its scan reads `IN` or `= ANY` as a filter beside them; nor a
	 *   computed key's (`withComputedKeys`): a GiST index the plan creates keys columns alone, never an expression, so
	 *   its scan reads the key's equality as a filter beside them too, as it reads one of a column no GiST class serves,
	 *   which the index's entry leaves out (schema/representability.ts lookupEntry);
	 * - the one range past its equalities (`rangedOf`), of the column bounded on both sides first, then the least by name, where a
	 *   column it or they bind holds many values (`range`, a text column bounded on both sides a prefix search), as the
	 *   workload's access paths have always ranged a read, a computed key a B-tree entry holds among the columns
	 *   (`rangedKeyOf`), as a range's endpoint is (requests.ts rangeSubtype);
	 * - its equalities where one holds many values (`seek`);
	 * - a network's containment (`network`), the equalities filters;
	 * - else whole: no conjunct an index serves, or equalities of few values alone, a roster's share of the rows.
	 * A conjunct of any other operator is a filter, never an access.
	 */
	#oneAccess(
		table: BindTable,
		written: string,
		pools: ReadonlyArray<ReadonlyArray<Expr>>,
		bindings: ReadonlyArray<Binding>,
		fixed: (e: Expr) => boolean,
		order: OrderIntent | undefined,
		offered: ReadonlyArray<Expr>,
		licensed: ReadonlySet<number>
	): OneAccess {
		const conjuncts = pools.flat()
		const equal = new Set(bindings.map((b) => b.column))
		const reach = reachOf(table, columnsOf(bindings))
		const [b0, ...bs] = bindings
		const [r0, ...rs] = [...table.columns.keys()].filter((c) => equal.has(c))
		const bytesEqual = bindings.filter(
			(b): b is Equality => b.op === "=" && table.columns.get(b.column)?.kind === "bytes"
		)
		const [e0, ...es] = bytesEqual
		if (
			table.hashRow.kind === "typed" &&
			e0 !== undefined &&
			r0 !== undefined &&
			rs.length > 0 &&
			bytesEqual.length === bindings.length
		) {
			return {
				kind: "row",
				eq: [e0, ...es],
				columns: [r0, ...rs],
				type: table.hashRow.type([r0, ...rs])
			}
		}
		if (reach === "key" && b0 !== undefined) {
			return { kind: "seek", eq: [b0, ...bs], use: lookupUse(bindings, true, "equality lookup") }
		}
		const unmatched = conjuncts.filter((c) => !bindings.some((b) => b.conjunct === c))
		const matched = (kind: "allen" | "network") =>
			unmatched
				.flatMap((c) => {
					const m = matchOf(c, written, kind, table, servedOperand[kind])
					return m !== undefined && fixed(m.value) ? [{ conjunct: c, column: m.column }] : []
				})
				.toSorted((x, y) => compareStrings(x.column, y.column))[0]
		/** The read's GIN matches of `cls` (`ginMatchesOf`), a call pattern's where its seek gates the read (`licensed`). */
		const gin = (cls: GinClass): OneAccess | undefined =>
			unmatched
				.flatMap((c) => {
					const matches = ginMatchesOf(c, written, table, fixed, cls)
					return matches?.every((m) => m.class === "lexemes" || licensed.has(m.pattern)) === true
						? [{ kind: "search" as const, conjunct: c, matches }]
						: []
				})
				.toSorted((x, y) => compareStrings(x.matches[0].column, y.matches[0].column))[0]
		const lexemes = gin("lexemes")
		if (lexemes !== undefined) {
			return lexemes
		}
		if (order !== undefined) {
			const ordered = orderedOf(
				table,
				written,
				order,
				bindings,
				fixed,
				rangedOf(table, written, conjuncts, bindings, fixed, [])?.key
			)
			if (ordered !== undefined) {
				return ordered.kind === "ordered" ? { ...ordered, eq: bindings } : ordered
			}
		}
		const trigrams = gin("trigrams")
		if (trigrams !== undefined) {
			return trigrams
		}
		const allen = matched("allen")
		if (allen !== undefined) {
			return {
				kind: "allen",
				eq: bindings.filter((b) => b.op === "=" && !table.computed.has(b.column)),
				column: allen.column,
				conjunct: allen.conjunct,
				rechecks: conjuncts.filter(
					(c) =>
						matchOf(c.kind === "not" ? c.expr : c, written, "allen", table, isRangeOperator)
							?.column === allen.column
				)
			}
		}
		const ranged = rangedOf(table, written, conjuncts, bindings, fixed, offered)
		if (ranged !== undefined) {
			return { kind: "range", eq: bindings, ...ranged }
		}
		if (reach === "many" && b0 !== undefined) {
			return { kind: "seek", eq: [b0, ...bs], use: lookupUse(bindings, false, "equality lookup") }
		}
		const network = matched("network")
		return network === undefined
			? { kind: "whole" }
			: { kind: "network", column: network.column, conjunct: network.conjunct }
	}

	/**
	 * The equalities of a stored read of `table`, written `written`, that bind it at a walked row, where the statement's
	 * shape carries its index (core/advice.ts KeyCarrier `shape`): each `=` of a column of its own with a column of
	 * another stored read's row, a read the binding bound before it at its level or an enclosing one (`#ownRows`), the
	 * walked key a per-key test reads at; and the key of the table its columns lead (`order`), whose index the read walks
	 * (Binder `#keyFenced`). Only where another of its equalities reads the call's list (a relation parameter's rows,
	 * `#listRows`): a per-key test of the list's values, beside which an index of those values (the one a read driven by
	 * the list asks) competes; nor where no key of the table is led by a column the walked equalities bind, nor where the
	 * statement's shape does not carry the index.
	 */
	#walkedKey(
		table: BindTable,
		written: string,
		bindings: ReadonlyArray<Binding>,
		here: Env
	): WalkedKey | undefined {
		const walked = (qualifier: string): boolean => {
			const declared = here.relations.get(qualifier)
			return qualifier !== written && declared !== undefined && this.#ownRows.has(declared.alias)
		}
		const key = bindings.filter(
			(b): b is Equality =>
				b.op === "=" &&
				b.kind === "column" &&
				b.value.kind === "column" &&
				b.value.table !== undefined &&
				walked(b.value.table)
		)
		const listed = bindings.some((b) =>
			valuesOf(b).some((v) =>
				[...freeQualifiersOf(v)].some((q) => {
					const declared = here.relations.get(q)
					return declared !== undefined && this.#listRows.has(declared.alias)
				})
			)
		)
		const columns = new Set(key.map((b) => b.column))
		const order = keysOf(table).find(
			(k): k is NonEmptyReadonlyArray<string> => k[0] !== undefined && columns.has(k[0])
		)
		return this.#catalog.keyCarrier === "shape" && isNonEmpty(key) && listed && order !== undefined
			? { table, key, order }
			: undefined
	}

	/**
	 * A stored read bound at a walked row whose index the statement's shape carries (`#walkedKey`): a derived table of its
	 * table under the read's alias, delivering each column of the table its level reads of it under its own name (`readOf`), whose
	 * conditions are its walked equalities alone, read in the order of the key they lead under a LIMIT whose count
	 * planning cannot read, every other conjunct of the read its level's still. PostgreSQL pushes no condition past the
	 * LIMIT (allpaths.c subquery_is_pushdown_safe), so the only indexes its scan can plan on are those the walked key's
	 * columns are in, and the LIMIT makes it plan the read for a tenth of its rows (planner.c preprocess_limit), so a
	 * scan in no order pays a Sort of every row before its first where the walk of the key's index pays a descent and a
	 * tenth of the walked key's rows, whatever the statistics state (as `fewKeyWalkOrder`): the read reads the walked
	 * key's rows, never another's (core/advice.ts KeyCarrier). Its plan is the read's own, `scan`, as the advice that pins
	 * it states it where the advice carries it, so the index it requests is the read's whatever carries it.
	 */
	#keyFenced(
		source: Extract<FromSource, { readonly kind: "table" }>,
		walked: WalkedKey,
		scan: PlanItem<AccessIndexRequest>["scan"],
		step: Step,
		here: Env,
		alias: Alias,
		needs: ReadonlyArray<string>,
		pools: ReadonlyArray<ReadonlyArray<Expr>>,
		take: (conjunct: Expr) => void
	): BoundEntry {
		const inner = this.#alias(source.alias)
		const inside = withRelation(here, source.alias, inner, here.depth + 1, 0)
		const enclosing = enclosingIn(here)
		const [k0, ...ks] = mapNonEmpty(walked.key, (b): SeekBinding => {
			take(b.conjunct)
			return { column: b.column, condition: this.expr(b.conjunct, inside) }
		})
		const walk: OperandSelect = {
			...operandSelect(
				core(
					readOf(walked.table, source.alias, [k0.column, ...needs], pools.flat()).map((c) =>
						targetAs(col(inner, c), c)
					),
					[
						{
							kind: "read",
							table: source.table,
							alias: inner,
							access: { kind: "seek", bound: [k0, ...ks] }
						}
					],
					[]
				)
			),
			orderBy: mapNonEmpty(walked.order, (c) => asc(col(inner, c))),
			limit: rowCount(
				subquery(writtenSublink, () =>
					operandSelect(core([target(lit.int(int8Max, types.bigint))], [], []))
				)
			)
		}
		this.#levels.push({
			kind: "joins",
			name: { kind: "named", name: alias },
			parallelism: this.#parallelism,
			problem: { kind: "item", item: { alias: inner, scan } },
			appended: []
		})
		return {
			source: {
				kind: "derived",
				query: walk,
				alias,
				lateral: walked.key.some((b) => [...freeQualifiersOf(b.value)].some((q) => !enclosing(q)))
			},
			step,
			item: { alias, scan: { kind: "rows" } },
			method: "nestedLoop",
			appended: []
		}
	}

	/**
	 * A stored table an earlier item binds, as a probe: its access the one index search its scan makes per driving row
	 * (Served, `searchOf`), a join key's seek at its bindings, or, past bindings that hold no unique key whole, the range
	 * of `range` after them, every conjunct it takes moved into it, a `=` binding's as the probe's column, any other into
	 * its filter, read at its inner alias; under a LEFT JOIN its whole ON moved in, the step's ON then true; a key probe
	 * where its `=` bindings hold a unique key whole, else every row at them, none for a range alone, which its filter
	 * reaches; delivering every column the statement reads of it under its own name, its alias the table's, so every
	 * reference reads it as it read the table.
	 */
	probeEntry(
		entry: Entry,
		source: Extract<FromSource, { readonly kind: "table" }>,
		table: BindTable,
		bindings: ReadonlyArray<Binding>,
		past: PastBindings,
		ons: Array<Expr>,
		where: Array<Expr>,
		here: Env,
		alias: Alias,
		needs: ReadonlyArray<string>,
		take: (conjunct: Expr) => void
	): BoundEntry {
		/**
		 * A probe at its bindings alone bound at a walked row whose index the statement's shape carries (`#walkedKey`):
		 * fenced at that key, the rows of the other bindings' values, which drove it, testing the key's rows above it, so
		 * the key's rows are read once per walked row, never once per driving row.
		 */
		const [w0, ...ws] = bindings
		const walkedKey =
			past.kind === "bindings" && entry.join !== "left" && w0 !== undefined
				? this.#walkedKey(table, source.alias, bindings, here)
				: undefined
		if (walkedKey !== undefined && w0 !== undefined) {
			for (const c of entry.join === "on" ? ons.splice(0) : []) {
				where.push(c)
			}
			const keyed = holdsKey(table, new Set(columnsOf(bindings)))
			const seek: Served = {
				kind: "seek",
				eq: [w0, ...ws],
				use: lookupUse(bindings, keyed, "join key")
			}
			/** The partial index the probe asks, as its advised binding asks it (`held`, `predicate` below). */
			const sought = searchOf(table, seek)
			const own = accessConjuncts(seek)
			const rowHeld =
				keyed || !this.#planning()
					? []
					: rowConjuncts(
							table,
							source.alias,
							where,
							levelClasses([...own, ...where].flatMap(equalitiesIn), new Set([source.alias]))
						)
			const rowPredicate = predicateOf(table, source.alias, rowHeld, this.#catalog)
			return this.#keyFenced(
				source,
				walkedKey,
				{
					kind: "index",
					...sought,
					index:
						rowPredicate === undefined
							? sought.index
							: { ...sought.index, rows: { kind: "partial", predicate: rowPredicate } },
					needs
				},
				{ join: "cross" },
				here,
				alias,
				needs,
				[where, ons],
				take
			)
		}
		const written = source.alias
		const inner = this.#alias(written)
		const inside = withRelation(here, written, inner, here.depth + 1, 0)
		const equalities = bindings.filter((b) => b.op === "=")
		const columns = equalities.map((b): ProbeColumn => ({
			key: probedKeyOf(table, b.column),
			value: this.expr(b.value, here),
			schema: b.schema
		}))
		const keyed = holdsKey(
			table,
			new Set(columns.flatMap((c) => (c.key.kind === "column" ? [c.key.column] : [])))
		)
		const [b0, ...bs] = bindings
		const seek = (): Searched =>
			b0 === undefined
				? defect("a probe binding a column at least, ranging one or relating its range")
				: { kind: "seek", eq: [b0, ...bs], use: lookupUse(bindings, keyed, "join key") }
		const access: Searched =
			keyed || past.kind === "bindings"
				? seek()
				: past.kind === "range"
					? { kind: "range", eq: bindings, ...past.range }
					: {
							kind: "allen",
							eq: equalities.filter((b) => !table.computed.has(b.column)),
							column: past.column,
							conjunct: past.conjunct,
							rechecks: past.rechecks
						}
		const binds = accessConjuncts(access)
		for (const c of binds) {
			take(c)
		}
		const moved = entry.join === "left" ? ons.splice(0) : []
		const filter = [
			...binds.filter((c) => !equalities.some((b) => b.conjunct === c)),
			...moved
		].map((c) => this.expr(c, inside))
		for (const c of entry.join === "on" ? ons.splice(0) : []) {
			where.push(c)
		}
		/**
		 * The probe's own conditions of its row alone that PostgreSQL holds as stated (`rowConjuncts`), in a binding that
		 * plans an index of each read (`#planning`): a LEFT JOIN's of its ON, moved in whole, an inner join's of its level's
		 * conjuncts, each moved into its filter, so its scan reads it, below the probe's fence, judged in the classes of
		 * the equalities those and its bindings may hold over its row alone (`equalitiesIn`, `levelClasses`). Their
		 * conjunction is the predicate of the partial index it asks (requests.ts AccessIndexRequest `predicate`), which
		 * PostgreSQL proves by them; none for a key probe, whose own index finds its one row.
		 */
		const own = entry.join === "left" ? moved : where
		const held =
			keyed || !this.#planning()
				? []
				: rowConjuncts(
						table,
						written,
						own,
						levelClasses([...binds, ...own].flatMap(equalitiesIn), new Set([written]))
					)
		for (const c of held.filter((h) => !moved.includes(h))) {
			take(c)
			filter.push(this.expr(c, inside))
		}
		const predicate = predicateOf(table, written, held, this.#catalog)
		const search = searchOf(table, access)
		const delivered =
			needs.length > 0
				? needs
				: [...new Set(search.bound.flatMap((c) => probedColumns(probedKeyOf(table, c))))].toSorted()
		const [d0, ...ds] = delivered.map((c): DrivenColumn => ({ read: c, as: c }))
		if (d0 === undefined) {
			return defect("a probe delivering a column at least")
		}
		this.#levels.push({
			kind: "joins",
			name: { kind: "named", name: alias },
			parallelism: this.#parallelism,
			problem: {
				kind: "item",
				item: {
					alias: inner,
					scan: {
						kind: "index",
						...search,
						index:
							predicate === undefined
								? search.index
								: { ...search.index, rows: { kind: "partial", predicate } },
						needs: delivered
					}
				}
			},
			appended: []
		})
		return {
			source: {
				kind: "probe",
				table: source.table,
				inner,
				by: keyed ? { kind: "key", columns } : { kind: "rows", columns },
				filter,
				columns: [d0, ...ds],
				alias
			},
			step: entry.join === "left" ? { join: "left", on: lit.bool(true) } : { join: "cross" },
			item: { alias, scan: { kind: "rows" } },
			method: "nestedLoop",
			appended: []
		}
	}

	/**
	 * The plan of a read of the world view `view`, under the reference's alias `alias` (BindView `world`), which
	 * PostgreSQL plans apart under that alias: its body bound again under its view scope as its installation bound it, its
	 * text, its levels and every alias it mints its installation's by construction, its top level named by `alias`, each
	 * level of its own by the scope's name; and the name of the view it reads. Each qual of the read's level that
	 * PostgreSQL pushes past the barrier (`passesBarrier`), a leakproof comparison of the view's columns with values the
	 * level fixes, is a restriction of the table reads it reaches (`restrictionsPast`), which their access paths alone take
	 * (Binder `#restrictions`), never a conjunct of the body's text, which no reader changes. A statement that reads one
	 * world view whose body holds levels of its own twice reads it the second time through its second instance, and so
	 * on (WorldBinding `instance`), each bound under its own ordinal, so PostgreSQL, which names a level by its alias
	 * (planner.c choose_plan_name), names none twice, and the plan states each instance it reads past the first, which its
	 * installation creates (ReadPlan `instances`). A body whose binding mints other names than its installation's is an
	 * internal compiler error naming the view.
	 *
	 * The body is bound where PostgreSQL plans it, apart from its reader: it sees no relation of the reader's statement
	 * but those of the enclosing levels a pushed qual reads, each under a name of its own the body neither writes nor reads
	 * (`apartFrom`), the qual read through that name. So no reference of the body to an item of its own is read as the
	 * reader's relation of the same written name, before that item is bound or after, and no pushed qual's reference to an
	 * enclosing relation as an item of the body's.
	 */
	#world(
		entry: Entry,
		written: string,
		where: ReadonlyArray<Expr>,
		outer: Env,
		alias: Alias,
		view: WorldBinding
	): ObjectName {
		const ons = onConjuncts(entry)
		const pool = entry.join === "left" ? ons : [...where, ...ons]
		const enclosing = (a: string) => {
			const d = outer.relations.get(a)
			return d !== undefined && d.depth <= outer.depth
		}
		const query: OperandSelect = namedQuery(view.prepared, view.columns)
		const named = apartFrom(namesIn(query))
		/** The enclosing relations the pushed quals read, each under its name apart from the body's. */
		const relations = new Map<string, Declared>()
		const apart = (a: string): string => {
			const name = named(a)
			relations.set(
				name,
				defined(outer.relations.get(a), "an enclosing relation a pushed qual reads")
			)
			return name
		}
		/** The restrictions the pushed quals put on the body's table reads, by the read. */
		const restrictions = new Map<FromSource, Array<Expr>>()
		for (const c of pool) {
			if (
				!passesBarrier(c, written, view.leaky) ||
				![...qualifiersOf(c)].every((a) => a === written || enclosing(a))
			) {
				continue
			}
			const read = columnsRead(c, (x) =>
				x.table !== undefined && x.table !== written ? { ...x, table: apart(x.table) } : undefined
			)
			restrictionsPast(query, written, read, restrictions)
		}
		const apartEnv: Env = { relations, ctes: new Map(), depth: outer.depth }
		/** The types of the body's columns, which its binding reads its fixed columns by as its installation's did. */
		const typing = uncastComparisons(this.#catalog, (h) => new Transform(h).select(query)).typing
		/** The levels of the body bound under the view scope of `ordinal`, its minted names its installation's. */
		const levelsAt = (ordinal: number): ReadonlyArray<PlanLevel<AccessIndexRequest>> => {
			const scope = new ViewScope(ordinal)
			const nested = new Binder(
				scope,
				this.#catalog,
				this.#reads,
				{ hooks: identityHooks, typing },
				fixedSeeks
			)
			nested.#needs = neededBy((t) => {
				t.select(query)
				for (const restricting of restrictions.values()) {
					for (const c of restricting) {
						t.expr(c)
					}
				}
			})
			nested.#whole = this.#whole
			nested.#parallelism = this.#parallelism
			nested.#restrictions = restrictions
			nested.query(query, apartEnv, { kind: "named", name: alias })
			for (const missed of nested.#missed) {
				this.#missed.add(missed)
			}
			if (scope.minted() !== view.minted) {
				defect(
					`the world view ${view.name.schema}.${view.name.name}'s body bound again under its view scope mints ${scope.minted()} names, its installation's ${view.minted}`
				)
			}
			return nested.#unsettled().levels
		}
		const first = levelsAt(view.ordinal)
		if (first.length <= 1) {
			appendAll(this.#levels, first)
			return view.name
		}
		const key = nameKey(view.name)
		const k = (this.#worldReads.get(key) ?? 0) + 1
		this.#worldReads.set(key, k)
		if (k === 1) {
			appendAll(this.#levels, first)
			return view.name
		}
		const instance = view.instance(k)
		appendAll(this.#levels, levelsAt(instance.ordinal))
		this.#instances.push(instance.name)
		return instance.name
	}

	/**
	 * What a derived table's query, its reader's conjuncts pushed in (`pushedInto`), reaches of its rows at each row it is
	 * read at through its own keys and indexes (Reach), by declared facts alone: a core's, where every item of its level is
	 * a stored read reached by one index search at values that read only what its level fixes (a parameter, a literal, a
	 * reader's column) or the items already proven so, as a chain's step is read at its parent's row (`itemReach`: its `=`
	 * bindings' reach, reachOf, or an Allen relation or a containment a GiST or a B-tree index serves), or a derived table
	 * whose own query reaches its rows so (`#reach` of it, the conjuncts its reader pushed in among its own): `key` where
	 * one of them is reached at a whole unique key, the anchor the reader's row binds, else `many`; a UNION's or a UNION
	 * ALL's, the least of its arms', each reading its rows apart; a parenthesized query's, its body's. An item of any other
	 * kind (a CTE's scan, a function's rows), a stored read its bindings reach only at a roster's code or a boolean, or an
	 * INTERSECT or an EXCEPT, whose rows any arm's rows may remove, proves nothing (`few`). Read per row of its reader, the
	 * query reads at each row only the rows it pairs with it, through one search per item: at `key` from that row's one
	 * anchor row, at `many` from rows an index search reached before it.
	 */
	#reach(body: OperandBody): Reach {
		switch (body.kind) {
			case "select":
				return this.#reach(body.body)
			case "setOp":
				return body.op === "UNION" || body.op === "UNION ALL"
					? body.arms.map((arm): Reach => this.#reach(arm)).reduce(leastReach)
					: "few"
			case "core":
				return this.#coreReach(body)
		}
	}

	/** What a core reaches of its rows at each row its reader reads it at (`#reach`). */
	#coreReach(body: SelectCore): Reach {
		const entries = entriesOf(body.from)
		const items = writtenAliases(entries)
		const conditions = [...conjunctsOf(body.where), ...entries.flatMap(onConjuncts)]
		/**
		 * The items reached, first the query's derived tables, each reaching its rows as its own query does, whatever the
		 * rows before it.
		 */
		const reached = new Map<string, Reach>(
			entries.flatMap(({ source }) => {
				const reach = source.kind === "derived" ? this.#reach(source.query) : "few"
				return source.kind === "derived" && reach !== "few" ? [[source.alias, reach] as const] : []
			})
		)
		const fixed = fixedBy((a) => !items.has(a) || reached.has(a))
		/** How one index search reaches a stored read of the query at fixed values (Reach). */
		const itemReach = (alias: string, table: BindTable): Reach => {
			const equal = reachOf(
				table,
				btreeBindings(conditions, alias, table)
					.filter((b) => b.op === "=" && fixed(b.value))
					.map((b) => b.column)
			)
			return equal === "few" &&
				conditions.some((c) => {
					const m = matchOf(c, alias, "allen", table, servedOperand.allen)
					return (
						(m !== undefined && fixed(m.value)) ||
						containedBounds(c, alias, table, fixed) !== undefined
					)
				})
				? "many"
				: equal
		}
		/**
		 * The query's stored reads, each a round reaches where the rows reached before it fix its bindings, until a round
		 * reaches no more: each is reached once, so the rounds end, at most one per read.
		 */
		const stored = entries
			.flatMap(({ source }) => (source.kind === "table" ? [source] : []))
			.flatMap(({ table: name, alias }) => {
				const table = this.#stored(name)
				return table === undefined ? [] : [{ alias, table }]
			})
		for (let before = -1; reached.size > before;) {
			before = reached.size
			for (const { alias, table } of stored.filter((s) => !reached.has(s.alias))) {
				const reach = itemReach(alias, table)
				if (reach !== "few") {
					reached.set(alias, reach)
				}
			}
		}
		return [...items].every((a) => reached.has(a)) &&
			entries.every((e) => writtenOf(e.source) !== undefined)
			? [...reached.values()].includes("key")
				? "key"
				: "many"
			: "few"
	}

	/**
	 * A derived table's entry, its level reading its outputs by `columns`, position by position (its query's own names, or
	 * a split read's stored columns its seeks deliver as c<n>): each conjunct of its level that reads its columns beside values its place fixes, a
	 * parameter, a literal or an enclosing level's column, and that its query takes (`pushedInto`), pushed in first; its
	 * query as PostgreSQL plans it (`#derivedText`) bound as the members of the append relation PostgreSQL pulls up into
	 * its reader's level (`pulledUnion`), else as a level its alias names, fenced where PostgreSQL would pull it up. The
	 * table is LATERAL, read per row before it, where the lowering wrote it so or where conjuncts that also read earlier
	 * items of its level push in and the rows before it bound the work (EntryRows, the least bound of the entries before
	 * it): after entries of one row at most, at once; after entries an index search reached (`sought`), where its query
	 * reaches each row through its own indexes (`#reach` at `many`), so the work per row is the rows it pairs, never
	 * the rows it holds; after any entry read whole, where its query reaches one row per row at its keys (`#reach` at
	 * `key`), or through its own indexes (`#reach` at `many`) where a hash class does not serve every one of the
	 * conjuncts (`#hashes`), since a set join pairs its sides by a hash at its equalities alone and filters every other
	 * conjunct after joining, a binding no index condition holds (Law 2): a containment of a column of its query in an
	 * earlier item's range beside an equality a hash class serves is pushed into its stored read, a probe of that read's
	 * B-tree at the range it is (`containedBounds`), as a stored read's own containment is; or where a hash class serves
	 * none of the conjuncts (`#hashes`), which no set join could pair, so its one read per row is at them, never its
	 * whole rows read again for each; and then every conjunct reading
	 * earlier items is pushed in too: the table's decision, made once over every conjunct before any moves, so no
	 * conjunct's place among them decides whether it is pushed; one the lowering wrote to be read once a
	 * value of what it reads (sql/ast.ts Lateral) stays so while it reads only that (`reading`). Otherwise each stays the
	 * level's, a set join's condition, so the table is derived once and joined as a set (`levelJoins`), never derived
	 * again for each row before it, a CTE's scan or a fold over every row read once.
	 */
	derivedEntry(
		entry: Entry,
		source: Extract<FromSource, { readonly kind: "derived" }>,
		columns: ReadonlyArray<string>,
		place: number,
		where: Array<Expr>,
		here: Env,
		outer: Env,
		alias: Alias
	): BoundEntry {
		const written = source.alias
		const ons = onConjuncts(entry)
		/**
		 * The conjuncts that read the table at its level, as a stored read's are (`tableEntry` `stated`): a LEFT join's ON
		 * alone; else the level's WHERE and an inner join's ON, so a conjunct's place in the FROM's text decides nothing.
		 */
		const pools = entry.join === "left" ? [ons] : [where, ons]
		const earlier = earlierIn(here, place)
		const enclosing = enclosingIn(here)
		const folds = !(this.#scope instanceof ViewScope)
		/**
		 * Whether `c` reads the table beside values its place fixes and earlier items `admitted` names alone; of a table
		 * whose query reads a session table, the table alone (SessionTable): a conjunct reading another item pushed in
		 * would read the session table again for each of that item's rows, where it holds no index to probe.
		 */
		const sessioned = this.#readsSession(source.query)
		const placed = (c: Expr, admitted: (a: string) => boolean): boolean =>
			[...qualifiersOf(c)].every(
				(a) => a === written || (!sessioned && (enclosing(a) || admitted(a)))
			)
		/** The query with each conjunct `admitted` places pushed in, and the conjuncts pushed. */
		const pushing = (admitted: (a: string) => boolean) => {
			let query = source.query
			const pushed: Array<Expr> = []
			for (const c of pools.flat()) {
				const into = placed(c, admitted) ? pushedInto(query, written, columns, c, folds) : undefined
				if (into !== undefined) {
					query = into
					pushed.push(c)
				}
			}
			return { query, pushed }
		}
		const perRow = pushing(earlier)
		const joining = perRow.pushed.filter((c) => [...qualifiersOf(c)].some(earlier))
		/** What the entries before the table read, the least bound of them (EntryRows): one row, sought rows, or whole. */
		const before = [...here.relations].flatMap(([a, d]) =>
			earlier(a) ? [this.#rows.get(d.alias) ?? "whole"] : []
		)
		const driving: EntryRows = before.includes("whole")
			? "whole"
			: before.includes("sought")
				? "sought"
				: "one"
		const lateral =
			source.lateral !== false
				? source.lateral
				: joining.length > 0 &&
					(driving === "one" ||
						reachesAt(
							this.#reach(perRow.query),
							driving === "sought" || !joining.every(this.#hashes) ? "many" : "key"
						) ||
						!joining.some(this.#hashes))
		const { query, pushed } = lateral === false ? pushing(() => false) : perRow
		for (const pool of pools) {
			for (const c of pushed.filter((x) => pool.includes(x))) {
				pool.splice(pool.indexOf(c), 1)
			}
		}
		const widened = pushed.some((c) => [...qualifiersOf(c)].some(earlier))
		/** Read once a value of what it reads only where it reads what the lowering wrote it to (sql/ast.ts Lateral) and
		 * calls no VOLATILE function, whose calls a cache hit would skip; else per row before it. */
		const reading = lateral === "perValue" && (widened || callsVolatile(query)) ? true : lateral
		const step = this.#stepOf(
			entry,
			ons,
			this.#declared(here, written, alias, here.depth, place, otherReads)
		)
		const reads = reading === false ? outer : here
		const text = this.#derivedText(query)
		const appended = pulledUnion(text)
		const bound = appended
			? this.#bound(text, reads, undefined)
			: {
					query: this.query(fenced(text, this.#fence), reads, { kind: "named", name: alias }),
					items: []
				}
		return {
			source: { kind: "derived", query: bound.query, alias, lateral: reading },
			step,
			item: { alias, scan: { kind: "rows" } },
			method: reading === "perValue" ? reading : reading ? "nestedLoop" : "set",
			appended: bound.items
		}
	}

	/**
	 * An INSERT's alias under its new name and the env its arbitration and RETURNING read under: the table's own name
	 * kept, an AS a fresh alias bound in `env`.
	 */
	#insertAlias(alias: InsertAlias, env: Env): readonly [InsertAlias, Env] {
		if (alias.kind === "table") {
			return [alias, env]
		}
		const name = this.#alias(alias.name)
		return [{ kind: "as", name }, withRelation(env, alias.name, name, env.depth + 1, 0)]
	}

	/**
	 * An INSERT: its query read through one item of the scope's where it reads at its own level (`wrapped`), the
	 * INSERT's source being a level PostgreSQL pulls up into the INSERT's or names itself; its arbitration and RETURNING
	 * read under its target's new alias.
	 */
	insert(s: Insert, env: Env, name: PlanName): Insert {
		const { with: w, env: inner } = this.with(s.with, env)
		const [alias, own] = this.#insertAlias(s.alias, inner)
		const rename = this.renamer(own)
		const base = {
			kind: "insert",
			with: w,
			table: s.table,
			alias,
			onConflict: rename.onConflict(s.onConflict, s.table),
			returning: rename.targets(s.returning)
		} as const
		if (isValuesTarget(s)) {
			return {
				...base,
				columns: s.columns,
				source: {
					kind: "values",
					rows: mapNonEmpty(s.source.rows, (r) => this.renamer(inner).exprs(r))
				}
			}
		}
		const source = s.source
		return {
			...base,
			columns: s.columns,
			source: {
				kind: "query",
				query: this.setQuery(wrapped(source.query, false, this.#fence), inner, name)
			}
		}
	}

	/**
	 * A write's target and the items it reads beside it (an UPDATE's FROM, a DELETE's USING), at the write's level: the
	 * items first, in order, which never see the target; then the target: at the tuple id its own condition states it at
	 * (an owner's routine's, which holds the table's privileges); where those items bind it, through the index its
	 * bindings lead, the inner of a nested loop over them, each binding an index condition of its scan, so a statement
	 * served under a role reads no column its grants leave out, a tuple id, which PostgreSQL checks against the table's
	 * SELECT alone, among them (a column-granted query entry's writer, test/pg/live/errors), and no membership of a held
	 * CTE's keys that an equality to an item's row of the same CTE implies (`impliedBy`); else at its own bindings or
	 * whole.
	 */
	written(
		table: Extract<FromSource, { readonly kind: "table" }>["table"],
		written: string,
		items: ReadonlyArray<FromItem>,
		condition: ReadonlyArray<Expr>,
		env: Env,
		name: PlanName
	): {
		readonly alias: Alias
		readonly items: ReadonlyArray<FromItem>
		readonly where: ReadonlyArray<Expr>
		readonly env: Env
	} {
		const depth = env.depth + 1
		const where: Array<Expr> = [...conjunctsOf(condition)]
		let here: Env = { ...env, depth }
		const bound: Array<BoundEntry> = []
		const { ordered, ordering } = this.#levelEntries(
			entriesOf(items),
			where,
			[written],
			here,
			undefined
		)
		for (const [place, logical] of ordered.entries()) {
			const entry = logical
			const w = writtenOf(entry.source)
			const alias = this.#alias(w ?? "source")
			bound.push(this.entry(entry, place, where, here, env, alias, undefined, ordering))
			if (w !== undefined) {
				here = this.#declared(here, w, alias, depth, place, this.#onceRead(entry.source, here))
			}
		}
		const alias = this.#alias(written)
		const place = bound.length
		const earlier = earlierIn(here, place)
		/**
		 * What the target's scan has bound before it, read after every item of its level: a value of its level's items
		 * and enclosing levels' relations alone, a membership's of the enclosing levels' alone (ScanScope).
		 */
		const scan: ScanScope = {
			before: (e) => [...freeQualifiersOf(e)].every((a) => earlier(a) || enclosingIn(here)(a)),
			fixed: fixedIn(here)
		}
		/** The target's stored table, with a column for each computed key its condition equates (`withComputedKeys`). */
		const stored = this.#catalog.table(nameKey(table))
		const catalogTable =
			stored === undefined
				? undefined
				: withComputedKeys(stored, written, where, scan, this.#catalog)
		/**
		 * The target's tuple id its condition states equal to a value: one its level fixes (a PL variable, a parameter, an
		 * enclosing level's column) or an earlier item's column, so the target is read at that tid, one heap fetch a row by
		 * a TID condition of its scan, never through an index or whole: a stale row's DELETE in an upkeep's loop
		 * (physical/ddl/rules.ts removal), a unit delete's of the rows it removes (write/delete/unit.ts).
		 */
		const atTid =
			catalogTable === undefined
				? undefined
				: where
						.map((c) => bindingOf(c, written, catalogTable))
						.find((b): b is Equality => b?.op === "=" && b.column === tupleId)
		if (atTid !== undefined) {
			const tidRead: BoundEntry = {
				source: { kind: "read", table, alias, access: { kind: "whole" } },
				step: { join: "cross" },
				item: { alias, scan: { kind: "tid" } },
				method: "nestedLoop",
				appended: []
			}
			here = withRelation(here, written, alias, depth, place)
			const rename = this.renamer(here)
			const tidWhere = where.map((x) => rename.expr(x))
			this.#level(
				name,
				[...qualifiersOf(atTid.value)].some(earlier) ? [...bound, tidRead] : [tidRead, ...bound],
				tidWhere,
				[]
			)
			return { alias, items: fromOf(bound), where: tidWhere, env: here }
		}
		if (catalogTable !== undefined) {
			owedEqualities(catalogTable, written, where, scan)
		}
		const bindings = catalogTable === undefined ? [] : btreeBindings(where, written, catalogTable)
		const driven = bindings.filter(
			(b) => b.op === "=" && [...freeQualifiersOf(b.value)].some(earlier)
		)
		if (catalogTable !== undefined && driven.length > 0) {
			/**
			 * The target's bindings but each membership a driven equality implies (`impliedBy`), whose conjunct the write
			 * states as true (`foldedText`): the target is the inner of the nested loop over the items, read at the
			 * equality's value once an item's row, where the membership beside it in its index condition would read the
			 * array's every element again at each, its work the product of the items' rows and the held CTE's (a set join's
			 * DELETE .. USING and UPDATE .. FROM, write/probe.ts joinedAtKey).
			 */
			const implied = impliedBy(bindings, driven, written, here)
			for (const b of implied) {
				const at = where.indexOf(b.conjunct)
				if (at >= 0) {
					where.splice(at, 1, ...foldedText(true, [b.conjunct]))
				}
			}
			const kept = bindings.filter((b) => !implied.includes(b))
			const boundColumns = columnsOf(kept)
			const [b0, ...bs] = boundColumns
			if (b0 === undefined) {
				return defect("a write's target its driven bindings bind no column of")
			}
			here = withRelation(here, written, alias, depth, place)
			const rename = this.renamer(here)
			const drivenWhere = where.map((x) => rename.expr(x))
			this.#level(
				name,
				[
					...bound,
					{
						source: { kind: "read", table, alias, access: { kind: "whole" } },
						step: { join: "cross" },
						item: {
							alias,
							scan: {
								kind: "index",
								...searchAt(
									requestOf(
										catalogTable,
										[b0, ...bs],
										[],
										holdsKey(catalogTable, new Set(driven.map((b) => b.column)))
											? "key lookup"
											: "join key"
									),
									boundColumns,
									looseOf(catalogTable, kept)
								),
								needs: writtenNeeds(this.#read(written))
							}
						},
						method: "nestedLoop",
						appended: []
					}
				],
				drivenWhere,
				[]
			)
			return { alias, items: fromOf(bound), where: drivenWhere, env: here }
		}
		const many =
			catalogTable !== undefined &&
			bindings.some((b) => btreeColumn(catalogTable, b.column)?.holds === "many")
		const fixedBindings = bindings.filter((b) => valuesOf(b).every(fixedIn(here)))
		const seeking = many ? fixedBindings : []
		const boundColumns = columnsOf(seeking)
		const [b0, ...bs] = boundColumns
		const sought =
			catalogTable === undefined || b0 === undefined
				? undefined
				: requestOf(
						catalogTable,
						[b0, ...bs],
						[],
						lookupUse(seeking, holdsKey(catalogTable, new Set(boundColumns)), "equality lookup")
					)
		if (catalogTable !== undefined && (sought === undefined || !this.#serves(sought))) {
			this.#keyedWhole(catalogTable, where, written, (q) => earlier(q) || enclosingIn(here)(q))
		}
		const targetItem: PlanItem<AccessIndexRequest> =
			catalogTable === undefined
				? { alias, scan: { kind: "rows" } }
				: sought === undefined || !this.#serves(sought)
					? { alias, scan: { kind: "seq" } }
					: {
							alias,
							scan: {
								kind: "index",
								...searchAt(sought, boundColumns, looseOf(catalogTable, seeking)),
								needs: writtenNeeds(this.#needed(written))
							}
						}
		here = withRelation(here, written, alias, depth, place)
		const rename = this.renamer(here)
		const targetWhere = where.map((x) => rename.expr(x))
		this.#level(
			name,
			[
				{
					source: { kind: "read", table, alias, access: { kind: "whole" } },
					step: { join: "cross" },
					item: targetItem,
					method: "nestedLoop",
					appended: []
				},
				...bound
			],
			targetWhere,
			[]
		)
		return { alias, items: fromOf(bound), where: targetWhere, env: here }
	}

	update(s: Update, env: Env, name: PlanName): Update {
		const { with: w, env: inner } = this.with(s.with, env)
		const t = this.written(s.table, s.alias, s.from, s.where, inner, name)
		const rename = this.renamer(t.env)
		return {
			...s,
			with: w,
			alias: t.alias,
			set: rename.assignments(s.set),
			from: t.items,
			where: t.where,
			returning: rename.targets(s.returning)
		}
	}

	delete(s: Delete, env: Env, name: PlanName): Delete {
		const { with: w, env: inner } = this.with(s.with, env)
		const t = this.written(s.table, s.alias, s.using, s.where, inner, name)
		return {
			...s,
			with: w,
			alias: t.alias,
			using: t.items,
			where: t.where,
			returning: this.renamer(t.env).targets(s.returning)
		}
	}

	/**
	 * A MERGE: its ON is the condition of the outer join of its target to its source, which decides each row's WHEN (a
	 * source row no target row matches takes WHEN NOT MATCHED, a target row no source row matches WHEN NOT MATCHED BY
	 * SOURCE), so it stays as it was written: no conjunct of it binds a read or moves, and the target is never read
	 * through an inner join with the source, which would drop every source row that matches no target row before its
	 * WHEN NOT MATCHED could insert it. Its target is read whole, first, and its source, the level's one other item,
	 * bound with no conjunct of the ON, is joined to it by a hash. The one MERGE grizzle sends, a data step's refill
	 * (physical/ddl/recheck.ts), has a WHEN NOT MATCHED BY SOURCE, which PostgreSQL plans as a FULL join, reading every
	 * row of the target whatever reads it, so that is its plan. A keyed MERGE of a stored table without one, a load's refill at
	 * the keys its apply touched (physical/ddl/refill.ts Restriction `keys`), reads its target at each source row alone,
	 * which PostgreSQL plans as the source outer to the target: its source first, the target the inner of a nested loop
	 * through the index its ON's equalities to the source's columns lead (the stored table's primary key), each an index
	 * condition of its scan, as a write's target is read through the items beside it (`written`), so the MERGE reads the
	 * touched keys and no other row; an ON that binds no index is refused there, a missed index, never a whole read. In a
	 * whole block, whose reads are joined by hash, no MERGE takes that form: it is an internal compiler error.
	 */
	merge(s: Merge, env: Env, name: PlanName): Merge {
		const catalogTable = this.#catalog.table(nameKey(s.table))
		if (
			catalogTable !== undefined &&
			!s.whens.some((when) => when.match === "NOT MATCHED BY SOURCE")
		) {
			if (this.#whole) {
				return defect(
					`a keyed MERGE of ${catalogTable.relation} in a whole block, whose reads are joined by hash, a form no MERGE there takes`
				)
			}
			return this.#keyedMerge(s, env, name)
		}
		const { with: w, env: inner } = this.with(s.with, env)
		const depth = inner.depth + 1
		const level: Env = { ...inner, depth }
		const [entry, ...others] = entriesOf([s.using])
		if (entry === undefined || others.length > 0) {
			return defect("a MERGE's one source, one item")
		}
		const sourceWritten = writtenOf(entry.source)
		const sourceAlias = this.#alias(sourceWritten ?? "source")
		const source = this.entry(entry, 1, [], level, inner, sourceAlias, undefined, unordered)
		const alias = this.#alias(s.alias)
		const withTarget = withRelation(level, s.alias, alias, depth, 0)
		const here =
			sourceWritten === undefined
				? withTarget
				: withRelation(withTarget, sourceWritten, sourceAlias, depth, 1)
		this.#level(
			name,
			[
				{
					source: { kind: "read", table: s.table, alias, access: { kind: "whole" } },
					step: { join: "cross" },
					item: {
						alias,
						scan: catalogTable === undefined ? { kind: "rows" } : { kind: "seq" }
					},
					method: "nestedLoop",
					appended: []
				},
				{ ...source, method: "hash" }
			],
			[],
			[]
		)
		const [using] = fromOf([source])
		if (using === undefined) {
			return defect("a MERGE's one source, bound as one item")
		}
		const rename = this.renamer(here)
		return {
			...s,
			with: w,
			alias,
			using,
			on: rename.expr(s.on),
			whens: mapWhens(s.whens, (when) => rename.mergeWhen(when)),
			returning: rename.targets(s.returning)
		}
	}

	/**
	 * A keyed MERGE (`merge`): its source the one item its target is read beside, the target through the index its ON's
	 * equalities lead, driven by the source's columns (`written`), the ON its conjuncts as `written` leaves them, each
	 * WHEN and its RETURNING read under the target's alias.
	 */
	#keyedMerge(s: Merge, env: Env, name: PlanName): Merge {
		const { with: w, env: inner } = this.with(s.with, env)
		const t = this.written(s.table, s.alias, [s.using], [s.on], inner, name)
		const [using, ...others] = t.items
		const [first, ...rest] = t.where
		if (using === undefined || others.length > 0 || using.kind === "joins") {
			return defect("a keyed MERGE's one source, bound as one item")
		}
		if (first === undefined) {
			return defect("a keyed MERGE's ON, a conjunct at least")
		}
		const rename = this.renamer(t.env)
		return {
			...s,
			with: w,
			alias: t.alias,
			using,
			on: and([first, ...rest]),
			whens: mapWhens(s.whens, (when) => rename.mergeWhen(when)),
			returning: rename.targets(s.returning)
		}
	}

	/** A query bound as a statement's top level, its columns' needs read off it first. */
	selectOf(q: Select): Select {
		this.#needs = neededColumns(q)
		this.#whole = false
		this.#parallelism = queryParallelism(q)
		return this.setQuery(q, topEnv, { kind: "top" })
	}

	/** A routine bound (`routine`), each query it hands the planner over its own columns' needs (`planned`). */
	routineOf(fn: CreateFunction): CreateFunction {
		this.#whole = false
		return this.routine(fn)
	}

	/** A DO block's body bound (bindBlock), each query it hands the planner over its own columns' needs (`planned`); a
	 * whole one's reads joined by hash. */
	blockOf(b: PlBlock): PlBlock {
		this.#whole = this.#reads.kind === "whole"
		return this.block(b)
	}

	/**
	 * `bind` run over the needs of one query PL/pgSQL hands the planner on its own, which `collect` walks: each alias's
	 * columns that query reads, never another's. A routine's statements are lowered apart, each naming its items from a
	 * supply of its own, so one alias names items of two of them, and a routine's needs read off it whole counted the
	 * columns of both among a read's: the cover an index-only scan's choice reads (sql/advice.ts), so rule-guard's guard,
	 * which reads of Value its package alone, was advised an INDEX_SCAN for the columns of an item of its probe's
	 * statement under the same alias. The query is planned in `parallelism`, its own (Binder `#parallelism`).
	 */
	#planned<A>(parallelism: Parallelism, collect: (t: Transform) => unknown, bind: () => A): A {
		const needs = this.#needs
		const outer = this.#parallelism
		this.#needs = neededBy(collect)
		this.#parallelism = parallelism
		const bound = bind()
		this.#needs = needs
		this.#parallelism = outer
		return bound
	}

	/**
	 * A routine bound under the scope (sql/naming.ts AdviceScope `routine`): each statement PL/pgSQL hands the planner
	 * its own top level, a PL variable and a record's field a value it fixes; a SQL function's body one SELECT of it.
	 */
	routine(fn: CreateFunction): CreateFunction {
		if (fn.language === "sql") {
			const body = fn.body
			return {
				...fn,
				body: this.#planned(
					"parallel",
					(t) => t.expr(body),
					() => this.expr(body, topEnv)
				)
			}
		}
		return { ...fn, body: this.block(fn.body) }
	}

	block(b: PlBlock): PlBlock {
		const [first, ...rest] = b.body
		return { ...b, body: [this.pl(first), ...rest.map((s) => this.pl(s))] }
	}

	pl(s: PlStatement): PlStatement {
		const plain = (e: Expr) =>
			this.#planned(
				"parallel",
				(t) => t.expr(e),
				() => this.expr(e, topEnv)
			)
		switch (s.kind) {
			case "if": {
				const [b0, ...bs] = s.branches
				const branch = (b: typeof b0) => ({
					condition: plain(b.condition),
					body: b.body.map((x) => this.pl(x))
				})
				return {
					...s,
					branches: [branch(b0), ...bs.map(branch)],
					else: s.else.map((x) => this.pl(x))
				}
			}
			case "assign":
				return { ...s, value: plain(s.value) }
			case "forRange": {
				const [b0, ...bs] = s.body
				return {
					...s,
					from: plain(s.from),
					to: plain(s.to),
					body: [this.pl(b0), ...bs.map((x) => this.pl(x))]
				}
			}
			case "deleteEach": {
				const query = s.query
				const bound = this.#planned(
					queryParallelism(query),
					(t) => t.setQuery(query),
					() => this.setQuery(query, topEnv, { kind: "top" })
				)
				return { ...s, query: bound, lockOf: lockedAlias(bound, s.table) }
			}
			case "forQuery": {
				const query = s.query
				return {
					...s,
					query: this.#planned(
						queryParallelism(query),
						(t) => t.setQuery(query),
						() => this.setQuery(query, topEnv, { kind: "top" })
					),
					body: s.body.map((x) => this.pl(x))
				}
			}
			case "perform": {
				const performed = operandSelect(s.query)
				const q = this.#planned(
					queryParallelism(performed),
					(t) => t.select(performed),
					() => this.query(performed, topEnv, { kind: "top" })
				)
				const body = q.body
				return body.kind === "core"
					? { ...s, query: body }
					: defect("a PERFORM of one core bound one core")
			}
			case "whenFound": {
				const [b0, ...bs] = s.body
				const body: NonEmptyReadonlyArray<PlStatement> = [this.pl(b0), ...bs.map((x) => this.pl(x))]
				/**
				 * The probe PL/pgSQL plans, `SELECT 1 FROM (<query>) AS <alias>`, bound as PostgreSQL plans it: a simple query
				 * (sql/pull-up.ts simpleCore, prepjointree.c is_simple_subquery) pulled up into the PERFORM's own level, the top,
				 * its items that level's; any other a derived table its level reads (`derivedEntry`), a level of its own under
				 * the binding's name for the alias (allpaths.c choose_plan_name), or an append relation's members where
				 * PostgreSQL pulls a UNION ALL up.
				 */
				const pulledUp = simpleCore(s.query) !== undefined
				if (pulledUp) {
					const query = s.query
					return {
						...s,
						query: this.#planned(
							queryParallelism(query),
							(t) => t.select(query),
							() => this.query(query, topEnv, { kind: "top" })
						),
						body
					}
				}
				const probe = operandSelect(
					core([target(lit.int(1, types.integer))], [derived(s.query, s.alias, false)], [])
				)
				const bound = this.#planned(
					queryParallelism(s.query),
					(t) => t.select(probe),
					() => this.query(probe, topEnv, { kind: "top" })
				)
				const [found] = bound.body.kind === "core" ? bound.body.from : []
				return found?.kind === "derived"
					? { ...s, query: found.query, alias: found.alias, body }
					: defect("a FOUND probe bound reads its query as the derived table it states")
			}
			case "wholeReads": {
				if (this.#reads.kind === "asked") {
					this.#leftWhole = true
					return s
				}
				const whole = this.#whole
				this.#whole = true
				const [b0, ...bs] = s.body
				const body = [this.pl(b0), ...bs.map((x) => this.pl(x))] as const
				this.#whole = whole
				return { ...s, body }
			}
			case "guarded": {
				const [b0, ...bs] = s.body
				const [h0, ...hs] = s.handler
				return {
					...s,
					body: [this.pl(b0), ...bs.map((x) => this.pl(x))],
					handler: [this.pl(h0), ...hs.map((x) => this.pl(x))]
				}
			}
			case "case": {
				const [w0, ...ws] = s.whens
				const when = (w: typeof w0) => ({
					values: [plain(w.values[0]), ...w.values.slice(1).map(plain)] as const,
					body: w.body.map((x) => this.pl(x))
				})
				return { ...s, operand: plain(s.operand), whens: [when(w0), ...ws.map(when)] }
			}
			case "raise":
				return { ...s, using: s.using.map((o) => ({ ...o, value: plain(o.value) })) }
			case "return":
				return { ...s, value: plain(s.value) }
			case "modify": {
				const statement = s.statement
				const modified = <M>(bind: () => M): M =>
					this.#planned("serial", (t) => t.plStatement({ kind: "modify", statement }), bind)
				switch (statement.kind) {
					case "insert":
						return {
							...s,
							statement: modified(() => this.insert(statement, topEnv, { kind: "top" }))
						}
					case "update":
						return {
							...s,
							statement: modified(() => this.update(statement, topEnv, { kind: "top" }))
						}
					case "delete":
						return {
							...s,
							statement: modified(() => this.delete(statement, topEnv, { kind: "top" }))
						}
					case "merge":
						return {
							...s,
							statement: modified(() => this.merge(statement, topEnv, { kind: "top" }))
						}
				}
			}
			case "createSessionTable":
			case "setConstraints":
				return s
			case "returnQuery": {
				const query = s.query
				return {
					...s,
					query: this.#planned(
						queryParallelism(query),
						(t) => t.select(query),
						() => this.query(query, topEnv, { kind: "top" })
					)
				}
			}
			case "into": {
				const statement = s.statement
				const planned = <M>(bind: () => M): M =>
					this.#planned(
						statement.kind === "select" ? queryParallelism(statement) : "serial",
						(t) => t.plStatement({ ...s, statement }),
						bind
					)
				switch (statement.kind) {
					case "select":
						return {
							...s,
							statement: planned(() => this.query(statement, topEnv, { kind: "top" }))
						}
					case "insert":
						return {
							...s,
							statement: planned(() => this.insert(statement, topEnv, { kind: "top" }))
						}
					case "update":
						return {
							...s,
							statement: planned(() => this.update(statement, topEnv, { kind: "top" }))
						}
					case "delete":
						return {
							...s,
							statement: planned(() => this.delete(statement, topEnv, { kind: "top" }))
						}
				}
			}
		}
	}
}

/**
 * An arm of a UNION ALL whose rows are a set, read back as one (`keptArms`, Binder `body`): a core of DISTINCT or of
 * rows other than an operand's, or a set query, as the operation's proof requires of each arm, which a bound or kept arm
 * keeps; any other arm is an internal compiler error.
 */
const setArm = (arm: SetOperand): SetArm =>
	arm.kind === "core"
		? arm.distinct !== false || arm.rows !== "operand"
			? arm
			: defect("a UNION ALL arm kept a set, as its proof requires")
		: isSetQuery(arm)
			? arm
			: defect("a UNION ALL arm kept a set, as its proof requires")

/** A MERGE's WHENs, each mapped. */
const mapWhens = <W>(whens: NonEmptyReadonlyArray<W>, f: (w: W) => W): NonEmptyReadonlyArray<W> => {
	const [w0, ...ws] = whens
	return [f(w0), ...ws.map(f)]
}

/**
 * A statement a routine hands the planner (`plannedOf`): its text, each PL/pgSQL name it reads a typed placeholder, and
 * the parameters it binds, its highest placeholder, 0 for none (`params`).
 */
export interface PlannedStatement {
	readonly sql: string
	readonly params: number
}

/** A routine bound under a scope of its own (sql/naming.ts AdviceScope), with the plan of its statements. */
export interface BoundRoutine {
	readonly fn: CreateFunction
	readonly plan: ReadPlan<AccessIndexRequest>
}

/**
 * A routine as index planning asks its reads (bindRoutine): `bound`, every statement bound by keyed reads; or
 * `readsWhole`, a routine holding a block of whole reads (PlStatement `wholeReads`), which asks no index (Binder
 * `#serves`), so the block is never bound here and the routine stands by the plan of its other statements, the requests
 * they ask, alone: it is bound once, whole, when the installation's indexes stand (bindWholeRoutine), where the keyed
 * binding of its block was thrown away, the data step's re-check bound twice.
 */
export type AskedRoutine =
	| { readonly kind: "bound"; readonly routine: BoundRoutine }
	| { readonly kind: "readsWhole"; readonly plan: ReadPlan<AccessIndexRequest> }

/**
 * `fn` after its logical rewrites (sql/print-once.ts printedOnce), bound under `scope` over `catalog` by `reads` (see
 * the header), with the binder that bound it.
 */
const routineBound = (
	fn: CreateFunction,
	scope: AdviceScope,
	catalog: ReadCatalog,
	reads: BinderReads
): { readonly binder: Binder; readonly bound: CreateFunction } => {
	const uncast = uncastStatement(apartStatement(printedOnce(fn)), catalog)
	const once = uncast.statement
	if (once.kind !== "createFunction") {
		return defect("a routine printed once a routine still")
	}
	const binder = new Binder(scope, catalog, reads, uncast, fixedSeeks)
	return { binder, bound: binder.routineOf(once) }
}

/** `bound`, bound by `binder`, with its plan (BoundRoutine). */
const boundRoutine = (binder: Binder, bound: CreateFunction): BoundRoutine => ({
	fn: bound,
	plan: binder.plan()
})

/**
 * The routine `fn`, bound over `catalog` under a scope of its own by keyed reads, each statement PL/pgSQL hands the
 * planner its own top level (see the header): what index planning asks of it (AskedRoutine).
 */
export const bindRoutine = (
	fn: CreateFunction,
	scope: AdviceScope,
	catalog: ReadCatalog
): AskedRoutine => {
	const { binder, bound } = routineBound(fn, scope, catalog, { kind: "asked" })
	return binder.leftWhole()
		? { kind: "readsWhole", plan: binder.plan() }
		: { kind: "bound", routine: boundRoutine(binder, bound) }
}

/**
 * The routine `fn` that reads whole (AskedRoutine `readsWhole`), bound over `catalog` under a scope of its own once
 * the installation's indexes stand, every read of it whole or at the values it fixes, sought where an index `serves` its
 * request (BoundReads `whole`).
 */
export const bindWholeRoutine = (
	fn: CreateFunction,
	scope: AdviceScope,
	catalog: ReadCatalog,
	serves: (request: AccessIndexRequest) => boolean
): BoundRoutine => {
	const { binder, bound } = routineBound(fn, scope, catalog, { kind: "whole", serves })
	return boundRoutine(binder, bound)
}

/** A name PL/pgSQL reads in a query, as the planner gets it: a typed placeholder, each name one number. */
interface Placed {
	readonly number: number
	readonly type: TypeRef
}

/**
 * Each query PL/pgSQL hands the planner of the bound routine `fn`, in body order, printed by the one printer of its
 * statements (sql/print.ts), every PL/pgSQL name it reads a typed placeholder `$n::<type>`, numbered in the order the
 * query reads them, as PL/pgSQL passes each variable a parameter of its datum's type (pl_comp.c make_datum_param): a
 * declared variable or argument by its declared type, an integer FOR's variable inside its loop an integer, a field of NEW or OLD by its column's in `fired`, the table the
 * trigger fires on, TG_TABLE_NAME and TG_TABLE_SCHEMA a `name`, TG_OP a `text`. A PERFORM is the SELECT its keyword
 * replaces, a probe's `PERFORM 1 FROM (<query>) AS "found"` likewise (pl_exec.c exec_stmt_perform), a FOR's and a RETURN
 * QUERY's their query, a data-modifying statement itself, and every expression `SELECT <expr>` (exec_eval_expr), but
 * a RETURN of a name alone, which plans nothing (pl_gram.y make_return_stmt `retvarno`). An SQL function's body is
 * `SELECT <body>`, its arguments its own placeholders. A name of no declaration is an internal compiler error. What the
 * plan laws plan a routine by, printed where they ask for it (test/support/advice.ts routineScopes), never by the
 * installation, which reads none of it.
 */
export const plannedOf = (
	fn: CreateFunction,
	fired: ReadonlyMap<string, TypeRef> | undefined
): ReadonlyArray<PlannedStatement> => {
	if (fn.language === "sql") {
		return [
			{ sql: printPlannedQuery({ kind: "expr", expr: fn.body }), params: exprParams(fn.body) }
		]
	}
	/** The variables in scope where a statement stands, each by its type: the function's parameters and declarations,
	 * and inside an integer FOR its variable, an integer of the loop's own (sql/ast.ts PlStatement `forRange`). */
	let declared: ReadonlyMap<string, TypeRef> = new Map(
		[...fn.params, ...fn.body.declare].map((d) => [d.name, d.type] as const)
	)
	const out: Array<PlannedStatement> = []
	/**
	 * What `print` prints of what `placing` places, each name it reads a placeholder, numbered afresh: one statement,
	 * binding as many parameters as names it read.
	 */
	const placed = (print: (t: Transform) => string): void => {
		const numbers = new Map<string, Placed>()
		const at = (name: string, type: TypeRef): Expr => {
			const known = numbers.get(name) ?? { number: numbers.size + 1, type }
			numbers.set(name, known)
			return {
				kind: "param",
				slot: { placeholder: "value", number: known.number },
				type: known.type
			}
		}
		const name = (x: Expr): Expr | undefined => {
			if (x.kind === "plVar") {
				return at(
					x.name,
					declared.get(x.name) ?? defect(`the declaration of ${x.name} in ${fn.name.name}`)
				)
			}
			if (x.kind === "field") {
				return x.record.kind === "plSpecial"
					? at(
							`${x.record.name}.${x.field}`,
							fired?.get(x.field) ??
								defect(`the column ${x.field} of the table ${fn.name.name} fires on`)
						)
					: defect(`a field of the record ${x.record.name} in a query of ${fn.name.name}`)
			}
			if (x.kind !== "plSpecial") {
				return undefined
			}
			if (x.name === "TG_OP") {
				return at(x.name, types.text)
			}
			if (x.name === "FOUND") {
				return at(x.name, types.boolean)
			}
			return x.name === "TG_TABLE_NAME" || x.name === "TG_TABLE_SCHEMA"
				? at(x.name, builtinType("name"))
				: defect(`the row ${x.name} whole in a query of ${fn.name.name}`)
		}
		const sql = print(new Transform({ ...identityHooks, expr: (x) => name(x) ?? x }))
		out.push({ sql, params: numbers.size })
	}
	const query = (q: OperandSelect) =>
		placed((t) => printPlannedQuery({ kind: "query", query: t.select(q) }))
	const expr = (e: Expr) => placed((t) => printPlannedQuery({ kind: "expr", expr: t.expr(e) }))
	const walk = (statements: ReadonlyArray<PlStatement>): void => {
		for (const s of statements) {
			switch (s.kind) {
				case "if":
					for (const b of s.branches) {
						expr(b.condition)
						walk(b.body)
					}
					walk(s.else)
					break
				case "assign":
					expr(s.value)
					break
				case "deleteEach":
					query(s.query)
					break
				case "forQuery":
					query(s.query)
					walk(s.body)
					break
				case "forRange": {
					expr(s.from)
					expr(s.to)
					const outer = declared
					declared = new Map([...outer, [s.variable, types.integer]])
					walk(s.body)
					declared = outer
					break
				}
				case "perform": {
					const performed = s.query
					placed((t) => {
						const body = t.select(operandSelect(performed)).body
						return body.kind === "core"
							? printPlannedQuery({ kind: "perform", query: body })
							: defect("a PERFORM's one core placed one core")
					})
					break
				}
				case "whenFound": {
					const found = s.query
					placed((t) =>
						printPlannedQuery({ kind: "found", query: t.select(found), alias: s.alias })
					)
					walk(s.body)
					break
				}
				case "wholeReads":
					walk(s.body)
					break
				case "guarded":
					walk(s.body)
					walk(s.handler)
					break
				case "case":
					expr(s.operand)
					for (const w of s.whens) {
						for (const v of w.values) {
							expr(v)
						}
						walk(w.body)
					}
					break
				case "raise":
					for (const o of s.using) {
						expr(o.value)
					}
					break
				case "return":
					if (s.value.kind !== "plVar" && s.value.kind !== "plSpecial") {
						expr(s.value)
					}
					break
				case "modify": {
					const modified = s.statement
					placed((t) => printStatement(t.statement(modified)))
					break
				}
				case "returnQuery":
					query(s.query)
					break
				case "createSessionTable":
				case "setConstraints":
					break
				case "into": {
					const into = s.statement
					if (into.kind === "select") {
						query(into)
					} else {
						placed((t) => printStatement(t.statement(into)))
					}
					break
				}
			}
		}
	}
	walk(fn.body.body)
	return out
}

/**
 * A statement with each comparison of a stored column of it comparing the column bare (sql/uncast.ts), over the stored
 * tables of `catalog`: what the binding binds and the printer prints.
 */
const uncastStatement = (
	statement: SqlStatement,
	catalog: ReadCatalog
): Uncast & { readonly statement: SqlStatement } => {
	const uncast = uncastComparisons(catalog, (h) => new Transform(h).statement(statement))
	return { ...uncast, statement: new Transform(uncast.hooks).statement(statement) }
}

/** A query compared bare (`uncastStatement`), a query still. */
const uncastSelect = (query: Select, catalog: ReadCatalog): Uncast & { readonly query: Select } => {
	const uncast = uncastStatement(query, catalog)
	return uncast.statement.kind === "select"
		? { hooks: uncast.hooks, typing: uncast.typing, query: uncast.statement }
		: defect("a query compared bare a query still")
}

/** A query after its logical rewrites (sql/print-once.ts printedOnce), a query still. */
const selectOnce = (query: Select): Select => {
	const once = printedOnce(query)
	return once.kind === "select" ? once : defect("a query printed once a query still")
}

/**
 * Whether the equality of a stored table's column is identity (sql/same-row.ts Identical), as `catalog` holds the
 * column (ColumnPgTypes `identity`): none of a relation it holds no table of.
 */
const identicalIn =
	(catalog: ReadCatalog): Identical =>
	(table, column) =>
		catalog.table(table)?.columns.get(column)?.types.identity === true

/** Whether columns hold a unique key of a stored table (sql/same-row.ts Keyed), as `catalog` holds its keys. */
const keyedIn =
	(catalog: ReadCatalog): Keyed =>
	(table, columns) => {
		const held = catalog.table(table)
		return held !== undefined && keysOf(held).some((key) => key.every((c) => columns.has(c)))
	}

/**
 * A statement no advice holds (sql/emit.ts Emitting `costChosen`), as its logical rewrites leave it, no binding having
 * run over it: every name its builder wrote kept and none minted, so no name of it is one an advice scope mints, and its
 * plan empty, PostgreSQL choosing its plan by cost. No BoundStatement, which the binding alone mints: the printer takes
 * either (sql/emit.ts printedOf).
 */
export interface CostChosen<S extends SqlStatement = SqlStatement> {
	readonly kind: "costChosen"
	readonly statement: S
	readonly plan: ReadPlan<AccessIndexRequest>
}

/** A statement no advice holds, `once` after its logical rewrites (CostChosen). */
const costChosenOf = <S extends SqlStatement>(once: S): CostChosen<S> => ({
	kind: "costChosen",
	statement: once,
	plan: { levels: [], instances: [] }
})

/** The statement `statement` no advice holds (`costChosenOf`), after its logical rewrites (sql/print-once.ts). */
export const costChosenStatement = (statement: SqlStatement): CostChosen =>
	costChosenOf(printedOnce(statement))

/** The query `query` no advice holds (`costChosenOf`), after its logical rewrites, a query still. */
export const costChosenSelect = (query: Select): CostChosen<Select> =>
	costChosenOf(selectOnce(query))

/**
 * The body of the `ordinal`-th world view of a role, its definition `definition`, bound under its view scope over
 * `catalog` (sql/naming.ts ViewScope): what its installation creates; its definition after its logical rewrites, which
 * a reader binds again (WorldBinding), each binding folding its pass-through projections as it reads its core (Binder
 * `body`, readCore), and a reader's pushed quals restrictions of its table reads, never conjuncts of its text (Binder
 * `#world`), so a reader's binding mints the names its installation minted; and how many aliases the binding mints. A
 * view's own DDL carries no advice: each statement that reads it carries the plan of its body (Binder `#world`).
 */
export const bindView = (
	definition: Select,
	ordinal: number,
	catalog: ReadCatalog
): { readonly prepared: Select; readonly bound: Select; readonly minted: number } => {
	const uncast = uncastSelect(apartStatement(selectOnce(definition)), catalog)
	const once = uncast.query
	const prepared = isSetQuery(once)
		? once
		: defect("a view's body after its logical rewrites a set still")
	const scope = new ViewScope(ordinal)
	const binder = new Binder(scope, catalog, keyedReads, uncast, fixedSeeks)
	const bound = binder.selectOf(prepared)
	binder.settle()
	return { prepared, bound, minted: scope.minted() }
}

/** The query `query`, bound as a statement is (`bindStatement`), a query still. */
export const bindSelect = (
	query: Select,
	scope: AdviceScope,
	catalog: ReadCatalog
): BoundStatement<Select> => {
	const uncast = uncastSelect(apartStatement(selectOnce(query)), catalog)
	const once = uncast.query
	const binder = new Binder(scope, catalog, keyedReads, uncast, fixedSeeks)
	const bound = binder.selectOf(once)
	return nominal<
		{ readonly statement: Select; readonly plan: ReadPlan<AccessIndexRequest> },
		BoundStatement<Select>
	>()(
		sameRowBound(
			{ statement: bound, plan: binder.plan() },
			identicalIn(catalog),
			keyedIn(catalog),
			() => scope.alias(internal("an existence test's one row"))
		)
	)
}

/**
 * How a statement's reads are bound: `keyed`, each read of a second relation by the outer row that binds it, a probe,
 * every read one whose index request index planning plans (physical/indexes/engine.ts planIndexes), but a read of a
 * statement that reads what it reads whole, once, which asks none (Binder `#serves`): a workload's statement and a
 * routine's; or `whole`, each read whole or at the values it fixes and joined by a hash, as a statement
 * that runs once over every row reads them: a migration's data step, O(n + m) by a hash where n probes cost n descents.
 * A data step's requests are planned no index, so a read of it at the values it fixes is sought where an index `serves`
 * its request (coverage.ts servingOf) and read whole beside its filter where none does.
 */
export type BoundReads =
	| { readonly kind: "keyed" }
	| { readonly kind: "whole"; readonly serves: (request: AccessIndexRequest) => boolean }

/** The reads of a keyed binding (BoundReads `keyed`). */
export const keyedReads: BoundReads = { kind: "keyed" }

/**
 * How a statement takes the seek of a call's pattern (Binder `#seekSplit`): `minting`, a lowering's, whose placeholders
 * its binding may add one to, the bool placeholder its call binds to whether the pattern is Seekable
 * (scalar/regex/admit.ts AdmittedCallPattern `seek`, lower/conservative/types.ts SeekParamSlot): `patterns` the numbers
 * of its call patterns' placeholders, `seekOf` the seek's number of the pattern placeholder `pattern`, allocated at its
 * first use and the same at every later one, and `gated` the pattern each seek allocated so far gates, by the seek's
 * number; or `fixed`, a statement whose placeholders are fixed before it is bound (a write's, a drafted step's, a
 * routine's, a world view's), each of whose reads is read as it is unseeked, a call pattern's match a filter.
 */
export type SeekMint =
	| {
			readonly kind: "minting"
			readonly patterns: ReadonlySet<number>
			readonly seekOf: (pattern: number) => number
			readonly gated: ReadonlyMap<number, number>
	  }
	| { readonly kind: "fixed" }

/** The seeks of a statement whose placeholders are fixed (SeekMint `fixed`). */
export const fixedSeeks: SeekMint = { kind: "fixed" }

/**
 * How a binding binds its reads (Binder): a statement's (BoundReads), or `asked`, a routine's whose reads index planning
 * is asked for (bindRoutine): keyed, a block of whole reads left unbound.
 */
type BinderReads = BoundReads | { readonly kind: "asked" }

/**
 * A DO block's body (sql/print.ts writeDoBlock), bound under `scope` over `catalog` as a routine's statements are, every
 * read by `reads`, after its logical rewrites (sql/print-once.ts printedBlock): a migration's violation check.
 */
export const bindBlock = (
	block: PlBlock,
	scope: AdviceScope,
	catalog: ReadCatalog,
	reads: BoundReads
): { readonly block: PlBlock; readonly plan: ReadPlan<AccessIndexRequest> } => {
	const printed = apartBlock(printedBlock(block))
	const uncast = uncastComparisons(catalog, (h) => new Transform(h).plBlock(printed))
	const binder = new Binder(scope, catalog, reads, uncast, fixedSeeks)
	const bound = binder.blockOf(new Transform(uncast.hooks).plBlock(printed))
	return { block: bound, plan: binder.plan() }
}

/**
 * The statement `statement`, bound under `scope` over `catalog` (see the header), after its logical rewrites
 * (sql/print-once.ts printedOnce): the only form anything prints or plans from.
 */
export const bindStatement = (
	statement: SqlStatement,
	scope: AdviceScope,
	catalog: ReadCatalog,
	reads: BoundReads,
	seeks: SeekMint
): BoundStatement => {
	const uncast = uncastStatement(apartStatement(printedOnce(statement)), catalog)
	const binder = new Binder(scope, catalog, reads, uncast, seeks)
	const bound = binder.statement(uncast.statement)
	return nominal<
		{ readonly statement: SqlStatement; readonly plan: ReadPlan<AccessIndexRequest> },
		BoundStatement
	>()(
		sameRowBound(
			{ statement: bound, plan: binder.plan() },
			identicalIn(catalog),
			keyedIn(catalog),
			() => scope.alias(internal("an existence test's one row"))
		)
	)
}
