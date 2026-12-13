/**
 * The logical name of a column: a declared field's, a query's heading column's, a variable's, a key's and an order's
 * column's. A brand over the name's text, so a column's name never stands where a relation's name, a SQL alias, a
 * parameter's name or a digest is expected, nor one of them where a column's name is.
 *
 * A FieldName is minted only here, at the boundary where a name first becomes a column's: a declared field's name as
 * the schema parsed it (`declaredFieldName`), a name a description states for a column as the checker reads it
 * (`statedFieldName`), a name grizzle itself gives a column it builds (`grizzleFieldName`), and one grizzle's decoder
 * reads back from an IR it serialized (`decodedFieldName`). Every reader past them takes the brand. Brands are
 * unchecked: the text is the name it was, so generated SQL spells it as it did.
 */
import { nominal } from "#compiler/core/brand.ts"
import type { DeclaredName } from "#compiler/core/identity.ts"

declare const fieldNameBrand: unique symbol

/** The logical name of a column (see the header). */
export type FieldName = string & { readonly [fieldNameBrand]: true }

const fieldName = nominal<string, FieldName>()

/**
 * A declared field's name, as the schema parsed it (core/identity.ts parseDeclaredName): a relation's field, a derived
 * relation's head column. It stays the declared name it is, so a column whose name the view declares holds both.
 */
export const declaredFieldName: (name: DeclaredName) => DeclaredName & FieldName = nominal<
	DeclaredName,
	DeclaredName & FieldName
>()

/**
 * A name a description states for a column (ir/desc.ts), as the checker reads it into the IR (check/checker.ts) and
 * the descriptions that build a write or a program read it: an output's, a binding's, a key's or an order's column.
 */
export const statedFieldName = (name: string): FieldName => fieldName(name)

/**
 * A name grizzle gives a column it builds: a name it fixes (a split's heading, a sent statement's parts) or one it
 * derives fresh beside the names a heading already holds.
 */
export const grizzleFieldName = (name: string): FieldName => fieldName(name)

/** A column's name grizzle's decoder reads back from an IR it serialized itself (ir/scalar-shape.ts). */
export const decodedFieldName = (name: string): FieldName => fieldName(name)
