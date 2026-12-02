/**
 * What a read asks of an index: the access request a bound read makes (sql/bind.ts, its plan's scan, sql/plan.ts), its
 * use, its keys and their terms, and the columns a request's key names. The binding states every one, so they stand in
 * its zone, below the IR's index requests (ir/products.ts IndexRequest, the law requests beside them), the index engine
 * that serves them (physical/indexes/engine.ts) and the printer's statements that carry a plan (sql/ast.ts).
 */
import type { IndexMethod } from "#compiler/core/identity.ts"
import type { ColumnIdent } from "#compiler/core/ids.ts"
import type { IndexOpclass } from "#compiler/core/opclass.ts"
import type { Direction } from "#compiler/core/order.ts"
import type { Expr } from "#compiler/sql/ast.ts"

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
 * - network containment: A stored inet's or cidr's `<<=`, `<<` or `&&` against a value the probe knows: GiST under
 *   inet's default class, inet_ops.
 * - write target: The key a ChangeSet's statement matches written facts on: exact deletion, put occupants, the
 *   insert arbiter.
 * - row equality: An equality of every key at once, as one row, `ROW(<keys>)::<its type> = ROW(<values>)::<its type>`,
 *   its keys in the index's key order, the relation's heading's: a stored table's lookup by several bytes columns of no
 *   byte bound, which no B-tree entry holds, read through a hash index over their row's composite type.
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
	"network containment",
	"write target",
	"row equality"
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
	readonly keys: ReadonlyArray<IndexKey>
	readonly method: WorkloadIndexMethod
	/** How many of its keys, from the first, its lookups bind by equality (AccessPath `fixed`). */
	readonly fixed: number
	readonly role: "access"
	readonly use: AccessUse
}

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
 * expression index over `expr`, which reads the table's installed columns unqualified, as CREATE INDEX states them.
 * `text` is the expression as printed read in no schema of the installation's (sql/type-schemas.ts digestedHooks), the
 * key's identity (`keyTermText`), which names its index (core/identity.ts accessIndex), so one key names one index in
 * every installation, a cast to its own schema's domain as well; and `reads` the columns it reads, in their first
 * occurrence's order, whose objects the index stands after. Its datum is the type its expression states
 * (physical/indexes/coverage.ts computedDatum), a cast to a domain of its table's by the domain's base: where that type
 * is fixed-width, a B-tree entry holds it and a B-tree of the expression, or over it beside other keys, serves its read;
 * where no bound sizes it, a lookup binding it alone reads a hash index on it, and one beside other equalities a B-tree
 * over them, the computed key a filter beside it (coverage.ts coveredOf). The binder asks no computed key of a type no
 * hash class serves, a set's bit string, money or a search document (sql/bind.ts unhashedValue), none of which a bound
 * sizes, so every one coverage reads alone has a hash index PostgreSQL creates.
 */
export interface ComputedKey {
	readonly kind: "computed"
	readonly expr: Expr
	readonly text: string
	readonly reads: readonly [IndexColumn, ...Array<IndexColumn>]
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
