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
 * - span predicate: A span predicate: one GiST index per span field, scalar prefix through btree_gist.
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
 * What a key of an access request holds: a field, by its name; a law column a law adds to its relation, by its
 * identifier, the arm saying which, as an index names it (physical/ddl/context.ts IndexColumn); or the suffix key of a
 * text field (sql/suffix.ts suffixKeyOf), which a judged read's suffix test reads as a range where its suffix is fixed
 * beside the row (physical/indexes/coverage.ts KeyTerm `suffix`).
 */
export type AccessKeyTerm = string | { readonly law: ColumnIdent } | { readonly suffix: string }

/**
 * An index the workload's programs and the installation's routines ask for, by the access they make: each key a field
 * or a text field's suffix key (AccessKeyTerm), and its operator class. A program's access reads every row of its
 * relation, so its request names none. Which programs make it, the snapshot's workload access records, so a program
 * edit that moves no index changes no request. A key carries no collation: every collatable key is
 * pg_catalog.pg_c_utf8, the closed constant of the SQL AST, so the request carries no option for it.
 */
export interface AccessIndexRequest {
	readonly relation: string
	readonly keys: ReadonlyArray<{
		readonly expr: AccessKeyTerm
		readonly dir: Direction
		readonly opclass: IndexOpclass
	}>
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
