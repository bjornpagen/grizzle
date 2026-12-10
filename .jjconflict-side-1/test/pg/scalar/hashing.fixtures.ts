/** What the property of hashing.test.ts reads: its space, models and helpers. */

import { nonEmpty } from "@bjornpagen/testing/assert"
import { boolean, constant, element, type Gen, int, map, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { type FieldDesc, pgScalarNames } from "#compiler/ir/desc.ts"
import { idDesc } from "#test/support/ids.ts"

/** The roster a closed id or a set field is over, and the roster that tags the variant. */
export const rosters = { R: ["a", "b", "c"], Tags: ["x", "y"] } as const

/** A field's Description and the SQL type PostgreSQL stores its values as, the type its hash function is looked up by. */
interface StoredField {
	readonly desc: FieldDesc
	readonly sql: string
}

/** A range's endpoint, a pg integer or date, and its range type. */
const rangeOf = (endpoint: "int4" | "int8" | "date"): StoredField => ({
	desc: { kind: "range", endpoint: { kind: "pg", type: endpoint }, width: undefined },
	sql: endpoint === "date" ? "daterange" : `${endpoint}range`
})

/**
 * A field a variant's arm may hold (scalar/registry.ts armFieldRefusal): a pg type but money, numeric(p, s), an exact
 * integer, an id, the tests' domain over uuid (no arm's field is a bare uuid), stored as its uuid, a digest, a text of patterns, a closed id, a set, or a range; each with its stored SQL type.
 */
const armField: Gen<StoredField> = weighted([
	[
		4,
		map(
			element(
				nonEmpty(
					Arr.filter(pgScalarNames, (n) => n !== "money"),
					"the pg types but money"
				)
			),
			(type): StoredField => ({
				desc: { kind: "pg", type },
				sql: type
			})
		)
	],
	[
		1,
		(source): StoredField => {
			const precision = source.draw(int(1, 10))
			const scale = source.draw(int(0, precision))
			return {
				desc: { kind: "numeric", precision, scale },
				sql: `numeric(${precision}, ${scale})`
			}
		}
	],
	[1, constant<StoredField>({ desc: { kind: "exact", carrier: "exactInteger" }, sql: "numeric" })],
	[1, constant<StoredField>({ desc: idDesc, sql: "uuid" })],
	[1, constant<StoredField>({ desc: { kind: "sha256" }, sql: "bytea" })],
	[1, constant<StoredField>({ desc: { kind: "pattern" }, sql: "text" })],
	[
		1,
		constant<StoredField>({
			desc: { kind: "closedId", roster: "R", only: undefined },
			sql: "smallint"
		})
	],
	[3, constant<StoredField>({ desc: { kind: "bit", roster: "R" }, sql: "bit(3)" })],
	[1, map(element(["int4", "int8", "date"] as const), rangeOf)]
])

/** A drawn variant: its arms' fields, each arm one to three of them, one or two arms. */
type DrawnVariant = ReadonlyArray<ReadonlyArray<StoredField>>

export const variantGen: Gen<DrawnVariant> = (source) => {
	const arm = (): ReadonlyArray<StoredField> =>
		Array.from({ length: source.draw(int(1, 3)) }, () => source.draw(armField))
	return source.draw(boolean) ? [arm(), arm()] : [arm()]
}

/** The variant's Description: tag roster Tags, its arms tagged x and y in order, fields f0, f1, …, no checks. */
export const variantDesc = (drawn: DrawnVariant): FieldDesc => ({
	kind: "variant",
	name: "V",
	roster: "Tags",
	arms: Arr.map(drawn, (fields, i) => ({
		handle: i === 0 ? "x" : "y",
		fields: Arr.map(fields, (f, j) => ({ name: `f${i}_${j}`, desc: f.desc })),
		check: undefined
	}))
})

/**
 * The composite a variant is stored as, modelled: its tag a smallint, then every arm's fields at their stored SQL types,
 * the attribute types PostgreSQL's record hashing looks a hash function up by, under a domain as the installation states
 * a variant.
 */
export const variantTypeSql = (drawn: DrawnVariant): ReadonlyArray<string> => [
	`CREATE TYPE pg_temp.v AS (tag smallint${Arr.join(
		Arr.flatMap(drawn, (fields, i) => Arr.map(fields, (f, j) => `, f${i}_${j} ${f.sql}`)),
		""
	)})`,
	"CREATE DOMAIN pg_temp.d AS pg_temp.v"
]

/** A recursive UNION over a NULL of `sql`, which PostgreSQL implements only over a type it hashes. */
export const hashedUnionSql = (sql: string): string =>
	`WITH RECURSIVE r(x) AS (SELECT NULL::${sql} UNION SELECT x FROM r WHERE false) SELECT count(*) FROM r`

/** What a case reached: a variant that hashes, or one an arm field leaves unhashable. */
export type HashingFeature = "a variant that hashes" | "a variant an arm field leaves unhashable"
