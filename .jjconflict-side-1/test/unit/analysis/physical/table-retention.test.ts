/**
 * A dependency table keeps what it says alone, its columns, dependencies and stages: a question of it (closure, proof,
 * identification, keyAmong) builds the index its closures read the table through, each stage's start counts and the
 * deriving implications for itself and drops them as it returns (analysis/physical/fds.ts Questioning), where each
 * table kept its index and counts as long as it lived, as every node's properties do; and every dependency's empty
 * list, a dependency with no start, no range read at a point or no region join, is one frozen list (`nothing`), where
 * each held an empty list of its own. On qti's write compile at hub a8dbf06b8 (edullm qti-database, GENMEM's snapshot
 * entering certification) the kept indexes and counts were 309 MB of its two placement analyses' 1,064 MB of tables,
 * and the empty lists about 91 MB.
 *
 * Oracle: a bound, read off the heap: the Int32Arrays left alive (a census of the heap, @bjornpagen/testing/census, after a full collection) once
 * every table of a batch kept alive has been asked its keys are no more than before it was asked, whatever the batch's
 * size; and identity: every empty list of every table's dependencies is the one frozen list. Both are read in an
 * isolate of the case's own (table-retention.isolate.fixtures.ts), whose heap holds the table code and the batch alone.
 *
 * Features: a table whose dependencies hold an empty list; a batch of tables each asked a key.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Gen, type GenValue, steeredAt } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { shortcutSpecGen, specGen } from "#test/unit/analysis/physical/dependencies.fixtures.ts"
import {
	askedBatch,
	tableRetention
} from "#test/unit/analysis/physical/table-retention.isolate.fixtures.ts"

type Situation =
	| "a table whose dependencies hold an empty list"
	| "a batch of tables each asked a key"

const situations = [
	"a table whose dependencies hold an empty list",
	"a batch of tables each asked a key"
] as const satisfies ReadonlyArray<Reached<Situation>>

/**
 * A spec aimed at a situation by construction: a shortcut's, whose first two dependencies read at no range, for an
 * empty list; any spec for a batch, which every case asks.
 */
const situationAim = (situation: Situation): Gen<GenValue<typeof specGen>> => {
	switch (situation) {
		case "a table whose dependencies hold an empty list":
			return shortcutSpecGen
		case "a batch of tables each asked a key":
			return specGen
	}
}

/**
 * A table keeps no question's closure state once asked, and every empty list of its dependencies is the one frozen
 * list.
 *
 * @limitKind derived
 * @owner test/unit/analysis/physical/table-retention.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 5, a quarter of 20, the count its suite stated, each case a batch of 64 tables; steered, one case
 *   per situation: its space is aimed (situationAim), each steered case reaching the situation its turn aims at by
 *   construction, and the runner's turns aim a window's cases at distinct pending situations (the toolchain's
 *   features.ts Turns), so no situation is pending after as many steered cases as there are situations
 */
export const aDependencyTableKeepsNoQuestionsClosureStateAndItsEmptyListsAreOne = property.explore(
	steeredAt(specGen, {
		"a table whose dependencies hold an empty list": situationAim(
			"a table whose dependencies hold an empty list"
		),
		"a batch of tables each asked a key": situationAim("a batch of tables each asked a key")
	}),
	{
		needs: { isolate: tableRetention.need },
		budget: { floor: 5, steered: situations.length },
		situations,
		check:
			({ isolate }, c: Case<Situation>) =>
			(s) =>
				Effect.gen(function* () {
					const asked = yield* (yield* isolate).run(askedBatch, s)
					assert.ok(
						asked.oneFrozen,
						`the ${asked.empties} empty lists of the tables' dependencies are one frozen list`
					)
					if (asked.empties > 0) {
						c.note("a table whose dependencies hold an empty list")
					}
					assert.ok(
						asked.after - asked.before < asked.tables,
						`asking ${asked.tables} tables kept alive their keys leaves ${asked.after - asked.before} more Int32Arrays alive, fewer than one a table`
					)
					c.note("a batch of tables each asked a key")
				}),
		oracle: {
			kind: "universal",
			name: "a bound and identity: no Int32Array a question built outlives it on the tables it asked, and the tables' empty lists are one frozen list"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/physical/fds.ts",
				original:
					"\t\tconst asking = new Questioning(this)\n\t\tconst candidate = inHeadingOrder(this.columns, columns)\n",
				replacement:
					"\t\tconst asking = (this.kept ??= new Questioning(this))\n\t\tconst candidate = inHeadingOrder(this.columns, columns)\n",
				why: "A table keeps its question's index and start counts as long as it lives, as each table kept its own at d23efe98a: every table asked a key holds its counts alive, and the property fails."
			},
			{
				file: "packages/engine/src/analysis/physical/fds.ts",
				original:
					"const shared = <A>(xs: ReadonlyArray<A>): ReadonlyArray<A> => (xs.length === 0 ? nothing : xs)\n",
				replacement: "const shared = <A>(xs: ReadonlyArray<A>): ReadonlyArray<A> => xs\n",
				why: "Each dependency holds an empty list of its own, as at d23efe98a: the tables' empty lists are many, and the property fails."
			}
		]
	}
)
