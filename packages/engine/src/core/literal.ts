/**
 * The SQL values and types grizzle spells, as core owns them: a literal's typed value (LiteralValue) and a type's
 * reference (TypeRef), which the SQL AST (sql/ast.ts) holds and its printer prints, and which a borrow's constant key
 * source (core/certificate.ts KeySource `constant`) holds as the statement spelled it.
 */
import type { FloatSpecialName } from "#compiler/core/canonical.ts"

/** The pg_catalog types a value has: a column's, a domain's base, a parameter's, a cast's, a PL/pgSQL variable's. */
export const builtinTypeNames = [
	"smallint",
	"integer",
	"bigint",
	"numeric",
	"real",
	"double precision",
	"boolean",
	"text",
	"uuid",
	"date",
	"inet",
	"cidr",
	"bytea",
	"jsonb",
	"money",
	"int4range",
	"int8range",
	"daterange",
	"int4multirange",
	"int8multirange",
	"datemultirange",
	"record",
	"bit varying",
	"name",
	"tsvector",
	"regconfig",
	"char",
	"interval",
	"pg_dependencies",
	"xid8",
	"tid"
] as const
export type BuiltinTypeName = (typeof builtinTypeNames)[number]

/**
 * The schema of a named type: the installation's, for a domain, or the vector extension's. Only the doors
 * that name those schemas mint it (physical/ddl/names.ts, physical/install/extension.ts), and a snapshot read back holds
 * the ones they minted, so no named type sits in pg_catalog: a pg_catalog type is builtin.
 */
export type TypeSchema = string & { readonly [typeSchemaBrand]: true }
declare const typeSchemaBrand: unique symbol

/** A named type by its schema and its name: a domain's, or the vector extension's vector. */
export interface TypeName {
	readonly schema: TypeSchema
	readonly name: string
}

/**
 * A type's reference, each arm with its own fields alone: a pg_catalog type of no typmod (numeric of every value among
 * them); numeric(p, s), its precision and scale, every typmod grizzle writes holding its scale, as PostgreSQL reads
 * numeric(p) as numeric(p, 0); bit(n), its length, n of bit(n): a set over a roster has one bit per code, holes
 * included, and grizzle names no array of one; or a named type of the installation's or the vector extension's schema.
 * `array` is whether the type is the array of the type it names. A pg_catalog type is `builtin` by its name whatever
 * its typmod, numeric(p, s) told apart by the precision it holds and bit(n) by its name, so a type's canonical text,
 * which every name digesting a definition reads (sql/type-schemas.ts digestedHooks), is its name, its typmod's fields
 * and its array: the meaning of the type, never the arm that carries it.
 */
export type TypeRef =
	| {
			readonly kind: "builtin"
			readonly name: BuiltinTypeName
			readonly array: boolean
	  }
	| {
			readonly kind: "builtin"
			readonly name: "numeric"
			readonly precision: number
			readonly scale: number
			readonly array: boolean
	  }
	| {
			readonly kind: "builtin"
			readonly name: "bit"
			readonly length: number
			readonly array: false
	  }
	| {
			readonly kind: "named"
			readonly schema: TypeSchema
			readonly name: string
			readonly typmod: ReadonlyArray<number>
			readonly array: boolean
	  }

/** A finite double other than -0. Only lit.float (build.ts) makes one. */
export type FiniteFloat = number & { readonly [finiteFloatBrand]: true }
declare const finiteFloatBrand: unique symbol

/**
 * The typed value of a Literal. Each prints as a typed literal (print.ts):
 * - bool: `true` or `false`, PostgreSQL's boolean constants;
 * - int: a nonnegative integer typed integer prints bare, PostgreSQL types it int4; otherwise `N::type`;
 * - decimal: an exact decimal string (`-?digits(.digits)?`) or NaN/Infinity/-Infinity, for numeric, which lit.decimal
 *   (build.ts) spells from a value's parts, so no builder writes an exponent;
 * - float: a finite double other than -0, for real or double precision, printed in shortest round-trip form as a
 *   quoted literal;
 * - floatSpecial: NaN, an infinity or -0, for real or double precision, printed as its quoted spelling, which the
 *   float input function reads as exactly that double;
 * - text: any value spelled by its type's input function: text, uuid, ranges, money, vectors;
 * - bits: a bit string as its hex digits (core/hex.ts), whole digits in 0-9 and A-F, printed `X'<digits>'` and cast:
 *   the one spelling of every bit string grizzle writes, a set's literal and a constant's alike.
 *
 * No literal is NULL: grizzle writes no NULL for a value (the SQL audit's null rule).
 */
export type LiteralValue =
	| { readonly kind: "bool"; readonly value: boolean }
	| { readonly kind: "int"; readonly value: bigint }
	| { readonly kind: "decimal"; readonly value: string }
	| { readonly kind: "float"; readonly value: FiniteFloat }
	| { readonly kind: "floatSpecial"; readonly value: FloatSpecialName }
	| { readonly kind: "text"; readonly value: string }
	| { readonly kind: "bits"; readonly hex: string }
