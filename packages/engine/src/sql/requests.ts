/**
 * What a read asks of an index: the access request a bound read makes (sql/bind.ts, its plan's scan, sql/plan.ts), its
 * use, its keys and their terms, and the columns a request's key names. The binding states every one, so they stand in
 * its zone, below the IR's index requests (ir/products.ts IndexRequest, the law requests beside them), the index engine
 * that serves them (physical/indexes/engine.ts) and the printer's statements that carry a plan (sql/ast.ts).
 */
import type { IndexMethod } from "#compiler/core/identity.ts"
import type { ColumnIdent } from "#compiler/core/ids.ts"
import type { TypeName, TypeRef } from "#compiler/core/literal.ts"
import type { IndexOpclass } from "#compiler/core/opclass.ts"
import { compareStrings, type Direction } from "#compiler/core/order.ts"
import type { DatumBound } from "#compiler/schema/representability.ts"
import {
	type FunctionRef,
	type BinaryOperator,
	type BuiltinFunctionName,
	builtinFunctions,
	type Expr
} from "#compiler/sql/ast.ts"
import { inertVisitor, visitExpr } from "#compiler/sql/transform.ts"

/**
 * The accesses workload programs ask an index for; each decides how a request's keys must lead a serving index
 * (physical/indexes/engine.ts).
 *
 * - key lookup: An equality lookup whose columns contain a declared key: the key's own index serves it.
 * - equality lookup: An equality lookup on parameters or outer values.
 * - join key: The probe of one occurrence from a join partner, an attachment's delivered parents, or an EXISTS.
 * - membership lookup: An equality lookup one of whose columns it binds by membership, `IN (…)` or `= ANY (…)`: a
 *   B-tree alone serves it, the one access method that searches an array (nbtree.c amsearcharray), so no GiST index led
 *   by its keys does, whose scan reads the membership as a filter (amsearcharray false).
 * - range: An equality prefix followed by one range column.
 * - prefix search: An equality prefix followed by a text column bounded on both sides: a code-point interval.
 * - take seek: An equality prefix followed by an order its reader takes rows in: a take's completed order, or the order
 *   a write's probe reads a group's rows, or its last row, in (sql/bind.ts drivenRequest).
 * - page seek: An equality prefix followed by a paged ordered program's completed order.
 * - range predicate: A range predicate: one GiST index per range field, scalar prefix through btree_gist.
 * - approximate vector retrieval: ApproximateNearest over a cosine distance: HNSW with the cosine operator class.
 * - text search: A match of a stored search document against a query: GIN under tsvector's default class.
 * - pattern match: A stored text's `~` of a call's pattern its seek licenses (sql/bind.ts SeekMint): GIN under pg_trgm's
 *   gin_trgm_ops, the class a GIN key on a text derives (physical/indexes/engine.ts createIndex).
 * - network containment: A stored inet's or cidr's `<<=`, `<<`, `>>=`, `>>` or `&&` against a value the probe knows: GiST under
 *   inet's default class, inet_ops.
 * - write target: The key a ChangeSet's statement matches written facts on: exact deletion, put occupants, the
 *   insert arbiter.
 * - row equality: An equality of every key at once, as one row, `ROW(<keys>)::<its type> = ROW(<values>)::<its type>`,
 *   its keys in the index's key order, the relation's heading's: a stored table's lookup by several bytes columns of no
 *   byte bound, which no B-tree entry holds, read through a hash index over their row's composite type.
 * - predicate scan: A read of every row its predicate admits (AccessIndexRequest `predicate`) and no other condition the
 *   index holds: a full scan of a partial B-tree over its relation's first key, whose entries are those rows alone.
 */
const accessUses = [
	"key lookup",
	"equality lookup",
	"join key",
	"membership lookup",
	"range",
	"prefix search",
	"take seek",
	"page seek",
	"range predicate",
	"approximate vector retrieval",
	"text search",
	"pattern match",
	"network containment",
	"write target",
	"row equality",
	"predicate scan"
] as const
export type AccessUse = (typeof accessUses)[number]

/** The access methods a workload's access path asks for: every one but hash, which no access path's probe needs. */
export type WorkloadIndexMethod = Exclude<IndexMethod, "hash">

/**
 * An index the workload's programs and the installation's routines ask for, by the access they make: each key a field
 * or a text field's suffix key (KeyTerm), and its operator class. A program's access reads every row of its
 * relation, so its request names none. Which programs make it, the snapshot's workload access records, so a program
 * edit that moves no index changes no request. A key carries no collation: every collatable key is
 * pg_catalog.pg_c_utf8, the closed constant of the SQL AST, so the request carries no option for it.
 */
export interface AccessIndexRequest {
	readonly relation: string
	readonly keys: AccessKeys<IndexKey>
	readonly method: WorkloadIndexMethod
	readonly role: "access"
	readonly use: AccessUse
	/**
	 * The rows of its index: every row; or, where the read states conditions of its row alone that PostgreSQL holds as
	 * the read states them and that its access binds none of (`rowCondition`, sql/bind.ts derivedEquality and
	 * predicateOf), their conjunction, the predicate of the partial index that serves it, which holds the rows they
	 * admit alone, so the read's scan reaches no row its conditions reject. PostgreSQL proves the index's predicate
	 * implied by the scan's own conditions, which state each conjunct of it as its text states it (predtest.c
	 * predicate_implied_by), and reads them through the index as no condition of the scan. A read that states none, or
	 * binds a key whole, whose own index finds its one row, asks an index of every row, a key's and a law's among them.
	 */
	readonly rows: IndexRows<RowExpression>
}

/**
 * An access request's keys in index order, split where its lookups stop binding by equality: `equality`, the keys
 * its lookups bind by equality (a lookup's, a key lookup's and a write target's every key; a seek's and a range
 * predicate's the prefix its equalities fix), in any order among themselves; then `ordered`, each key past them, read
 * in its order or matched by a prefix (a range's and a prefix search's last key, a seek's order), which an index holds
 * as itself (physical/indexes/engine.ts keyRoles). An approximate retrieval and a text search bind none by equality.
 */
export interface AccessKeys<K> {
	readonly equality: ReadonlyArray<K>
	readonly ordered: ReadonlyArray<K>
}

/** An access request's keys in index order: its equality keys, then its ordered ones (AccessKeys). */
export const keysInOrder = <K>(keys: AccessKeys<K>): ReadonlyArray<K> => [
	...keys.equality,
	...keys.ordered
]

/**
 * The rows an index of a request holds: every row of its relation (`every`), or the rows a partial index's predicate
 * admits (`partial`), the predicate as the request states it, a RowExpression or, recorded, its text.
 */
export type IndexRows<P> =
	| { readonly kind: "every" }
	| { readonly kind: "partial"; readonly predicate: P }

/** The rows of an index of every row (IndexRows). */
export const everyRow: IndexRows<never> = Object.freeze({ kind: "every" })

/** The text of an index's predicate, the empty text for an index of every row: what orders and identifies paths. */
export const rowsText = (rows: IndexRows<string>): string => {
	switch (rows.kind) {
		case "every":
			return ""
		case "partial":
			return rows.predicate
	}
}

/** An index's rows as recorded: a partial index's predicate by its text (RowExpression `text`). */
export const recordedRows = (rows: IndexRows<RowExpression>): IndexRows<string> => {
	switch (rows.kind) {
		case "every":
			return everyRow
		case "partial":
			return { kind: "partial", predicate: rows.predicate.text }
	}
}

/**
 * A function of a stored table's row alone (`rowFunction`), as an index states it: `expr`, reading the table's installed
 * columns unqualified, as CREATE INDEX states them; `text`, the expression as printed read in no schema of the
 * installation's (sql/type-schemas.ts digestedHooks), its identity, the same in every installation; and `reads`, the
 * columns it reads, in their first occurrence's order, whose objects its index stands after.
 */
export interface RowExpression {
	readonly expr: Expr
	readonly text: string
	readonly reads: readonly [IndexColumn, ...Array<IndexColumn>]
}

/**
 * Whether the node `x` of an expression over `alias` leaves it a function of `alias`'s row (`rowFunction`), one case per
 * node kind, so a kind the language gains is judged here before any expression holds it: a column, `alias`'s; a call,
 * a plain call of an IMMUTABLE function of one row (no aggregate, window or set-returning call); a value of its operands
 * alone, by an IMMUTABLE operator or cast of the types grizzle installs, a composite's attribute among them
 * (PostgreSQL's FieldSelect, a variant's tag or an arm's field), so the expression is a function of a row's columns
 * that an expression index may hold and a partial index's predicate state (CREATE INDEX refuses a function not
 * IMMUTABLE in either); an `= ANY` of a literal array (a vector's IN, lower/conservative/vector lowerVectorOp), since an
 * array sublink is no value of its operands. Every other node is none: one that reads what no row holds (a parameter,
 * a clock, a sublink, an outer value, a PL/pgSQL name, the session's user), an access tag a level's order states, and a
 * NULL test or a membership, each a condition a read's access or its filters judge as stated, never a key's value.
 */
const rowNode = (x: Expr, alias: string): boolean => {
	switch (x.kind) {
		case "column":
			return x.table === alias
		case "call":
			return !x.star && x.over === undefined && rowImmutable(x.fn)
		case "literal":
		case "cast":
		case "collate":
		case "binary":
		case "negate":
		case "and":
		case "or":
		case "not":
		case "isTrue":
		case "between":
		case "inList":
		case "equalsAny":
		case "case":
		case "simpleCase":
		case "exhaustiveCase":
		case "greatest":
		case "least":
		case "coalesce":
		case "nullif":
		case "lowerAscii":
		case "complement":
		case "rowCompare":
		case "composite":
		case "imageDiffers":
		case "subscript":
		case "attribute":
			return true
		case "isNotNull":
		case "among":
		case "access":
		case "array":
		case "clock":
		case "domainValue":
		case "excluded":
		case "exists":
		case "field":
		case "param":
		case "plSpecial":
		case "plVar":
		case "regclass":
		case "returning":
		case "rowJson":
		case "subquery":
		case "user":
			return false
	}
}

/** Every node of `e`, `e` first. */
const nodesOf = (e: Expr): ReadonlyArray<Expr> => {
	const visited: Array<Expr> = []
	visitExpr(e, {
		...inertVisitor,
		expr: (x) => {
			visited.push(x)
		}
	})
	return visited
}

/**
 * The names of the columns `e` reads, each once, in their first occurrence's order (`nodesOf`): the order a computed
 * key's columns are read in (RowExpression `reads`, sql/bind.ts computedSideOf), so the column a name of its
 * expression reads is the read at that name's place.
 */
export const readNames = (e: Expr): ReadonlyArray<string> => [
	...new Set(nodesOf(e).flatMap((x) => (x.kind === "column" ? [x.column] : [])))
]

/**
 * Whether `e` is a function of the columns of `alias` alone, read in no other way: every column it reads `alias`'s,
 * every call a plain call of an IMMUTABLE function of one row, every other node a value of its operands (`rowNode`), so
 * no parameter, clock, sublink or outer value; and it reads a column. The
 * one judgement of a function of a row, a computed key's (sql/bind.ts computedSideOf) and a partial index's predicate's
 * (`rowCondition`).
 */
export const rowFunction = (e: Expr, alias: string): boolean => {
	const visited = nodesOf(e)
	return visited.some((x) => x.kind === "column") && visited.every((x) => rowNode(x, alias))
}

/**
 * Whether `e` is a condition of the row of `alias` alone that PostgreSQL keeps among a scan's conditions as `e` states
 * it, so the predicate of a partial index states it (AccessIndexRequest `predicate`): a function of the row alone
 * (`rowFunction`) comparing by no equality, no `=`, `<>` or membership anywhere in it. PostgreSQL proves an index's
 * predicate by each condition of the scan as it holds it (indxpath.c check_index_predicates, predtest.c
 * predicate_implied_by), and holds no equality at a scan's top as stated: it holds each equality class's derived
 * equalities instead, every member's with the class's constant or parameter where it has one, its members' in their
 * order where not, and X = X as X IS NOT NULL (equivclass.c process_equivalence, generate_base_implied_equalities);
 * and a NOT of `<>`, an IN list's items and an OR's common arm reach the top as equalities (clauses.c negate_clause,
 * parse_expr.c transformAExprIn, prepqual.c find_duplicate_ors). An equality the read states is its access's to bind,
 * or its filter, as a computed key's is (`holdsEquality`), but for an equality of two of the row's columns whose class
 * holds no value and no third member, which PostgreSQL derives again as stated (sql/bind.ts derivedEquality).
 */
export const rowCondition = (e: Expr, alias: string): boolean =>
	rowFunction(e, alias) &&
	!nodesOf(e).some(
		(x) =>
			(x.kind === "binary" && (x.op === "=" || x.op === "<>")) ||
			x.kind === "inList" ||
			x.kind === "equalsAny"
	)

/**
 * A column an index or statistics object of a relation names, by its arm: a field by its name, or a law column a law
 * adds to a stored relation by its identifier. The arm says which, so no name is looked up as either.
 */
export type IndexColumn =
	| { readonly kind: "field"; readonly field: string }
	| { readonly kind: "law"; readonly column: ColumnIdent }

/**
 * What an index key holds: a column by its arm, a field or a law column; or a text field's suffix key,
 * `chr(1) || reverse(column)` (sql/suffix.ts suffixKeyOf), which a law's probe seeks a suffix it holds fixed through as a
 * range of the key (sql/bind.ts), every judged read of a stored text stating the range in
 * place of its suffix test (sql/suffix.ts seekingSuffixes), a key past its request's equalities that only an index holding the same field's
 * suffix key serves. No key holds a column by an image: an index holds a column as itself or not at all (docs/limits.md "Keys
 * and indexes").
 *
 * The suffix key's coordinates are code points: its range is code point order, which comparing two texts collated
 * pg_catalog.pg_c_utf8 is, the one collation grizzle stores a text in (sql/ast.ts Collation), which PostgreSQL defines
 * for the UTF8 encoding alone, so an installation stands only in a UTF8 database; PostgreSQL's reverse() reverses by
 * code points, a multibyte character kept whole; and the leading U+0001 is a sentinel under which every suffix has a
 * least text above its keys, the key's last code point not U+10FFFF raised by one, U+D7FF to U+E000 past the
 * surrogates, which no text holds. The engine drafts a B-tree on a suffix key only where a judged read's plan ranges one
 * (physical/ddl/rules.ts routineRequests), never a workload's, whose statements state no suffix range.
 */
export type KeyTerm =
	| IndexColumn
	| { readonly kind: "suffix"; readonly of: IndexColumn }
	| ComputedKey

/**
 * A computed key: a function of a stored table's columns alone, IMMUTABLE, which a read equates with a value its level
 * drives or fixes (sql/bind.ts withComputedKeys), so the index that serves the read holds the function's value, an
 * expression index over `expr` (RowExpression). Its `text` is the key's identity (`keyTermText`), which names its index
 * (core/identity.ts accessIndex), so one key names one index in every installation, a cast to its own schema's domain as
 * well. Its datum is the type its expression states
 * (`computedKeyType`), a cast to a domain of its table's by the domain's base: where that type is fixed-width, a B-tree
 * entry holds it and a B-tree of the expression, or over it beside other keys, serves its read; where no bound sizes it,
 * no B-tree entry is proved to hold it, so a lookup binding it alone reads a hash index on it, and one beside other
 * equalities a B-tree over them, the computed key a filter beside it (physical/indexes/coverage.ts coveredOf), and a
 * read binds one such key at most (`boundComputedKeys`). The binder asks no computed key no index holds
 * (`holdsEquality`), of a type no hash class serves that no bound sizes, a set's bit string, money's arithmetic or a
 * search document (`unhashedValue`), so every one coverage reads alone has a hash index PostgreSQL creates.
 */
export interface ComputedKey extends RowExpression {
	readonly kind: "computed"
}

/** The fixed-width builtin types a computed key's value is of where its expression states one (`computedKeyType`), by
 * their PostgreSQL names: each a datum a bound sizes (schema/representability.ts pgDatumBound). */
export type ComputedKeyType =
	| "int2"
	| "int4"
	| "int8"
	| "float4"
	| "float8"
	| "bool"
	| "date"
	| "money"

/** The fixed-width scalar types a cast or a literal states, by their SQL names (`computedKeyType`). */
const fixedTypes: Readonly<Partial<Record<string, ComputedKeyType>>> = {
	smallint: "int2",
	integer: "int4",
	bigint: "int8",
	real: "float4",
	"double precision": "float8",
	boolean: "bool",
	date: "date",
	money: "money"
}

/**
 * The type of each builtin function's value a bound sizes (PostgreSQL 19's pg_proc): one fixed-width type whatever its
 * arguments', or an endpoint of the range it reads (`endpoint`), `lower` and `upper`, its range's subtype, which the
 * type of the column it reads states (KeyTyping `endpoint`), never the function's name: of a text the two are its case
 * folded, a text no bound sizes.
 */
const callResults: Readonly<Partial<Record<BuiltinFunctionName, ComputedKeyType | "endpoint">>> = {
	width_bucket: "int4",
	char_length: "int4",
	octet_length: "int4",
	regexp_count: "int4",
	strpos: "int4",
	ascii: "int4",
	cardinality: "int4",
	array_position: "int4",
	num_nulls: "int4",
	get_byte: "int4",
	scale: "int4",
	min_scale: "int4",
	starts_with: "bool",
	is_normalized: "bool",
	isempty: "bool",
	lower_inc: "bool",
	upper_inc: "bool",
	lower_inf: "bool",
	upper_inf: "bool",
	isfinite: "bool",
	lower: "endpoint",
	upper: "endpoint"
}

/** The range types grizzle stores a range as (ir/physical.ts baseTypeRef), each by its subtype, its endpoints' type. */
const rangeSubtypes: Readonly<Partial<Record<string, ComputedKeyType>>> = {
	int4range: "int4",
	int8range: "int8",
	daterange: "date"
}

/**
 * The subtype of the range type `type` is, its endpoints' fixed-width type (`rangeSubtypes`); none for any other type,
 * an array of ranges among them, or none. The one judgement of a range column's endpoints, the binder's (sql/bind.ts
 * keyTyping, by a column's base) and coverage's (physical/indexes/engine.ts coveredRelationOf, by a field's).
 */
export const rangeSubtype = (type: TypeRef | undefined): ComputedKeyType | undefined =>
	type?.kind === "builtin" && !type.array ? rangeSubtypes[type.name] : undefined

/** The operators whose value is a boolean, whatever their operands' types. */
const predicates: ReadonlySet<BinaryOperator> = new Set<BinaryOperator>([
	"=",
	"<>",
	"<",
	"<=",
	">",
	">=",
	"~",
	"&&",
	"@>",
	"<@",
	"&<",
	"&>",
	"-|-"
])

/** The arithmetic operators whose value is of its operands' type where both are one integer or float type. */
const arithmetic: ReadonlySet<BinaryOperator> = new Set<BinaryOperator>(["+", "-", "*", "/", "%"])

/** The families of the integer and float types, each its arithmetic's value's (`arithmetic`). */
const numericFamilies: ReadonlySet<string> = new Set(["int2", "int4", "int8", "float4", "float8"])

/**
 * An attribute of a variant's composite as an index key reading it, `(said).<attribute>`, is typed (ir/physical.ts variantAttributesOf):
 * its name, the base type the composite holds it at (ir/physical.ts variantAttributeType), by which a hash class serves it or none
 * (`unhashedValue`), and whether a bound sizes it, `sized` its datum where one B-tree entry holds it alone.
 */
export type VariantAttributeKey = {
	readonly attribute: string
	readonly base: TypeRef
} & ({ readonly kind: "sized"; readonly datum: DatumBound } | { readonly kind: "unsized" })

/**
 * How a reader of computed keys reads a fixed-width type (`computedKeyType`), as `T`: a builtin one's, by its
 * PostgreSQL name; a named type's, none where the reader holds no fixed-width base of it, so no bound sizes its value;
 * the endpoints' of the range column of a name, by its subtype (`rangeSubtype`), none for a column of no range; an
 * attribute's of the variant column of a name, by the attribute's name, as the field it holds is declared
 * (ir/physical.ts variantAttributesOf), none for one no B-tree entry holds alone (`VariantAttributeKey` `unsized`), each column's apart, since two
 * variants name their attributes alike by arm code and field name; and the family of either, by which an
 * arithmetic's operands are of one type. Coverage reads each as its datum (physical/indexes/coverage.ts keyDatum, a
 * named type's by IndexedTable `types`, an endpoint's by its `endpoints`, an attribute's by its `attributes`), the
 * binder as its family (sql/bind.ts withComputedKeys, by BindTable `namedFamilies` and `attributes` and
 * BindColumn `types`), each named type of fixed-width base, each range and each variant the table's fields are
 * declared by alike, so the two judge every computed key alike.
 */
export interface KeyTyping<T> {
	readonly builtin: (type: ComputedKeyType) => T
	readonly named: (name: string) => T | undefined
	readonly endpoint: (column: string) => T | undefined
	readonly attribute: (column: string, attribute: string) => T | undefined
	readonly family: (type: T) => string
}

/** A fixed-width builtin type `type` names, as `typing` reads it; none where it names none. */
const fixedOf = <T>(type: ComputedKeyType | undefined, typing: KeyTyping<T>): T | undefined =>
	type === undefined ? undefined : typing.builtin(type)

/**
 * The fixed-width type of a computed key's value, by what its expression states (ComputedKey `expr`), as `typing` reads
 * it: a cast to a fixed-width scalar or a literal of one (`fixedTypes`), or to a named type by `typing`'s, a domain's
 * its base's, a builtin function's by its result (`callResults`), one fixed-width type or an endpoint of the range
 * column it reads, its range's subtype, a predicate's boolean, an arithmetic of two operands of one integer or float
 * type that type, a negation its operand's; none for any other value, which no bound sizes (a text's, a numeric's, an
 * endpoint of a range no column holds), so no B-tree entry holds it. The one judgement of a computed key's width, the binder's (sql/bind.ts withComputedKeys, through
 * `boundComputedKeys`) and coverage's (physical/indexes/coverage.ts keyDatum).
 */
export const computedKeyType = <T>(e: Expr, typing: KeyTyping<T>): T | undefined => {
	switch (e.kind) {
		case "cast":
		case "composite":
		case "literal":
			return e.type.array
				? undefined
				: e.type.kind === "named"
					? typing.named(e.type.name)
					: fixedOf(fixedTypes[e.type.name], typing)
		case "and":
		case "or":
		case "not":
		case "isNotNull":
		case "isTrue":
		case "between":
		case "inList":
		case "equalsAny":
		case "among":
		case "rowCompare":
			return typing.builtin("bool")
		case "binary": {
			if (predicates.has(e.op)) {
				return typing.builtin("bool")
			}
			if (!arithmetic.has(e.op)) {
				return undefined
			}
			const left = computedKeyType(e.left, typing)
			const right = computedKeyType(e.right, typing)
			return left !== undefined &&
				right !== undefined &&
				typing.family(left) === typing.family(right) &&
				numericFamilies.has(typing.family(left))
				? left
				: undefined
		}
		case "negate":
			return computedKeyType(e.expr, typing)
		case "attribute":
			return e.record.kind === "column" ? typing.attribute(e.record.column, e.attribute) : undefined
		case "call": {
			const result = e.fn.kind === "builtin" ? callResults[e.fn.name] : undefined
			const [range] = e.args
			return result === "endpoint"
				? range?.kind === "column"
					? typing.endpoint(range.column)
					: undefined
				: fixedOf(result, typing)
		}
		case "access":
		case "array":
		case "case":
		case "simpleCase":
		case "exhaustiveCase":
		case "clock":
		case "coalesce":
		case "collate":
		case "column":
		case "complement":
		case "domainValue":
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
		case "rowJson":
		case "subquery":
		case "subscript":
		case "user":
			return undefined
	}
}

/**
 * The computed keys a read binds of those its conjuncts and the arms of its ORs compare (`keys`), the rest of them each
 * a filter beside its access (sql/bind.ts withComputedKeys): every one whose value a bound sizes (`computedKeyType`, as
 * `typing` reads it), which a B-tree entry holds, and of those whose value no bound sizes one, the least by its text
 * (`keyTermText`, the key's identity) of the first of `tiers`, in their precedence, that holds one (sql/bind.ts
 * withComputedKeys: its conjuncts' bound before its scan, its other conjuncts', then its arms' alike), whose equality alone a hash index on it
 * serves and which a B-tree over other equalities leaves a filter (physical/indexes/coverage.ts coveredOf). Two such
 * keys no index holds together, a B-tree's entry neither and a hash index one key alone, so the read binds the first in
 * the canonical order of their texts, whatever order its conjuncts state them in: one program asks one index in every
 * compile (docs/limits.md "Keys and indexes"). A read reads its arms only where its conjuncts' access is whole
 * (sql/bind.ts Binder `#armed`), so its conjuncts' key comes first: an arm's in its place would leave the conjuncts'
 * lookup a filter and the read whole beside it.
 */
export const boundComputedKeys = <K extends ComputedKey, T>(
	tiers: ReadonlyArray<ReadonlyArray<K>>,
	typing: KeyTyping<T>
): ReadonlyArray<K> => {
	const sized = (k: K): boolean => computedKeyType(k.expr, typing) !== undefined
	const [least] = tiers.flatMap((of) =>
		of.filter((k) => !sized(k)).toSorted((a, b) => compareStrings(a.text, b.text))
	)
	return tiers.flat().filter((k) => sized(k) || k.text === least?.text)
}

/**
 * The texts of no byte bound a lookup binds by equality that leave it no index (docs/limits.md "Keys and indexes"):
 * each of `equalities` of no byte bound (`unbounded`) whose digest none of them binds (`digested`), where the others
 * bind no key of its relation (`keyed`); none where every such text's digest is bound, so the lookup seeks the digest
 * and rechecks the text, or the others bind a key, so it reads one row and filters the text. The one rule the index
 * engine refuses a request by (physical/indexes/engine.ts refusedUndigested) and the binder reads an OR's arms by
 * (sql/bind.ts Binder `#armed`), its lookups the arms' own.
 */
export const undigestedTexts = <K>(
	equalities: ReadonlyArray<K>,
	of: {
		readonly unbounded: (k: K) => boolean
		readonly digested: (k: K) => boolean
		readonly keyed: (others: ReadonlyArray<K>) => boolean
	}
): ReadonlyArray<K> => {
	const unbounded = equalities.filter(of.unbounded)
	const undigested = unbounded.filter((k) => !of.digested(k))
	return undigested.length === 0 || of.keyed(equalities.filter((e) => !unbounded.includes(e)))
		? []
		: undigested
}

/**
 * Whether an index can hold the value an equality binds, a stored column's or a computed key's: where a B-tree entry
 * holds the value alone (`entry`), or where a hash class serves its type (`hashed`, `unhashedType`), a hash index on it
 * holding its 4-byte hash code. An equality of a value neither holds binds nothing, a stored column's and a computed
 * one's alike: it is a filter beside the read's other bindings, or of the read whole, never a key, which no index
 * PostgreSQL creates could hold (docs/limits.md "Keys and indexes"). The one rule of what an equality binds, the
 * catalog's of each stored column (physical/access/catalog.ts columnOf: a set's bit string, which a key counts at the
 * most codes a roster numbers, and a vector past one entry, bind nothing) and the binder's of each computed key
 * (sql/bind.ts withComputedKeys: a set's union, money's arithmetic, a bit string and a search document, which no bound
 * sizes, bind nothing).
 */
export const holdsEquality = (value: {
	readonly entry: boolean
	readonly hashed: boolean
}): boolean => value.entry || value.hashed

/**
 * The builtin types no hash class serves, PostgreSQL 19.0's pg_opclass of no hash entry for them: a bit string's, fixed
 * or varying, a set's among them; money; a search document; and pg_dependencies, which no class serves. CREATE INDEX
 * refuses a hash index over one of them (42704: no default operator class for access method hash), so an equality of
 * one binds only where a B-tree entry holds it (`holdsEquality`). An array is judged by its element's, as hash_array
 * hashes each element by its element's class.
 */
const unhashedTypes: ReadonlySet<string> = new Set([
	"bit",
	"bit varying",
	"money",
	"tsvector",
	"pg_dependencies"
])

/**
 * Whether no hash class serves a value of `type` (`unhashedTypes`): a builtin's by its name, a named type's by the type
 * the installation holds it as (`namedBase`, sql/bind.ts ReadCatalog), the vector extension's vector one, which pgvector
 * serves by no hash class; a named type the installation holds no base of is judged hashed, as every key was.
 */
export const unhashedType = (
	type: TypeRef,
	namedBase: (type: TypeName) => TypeRef | undefined
): boolean => {
	if (type.kind === "builtin") {
		return unhashedTypes.has(type.name)
	}
	const base = namedBase(type)
	return base !== undefined && (base.kind === "named" || unhashedType(base, namedBase))
}

/** The operators whose value is a bit string's or money's where either operand is: a bit string's `&` and `|`, money's
 * sum, difference and product, and a concatenation (`unhashedValue`). */
const eitherOperand: ReadonlySet<BinaryOperator> = new Set<BinaryOperator>([
	"&",
	"|",
	"+",
	"-",
	"*",
	"||"
])

/** The operators whose value is their left operand's type: a bit string's shifts (`unhashedValue`). */
const leftOperand: ReadonlySet<BinaryOperator> = new Set<BinaryOperator>(["<<", ">>"])

/**
 * Whether no hash class serves the value of `e`, a computed key's expression over its table's columns, unqualified
 * (ComputedKey `expr`), by the type each node's value takes (`unhashedType`): a literal's, a cast's, a parameter's and
 * a clock's type; a column's base, by `bases` (sql/bind.ts ColumnPgTypes), none for a column of no types; a variant
 * column's attribute's, by the base its composite holds it at (`VariantAttributeKey`), none for an
 * attribute of no column; a collation's, a negation's, a complement's, a NULLIF's and an access tag's operand's; a subscript's array's, an array
 * judged by its element; a bit string's and money's arithmetic's (`eitherOperand`, `leftOperand`, a quotient of money by
 * a number), money divided by money a double; a CASE's, a COALESCE's, a GREATEST's and a LEAST's of any of its values;
 * substring's and set_bit's of the string they read. Every other value is judged hashed: a predicate's boolean, a
 * builtin function's of any other, a function of the installation's, as every key was.
 */
export const unhashedValue = (
	e: Expr,
	bases: {
		readonly column: (column: string) => TypeRef | undefined
		readonly attribute: (column: string, attribute: string) => TypeRef | undefined
	},
	namedBase: (type: TypeName) => TypeRef | undefined
): boolean => {
	const of = (x: Expr): boolean => unhashedValue(x, bases, namedBase)
	switch (e.kind) {
		case "literal":
		case "cast":
		case "composite":
		case "param":
		case "clock":
			return unhashedType(e.type, namedBase)
		case "column": {
			const base = bases.column(e.column)
			return base !== undefined && unhashedType(base, namedBase)
		}
		case "attribute": {
			const base =
				e.record.kind === "column" ? bases.attribute(e.record.column, e.attribute) : undefined
			return base !== undefined && unhashedType(base, namedBase)
		}
		case "collate":
		case "negate":
		case "complement":
		case "nullif":
		case "access":
			return of(e.expr)
		case "subscript":
			return of(e.array)
		case "binary":
			return eitherOperand.has(e.op)
				? of(e.left) || of(e.right)
				: leftOperand.has(e.op)
					? of(e.left)
					: e.op === "/" && of(e.left) && !of(e.right)
		case "case":
		case "simpleCase":
			return e.whens.some((w) => of(w.result)) || of(e.else)
		case "exhaustiveCase":
			return e.whens.some((w) => of(w.result))
		case "coalesce":
		case "greatest":
		case "least":
			return e.args.some(of)
		case "call": {
			const [first] = e.args
			return (
				e.fn.kind === "builtin" &&
				(e.fn.name === "substring" || e.fn.name === "set_bit") &&
				first !== undefined &&
				of(first)
			)
		}
		case "and":
		case "or":
		case "not":
		case "isNotNull":
		case "isTrue":
		case "between":
		case "inList":
		case "equalsAny":
		case "among":
		case "exists":
		case "subquery":
		case "array":
		case "rowCompare":
		case "imageDiffers":
		case "rowJson":
		case "lowerAscii":
		case "domainValue":
		case "excluded":
		case "returning":
		case "field":
		case "plSpecial":
		case "plVar":
		case "regclass":
		case "user":
			return false
	}
}

/** A key of an index, or one a request asks an index for: what it holds (KeyTerm), its direction and its operator class. */
export interface IndexKey {
	readonly column: KeyTerm
	readonly dir: Direction
	readonly opclass: IndexOpclass
}

/**
 * A key's text as the plan orders, labels and names its indexes by: a field's name, a law column's identifier, a
 * suffix key's `suffix(<column>)`, or a computed key's printed expression, parenthesized. A law column's identifier
 * starts with `__`, and no declared name holds a parenthesis, so the texts of a relation's keys are distinct.
 */
export const keyTermText = (c: KeyTerm): string => {
	switch (c.kind) {
		case "field":
			return c.field
		case "law":
			return c.column
		case "suffix":
			return `suffix(${keyTermText(c.of)})`
		case "computed":
			return `(${c.text})`
	}
}

/**
 * Whether equalities binding the columns `bound` admits bind every column of one of `keys`, which finds one row: the
 * one judgement of a key held whole, a stored read's (sql/bind.ts) and the index engine's (physical/indexes/engine.ts).
 * A key of no column holds nothing a read binds.
 */
export const holdsKeyOf = <C>(
	keys: ReadonlyArray<ReadonlyArray<C>>,
	bound: (column: C) => boolean
): boolean => keys.some((k) => k.length > 0 && k.every(bound))

/** Whether a call of `fn` is of its one row and IMMUTABLE: a qualified function so declared, or such a builtin. */
const rowImmutable = (fn: FunctionRef): boolean => {
	switch (fn.kind) {
		case "qualified":
			return fn.volatility === "IMMUTABLE"
		case "builtin":
			return (
				builtinFunctions[fn.name].reach === "row" &&
				builtinFunctions[fn.name].volatility === "IMMUTABLE"
			)
		case "arrayAgg":
			return false
	}
}
