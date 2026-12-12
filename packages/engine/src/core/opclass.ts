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

/**
 * pg_trgm's GIN operator class, the class of a GIN key on a text column: PostgreSQL 19 has no default GIN class for
 * text, so a GIN index on a text column is a trigram index and no other, and its class is derived from the key's
 * method and type (`ginTextOpclass`), never recorded. It serves `~` and `~*` (strategies 5 and 6 of gin_trgm_ops,
 * contrib/pg_trgm/pg_trgm--1.3.sql): at execution gin_extract_query_trgm compiles the bound pattern and reads the
 * trigrams every match must hold (trgm_regexp.c createTrgmNFA), a superset of the matches its heap recheck makes exact.
 */
export const trigramOpclass = "gin_trgm_ops"

/** The pg_trgm extension a trigram index requires: its name, and the version its control file defaults to
 * (contrib/pg_trgm/pg_trgm.control `default_version`, `trusted = true`, so the installation's owner creates it). */
export const trigramExtension = { name: "pg_trgm", version: "1.6" } as const

/**
 * The storage parameters a key of `opclass` creates its index with (CREATE INDEX ... WITH): a trigram key's
 * `fastupdate = off`, so each write puts its trigrams into the entry tree, O(t log E) for t trigrams of the row, and no
 * scan reads a pending list linearly (ginget.c scanPendingInsert), which would make a read's cost grow with the writes
 * since the last cleanup rather than with its candidates; every other key's none, PostgreSQL's defaults.
 */
export const indexStorage = (
	opclass: { readonly name: string } | "default"
): ReadonlyArray<string> =>
	opclass !== "default" && opclass.name === trigramOpclass ? ["fastupdate = off"] : []

/** Whether two keys' operator classes are one class. */
export const sameIndexOpclass = (a: IndexOpclass, b: IndexOpclass): boolean =>
	a.kind === "default" ? b.kind === "default" : b.kind === "vectorCosine" && a.schema === b.schema

/** A class as DDL and a snapshot spell it: none for the default, the schema-qualified class otherwise. */
export const indexOpclassText = (c: IndexOpclass): string | undefined =>
	c.kind === "default" ? undefined : `${c.schema}.${vectorCosineOpclass}`

/** The operand of a binary operator that an index's column is: its first, or its second. */
export type IndexedOperand = "first" | "second"

/**
 * Each range operator by the operands of it a GiST range_ops index serves the range as: its first, every range operator
 * being a range_ops strategy of its first operand (pg_amop); and its second where it has a commutator, as
 * match_opclause_to_indexcol (PostgreSQL 19's indxpath.c) commutes a clause whose index column is on its right, by
 * oprcom alone. Each has its commutator as PostgreSQL 19 records it (pg_operator.oprcom): `&&`, `-|-` and `=` their own,
 * `@>` and `<@` each other's, `<<` and `>>` each other's, and `&<` and `&>` none (oprcom = 0), no operator holding for
 * their converses (allen/atoms.ts states each one's relations).
 */
const rangeOperands: ReadonlyMap<string, { readonly [I in IndexedOperand]: boolean }> = new Map(
	(
		[
			["&&", true],
			["@>", true],
			["<@", true],
			["<<", true],
			[">>", true],
			["&<", false],
			["&>", false],
			["-|-", true],
			["=", true]
		] as const
	).map(([op, commutes]) => [op, { first: true, second: commutes }])
)

/**
 * Whether a GiST range_ops index on a range serves the operator `op` with the range its operand `indexed`: exactly when
 * the operator serves the range as that operand (`rangeOperands`), never `&<` or `&>` of a range second, nor an
 * operator no range_ops strategy spells. The one judgement of which operand of a range operator an index serves: the
 * Allen table's indexable atoms' (allen/atoms.ts `atomIndexable`) and the binder's Allen access (sql/bind.ts
 * servedOperand).
 */
export const rangeOpsServes = (op: string, indexed: IndexedOperand): boolean =>
	rangeOperands.get(op)?.[indexed] === true

/**
 * Whether `op` is a range operator (`rangeOperands`), whichever operand of it the range is: an Allen atom's operator
 * (allen/atoms.ts), which tests a GiST descent's candidates where no index serves it, as `B &< A` tests A's (sql/bind.ts
 * OneAccess `rechecks`).
 */
export const isRangeOperator = (op: string): boolean => rangeOperands.has(op)
