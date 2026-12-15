/**
 * The physical names PostgreSQL holds a law by, written from compiler/ir/src/Grizzle/Name.idr's `spell` by
 * compiler/ir/test grizzle-ir-names-gen: no hand-written copy. A TypeScript derivation of a law's name budgets
 * every physical name the law yields here (scripts/codemod/law-names.ts).
 */

/** PostgreSQL's longest name in bytes (Grizzle.PgAxiom pgMaxIdentifierBytes, NAMEDATALEN - 1). */
export const NAME_BYTES = 63

<<<<<<< 3c833d2785247e2b3fe37ca4f56f7909e06afdae
/** A table's primary key (and its index), in its schema's namespace (Name's Derived PrimaryKeyName). */
export const primaryKeyName = (table: string): string => `${table}__pkey`

=======
>>>>>>> 6a1872c439db40d4d69d49819ff2bd9f8956e998
/**
 * A table's UNIQUE beside its primary key, by the declaration it first stands for (a declared key, else an inclusion
 * referencing it), in its schema's namespace (Name's Derived UniqueName).
 */
<<<<<<< 3c833d2785247e2b3fe37ca4f56f7909e06afdae
export const uniqueName = (table: string, declaration: string): string =>
	`${table}__${declaration}__key`

/** A declared constraint (a foreign key, a tuple CHECK) in its table's namespace, by its name alone (Name's DeclaredConstraint). */
export const declaredName = (declaration: string): string => declaration

/** A domain's CHECK, by its type's tag, in the domain's namespace (Name's DomainCheck). */
export const domainCheckName = (tag: string): string => `${tag}__check`
=======
export const uniqueName = (table: string, declaration: string): string => `${table}__${declaration}__key`

/** A declared constraint (a foreign key, a tuple CHECK) in its table's namespace, by its name alone (Name's DeclaredConstraint). */
export const declaredName = (declaration: string): string => `${declaration}`
>>>>>>> 6a1872c439db40d4d69d49819ff2bd9f8956e998
