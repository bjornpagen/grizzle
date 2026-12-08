/**
 * An index key's operator class, which every stage that states an index key reads by value: the binder that classifies a
 * read (sql/bind.ts), the access requests and law requests (sql/requests.ts, ir/law.ts) and the index engine; and which
 * operand of a range operator GiST's range_ops serves, which the binder and the Allen table (allen/atoms.ts) read. It
 * reads nothing of any of them.
 */

/**
 * The operator class of an index key: its column type's default, or the one class beyond it the compiler asks for,
 * pgvector's cosine class in the schema the vector extension is installed in. A key names no class by free text, so a
 * default class stated by name is no state a request can hold.
 */
export type IndexOpclass =
	| { readonly kind: "default" }
	| { readonly kind: "vectorCosine"; readonly schema: string }

export const defaultOpclass: IndexOpclass = Object.freeze({ kind: "default" })

/** pgvector's cosine operator class, whose ordering operator is `<=>` (check/approximate/policy.ts hnswPolicy). */
export const vectorCosineOpclass = "vector_cosine_ops"

/** Whether two keys' operator classes are one class. */
export const sameIndexOpclass = (a: IndexOpclass, b: IndexOpclass): boolean =>
	a.kind === "default" ? b.kind === "default" : b.kind === "vectorCosine" && a.schema === b.schema

/** A class as DDL and a snapshot spell it: none for the default, the schema-qualified class otherwise. */
export const indexOpclassText = (c: IndexOpclass): string | undefined =>
	c.kind === "default" ? undefined : `${c.schema}.${vectorCosineOpclass}`

/** The operand of a binary operator that an index's column is: its first, or its second. */
export type IndexedOperand = "first" | "second"

/**
 * Each range operator by the operator spelling it with its operands swapped, its commutator as PostgreSQL 19 records it
 * (pg_operator.oprcom): `&&`, `-|-` and `=` their own, `@>` and `<@` each other's, `<<` and `>>` each other's, `&<` and
 * `&>` none (oprcom = 0), no operator holding for their converses (allen/atoms.ts states each one's relations).
 */
const rangeCommutators: ReadonlyArray<readonly [string, string | undefined]> = [
	["&&", "&&"],
	["@>", "<@"],
	["<@", "@>"],
	["<<", ">>"],
	[">>", "<<"],
	["&<", undefined],
	["&>", undefined],
	["-|-", "-|-"],
	["=", "="]
]

/**
 * Each range operator's spelling with an index's range its first operand, by the operand of it the range is: itself
 * where the range is its first, every range operator a range_ops strategy of its first operand (pg_amop); its commutator
 * where the range is its second, as match_opclause_to_indexcol (PostgreSQL 19's indxpath.c) commutes a clause whose
 * index column is on its right, by oprcom alone.
 */
const rangeSpellings: ReadonlyMap<string, { readonly [I in IndexedOperand]: string | undefined }> =
	new Map(rangeCommutators.map(([op, commutator]) => [op, { first: op, second: commutator }]))

/**
 * Whether a GiST range_ops index on a range serves the operator `op` with the range its operand `indexed`: exactly when
 * the operator has a spelling with the range first (`rangeSpellings`), never `&<` or `&>` of a range second, nor an
 * operator no range_ops strategy spells. The one judgement of which operand of a range operator an index serves: the
 * Allen table's indexable atoms' (allen/atoms.ts `atomIndexable`) and the binder's Allen access (sql/bind.ts
 * servedOperand).
 */
export const rangeOpsServes = (op: string, indexed: IndexedOperand): boolean =>
	rangeSpellings.get(op)?.[indexed] !== undefined

/**
 * Whether `op` is a range operator (`rangeSpellings`), whichever operand of it the range is: an Allen atom's operator
 * (allen/atoms.ts), which tests a GiST descent's candidates where no index serves it, as `B &< A` tests A's (sql/bind.ts
 * OneAccess `rechecks`).
 */
export const isRangeOperator = (op: string): boolean => rangeSpellings.has(op)
