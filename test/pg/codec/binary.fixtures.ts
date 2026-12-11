/** What the properties of binary.test.ts read: each carrier's base type, its domains and the statements over them. */

import { array, element, type Gen, int, oneOf } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import { arrayHeld, binaryArray, columnSend, measuredArray } from "#compiler/codec/binary.ts"
import { carrierSpecOf } from "#compiler/codec/scalar.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import type { ParamBinary } from "#compiler/core/wire.ts"
import { codecOf as rosterCodecOf } from "#compiler/ir/codes.ts"
import {
	type CalendarDate,
	dateOfDayNumber,
	dayNumber,
	lastCalendarDate
} from "#compiler/ir/date.ts"
import { baseOf, type ScalarType } from "#compiler/ir/scalar.ts"
import { plainType } from "#compiler/scalar/native.ts"
import { parseValue } from "#compiler/scalar/values/identity.ts"
import {
	arrays,
	col,
	lit,
	namedType,
	numericType,
	positionalValue,
	provedCore,
	select,
	target,
	types
} from "#compiler/sql/build.ts"
import { printStatement, printType } from "#compiler/sql/print.ts"
import { installedTypes, vectorTypes } from "#compiler/sql/type-schemas.ts"
import { succeeded } from "#test/support/assert.ts"
import { cidrValues, inetValues } from "#test/support/net-values.ts"
import {
	type CarrierLabel,
	cases,
	kindRosterCodes
} from "#test/support/pg/codec/scalar.fixtures.ts"
import { monetaryContext } from "#test/support/pg/codec/support.ts"
import type { CaseSession } from "#test/support/substrate/session.ts"
import { codecTypes } from "#test/support/unit/codec/support.ts"

/** Every date's day number, the first's 0. */
const lastDay = dayNumber(lastCalendarDate)

/** A date, the calendar's edges among them. */
const dateGen: Gen<CalendarDate> = (source) =>
	dateOfDayNumber(
		BigInt(source.draw(oneOf([int(0, lastDay), element([0, 1, lastDay - 1, lastDay])])))
	)

/** A date range: two distinct dates, the earlier its start. */
const dateRangeGen: Gen<Readonly<{ start: CalendarDate; end: CalendarDate }>> = (source) => {
	const a = dayNumber(source.draw(dateGen))
	const drawn = dayNumber(source.draw(dateGen))
	const b = drawn === a ? (a === lastDay ? a - 1 : a + 1) : drawn
	return {
		start: dateOfDayNumber(BigInt(Math.min(a, b))),
		end: dateOfDayNumber(BigInt(Math.max(a, b)))
	}
}

/** The label of each carrier the binary round trip sends: the scalar round trip's, and the dates and networks. */
export type BinaryLabel = CarrierLabel | "date" | "inet" | "cidr" | "daterange"

/** One carrier the binary round trip sends: its label, its type and its values. */
interface BinaryCase {
	readonly label: BinaryLabel
	readonly type: ScalarType
	readonly values: Gen<unknown>
}

/**
 * The binary round trip's carriers: the scalar round trip's (test/support/pg/codec/scalar.fixtures.ts cases), and a
 * date, an inet, a cidr and a date range, whose binary formats no scalar case sends.
 */
export const binaryCases: Arr.NonEmptyReadonlyArray<BinaryCase> = [
	...cases,
	{ label: "date", type: plainType("date"), values: dateGen },
	{ label: "inet", type: plainType("inet"), values: inetValues },
	{ label: "cidr", type: plainType("cidr"), values: cidrValues },
	{ label: "daterange", type: codecTypes.rangeDate, values: dateRangeGen }
]

/** A binary round trip's case: a carrier, a batch of its values its array sends, and one value of it. */
interface BinaryTrip {
	readonly label: BinaryLabel
	readonly type: ScalarType
	readonly batch: ReadonlyArray<unknown>
	readonly one: unknown
}

export const binaryTripGen: Gen<BinaryTrip> = (source) => {
	const c = source.draw(element(binaryCases))
	return {
		label: c.label,
		type: c.type,
		batch: source.draw(array(c.values, { min: 1, max: 100 })),
		one: source.draw(c.values)
	}
}

/** A case's schema and the vector extension's, by their names as the catalog holds them. */
interface CaseSchemas {
	readonly own: string
	readonly vector: string
}

/**
 * A case's session made ready, in its transaction: the monetary context set, a schema of its own under a name
 * `allocate` gives, and the vector extension's schema read.
 */
export const schemasIn = (db: CaseSession, allocate: (label: string) => Effect.Effect<string>) =>
	Effect.gen(function* () {
		yield* monetaryContext(db)
		const own = yield* allocate("binary")
		yield* db.values(`CREATE SCHEMA ${quoteIdent(own)}`, [])
		const rows = yield* db.values(
			"SELECT n.nspname::text FROM pg_catalog.pg_extension e JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'vector'",
			[]
		)
		return { own, vector: String(rows[0]?.[0]) } satisfies CaseSchemas
	})

/**
 * The base type a relation input's column of `type` is read as (ir/physical.ts baseTypeRef), over the vector schema of
 * `schemas`: its carrier's own type, a closed id's smallint and a set's domain over bit(n) of its roster's width, which
 * `baseDomains` creates in the case's schema, as an installation's roster's set domain is.
 */
export const baseTypeOf = (type: ScalarType, schemas: CaseSchemas): TypeRef => {
	const base = baseOf(type)
	switch (base.carrier) {
		case "int2":
		case "code":
			return types.smallint
		case "int4":
			return types.integer
		case "int8":
			return types.bigint
		case "numeric":
			return base.typmod === undefined
				? types.numeric
				: numericType(base.typmod.precision, base.typmod.scale)
		case "float4":
			return types.real
		case "float8":
			return types.double
		case "money":
			return types.money
		case "bool":
			return types.boolean
		case "uuid":
			return types.uuid
		case "date":
			return types.date
		case "inet":
			return types.inet
		case "cidr":
			return types.cidr
		case "rangeDate":
			return types.daterange
		case "text":
			return types.text
		case "bits":
			return domainType(schemas, "set")
		case "range4":
			return types.int4range
		case "range8":
			return types.int8range
		case "vector":
			return namedType(vectorTypes(schemas.vector), "vector", [base.typmod.dims])
		case "bytes":
		case "sha256":
		case "tsvector":
		case "exactInteger":
		case "exactMoney":
		case "variant":
			throw new Error(`no round trip's case is of carrier ${base.carrier}`)
	}
}

/** The domains a case's base type over `type` reads, created in its schema: a set's over bit(n) of its width. */
export const baseDomains = (type: ScalarType, schemas: CaseSchemas): ReadonlyArray<string> => {
	const base = baseOf(type)
	return base.carrier === "bits"
		? [
				`CREATE DOMAIN ${domainSql(schemas, "set")} AS pg_catalog.bit(${rosterCodecOf(kindRosterCodes, base.roster).width})`
			]
		: []
}

/** A domain of a case's schema, by its name. */
export const domainType = (schemas: CaseSchemas, name: string): TypeRef =>
	namedType(installedTypes(schemas.own), name, [])

/** The printed name of a domain of a case's schema. */
export const domainSql = (schemas: CaseSchemas, name: string): string =>
	printType(domainType(schemas, name))

/**
 * The array a relation input's column of `type` carries of `values`, each admitted as the column's carrier admits it:
 * its binary array (codec/binary.ts).
 */
export const columnArray = (type: ScalarType, values: ReadonlyArray<unknown>): ParamBinary => {
	const spec = carrierSpecOf(type, kindRosterCodes)
	return succeeded(
		binaryArray(
			columnSend(type, kindRosterCodes),
			"Case",
			"v",
			Arr.map(values, (v) => succeeded(parseValue(spec, v)))
		)
	)
}

/**
 * The bytes of the array PostgreSQL's array_recv builds of the array `columnArray` sends of `values`, as the host
 * counts them (codec/binary.ts arrayHeld of its measure): its header and each element as its receive function holds it,
 * aligned.
 */
export const columnHeld = (type: ScalarType, values: ReadonlyArray<unknown>): number => {
	const spec = carrierSpecOf(type, kindRosterCodes)
	return arrayHeld(
		succeeded(
			measuredArray(
				columnSend(type, kindRosterCodes),
				"Case",
				"v",
				Arr.map(values, (v) => succeeded(parseValue(spec, v)))
			)
		).measure
	)
}

/**
 * The statement the lowering prints for a relation input of one column of `base`, checked by the domain `domain` as it
 * is bound (sql/print.ts printArrayColumn), under a WHERE that is the constant false, so nothing it plans reads the
 * array: whatever refuses an element refuses it as the parameter is bound.
 */
export const unreadInput = (base: TypeRef, domain: TypeRef): string =>
	printStatement(
		select(
			provedCore(
				"keyed",
				[target(col("a", "c"))],
				[
					arrays(
						{
							kind: "columns",
							columns: [
								{
									definition: { name: "c", type: base, collation: "default" },
									array: positionalValue(1),
									check: { kind: "domain", domain }
								}
							],
							ordinal: undefined
						},
						"a"
					)
				],
				[lit.bool(false)]
			)
		)
	)
