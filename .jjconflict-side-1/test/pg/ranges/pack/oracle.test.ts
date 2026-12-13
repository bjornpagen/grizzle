/**
 * A pack, r.pack(s), against the range reference evaluator, in both artifacts: over every endpoint kind (integer,
 * bigint, a domain, date), Left and Right each range-keyed or not, the ranges of one relation packed by their group or
 * all at once. Each answer is the reference's as a set of rows with no repeat: each group's maximal covered components,
 * ranges that overlap or meet one component and a gap two (test/support/oracle/gen/ranges.ts packReferenceRows). A
 * contribution an id-keyed relation holds twice is folded as one: range_agg is a union, so the pack reads its
 * contributions plainly, with no DISTINCT before its GROUP BY.
 *
 * Each case runs in its one rolled-back transaction on the worker's own clone of its schema's template, the one the
 * Allen property's cases clone too (test/pg/ranges/allen/oracle.fixtures.ts oracleRanges). Its budget is the runner's: a
 * new property, with no suite before it to carry a count from.
 *
 * Features: each pack over each endpoint kind, grouped and whole, a repeated contribution, two ranges in one component
 * and a gap between components.
 */

import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Result } from "effect"
import {
	compileRangeDesc,
	oracleRanges,
	mainRun,
	rowsAs,
	sameRowSet
} from "#test/pg/ranges/allen/oracle.fixtures.ts"
import {
	type PackFeature,
	packFeatures,
	packFeaturesOf,
	packReferenceRows
} from "#test/pg/ranges/pack/oracle.fixtures.ts"
import {
	packCaseGen,
	packQueryDesc,
	packQueryHeading,
	printPackCase,
	rangeInsert,
	rangeRelationNames,
	rangeSchemaDesc,
	rangeVariantOf
} from "#test/support/oracle/gen/ranges.ts"
import { PropertyFailed } from "#test/support/oracle/runner.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A pack agrees with the reference in both artifacts, over every endpoint kind, grouped and whole. */
export const aPackAgreesWithTheReferenceInBothArtifactsOverEveryEndpointKindGroupedAndWhole =
	property.explore(packCaseGen, {
		needs: Substrate.oneOf(oracleRanges, Substrate.rolledBack),
		situations: packFeatures,
		check: (clones, c: Case<PackFeature>) => (pc) =>
			Effect.gen(function* () {
				c.noteAll(packFeaturesOf(pc))
				const held = yield* clones[rangeVariantOf(pc)]
				const target = held.value.schema
				const template = compileRangeDesc(packQueryDesc(pc), rangeSchemaDesc(pc.schema), target)
				for (const name of rangeRelationNames) {
					if (pc.facts[name].length > 0) {
						const insert = rangeInsert(target, pc, name, pc.facts[name])
						yield* held.session.query(insert.sql, insert.params)
					}
				}
				const expected = packReferenceRows(pc)
				const columns = packQueryHeading(pc.query)
				const problems: Array<string> = []
				for (const artifact of ["optimized", "conservative"] as const) {
					const main = yield* mainRun(held.session, template, artifact, {})
					if (Result.isFailure(main)) {
						problems.push(main.failure)
						continue
					}
					const { spec, rows } = main.success
					const got = rowsAs(spec, rows, columns)
					if (got.repeats > 0) {
						problems.push(`${artifact}: ${got.repeats} repeated rows`)
					}
					const difference = sameRowSet.diff(got.rows, expected)
					if (Option.isSome(difference)) {
						problems.push(
							`${artifact}: ${difference.value}\n  reference  ${Formatter.format(expected)}\n  postgresql ${Formatter.format(got.rows)}`
						)
					}
				}
				if (problems.length > 0) {
					return yield* new PropertyFailed({
						report: `${printPackCase(pc)}\n${Arr.join(problems, "\n")}`
					})
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the range reference evaluator's pack, each group's maximal covered components, in both artifacts"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/producers/pack.ts",
				original:
					"\t\tgroupBy: ungrouped ? memberPresentColumns.map((c) => col(memberAlias, c)) : carried",
				replacement: "\t\tgroupBy: memberPresentColumns.map((c) => col(memberAlias, c))",
				why: "A grouped pack groups by no carried column, so its grouped query reads them ungrouped (42803), where each group's components are its answer."
			}
		],
		show: Formatter.format
	})
