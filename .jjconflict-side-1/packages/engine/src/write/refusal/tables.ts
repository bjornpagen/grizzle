/**
 * The installation as the refusal pass reads it (write/refusal/overlay.ts): each ordinary relation's table, its every
 * column in table order with its base type and how it is generated, the column a write states first; each view a
 * statement reads a table through, as the query its installation creates it from; and each named type a statement casts
 * to, by the base type its values are held as, so a cast in the pass checks no domain.
 *
 * The pass computes the rows a refused write would have added and removed, laws unenforced, so it holds a value no
 * domain admits as the base value it is: a domain is the law it checks, which the pass judges apart (CANON-REFUSAL), never
 * a cast that raises halfway through the state it computes. A table's generated columns are computed by the pass from
 * the same generations the installation creates them by (physical/ddl/expr.ts fieldGeneration and
 * lawColumnGeneration); program/refusal/catalog.ts reads it off an installation, since a SELECT computes no STORED generated column.
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { Inserts } from "#compiler/ir/law.ts"
import type { ColumnGeneration, NameKey, ObjectName, Select } from "#compiler/sql/ast.ts"

/** A column of a table as the pass computes it: its installed name, its base type, and how PostgreSQL generates it. */
export interface PassColumn {
	readonly name: string
	readonly type: TypeRef
	readonly generation: ColumnGeneration
}

/**
 * A table a write's statements write, as the pass reads it: its installed name, its columns in table order, its primary
 * key's columns, and what an insertion meets at that key (ir/law.ts Inserts): an exact repeat, which changes nothing,
 * or, of a raced relation, any row, which the insertion leaves as it is.
 */
export interface PassTable {
	readonly name: ObjectName
	readonly columns: NonEmptyReadonlyArray<PassColumn>
	readonly primary: NonEmptyReadonlyArray<string>
	readonly inserts: Inserts
}

/** The installation as the pass reads it (see the header). */
export interface PassCatalog {
	readonly table: (key: NameKey) => PassTable | undefined
	/** A view's query, as its installation creates it, reading its tables by their installed names. */
	readonly view: (key: NameKey) => Select | undefined
	/** A type with every domain it names read as the base its values are held as; any other type as it is. */
	readonly base: (type: TypeRef) => TypeRef
}
