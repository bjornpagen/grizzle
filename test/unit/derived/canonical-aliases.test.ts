/**
 * Aliases of one canonical stored relation are one concept: derived relations of one definition are one canonical
 * relation (analysis/derived/canonical.ts), which has exactly one table, one key and one set of indexes, planned and
 * named once, by it, never by an alias, and every alias reads them (analysis/schema.ts CheckedSchema installedAs). Two
 * aliases' tables once failed the installation where a footprint named the second ("physical: no stored table of
 * derived relation D1", physical/ddl/context.ts storedPrimaryKey), and two aliases' reads by one key each named an index
 * of their own on the one table (page-keys' AssignmentStatus and SittingStatusOne, a duplicateIndex).
 *
 * Property: over drawn shapes (canonical-aliases.fixtures.ts), the installation of two or three aliases, each read
 * over its own alias, plans exactly the stored tables, keys, indexes and live publication of the installation of the
 * first alias alone with every read over it, each as its DDL prints it. Oracle: the installation of one alias, which
 * no alias's name can reach.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	aliasShapeSpace,
	type AliasSituation,
	aliasSituations,
	tableObjects,
	withAliases,
	withOne
} from "#test/unit/derived/canonical-aliases.fixtures.ts"

/**
 * Aliases of one definition plan the one table, key, indexes and publication their canonical relation plans alone.
 *
 * @limitKind derived
 * @owner test/unit/derived/canonical-aliases.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 12, a quarter of 48, as the property stated them; steered, one case per situation: each steered
 *   case reaches the situation its turn aims at by construction (canonical-aliases.fixtures.ts aliasShapeSpace: three
 *   aliases, or a witness shape for each holding and the index past the key), and the runner's turns aim a window's
 *   cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending after as many
 *   steered cases as there are situations
 */
export const aliasesOfOneDefinitionPlanTheOneTableKeyAndIndexesOfTheirCanonicalRelation =
	property.explore(aliasShapeSpace, {
		needs: {},
		situations: aliasSituations satisfies ReadonlyArray<Reached<AliasSituation>>,
		check: (_, c: Case<AliasSituation>) => (s) =>
			Effect.sync(() => {
				const aliased = withAliases(s)
				const one = withOne(s)
				c.note(
					aliased.checked.holdings.get("D0")?.kind === "stored"
						? "a stored canonical relation"
						: "a live canonical relation"
				)
				if (s.aliases === 3) {
					c.note("three aliases")
				}
				if (Arr.some(aliased.statements, (st) => st.kind === "createIndex")) {
					c.note("an index past the table's key")
				}
				assert.deepEqual(
					tableObjects(aliased),
					tableObjects(one),
					`the aliases of ${Formatter.format(s)} plan their canonical relation's table, key, indexes and publication once`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the installation of the first alias alone, every read over it"
		},
		budget: { floor: 12, steered: aliasSituations.length },
		show: Formatter.format,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: "\t\t\t\tconst relation = b.checked.installedAs(a.request.relation)\n",
				replacement: "\t\t\t\tconst relation = a.request.relation\n",
				why: "Each alias's requests planned on its own name: an alias names an index of its own again on its canonical relation's table, beside the first's (page-keys' duplicateIndex)."
			},
			{
				file: "packages/engine/src/program/workload/compile.ts",
				original: "\t\tconst installed = checked.installedAs(relation)\n",
				replacement: "\t\tconst installed = relation\n",
				why: "An alias resolving its own table: each alias's footprint under its own name, so the live source publishes the canonical relation's one table once for each alias, and finds the second's key under a name no table is registered by (the MalformedDescription \"no stored table of derived relation D1\" of an installation that resolves no alias)."
			}
		]
	})
