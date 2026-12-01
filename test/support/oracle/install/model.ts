import type { Array as Arr } from "effect"
import type { TypeRef } from "#compiler/core/literal.ts"
import type { Codebook, RosterCodec } from "#compiler/ir/codes.ts"
import type { FillOrder } from "#compiler/ir/fill.ts"
import type { ClosedRows } from "#compiler/ir/rel.ts"
import type { ExactValueCarrier, ScalarType, RangeCarrier } from "#compiler/ir/scalar.ts"
import type { PatternReads } from "#compiler/scalar/regex/patterns.ts"
import type { Ddl, ObjectName } from "#compiler/sql/ast.ts"
import type { DraftedScript } from "#test/support/compile.ts"

/**
 * How a host value of a column is spelled as a typed SQL literal (literal.ts). An exact field's is its numeric text,
 * an exact integer's digits or an amount at money's two fraction digits. A domain column spells its base's
 * value and casts it to the domain. A closed id is its handle's code under the installation's codes, cast to the
 * roster's domain; a set over a roster is its bit(size) text, position c code c, cast to the roster's bits domain; a
 * variant is its composite's record text under the installation's codes (codec/scalar.ts), cast to its domain.
 */
export type ValueKind =
	| { readonly kind: "integer"; readonly carrier: "int2" | "int4" | "int8" }
	| { readonly kind: "numeric" }
	| { readonly kind: "exact"; readonly carrier: ExactValueCarrier }
	| { readonly kind: "float"; readonly carrier: "float4" | "float8" }
	| { readonly kind: "money" }
	| { readonly kind: "bool" }
	| { readonly kind: "uuid" }
	| { readonly kind: "date" }
	| { readonly kind: "net"; readonly carrier: "inet" | "cidr" }
	| { readonly kind: "text" }
	| { readonly kind: "bytes" }
	| { readonly kind: "code"; readonly roster: RosterCodec }
	| { readonly kind: "bits"; readonly roster: RosterCodec }
	| { readonly kind: "range"; readonly carrier: RangeCarrier }
	| { readonly kind: "vector"; readonly dimensions: number }
	| { readonly kind: "variant"; readonly type: ScalarType; readonly codes: Codebook }

export interface ColumnType {
	/**
	 * The column's PostgreSQL type: a builtin, a roster's domain, a roster's bits domain, a declared domain, or the
	 * extension's vector(N).
	 */
	readonly sql: TypeRef
	readonly value: ValueKind
	/** The domain whose domain types the column, or none. */
	readonly domain: { readonly kind: "none" } | { readonly kind: "domain"; readonly name: string }
}

/** The domain of a column no domain types. */
export const bare: ColumnType["domain"] = { kind: "none" }

export interface OracleColumn {
	readonly field: string
	readonly column: string
	readonly type: ColumnType
	readonly location: string
}

export interface OracleForeignKey {
	readonly name: string
	/** Paired with referencedFields by position. A PERIOD foreign key lists its range pair last. */
	readonly fields: ReadonlyArray<string>
	readonly references: string
	readonly referencedFields: ReadonlyArray<string>
	/**
	 * Whether it is a range containment into a range key: FOREIGN KEY (<scalars>, PERIOD <range>) REFERENCES <target>
	 * (<scalars>, PERIOD <range>) DEFERRABLE INITIALLY DEFERRED. Its check runs at COMMIT, so it places no constraint on
	 * the load order.
	 */
	readonly period: boolean
	readonly location: string
}

/**
 * A primary key or key(R, fields). A range key, one with a range field, is PRIMARY KEY or UNIQUE (<scalars>, <range>
 * WITHOUT OVERLAPS), the range last and every scalar component through btree_gist.
 */
export interface OracleKey {
	readonly name: string
	/** Declared order, at least one, as a key has. */
	readonly fields: Arr.NonEmptyReadonlyArray<string>
	/** The range field of a range key; a key of scalar fields has none. */
	readonly range: { readonly kind: "none" } | { readonly kind: "range"; readonly field: string }
}

export interface OracleTable {
	readonly relation: string
	readonly name: ObjectName
	/**
	 * The columns a load writes, in declaration order: every field's but a generated one's, which PostgreSQL computes from
	 * its row and no fact carries (write/insert/statement.ts isCarried).
	 */
	readonly columns: ReadonlyArray<OracleColumn>
	readonly primaryKey: OracleKey
	/** Each key(R, fields) statement, in declaration order. */
	readonly keys: ReadonlyArray<OracleKey>
	readonly foreignKeys: ReadonlyArray<OracleForeignKey>
	readonly mutable: boolean
	readonly location: string
}

/**
 * What one roster installs (OPEN-2 (b)): its names constant, a zero-argument IMMUTABLE SQL function returning each
 * code's handle in code order as a name[], a hole the empty name; and its smallint domain, whose one CHECK admits
 * exactly the codes the constant names a handle at, `((names())[VALUE + 1] <> ''::pg_catalog.name) IS TRUE`. A
 * roster that types a set column also installs its live() constant and its bits domain over bit(size), which the
 * minimal installer leaves to the real one.
 */
export interface OracleRoster {
	readonly closed: string
	readonly names: ObjectName
	readonly domain: ObjectName
	/** The roster's codes in the installation: each live handle's code, each code's name. */
	readonly codes: RosterCodec
}

export interface OracleDomain {
	readonly domain: string
	readonly name: ObjectName
	readonly base: ColumnType
	readonly location: string
}

/**
 * What the loader fills a family's drawn values from, as grizzle's own host fill does (runtime/write/fill.ts filler): the
 * law model's fill order of its families, and the rows of the closed relations a fill's generated fields and fold
 * selections may read.
 * A fact never states a drawn value: each member's index, its copy of its owner's count and each fold's running values,
 * and the owner's count and ends.
 */
interface FamilyFill {
	readonly order: FillOrder
	readonly closed: ReadonlyMap<string, ClosedRows>
	/** The admitted patterns the host's fill evaluates against, compiled with the order (LawModel.patterns). */
	readonly patterns: PatternReads
}

/** Something the schema declares that the oracle installer does not install. */
export interface OracleOmission {
	readonly location: string
	readonly what: string
	readonly reason: string
}

/**
 * The oracle installation plan: what the minimal installer creates for an owned schema, and how to address it.
 *
 * The plan is pure data derived from a SchemaDesc (the `desc` of an OwnedSchema) and the installation's codes. It names
 * every table, column, constraint, roster constant and domain by the identifiers the installer's naming rules derive,
 * carries the DDL
 * as SQL AST statements and as emitted text, and records the declarations it skips (see `skipped`). It installs no
 * predicate CHECK, which the physical oracle models by what each admits (plan.ts header).
 */
export interface InstallPlan {
	/** The declared schema name and the PostgreSQL schema it is installed under. */
	readonly declared: string
	readonly schema: string
	readonly tables: Readonly<Record<string, OracleTable>>
	readonly rosters: Readonly<Record<string, OracleRoster>>
	/** The installation's codes: every code literal and every decoded code reads them. */
	readonly codes: Codebook
	readonly domains: Readonly<Record<string, OracleDomain>>
	/**
	 * Stored relations in an order every immediate foreign key allows loading in: referenced tables first. Deferred
	 * (PERIOD) foreign keys are checked at COMMIT and do not constrain it.
	 */
	readonly loadOrder: ReadonlyArray<string>
	readonly ddl: ReadonlyArray<Ddl>
	/**
	 * The installation's DDL, in order, as drafted: a role of the installation is its variable, which filledSql
	 * (test/support/compile.ts) fills as migrate does before a statement is sent.
	 */
	readonly drafted: DraftedScript
	/** The schema the vector extension lives in, which names a vector column's type. */
	readonly vectorSchema: string
	/** Declarations skipped under `unsupported: "skip"`: laws and derived relations beyond the minimal installer. */
	readonly skipped: ReadonlyArray<OracleOmission>
	/** The fill of the families' drawn values: none for the minimal installer, which refuses every drawn field. */
	readonly fill: FamilyFill
}
