/**
 * Every relation input's column travels as one array in the array binary format, each element in its base type's
 * binary format (codec/binary.ts), against PostgreSQL 19's receive functions.
 *
 * - Round trip: a batch of each carrier's values, written as its column's binary array, bound as its base type's array
 *   and as a domain's array over it, and read back element by element in order by its output function, is the batch
 *   admitted. The array is received inside Bind (tcop/postgres.c exec_bind_message: array_recv, then each element's
 *   receive function, a domain's domain_recv over its base's), so an element in any other format, or a header naming
 *   another built-in type, is refused there. The array PostgreSQL built of it takes the bytes the host counts it holds
 *   (codec/binary.ts measuredArray `held`), pg_column_size's of it, which bounds every array the host sends by
 *   MaxAllocSize (array_recv's ReadArrayBinary).
 * - Refusal at Bind: a domain over each base whose CHECK no value passes refuses the array the lowering's statement binds
 *   through it (sql/print.ts printArrayColumn), though the statement's WHERE, the constant false, leaves the array
 *   unread: domain_recv checks every element as the parameter is bound.
 *
 * Oracle: PostgreSQL itself, its receive and output functions and domain_check_input, against each value admitted
 * (test/support/pg/codec/scalar.fixtures.ts readBack, sameValue).
 *
 * Features: each carrier round-tripped as its type and as a domain over it, and refused at Bind by a domain over it.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { printType } from "#compiler/sql/print.ts"
import {
	baseDomains,
	baseTypeOf,
	type BinaryLabel,
	binaryCases,
	binaryTripGen,
	columnArray,
	columnHeld,
	domainSql,
	domainType,
	schemasIn,
	unreadInput
} from "#test/pg/codec/binary.fixtures.ts"
import {
	kindRosterCodes,
	readBack,
	roundTripRuns,
	sameValue
} from "#test/support/pg/codec/scalar.fixtures.ts"
import { textOut } from "#test/support/pg/codec/support.ts"
import { expectSqlstate } from "#test/support/substrate/expect.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { codecOf } from "#test/support/unit/codec/support.ts"

/** A carrier the round trip reached, as its type or as a domain over it. */
type RoundTripFeature = `${BinaryLabel} as its type` | `${BinaryLabel} as a domain`

/**
 * Every carrier's binary array round-trips through PostgreSQL's receive functions, as its type's array and as a
 * domain's over it.
 *
 * Its budget is the scalar round trip's (scalar.test.ts, measured there): its floor stream's, and its steered phase
 * roundTripRuns cases of each carrier, here for each of its two forms.
 */
export const everyCarriersBinaryArrayRoundTripsThroughPostgreSQLsReceiveFunctionsAsItsTypeAndAsADomainOverIt =
	property.explore(binaryTripGen, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: Arr.flatMap(binaryCases, (c): ReadonlyArray<RoundTripFeature> => [
			`${c.label} as its type`,
			`${c.label} as a domain`
		]) satisfies ReadonlyArray<Reached<RoundTripFeature>>,
		budget: { floor: 14, steered: 2 * roundTripRuns * binaryCases.length },
		check:
			({ tx }, k: Case<RoundTripFeature>) =>
			(trip) =>
				Effect.gen(function* () {
					const { session, schema } = yield* tx
					const schemas = yield* schemasIn(session, schema)
					const codec = codecOf(trip.type, kindRosterCodes)
					for (const statement of baseDomains(trip.type, schemas)) {
						yield* session.values(statement, [])
					}
					const base = printType(baseTypeOf(trip.type, schemas))
					yield* session.values(`CREATE DOMAIN ${domainSql(schemas, "over")} AS ${base}`, [])
					const array = columnArray(trip.type, trip.batch)
					for (const [as, type] of [
						["its type", base],
						["a domain", domainSql(schemas, "over")]
					] as const) {
						const rows = yield* session.values(
							`SELECT ${textOut(trip.type, "t.u")} FROM pg_catalog.unnest($1::${type}[]) WITH ORDINALITY AS t(u, o) ORDER BY t.o`,
							[array]
						)
						assert.equal(rows.length, trip.batch.length, `every element read back as ${as}`)
						const wrong = Arr.flatMap(trip.batch, (v, i) => {
							const text = rows[i]?.[0]
							const decoded = readBack(codec, text)
							return decoded.ok && sameValue(codec, v, decoded.value)
								? []
								: [{ sent: Formatter.format(v), received: text }]
						})
						assert.deepEqual(wrong, [], `each value read back as itself as ${as}`)
						const held = yield* session.values(
							`SELECT pg_catalog.pg_column_size($1::${type}[])::pg_catalog.text`,
							[array]
						)
						assert.equal(
							Number(held[0]?.[0]),
							columnHeld(trip.type, trip.batch),
							`the array PostgreSQL built as ${as} takes the bytes the host counts`
						)
						k.note(`${trip.label} as ${as}`)
					}
				}),
		oracle: {
			kind: "postgresql",
			name: "the receive and output functions of each base type and of a domain over it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/codec/binary.ts",
				original: "const inetHeldMore = varlenaHeader.long + 2 - 4",
				replacement: "const inetHeldMore = varlenaHeader.long - 4",
				why: "An inet or a cidr is counted as held without its family and mask length bytes, so an array of them is admitted past the bytes PostgreSQL holds it in."
			},
			{
				file: "packages/engine/src/codec/binary.ts",
				original: "\t\t? shortNumeric.saved",
				replacement: "\t\t? 0",
				why: "A numeric is counted under its long header where PostgreSQL holds it under its short one, so the host refuses an array PostgreSQL receives."
			},
			{
				file: "packages/engine/src/codec/binary.ts",
				original: "\trange8: () => rangeSend(oids.int8range, int8Send, 8),",
				replacement: "\trange8: () => rangeSend(oids.int8range, int8Send, 4),",
				why: "An int8range is counted at int4range's alignment, so an array of them is counted short of the bytes PostgreSQL holds it in."
			},
			{
				file: "packages/engine/src/codec/binary.ts",
				original: "\tout.int32(send.oid)",
				replacement: "\tout.int32(send.oid + 1)",
				why: "Every array's header names the built-in type after its element type's, which array_recv refuses against a built-in parameter type (42804) and reads as another type's elements against a domain's."
			}
		]
	})

/** A carrier refused at Bind by a domain over it. */
type RefusalFeature = `${BinaryLabel} refused at Bind`

/**
 * A domain over every base refuses the array a statement binds through it at Bind, though the statement reads nothing
 * of it.
 *
 * Its budget is the scalar round trip's (scalar.test.ts, measured there): its floor stream's, and its steered phase
 * roundTripRuns cases of each carrier.
 */
export const aDomainOverEveryBaseRefusesTheArrayAStatementBindsThroughItAtBindThoughTheStatementReadsNothingOfIt =
	property.explore(binaryTripGen, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: Arr.map(
			binaryCases,
			(c): RefusalFeature => `${c.label} refused at Bind`
		) satisfies ReadonlyArray<Reached<RefusalFeature>>,
		budget: { floor: 14, steered: roundTripRuns * binaryCases.length },
		check:
			({ tx }, k: Case<RefusalFeature>) =>
			(trip) =>
				Effect.gen(function* () {
					const { session, schema } = yield* tx
					const schemas = yield* schemasIn(session, schema)
					for (const statement of baseDomains(trip.type, schemas)) {
						yield* session.values(statement, [])
					}
					const base = baseTypeOf(trip.type, schemas)
					yield* session.values(
						`CREATE DOMAIN ${domainSql(schemas, "refused")} AS ${printType(base)} CONSTRAINT "refused_check" CHECK ((VALUE IS NULL) IS TRUE)`,
						[]
					)
					yield* expectSqlstate(
						session.values(unreadInput(base, domainType(schemas, "refused")), [
							columnArray(trip.type, [trip.one])
						]),
						"23514"
					)
					k.note(`${trip.label} refused at Bind`)
				}),
		oracle: {
			kind: "postgresql",
			name: "domain_recv's domain_check_input as the parameter is bound"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: `\t\t\t? \`\${placeholder(array.number, arrayOf(check.domain))}::\${arrayOf(definition.type)}\``,
				replacement: "\t\t\t? placeholder(array.number, arrayOf(definition.type))",
				why: "A refined column's array is bound as its base type's array, its domain dropped, so no element is checked as it is bound and an element its domain refuses is read."
			}
		]
	})
