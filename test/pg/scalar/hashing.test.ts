/**
 * A variant's hashing capability on PostgreSQL 19: grizzle's type of a variant (scalar/registry.ts variantCapabilities)
 * and the capabilities its Description declares (declaredCapabilities) hold hashing exactly where PostgreSQL implements a
 * recursive UNION over the composite the variant is stored as, a domain over its tag and its arms' fields, which it
 * does only where every attribute's type has a hash function. A set's arm field, a bit string of no hash operator class,
 * leaves it unhashable, so a recursion whose state column is such a variant is refused at compile (unhashableState),
 * never at PostgreSQL's planning (0A000).
 *
 * Oracle: PostgreSQL itself, its recursive UNION's hashability check (typcache.c cache_record_field_properties).
 *
 * Features: a variant that hashes, and one an arm field leaves unhashable.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { capsOf } from "#compiler/ir/scalar.ts"
import { declaredCapabilities } from "#compiler/scalar/registry.ts"
import {
	type HashingFeature,
	hashedUnionSql,
	rosters,
	variantDesc,
	variantGen,
	variantTypeSql
} from "#test/pg/scalar/hashing.fixtures.ts"
import { scalarOf } from "#test/support/fixtures/ir/scalar.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * A variant hashes, in its type and in its Description's capabilities alike, exactly where PostgreSQL implements a
 * recursive UNION over the composite it is stored as.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aVariantHashesExactlyWherePostgreSQLImplementsARecursiveUnionOverTheCompositeItIsStoredAs =
	property.explore(variantGen, {
		needs: { tx: Substrate.rolledBack(baseSubstrate) },
		situations: [
			"a variant that hashes",
			"a variant an arm field leaves unhashable"
		] satisfies ReadonlyArray<Reached<HashingFeature>>,
		check:
			({ tx }, c: Case<HashingFeature>) =>
			(drawn) =>
				Effect.gen(function* () {
					const { session: db } = yield* tx
					for (const statement of variantTypeSql(drawn)) {
						yield* db.query(statement, [])
					}
					const union = yield* Effect.result(db.values(hashedUnionSql("pg_temp.d"), []))
					const desc = variantDesc(drawn)
					const typed = capsOf(scalarOf(desc, rosters)).includes("hashing")
					const declared = declaredCapabilities(desc).includes("hashing")
					const label = Formatter.format(Arr.map(drawn, (fields) => Arr.map(fields, (f) => f.sql)))
					assert.equal(
						typed,
						Result.isSuccess(union),
						`${label}: the type hashes as PostgreSQL does`
					)
					assert.equal(declared, typed, `${label}: the Description's capabilities are the type's`)
					c.note(typed ? "a variant that hashes" : "a variant an arm field leaves unhashable")
				}),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's recursive UNION over the variant's stored composite, which needs every attribute hashable"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/scalar/hashing.test.ts#aVariantHashesExactlyWherePostgreSQLImplementsARecursiveUnionOverTheCompositeItIsStoredAs:3.1:1.0.2.0.7"
				),
				reason:
					"main at 40e581f4, floor case 1 shrunk: a variant of an exact integer's arm and a set's arm held hashing, as every variant's capabilities did (scalar/native.ts), where PostgreSQL implements no recursive UNION over its composite, the set's bit(3) of no hash class, so check/recursion/state.ts requireHashing, which reads the capability, admitted a recursion of such a state column that PostgreSQL refuses (0A000); the variant hashes only where every arm field does (scalar/registry.ts variantCapabilities)",
				since: "2026-11-30"
			}
		],
		kills: [
			{
				file: "packages/engine/src/scalar/registry.ts",
				original:
					'\t\t\tarms.every((arm) => arm.fields.every((f) => capsOf(f.type).includes("hashing")))',
				replacement: "\t\t\ttrue",
				why: "A variant with a set's arm field holds hashing, where PostgreSQL implements no recursive UNION over it."
			},
			{
				file: "packages/engine/src/scalar/registry.ts",
				original:
					'\t\t\t\t\t\tarm.fields.every((f) => declaredCapabilities(f.desc).includes("hashing"))',
				replacement: "\t\t\t\t\t\ttrue",
				why: "A variant's Description declares hashing over a set's arm field, which its type does not hold."
			}
		]
	})
