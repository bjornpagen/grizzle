import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { RoutineAdvice } from "#compiler/core/advice.ts"
import { nominal } from "#compiler/core/brand.ts"
import type { InputKey } from "#compiler/core/certificate.ts"
import type { ClockUnit } from "#compiler/core/clock.ts"
import type { ConnectionLimit } from "#compiler/core/connections.ts"
import type { DeclaredLanguage } from "#compiler/core/function.ts"
import type { IndexMethod } from "#compiler/core/identity.ts"
import type { BuiltinTypeName, LiteralValue, TypeRef, TypeSchema } from "#compiler/core/literal.ts"
import type { Direction } from "#compiler/core/order.ts"
import type { PlaceholderTypes } from "#compiler/core/prepared.ts"
import type { Sla } from "#compiler/core/sla.ts"
import type { Sqlstate } from "#compiler/core/sqlstate.ts"
import type { Assignments } from "#compiler/sql/generation.ts"
import type { NameMap } from "#compiler/sql/naming.ts"
import type { ReadPlan } from "#compiler/sql/plan.ts"
import type { AccessIndexRequest, AccessUse } from "#compiler/sql/requests.ts"

/** A schema object's name, always schema-qualified: every object grizzle installs or names lives in a named schema. */
export interface ObjectName {
	readonly schema: string
	readonly name: string
}

declare const nameKeyBrand: unique symbol
declare const storedColumnKeyBrand: unique symbol

/**
 * A schema object's name as one text, the key every map of objects by name is keyed by: its schema's identifier and
 * its own, a NUL between, which no PostgreSQL identifier holds, so two names share a key only where they are one name,
 * where a key spelled `<schema>.<name>` is shared by `"a.b"."c"` and `"a"."b.c"`.
 */
export type NameKey = string & { readonly [nameKeyBrand]: true }

/** A column of a table as one text: its relation's key (NameKey), a NUL, and its own name. */
export type StoredColumnKey = string & { readonly [storedColumnKeyBrand]: true }

const mintNameKey = nominal<string, NameKey>()
const mintStoredColumnKey = nominal<string, StoredColumnKey>()

/** The key of the object `name` names (NameKey). */
export const nameKey = (name: ObjectName): NameKey =>
	mintNameKey(`${name.schema}\u0000${name.name}`)

/** The key of the column `column` of the relation whose key is `table` (StoredColumnKey). */
export const storedColumnKey = (table: NameKey, column: string): StoredColumnKey =>
	mintStoredColumnKey(`${table}\u0000${column}`)

/** A function as GRANT, REVOKE and DROP name it: its name and its argument types, none for a law function. */
export interface FunctionName extends ObjectName {
	readonly args: ReadonlyArray<TypeRef>
}

/**
 * The one collation grizzle names on a column, a domain or an expression: the builtin pg_catalog.pg_c_utf8, forced on
 * every schema. It is a closed constant, so no other collation, locale or provider is representable; the kernel's audit
 * requires it on every column and domain of builtin type text. The C collation stands only inside a text's ASCII case
 * fold (Expr's `lowerAscii`), as lower's operand, and no expression's value is collated C.
 */
export interface Collation {
	readonly schema: "pg_catalog"
	readonly name: "pg_c_utf8"
}

/** What a function grizzle installs returns. */
export type FunctionReturns = "trigger" | "boolean" | "void"

/** The pg_catalog types only a catalog read, or a relation reference, names. */
export type CatalogReadType =
	| "oid"
	| "char"
	| "regclass"
	| "regnamespace"
	| "regtype"
	| "regprocedure"
	| "pg_lsn"

/** Every pg_catalog type grizzle's SQL names. */
export type CatalogTypeName =
	| BuiltinTypeName
	| FunctionReturns
	| CatalogReadType
	| "jsonpath"
	| "bit"

/**
 * How a pg_catalog type is spelled so that it names pg_catalog's type under every search_path: an SQL keyword, which
 * PostgreSQL's grammar resolves into pg_catalog itself, or its name qualified by pg_catalog.
 */
export type CatalogSpelling = "keyword" | "qualified"

export const catalogSpelling: { readonly [T in CatalogTypeName]: CatalogSpelling } = {
	smallint: "keyword",
	integer: "keyword",
	bigint: "keyword",
	numeric: "keyword",
	real: "keyword",
	"double precision": "keyword",
	boolean: "keyword",
	text: "qualified",
	uuid: "qualified",
	date: "qualified",
	inet: "qualified",
	cidr: "qualified",
	bytea: "qualified",
	jsonb: "qualified",
	jsonpath: "qualified",
	money: "qualified",
	int4range: "qualified",
	int8range: "qualified",
	daterange: "qualified",
	int4multirange: "qualified",
	int8multirange: "qualified",
	datemultirange: "qualified",
	record: "qualified",
	bit: "keyword",
	"bit varying": "keyword",
	trigger: "qualified",
	void: "qualified",
	name: "qualified",
	tsvector: "qualified",
	regconfig: "qualified",
	xid8: "qualified",
	tid: "qualified",
	oid: "qualified",
	char: "qualified",
	regclass: "qualified",
	regnamespace: "qualified",
	regtype: "qualified",
	regprocedure: "qualified",
	pg_lsn: "qualified",
	interval: "keyword",
	pg_dependencies: "qualified"
}

/**
 * The one search_path grizzle sets: pg_catalog, then the session's temporary schema. Every function grizzle installs
 * pins it, so no caller's path reaches a body, every login's sessions start under it (RoleSetting), and the drift check
 * reads under it, since PostgreSQL's deparsers spell a name bare exactly when the path finds it first.
 */
export const closedSearchPath = ["pg_catalog", "pg_temp"] as const

const binaryOperators = [
	"=",
	"<>",
	"<",
	"<=",
	">",
	">=",
	"+",
	"-",
	"*",
	"/",
	"%",
	"||",
	"~",
	"&&",
	"@>",
	"<@",
	"<<",
	"<<=",
	">>=",
	">>",
	"&",
	"|",
	"&<",
	"&>",
	"-|-",
	"<=>",
	"@@",
	"?",
	"->",
	"->>"
] as const
export type BinaryOperator = (typeof binaryOperators)[number]

/** The operators two rows compare by (Expr `rowCompare`): equality, its negation, and the orders. */
export type RowOperator = "=" | "<>" | "<" | "<=" | ">" | ">="

/**
 * PostgreSQL builtin functions grizzle emits, printed qualified by pg_catalog. the scalar catalogue, the text functions
 * a double's parse reads its text by (lower/conservative/expr/parse-double.ts), the aggregates, window and ordered-set
 * functions of the compile-target catalog, a float's identity image (float8send, ops.ts floatBitsForm), a variant's
 * (boolsend, int2send, int4send, int8send, date_send, uuid_send, trim_scale, get_bit, lower and upper,
 * lower/conservative/expr/variant.ts variantDigest), a lock key's image that
 * reads no session setting (date_send, cash_send, range_send, write/borrow/lock.ts lockKey), the exact value of a
 * double's bits (float8send and get_byte, build.ts exactNumericOfDouble), the range functions, the attachment
 * transport, a bytes value's chunks (lower/delivery.ts), the runtime probes, the libraries a backend loaded
 * (pg_get_loaded_modules, which the snapshot guard reads pg_plan_advice among, physical/ddl/ledger.ts adviceLoaded),
 * the rule judge's reads of its session tables in the catalog (physical/ddl/rules.ts judged), the database default's
 * statement, full text search's parse, weighting, query parse and ranks (lower/conservative/search), and a stamp
 * function's reading of its own transaction's id (physical/ddl/stamps.ts); two rows' image comparison, PostgreSQL's
 * `*<>` (record_image_ne), is Expr `imageDiffers`, no call of these; a relation input's arrays are a FROM item of their
 * own. Extension functions (pgvector) are qualified by their extension's schema instead. Each with where its call
 * computes (`reach`): over its row's values; over many rows, as an aggregate or a window function does; or a set of
 * rows from its row's values, as a set-returning function does, which a query's target list calling it makes no simple
 * sub-query PostgreSQL pulls up (sql/pull-up.ts); and its volatility as pg_proc declares it (a name whose overloads
 * differ, the least stable of them that grizzle calls, never VOLATILE), which decides, as PostgreSQL's
 * contain_volatile_functions does, whether a query reading it may be printed in place of the CTE that names it
 * (sql/print-once.ts).
 */
export const builtinFunctions = {
	count: { reach: "rows", volatility: "IMMUTABLE" },
	sum: { reach: "rows", volatility: "IMMUTABLE" },
	avg: { reach: "rows", volatility: "IMMUTABLE" },
	min: { reach: "rows", volatility: "IMMUTABLE" },
	max: { reach: "rows", volatility: "IMMUTABLE" },
	bool_and: { reach: "rows", volatility: "IMMUTABLE" },
	bool_or: { reach: "rows", volatility: "IMMUTABLE" },
	range_agg: { reach: "rows", volatility: "IMMUTABLE" },
	jsonb_agg: { reach: "rows", volatility: "STABLE" },
	jsonb_object_agg: { reach: "rows", volatility: "STABLE" },
	jsonb_object_agg_unique: { reach: "rows", volatility: "STABLE" },
	jsonb_array_elements: { reach: "set", volatility: "IMMUTABLE" },
	row_number: { reach: "rows", volatility: "IMMUTABLE" },
	rank: { reach: "rows", volatility: "IMMUTABLE" },
	dense_rank: { reach: "rows", volatility: "IMMUTABLE" },
	lead: { reach: "rows", volatility: "IMMUTABLE" },
	lag: { reach: "rows", volatility: "IMMUTABLE" },
	first_value: { reach: "rows", volatility: "IMMUTABLE" },
	percentile_disc: { reach: "rows", volatility: "IMMUTABLE" },
	percentile_cont: { reach: "rows", volatility: "IMMUTABLE" },
	mode: { reach: "rows", volatility: "IMMUTABLE" },
	abs: { reach: "row", volatility: "IMMUTABLE" },
	num_nulls: { reach: "row", volatility: "IMMUTABLE" },
	sign: { reach: "row", volatility: "IMMUTABLE" },
	gcd: { reach: "row", volatility: "IMMUTABLE" },
	lcm: { reach: "row", volatility: "IMMUTABLE" },
	power: { reach: "row", volatility: "IMMUTABLE" },
	sqrt: { reach: "row", volatility: "IMMUTABLE" },
	min_scale: { reach: "row", volatility: "IMMUTABLE" },
	trim_scale: { reach: "row", volatility: "IMMUTABLE" },
	scale: { reach: "row", volatility: "IMMUTABLE" },
	float8send: { reach: "row", volatility: "IMMUTABLE" },
	float4send: { reach: "row", volatility: "IMMUTABLE" },
	boolsend: { reach: "row", volatility: "IMMUTABLE" },
	int2send: { reach: "row", volatility: "IMMUTABLE" },
	int4send: { reach: "row", volatility: "IMMUTABLE" },
	int8send: { reach: "row", volatility: "IMMUTABLE" },
	date_send: { reach: "row", volatility: "IMMUTABLE" },
	cash_send: { reach: "row", volatility: "IMMUTABLE" },
	range_send: { reach: "row", volatility: "STABLE" },
	get_byte: { reach: "row", volatility: "IMMUTABLE" },
	width_bucket: { reach: "row", volatility: "IMMUTABLE" },
	round: { reach: "row", volatility: "IMMUTABLE" },
	trunc: { reach: "row", volatility: "IMMUTABLE" },
	ceil: { reach: "row", volatility: "IMMUTABLE" },
	floor: { reach: "row", volatility: "IMMUTABLE" },
	div: { reach: "row", volatility: "IMMUTABLE" },
	mod: { reach: "row", volatility: "IMMUTABLE" },
	char_length: { reach: "row", volatility: "IMMUTABLE" },
	octet_length: { reach: "row", volatility: "IMMUTABLE" },
	regexp_count: { reach: "row", volatility: "IMMUTABLE" },
	starts_with: { reach: "row", volatility: "IMMUTABLE" },
	right: { reach: "row", volatility: "IMMUTABLE" },
	strpos: { reach: "row", volatility: "IMMUTABLE" },
	translate: { reach: "row", volatility: "IMMUTABLE" },
	btrim: { reach: "row", volatility: "IMMUTABLE" },
	ltrim: { reach: "row", volatility: "IMMUTABLE" },
	rtrim: { reach: "row", volatility: "IMMUTABLE" },
	split_part: { reach: "row", volatility: "IMMUTABLE" },
	string_to_table: { reach: "set", volatility: "IMMUTABLE" },
	reverse: { reach: "row", volatility: "IMMUTABLE" },
	is_normalized: { reach: "row", volatility: "IMMUTABLE" },
	replace: { reach: "row", volatility: "IMMUTABLE" },
	left: { reach: "row", volatility: "IMMUTABLE" },
	lower: { reach: "row", volatility: "IMMUTABLE" },
	upper: { reach: "row", volatility: "IMMUTABLE" },
	isempty: { reach: "row", volatility: "IMMUTABLE" },
	lower_inc: { reach: "row", volatility: "IMMUTABLE" },
	upper_inc: { reach: "row", volatility: "IMMUTABLE" },
	lower_inf: { reach: "row", volatility: "IMMUTABLE" },
	upper_inf: { reach: "row", volatility: "IMMUTABLE" },
	isfinite: { reach: "row", volatility: "IMMUTABLE" },
	int4range: { reach: "row", volatility: "IMMUTABLE" },
	int8range: { reach: "row", volatility: "IMMUTABLE" },
	daterange: { reach: "row", volatility: "IMMUTABLE" },
	range_minus_multi: { reach: "row", volatility: "IMMUTABLE" },
	unnest: { reach: "set", volatility: "IMMUTABLE" },
	cardinality: { reach: "row", volatility: "IMMUTABLE" },
	array_position: { reach: "row", volatility: "IMMUTABLE" },
	string_to_array: { reach: "row", volatility: "IMMUTABLE" },
	regexp_split_to_table: { reach: "row", volatility: "IMMUTABLE" },
	regexp_matches: { reach: "set", volatility: "IMMUTABLE" },
	regexp_replace: { reach: "row", volatility: "IMMUTABLE" },
	ascii: { reach: "row", volatility: "IMMUTABLE" },
	chr: { reach: "row", volatility: "IMMUTABLE" },
	to_jsonb: { reach: "row", volatility: "STABLE" },
	json_build_array: { reach: "row", volatility: "STABLE" },
	jsonb_build_array: { reach: "row", volatility: "STABLE" },
	jsonb_build_object: { reach: "row", volatility: "STABLE" },
	pg_advisory_xact_lock: { reach: "row", volatility: "VOLATILE" },
	pg_advisory_xact_lock_shared: { reach: "row", volatility: "VOLATILE" },
	pg_try_advisory_xact_lock: { reach: "row", volatility: "VOLATILE" },
	pg_advisory_lock_shared: { reach: "row", volatility: "VOLATILE" },
	pg_advisory_unlock_shared: { reach: "row", volatility: "VOLATILE" },
	pg_restore_relation_stats: { reach: "row", volatility: "VOLATILE" },
	pg_drop_replication_slot: { reach: "row", volatility: "VOLATILE" },
	current_setting: { reach: "row", volatility: "STABLE" },
	has_function_privilege: { reach: "row", volatility: "STABLE" },
	set_config: { reach: "row", volatility: "VOLATILE" },
	pg_jit_available: { reach: "row", volatility: "VOLATILE" },
	pg_get_loaded_modules: { reach: "row", volatility: "VOLATILE" },
	format: { reach: "row", volatility: "STABLE" },
	current_database: { reach: "row", volatility: "STABLE" },
	substring: { reach: "row", volatility: "IMMUTABLE" },
	bit_count: { reach: "row", volatility: "IMMUTABLE" },
	set_bit: { reach: "row", volatility: "IMMUTABLE" },
	get_bit: { reach: "row", volatility: "IMMUTABLE" },
	bit_or: { reach: "rows", volatility: "IMMUTABLE" },
	string_agg: { reach: "rows", volatility: "IMMUTABLE" },
	generate_subscripts: { reach: "set", volatility: "IMMUTABLE" },
	make_date: { reach: "row", volatility: "IMMUTABLE" },
	encode: { reach: "row", volatility: "IMMUTABLE" },
	decode: { reach: "row", volatility: "IMMUTABLE" },
	convert_to: { reach: "row", volatility: "STABLE" },
	convert_from: { reach: "row", volatility: "STABLE" },
	generate_series: { reach: "set", volatility: "STABLE" },
	num_nonnulls: { reach: "row", volatility: "IMMUTABLE" },
	sha256: { reach: "row", volatility: "IMMUTABLE" },
	to_regclass: { reach: "row", volatility: "STABLE" },
	pg_relation_size: { reach: "row", volatility: "VOLATILE" },
	to_regprocedure: { reach: "row", volatility: "STABLE" },
	pg_get_userbyid: { reach: "row", volatility: "STABLE" },
	pg_my_temp_schema: { reach: "row", volatility: "STABLE" },
	gen_random_uuid: { reach: "row", volatility: "VOLATILE" },
	pg_trigger_depth: { reach: "row", volatility: "STABLE" },
	uuid_send: { reach: "row", volatility: "IMMUTABLE" },
	pg_backend_pid: { reach: "row", volatility: "STABLE" },
	pg_stat_get_activity: { reach: "set", volatility: "STABLE" },
	transaction_timestamp: { reach: "row", volatility: "STABLE" },
	to_tsvector: { reach: "row", volatility: "STABLE" },
	setweight: { reach: "row", volatility: "IMMUTABLE" },
	websearch_to_tsquery: { reach: "row", volatility: "STABLE" },
	plainto_tsquery: { reach: "row", volatility: "STABLE" },
	ts_rank: { reach: "row", volatility: "IMMUTABLE" },
	ts_rank_cd: { reach: "row", volatility: "IMMUTABLE" },
	timezone: { reach: "row", volatility: "STABLE" },
	extract: { reach: "row", volatility: "STABLE" },
	pg_current_xact_id: { reach: "row", volatility: "STABLE" },
	xid: { reach: "row", volatility: "IMMUTABLE" }
} as const satisfies {
	readonly [name: string]: {
		readonly reach: "row" | "rows" | "set"
		readonly volatility: DeclaredVolatility
	}
}
export type BuiltinFunctionName = keyof typeof builtinFunctions

/** What a call over many rows is: an aggregate's, count(*) among them, or a window call. */
export type OverRows = "aggregate" | "window"

/** Which call over many rows an expression is, or none: the one classification of the builtins' reach. */
export const overRowsOf = (e: Expr): OverRows | undefined => {
	if (e.kind !== "call") {
		return undefined
	}
	if (e.over !== undefined) {
		return "window"
	}
	return e.star ||
		e.fn.kind === "arrayAgg" ||
		(e.fn.kind === "builtin" && builtinFunctions[e.fn.name].reach === "rows")
		? "aggregate"
		: undefined
}

/** Whether an expression is a call of a VOLATILE function, each evaluation of which may differ. */
export const isVolatileCall = (e: Expr): boolean => {
	if (e.kind !== "call") {
		return false
	}
	switch (e.fn.kind) {
		case "qualified":
			return e.fn.volatility === "VOLATILE"
		case "builtin":
			return builtinFunctions[e.fn.name].volatility === "VOLATILE"
		case "arrayAgg":
			return false
	}
}

/** Whether an expression is a call of a set-returning function, whose rows its one row's values make (`reach` set). */
export const returnsSet = (e: Expr): boolean =>
	e.kind === "call" &&
	!e.star &&
	e.fn.kind === "builtin" &&
	builtinFunctions[e.fn.name].reach === "set"

/**
 * A function of a named schema, qualified by it and quoted: an extension's, or one of the installation's constants, a
 * call of which with no arguments reads the constant.
 */
export interface QualifiedFunctionRef {
	readonly kind: "qualified"
	readonly schema: string
	readonly name: string
	/**
	 * The function's volatility as its CREATE FUNCTION (or its extension's, or pg_proc for pg_catalog's) declares it,
	 * stated where the reference is made from the declaration: a query that calls a VOLATILE function is never printed in
	 * place of the CTE that names it, as PostgreSQL never inlines such a CTE (sql/print-once.ts).
	 */
	readonly volatility: DeclaredVolatility
}

export type FunctionRef =
	| { readonly kind: "builtin"; readonly name: BuiltinFunctionName }
	| QualifiedFunctionRef
	| ArrayAggregateRef

/**
 * array_agg, which no builtin name spells: its answer over no row is NULL, so every call of it is sql/build.ts
 * rowsArray's, the array of an ungrouped query's rows inside the COALESCE that states its empty answer, or groupArray's,
 * a group's, which the printer refuses in an ungrouped core (sql/print.ts coreClauses). An aggregate over rows,
 * IMMUTABLE.
 */
export interface ArrayAggregateRef {
	readonly kind: "arrayAgg"
}

/**
 * One key of an ORDER BY, in its direction, ASC, PostgreSQL's default order, printing bare: by its expression's value,
 * or, a zero-sign key, by the zero sign of `expr`, a float of the carrier `zeroSign` names: whether it is no -0
 * (sql/build.ts zeroSignTerm), false first, so -0 before +0 ascending, the order a fact's identity gives the two zeros
 * PostgreSQL's order ties (scalar/values/identity.ts compareFacts). A zero-sign key follows the value keys it refines
 * (ir/compare.ts factOrderItems), so it orders only rows every one of them ties: an index on the values still serves the
 * scan, an incremental sort ordering each tie group. `expr` is the float itself, so a statement that reads its columns
 * through another relation maps the key as it maps a value key (lower/template.ts executableQueryFrom), and the printer
 * writes the term (sql/print.ts printOrderItem). A key by value states the zero sign `none`.
 */
export interface OrderItem {
	readonly expr: Expr
	readonly direction: "ASC" | "DESC"
	readonly zeroSign: "none" | "float4" | "float8"
}

export type FrameBound =
	| { readonly kind: "unboundedPreceding" }
	| { readonly kind: "currentRow" }
	| { readonly kind: "unboundedFollowing" }
	| {
			readonly kind: "offset"
			readonly offset: bigint
			readonly direction: "PRECEDING" | "FOLLOWING"
	  }

/** An empty PARTITION BY or ORDER BY is none. */
export interface WindowSpec {
	readonly partitionBy: ReadonlyArray<Expr>
	readonly orderBy: ReadonlyArray<OrderItem>
	/** An explicit ROWS frame, or undefined for none. */
	readonly frame: { readonly start: FrameBound; readonly end: FrameBound } | undefined
}

/**
 * count(*), the one call whose argument is the star. It alone takes FILTER (WHERE ...): count is a value over no
 * qualifying row, while every other aggregate is NULL there, so a conditional sum is sum(CASE WHEN p THEN x ELSE 0 END).
 * Its FILTER and OVER are undefined when it has none.
 */
export interface CountStar {
	readonly kind: "call"
	readonly fn: { readonly kind: "builtin"; readonly name: "count" }
	readonly args: readonly []
	readonly star: true
	readonly filter: Expr | undefined
	readonly over: WindowSpec | undefined
}

/**
 * Every other call: a function of its arguments, an aggregate, an ordered-set aggregate or a window function. An empty
 * ORDER BY or WITHIN GROUP is none, and an undefined OVER is a plain call.
 */
export interface Call {
	readonly kind: "call"
	readonly fn: FunctionRef
	readonly args: ReadonlyArray<Expr>
	readonly star: false
	readonly distinct: boolean
	/** An aggregate's own ORDER BY, as in array_agg(x ORDER BY y). */
	readonly orderBy: ReadonlyArray<OrderItem>
	/** An ordered-set aggregate's WITHIN GROUP (ORDER BY ...). */
	readonly withinGroup: ReadonlyArray<OrderItem>
	readonly over: WindowSpec | undefined
}

export type FunctionCall = CountStar | Call

/**
 * A PL/pgSQL name: a declared variable or parameter, as the rule judge's flags and its session's deltas' names are
 * (physical/ddl/rules.ts addRules), or the trigger row images NEW and OLD, each a record.
 */
export type PlRecord =
	| { readonly kind: "plVar"; readonly name: string }
	| { readonly kind: "plSpecial"; readonly name: "NEW" | "OLD" }

/**
 * A value placeholder, printed `$n::type`: its number n is its position in its statement's slots, from 1, which a slot
 * carries from allocation. A lowering's scalar and page slots are value placeholders, as is a positional one no
 * lowering allocates (a function's argument, the deploy ledger's). A statement holds the placeholder alone, never the
 * slot that numbers it: its slots stand beside it in number order and are matched by number, so a statement holds
 * exactly what its stored form does, and the snapshot's codec reads it back as itself.
 */
export interface ValuePlaceholder {
	readonly placeholder: "value"
	readonly number: number
}

/**
 * What a reading of the database's clock stands for (Expr `clock`): the declared parameter `param` its served member
 * binds to the clock (ir/clock.ts), or the reading an insert stamps an instant from (write/insert/stamp.ts), which binds
 * no parameter.
 */
export type ClockOf =
	| { readonly kind: "param"; readonly param: string }
	| { readonly kind: "stamp" }

/**
 * The instant a reading of the database's clock counts (Expr `clock`): `transaction`, the instant the call's transaction
 * began, transaction_timestamp(), as every served Db reads it; or `moved`, the instant `at` states, a bigint count of
 * microseconds since the Unix epoch, the placeholder of the instant a Db over a moved clock states at each call
 * (ir/clock.ts ClockSource), one timestamptz, in the range PostgreSQL's timestamptz holds or refused by it.
 */
export type ClockInstant =
	| { readonly kind: "transaction" }
	| { readonly kind: "moved"; readonly at: Expr }

/** The instant the call's transaction began: every reading of a production compile's (ClockInstant `transaction`). */
export const transactionInstant: ClockInstant = Object.freeze({ kind: "transaction" })

/** The uses of an ordered read (AccessTag and LevelAccess `ordered`): a take's order, or a page's. */
export type OrderedUse = Extract<AccessUse, "take seek" | "page seek">

/** The uses of a ranged read (LevelAccess `range`): one column bounded, or a text column's prefix. */
export type RangeUse = Extract<AccessUse, "range" | "prefix search">

/**
 * An index order a lowering shape states where it builds its level (Expr `access`, on the level's LIMIT), the one fact
 * of an access the statement's structure does not hold, so nothing reads it back off a printed clause
 * (CARRY-DOMAIN.md §9): that the level's ORDER BY is read from an index, bounded by that LIMIT, a take's or a page's
 * completed order (`ordered`, its use), or an approximate search's distance (`nearest`). Every other access, an
 * equality, a range, a range's, a network's or a search document's predicate, is a conjunct the binding pass classifies
 * from its operator and its column's kind (sql/bind.ts). The binding pass moves each tag into the read whose order its
 * level's ORDER BY is (LevelAccess `ordered`, `nearest`), and refuses one anywhere else as an internal compiler error.
 */
export type AccessTag =
	| { readonly kind: "ordered"; readonly use: OrderedUse }
	| { readonly kind: "nearest" }

/**
 * An attribute of a variant's composite outside the arm its tag names (ir/scalar.ts VariantType), which a value made of
 * an arm's fields leaves absent (lower/conservative/expr/variant.ts variantRecord), printed `NULL::type`. Only a
 * composite holds one: no term of the language, and so no literal, is NULL.
 */
export interface AbsentAttribute {
	readonly kind: "absent"
	readonly type: TypeRef
}

/** An item of a composite (Expr `composite`): a value, or an absent attribute. */
export type CompositeItem = Expr | AbsentAttribute

/** A composite's items that hold a value, in order: its absent attributes read nothing. */
export const presentItems = (items: ReadonlyArray<CompositeItem>): ReadonlyArray<Expr> =>
	items.filter((item): item is Expr => item.kind !== "absent")

declare const insideSublink: unique symbol

/**
 * The scope inside a sub-link (Expr `exists`, `subquery`, `array`), in which its query is built: the one argument every
 * sub-link builder (sql/build.ts exists, notExists, subquery, arrayInside) builds its query through. A lowering's is the context
 * LowerContext inSublink returns (lower/conservative/context.ts SublinkContext), whose query holds no WITH of its own,
 * since PostgreSQL derives a WITH inside a correlated sub-link again at every row it is read at; a statement grizzle
 * writes by hand, which lowers no node, has its own (sql/written.ts writtenSublink). No other value is one.
 */
export interface SublinkScope {
	readonly [insideSublink]: "inSublink"
}

declare const builtInside: unique symbol

/**
 * What a sub-link holds, built in the scope inside it (SublinkScope) by a sub-link builder (sql/build.ts exists,
 * notExists, subquery, arrayInside, amongInside), or a rewrite of one (sql/build.ts rewrittenInside). Nothing else is one, so a
 * sub-link holds nothing its builder did not take through that scope.
 */
export type BuiltInside<T extends object> = T & { readonly [builtInside]: true }

/** A query a sub-link holds (Expr `exists`, `subquery`, `array`), built inside it (BuiltInside). */
export type SublinkQuery<Q extends OperandSelect> = BuiltInside<Q>

/**
 * An expression. A `clock` is a reading of the database's clock, as `of` says (ClockOf): the instant `instant`
 * (ClockInstant), the call's transaction's or that instant moved, counted in `unit` since the Unix epoch and floored,
 * cast to `type` as a placeholder of a parameter would be. It fills no slot of its own: the server reads it, never the
 * call, which states at most a moved instant's offset. An `access` is a level's LIMIT `expr` with the index order its
 * shape stated of the level (AccessTag), printed as `expr` alone.
 */
export type Expr =
	| { readonly kind: "column"; readonly table: string | undefined; readonly column: string }
	| { readonly kind: "excluded"; readonly column: string }
	| { readonly kind: "returning"; readonly side: "old" | "new"; readonly column: string }
	| { readonly kind: "param"; readonly slot: ValuePlaceholder; readonly type: TypeRef }
	| {
			readonly kind: "clock"
			readonly of: ClockOf
			readonly instant: ClockInstant
			readonly unit: ClockUnit
			readonly type: TypeRef
	  }
	| { readonly kind: "literal"; readonly value: LiteralValue; readonly type: TypeRef }
	| { readonly kind: "cast"; readonly expr: Expr; readonly type: TypeRef }
	| { readonly kind: "collate"; readonly expr: Expr; readonly collation: Collation }
	| { readonly kind: "access"; readonly access: AccessTag; readonly expr: Expr }
	| {
			readonly kind: "binary"
			readonly op: BinaryOperator
			readonly left: Expr
			readonly right: Expr
			readonly schema: string | undefined
	  }
	| { readonly kind: "negate"; readonly expr: Expr }
	| { readonly kind: "and"; readonly args: NonEmptyReadonlyArray<Expr> }
	| { readonly kind: "or"; readonly args: NonEmptyReadonlyArray<Expr> }
	| { readonly kind: "not"; readonly expr: Expr }
	| { readonly kind: "isTrue"; readonly expr: Expr }
	| { readonly kind: "isNotNull"; readonly expr: Expr }
	| {
			readonly kind: "between"
			readonly expr: Expr
			readonly low: Expr
			readonly high: Expr
			readonly not: boolean
	  }
	| {
			readonly kind: "inList"
			readonly expr: Expr
			/**
			 * At least two items (sql/build.ts isIn): PostgreSQL has no empty IN list, so an empty membership is
			 * `false` (`true` NOT) at its source, and stores an IN list of one item as the equality with it (`<>` NOT,
			 * parse_expr.c transformAExprIn), which is how a membership of one is written.
			 */
			readonly list: readonly [Expr, Expr, ...Array<Expr>]
			readonly not: boolean
	  }
	| {
			/**
			 * `<expr> = ANY (<array>)`, through the operator of `schema` where it names one (an extension type's): whether
			 * `expr` equals an element of `array`. Over a column, an index on it serves the comparison as one condition, its
			 * array read once (write/probe.ts keyedAt).
			 */
			readonly kind: "equalsAny"
			readonly expr: Expr
			readonly array: Expr
			readonly schema: string | undefined
	  }
	| {
			/**
			 * A value's membership among the values of one column of a set of rows (AmongOne): `<expr> = ANY
			 * (ARRAY(<rows>))`, its rows SELECT DISTINCT <key> FROM <from> [WHERE <where>] (sql/build.ts amongRows,
			 * amongCondition, the one place its SQL is spelled). A level's membership of one column is this condition
			 * once bound (sql/bind.ts amongEntries), and a write restricts the stored rows it joins to the values a CTE it
			 * holds gives by it (write/probe.ts amongHeld): its rows stated as rows, never as an array whose provenance a
			 * reader recovers from its syntax.
			 */
			readonly kind: "among"
			readonly among: AmongOne
	  }
	| { readonly kind: "exists"; readonly query: SublinkQuery<OperandSelect>; readonly not: boolean }
	| { readonly kind: "subquery"; readonly query: SublinkQuery<OperandSelect> }
	| { readonly kind: "array"; readonly query: SublinkQuery<Select> }
	| {
			/**
			 * Two rows compared place by place, `(l1, l2) op (r1, r2)`, each pair the two items at one place, each row
			 * printed `ROW(x)` of one item and `(a, b)` of more: `=` every pair equal, `<>` some pair unequal, an order
			 * the rows' lexicographic one through their first unequal pair (parse_expr.c make_row_comparison_op), null
			 * where that pair's comparison is, so two rows of one arity alone compare. A row is no expression of its own:
			 * it stands compared (`rowCompare`, `imageDiffers`), cast to a composite type (`composite`) or read as JSON
			 * (`rowJson`).
			 */
			readonly kind: "rowCompare"
			readonly op: RowOperator
			readonly pairs: NonEmptyReadonlyArray<readonly [Expr, Expr]>
	  }
	| {
			/**
			 * A row of `items` cast to the composite type `type`, printed `(a, b)::type`: one value of the type, which
			 * compares by its record operators (record_eq, nulls equal), never place by place as a row does. An item is
			 * a value, or an absent attribute (CompositeItem).
			 */
			readonly kind: "composite"
			readonly items: NonEmptyReadonlyArray<CompositeItem>
			readonly type: TypeRef
	  }
	| {
			/**
			 * Whether two rows' binary images differ, each pair the two items at one place, printed
			 * `record_image_ne(ROW(old...), ROW(new...))`, the function of PostgreSQL's `*<>`, which refuses two records of
			 * unequal arity: whether a write changed a row's image (physical/ddl/immutable.ts, recheck.ts), a backfill's
			 * drawn values a row's (deploy/diff/backfill.ts staged).
			 */
			readonly kind: "imageDiffers"
			readonly pairs: NonEmptyReadonlyArray<readonly [Expr, Expr]>
	  }
	| {
			/**
			 * A row of `items` as a JSON object of them, printed `to_jsonb(ROW(x))` of one item and `to_jsonb((a, b))` of
			 * more: a fused attachment's element (lower/shapes/attach).
			 */
			readonly kind: "rowJson"
			readonly items: NonEmptyReadonlyArray<Expr>
	  }
	| {
			/** A searched CASE, `CASE WHEN <when> THEN <result> … ELSE <else> END`: the result of the first when that holds. */
			readonly kind: "case"
			readonly whens: NonEmptyReadonlyArray<{ readonly when: Expr; readonly result: Expr }>
			readonly else: Expr
	  }
	| {
			/** A simple CASE, `CASE <operand> WHEN <when> THEN <result> … ELSE <else> END`: the result of the first when equal to it. */
			readonly kind: "simpleCase"
			readonly operand: Expr
			readonly whens: NonEmptyReadonlyArray<{ readonly when: Expr; readonly result: Expr }>
			readonly else: Expr
	  }
	| {
			/**
			 * A simple CASE whose whens are exhaustive of every value of its operand but NULL, printed with no ELSE,
			 * `CASE <operand> WHEN <when> THEN <result> … END`, so a NULL operand is NULL: a cases' over a closed id
			 * (lower/conservative/expr/index.ts casesSql).
			 */
			readonly kind: "exhaustiveCase"
			readonly operand: Expr
			readonly whens: NonEmptyReadonlyArray<{ readonly when: Expr; readonly result: Expr }>
	  }
	| FunctionCall
	| { readonly kind: "greatest" | "least"; readonly args: NonEmptyReadonlyArray<Expr> }
	| {
			/**
			 * COALESCE(value, …, otherwise): the first of its arguments that is not NULL, each evaluated only while every one
			 * before it is NULL.
			 */
			readonly kind: "coalesce"
			readonly args: NonEmptyReadonlyArray<Expr>
	  }
	| { readonly kind: "domainValue" }
	| User
	| PlRecord
	| {
			/** A PL/pgSQL special variable: a trigger's TG_ variables, or FOUND, whether the statement before it found a row. */
			readonly kind: "plSpecial"
			readonly name: "TG_TABLE_NAME" | "TG_TABLE_SCHEMA" | "TG_OP" | "FOUND"
	  }
	| { readonly kind: "field"; readonly record: PlRecord; readonly field: string }
	| RegclassRef
	| {
			/** ~ x, PostgreSQL's prefix bitnot of a bit string: it sets the hole and padding bits, so no set is read off it. */
			readonly kind: "complement"
			readonly expr: Expr
	  }
	| {
			/**
			 * lower(expr COLLATE "C") COLLATE pg_catalog.pg_c_utf8, a text's ASCII case fold (scalar/compute/registry.ts
			 * textLowerAscii): the C collation's ctype is C, so lower folds A to Z alone, byte by byte, and the fold is
			 * collated back as every text is, so the C collation reaches no comparison, index or regex.
			 */
			readonly kind: "lowerAscii"
			readonly expr: Expr
	  }
	| {
			/** NULLIF(expr, absent): a closed relation's absent cell as NULL, never a value that could feed another read. */
			readonly kind: "nullif"
			readonly expr: Expr
			readonly absent: Expr
	  }
	| {
			/** (array)[index], counted from 1, NULL past either end: a names constant's element. */
			readonly kind: "subscript"
			readonly array: Expr
			readonly index: Expr
	  }
	| {
			/**
			 * (record).attribute: an attribute of a composite value, a variant's tag or one of its arms' fields
			 * (ir/scalar.ts VariantType), NULL where the record is or the attribute is absent.
			 */
			readonly kind: "attribute"
			readonly record: Expr
			readonly attribute: string
	  }

/**
 * A relation as a regclass value, by its name: it prints as the quoted qualified name in a string literal cast to
 * pg_catalog's regclass, and a rewrite of schema object names (sql/transform.ts) moves it as it moves every other.
 */
export interface RegclassRef {
	readonly kind: "regclass"
	readonly relation: ObjectName
}

/**
 * A user name SQL spells without parentheses: CURRENT_USER, the role privileges are checked as (inside a SECURITY
 * DEFINER function, the function's owner), or SESSION_USER, the role the session authenticated as or SET SESSION
 * AUTHORIZATION named.
 */
export interface User {
	readonly kind: "user"
	readonly name: "CURRENT_USER" | "SESSION_USER"
}

/**
 * The name a target states for its output: its alias (`as`), printed `AS alias`, or none (`derived`), the name
 * PostgreSQL derives of its expression (FigureColname), printed bare.
 */
export type TargetName =
	| { readonly kind: "as"; readonly alias: string }
	| { readonly kind: "derived" }

export interface Target {
	readonly expr: Expr
	readonly name: TargetName
}

/**
 * One column of a relation input or a context source: its name, its type and its collation. A column of builtin text
 * names the fixed collation, so an input's text column carries pg_catalog.pg_c_utf8 like every stored column:
 * otherwise it has the database default collation, and a recursive CTE seeded from it disagrees with its step's stored
 * columns and is refused with 42P21.
 */
export interface ColumnDefinition {
	readonly name: string
	readonly type: TypeRef
	readonly collation: Collation | "default"
}

/**
 * What a relation input's array is checked by as its parameter is bound, beyond its element type: nothing, or a
 * refinement's domain, which the array is cast through before its element type, so PostgreSQL checks every element
 * against the domain's CHECK and the column keeps its base type: a declared relation parameter's refined column, whose
 * domain or pattern nothing on the host checks.
 */
export type ArrayCheck =
	| { readonly kind: "base" }
	| { readonly kind: "domain"; readonly domain: TypeRef }

/**
 * One column of a relation input read from arrays: its definition, whose type is the element type, the value
 * placeholder of the array of its values, one element per fact, in the input's fact order, and what checks the array
 * as it is bound.
 */
export interface ArrayColumn {
	readonly definition: ColumnDefinition
	readonly array: ValuePlaceholder
	readonly check: ArrayCheck
}

/**
 * One column of rows a row carries as arrays (ArraysSource `carried`): its definition, whose type is the element type,
 * and the array of its values, a column of the row that carries it, one element per row.
 */
export interface CarriedColumn {
	readonly definition: ColumnDefinition
	readonly array: Expr
}

/**
 * A relation input's columns as arrays, read in lockstep, one element per fact, each column a `C`: the arrays, and the
 * column each row's position among the facts is delivered as, 1 for the first, by the first column's array's subscripts
 * read in lockstep with the arrays, none where no reader needs the order.
 */
export interface InputArrays<C> {
	readonly columns: NonEmptyReadonlyArray<C>
	readonly ordinal: string | undefined
}

/** A relation input's columns as arrays, each a value placeholder its caller binds (ArraysSource `columns`). */
export interface ColumnArrays extends InputArrays<ArrayColumn> {
	readonly kind: "columns"
}

/**
 * One column of a write's relation input as its staged read delivers it (ArraysSource `input`, write/program/stages.ts):
 * its definition, whose type is the column's, the field of the input it holds, and how the read delivers it from the
 * input's stage (StagedRead).
 */
export interface StagedArray {
	readonly definition: ColumnDefinition
	readonly field: string
	readonly read: StagedRead
}

/**
 * How a staged read delivers one array's values from its stage's columns (sql/print.ts printStaged), each column named
 * by its place (sql/print.ts stageColumn): one column holding the element type itself (`column`); one holding its
 * pg_catalog base, cast to the element type, an installation's domain no stage column holds (`cast`, a set's bits
 * domain over its bit(n)); or a variant's attributes, a column each, built back into the variant's row (`row`).
 */
export type StagedRead =
	| { readonly kind: "column"; readonly column: string }
	| { readonly kind: "cast"; readonly column: string; readonly type: TypeRef }
	| {
			readonly kind: "row"
			readonly columns: NonEmptyReadonlyArray<string>
			readonly type: TypeRef
	  }

/**
 * A session's COPY stage of a write's relation input, as served: `create`, the text that makes it, run by a session as
 * one simple Query outside any transaction, as its login, once per session (the shell's wire/session.ts keys the stages
 * a session made by this text); and `copy`, its `COPY ... FROM STDIN (FORMAT binary)`, run as the unnamed statement,
 * which a flight sends to fill it and a session sends with no row to empty it after a flight that did not commit.
 */
export interface StageTexts {
	readonly create: EmittedText
	readonly copy: EmittedText
}

/**
 * The type a column of a stage holds (StageKind): a pg_catalog builtin, its typmod included, never an array; or
 * pgvector's vector(n), in the extension's own schema, the one type of no pg_catalog a stage column may hold: migrate
 * never alters or drops the extension's type, and a vector has no pg_catalog type its values travel as. No
 * installation domain, composite or enum is expressible, so a stage held by an idle session leaves every ALTER DOMAIN,
 * DROP DOMAIN, DROP TYPE and uninstall CASCADE of the installation free (PostgreSQL 19 refuses each over an object a
 * live table depends on, 0A000 or 2BP01): a value an installation's type checks is held as its pg_catalog base and
 * checked as the COPY admits it (StageCheck).
 */
export type StageType =
	| {
			readonly kind: "catalog"
			readonly type: Extract<TypeRef, { readonly kind: "builtin" }> & { readonly array: false }
	  }
	| { readonly kind: "vector"; readonly schema: TypeSchema; readonly dims: number }

/** The type a stage column of `type` is (StageType): its builtin, or the extension's vector of its dimensions. */
export const stageTypeRef = (type: StageType): TypeRef => {
	switch (type.kind) {
		case "catalog":
			return type.type
		case "vector":
			return {
				kind: "named",
				schema: type.schema,
				name: "vector",
				typmod: [type.dims],
				array: false
			}
	}
}

/** A column of a stage past its ordinal (StageCopy): its type and its collation. */
export interface StageKind {
	readonly type: StageType
	readonly collation: Collation | "default"
}

/**
 * A check a stage's COPY admits each row by, each column an index into its copy's columns (StageCopy): a column cast
 * to the domain a reader of its field checks it by (`domain`), or the columns of a variant's flattened row built back into the
 * variant's type, or its refinement's domain (`row`), which checks it as that cast does.
 */
export type StageCheck =
	| { readonly kind: "domain"; readonly column: number; readonly domain: TypeRef }
	| {
			readonly kind: "row"
			readonly columns: NonEmptyReadonlyArray<number>
			readonly type: TypeRef
	  }

/**
 * A write's relation input's copy into its stage (write/program/stages.ts): the stage, the temporary table of its
 * ordinal `o` and its columns `c1` to `ck` (sql/print.ts stageOrdinal, stageColumn) by its name in pg_temp, ON COMMIT
 * DELETE ROWS (sql/catalog.ts StageStatement); its columns past the ordinal, each a pg_catalog kind (StageKind), the
 * stage's heading, by which, and its rank among the write's inputs of that heading, the stage is named; and the checks
 * its COPY admits each row by (StageCheck).
 */
export interface StageCopy {
	readonly stage: string
	readonly columns: NonEmptyReadonlyArray<StageKind>
	readonly checks: ReadonlyArray<StageCheck>
	/**
	 * The indexes among `columns` of the attributes of a variant's flattened row past its tag, NULL where the row's arm
	 * holds none there, its arm's design: every other column of the stage, its ordinal and its document, NOT NULL
	 * (sql/print.ts printStageColumns), so no COPY a login sends stages a NULL where no value of grizzle's holds one.
	 */
	readonly armed: ReadonlyArray<number>
}

/**
 * A load's added table of one relation (load/stage.ts, load/types.ts Twin): the temporary table, ON COMMIT DELETE ROWS,
 * its `name` in pg_temp, that the load's insert into the relation fills with the primary key of each row it inserted,
 * each key column by its name in the relation's table and its kind, a pg_catalog base as a stage's (StageKind), so a
 * session holding it holds no installation type, after `load_document`, the least document stating the key. It holds
 * no index: an index of a table emptied at every COMMIT is rebuilt there, which invalidates every plan over it, so a
 * load's reads of it are whole-set (a hash join, an anti-join), as its advice fixes them.
 */
export interface AddedTable {
	readonly name: string
	/** Its leading column's name, each row's document's ordinal: a twin's `load_document`, the refusals' `document`. */
	readonly document: string
	readonly columns: NonEmptyReadonlyArray<{ readonly name: string; readonly kind: StageKind }>
}

/**
 * A load's table of one write carrier (write/carriers/carriers.ts WriteCarrier, sql/carriers.ts carrierTable): the
 * temporary table, ON COMMIT DELETE ROWS, its `name` in pg_temp, that the load's statement filling the carrier inserts
 * its rows into and every later statement of the apply reads them from, in place of the transaction's settings a call's
 * carrier travels in, since a load's rows already stand in its session's tables. Each column is the carrier column of
 * its name, of a pg_catalog kind as a stage's (StageKind), so a session holding it holds no installation type; a carrier
 * of no column, the unit relation's, is a table of no column, a row per row its fill makes. It holds no index, as an
 * added table holds none (AddedTable): every read of it is whole.
 */
export interface CarrierTable {
	readonly name: string
	readonly columns: ReadonlyArray<{ readonly name: string; readonly kind: StageKind }>
}

/**
 * Rows as arrays, one array per column, all of one length, read in lockstep, one row per index: a relation input's,
 * each array a value placeholder its caller binds (`columns`), or, for an input of no column, which PostgreSQL holds as
 * rows of no column, the count of its facts; or the rows a row of the statement carries (`carried`), each array a
 * column of that row, an expression over a row in scope where the arrays are read (lower/shapes/share/keyed.ts
 * KeyedLowering carried: a sub-query's rows at each row of what drives it, its one evaluation there); or a write
 * carrier's rows (`setting`), each array a transaction-local setting's text cast to its column's array type
 * (sql/carriers.ts carrierReading), or the locks a borrow statement recorded, as its guard reads them
 * (write/borrow/statement.ts buildGuard), read as one function scan PostgreSQL evaluates once a statement, planned
 * apart under its alias (sql/print.ts printSettingRows).
 */
export type ArraysSource =
	| ColumnArrays
	| {
			/**
			 * A write's relation input `input` (core/certificate.ts InputKey), each column with the column of the input's
			 * stage that holds it, `stage` the stage's name in pg_temp (write/program/stages.ts): every call copies the
			 * input's rows into its stage before the first statement that reads it (sql/print.ts printStaged).
			 */
			readonly kind: "input"
			readonly input: InputKey
			readonly stage: string
			readonly arrays: InputArrays<StagedArray>
			/** The alias the staged read scans the stage under, inside its planned-apart select (sql/print.ts
			 * printStaged), which the binding names and its plan's staged advice targets (sql/plan.ts PlanScan `input`). */
			readonly scan: string
	  }
	| { readonly kind: "count"; readonly count: ValuePlaceholder }
	| { readonly kind: "carried"; readonly columns: NonEmptyReadonlyArray<CarriedColumn> }
	| { readonly kind: "setting"; readonly columns: NonEmptyReadonlyArray<CarriedColumn> }

/**
 * One key of a probed table bound to a value of the row that drives the probe, a column of a source before it, and
 * compared by equality: the builtin operator, or the extension's qualified one over a vector (`schema`, as Expr
 * `binary` holds it). The key is a column of the table (`column`), or a computed key over its columns
 * (sql/requests.ts ComputedKey), its expression reading them unqualified, read under the probe's inner alias
 * (`probedKeyAt`), and `columns` the columns it reads.
 */
export interface ProbeColumn {
	readonly key: ProbedKey
	readonly value: Expr
	readonly schema: string | undefined
}

/** What a probe binds of its table (ProbeColumn): a column, or a computed key's expression and the columns it reads. */
export type ProbedKey =
	| { readonly kind: "column"; readonly column: string }
	| {
			readonly kind: "computed"
			readonly expr: Expr
			readonly columns: NonEmptyReadonlyArray<string>
	  }

/** The columns of its table a probed key reads (ProbedKey). */
export const probedColumns = (key: ProbedKey): NonEmptyReadonlyArray<string> =>
	key.kind === "column" ? [key.column] : key.columns

/** A column a read driven by a row delivers (FromSource `probe`): the stored table's column it reads, and the
 * statement's own generated name it delivers it under. */
export interface DrivenColumn {
	readonly read: string
	readonly as: string
}

/**
 * How a probe reaches a stored table's rows from its driving row: at a key, at most one row, its columns of the table,
 * none for a range key whose scalars are none, which its range's overlap in the probe's filter reaches (laws/model/uniques.ts
 * UniqueObject `range`); at its bound columns, every row there in no order (`rows`), fenced by OFFSET 0, none for a
 * range alone, which its filter reaches (sql/bind.ts probeEntry); at a group, the group's rows in `order`, its columns
 * of the table, never none; or at a group's last row in `order`, at most one. `arbiter` reaches a key as `key` does,
 * the key an insert of its statement arbitrates the table at: the probe is that arbitration, an exact repeat's or a
 * conflict's read at the written relation's whole key, which PostgreSQL's unique check decides
 * (write/insert/protocol.ts), so the isolation facts read it as one wherever it stands (program/isolation/extract.ts,
 * Context `probe`).
 */
export type ProbeBy =
	| { readonly kind: "key"; readonly columns: ReadonlyArray<ProbeColumn> }
	| { readonly kind: "arbiter"; readonly columns: ReadonlyArray<ProbeColumn> }
	| { readonly kind: "rows"; readonly columns: ReadonlyArray<ProbeColumn> }
	| {
			readonly kind: "group" | "last"
			readonly columns: NonEmptyReadonlyArray<ProbeColumn>
			readonly order: NonEmptyReadonlyArray<string>
	  }

/**
 * One column of a stored table a read in its level binds (LevelAccess `seek`): `column`, the column, and `condition`,
 * the conjunct of its level's WHERE or ON that binds it, as it was written there, an equality of the column with a value
 * its level fixes, its membership in a list of such values, or its equality with an element of such an array: the
 * binding pass moved it out of the WHERE or ON into the read (sql/bind.ts), and the printer prints it back as one of
 * the read's level's conjuncts, where PostgreSQL makes it an index condition of the read's scan.
 */
export interface SeekBinding {
	readonly column: string
	readonly condition: Expr
}

/** A column an ordered read reads its index in after its equality prefix, in its direction (LevelAccess `ordered`). */
export interface OrderedColumn {
	readonly column: string
	readonly dir: Direction
}

/**
 * How a stored table read in its level is reached (FromSource `read`): whole, a scan of every row; by a seek, its
 * `bound` columns bound to values its level fixes; at the tuple id `at` reads, a column of a probe of the same table
 * that found the row, the target of a write bound by another item of its statement (`tid`); or by an index order its
 * shape stated (AccessTag: `ordered`, `nearest`) or a predicate the binding pass classified by its operator and its
 * column's kind (`range`, `allen`, `network`, `search`), after the equality prefix `bound` it adds:
 * - `ordered`: its level's ORDER BY read in the index's order, `order` the columns it orders by, bounded by its LIMIT;
 * - `range`: `column` bounded by `conditions`, fixed values on one side or both, or a text column's prefix;
 * - `allen`: `column`, a range, in the Allen relation `condition` states, GiST, its scalar prefix through btree_gist;
 * - `network`: `column`, an inet or cidr, in the containment `condition` states, GiST under inet_ops;
 * - `nearest`: `column`, a vector, read in the order of its distance from the query's, which its level's ORDER BY
 *   states, HNSW, no prefix;
 * - `search`: `columns`, each a search document or a text, matching `condition`, its match or an OR of its matches, a
 *   query's lexemes or a call's pattern, each column's GIN index a bitmap of it, ORed, no prefix.
 * Each condition is printed as a conjunct of its level's WHERE, or of the ON of the join step its read is the source
 * of, the bound ones first (`readConditions`); an order stays its level's ORDER BY.
 */
export type LevelAccess =
	| { readonly kind: "whole" }
	| { readonly kind: "seek"; readonly bound: NonEmptyReadonlyArray<SeekBinding> }
	| {
			/**
			 * Byte strings no B-tree entry holds, bound by equality, several: one equality of their row,
			 * `ROW(<alias>.<column>, ...)::<type> = ROW(<value>, ...)::<type>`, both rows cast to the composite type of the
			 * hash index over them (sql/bind.ts HashRow), so PostgreSQL keeps it one record equality its index condition
			 * reads, where two bare row constructors would be a conjunct per column no index serves.
			 */
			readonly kind: "row"
			readonly type: TypeRef
			readonly columns: NonEmptyReadonlyArray<string>
			readonly values: NonEmptyReadonlyArray<Expr>
	  }
	| { readonly kind: "tid"; readonly at: Expr }
	| {
			readonly kind: "ordered"
			readonly bound: ReadonlyArray<SeekBinding>
			/**
			 * The columns `bound` binds by an `=` that fixes no order, a vector's, which its level's ORDER BY states first,
			 * each of one value in every row it reads (sql/bind.ts orderedIndex), so its index's order is the ORDER BY's.
			 */
			readonly leading: ReadonlyArray<string>
			readonly order: NonEmptyReadonlyArray<OrderedColumn>
			readonly use: OrderedUse
	  }
	| {
			readonly kind: "range"
			readonly bound: ReadonlyArray<SeekBinding>
			readonly column: string
			readonly conditions: NonEmptyReadonlyArray<Expr>
			readonly use: RangeUse
	  }
	| {
			readonly kind: "allen" | "network"
			readonly bound: ReadonlyArray<SeekBinding>
			readonly column: string
			readonly condition: Expr
	  }
	| { readonly kind: "nearest"; readonly column: string }
	| {
			readonly kind: "search"
			readonly columns: NonEmptyReadonlyArray<string>
			readonly condition: Expr
	  }

/**
 * How a derived table reads the items before it in its level: not at all (`false`), derived once; LATERAL (`true`),
 * derived again for each row before it; or LATERAL at values of theirs that may repeat (`perValue`), each of a type a
 * hash class serves (lower/conservative/context.ts `#lateralOf`), derived once for each distinct value of
 * them, memoized (sql/plan.ts JoinMethod `memoize`) where it reads only them and calls no VOLATILE function (sql/bind.ts
 * derivedEntry `reading`) and its level lets PostgreSQL key its cache by them alone (sql/bind.ts levelJoins
 * `memoized`), else again for each row.
 */
export type Lateral = boolean | "perValue"

/** The name a CTE's read states it under: an alias (`as`), printed `AS alias`, or its CTE's own name (`own`). */
export type CteAlias = { readonly kind: "as"; readonly alias: string } | { readonly kind: "own" }

/**
 * A FROM item that is no join chain: a relation, a CTE reference, a derived table, a function's rows, a relation
 * input's arrays, a VALUES list, a context source, or a write's read of a stored table driven by its rows, a probe or
 * the row an arbitration met. A join chain joins sources only, so its length is never a depth.
 */
export type FromSource =
	| {
			/**
			 * A stored table or a view read in its level as the lowering states it, the logical read: its binding, if any, is
			 * a conjunct of its level's WHERE or ON. The binding pass (sql/bind.ts) makes every one a `read` or a `probe`, a
			 * world view's or an apart view's a `view`, so no bound statement holds one.
			 */
			readonly kind: "table"
			readonly table: ObjectName
			readonly alias: string
	  }
	| {
			/**
			 * A stored table or a view read in its level, bound (sql/bind.ts): printed `<table> AS "<alias>"`, its access's
			 * conditions or its tuple id's equality printed as conjuncts of the WHERE of its level, or of the ON of the join
			 * step it is the source of (LevelAccess, readConditions).
			 */
			readonly kind: "read"
			readonly table: ObjectName
			readonly alias: string
			readonly access: LevelAccess
	  }
	| {
			/**
			 * A view read in its level, bound (sql/bind.ts): a world view's instance or an apart view, printed `<view> AS
			 * "<alias>"`, which PostgreSQL plans from the view's installed text, the reader's conjuncts pushed past its
			 * barrier where they are leak-free; its plan item the rows PostgreSQL reads by a plan of its own choosing
			 * (sql/plan.ts PlanScan `rows`), never a scan grizzle states.
			 */
			readonly kind: "view"
			readonly view: ObjectName
			readonly alias: string
	  }
	| {
			/**
			 * The stored rows of a table that one driving row reaches by a key or a group (ProbeBy), read once per driving
			 * row: `LATERAL (SELECT "<inner>"."<read>", ... FROM <table> AS "<inner>" WHERE "<inner>"."<by column>" =
			 * <value> AND ... AND <filter> <tail>) AS "<alias>"("<as>", ...)`, the tail a key's `LIMIT 1`, a group's
			 * `ORDER BY <order>`, a group's last row's `ORDER BY <order> DESC LIMIT 1`. A subquery that sorts or limits is
			 * never flattened into a join (prepjointree.c is_simple_subquery), and one in an EXISTS that reads the outer
			 * row in its FROM is never a semi-join (subselect.c convert_EXISTS_sublink_to_join), so PostgreSQL plans it
			 * apart, once per driving row with its values as parameters, and a driver of no row reads nothing. It stands
			 * only as an inner FROM item beside its driver or in an EXISTS, never under an outer join. Every value and
			 * filter reads the row that drives it or the probed row, `<inner>`. The one source a write statement reads a
			 * stored table through, so no write reads a relation whole.
			 */
			readonly kind: "probe"
			readonly table: ObjectName
			readonly inner: string
			readonly by: ProbeBy
			readonly filter: ReadonlyArray<Expr>
			readonly columns: NonEmptyReadonlyArray<DrivenColumn>
			readonly alias: string
	  }
	| {
			/**
			 * A CTE of its statement read by its name, under `alias` or its own name: its rows a set (`set`) where its
			 * definition's query is one, as the read of a defined CTE states (sql/build.ts definedRefAs), and otherwise, or
			 * where its reader states nothing of them, rows that may repeat (`operand`, sql/build.ts cteRefAs).
			 */
			readonly kind: "cte"
			readonly name: string
			readonly alias: CteAlias
			readonly rows: SourceRows
	  }
	| {
			/**
			 * A transition table of the statement trigger whose function reads it (CreateTransitionTrigger): the rows the
			 * statement wrote, as it left them (`news`) or found them (`olds`), under `alias`.
			 */
			readonly kind: "transition"
			readonly table: TransitionTable
			readonly alias: string
	  }
	| { readonly kind: "enclosing"; readonly name: string; readonly alias: string }
	| {
			readonly kind: "derived"
			/**
			 * A query whose rows may repeat only under a core that is an operand or deduplicates (OperandCore). Its
			 * output names are the table's columns (selectColumns), each target its own, a set operation's
			 * its left arm's: the one place they are stated, which the printer lists after the alias.
			 */
			readonly query: OperandSelect
			readonly alias: string
			readonly lateral: Lateral
	  }
	| {
			/**
			 * A function's rows, its columns as the call names or defines them (FunctionColumns): a set (`set`) where its
			 * builder proves no two of them equal (a call of one row or none, rows WITH ORDINALITY numbers, a series of
			 * distinct values, a multirange's ranges), and otherwise rows that may repeat (`operand`), an array's elements
			 * among them.
			 */
			readonly kind: "function"
			readonly call: Call
			readonly alias: string
			readonly columns: FunctionColumns
			readonly lateral: boolean
			readonly rows: SourceRows
	  }
	| {
			/**
			 * Rows as arrays (sql/print.ts): a relation input, a relation parameter's or a write's member slot, its columns'
			 * arrays read in lockstep, or its count of rows of no column; or the rows a row in scope carries as arrays.
			 */
			readonly kind: "arrays"
			readonly source: ArraysSource
			readonly alias: string
	  }
	| {
			/**
			 * A VALUES list, `(VALUES (...), ... OFFSET 0) AS <alias>(<column>, ...)` (sql/print.ts): fenced, so PostgreSQL
			 * plans it apart under its alias, the relation its level reads, where it would pull the list up into the
			 * level as a relation of its own naming, `*VALUES*` (a single row's `*RESULT*`), no advice target the scope
			 * mints.
			 */
			readonly kind: "values"
			readonly rows: NonEmptyReadonlyArray<ReadonlyArray<Expr>>
			readonly alias: string
			/**
			 * At least one column: PostgreSQL has no VALUES row of no value. A row of no column is the derived
			 * `(SELECT)`.
			 */
			readonly columns: NonEmptyReadonlyArray<string>
	  }
	| ContextSource

/** The name a source's columns are qualified by where it is read: its alias, or a CTE's own name where it states none. */
export const sourceQualifier = (source: FromSource): string =>
	source.kind !== "cte"
		? source.alias
		: source.alias.kind === "as"
			? source.alias.alias
			: source.name

/** The alias a source states, none of a CTE read under its own name (CteAlias `own`). */
export const statedSourceAlias = (source: FromSource): string | undefined =>
	source.kind !== "cte" ? source.alias : source.alias.kind === "as" ? source.alias.alias : undefined

/** `source` with the alias it states renamed by `rename`: a CTE read under its own name states none, kept. */
export const renamedSourceAlias = (
	source: FromSource,
	rename: (alias: string) => string
): FromSource => {
	if (source.kind !== "cte") {
		return { ...source, alias: rename(source.alias) }
	}
	return source.alias.kind === "own"
		? source
		: { ...source, alias: { kind: "as", alias: rename(source.alias.alias) } }
}

/** `source` read under `alias`. */
export const sourceAs = (source: FromSource, alias: string): FromSource =>
	source.kind === "cte" ? { ...source, alias: { kind: "as", alias } } : { ...source, alias }

/**
 * What a FROM source states of its rows where nothing else in it shows it, a CTE's and a function's: `set`, no two of
 * them equal, or `operand`, rows that may repeat, as a core's `operand` (CoreProjection), which a keyed read over the
 * source is no set of (sql/build.ts keyedRead).
 */
export type SourceRows = "set" | "operand"

/**
 * The columns of a function's rows as its FROM item states them: `named`, the column alias list of a function whose
 * result type its declaration states, an empty one none, each row `WITH ORDINALITY` numbered by its place among them,
 * from 1, in one more column after the function's own where `ordinality` says so, the one order SQL states of a
 * function's rows, the number's column last in the list; or `defined`, the column definition list of a function that
 * returns SETOF record, each column's name, type and collation stated at the call, which is the type its rows are read
 * by (a rule judge's delta reader, physical/ddl/deltas.ts addReaders): a function's result column carries no collation
 * of its own, so only a definition list reads a text a function returns under pg_catalog.pg_c_utf8. PostgreSQL numbers
 * no row of a call whose columns it defines (ROWS FROM alone does), and defines no empty list.
 */
export type FunctionColumns =
	| {
			readonly kind: "named"
			readonly names: ReadonlyArray<string>
			readonly ordinality: boolean
	  }
	| { readonly kind: "defined"; readonly definitions: NonEmptyReadonlyArray<ColumnDefinition> }

/** The names a function's FROM item gives its rows' columns (FunctionColumns), the number's last where it numbers them. */
export const functionColumnNames = (columns: FunctionColumns): ReadonlyArray<string> =>
	columns.kind === "named" ? columns.names : columns.definitions.map((c) => c.name)

/** One join of a join chain: its source joined to everything before it, on a condition or crosswise. */
/**
 * One step of a join chain: an inner join on a condition, a LEFT JOIN on one, which keeps each row before it that meets
 * no row of its source, that source's columns NULL, or a cross join.
 */
export type JoinStep =
	| { readonly kind: "on"; readonly source: FromSource; readonly on: Expr }
	| { readonly kind: "left"; readonly source: FromSource; readonly on: Expr }
	| { readonly kind: "cross"; readonly source: FromSource }

/**
 * Sources joined left to right, `a JOIN b ON p CROSS JOIN c` being `(a JOIN b ON p) CROSS JOIN c`: one node however
 * many sources it joins.
 */
export interface JoinChain {
	readonly kind: "joins"
	readonly first: FromSource
	readonly steps: NonEmptyReadonlyArray<JoinStep>
}

export type FromItem = FromSource | JoinChain

/**
 * The conditions a bound read states of its level (FromSource `read`): its access's bindings, each the conjunct it was
 * bound by, then the conditions its shape stated (LevelAccess), or its tuple id's equality, `"<alias>".ctid = <at>`;
 * none for a read of every row or by its distance's order, or for any other source.
 * They print as conjuncts of its level's WHERE, or of the ON of the join step it is the source of (`levelConditions`).
 */
export const readConditions = (source: FromSource): ReadonlyArray<Expr> => {
	if (source.kind !== "read") {
		return []
	}
	const access = source.access
	switch (access.kind) {
		case "whole":
		case "nearest":
			return []
		case "seek":
		case "ordered":
			return access.bound.map((b) => b.condition)
		case "row": {
			const type = access.type
			return [
				{
					kind: "binary",
					op: "=",
					left: {
						kind: "composite",
						items: mapNonEmpty(access.columns, (column) => ({
							kind: "column",
							table: source.alias,
							column
						})),
						type
					},
					right: { kind: "composite", items: access.values, type },
					schema: undefined
				}
			]
		}
		case "range":
			return [...access.bound.map((b) => b.condition), ...access.conditions]
		case "allen":
		case "network":
			return [...access.bound.map((b) => b.condition), access.condition]
		case "search":
			return [access.condition]
		case "tid":
			return [
				{
					kind: "binary",
					op: "=",
					left: { kind: "column", table: source.alias, column: "ctid" },
					right: access.at,
					schema: undefined
				}
			]
	}
}

/**
 * The conditions of the bound reads of a FROM list that its level's WHERE states (`readConditions`): a FROM list's
 * item's, a join chain's first source's and each cross join's source's; a join step on a condition states its source's
 * in its ON.
 */
export const levelConditions = (from: ReadonlyArray<FromItem>): ReadonlyArray<Expr> =>
	from.flatMap((item) =>
		item.kind === "joins"
			? [
					...readConditions(item.first),
					...item.steps.flatMap((step) =>
						step.kind === "cross" ? readConditions(step.source) : []
					)
				]
			: readConditions(item)
	)

/**
 * A context's one fact (sql/print.ts printContextSource), read where its claims stand (ContextClaims): one row when the
 * claims hold a fact of `context`, each column its field's claim, read by the column's type and collated as the column
 * is; no row when they hold none; refused when the transaction entered no claims, or a claim is no value of the type
 * it is judged by (ContextColumn `judged`). Every claim the statement reads at the source is a column reference to it,
 * so the source reads the claims and judges them once, however many columns are read.
 */
export interface ContextSource {
	readonly kind: "context"
	readonly context: string
	/**
	 * Every field the context declares, in its heading's order, at least one (ir/desc.ts ContextDesc): its claim's key,
	 * and the column it is delivered as.
	 */
	readonly columns: NonEmptyReadonlyArray<ContextColumn>
	/**
	 * The installation's refusal function (write/refusal.ts), which the source refuses its claims through where its
	 * transaction entered none, or a claims document that is none.
	 */
	readonly refusal: QualifiedFunctionRef
	/** Where the source reads its claims (ContextClaims). */
	readonly claims: ContextClaims
	/**
	 * The alias of the claims' one row inside the source, the one item of the source's own level, which
	 * PostgreSQL plans apart under the source's alias (sql/print.ts printContextSource): an alias of the statement's, so
	 * its advice names that row as it names every relation (sql/bind.ts).
	 */
	readonly inner: string
	readonly alias: string
}

/**
 * Where a context source reads its claims, by who reads them (ir/physical.ts ClaimsReading):
 *
 * - `verified`, an object the installation creates: the transaction's claims document through `reader`, the
 *   installation's claims reader (physical/ddl/session.ts), as jsonb, its member for the context holding exactly the
 *   source's fields, each the member's JSON string at the field's key; refused through the source's refusal function
 *   when the transaction entered no claims document or one that is none, or the member holds any other keys.
 * - `entered`, a statement a Db sends: each field's setting its prologue entered (core/parameters.ts claimSetting), an
 *   array of the field's claim, none where the Db holds no fact of the context, unnested in lockstep; refused through
 *   the source's refusal function where no prologue entered it.
 */
export type ContextClaims =
	| { readonly kind: "verified"; readonly reader: QualifiedFunctionRef }
	| { readonly kind: "entered" }

/**
 * One field of a context source: the key of its claim in the context's member; the column it is delivered as, of its
 * base type; and the type its claim is judged by where the source reads the member, its field's own: a domain's, a
 * pattern's or a roster's domain, else its base. Whoever set the claims, a Db or a direct writer by hand, a claim its
 * refinement refuses raises the domain's 23514 wherever the context is read, never reaching a reader as a base value.
 */
export interface ContextColumn {
	readonly field: string
	readonly column: ColumnDefinition
	readonly judged: TypeRef
}

/**
 * Why a plain core, one without DISTINCT, delivers no row twice: the proof a set core carries in place of a duplicate
 * elimination, a claim its builder states and the SQL audit holds it to where the core's own shape shows it.
 *
 * - `oneRow`: at most one row: no FROM, aggregates and no GROUP BY, or the body of a query whose LIMIT is 1.
 * - `grouped`: grouped, each GROUP BY expression among its targets, so each group is one row.
 * - `keyed`: every source its FROM reads is a set, and its targets hold a key of their rows: a stored relation's or a
 *   catalog's key, a set's whole heading, or a key its WHERE fixes.
 * - `certified`: the physical analysis proved its plain form unique, which the plan's multiplicity certificate states.
 * - `input`: it reads relation inputs' arrays, which the host codec made sets, through every column, or a staged member
 *   slot's carrier, which holds those arrays' rows (write/program/slot-carriers.ts).
 * - `facts`: grouped by each of its targets and each float target's being -0, so it delivers no fact twice: a set of
 *   facts by their identity (ir/compare.ts factSet), where -0 and +0 at otherwise equal targets are two rows.
 */
export type RowsProof = "oneRow" | "grouped" | "keyed" | "certified" | "input" | "facts"

/**
 * What every core holds besides its projection. An empty FROM, GROUP BY or `among` is none. Its WHERE and HAVING are
 * each the list of their conjuncts, the empty list none. Each membership of `among` (Among) is a conjunct of its WHERE. `among` is a set, each membership once by
 * its identity (sql/identity.ts distinctAmong), as every builder of one makes it (sql/identity.ts withAmong,
 * sql/pull-up.ts flattened), so no level restates a membership it holds.
 */
interface CoreFrame {
	readonly kind: "core"
	readonly from: ReadonlyArray<FromItem>
	readonly where: ReadonlyArray<Expr>
	readonly among: ReadonlyArray<Among>
	readonly groupBy: ReadonlyArray<Expr>
	readonly having: ReadonlyArray<Expr>
}

/**
 * One column of a level's membership (Among): its value `expr`, an expression over the level's items; the value `key`
 * of the membership's rows it is compared with, an expression over the membership's own FROM; and the schema of the
 * equality its type resolves where it names one (ir/compare.ts operatorSchemaOf), as an `= ANY` names its operator.
 */
export interface AmongColumn {
	readonly expr: Expr
	readonly key: Expr
	readonly schema: string | undefined
}

/**
 * A membership a level restricts its rows by (CoreFrame `among`): it keeps a row whose columns, taken together, are one
 * of its rows, the tuples of its columns' keys (AmongColumn `key`) over each row of `from` that `where` keeps, each
 * column compared with its own key by its type's equality. The aliases `from` declares are seen by the keys and `where`
 * alone, as a sub-query's are. Its rows are the parts of one query and no query: each column has its key, and no
 * grouping, ordering or limit stands among them. sql/build.ts amongRows states them as the query SELECT DISTINCT of the
 * keys. The lowering states one where a read of an existence test's right side is restricted to its left side's keys
 * (lower/conservative/context.ts restrictedBy). There `from` reads the left side's CTE and each key is the left side's
 * key its column pairs with. It is a field of its level beside the WHERE, so no OR, NOT or CASE holds one: it restricts
 * the level's rows and nothing else. Its SQL is sql/build.ts amongCondition's.
 */
export type Among = BuiltInside<AmongBody>

/**
 * What a membership (Among) states: its columns, its FROM and its WHERE, the rows of the `= ANY (ARRAY(...))` or EXISTS
 * sub-link it is printed as, built inside it (sql/build.ts amongInside).
 */
export interface AmongBody {
	readonly columns: NonEmptyReadonlyArray<AmongColumn>
	readonly from: ReadonlyArray<FromItem>
	readonly where: ReadonlyArray<Expr>
}

/** A membership of one column (Among), what a condition states (Expr `among`). */
export type AmongOne = Among & { readonly columns: readonly [AmongColumn] }

/**
 * A core whose rows are a set (SELECT DISTINCT, DISTINCT ON, or a plain core carrying its RowsProof), which may stand
 * anywhere a query stands.
 */
export type SetCore = CoreFrame & (ProvedProjection | DistinctProjection)

/**
 * A plain core with no proof: its rows may repeat, so it stands only as the operand of the operator that makes them a
 * set: an arm of UNION, INTERSECT or EXCEPT, the query of EXISTS, IN or a scalar subquery, or a derived table under a
 * core that is itself one or deduplicates (the SQL audit holds every operand there).
 */
export type OperandCore = CoreFrame & OperandProjection

/** A SELECT core: its projection over its FROM, a set core or an operand. */
export type SelectCore = SetCore | OperandCore

/** A plain core's projection under its proof. */
interface ProvedProjection {
	readonly distinct: false
	readonly rows: RowsProof
	readonly targets: ReadonlyArray<Target>
}

/** A plain core's projection whose rows may repeat. */
interface OperandProjection {
	readonly distinct: false
	readonly rows: "operand"
	readonly targets: ReadonlyArray<Target>
}

/**
 * DISTINCT, or DISTINCT ON its expressions, at least one, which reads at least one target, as PostgreSQL's grammar
 * requires.
 */
interface DistinctProjection {
	readonly distinct: true | { readonly on: NonEmptyReadonlyArray<Expr> }
	readonly targets: NonEmptyReadonlyArray<Target>
}

/**
 * What a core delivers of each row it reads: `distinct` is false for none, under its `rows` (a proof, or `operand`), true
 * for DISTINCT, or DISTINCT ON its expressions. A core of no target reads one row of no column for each row of its
 * FROM, the unit relation's rows.
 */
export type CoreProjection = ProvedProjection | OperandProjection | DistinctProjection

/**
 * A set-operation arm: a core, or a parenthesized full query with its own clauses. A set operation nests only as the
 * body of such a query, so a chain of one operator is one node however many arms it has.
 */
export type SetOperand = SelectCore | OperandSelect

/** A set arm: a set core, or a parenthesized query whose rows are a set. */
export type SetArm = SetCore | Select

/** At least two arms combined by one operator, left to right: `a op b op c` is `(a op b) op c`. */
export type SetOperation =
	| {
			readonly kind: "setOp"
			readonly op: "UNION" | "INTERSECT" | "EXCEPT"
			readonly arms: readonly [SetOperand, SetOperand, ...Array<SetOperand>]
	  }
	| UnionAll

/** A UNION ALL: over set arms under its proof, over any arms under its query's LIMIT 1, or over any arms as an operand. */
export type UnionAll =
	| {
			readonly kind: "setOp"
			readonly op: "UNION ALL"
			readonly rows: "disjoint" | "certified"
			readonly arms: readonly [SetArm, SetArm, ...Array<SetArm>]
	  }
	| {
			readonly kind: "setOp"
			readonly op: "UNION ALL"
			readonly rows: "oneRow"
			readonly arms: readonly [SetOperand, SetOperand, ...Array<SetOperand>]
	  }
	| {
			readonly kind: "setOp"
			readonly op: "UNION ALL"
			readonly rows: "operand"
			readonly arms: readonly [SetOperand, SetOperand, ...Array<SetOperand>]
	  }

/** A set operation whose rows are a set: every one but a UNION ALL that stands as an operand. */
export type SetSetOperation = Exclude<SetOperation, { readonly rows: "operand" }>

/** A query body whose rows are a set. */
export type SelectBody = SetCore | SetSetOperation | Select

/** Any query body: one whose rows may repeat stands only as an operand (OperandSelect). */
export type OperandBody = SelectCore | SetOperation | OperandSelect

/** The name a target delivers its column under: its alias, a bare column's own name, or none for any other. */
/** The alias a target states (TargetName `as`), which its builder gave it: a defect, naming `what`, where it derives its name. */
export const statedAlias = (target: Target, what: string): string =>
	target.name.kind === "as" ? target.name.alias : defect(`${what}: a target that states its alias`)

export const targetColumnName = (target: Target): string | undefined =>
	target.name.kind === "as" ? target.name.alias : columnRefName(target.expr)

/**
 * The name PostgreSQL gives an unaliased output that is a column reference, whatever relation it reads: a column of a
 * FROM item, EXCLUDED's or RETURNING's old or new row's, each its column's name (FigureColname of a ColumnRef); none for
 * any other expression.
 */
const columnRefName = (expr: Expr): string | undefined =>
	expr.kind === "column" || expr.kind === "excluded" || expr.kind === "returning"
		? expr.column
		: undefined

/**
 * The column names a query body's output carries, position by position, as PostgreSQL derives them: a target's alias,
 * or for an unaliased column reference, EXCLUDED's and RETURNING's included, the column's own name (columnRefName); undefined for any other unaliased target. A set
 * operation's names are its left arm's, as PostgreSQL takes them. The printer's scope check (sql/scope.ts) holds a set
 * operation's ORDER BY and every reader of a CTE or a derived table to these, and the kernel's audit a set operation's
 * arms' names, so the rename to a public heading (sql/naming.ts) reads the same names.
 */
export const bodyPositionNames = (body: OperandBody): ReadonlyArray<string | undefined> =>
	firstCore(body).targets.map(targetColumnName)

/**
 * The core a query body's output is shaped by: the body's own, a set operation's left arm's, as PostgreSQL takes a set
 * operation's columns from it, and a parenthesized query's body's.
 */
export const firstCore = (body: OperandBody): SelectCore => {
	switch (body.kind) {
		case "core":
			return body
		case "setOp":
			return firstCore(body.arms[0])
		case "select":
			return firstCore(body.body)
	}
}

/**
 * The columns of a derived table or a query CTE over `select`: its output names (bodyPositionNames), which are the one
 * place they are stated. A query a table or a CTE holds names every output, by its target's alias or a column's own
 * name (namedQuery), so an unnamed output is a defect.
 */
export const selectColumns = (select: OperandSelect): ReadonlyArray<string> =>
	selectNames(select).map((name) => name ?? unnamed())

/**
 * The names PostgreSQL gives the columns of a derived table or a query CTE over `select`, undefined at an output it
 * names by no rule grizzle states: none over a unit read, else its output names (bodyPositionNames).
 */
export const selectNames = (select: OperandSelect): ReadonlyArray<string | undefined> =>
	isUnitRead(select) ? [] : bodyPositionNames(select.body)

/**
 * Whether a query reads the unit relation: one core of no target or of the unit marker alone (`true`, build.ts
 * unitTargets), whose rows hold no column a reader names, so a table or a CTE over it has no column.
 */
const isUnitRead = (select: OperandSelect): boolean => {
	const body = select.body
	if (body.kind !== "core") {
		return false
	}
	const targets: ReadonlyArray<Target> = body.targets
	const [only, ...rest] = targets
	return (
		only === undefined ||
		(rest.length === 0 &&
			only.name.kind === "derived" &&
			only.expr.kind === "literal" &&
			only.expr.value.kind === "bool" &&
			only.expr.value.value)
	)
}

/**
 * The columns of a CTE: its query's (selectColumns), or a data-modifying statement's RETURNING targets', each by its
 * alias or its column's own name.
 */
export const cteColumns = (cte: Cte): ReadonlyArray<string> =>
	cteNames(cte).map((name) => name ?? unnamed())

/**
 * The names PostgreSQL gives a CTE's columns: its query's (selectNames), or a data-modifying statement's RETURNING
 * targets', each by its alias or its column's own name, undefined at any other.
 */
export const cteNames = (cte: Cte): ReadonlyArray<string | undefined> => {
	const body = cte.query
	return body.kind === "select" ? selectNames(body) : body.returning.map(targetColumnName)
}

const unnamed = (): never => {
	defect("a derived table's or a CTE's query naming every output it delivers")
}

/**
 * Whether a body's rows are a set: a set core, a set operation but a UNION ALL that stands as an operand, or a query of
 * a set body. A traversal that rebuilt a set query reads it back as one through this check.
 */
export const isSetBody = (body: OperandBody): body is SelectBody => {
	switch (body.kind) {
		case "core":
			return body.distinct !== false || body.rows !== "operand"
		case "setOp":
			return body.op !== "UNION ALL" || body.rows !== "operand"
		case "select":
			return isSetQuery(body)
	}
}

/** Whether a query's rows are a set: its body's are (isSetBody). */
export const isSetQuery = (query: OperandSelect): query is Select => isSetBody(query.body)

/** A query CTE's rows may repeat only where every reader of it is an operand or deduplicates, as a derived table's. */
export type CteBody = OperandSelect | Insert | Update | Delete | Merge

/**
 * A WITH entry: its columns are its body's output names (cteColumns), a query's targets' or its left
 * arm's, a data-modifying statement's RETURNING targets': the one place they are stated, which the printer lists after
 * a query CTE's name.
 */
export interface Cte {
	readonly name: string
	/** As it is spelled, MATERIALIZED or NOT MATERIALIZED, or `planner`, unspelled, the choice PostgreSQL's planner makes. */
	readonly materialized: "MATERIALIZED" | "NOT MATERIALIZED" | "planner"
	readonly query: CteBody
}

/** A statement's WITH: none, or its CTEs (WithClause). */
export type With = NoWith | WithClause

/** The WITH of a statement that states none. */
export interface NoWith {
	readonly kind: "none"
}

/** A WITH of at least one CTE, recursive or not: recursion is a state only of a WITH that holds a CTE. */
export interface WithClause {
	readonly kind: "ctes"
	readonly recursive: boolean
	readonly ctes: NonEmptyReadonlyArray<Cte>
}

/** The CTEs a WITH holds, none for no WITH. */
export const ctesOfWith = (w: With): ReadonlyArray<Cte> => (w.kind === "none" ? [] : w.ctes)

/** `w` with `ctes` before the CTEs it holds, recursive where `w` is: none where neither holds one. */
export const ctesBefore = (ctes: ReadonlyArray<Cte>, w: With): With => {
	const all = [...ctes, ...ctesOfWith(w)]
	return isNonEmpty(all)
		? { kind: "ctes", recursive: w.kind === "ctes" && w.recursive, ctes: all }
		: { kind: "none" }
}

/** A LIMIT's or an OFFSET's count of rows. */
export interface RowCount {
	readonly kind: "count"
	readonly count: Expr
}

/** A query's LIMIT: ALL, every row, which a query leaves unspelled, or at most `count` rows. */
export type Limit = { readonly kind: "all" } | RowCount

/** A query's OFFSET: none, or the `count` rows it skips first. */
export type Offset = { readonly kind: "none" } | RowCount

/** The count a LIMIT or an OFFSET states, none for LIMIT ALL or no OFFSET. */
export const countsOf = (c: Limit | Offset): ReadonlyArray<Expr> =>
	c.kind === "count" ? [c.count] : []

/** A LIMIT's or an OFFSET's count mapped by `f`, LIMIT ALL and no OFFSET as they stand. */
export const mapRowCount = <C extends Limit | Offset>(
	c: C,
	f: (count: Expr) => Expr
): C | RowCount => (c.kind === "count" ? { kind: "count", count: f(c.count) } : c)

/**
 * How a query is planned apart from the reader PostgreSQL would otherwise pull it up into (prepjointree.c
 * is_simple_subquery), so its level is its own, named by its alias (planner.c choose_plan_name, allpaths.c
 * set_subquery_pathlist), and grizzle's own fold of pass-through projections (sql/print.ts foldedCore) and flatten
 * (sql/pull-up.ts) keep it whole too. Each skips no row and repeats none:
 * - `barrier`, `OFFSET 0`: PostgreSQL pushes no qual of its reader into it (allpaths.c subquery_is_pushdown_safe, its
 *   check point 1), so a conjunct reaches its rows only where the binding states it there (sql/bind.ts pushedInto): a
 *   served statement's every level, whose text the binding writes.
 * - `apart`, an unread WITH, `WITH "__apart" AS (SELECT)`: PostgreSQL pushes its reader's quals into it as into a
 *   query of no fence (subquery_is_pushdown_safe checks no WITH; subselect.c SS_process_ctes plans no unread CTE), so a
 *   world view's body, whose text no reader changes, takes the key its reader fixes at each table read beneath it
 *   (sql/bind.ts restrictionsPast).
 *
 * A query that stands apart by no fence states `none` (Select `fence`).
 */
export type Fence = "barrier" | "apart"

/**
 * Whether a query states no clause beside its body: no WITH, ORDER BY, LIMIT, OFFSET or fence. In parentheses, one
 * PostgreSQL's parser reads as the query they hold (gram.y select_with_parens); a derived table of one is its body's
 * rows as they stand, each row once and in no order of its own.
 */
export const clauseFree = (
	q: Pick<OperandSelect, "with" | "fence" | "orderBy" | "limit" | "offset">
): boolean =>
	q.with.kind === "none" &&
	q.fence === "none" &&
	q.orderBy.length === 0 &&
	q.limit.kind === "all" &&
	q.offset.kind === "none"

/** Whether a query states the clause `fence` prints as itself (sql/print.ts fenceTexts): a barrier's OFFSET, an apart's WITH. */
export const fenceStated = (q: Pick<OperandSelect, "with" | "offset">, fence: Fence): boolean =>
	fence === "barrier" ? q.offset.kind !== "none" : q.with.kind !== "none"

/**
 * A full query whose rows are a set, its body a set body. An empty ORDER BY is none. No query locks a row: a write holds the rows it reads by the unit borrows its call takes before its
 * first statement (analysis/isolation/borrows.ts), advisory locks, never row locks.
 */
export interface Select {
	readonly kind: "select"
	readonly with: With
	readonly body: SelectBody
	readonly orderBy: ReadonlyArray<OrderItem>
	readonly limit: Limit
	readonly offset: Offset
	/** The fence it stands apart by (Fence), `none` where PostgreSQL may pull it up. */
	readonly fence: Fence | "none"
}

/**
 * A full query whose rows may repeat: the operand of the operator that makes them a set, where an operand core stands
 * (OperandCore). Every Select is one.
 */
export interface OperandSelect {
	readonly kind: "select"
	readonly with: With
	readonly body: OperandBody
	readonly orderBy: ReadonlyArray<OrderItem>
	readonly limit: Limit
	readonly offset: Offset
	/** The fence it stands apart by (Fence), `none` where PostgreSQL may pull it up. */
	readonly fence: Fence | "none"
}

export interface Assignment {
	readonly column: string
	readonly value: Expr
}

export interface DoNothing {
	readonly kind: "doNothing"
}

/**
 * What an INSERT's ON CONFLICT does at the row its arbiter meets: nothing; DO SELECT, which returns it; DO SELECT FOR NO
 * KEY UPDATE, which locks it as ExecOnConflictLockRow locks it, waiting for a transaction that holds it to end, then
 * returns it as it stands, updating nothing (PostgreSQL 19, src/backend/executor/nodeModifyTable.c ExecOnConflictSelect),
 * a clock's stamp's one probe of its head (physical/ddl/stamps.ts); or DO UPDATE.
 */
export type ConflictAction =
	| DoNothing
	| { readonly kind: "doSelect"; readonly where: ReadonlyArray<Expr> }
	| { readonly kind: "doSelectForNoKeyUpdate"; readonly where: ReadonlyArray<Expr> }
	| {
			readonly kind: "doUpdate"
			readonly set: Assignments
			readonly where: ReadonlyArray<Expr>
			readonly region: UpdateRegion
	  }

/**
 * An INSERT's ON CONFLICT: none, so a conflict raises, or the arbiter it names and what it does there, by its columns or
 * by its constraint's name. A PL/pgSQL function whose variables share a name with the arbiter's columns names it by its
 * constraint, which no variable shadows: a head's stamp, whose result columns are its head's own (physical/ddl/stamps.ts).
 */
export type OnConflict =
	| { readonly kind: "none" }
	| {
			readonly kind: "columns"
			readonly columns: NonEmptyReadonlyArray<string>
			readonly action: ConflictAction
	  }
	| { readonly kind: "constraint"; readonly constraint: string; readonly action: ConflictAction }

/**
 * The columns an INSERT assigns and the source of their values, in order. A query's columns may be none, PostgreSQL's
 * implicit list of the table's first zero columns: every column takes its default, an identity's its next value. A
 * VALUES source has at least one row and at least one column: PostgreSQL has no VALUES row of no value. Each row holds
 * one value per column, a width TypeScript does not relate to the columns' (the SQL audit checks it).
 */
export type InsertTarget =
	| {
			readonly columns: ReadonlyArray<string>
			readonly source: { readonly kind: "query"; readonly query: Select }
	  }
	| {
			readonly columns: NonEmptyReadonlyArray<string>
			readonly source: {
				readonly kind: "values"
				readonly rows: NonEmptyReadonlyArray<ReadonlyArray<Expr>>
			}
	  }

/** An INSERT target whose source is a VALUES list, its columns at least one. */
export type ValuesTarget = Extract<InsertTarget, { readonly source: { readonly kind: "values" } }>

/** Whether an INSERT's source is a VALUES list: the arm of InsertTarget whose columns are at least one. */
export const isValuesTarget = (t: InsertTarget): t is ValuesTarget => t.source.kind === "values"

/**
 * The name an INSERT reads its table's row by: the table's own, where it states no AS (`table`), or `INSERT INTO
 * <table> AS <name>`, that name alone.
 */
export type InsertAlias =
	| { readonly kind: "table" }
	| { readonly kind: "as"; readonly name: string }

/** The name an INSERT reads its table's row by (InsertAlias). */
export const insertName = (i: Pick<Insert, "alias" | "table">): string =>
	i.alias.kind === "as" ? i.alias.name : i.table.name

/** In each data-modifying statement an empty list is none. */
export type Insert = {
	readonly kind: "insert"
	readonly with: With
	readonly table: ObjectName
	readonly alias: InsertAlias
	readonly onConflict: OnConflict
	readonly returning: ReadonlyArray<Target>
} & InsertTarget

export interface Update {
	readonly kind: "update"
	readonly with: With
	readonly table: ObjectName
	readonly alias: string
	readonly set: Assignments
	readonly from: ReadonlyArray<FromItem>
	readonly where: ReadonlyArray<Expr>
	/** May name old."c" and new."c". */
	readonly returning: ReadonlyArray<Target>
	readonly region: UpdateRegion
}

/**
 * The rows an UPDATE may change, as its builder proves them, which every statement's emission reads (sql/regions.ts
 * disjointUpdates): PostgreSQL applies one change of a row two data-modifying parts of one statement update and drops
 * the other's, so no statement updates a row twice, and its emission proves every two updates of one table apart by
 * their regions, an internal compiler error where it cannot:
 * - `slots`: the rows of the family `family` in the groups the CTE `groups` holds, each group's member at the slot just
 *   before its first drawn one (`seam`), or its members from that slot on (`drawn`), which the two sides of one family
 *   over one groups CTE never share;
 * - `rows`: the rows its builder reaches as `of` says, which it proves apart from no other update's.
 */
export type UpdateRegion =
	| {
			readonly kind: "slots"
			readonly family: string
			readonly groups: string
			readonly side: "seam" | "drawn"
	  }
	| { readonly kind: "rows"; readonly of: string }

export interface Delete {
	readonly kind: "delete"
	readonly with: With
	readonly table: ObjectName
	readonly alias: string
	readonly using: ReadonlyArray<FromItem>
	readonly where: ReadonlyArray<Expr>
	readonly returning: ReadonlyArray<Target>
}

/** A WHEN clause's UPDATE: the rows it may change are its MERGE's (Merge `region`). */
interface MergeUpdate {
	readonly kind: "update"
	readonly set: Assignments
}

/**
 * INSERT (<columns>) VALUES (<values>), each column with the value it takes, at least one;
 * or INSERT DEFAULT VALUES, PostgreSQL's spelling of an insert of no column, every column its default.
 */
type MergeInsert =
	| {
			readonly kind: "insert"
			readonly row: NonEmptyReadonlyArray<Assignment>
	  }
	| { readonly kind: "insertDefault" }

type MergeAction = MergeUpdate | MergeInsert | { readonly kind: "delete" } | DoNothing

/**
 * What a WHEN clause may do follows from its match. A target row (MATCHED, and NOT MATCHED BY SOURCE, which has no
 * source row) is updated, deleted or left; a source row without a target (NOT MATCHED) is inserted or left. Its
 * condition is the list of its conjuncts, the empty list none.
 */
export type MergeWhen =
	| {
			readonly match: "MATCHED" | "NOT MATCHED BY SOURCE"
			readonly condition: ReadonlyArray<Expr>
			readonly action: Exclude<MergeAction, MergeInsert>
	  }
	| {
			readonly match: "NOT MATCHED"
			readonly condition: ReadonlyArray<Expr>
			readonly action: MergeInsert | DoNothing
	  }

/**
 * A MERGE, whose `region` states the rows of its table it may change. A MERGE changes each target row once whatever
 * its WHEN clauses: each pair of a target and a source row takes the first clause whose condition holds, and a target
 * row two source rows would change is refused (21000, "MERGE command cannot affect row a second time"), so its WHEN
 * ... UPDATEs are one update of `region`'s rows (sql/regions.ts disjointUpdates), never two.
 */
export interface Merge {
	readonly kind: "merge"
	readonly with: With
	readonly table: ObjectName
	readonly alias: string
	readonly using: FromItem
	readonly on: Expr
	readonly whens: NonEmptyReadonlyArray<MergeWhen>
	readonly returning: ReadonlyArray<Target>
	readonly region: UpdateRegion
}

/**
 * How a column is generated, a generation PostgreSQL computes from its row, STORED: an expression of the row, or a
 * partial projection, `GENERATED ALWAYS AS (CASE WHEN <when> THEN <expr> END) STORED`, which holds `expr` where `when`
 * is true and NULL everywhere else. A partial projection is the one form that yields NULL, so it never reaches an
 * expression.
 */
export type StoredGeneration =
	| { readonly kind: "stored"; readonly expr: Expr }
	| { readonly kind: "partial"; readonly when: Expr; readonly expr: Expr }

/** A column's generation: none, a plain column's (`plain`), or a stored generated column's expression. */
export type ColumnGeneration = { readonly kind: "plain" } | StoredGeneration

/**
 * A column. Every column is NOT NULL but a partial projection's, which is NULL outside its selection, so a key over it is
 * a key of the selected rows alone (UNIQUE NULLS DISTINCT) and a reference out of it binds only those (MATCH SIMPLE). A
 * collation `default` is its type's, printed as none, and a column has no default: a drafted ADD COLUMN's placeholder is
 * its own action (AlterTableAction addColumnPlaceholder).
 */
export interface ColumnDef {
	readonly name: string
	readonly type: TypeRef
	/** Stated when the type is builtin text or text[]. */
	readonly collation: Collation | "default"
	readonly compression: ColumnCompression
	readonly generated: ColumnGeneration
}

/**
 * How PostgreSQL compresses a column's values when it moves them out of line or compresses them in place
 * (pg_attribute.attcompression, toast_internals.c toast_compress_datum): `lz4`, which grizzle states on every column of
 * a type PostgreSQL may compress, its typstorage main or extended (typeCompression, ir/physical.ts scalarCompression),
 * so the installed schema decides it and no server's default_toast_compression does; or `default`, attcompression
 * '\0', which compresses each value under the writing session's default_toast_compression: every column of a type
 * PostgreSQL never compresses (typstorage plain, or external, as pgvector's vector), on which it refuses a COMPRESSION
 * clause (tablecmds.c GetAttributeCompression, 0A000), and every column an installation recorded before grizzle stated
 * compression (core/crossing.ts compressionsStated), which its next migration sets (AlterTableAction setCompression).
 */
export type ColumnCompression = "lz4" | "default"

/** How PostgreSQL stores a value of each builtin type (pg_type.typstorage): `plain`, a type of one width, never out of
 * line nor compressed; `main` (numeric, inet, cidr) or `extended`, a varlena it may compress. An array of any type is
 * extended. */
const builtinStorage: { readonly [T in BuiltinTypeName]: "plain" | "main" | "extended" } = {
	smallint: "plain",
	integer: "plain",
	bigint: "plain",
	numeric: "main",
	real: "plain",
	"double precision": "plain",
	boolean: "plain",
	text: "extended",
	uuid: "plain",
	date: "plain",
	inet: "main",
	cidr: "main",
	bytea: "extended",
	jsonb: "extended",
	money: "plain",
	int4range: "extended",
	int8range: "extended",
	daterange: "extended",
	int4multirange: "extended",
	int8multirange: "extended",
	datemultirange: "extended",
	record: "extended",
	"bit varying": "extended",
	name: "plain",
	tsvector: "extended",
	regconfig: "plain",
	char: "plain",
	interval: "plain",
	pg_dependencies: "extended",
	xid8: "plain",
	tid: "plain"
}

/** Whether a statement is an ALTER TABLE, of any subcommands. */
const isAlterTable = (s: { readonly kind: string }): s is AlterTable => s.kind === "alterTable"

/** Whether a statement is an ALTER TABLE of SET COMPRESSIONs alone: a table's compression stated after the statement
 * that creates it (sql/build.ts compressionsStated), where that statement declares no column's (CREATE TABLE ... AS), which every reader of an object's shape sets aside. */
export const compressionAlone = (s: { readonly kind: string }): boolean =>
	isAlterTable(s) && s.actions.every((a) => a.kind === "setCompression")

/** A column's definition as the column it is, its compression aside (default): a migration states a kept column's
 * compression in place (AlterTableAction setCompression), so two definitions apart in it alone are one column. */
export const heldDefinition = (c: ColumnDef): ColumnDef => ({ ...c, compression: "default" })

/** A pg_catalog type named by a builtin name (BuiltinTypeName), numeric(p, s) among them: every builtin type but bit(n). */
export type BuiltinTypeRef = Extract<
	TypeRef,
	{ readonly kind: "builtin"; readonly name: BuiltinTypeName }
>

/** The compression a column of a builtin type takes (ColumnCompression): lz4 for an array or a type PostgreSQL may
 * compress (builtinStorage), default for a plain one. */
export const typeCompression = (type: BuiltinTypeRef): ColumnCompression =>
	type.array || builtinStorage[type.name] !== "plain" ? "lz4" : "default"

export interface KeyColumn {
	readonly column: string
	/** The range of a temporal key, last in the list. */
	readonly withoutOverlaps: boolean
}

export interface ForeignKeyColumn {
	readonly column: string
	/** The range of a PERIOD foreign key, last in the list. */
	readonly period: boolean
}

export interface ExclusionElement {
	readonly column: string
	readonly operator: "&&"
}

export type TableConstraint =
	| {
			readonly kind: "primaryKey"
			readonly name: string
			readonly columns: NonEmptyReadonlyArray<KeyColumn>
	  }
	| {
			/** Printed `UNIQUE NULLS DISTINCT`: a row NULL in a column is never a duplicate. */
			readonly kind: "unique"
			readonly name: string
			readonly columns: NonEmptyReadonlyArray<KeyColumn>
	  }
	| {
			/** Printed `MATCH SIMPLE`: a row NULL in a referencing column references nothing. */
			readonly kind: "foreignKey"
			readonly name: string
			readonly columns: NonEmptyReadonlyArray<ForeignKeyColumn>
			readonly references: ObjectName
			readonly referencedColumns: NonEmptyReadonlyArray<ForeignKeyColumn>
			/** When it is checked: NOT DEFERRABLE, PostgreSQL's default and printed as none, or deferrable, initially either. */
			readonly deferrable: "NOT DEFERRABLE" | "INITIALLY DEFERRED" | "INITIALLY IMMEDIATE"
	  }
	| { readonly kind: "check"; readonly name: string; readonly predicate: Expr }
	| {
			readonly kind: "exclude"
			readonly name: string
			readonly method: "gist"
			readonly elements: NonEmptyReadonlyArray<ExclusionElement>
	  }

/** A schema the role that creates it owns: the migration identity, whoever connects. */
export interface CreateSchema {
	readonly kind: "createSchema"
	readonly name: string
}

export type PrimaryKey = Extract<TableConstraint, { readonly kind: "primaryKey" }>
export type ForeignKey = Extract<TableConstraint, { readonly kind: "foreignKey" }>

/**
 * How PostgreSQL validates a table's constraint over the rows it holds, by ADD or VALIDATE CONSTRAINT (tablecmds.c
 * validateForeignKeyConstraint, validateCheckConstraint): a foreign key with no PERIOD by one query, an anti-join of its
 * referencing relation to its referenced one (ri_triggers.c RI_Initial_Check), which a migration plans by its advice
 * (deploy/render/advise.ts validationPlan), `antiJoin`; a CHECK, and a PERIOD foreign key, which RI_Initial_Check passes
 * over, by a reading of each row, `rows`.
 */
export type ConstraintValidation = "antiJoin" | "rows"

/** How PostgreSQL validates `c` (ConstraintValidation). */
export const constraintValidation = (c: TableConstraint): ConstraintValidation =>
	c.kind === "foreignKey" && !c.columns.some((column) => column.period) ? "antiJoin" : "rows"

/**
 * A constraint a table declares inline beside its primary key: a candidate key, a range key's exclusion constraint, or a
 * CHECK. A foreign key is never inline: it is its own ALTER TABLE ... ADD CONSTRAINT, after every table.
 */
export type InlineConstraint = Extract<
	TableConstraint,
	{ readonly kind: "unique" | "exclude" | "check" }
>

/**
 * Whether a table's writes are written to the WAL: `logged`, every table that holds a fact; or `unlogged`, CREATE
 * UNLOGGED TABLE, one that holds no state past its transactions, a place's head (physical/ddl/stamps.ts), whose rows are
 * only locks: PostgreSQL writes no WAL and no full-page image of it, empties it at crash recovery and on a promoted
 * standby, and replicates none of it (PostgreSQL 19 documentation, CREATE TABLE, UNLOGGED), which a table holding no
 * state never misses.
 */
export type TablePersistence = "logged" | "unlogged"

/**
 * An installed table, schema-qualified: its persistence, its columns, its primary key, and its secondary constraints,
 * the inline ones beside the primary key. It prints its primary key first, after its columns. A reader of every
 * constraint the table declares reads tableConstraints, never `secondary` alone.
 */
export interface CreateTable {
	readonly kind: "createTable"
	readonly persistence: TablePersistence
	readonly table: ObjectName
	readonly columns: NonEmptyReadonlyArray<ColumnDef>
	readonly primaryKey: PrimaryKey
	readonly secondary: ReadonlyArray<InlineConstraint>
}

/**
 * A storage parameter of a table, as physical/ddl/fill.ts derives it from what the installation states of the table:
 * `fillfactor`, the room an insert leaves free on each page for its rows' new versions (fill.ts heapFill); or
 * `freezeAtFirstVacuum`, autovacuum_freeze_min_age = 0 on the table (`heap`) or on its TOAST table (`toast`), so the
 * first vacuum that finds a page's rows visible to every snapshot freezes them, the rows of an immutable relation,
 * which no write updates, deletes or locks once committed (vacuum.c vacuum_get_cutoffs: FreezeLimit = OldestXmin).
 */
export type StorageParameter =
	| { readonly kind: "fillfactor"; readonly percent: number }
	| { readonly kind: "freezeAtFirstVacuum"; readonly of: "heap" | "toast" }

/** Which storage parameter a RESET names: a parameter without its value (StorageParameter). */
export type StorageKey =
	| { readonly kind: "fillfactor" }
	| { readonly kind: "freezeAtFirstVacuum"; readonly of: "heap" | "toast" }

/** A parameter's key, its value left out (StorageKey). */
export const storageKeyOf = (p: StorageParameter): StorageKey => {
	switch (p.kind) {
		case "fillfactor":
			return { kind: "fillfactor" }
		case "freezeAtFirstVacuum":
			return p
	}
}

/** A storage parameter's name as ALTER TABLE takes it, a TOAST table's prefixed `toast.`: the one identity of a key. */
export const storageKeyName = (k: StorageKey): string => {
	switch (k.kind) {
		case "fillfactor":
			return "fillfactor"
		case "freezeAtFirstVacuum":
			return storageOfName[k.of]
	}
}

/** autovacuum_freeze_min_age's name on the table and on its TOAST table. */
const storageOfName: { readonly [O in "heap" | "toast"]: string } = {
	heap: "autovacuum_freeze_min_age",
	toast: "toast.autovacuum_freeze_min_age"
}

/** Every constraint a table declares inline, its primary key first. */
export const tableConstraints = (t: CreateTable): NonEmptyReadonlyArray<TableConstraint> => [
	t.primaryKey,
	...t.secondary
]

export type AlterTableAction =
	| { readonly kind: "addColumn"; readonly column: ColumnDef }
	| {
			/**
			 * ADD COLUMN ... DEFAULT <placeholder> NOT NULL: a drafted column whose value for the rows already stored the
			 * reviewer writes in place of the placeholder (print.ts placeholderToken).
			 */
			readonly kind: "addColumnPlaceholder"
			readonly column: ColumnDef
	  }
	| {
			/**
			 * ADD COLUMN ... DEFAULT <default> NOT NULL: a column grizzle draws, added to a table that may hold rows under a
			 * value its migration's backfill overwrites before the DROP DEFAULT (deploy/diff/backfill.ts).
			 */
			readonly kind: "addColumnDefault"
			readonly column: ColumnDef
			readonly default: Expr
	  }
	| {
			/**
			 * ADD COLUMN ... with no NOT NULL and no default: a column a migration fills before it sets its NOT NULL
			 * (setNotNull), a field set aside while the reviewer's value converts it (deploy/diff/plan.ts SetAside), or a
			 * generated column over one.
			 */
			readonly kind: "addColumnUnchecked"
			readonly column: ColumnDef
	  }
	| { readonly kind: "setNotNull"; readonly column: string }
	| { readonly kind: "dropColumn"; readonly column: string }
	| { readonly kind: "dropDefault"; readonly column: string }
	| {
			/**
			 * ALTER COLUMN ... TYPE ... USING ..., then SET COMPRESSION when `compression` is lz4, in the same ALTER TABLE:
			 * PostgreSQL resets a retyped column's attcompression to default (tablecmds.c ATExecAlterColumnType), and runs
			 * SET COMPRESSION in a later pass of the same statement (AT_PASS_MISC after AT_PASS_ALTER_TYPE), before the
			 * rewrite, which so compresses every value it writes as the column's own.
			 */
			readonly kind: "alterColumnType"
			readonly column: string
			readonly type: TypeRef
			/** Stated when the type is builtin text or text[]; `default` is the type's, printed as none. */
			readonly collation: Collation | "default"
			readonly compression: ColumnCompression
			readonly using: Using
	  }
	| {
			/**
			 * ALTER COLUMN ... SET COMPRESSION lz4: a kept column's compression stated, where its installation recorded none
			 * (ColumnCompression). A catalog update under ACCESS EXCLUSIVE that reads no row, which opens every index of its
			 * table to set the compression of each that keys the column (tablecmds.c SetIndexStorageProperties): the values
			 * stored before keep the method each was compressed by, which every read decompresses by, and every value
			 * written after is lz4's.
			 */
			readonly kind: "setCompression"
			readonly column: string
	  }
	| {
			readonly kind: "addConstraint"
			readonly constraint: TableConstraint
			readonly notValid: boolean
	  }
	| {
			readonly kind: "addConstraintUsingIndex"
			readonly name: string
			readonly constraint: "PRIMARY KEY" | "UNIQUE"
			readonly index: string
	  }
	| {
			/** VALIDATE CONSTRAINT of a constraint added NOT VALID, validated as its kind is (ConstraintValidation). */
			readonly kind: "validateConstraint"
			readonly name: string
			readonly validation: ConstraintValidation
	  }
	| {
			/**
			 * ALTER CONSTRAINT ... [NOT] DEFERRABLE [INITIALLY ...]: a foreign key's deferral changed in place, a
			 * catalog update under ACCESS EXCLUSIVE that reads no row, the constraint and its every reference kept.
			 */
			readonly kind: "alterConstraintDeferral"
			readonly name: string
			readonly deferrable: ForeignKey["deferrable"]
	  }
	| { readonly kind: "dropConstraint"; readonly name: string }
	| { readonly kind: "enableRowSecurity" }
	| { readonly kind: "disableRowSecurity" }
	| {
			/**
			 * REPLICA IDENTITY FULL or DEFAULT: what an update's or a delete's WAL record keeps of the row it changed, every
			 * column or the primary key's, which the installation's live source decodes its old routing values from
			 * (physical/ddl/live.ts).
			 */
			readonly kind: "replicaIdentity"
			readonly identity: "full" | "default"
	  }
	| {
			/**
			 * SET (<parameter> = <value>, ...) or RESET (<parameter>, ...) of the table's storage parameters, each one
			 * physical/ddl/fill.ts derives (StorageParameter). It changes no stored page: an insert or a vacuum after it
			 * reads it.
			 */
			readonly kind: "storage"
			readonly change:
				| { readonly kind: "set"; readonly parameters: NonEmptyReadonlyArray<StorageParameter> }
				| { readonly kind: "reset"; readonly keys: NonEmptyReadonlyArray<StorageKey> }
	  }
	| {
			/**
			 * ALTER COLUMN <column> SET EXPRESSION AS (...): a generated column's generation replaced by another STORED
			 * one, which rewrites the table once for every column the statement re-expresses, and rebuilds the indexes and
			 * constraints over the columns it re-expresses in that rewrite, checking each CHECK, key and foreign key over
			 * the rewritten rows.
			 */
			readonly kind: "setExpression"
			readonly column: string
			readonly generation: StoredGeneration
	  }

/** The column an ALTER TABLE subcommand adds, under whatever value it adds it, each taking its table's next attribute
 * number; none for any other subcommand. */
export const addedColumn = (a: AlterTableAction): ColumnDef | undefined => {
	switch (a.kind) {
		case "addColumn":
		case "addColumnPlaceholder":
		case "addColumnDefault":
		case "addColumnUnchecked":
			return a.column
		case "setNotNull":
		case "dropColumn":
		case "dropDefault":
		case "alterColumnType":
		case "addConstraint":
		case "addConstraintUsingIndex":
		case "validateConstraint":
		case "alterConstraintDeferral":
		case "dropConstraint":
		case "enableRowSecurity":
		case "disableRowSecurity":
		case "replicaIdentity":
		case "storage":
		case "setCompression":
		case "setExpression":
			return undefined
	}
}

/**
 * An ALTER COLUMN ... TYPE's USING: the conversion of each stored value, or a drafted placeholder the reviewer replaces
 * with one (print.ts placeholderToken).
 */
export type Using =
	| { readonly kind: "expr"; readonly expr: Expr }
	| { readonly kind: "placeholder" }

export interface AlterTable {
	readonly kind: "alterTable"
	readonly table: ObjectName
	readonly actions: NonEmptyReadonlyArray<AlterTableAction>
}

type RenamableObject = "TABLE" | "INDEX" | "DOMAIN"

/**
 * ALTER <object> <name> RENAME TO <to>: a schema object by its qualified name, or a role or a schema, which live in
 * no schema, by its bare name. ALTER ROLE ... RENAME keeps a login's password.
 */
export type RenameObject =
	| {
			readonly kind: "rename"
			readonly object: RenamableObject
			readonly name: ObjectName
			readonly to: string
	  }
	| { readonly kind: "rename"; readonly object: "ROLE"; readonly name: string; readonly to: string }
	| {
			readonly kind: "rename"
			readonly object: "SCHEMA"
			readonly name: string
			readonly to: string
	  }
	| {
			/** ALTER FUNCTION <name>(<args>) RENAME TO <to>: a function by its signature, which keeps its OID, so what
			 * depends on it (a CHECK that calls it) stands. */
			readonly kind: "rename"
			readonly object: "FUNCTION"
			readonly name: ObjectName
			readonly args: ReadonlyArray<TypeRef>
			readonly to: string
	  }

/**
 * ALTER <object> <name> SET SCHEMA <to>: a schema object moved, its name and OID kept, so everything PostgreSQL tracks
 * by OID over it (a view, a CHECK, a column's type, a default, a policy, a trigger, an index of a moved table) follows
 * it; a function by its signature. Drafted only where a crossing reads an installation of a layout that placed the
 * object elsewhere (deploy/diff/relocate.ts), the first statements of the folder that carries it.
 */
export type SetSchema =
	| {
			readonly kind: "setSchema"
			readonly object: "TABLE" | "TYPE" | "DOMAIN"
			readonly name: ObjectName
			readonly to: string
	  }
	| {
			readonly kind: "setSchema"
			readonly object: "FUNCTION"
			readonly name: ObjectName
			readonly args: ReadonlyArray<TypeRef>
			readonly to: string
	  }

/**
 * CREATE OR REPLACE FUNCTION of a constant under the name and signature it holds: its text written again, what it
 * computes the same, as a declared rename that keeps a row function leaves it naming a renamed type
 * (deploy/diff/declared.ts pairedConstants). PostgreSQL swaps the body under the OID every CHECK that calls it depends
 * on, checking no row, so it is drafted for no other change: a constant that computes otherwise is another function.
 */
export interface ReplaceConstant {
	readonly kind: "replaceConstant"
	readonly constant: PlainConstant
}

export interface RenameColumn {
	readonly kind: "renameColumn"
	readonly table: ObjectName
	readonly from: string
	readonly to: string
}

export interface RenameConstraint {
	readonly kind: "renameConstraint"
	readonly table: ObjectName
	readonly from: string
	readonly to: string
}

/**
 * A CHECK of a domain, by what it holds of a present VALUE: a predicate over it (`check`); or its octet_length, exactly
 * or at most `bytes` (`octets`), a bound stated as data, which the lock count reads as the most bytes a value of the
 * domain stores (deploy/locks/demand.ts) and whose predicate sql/build.ts domainPredicate derives. Each prints as
 * CHECK (VALUE IS NOT DISTINCT FROM NULL OR (<predicate>) IS TRUE), so the domain admits NULL.
 */
export type DomainConstraint =
	| { readonly kind: "check"; readonly name: string; readonly predicate: Expr }
	| {
			readonly kind: "octets"
			readonly name: string
			readonly extent: OctetExtent
			readonly bytes: number
	  }

/** How an `octets` CHECK holds a value's octet_length to its bytes (DomainConstraint): equal to them, or within them. */
export type OctetExtent = "exactly" | "atMost"

/** A domain carries no NOT NULL and admits NULL; the column refuses it. */
export interface CreateDomain {
	readonly kind: "createDomain"
	readonly name: ObjectName
	readonly base: TypeRef
	/** Stated when the base is builtin text or text[]; `default` is the base's, printed as none. */
	readonly collation: Collation | "default"
	readonly constraints: ReadonlyArray<DomainConstraint>
}

/**
 * CREATE TYPE <schema>.<name> AS (<attribute> <type> [COLLATE pg_catalog.pg_c_utf8], ...): the row type of a heading a
 * declared function's argument or result takes (physical/ddl/functions.ts), named by its definition's digest, so a
 * changed heading is another type. Each attribute is its field's base type, never a domain: PostgreSQL holds a
 * function's result rows to its row type's attribute types exactly (pl_exec.c exec_stmt_return_query), so a body's
 * query of the base types fits it, and a value's refinement is checked where a statement reads it.
 */
export interface CreateRowType {
	readonly kind: "createRowType"
	readonly name: ObjectName
	readonly attributes: NonEmptyReadonlyArray<ColumnDefinition>
}

export type AlterDomainAction =
	| {
			readonly kind: "addConstraint"
			readonly constraint: DomainConstraint
			readonly notValid: boolean
	  }
	| { readonly kind: "validateConstraint"; readonly name: string }
	| { readonly kind: "dropConstraint"; readonly name: string }

/**
 * ALTER TYPE <schema>.<name> ADD ATTRIBUTE <attribute> <type> [COLLATE pg_catalog.pg_c_utf8]: a variant's composite
 * grown in place by an attribute appended after every other (deploy/diff/diff.ts rowTypeGrown), which rewrites no
 * stored value: each reads the new attribute NULL.
 */
export interface AlterRowType {
	readonly kind: "alterRowType"
	readonly name: ObjectName
	readonly add: ColumnDefinition
}

export interface AlterDomain {
	readonly kind: "alterDomain"
	readonly name: ObjectName
	readonly action: AlterDomainAction
}

/** A collation or operator class `default` is the column's or type's, printed as none; ASC, the default order, prints bare. */
export interface IndexKey {
	/** A column, or an expression that prints parenthesized. */
	readonly key:
		| { readonly kind: "column"; readonly column: string }
		| { readonly kind: "expr"; readonly expr: Expr }
	readonly collation: Collation | "default"
	readonly opclass: ObjectName | "default"
	readonly direction: "ASC" | "DESC"
}

/** An empty INCLUDE is none, and an empty WHERE, the list of its conjuncts, is a full index. */
export interface CreateIndex {
	readonly kind: "createIndex"
	readonly name: string
	readonly table: ObjectName
	readonly unique: boolean
	/** Outside a transaction block only. */
	readonly concurrently: boolean
	readonly method: IndexMethod
	readonly keys: NonEmptyReadonlyArray<IndexKey>
	readonly include: ReadonlyArray<string>
	readonly where: ReadonlyArray<Expr>
}

export interface DropIndex {
	readonly kind: "dropIndex"
	readonly name: ObjectName
	readonly concurrently: boolean
	/** A rerun of a failed no-transaction file must be safe. */
	readonly ifExists: boolean
}

/**
 * A stored table's column: its name and the type and collation its relation's heading declares it of (ir/physical.ts
 * fieldColumnType), as an ordinary table's column is declared, so the installed column is of its declared type, a
 * domain's CHECK and a typmod among it, whatever PostgreSQL would resolve the definition's output to.
 */
export interface StoredTableColumn {
	readonly name: string
	readonly type: TypeRef
	readonly collation: Collation | "default"
}

/**
 * CREATE TABLE <name> (<column> <type> [COLLATE <collation>], …): a stored derived relation's table, each column of the
 * type its heading declares (StoredTableColumn), and its definition, `query`, which the migration that creates it fills it by
 * (FillStored, an INSERT, which coerces each value to its column's type as any INSERT does) and the judge's upkeep keeps
 * it by at every COMMIT after (physical/ddl/rules.ts). The statement prints its columns alone (StoredTableShape).
 */
export interface CreateStoredTable {
	readonly kind: "createStoredTable"
	readonly name: ObjectName
	readonly columns: NonEmptyReadonlyArray<StoredTableColumn>
	readonly query: Select
}

/**
 * CREATE TABLE <name> (<column> <type> [COLLATE <collation>], …): a stored table as the drift check replays it from a
 * committed record (deploy/snapshot/recorded.ts RecordedStoredTable), its typed columns, which are all PostgreSQL holds
 * of it: a table keeps no definition.
 */
export interface StoredTableShape {
	readonly kind: "storedTableShape"
	readonly name: ObjectName
	readonly columns: NonEmptyReadonlyArray<StoredTableColumn>
}

/**
 * CREATE VIEW <schema>.<view> (<columns>) [WITH (security_barrier)] AS <query>: a role relation's view in its role
 * schema.
 */
export interface CreateView {
	readonly kind: "createView"
	readonly name: ObjectName
	readonly columns: NonEmptyReadonlyArray<string>
	/**
	 * WITH (security_barrier): a view that hides rows of what it reads, so a qual a reader adds runs after the view's
	 * own and no error a qual raises can show a row outside it; a view that hides none is plain, so PostgreSQL may
	 * flatten it and push a reader's quals into the table it reads.
	 */
	readonly barrier: boolean
	readonly query: Select
}

/**
 * CREATE POLICY <name> ON <table> AS PERMISSIVE ... TO <role>: what a role's policy on a table admits (`admits`):
 * - `writes`: a role's writable entry's, `FOR ALL ... USING (<filter>) WITH CHECK (<filter>)`, the same predicate on the
 *   rows a statement reads and on the rows it writes;
 * - `reads`: a role's whole read of the table, `FOR SELECT ... USING (true)`, every row to its reads and nothing to a
 *   write, beside a narrowed writable entry's policy of the role on it, whose writes stay its own.
 */
export interface CreatePolicy {
	readonly kind: "createPolicy"
	readonly name: string
	readonly table: ObjectName
	readonly role: string
	readonly admits: PolicyAdmits
}

/** What a policy admits (CreatePolicy `admits`). */
export type PolicyAdmits =
	| { readonly kind: "writes"; readonly filter: Expr }
	| { readonly kind: "reads" }

/** The predicates a policy states over its table's row (PolicyAdmits): a writable entry's filter; none for a read's. */
export const policyFilters = (admits: PolicyAdmits): ReadonlyArray<Expr> =>
	admits.kind === "writes" ? [admits.filter] : []

export interface DropPolicy {
	readonly kind: "dropPolicy"
	readonly name: string
	readonly table: ObjectName
}

/**
 * DROP of a schema object by its qualified name, or of a role or a schema, which live in no schema, by its bare name.
 */
export type DropObject =
	| {
			readonly kind: "drop"
			readonly object: "TABLE" | "VIEW" | "DOMAIN" | "TYPE"
			readonly name: ObjectName
			readonly ifExists: boolean
	  }
	| {
			readonly kind: "drop"
			readonly object: "ROLE"
			readonly name: string
			readonly ifExists: boolean
	  }
	| {
			readonly kind: "drop"
			readonly object: "SCHEMA"
			readonly name: string
			readonly ifExists: boolean
	  }

export interface DropFunction {
	readonly kind: "dropFunction"
	readonly name: FunctionName
	readonly ifExists: boolean
}

export interface DropTrigger {
	readonly kind: "dropTrigger"
	readonly name: string
	readonly table: ObjectName
	readonly ifExists: boolean
}

/**
 * One of an immutable relation's immutability guards (physical/ddl/immutable.ts), whoever writes the table, its owner
 * among them, by what it fires on (`on`): `rows`, CREATE TRIGGER <name> BEFORE
 * UPDATE OR DELETE ON <table> FOR EACH ROW EXECUTE FUNCTION <function>(), for every row an UPDATE or a DELETE of the
 * table finds; `truncate`, CREATE TRIGGER <name> BEFORE TRUNCATE ON <table> FOR EACH STATEMENT EXECUTE FUNCTION
 * <function>(), once a TRUNCATE, which PostgreSQL fires at statement level alone.
 */
export interface CreateImmutableGuardTrigger {
	readonly kind: "createImmutableGuardTrigger"
	readonly name: string
	readonly table: ObjectName
	readonly function: ObjectName
	readonly on: GuardFiring
}

/** What an immutability guard fires on (CreateImmutableGuardTrigger): a table's rows, or a TRUNCATE of it. */
export type GuardFiring = "rows" | "truncate"

/**
 * Where a guard bracket (GuardBracket) finds the guards it lifts: on the tables `tables`, or on every table of the
 * schemas `schemas`.
 */
export type GuardScope =
	| { readonly kind: "tables"; readonly tables: NonEmptyReadonlyArray<ObjectName> }
	| { readonly kind: "schemas"; readonly schemas: NonEmptyReadonlyArray<string> }

/**
 * One side of the bracket that lifts the immutability guards in `scope` around an action in one transaction, a
 * migration's data step or a test's reset of a closed relation (physical/ddl/immutable.ts guardBracket), each a DO block
 * over the catalog (sql/catalog.ts guardBracketBlock) that names no installation's object but the tables or schemas of
 * its scope. `unguard` finds every trigger in scope named as a guard of `guards` names it, records each as its table's
 * oid, its function's oid and its name in the transaction's own setting of its scope's kind (sql/catalog.ts
 * guardsSetting), and drops it. `reguard` creates each guard the setting records again, by its name, firing as `guards`
 * states it, on its table, calling its function, where both still stand. The scope and the guards are the same on both sides; `reguard` reads only the setting, and
 * the scope is what a lock count reads (deploy/locks/demand.ts).
 */
export interface GuardBracket {
	readonly kind: "guardBracket"
	readonly side: "unguard" | "reguard"
	readonly scope: GuardScope
	readonly guards: NonEmptyReadonlyArray<{ readonly name: string; readonly on: GuardFiring }>
}

/**
 * The swap of every rule capture in `scope` that names a twin (TriggerTwin `twin`) for its twin, a DO block over the
 * catalog (sql/catalog.ts captureSwapBlock) that names no installation's object but the tables or schemas of its scope:
 * each such trigger dropped, which holds its table ACCESS EXCLUSIVE until the transaction ends, and created again over
 * the function its argument names, its argument the function it ran. A data step's bracket swaps them before its
 * statements and again after them (physical/ddl/immutable.ts dataStepBracket, deploy/diff/diff.ts unguard), so its
 * captures log no lock id while the transaction holds every holder of a stored relation's unit whole, and no committed
 * state holds a twin in place.
 */
export interface SwapCaptures {
	readonly kind: "swapCaptures"
	readonly scope: GuardScope
	readonly captures: NonEmptyReadonlyArray<{
		readonly name: string
		readonly event: TransitionEvent
	}>
}

/** The rule judge's marker's one column (CreateJudgeMarker), the nonce its arming draws. */
export const judgeMarkerColumn = "nonce"

/**
 * CREATE UNLOGGED TABLE <table> (nonce uuid NOT NULL) WITH (vacuum_truncate = false): the rule judge's marker
 * (physical/ddl/rules.ts addRules), whose deferred trigger runs the judge. A transaction's first capture arms it: it
 * inserts one row, the nonce it set the transaction's armed setting to, and deletes that row at once by its tuple id,
 * so the table holds no row past the statement that armed it, while the trigger's event, queued by the INSERT, fires
 * at COMMIT or at the end of that statement once SET CONSTRAINTS ALL IMMEDIATE holds. No index: no statement reads it
 * but that one DELETE, by tuple id. UNLOGGED: it writes no WAL for a row no transaction keeps. vacuum_truncate off: a
 * VACUUM that found its tail pages empty, as every transaction's row leaves them, would take ACCESS EXCLUSIVE on it to
 * cut them off (vacuumlazy.c lazy_truncate_heap), and every writer's arm would wait on that lock; its pages stay, each
 * reused by the free space map.
 */
export interface CreateJudgeMarker {
	readonly kind: "createJudgeMarker"
	readonly table: ObjectName
}

/**
 * CREATE CONSTRAINT TRIGGER <name> AFTER <events> ON <table> DEFERRABLE INITIALLY DEFERRED FOR EACH ROW [WHEN (<when>)]
 * EXECUTE FUNCTION <function>(): the rule judge's marker's trigger (physical/ddl/rules.ts addRules) or a clock's move
 * guard (physical/ddl/clocked.ts), which PostgreSQL queues for every row an event of it touched, where `when` holds of
 * it if it states one (its conjuncts, the empty list none), evaluated as the event happens, never deferred, and fires at COMMIT, or at the end of the
 * statement that queued it once SET CONSTRAINTS ALL IMMEDIATE holds.
 */
export interface CreateConstraintTrigger {
	readonly kind: "createConstraintTrigger"
	readonly name: string
	readonly table: ObjectName
	readonly events: NonEmptyReadonlyArray<TriggerEvent>
	readonly when: ReadonlyArray<Expr>
	readonly function: ObjectName
}

/**
 * CREATE TRIGGER <name> AFTER <event> ON <table> REFERENCING <transition tables> FOR EACH STATEMENT EXECUTE FUNCTION
 * <function>(): a rule capture (physical/ddl/rules.ts judged), which PostgreSQL fires once at the end of each statement
 * that writes the table, its rows foreign-key actions write among them, the rows it wrote its transition tables. An
 * INSERT's names its new rows `transitionTables.news`, a DELETE's its old rows `transitionTables.olds`, an UPDATE's both.
 * PostgreSQL holds transition tables only on a trigger of one event and no column list that is no constraint trigger
 * (trigger.c CreateTriggerFiringOn), so each event is a trigger of its own.
 */
export interface CreateTransitionTrigger {
	readonly kind: "createTransitionTrigger"
	readonly name: string
	readonly table: ObjectName
	readonly event: TransitionEvent
	readonly function: ObjectName
	readonly twin: TriggerTwin
}

/**
 * What a data step's capture swap (SwapCaptures) runs a transition trigger's statements by: the trigger's own function
 * alone (`alone`), or, a rule capture of a holder of a stored relation's unit, a `twin` the swap trades it for, the same
 * capture logging no lock id (physical/ddl/rules.ts heldCapture). The trigger names its twin as its one argument, which
 * its function never reads, so the swap finds it in the catalog: the trigger it creates in its place names the function
 * it replaced, and a second swap restores the first.
 */
export type TriggerTwin =
	| { readonly kind: "alone" }
	| { readonly kind: "twin"; readonly function: ObjectName }

/** The statement events a transition trigger fires on, each a trigger of its own. */
export const transitionEvents = ["insert", "update", "delete"] as const

/** The statement event a transition trigger fires on. */
export type TransitionEvent = (typeof transitionEvents)[number]

/** The names a transition trigger gives its rows: the rows a statement wrote, as they stand after it and before it. */
export const transitionTables = { news: "news", olds: "olds" } as const

/** A transition table's name (`transitionTables`). */
export type TransitionTable = (typeof transitionTables)[keyof typeof transitionTables]

/** A row event a constraint trigger fires on: an INSERT, a DELETE, or an UPDATE of one of `columns`. */
export type TriggerEvent =
	| { readonly kind: "insert" | "delete" }
	| { readonly kind: "update"; readonly columns: NonEmptyReadonlyArray<string> }

/**
 * A table a publication publishes (physical/ddl/live.ts): `whole`, every column, as a table of REPLICA IDENTITY FULL
 * must be, which no column list may narrow; or `listed`, the columns named, which hold its replica identity.
 */
export interface PublishedTable {
	readonly table: ObjectName
	readonly columns:
		| { readonly kind: "whole" }
		| { readonly kind: "listed"; readonly columns: NonEmptyReadonlyArray<string> }
}

/**
 * CREATE PUBLICATION <name> [FOR TABLE <table> [(<columns>)], ...] WITH (publish_generated_columns = stored): the
 * installation's live source's publication, of every footprint table, every kind of change (publish's default, insert,
 * update, delete and truncate, stated by its omission, since a definition element takes a bare string constant and no
 * typed literal), and a stored generated column of a table published whole, as REPLICA IDENTITY FULL asks; none, a
 * publication of no table, where the live plan reads only closed relations.
 */
export interface CreatePublication {
	readonly kind: "createPublication"
	readonly name: string
	readonly tables: ReadonlyArray<PublishedTable>
}

export interface DropPublication {
	readonly kind: "dropPublication"
	readonly name: string
}

/**
 * ALTER PUBLICATION <name> DROP TABLE <table> | ADD TABLE <table> [(<columns>)]: a table's membership in a publication
 * the migration keeps, taken away around a conversion of a column its column list holds, which PostgreSQL refuses
 * under the membership (tablecmds.c RememberAllDependentForRebuilding, PublicationRelRelationId), and given back after
 * it in the same transaction (deploy/diff/diff.ts), so no committed state lacks it.
 */
export interface AlterPublication {
	readonly kind: "alterPublication"
	readonly name: string
	readonly action:
		| { readonly kind: "dropTable"; readonly table: ObjectName }
		| { readonly kind: "addTable"; readonly table: PublishedTable }
}

/**
 * CREATE TABLE <table> ("secret") AS SELECT sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())): an
 * installation's secret, drawn from PostgreSQL's strong random source as the table is created, in the one statement
 * that creates it, so a migration draws it exactly once: two version 4 UUIDs, 244 random bits, hashed into 32 bytes.
 * The live secret, the AES-256 key of the live source's fan-out (physical/ddl/live.ts), and the judge's secret, from
 * which the names of the rule judge's settings derive (physical/ddl/rules.ts prefixAt), are each one.
 */
export interface CreateSecret {
	readonly kind: "createSecret"
	readonly table: ObjectName
}

/** A secret table's one column (CreateSecret), which its one row holds the secret in. */
export const secretColumn = "secret"

/**
 * The role-level settings of one text value Publish stores for a login, each one a grizzle guarantee rests on:
 * extra_float_digits, under which float text is shortest round-trip; DateStyle, under which date_out writes ISO 8601's
 * YYYY-MM-DD, a date's host text; bytea_output, under which byteaout writes `\x` and two hex digits a byte, a bytes
 * value's text; lc_monetary, lc_numeric and lc_time, the locale categories a value's text can depend
 * on, money's two fractional digits among them; pgvector's strict-order
 * iterative scan, on which an approximate read's order and its cursors rest, and its scan bound, at which the scan and
 * an approximate read's ordered stream both stop (check/approximate/policy.ts); and
 * plan_cache_mode, at force_generic_plan, under which a session plans each statement it prepares once, generically, and
 * keeps that plan, where PostgreSQL's auto mode plans its first five calls with their values and may go on doing so for
 * good (physical/ddl/startup.ts genericPlans). An `hnsw.*` name is a placeholder until the vector library is loaded in the
 * session that stores it. Every other setting is the database owner's.
 */
const textParameters = [
	"plan_cache_mode",
	"default_transaction_isolation",
	"extra_float_digits",
	"DateStyle",
	"bytea_output",
	"lc_monetary",
	"lc_numeric",
	"lc_time",
	"hnsw.iterative_scan",
	"hnsw.max_scan_tuples"
] as const
export type TextParameter = (typeof textParameters)[number]

/**
 * The settings a login's SLA states (SlaSetting): transaction_timeout, which PostgreSQL arms as each transaction starts,
 * and idle_in_transaction_session_timeout, which it arms at each wait on the client inside one.
 */
const slaParameters = ["transaction_timeout", "idle_in_transaction_session_timeout"] as const
export type SlaParameter = (typeof slaParameters)[number]

/**
 * Every role-level setting Publish stores for a login: its search_path, the settings its SLA states, and the settings
 * of one text value.
 */
const configurationParameters = ["search_path", ...slaParameters, ...textParameters] as const
export type ConfigurationParameter = (typeof configurationParameters)[number]

/** A login default of one text value: its parameter, and the value it stores. */
export interface TextSetting {
	readonly parameter: TextParameter
	readonly value: string
}

/**
 * One of the two settings a login's SLA states as its role stores them (core/sla.ts Sla), each in milliseconds, the
 * settings' unit (sql/print.ts slaSettingMillis): idle_in_transaction_session_timeout at the SLA, and
 * transaction_timeout one millisecond past it. PostgreSQL arms transaction_timeout as a transaction starts
 * (src/backend/access/transam/xact.c StartTransaction) and ends the session of one that outlives it, rolling it back
 * and releasing its locks (FATAL 25P04), running or waiting on its client; an ERROR inside a transaction block disarms
 * it (AbortTransaction, which releases the block's locks), and the backend waits on its client in the aborted block,
 * holding its session, which idle_in_transaction_session_timeout ends (FATAL 25P03). PostgreSQL arms that one at each
 * wait on the client inside a transaction, aborted or not, only below a positive transaction_timeout
 * (src/backend/tcop/postgres.c PostgresMain: IdleInTransactionSessionTimeout < TransactionTimeout), so the one
 * millisecond, the settings' quantum, is what arms it, never headroom. Each interval starts inside a call, after its
 * start, so neither ends a call its client still waits on. Stored on the role, both outrank a database's, the
 * cluster's and the server's own values of them.
 */
export type SlaSetting = {
	readonly [P in SlaParameter]: { readonly parameter: P; readonly sla: Sla }
}[SlaParameter]

/**
 * A login default, as ALTER ROLE ... SET stores it: a text parameter at its value, the login's SLA (SlaSetting), or
 * search_path at closedSearchPath, the one search_path grizzle sets, printed as its list of schemas. A role's own
 * default outranks its database's, so a login's sessions resolve no name through a path the database, the cluster or
 * an operator chose; no other path is representable.
 */
export type RoleSetting = TextSetting | SlaSetting | { readonly parameter: "search_path" }

/**
 * A setting an owner's session alone starts under, which no snapshot's record holds: row security off
 * (physical/ddl/startup.ts ownerStartupOptions). It stays out of RoleSetting, which the record's role statements are of,
 * so stating it changes no record's shape (core/format-version.ts recordShapes).
 */
export interface OwnerSetting {
	readonly parameter: "row_security"
	readonly value: "off"
}

/**
 * A setting a session's startup packet states (sql/print.ts printStartupOptions): a fixed login default, or an
 * owner's. A login's SLA is stored on its role alone (SlaSetting), never sent, so the bound a session of the login
 * meets is the one its installation holds.
 */
export type StartupSetting = Exclude<RoleSetting, SlaSetting> | OwnerSetting

/**
 * What CREATE ROLE makes a role: a login, LOGIN NOINHERIT CONNECTION LIMIT of its limit, or a theory role, NOLOGIN,
 * which no session starts as, so no limit is its.
 */
export type RoleAttributes =
	| { readonly kind: "login"; readonly connections: ConnectionLimit }
	| { readonly kind: "nologin" }

/**
 * CREATE ROLE <name> LOGIN NOINHERIT CONNECTION LIMIT <limit>, a login, or CREATE ROLE <name> NOLOGIN, a theory role:
 * a login holds no privilege but its memberships, and acts only after SET ROLE to one of its theory roles.
 */
export interface CreateRole {
	readonly kind: "createRole"
	readonly name: string
	readonly attributes: RoleAttributes
}

/**
 * GRANT <role> TO <login> WITH INHERIT FALSE, SET TRUE: the login may SET ROLE to the theory role and holds none of
 * its privileges otherwise.
 */
export interface GrantRole {
	readonly kind: "grantRole"
	readonly role: string
	readonly to: string
}

export interface RevokeRole {
	readonly kind: "revokeRole"
	readonly role: string
	readonly from: string
}

/**
 * What ALTER ROLE changes of a role: a login default stored or reset, or a kept login's connection limit, which a
 * migration sets where its declaration changed it (deploy/diff/diff.ts roleKept).
 */
export type AlterRoleAction =
	| { readonly kind: "set"; readonly setting: RoleSetting }
	| { readonly kind: "reset"; readonly parameter: ConfigurationParameter }
	| { readonly kind: "connectionLimit"; readonly connections: ConnectionLimit }

export interface AlterRole {
	readonly kind: "alterRole"
	readonly name: string
	readonly action: AlterRoleAction
}

const privileges = [
	"SELECT",
	"INSERT",
	"UPDATE",
	"DELETE",
	"TRUNCATE",
	"REFERENCES",
	"TRIGGER",
	"MAINTAIN",
	"USAGE",
	"EXECUTE",
	"TEMPORARY",
	"ALL"
] as const
export type Privilege = (typeof privileges)[number]

/**
 * What a GRANT or REVOKE names, at least one object: PostgreSQL has no grant on no object. No statement of an
 * installation grants on the database: no role or login holds a database privilege of grizzle's. A grant on a schema
 * writes a row another installation in the database may write too, the vector extension's schema's, so it prints after
 * the database lock (sql/print.ts grantEmitter).
 */
export type GrantObjects =
	| { readonly kind: "TABLE"; readonly names: NonEmptyReadonlyArray<ObjectName> }
	| { readonly kind: "SCHEMA"; readonly names: NonEmptyReadonlyArray<string> }
	| { readonly kind: "DOMAIN"; readonly names: NonEmptyReadonlyArray<ObjectName> }
	| { readonly kind: "TYPE"; readonly names: NonEmptyReadonlyArray<ObjectName> }
	| { readonly kind: "FUNCTION"; readonly names: NonEmptyReadonlyArray<FunctionName> }

export type Grantee = { readonly kind: "role"; readonly name: string } | { readonly kind: "PUBLIC" }

export interface Grant {
	readonly kind: "grant"
	readonly privileges: NonEmptyReadonlyArray<Privilege>
	readonly on: GrantObjects
	readonly to: NonEmptyReadonlyArray<Grantee>
}

export interface Revoke {
	readonly kind: "revoke"
	readonly privileges: NonEmptyReadonlyArray<Privilege>
	readonly on: GrantObjects
	readonly from: NonEmptyReadonlyArray<Grantee>
}

/** The privileges PostgreSQL grants on columns that a role's write of a query entry holds on its table's columns. */
const columnPrivileges = ["SELECT", "INSERT", "UPDATE"] as const
export type ColumnPrivilege = (typeof columnPrivileges)[number]

/**
 * GRANT <privilege> (<columns>) ON TABLE <table> TO <role>. Its revocation is the table's REVOKE of the privilege, which
 * PostgreSQL applies to every column of the table as well, whatever the columns are named by then.
 */
export interface GrantColumns {
	readonly kind: "grantColumns"
	readonly privilege: ColumnPrivilege
	readonly table: ObjectName
	readonly columns: NonEmptyReadonlyArray<string>
	readonly to: string
}

/**
 * ALTER DEFAULT PRIVILEGES [IN SCHEMA <s>] REVOKE ALL ON <kind> FROM PUBLIC: the current role's, the migration
 * identity's, the owner of everything the installation creates, so no statement names the owner.
 * PostgreSQL adds per-schema default ACLs to the global ones and cannot revoke a global default per schema, so the
 * built-in PUBLIC EXECUTE on functions and PUBLIC USAGE on types are reset only by the global form, without
 * IN SCHEMA (future objects receive nothing implicitly): a global entry replaces the hard-wired default and a schema's
 * is added on (PostgreSQL 19 src/backend/catalog/aclchk.c 1152-1161, and get_user_default_acl's aclmerge of the two
 * at 4304-4318). The global form writes the owner's one pg_default_acl row of the kind, which every installation of
 * the same owner in the database writes, so every ALTER DEFAULT PRIVILEGES prints after the database lock (sql/print.ts
 * databaseWide).
 */
export interface AlterDefaultPrivileges {
	readonly kind: "alterDefaultPrivileges"
	/** Undefined: the global form, for every schema in the database. */
	readonly inSchema: string | undefined
	readonly privileges: NonEmptyReadonlyArray<Privilege>
	readonly on: "TABLES" | "SEQUENCES" | "FUNCTIONS" | "TYPES"
	readonly from: NonEmptyReadonlyArray<Grantee>
}

/** Always IF NOT EXISTS: Setup creates an extension only when absent. An extension is the database's, one of a name
 * (pg_extension_name_index), which every installation that needs it creates, so it prints after the database lock
 * (sql/print.ts databaseWide). */
export interface CreateExtension {
	readonly kind: "createExtension"
	readonly name: string
	/** The schema the extension's objects live in: the installation names one for every extension it creates. */
	readonly schema: string
	readonly version: ExtensionVersion
}

/**
 * The version a CREATE EXTENSION creates (CreateExtension): `pinned`, the one it states, `VERSION '<version>'`, so a
 * server whose control file offers no script of it refuses the install (extension.c get_ext_ver_list), and the
 * migration's classifier reads a version whose script it proved; or `controlDefault`, its control file's
 * default_version, which it leaves unstated.
 */
export type ExtensionVersion =
	| { readonly kind: "pinned"; readonly version: string }
	| { readonly kind: "controlDefault" }

type LockMode =
	| "ACCESS SHARE"
	| "SHARE UPDATE EXCLUSIVE"
	| "SHARE"
	| "SHARE ROW EXCLUSIVE"
	| "EXCLUSIVE"
	| "ACCESS EXCLUSIVE"

/**
 * LOCK TABLE: the Validate phase's lock excluding every writer to a law's participating tables, and the ledger's fence
 * (deploy/ledger/ledger.ts): a migration file's ACCESS EXCLUSIVE and a Db transaction's ACCESS SHARE, each refused at
 * once by a conflict (NOWAIT); and the runner's probe of an autovacuum worker's table, SHARE UPDATE EXCLUSIVE, which
 * waits (deploy/ledger/ledger.ts autovacuumProbe).
 */
export interface LockTable {
	readonly kind: "lockTable"
	readonly tables: NonEmptyReadonlyArray<ObjectName>
	readonly mode: LockMode
	readonly wait: "wait" | "nowait"
}

export interface PlDeclaration {
	readonly name: string
	readonly type: TypeRef
}

export interface RaiseOption {
	readonly option:
		| "ERRCODE"
		| "CONSTRAINT"
		| "DETAIL"
		| "HINT"
		| "MESSAGE"
		| "SCHEMA"
		| "TABLE"
		| "COLUMN"
	readonly value: Expr
}

export type PlStatement =
	| {
			readonly kind: "if"
			readonly branches: NonEmptyReadonlyArray<{
				readonly condition: Expr
				readonly body: ReadonlyArray<PlStatement>
			}>
			readonly else: ReadonlyArray<PlStatement>
	  }
	| { readonly kind: "assign"; readonly target: string; readonly value: Expr }
	| {
			/**
			 * The rows of `table` that `query` reads, each deleted at its tuple id: a cursor `cursor` over `query` FOR UPDATE OF
			 * `lockOf` (a read of `table` at its top level, or a fenced LATERAL derived table there whose one FROM item reads
			 * it, into which PostgreSQL carries the row mark), declared in its block, and `FOR <cursor>_row IN <cursor> LOOP
			 * DELETE FROM <table> WHERE CURRENT OF <cursor>; END LOOP` (sql/print.ts, its block's one place to spell them). A
			 * DELETE WHERE CURRENT OF plans one Tid Scan, no choice (PostgreSQL 19 allpaths.c, a CurrentOfExpr's relation
			 * reads by its tid alone), so the delete reads `table` only at the rows the cursor reached by its keys. Only a
			 * block's level holds one, its top level and a `guarded` there; CURRENT OF and FOR UPDATE are spelled nowhere else.
			 */
			readonly kind: "deleteEach"
			readonly cursor: string
			readonly query: Select
			readonly lockOf: string
			readonly table: ObjectName
	  }
	| {
			/** FOR <variables> IN <query> LOOP <body> END LOOP: each row's columns into the variables, in order. */
			readonly kind: "forQuery"
			readonly variables: NonEmptyReadonlyArray<string>
			readonly query: Select
			readonly body: ReadonlyArray<PlStatement>
	  }
	| {
			/**
			 * FOR <variable> IN <from> .. <to> LOOP <body> END LOOP: the integer loop, which declares `variable` itself, an
			 * integer of the loop's own, and runs `body` at each integer from `from` to `to` in ascending order, none where
			 * `from` exceeds `to` (PostgreSQL 19 documentation, "FOR (Integer Variant)"), each bound evaluated once, as an
			 * expression, before the first iteration: no query, cursor or sort of its own.
			 */
			readonly kind: "forRange"
			readonly variable: string
			readonly from: Expr
			readonly to: Expr
			readonly body: NonEmptyReadonlyArray<PlStatement>
	  }
	| {
			/**
			 * A PERFORM of one core, the SELECT whose leading keyword PERFORM replaces: no WITH and no tail, which no
			 * PERFORM grizzle states holds.
			 */
			readonly kind: "perform"
			readonly query: SelectCore
	  }
	| {
			/**
			 * PERFORM 1 FROM (<query>) AS <alias>; IF FOUND THEN <body> END IF: the query read whole and what a row of it
			 * obliges, one statement, so FOUND is read only right after the probe that set it (sql/build.ts whenFound). The
			 * query is the derived table of the probe PL/pgSQL plans, under `alias` (`found` as built, the binding's own
			 * name once bound), so any query stands in it, its WITH and its set operations included, and the binding plans
			 * it as it plans any derived table, a level of its own where PostgreSQL plans one (sql/bind.ts derivedEntry), and
			 * every walk of the statement meets the query itself. PostgreSQL plans a PERFORM for every
			 * row of its query (PostgreSQL 19, src/pl/plpgsql/src/pl_exec.c exec_run_select at 5929-5935, no
			 * CURSOR_OPT_FAST_PLAN; src/backend/optimizer/plan/planner.c at 485-488, tuple_fraction 0) and an EXISTS
			 * sublink for its first (src/backend/optimizer/plan/subselect.c make_subplan at 215-216, "just like a LIMIT
			 * 1"), the plan of a query that returns rows. A probe whose row refuses, a law's violation, returns none
			 * wherever the law holds, so a first-row plan of it runs to its end.
			 */
			readonly kind: "whenFound"
			readonly query: OperandSelect
			readonly alias: string
			readonly body: NonEmptyReadonlyArray<PlStatement>
	  }
	| {
			/**
			 * Statements that read what they read whole, once, at no binding: a data step's re-check (physical/ddl/recheck.ts),
			 * each stored relation's refill from its whole definition and each rule's check over every row, which a migration
			 * runs once, so PostgreSQL plans each read a scan joined by a hash or a merge, never a seek per row a touched key
			 * bounds: the binding joins their reads by hash, each whole or at the values it fixes (sql/bind.ts). Printed as its
			 * statements, in their order.
			 */
			readonly kind: "wholeReads"
			readonly body: NonEmptyReadonlyArray<PlStatement>
	  }
	| {
			/**
			 * BEGIN <body> EXCEPTION WHEN SQLSTATE '<sqlstate>' THEN <handler> END: `body` run in a subtransaction of its own,
			 * which an error of `sqlstate` raised in it rolls back, every write of `body` undone, before `handler` runs; an
			 * error of any other state propagates (PostgreSQL 19 documentation, "Trapping Errors"). A load's apply guards its
			 * writes so (load/compile.ts): a check's refusal undoes them and the handler writes the prefix that admits. Its
			 * body and handler are its block's level, so a deleteEach in either is declared by the block.
			 */
			readonly kind: "guarded"
			readonly body: NonEmptyReadonlyArray<PlStatement>
			readonly sqlstate: Sqlstate
			readonly handler: NonEmptyReadonlyArray<PlStatement>
	  }
	| {
			/** An exhaustive CASE: no ELSE, so a value no WHEN lists raises CASE_NOT_FOUND. */
			readonly kind: "case"
			readonly operand: Expr
			readonly whens: NonEmptyReadonlyArray<{
				readonly values: NonEmptyReadonlyArray<Expr>
				readonly body: ReadonlyArray<PlStatement>
			}>
	  }
	| { readonly kind: "raise"; readonly message: string; readonly using: ReadonlyArray<RaiseOption> }
	| { readonly kind: "return"; readonly value: Expr }
	| {
			/**
			 * SET CONSTRAINTS <constraints> DEFERRED | IMMEDIATE, `constraints` all or the named deferrable ones, for the
			 * rest of the transaction: deferred, their checks wait for COMMIT or a later IMMEDIATE, the rule judge's own,
			 * which it states where it fires nested inside a capture (physical/ddl/rules.ts judgeRun); immediate, every
			 * check they deferred runs at once, a checkpoint (physical/ddl/immutable.ts checkpoint), which a data step's
			 * re-check states after each refill (physical/ddl/recheck.ts recheckBlock).
			 */
			readonly kind: "setConstraints"
			readonly timing: "deferred" | "immediate"
			readonly constraints: "all" | NonEmptyReadonlyArray<ObjectName>
	  }
	| {
			/**
			 * A load's session table made by its open (physical/ddl/load-apply.ts openFunction), as the open's owner, the
			 * apply role: `CREATE TEMPORARY TABLE pg_temp.<name> (<columns>) ON COMMIT DELETE ROWS`, each column NOT NULL but a
			 * variant's attributes past its tag (StageCopy `armed`), and no index (LoadSessionTable), and, of a stage, `GRANT INSERT ON pg_temp.<name> TO <inserters>`, the one privilege the
			 * login's world roles hold of it, by which their COPY fills it. Static SQL of its block, a utility statement PL/pgSQL runs as it is.
			 */
			readonly kind: "createSessionTable"
			readonly table: LoadSessionTable
			/** The roles a stage's INSERT is granted to: the world roles the login's flight runs as after its prologue's
			 * SET ROLE, whose COPY fills it. An added table grants none. */
			readonly inserters: NonEmptyReadonlyArray<string>
	  }
	| {
			/** A data-modifying statement run for its effect alone: a rule capture's deletion of the marker row its arm
			 * inserted (physical/ddl/rules.ts logged), and a data step's re-check's refill of a stored table
			 * (physical/ddl/recheck.ts). */
			readonly kind: "modify"
			readonly statement: Insert | Update | Delete | Merge
	  }
	| {
			/**
			 * RETURN QUERY <query>: the query's rows appended to a set-returning function's result, in its order, each
			 * as often as the query delivers it: a stamp function returns its keys' heads (physical/ddl/stamps.ts).
			 */
			readonly kind: "returnQuery"
			readonly query: OperandSelect
	  }
	| {
			/**
			 * <statement> INTO <variables>: a statement of one row, which PL/pgSQL assigns to `into` in order, its targets'
			 * or its RETURNING's, each NULL where it returns no row: a capture's read of its rows' lock ids and its arm's
			 * insert of the marker row, returning its tuple id (physical/ddl/rules.ts logged). PL/pgSQL
			 * takes INTO anywhere at the statement's top level, so it prints after the statement, whatever its kind.
			 */
			readonly kind: "into"
			readonly statement: OperandSelect | Insert | Update | Delete
			readonly into: NonEmptyReadonlyArray<string>
	  }

/** A block's statements are at least one: a trigger function that falls off its end without RETURN fails. */
export interface PlBlock {
	readonly declare: ReadonlyArray<PlDeclaration>
	readonly body: NonEmptyReadonlyArray<PlStatement>
}

/**
 * A load's session table (PlStatement `createSessionTable`): a stage, which the login COPYs a relation input's rows into
 * (StageCopy), or an added table or a carrier table the apply writes and reads alone (AddedTable, CarrierTable).
 */
export type LoadSessionTable =
	| { readonly kind: "stage"; readonly copy: StageCopy }
	| { readonly kind: "added"; readonly added: AddedTable }
	| { readonly kind: "carrier"; readonly carrier: CarrierTable }

/** One argument of a function: the refusal function's three texts (write/refusal.ts). A trigger function takes none. */
export interface FunctionParam {
	readonly name: string
	readonly type: TypeRef
}

/**
 * A function grizzle installs, by language, each but the clock's reading under closedSearchPath (`SET search_path =
 * pg_catalog, pg_temp`), so no caller's path reaches its body:
 *
 * - PL/pgSQL: CREATE OR REPLACE FUNCTION <schema>.<name>(<params>) RETURNS trigger | boolean | void | SETOF <type>
 *   LANGUAGE plpgsql VOLATILE [PARALLEL SAFE] SECURITY DEFINER SET search_path = pg_catalog, pg_temp: the law
 *   functions, the isolation
 *   guard, and the refusal function `<schema>.__refuse(text, text, text) RETURNS boolean`, whose body raises its
 *   arguments. A trigger function
 *   takes no argument;
 * - SQL: CREATE OR REPLACE FUNCTION <schema>.<name>(<params>) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
 *   SET search_path = pg_catalog, pg_temp RETURN <expr>: a writable entry's world functions, its filter that reads
 *   another relation, which its policy and its writes' prechecks call, and its key and unique probes
 *   (physical/ddl/roles.ts). Its body names its arguments by position (`$n`), never by name, so no argument can be read
 *   as a column of a relation the body reads. PostgreSQL parses this body under the creating session's path, not the
 *   function's, so only its absolute names make it mean one thing.
 * - The clock's reading (physical/ddl/clock.ts): CREATE OR REPLACE FUNCTION <schema>.__now() RETURNS bigint LANGUAGE
 *   sql VOLATILE SECURITY INVOKER RETURN <expr>, with no SET clause, which PostgreSQL inlines into every statement that
 *   calls it (it inlines no definer and no function with a SET clause, clauses.c inline_function), so a stamp's and a
 *   guard's reading of the clock costs its expression, never a call. Its body names every function, operator and
 *   type by its schema, so no search_path, the caller's or the function's, chooses what it means.
 *
 * `parallel` is the function's parallel safety: SAFE prints PARALLEL SAFE; RESTRICTED prints PARALLEL RESTRICTED;
 * UNSAFE, PostgreSQL's own default, prints no clause. The refusal function is SAFE and the claims reader, which reads
 * its session's temporary table, RESTRICTED, so a statement that reads the claims still plans in parallel, its leader
 * reading them (physical/ddl/session.ts). It declares a
 * property of the function, as its volatility does, never a planner directive.
 *
 * `advice` is the plan advice its statements are planned under (sql/advice.ts), every plan and replan of them, printed
 * `SET pg_plan_advice.advice = '<advice>'` beside its search_path, so none is ever its caller's: the empty advice
 * (noAdvice) where its statements read no relation, and as a builder states it, since only the installation knows the
 * indexes its plan reads through, once it has planned them, and advises every routine it installs from its bound plan
 * (physical/install/compile.ts); under an installation whose advice is `absent` (core/advice.ts PlanAdvice), none
 * (Unadvised), and no SET clause of it is printed.
 */
export type CreateFunction =
	| ({
			readonly kind: "createFunction"
			readonly language: "plpgsql"
			readonly name: ObjectName
			/**
			 * VOLATILE, every function but one; STABLE, the rule judge's prefix (physical/ddl/rules.ts addJudgePrefix),
			 * which reads the installation's secret as it runs and which PostgreSQL folds into no plan.
			 */
			readonly volatility: "VOLATILE" | "STABLE"
			readonly parallel: "SAFE" | "RESTRICTED" | "UNSAFE"
			readonly security: "DEFINER"
			readonly body: PlBlock
			readonly advice: RoutineAdvice
			readonly runsUnder: FunctionSettings
	  } & (
			| { readonly returns: "trigger"; readonly params: readonly [] }
			| { readonly returns: "boolean"; readonly params: ReadonlyArray<FunctionParam> }
			| { readonly returns: "void"; readonly params: ReadonlyArray<FunctionParam> }
			| {
					readonly returns: "uuid" | "text" | "bigint"
					readonly params: ReadonlyArray<FunctionParam>
			  }
			| { readonly returns: SetOf | ReturnsTable; readonly params: ReadonlyArray<FunctionParam> }
	  ))
	| {
			readonly kind: "createFunction"
			readonly language: "sql"
			readonly name: ObjectName
			readonly volatility: "STABLE"
			readonly parallel: "SAFE" | "UNSAFE"
			readonly security: "DEFINER"
			readonly returns: "boolean"
			readonly params: ReadonlyArray<FunctionParam>
			readonly body: Expr
			readonly advice: RoutineAdvice
	  }
	| {
			readonly kind: "createFunction"
			readonly language: "sql"
			readonly name: ObjectName
			readonly volatility: "VOLATILE"
			readonly parallel: "UNSAFE"
			readonly security: "INVOKER"
			readonly returns: "bigint"
			readonly params: readonly []
			readonly body: Expr
	  }
	| {
			/** The lock protocol's digest (physical/ddl/lock-protocol.ts): a text literal no statement calls. */
			readonly kind: "createFunction"
			readonly language: "sql"
			readonly name: ObjectName
			readonly volatility: "IMMUTABLE"
			readonly parallel: "SAFE"
			readonly security: "INVOKER"
			readonly returns: "text"
			readonly params: readonly []
			readonly body: Expr
	  }

/**
 * The settings a PL/pgSQL function's body runs under, beside its search_path: `closedPath`, that alone; `deltaText`,
 * the settings each of which a stored value's text reads, at the values every login pins (deltaTextSettings), so the
 * text a rule capture appends of a row to its transaction's setting and the text the judge reads back name one value
 * whatever the writing session set: a float's digits, a date's order, an interval's style and money's locale
 * (physical/ddl/rules.ts JudgeSettings). A function stating it sets them on entry and restores them on exit, its caller's
 * own untouched.
 */
export type FunctionSettings = "closedPath" | "deltaText"

/**
 * The settings a `deltaText` function runs under (FunctionSettings), each at the value every login pins
 * (physical/ddl/startup.ts roleDefaultSettings), IntervalStyle at PostgreSQL's own default: every setting a value's
 * text reads of the types a delta's row holds.
 */
export const deltaTextSettings = [
	{ parameter: "extra_float_digits", value: "1" },
	{ parameter: "DateStyle", value: "ISO, YMD" },
	{ parameter: "IntervalStyle", value: "postgres" },
	{ parameter: "lc_monetary", value: "C.UTF-8" }
] as const satisfies NonEmptyReadonlyArray<{ readonly parameter: string; readonly value: string }>

/**
 * RETURNS SETOF <type>: a set-returning function's rows, each one value of `type`, which its RETURN QUERY appends, and
 * the rows a call is estimated to return (`rows`): PostgreSQL's own estimate for a set-returning function where the
 * function states none (`planner`, no clause), or the ROWS its CREATE FUNCTION declares (`declared`), a property of the
 * function the planner reads, as its volatility is, never a planner setting.
 */
export interface SetOf {
	readonly setOf: TypeRef
	readonly rows: { readonly kind: "planner" } | { readonly kind: "declared"; readonly rows: number }
}

/**
 * RETURNS TABLE(<column> <type>, …): a set-returning function's rows, each of `columns`, which its RETURN QUERY appends
 * by position: a head's stamp function's, the keys it stamped and each one's stamp, and nothing else of the head
 * (physical/ddl/stamps.ts). PL/pgSQL declares each column a variable of the body, so the body names every column it
 * reads by its alias, and an arbiter by its constraint (OnConflict), never a bare column a variable could shadow.
 */
export interface ReturnsTable {
	readonly table: NonEmptyReadonlyArray<FunctionParam>
}

/** A PL/pgSQL function, and an SQL one. */
export type PlFunction = Extract<CreateFunction, { readonly language: "plpgsql" }>
export type SqlFunction = Extract<
	CreateFunction,
	{ readonly language: "sql"; readonly security: "DEFINER" }
>
export type InlinedFunction = Extract<CreateFunction, { readonly security: "INVOKER" }>

/**
 * The body a PL/pgSQL function is read with where its own never runs: one RAISE, which PL/pgSQL accepts in a function of
 * any result and which names no object. The drift check replays a recorded function with it (deploy/snapshot/recorded.ts
 * replayedStatement), its text no part of any description, and a function's names are read with it in place of its own
 * (physical/obligations/graph.ts namedEdges), since PostgreSQL resolves no name of a PL/pgSQL body until it runs.
 */
export const stubBody: PlBlock = {
	declare: [],
	body: [
		{
			kind: "raise",
			message: "the drift check's stub of a recorded body, which never runs",
			using: []
		}
	]
}

/**
 * Which array of a closed relation's constant a pack states (ir/cells.ts Constant): its cells, over a key space of
 * `cells` cells, the sentinel -1 then every held index and its successor, ascending; or its payloads, over a payload
 * space of `points` codes, the sentinel -1 then each held cell's payload code followed by it, in the cells' order (ir/cells.ts
 * cellsLiteralOf, payloadsLiteralOf).
 */
export type PackLayout =
	| { readonly kind: "cells"; readonly cells: bigint }
	| { readonly kind: "payloads"; readonly points: bigint }

/**
 * One array of a closed relation's constant as the migration states it (PackLayout): CREATE FUNCTION … RETURN
 * '{…}'::bigint[], its body the array itself as one literal, under a comment of its layout, its row count and its
 * content's digest (ir/cells.ts cellsDigestOf, payloadsDigestOf), which `grizzle check` decodes the literal and holds it
 * to.
 */
export interface PackConstant {
	readonly kind: "packConstant"
	readonly function: ObjectName
	readonly layout: PackLayout
	/** The array's literal (ir/cells.ts cellsLiteralOf, payloadsLiteralOf). */
	readonly text: string
	/**
	 * What the literal encodes, as the host planned it: a cells pack's indexes, ascending, or a payloads pack's payload
	 * codes in index order (ir/cells.ts indexesOf, payloadsOf), which reading `text` back gives (cellsOfLiteral,
	 * payloadsOfLiteral). A reader of the installation's own packs reads them here, never by parsing `text`.
	 */
	readonly elements: ReadonlyArray<bigint>
	/** The rows it holds, one held index or payload code per row. */
	readonly rows: number
	readonly digest: string
}

/**
 * CREATE FUNCTION <name>(<params>) RETURNS <type> <language's clauses> <body>: a constant, an IMMUTABLE PARALLEL SAFE
 * function named by its content's digest, its body `RETURN <body>` in its language (ConstantLanguage). Never OR
 * REPLACE: a domain's planned check keeps the constant it folded, so a function changed under it would go unseen, and
 * a new constant is a new name. A parameter is read by position, $n, as every grizzle SQL body reads. A function of
 * grizzle's library is a constant of parameters that states how a NULL argument meets it (LibraryConstant); every
 * other constant states none: one of no parameter, which no argument reaches, and a row function, whose body meets a
 * NULL column by its own three-valued logic, as the CHECK or generation it stands for does.
 */
export type CreateConstant = PlainConstant | LibraryConstant

/**
 * A constant that states no NULL behaviour, by its body's language (ConstantLanguage): an SQL one, a closed relation's,
 * a roster's or a dictionary's, whose body PostgreSQL parses and stores as a tree (pg_proc.prosqlbody); or a PL/pgSQL
 * one, a row function, whose body PostgreSQL stores as its text (pg_proc.prosrc).
 */
export type PlainConstant = SqlConstant | PlConstant

/** An SQL constant: `LANGUAGE sql … RETURN <body>`, its body a tree PostgreSQL parsed (pg_proc.prosqlbody). */
export interface SqlConstant {
	readonly kind: "createConstant"
	readonly language: "sql"
	readonly name: ObjectName
	readonly params: ReadonlyArray<FunctionParam>
	readonly returns: TypeRef
	readonly body: Expr
}

/** A PL/pgSQL constant, a row function: `LANGUAGE plpgsql … AS $$BEGIN RETURN <body>; END$$`, its body the text
 * PostgreSQL stores (pg_proc.prosrc, sql/print.ts constantSource). */
export interface PlConstant {
	readonly kind: "createConstant"
	readonly language: "plpgsql"
	readonly name: ObjectName
	readonly params: ReadonlyArray<FunctionParam>
	readonly returns: TypeRef
	readonly body: Expr
}

/**
 * A function of grizzle's library (physical/ddl/library.ts): an SQL constant of parameters, STRICT where `strict`
 * holds, NULL wherever an argument is NULL, which PostgreSQL returns without running the body and folds where it plans
 * a call of a NULL argument; it is exactly where the host term over it is strict (library.ts strictOf).
 */
export interface LibraryConstant extends SqlConstant {
	readonly strict: boolean
}

/** A constant's CREATE FUNCTION but for its name: its language, parameters, result, body and NULL behaviour. */
export type ConstantDefinition =
	| Omit<PlainConstant, "kind" | "name">
	| Omit<LibraryConstant, "kind" | "name">

/**
 * A domain's CREATE DOMAIN but for the names it is created and checked under: its base type, its collation and its
 * CHECK's predicate, where it has one.
 */
export interface DomainDefinition {
	readonly base: TypeRef
	readonly collation: Collation | "default"
	readonly check: Expr | undefined
}

/**
 * The definition of an object grizzle names by it (sql/definition.ts definitionDigest): a constant's, a domain's or a
 * row type's, each its CREATE but for every name the statement creates (sql/print.ts printDefinition).
 */
export type NamedDefinition =
	| { readonly kind: "constant"; readonly constant: ConstantDefinition }
	| { readonly kind: "domain"; readonly domain: DomainDefinition }
	| { readonly kind: "rowType"; readonly attributes: NonEmptyReadonlyArray<ColumnDefinition> }

/**
 * CREATE FUNCTION <name>(<params>) RETURNS <type> LANGUAGE plpgsql <a constant's clauses> AS $$BEGIN RETURN NULL::<type>;
 * END$$: a PL/pgSQL constant as the drift check replays it from its record (deploy/snapshot/recorded.ts
 * RecordedConstant), which holds its header and its source's digest, its body in the committed migration that created
 * it. The function is the constant's but for its value, NULL of its result type, the one value every type holds whatever
 * it refines: the replay may run it, since PostgreSQL evaluates an IMMUTABLE call where it plans a stored generation, an
 * index's expression or predicate, or a default it stores, and every check it meets there admits NULL. A domain grizzle
 * creates carries no NOT NULL and holds each of its CHECKs as `VALUE IS NOT DISTINCT FROM NULL OR (<predicate>) IS
 * TRUE` (CreateDomain, DomainConstraint), so NULL passes it before its predicate reads any other constant; a strict
 * operator or function over NULL returns NULL without raising; and the replay writes no row, so no table's CHECK or NOT
 * NULL is evaluated. The clauses are the constant's own, as the drift check describes it by its header.
 */
export interface StubConstant {
	readonly kind: "stubConstant"
	readonly language: "plpgsql"
	readonly name: ObjectName
	readonly params: ReadonlyArray<FunctionParam>
	readonly returns: TypeRef
}

/**
 * A constant's body language, by when PostgreSQL plans what the body reads:
 *
 * - `sql`, `LANGUAGE sql IMMUTABLE PARALLEL SAFE RETURN <body>`, planned into each statement that calls it, which
 *   inlines the body or evaluates the call once per statement: a closed relation's, a roster's or a dictionary's
 *   constant, and a library function. No SET clause: a function with one is never inlined, and its body names every
 *   type and function by its schema.
 * - `plpgsql`, `LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog, pg_temp AS $$BEGIN RETURN
 *   <body>; END$$`, planned once per backend, at its first call, every constant its body calls folded into that plan and
 *   every literal read with it: a row function (physical/ddl/row-functions.ts). PL/pgSQL resolves the body's operators
 *   as it plans it, under the path its SET clause fixes, so no caller's path changes what it means.
 */
export type ConstantLanguage = "sql" | "plpgsql"

/** A declared function's volatility as CREATE FUNCTION spells it. */
export type DeclaredVolatility = "IMMUTABLE" | "STABLE" | "VOLATILE"

/**
 * A declared function's null input as CREATE FUNCTION spells it: STRICT, whose call at any NULL argument is NULL
 * without running its body, or CALLED ON NULL INPUT, PostgreSQL's default, which the statement leaves unspelled, so a
 * function called on NULL input states what it stated before a function could be strict.
 */
export type DeclaredNullInput = "STRICT" | "CALLED ON NULL INPUT"

/**
 * A declared function's body: the application's own PL/pgSQL or SQL text, carried byte for byte, which the statement
 * dollar-quotes under a tag the text does not hold, so PostgreSQL stores exactly it as the function's pg_proc.prosrc.
 * Minted only by `declaredBody`, at the one place a body leaves its declaration (physical/ddl/functions.ts).
 */
export type DeclaredBody = string & { readonly [declaredBodyBrand]: true }
declare const declaredBodyBrand: unique symbol

/** A declared function's body, its declaration's text as it stands. */
export const declaredBody = nominal<string, DeclaredBody>()

/**
 * CREATE OR REPLACE FUNCTION <schema>.<name>(<params>) RETURNS <type> | SETOF <row type> LANGUAGE <language>
 * <volatility> [STRICT] SECURITY DEFINER SET search_path = pg_catalog, <path>, pg_temp SET pg_plan_advice.advice = ''
 * AS <tag><body><tag>, under no plan advice, its caller's included (sql/print.ts adviceClause, none under an installation whose advice is `absent`): a function the
 * application declares (physical/ddl/functions.ts). Its owner is the installation's function owner, a role of no
 * privilege on any table, so a body that reads a table fails as it runs; its path names pg_catalog first, so no name
 * of the level's shadows a builtin, then its own schema, the one its name names, so the body names the declared
 * functions and row types of its level unqualified, then the schema of each type its body names alone outside its own
 * (`namedAlone`), and pg_temp last, so no session's temporary object shadows one. Its parameters and result are base
 * types and row types alone.
 */
export interface CreateDeclaredFunction {
	readonly kind: "createDeclaredFunction"
	readonly name: ObjectName
	readonly params: ReadonlyArray<FunctionParam>
	readonly returns: TypeRef | SetOf
	readonly language: DeclaredLanguage
	readonly volatility: DeclaredVolatility
	readonly nullInput: DeclaredNullInput
	/**
	 * Every type its body names alone, by its name without its schema, in the order the body first names it: each heading's
	 * row type, of its own schema, and each variant's composite and domain a variant's spelling names, of the
	 * installation's types schema (physical/ddl/functions.ts spellingText), whatever level declares the function. Its
	 * search_path finds each of them: after its own schema, the schema of each of these its own is not (sql/print.ts
	 * declaredSearchPath).
	 */
	readonly namedAlone: ReadonlyArray<TypeRef>
	readonly body: DeclaredBody
	/** Its plan advice: the empty advice (noAdvice), or none under an installation whose advice is `absent`. */
	readonly advice: RoutineAdvice
}

/**
 * A declared function handed over to the installation's function owner, three commands: GRANT CREATE ON SCHEMA <its
 * schema> TO <owner>, ALTER FUNCTION <name>(<args>) OWNER TO <owner>, REVOKE CREATE ON SCHEMA <its schema> FROM
 * <owner>. PostgreSQL hands a function to a role only from one that may SET ROLE to it, and only while the role holds
 * CREATE on the function's schema (alter.c AlterObjectOwner_internal), which the owner holds for the hand-over alone.
 */
export interface HandOverFunction {
	readonly kind: "handOverFunction"
	readonly name: FunctionName
	readonly owner: string
}

/**
 * GRANT <role> TO CURRENT_USER WITH INHERIT TRUE, SET TRUE: the migration identity's membership in a role it creates,
 * each login, theory role, decoder login and the function owner, by which it holds the privileges of a role whose
 * creator PostgreSQL grants ADMIN alone (user.c CreateRole): it terminates a backend of the role (procarray.c
 * TerminateOtherDBBackends, `DROP DATABASE ... WITH (FORCE)`, reads has_privs_of_role), and hands each declared
 * function to the function owner (HandOverFunction, which needs SET) and replaces or drops each later as a member of
 * its owner (pg_proc_ownercheck reads has_privs_of_role). The identity holds no privilege of a role's it lacks: it owns
 * every object the installation creates, and a role holds none on anything else.
 */
export interface AdoptRole {
	readonly kind: "adoptRole"
	readonly role: string
}

/**
 * GRANT <privileges> ON DATABASE :"DBNAME" TO <role>, or REVOKE ... FROM it: a role's privileges on the installation's
 * database, the one statement of them, each a pg_shdepend row that DROP ROLE refuses (2BP01). A login holds what
 * migrate's sign-in grants it (sql/catalog.ts loginDatabaseGrants: CONNECT and TEMPORARY); the apply role holds
 * TEMPORARY, granted as it is created (physical/ddl/load-apply.ts addApplyRole), so its open makes a session's tables.
 * Each is revoked in the transaction that drops its role, right before its DROP ROLE (deploy/diff/diff.ts dropRole), so
 * exactly the roles a migration drops lose them.
 */
export interface DatabaseGrants {
	readonly kind: "databaseGrants"
	readonly action: "grant" | "revoke"
	readonly privileges: NonEmptyReadonlyArray<DatabasePrivilege>
	readonly role: string
}

/** A privilege a role of an installation holds on its database (DatabaseGrants). */
export type DatabasePrivilege = "CONNECT" | "TEMPORARY"

/**
 * The end of every session that holds a temporary object of one of `roles`, by stem, which a migration sends right
 * before the role's DROP ROLE (sql/print.ts writeEndHolders, the one text of it, which uninstall's sends too: sql/catalog.ts
 * UninstallStatement). Any object a transaction under the role makes in its session's temporary schema is the role's, and stands until its session ends; PostgreSQL refuses DROP ROLE (2BP01) while one stands. Such a
 * session belongs to the installation that is ending, so the drop ends it.
 */
export interface EndHolders {
	readonly kind: "endHolders"
	readonly roles: NonEmptyReadonlyArray<string>
}

/**
 * How many snapshots a transaction reads at: one per statement, READ COMMITTED, every transaction grizzle runs but
 * those that read several statements as one state; or one for the whole transaction, REPEATABLE READ, the drift
 * check's. No transaction grizzle begins is SERIALIZABLE: every write is borrow-checked at READ COMMITTED
 * (analysis/isolation/borrows.ts).
 */
export type TransactionSnapshot = "statement" | "transaction"

/** The one savepoint grizzle sets (TransactionControl `savepoint`): a load apply's, which its prefix pass rolls back to
 * (load/apply.ts). */
export const loadSavepoint = "grizzle_load"

/**
 * Transaction control: BEGIN, read only or read write, at the level its snapshots name (TransactionSnapshot); COMMIT,
 * ROLLBACK; SAVEPOINT and ROLLBACK TO SAVEPOINT of a load apply's savepoint (loadSavepoint, load/apply.ts); and SET
 * CONSTRAINTS IMMEDIATE, of every constraint (`all`) or of the named ones, each by its table's schema
 * and its name, under which each such deferrable constraint's pending checks run at once and every later one at the end
 * of its statement, so no such trigger event waits for the commit.
 */
export type TransactionControl =
	| {
			readonly kind: "begin"
			readonly access: "readOnly" | "readWrite"
			readonly snapshot: TransactionSnapshot
	  }
	| { readonly kind: "commit" }
	| { readonly kind: "rollback" }
	| { readonly kind: "savepoint" }
	| { readonly kind: "rollbackToSavepoint" }
	| {
			readonly kind: "setConstraintsImmediate"
			readonly constraints: "all" | NonEmptyReadonlyArray<ObjectName>
	  }

/**
 * INSERT INTO <table> (<columns>) <query>: a stored derived relation's fill, every row of its definition, in the
 * migration that creates its table (deploy/diff/diff.ts view), after every row its definition reads is written.
 */
export interface FillStored {
	readonly kind: "fillStored"
	readonly table: ObjectName
	readonly columns: NonEmptyReadonlyArray<string>
	readonly query: Select
}

/**
 * What a COMMENT names: a schema or a role by its bare name; a relation, type, domain, sequence or index by its
 * qualified name; a column of a table or view; a table's constraint, trigger or policy, on its table; a
 * domain's constraint, on its domain; a function by its signature.
 */
export type CommentTarget =
	| { readonly kind: "SCHEMA" | "ROLE"; readonly name: string }
	| {
			readonly kind: "TABLE" | "VIEW" | "DOMAIN" | "TYPE" | "INDEX"
			readonly name: ObjectName
	  }
	| { readonly kind: "COLUMN"; readonly relation: ObjectName; readonly column: string }
	| {
			readonly kind: "CONSTRAINT" | "TRIGGER" | "POLICY"
			readonly name: string
			readonly on: ObjectName
	  }
	| { readonly kind: "DOMAIN CONSTRAINT"; readonly name: string; readonly domain: ObjectName }
	| { readonly kind: "FUNCTION"; readonly name: FunctionName }

/**
 * COMMENT ON <object> IS <text>: an installed object's comment holds what the naming door says it is, its declared
 * name or its identity spelled out (core/identity.ts displayOf), so a direct SQL writer reads the mapping in the
 * catalog.
 */
export interface Comment {
	readonly kind: "comment"
	readonly on: CommentTarget
	readonly text: string
}

export type Dml = Select | Insert | Update | Delete | Merge

/** Whether `statement` is a query or a write of rows (Dml), every statement a write's flight runs. */
export const isDml = (statement: SqlStatement): statement is Dml =>
	statement.kind === "select" ||
	statement.kind === "insert" ||
	statement.kind === "update" ||
	statement.kind === "delete" ||
	statement.kind === "merge"

/**
 * Every statement that creates, changes or drops a schema object grizzle installs. Grizzle writes names into the type,
 * function and relation namespaces only: no variant creates an operator, an operator class or a collation, which is why
 * an operator prints bare while every other name prints by its schema. A variant that creates an operator reopens that
 * rule, and with it the search_path every bare operator resolves through.
 */
export type Ddl =
	| CreateSchema
	| CreateTable
	| AlterTable
	| RenameObject
	| SetSchema
	| ReplaceConstant
	| RenameColumn
	| RenameConstraint
	| CreateDomain
	| AlterDomain
	| CreateIndex
	| DropIndex
	| CreateStoredTable
	| StoredTableShape
	| CreateView
	| CreatePolicy
	| DropPolicy
	| DropObject
	| DropFunction
	| DropTrigger
	| CreateFunction
	| CreateDeclaredFunction
	| HandOverFunction
	| CreateRowType
	| AlterRowType
	| AdoptRole
	| DatabaseGrants
	| EndHolders
	| PackConstant
	| CreateConstant
	| StubConstant
	| CreateImmutableGuardTrigger
	| CreateConstraintTrigger
	| CreateJudgeMarker
	| CreateTransitionTrigger
	| CreatePublication
	| DropPublication
	| AlterPublication
	| CreateSecret
	| GuardBracket
	| SwapCaptures
	| CreateRole
	| AlterRole
	| GrantRole
	| RevokeRole
	| Grant
	| Revoke
	| GrantColumns
	| AlterDefaultPrivileges
	| CreateExtension
	| LockTable
	| Comment

export type SqlStatement = Dml | Ddl | TransactionControl | FillStored

/** A subcommand of the only ALTER TABLE an installation runs: a column or a constraint added after its table, a column
 * set NOT NULL (a stored table's every non-key column, as its key is added: physical/derived/objects.ts viewObjects),
 * its row security enabled, or its replica identity set. */
export type ManifestAlterTableAction = Extract<
	AlterTableAction,
	{
		readonly kind:
			| "addColumn"
			| "addConstraint"
			| "setNotNull"
			| "enableRowSecurity"
			| "replicaIdentity"
			| "storage"
			| "setCompression"
	}
>

/** The ALTER TABLE an installation runs, of its subcommands alone (ManifestAlterTableAction). */
export type ManifestAlterTable = Omit<AlterTable, "actions"> & {
	readonly actions: NonEmptyReadonlyArray<ManifestAlterTableAction>
}

/** The ALTER ROLE an installation runs: a login's default stored (ALTER ROLE ... SET). */
export type ManifestAlterRole = Omit<AlterRole, "action"> & {
	readonly action: Extract<AlterRoleAction, { readonly kind: "set" }>
}

/**
 * What an installation manifest holds (ir/products.ts InstallationManifest), the installation subset of the SQL AST:
 * each object's creating statements, a validation's queries, the database's defaults, the PUBLIC revocations, and the
 * logins' defaults (ALTER ROLE ... SET) with the query that loads the vector library for them. A statement only a
 * migration runs (a drop, a rename, a revocation of a role, a constraint's validation, a domain altered, a lock) and
 * every data or transaction statement are none of it, so no installation and no committed snapshot can hold one.
 */
export type ManifestStatement =
	| Extract<
			SqlStatement,
			{
				readonly kind:
					| "createSchema"
					| "createTable"
					| "createDomain"
					| "createConstant"
					| "packConstant"
					| "createIndex"
					| "createStoredTable"
					| "createView"
					| "createPolicy"
					| "createFunction"
					| "createDeclaredFunction"
					| "handOverFunction"
					| "createRowType"
					| "adoptRole"
					| "databaseGrants"
					| "createImmutableGuardTrigger"
					| "createConstraintTrigger"
					| "createJudgeMarker"
					| "createTransitionTrigger"
					| "createPublication"
					| "createSecret"
					| "createRole"
					| "grantRole"
					| "grant"
					| "grantColumns"
					| "revoke"
					| "alterDefaultPrivileges"
					| "createExtension"
					| "comment"
					| "select"
			}
	  >
	| ManifestAlterTable
	| ManifestAlterRole

/** SQL text printed from a statement's AST: emit (sql/emit.ts) spells it, and nothing else. */
export type EmittedText = string & { readonly [emittedTextBrand]: true }
declare const emittedTextBrand: unique symbol

/**
 * The emitted product of one statement: its bound form (sql/bind.ts) and that form's text, the plan that binding proved
 * (sql/plan.ts), whose requests its installation plans its indexes from and whose advice it is planned under, and the
 * generated-name map diagnostics show. A query bound is a query (`S`, sql/emit.ts emitSelect).
 */
export interface EmittedSql<S extends SqlStatement = SqlStatement> {
	/** The print of `bound`, made of it where it was bound (sql/emit.ts), and only there: the text PostgreSQL is sent. */
	readonly text: EmittedText
	/** The type of each of its placeholders, in number order (sql/print.ts PrintedStatement). */
	readonly types: PlaceholderTypes
	readonly plan: ReadPlan<AccessIndexRequest>
	readonly nameMap: NameMap
	/**
	 * The statement as its builder stated it, which `bound` is the binding of (sql/emit.ts): what every analysis of the
	 * statement reads, so a holder of it beside the text holds this one.
	 */
	readonly source: SqlStatement
	/**
	 * The statement as it was bound, under its transaction's advice or none (sql/emit.ts Emitting), whose print `text`
	 * is: what a reader of the statement as PostgreSQL receives it reads, its probes, fences and minted aliases, never
	 * the text's spelling.
	 */
	readonly bound: S
}

/**
 * What a statement another statement composes makes of its text, which nothing prints (sql/emit.ts unprintedText): its
 * generated-name map alone, so the statement that composes it names past its names. Its names may be bound by that
 * statement alone, so a print of it apart would read names nothing binds (sql/scope.ts).
 */
export interface UnprintedSql {
	readonly nameMap: NameMap
}

/** What a statement's text is made: its print (EmittedSql), or none, composed into another statement (UnprintedSql). */
export type StatementText = EmittedSql | UnprintedSql
