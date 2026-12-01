/**
 * A schema of rosters and closed relations states no law of its own: it compiles to the law model of natural alone,
 * the domain every schema holds (schema/own.ts #collectFields), its one law natural's domain, which no column of
 * the schema stores, and its one native object natural's domain, with no constraint or law the migration discharges,
 * and installs.
 *
 * The oracle is the specification: a roster's handles and a closed relation's rows are immutable finite facts the
 * description boundary checks (ir/desc.ts: one row per key, each of every field, keyed by closed ids), so no law
 * remains to discharge but natural's, whatever the rosters, their sizes and the closed relations over them, none at all
 * included.
 *
 * Inputs: zero to three rosters of one to three handles, each alone or with a closed relation of a bigint payload over
 * every handle.
 *
 * Features: no relation, a roster alone, a closed relation.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { succeeded } from "#test/support/assert.ts"
import { closed, closedRelation, f } from "#test/support/fixtures/ir/desc.ts"
import { owning } from "#test/support/policy.ts"
import {
	rostersSpace,
	type SemanticsFeature,
	semanticsSituations
} from "#test/unit/laws/model/semantics.fixtures.ts"
import { modelOf, schemaOf } from "#test/unit/laws/model/support.ts"

/**
 * A schema that states no law compiles rosters and closed relations to natural's law model alone, and installs.
 *
 * @limitKind derived
 * @owner test/unit/laws/model/semantics.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 8, a quarter of 30, its suite's before it was a property (test/unit/laws/model/semantics.test.ts at
 *   4ca3036a); steered, one case per situation: each steered case reaches the situation its turn aims at by
 *   construction (semantics.fixtures.ts rostersSpace: no roster, or a first roster alone or with its closed relation),
 *   and the runner's turns aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so
 *   no situation is pending after as many steered cases as there are situations
 */
export const aSchemaThatStatesNoLawCompilesRostersAndClosedRelationsToNaturalsLawModelAloneAndInstalls =
	property.explore(rostersSpace, {
		needs: {},
		budget: { floor: 8, steered: semanticsSituations.length },
		situations: semanticsSituations satisfies ReadonlyArray<Reached<SemanticsFeature>>,
		check: (_, n: Case<SemanticsFeature>) => (sketch) =>
			Effect.gen(function* () {
				const desc = ((rosters) =>
					schemaOf(
						Arr.flatMap(rosters, (r, i) => {
							const handles = ["Low", "Mid", "High"].slice(0, r.handles)
							const name = defined(["Tier", "Rate", "Plan"][i], "a roster's name")
							const roster = closed.ordered(name, handles)
							const payload = r.payload
							return payload.kind === "none"
								? [roster]
								: [
										roster,
										closedRelation(
											`${name}Value`,
											{ key: f.closedId(name), n: f.bigint },
											["key"],
											Arr.map(handles, (h, j) => ({
												key: h,
												n: defined(payload.values[j], "a row's value")
											}))
										)
									]
						}),
						[],
						"Laws"
					))(sketch)
				return yield* Effect.sync(() => {
					if (desc.relations.length === 0) {
						n.note("no relation")
					}
					for (const r of desc.relations) {
						n.note(r.kind === "closedRelation" ? "a closed relation" : "a roster alone")
					}
					const m = modelOf(desc)
					assert.deepEqual(
						Arr.map(m.theory.laws, (l) =>
							l.detail.kind === "domain"
								? { domain: l.detail.domain, uses: l.detail.uses.length }
								: { domain: undefined, uses: 0 }
						),
						[{ domain: "natural", uses: 0 }],
						"the one law is natural's domain, which no column of the schema stores"
					)
					assert.deepEqual(
						Arr.map(m.natives, (n) => n.namespace),
						["domain"],
						"the one native object is natural's domain"
					)
					assert.deepEqual([m.constraints, m.migrationLaws], [[], []])
					const owned = owning(desc)
					succeeded(compileInstallation(owned, installOptions(owned)))
				})
			}),
		oracle: {
			kind: "specification",
			name: "rosters and closed relations are immutable facts the description checks: no law, native or constraint remains but natural's, which every schema holds"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/theory.ts",
				original: '\t\t\tif (r?.kind === "relation") {',
				replacement: "\t\t\tif (r !== undefined) {",
				why: "The theory states every stored relation's primary key as a law, a closed relation's and a roster's among them (analysis/theory/theory.ts normalize); a closed relation holds no key name (analysis/schema.ts), so stating one fails, and the law model of natural alone is not compiled."
			}
		]
	})
