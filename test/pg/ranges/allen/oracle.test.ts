/**
 * Generated range queries against the range reference evaluator, in both artifacts: an Allen filter, an Allen join and
 * pointIn, over every endpoint kind (integer, bigint, a domain, date), Left and Right each range-keyed or not, each
 * answer the reference's as a set of rows with no repeat.
 *
 * Features: each query kind over each endpoint kind, an Allen filter's window and pointIn's point each a parameter and a
 * literal.
 */

import { ReplayToken, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Result } from "effect"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import {
	printRangeCase,
	referenceRows,
	rangeInsert,
	rangeQueryDesc,
	rangeQueryHeading,
	rangeQueryParams,
	rangeRelationNames,
	rangeSchemaDesc,
	rangeVariantOf
} from "#test/support/oracle/gen/ranges.ts"
import { PropertyFailed, seatedOracleProperty } from "#test/support/oracle/runner.ts"
import { sentExprs } from "#test/support/sent.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

import {
	compileRangeDesc,
	allenOracleFeatures,
	allenOracleSpace,
	featureOf,
	oracleBudget,
	rowsAs,
	mainRun,
	sameRowSet,
	oracleRanges
} from "#test/pg/ranges/allen/oracle.fixtures.ts"

/** How many calls of lower() or upper(), a range's endpoints, `statement` makes, at any depth (sent.ts sentExprs). */
const endpointCalls = (statement: SqlStatement): number =>
	Arr.filter(
		sentExprs(statement),
		(e) =>
			e.kind === "call" &&
			e.fn.kind === "builtin" &&
			(e.fn.name === "lower" || e.fn.name === "upper")
	).length

/**
 * Generated range queries against the reference agree with the reference in both artifacts on Allen and pointIn cases,
 * each case on a clone of its own of its schema's template (oracleRanges). It caught 1e1c91673's bug, kept as its kill
 * and its kept case; its space is aimed at each of its situations, so its budget is one steered case per situation, derived (oracleBudget).
 */
export const generatedRangeQueriesAgainstTheReferenceAgreeWithTheReferenceInBothArtifactsOnAllenAndPointInCases =
	seatedOracleProperty(
		oracleRanges,
		rangeVariantOf,
		allenOracleSpace,
		{
			situations: allenOracleFeatures,
			perturb: "none",
			oracle: {
				kind: "second-implementation",
				name: "the range reference evaluator, in both artifacts"
			},
			budget: oracleBudget,
			kept: [
				{
					token: ReplayToken(
						"test/pg/ranges/allen/oracle.test.ts#generatedRangeQueriesAgainstTheReferenceAgreeWithTheReferenceInBothArtifactsOnAllenAndPointInCases:fffe0.e:2.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0"
					),
					reason:
						"1e1c91673's red: pointIn over Left at a parameter point, -4, over the Tick domain's endpoint, no facts stored; its point was sent as the declared domain, `int8range @> <domain>`, which PostgreSQL has no operator for (42883)",
					since: "2026-11-13"
				}
			],
			kills: [
				{
					file: "packages/engine/src/lower/conservative/range/index.ts",
					original: '\treturn binary("@>", left, cast(right, endpointType[endpoint]))',
					replacement: '\treturn binary("@>", left, right)',
					why: "1e1c91673's red, its fix reverted: pointIn's point is sent as lowered, never cast to its endpoint's base, so a parameter point over a domain endpoint, cast to the declared domain as it is bound, meets `int8range @> <domain>`, which PostgreSQL has no operator for (42883)."
				}
			],
			show: Formatter.format,
			check: (c, target) => (sc) =>
				Effect.gen(function* () {
					const s = yield* Substrate
					const db = yield* s.session({ ...ownerSession(), label: "owner" })
					c.note(featureOf(sc.query, sc.schema.endpoint))
					const template = compileRangeDesc(
						rangeQueryDesc(sc),
						rangeSchemaDesc(sc.schema),
						target.schema
					)
					const expected = referenceRows(sc)
					const columns = rangeQueryHeading(sc.query)
					yield* db.begin
					const outcome = yield* Effect.gen(function* () {
						for (const name of rangeRelationNames) {
							if (sc.facts[name].length === 0) {
								continue
							}
							const insert = rangeInsert(target.schema, sc, name, sc.facts[name])
							yield* db.query(insert.sql, insert.params)
						}
						const problems: Array<string> = []
						for (const artifact of ["optimized", "conservative"] as const) {
							const main = yield* mainRun(db, template, artifact, rangeQueryParams(sc))
							if (Result.isFailure(main)) {
								return [main.failure]
							}
							const { spec, rows } = main.success
							if (endpointCalls(template.runs[artifact].statement.sql.bound) > 0) {
								problems.push(`${artifact}: lower() or upper()`)
							}
							const got = rowsAs(spec, rows, columns)
							if (got.repeats > 0) {
								problems.push(`${artifact}: ${got.repeats} repeated rows`)
							}
							const difference = sameRowSet(got.rows, expected)
							if (Option.isSome(difference)) {
								problems.push(
									`${artifact}: ${difference.value}\n  reference  ${Formatter.format(expected)}\n  postgresql ${Formatter.format(got.rows)}`
								)
							}
						}
						return problems
					}).pipe(Effect.ensuring(Effect.ignore(db.rollback)))
					if (outcome.length > 0) {
						return yield* new PropertyFailed({
							report: `${printRangeCase(sc)}\n${Arr.join(outcome, "\n")}`
						})
					}
				})
		},
		property.explore
	)
