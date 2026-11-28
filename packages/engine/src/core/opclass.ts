/**
 * An index key's operator class, which every stage that states an index key reads by value: the binder that classifies a
 * read (sql/bind.ts), the access requests and law requests (sql/requests.ts, ir/law.ts) and the index engine. It reads
 * nothing of any of them.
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
