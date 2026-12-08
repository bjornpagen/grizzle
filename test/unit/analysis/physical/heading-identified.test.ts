/**
 * A node's properties ask its plain dependency table one question of its whole heading (analysis/physical/fds.ts
 * Dependencies headingIdentified, read by analysis/physical/rules.ts finish): whether the heading identifies a row, on
 * its strongest proof, which the node's facts and its realized uniqueness read, and the canonical minimal key among it,
 * which an elision cites, the key's reduction starting from the closure that proved the heading. Each node asked its
 * plain table for the key (keyAmong) and then for the heading's identification, which closed the heading again and
 * reduced its key again only to read its proof: on metis's suite generate at grizzle 501bb32f the second question took
 * 7.1 s of the physical analysis's 58 s (its cpu profile, identification under finish).
 *
 * Properties, over the small generated tables of dependencies.test.ts (dependencies.fixtures.ts specGen) and over
 * chains of filters over one row:
 *
 * - the heading's identification is the heading's proof (Dependencies proof) and its key (keyAmong), and runs the
 *   closures keyAmong runs alone;
 * - analyzing a chain of filters reduces one key for each filter more: each node's properties reduce its key once.
 *
 * Oracles: a second implementation, the two questions asked apart; linearity, read off the chain.
 *
 * Features: a heading that identifies a row and one that does not; a chain one deep and sixteen deep.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { specGen } from "#test/unit/analysis/physical/dependencies.fixtures.ts"
import { tableOf } from "#test/unit/analysis/physical/dependency-table.fixtures.ts"
import { depthGen, reductionsOf } from "#test/unit/analysis/physical/heading-identified.fixtures.ts"

type HeadingSituation = "a heading that identifies a row" | "a heading that identifies none"

/** The heading's identification is its proof and its key, from the closures keyAmong runs alone. */
export const theHeadingsIdentificationIsItsProofAndItsKeyFromTheClosuresKeyAmongRunsAlone =
	property.explore(specGen, {
		needs: {},
		situations: [
			"a heading that identifies a row",
			"a heading that identifies none"
		] satisfies ReadonlyArray<Reached<HeadingSituation>>,
		check: (_, c: Case<HeadingSituation>) => (s) =>
			Effect.sync(() => {
				const table = tableOf(s)
				const asked = <A>(question: () => A) => {
					const closures = table.closures
					const answer = question()
					return { answer, closures: table.closures - closures }
				}
				const identified = asked(() => table.headingIdentified())
				const key = asked(() => table.keyAmong(table.columns))
				const proof = table.proof(table.columns)
				c.note(
					identified.answer === undefined
						? "a heading that identifies none"
						: "a heading that identifies a row"
				)
				assert.deepEqual(
					identified.answer,
					proof === undefined || key.answer === undefined ? undefined : { proof, key: key.answer },
					"the heading's identification is its proof and its key"
				)
				assert.equal(
					identified.closures,
					key.closures,
					"the heading's identification runs the closures its key's reduction runs alone"
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the heading's proof (Dependencies proof) and its key (keyAmong), each asked apart"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/physical/fds.ts",
				original:
					"\t\t\t: { proof: this.#explained(found), key: this.#minimalKey(asking, this.columns, found) }\n",
				replacement:
					'\t\t\t: { proof: this.#explained(found), key: defined(this.keyAmong(this.columns), "a key of an identified heading") }\n',
				why: "The key is reduced by a question of its own, which closes the heading again: the identification runs a closure more than its key's reduction, and the search fails."
			}
		]
	})

type ChainSituation = "a chain one deep" | "a chain sixteen deep"

/** Analyzing a chain of filters over one row reduces each node's key once: one reduction for each filter more. */
export const analyzingAChainOfFiltersReducesEachNodesKeyOnce = property.exhaust(finite(depthGen), {
	needs: { calls: callCounting },
	situations: ["a chain one deep", "a chain sixteen deep"] satisfies ReadonlyArray<
		Reached<ChainSituation>
	>,
	check: (_, c: Case<ChainSituation>) => (depth) =>
		Effect.gen(function* () {
			if (depth === 1) {
				c.note("a chain one deep")
			}
			if (depth === 16) {
				c.note("a chain sixteen deep")
			}
			const one = yield* reductionsOf(1)
			const work = yield* reductionsOf(depth)
			assert.equal(
				work,
				one + (depth - 1),
				`analyzing the chain ${depth} deep reduces the chain one deep's keys and one key for each of its ${depth - 1} filters more`
			)
		}),
	oracle: {
		kind: "universal",
		name: "linearity: the key reductions analyzing a chain d deep are the chain one deep's and one for each filter more"
	},
	box: "every chain of one to sixteen filters over the first row of Account, read as the program's result",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/analysis/physical/rules.ts",
			original: "\t\tfacts: whole ?? factsOf(node, cx)\n",
			replacement: "\t\tfacts: dependencies.identification(columns)?.just ?? factsOf(node, cx)\n",
			why: "Each node's facts ask its table for the heading's identification again, which reduces its key a second time: a filter more reduces two keys, and the property fails."
		}
	]
})
