/** What the property of oracle.test.ts reads: the situations a pack reaches. */

import { Array as Arr } from "effect"
import type { HalfOpen } from "#test/support/oracle/allen.ts"
import {
	type PackCase,
	packComponents,
	packReferenceRows,
	type RangeEndpointKind,
	rangeEndpointKinds
} from "#test/support/oracle/gen/ranges.ts"

/**
 * What a case reaches: its pack over its endpoint kind, grouped by the group or of every range; a contribution its
 * relation holds twice, two facts of one group and one range; two ranges one component covers, overlapping or meeting;
 * and a gap between two components of one pack.
 */
export type PackFeature =
	| `${"grouped" | "whole"}:${RangeEndpointKind}`
	| "a repeated contribution"
	| "two ranges in one component"
	| "a gap between components"

/** Every situation the property must reach. */
export const packFeatures: Arr.NonEmptyReadonlyArray<PackFeature> = [
	"a repeated contribution",
	"two ranges in one component",
	"a gap between components",
	...Arr.flatMap(rangeEndpointKinds, (e): ReadonlyArray<PackFeature> => [
		`grouped:${e}`,
		`whole:${e}`
	])
]

/** The ranges each pack of a case folds: one per group, or one of every range. */
const foldsOf = (c: PackCase): ReadonlyArray<ReadonlyArray<HalfOpen>> => {
	const facts = c.facts[c.query.relation]
	if (!c.query.grouped) {
		return [Arr.map(facts, (f) => f.during)]
	}
	return Arr.map(Arr.dedupe(Arr.map(facts, (f) => f.group)), (group) =>
		Arr.map(
			Arr.filter(facts, (f) => f.group === group),
			(f) => f.during
		)
	)
}

/** What a case reaches (PackFeature). */
export const packFeaturesOf = (c: PackCase): ReadonlyArray<PackFeature> => {
	const folds = foldsOf(c)
	const repeated = Arr.some(folds, (ranges) =>
		Arr.some(ranges, (r, i) => Arr.some(ranges, (o, j) => j > i && o.lo === r.lo && o.hi === r.hi))
	)
	return [
		`${c.query.grouped ? "grouped" : "whole"}:${c.schema.endpoint}`,
		...(repeated ? ["a repeated contribution" as const] : []),
		...(Arr.some(
			folds,
			(ranges) =>
				packComponents(ranges).length < Arr.dedupe(Arr.map(ranges, (r) => `${r.lo},${r.hi}`)).length
		)
			? ["two ranges in one component" as const]
			: []),
		...(Arr.some(folds, (ranges) => packComponents(ranges).length > 1)
			? ["a gap between components" as const]
			: [])
	]
}

export { packReferenceRows }
