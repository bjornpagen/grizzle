/**
 * A query's Description as its builder makes it (query/build/query.ts) is the Description its decoder gives for it
 * (ir/desc.ts decodeDesc): equal, a fresh copy, every object's keys in the decoder's order, and frozen throughout.
 *
 * Over generated public programs (test/support/oracle/public), each query built through the public builder.
 *
 * Oracle: the decoder, a second implementation of the Description's shapes.
 *
 * Features: a query, and a node of each common kind (rules, relation, var, compare).
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { decodeDesc } from "#compiler/ir/desc.ts"
import { type QueryInput, queryInput } from "#compiler/program/input.ts"
import { succeeded } from "#test/support/assert.ts"
import { buildRoot, buildSchema } from "#test/support/oracle/public/build.ts"
import { resolveCase } from "#test/support/oracle/public/generate.ts"
import {
	builtQuery,
	isRequiredKind,
	keyOrders,
	kindsOf,
	type OrderCase,
	type OrderFeature,
	orderSituations,
	orderSpace,
	unfrozen
} from "#test/unit/query/desc-order.fixtures.ts"

/** The Descriptions a case's query reads have, each as the public builder makes it. */
const descsOf = (k: Case<OrderFeature>, oc: OrderCase): ReadonlyArray<QueryInput["desc"]> => {
	if (oc.kind === "built") {
		return [succeeded(queryInput(builtQuery), "the builder admits the built query").desc]
	}
	const c = k.draw(resolveCase(oc.sketch))
	const built = buildSchema(c.schema)
	return Arr.flatMap(c.reads, (read) =>
		read.kind === "query"
			? [
					succeeded(
						queryInput(buildRoot(built, built.schema, read.query)),
						"the builder admits a generated read"
					).desc
				]
			: []
	)
}

/**
 * A query's Description as its builder makes it is the Description its decoder gives for it, every object's keys in
 * the decoder's order, and frozen throughout.
 *
 * @limitKind derived
 * @owner test/unit/query/desc-order.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 50, a quarter of 200, its suite's count before it became a property
 *   (test/unit/query/desc-order.test.ts:84 at 8cad5bce); steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (desc-order.fixtures.ts orderSpace, the built query holding every
 *   required node kind), and the runner's turns aim a window's cases at distinct pending situations (the toolchain's
 *   features.ts Turns), so no situation is pending after as many steered cases as there are situations
 */
export const aQuerysDescriptionAsItsBuilderMakesItIsTheDescriptionItsDecoderGivesForItEveryObjectsKeysInTheDecodersOrderAndFrozenThroughout =
	property.explore(orderSpace, {
		needs: {},
		budget: { floor: 50, steered: orderSituations.length },
		situations: orderSituations,
		check: (_, k: Case<OrderFeature>) => (oc) =>
			Effect.sync(() => {
				for (const desc of descsOf(k, oc)) {
					k.note("a query")
					for (const kind of Arr.filter(Arr.fromIterable(kindsOf(desc)), isRequiredKind)) {
						k.note(`a node of kind ${kind}`)
					}
					const decoded = succeeded(
						decodeDesc("query", desc),
						"the decoder admits the builder's Description"
					)
					assert.notEqual(decoded, desc, "a decode is a fresh copy")
					assert.deepEqual(desc, decoded)
					assert.deepEqual(keyOrders(desc), keyOrders(decoded))
					assert.deepEqual(unfrozen(desc), [], "the Description is frozen throughout")
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the Description shapes' decode of the builder's Description (ir/desc.ts decodeDesc)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/query/build/query.ts",
				original: "\tconst desc: QueryDesc = deepFreeze({ stage })",
				replacement: "\tconst desc: QueryDesc = Object.freeze({ stage })",
				why: "The builder's Description frozen at its root alone; the frozen-throughout check of the search fails."
			}
		]
	})
