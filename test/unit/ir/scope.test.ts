/**
 * A node's scope (ir/dag.ts nodeScopes) over generated DAGs and planted references.
 *
 * - Scope: each node's outer references are the references below it that no node on the way binds, its region's
 *   source, an attachment and a semi-join among the binders, and its free variables, as a set, are the variables those
 *   references name.
 *
 * Oracle: a second implementation, the definition walked over the table node by node.
 *
 * Features: every way a reference is made, bound and carried the search names, a free variable, a reference to a node
 * that is no region, and a scope shared with an input.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
import { NodeId } from "#compiler/core/ids.ts"
import { freeVars, nodeScopes, nodesByLabel } from "#compiler/ir/dag.ts"
import { liveOf } from "#test/support/oracle/dag-validate.ts"
import {
	aimedPopulation,
	type Feature,
	listed,
	namedVars,
	nodeInputs,
	reference,
	scopeSituations
} from "#test/unit/ir/scope.fixtures.ts"

/**
 * A node's scope is the definition's: the references below it no node on the way binds, and the variables they name.
 *
 * Its space is aimed (scope.fixtures.ts aimedPopulation): a steered case whose turn aims at a pending situation is a
 * DAG built to reach it, every node, reference and reader fixed, so the steered phase reaches every situation the
 * floor left in at most as many cases as there are situations.
 *
 * @limitKind derived
 * @owner test/unit/ir/scope.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 100, a quarter of 400, what its suite stated before it became a property
 *   (test/unit/ir/scope.test.ts:815 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (builtFor, a total switch over the situations), and the runner's turns
 *   aim a window's cases at distinct pending situations (the toolchain's features.ts Turns), so no situation is pending
 *   after as many steered cases as there are situations, where 400 was the suite's measured coverage count
 */
export const aNodesScopeIsTheDefinitionsTheReferencesBelowItNoNodeOnTheWayBindsAndTheVariablesTheyName =
	property.explore(aimedPopulation, {
		needs: {},
		budget: { floor: 100, steered: scopeSituations.length },
		situations: scopeSituations satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (d) =>
			Effect.sync(() => {
				/** Every table node is a root of the live DAG, so a region a reference names is one of its labels. */
				const live = liveOf(d)
				const scopes = nodeScopes()
				const labels = nodesByLabel({
					roots: Arr.map(Rec.keys(d.nodes), (id) => live.node(NodeId(id)))
				})
				const expected = reference(d, c.note)
				for (const n of Rec.values(d.nodes)) {
					const scope = scopes.of(live.node(n.id))
					const refs = expected.get(n.id)
					assert.ok(refs !== undefined, `${n.id} has a scope`)
					assert.deepEqual(listed(scope.outer), listed(refs), `the outer references of ${n.id}`)
					const vars = namedVars(d, refs)
					assertThat(freeVars(labels, scope), setOf(vars), `the free variables of ${n.id}`)
					const noted = [
						...(vars.length > 0 ? ["a free variable" as const] : []),
						...(Arr.some([...refs.keys()], (id) => d.nodes[id]?.kind !== "MatchRegion")
							? ["a reference to a node that is no region" as const]
							: []),
						...(refs.size > 0 &&
						Arr.some(nodeInputs(n), (input) => scopes.of(live.node(input)) === scope)
							? ["a scope shared with an input" as const]
							: [])
					]
					for (const f of noted) {
						c.note(f)
					}
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the definition: the references below a node that no node on the way binds, and the variables they name"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/dag.ts",
				original: "\tadd(own, noNodes)\n",
				replacement: "",
				why: "A node that carries an input's references leaves its own scope expressions' references out of its scope; the scope property fails."
			}
		]
	})
