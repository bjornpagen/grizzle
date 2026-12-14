/**
 * A closed relation's key bound by a parameter, beside another occurrence of its region, on PostgreSQL 19: a read
 * matches an item exactly where the key it states, the parameter's tier beside the item's own tier where the read binds
 * one, is a fact the closed relation declares, whichever way the closed rewrite (lower/optimize/closed, R07) states its
 * membership: a relation of one fact as its fact's key, of more facts as a search of its installed codes, a roster as
 * the tautology its domain makes it.
 *
 * Oracle: the specification, the items whose key the relation declares (closed-key.fixtures.ts expected).
 *
 * Features: each read at a key its relation holds and at one it does not.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { Db } from "#adapter/public/db.ts"
import {
	ClosedKeys,
	closedKeysInstall,
	closedKeysTemplate,
	expected,
	type Feature,
	featureOf,
	features,
	itemFacts,
	type Sketch,
	sketchGen
} from "#test/pg/reads/closed-key.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/** A read of a closed relation keyed by a parameter matches an item exactly where the relation declares the key it states, at every value of the parameter. */
export const aReadOfAClosedRelationKeyedByAParameterMatchesAnItemExactlyWhereTheRelationDeclaresTheKeyItStatesAtEveryValueOfTheParameter =
	property.exhaust(finite(sketchGen), {
		needs: { fixture: Substrate.fresh(closedKeysTemplate) },
		situations: features satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ fixture }, c: Case<Feature>) =>
			(s: Sketch) =>
				fixture.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const o = yield* openedIn(ClosedKeys, {}, closedKeysInstall, taken)
								return yield* Effect.gen(function* () {
									const db = yield* Db.open(o.served.login.roles.app, {})
									yield* db.workload.load.once({ params: {}, facts: { insert: itemFacts } })
									const rows = yield* db.workload[s.read].once({ params: { t: s.t }, facts: {} })
									const want = expected(s)
									assertThat(
										Arr.map(Arr.fromIterable(rows), (row) => row.id),
										setOf(want),
										`${s.read} at t = ${s.t}`
									)
									c.note(featureOf(s))
								}).pipe(Effect.scoped, withLayer(o.served.layer))
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped,
					bounded
				),
		oracle: {
			kind: "specification",
			name: "the items whose key, the parameter's tier beside the item's own, the closed relation declares (closed-key.fixtures.ts expected)"
		},
		box: "each read of a closed relation of one fact, two facts, a roster, or one fact keyed by two tiers, at each tier of the parameter",
		kept: [
			{
				token: ReplayToken(
					"test/pg/reads/closed-key.test.ts#aReadOfAClosedRelationKeyedByAParameterMatchesAnItemExactlyWhereTheRelationDeclaresTheKeyItStatesAtEveryValueOfTheParameter:-:0.1"
				),
				reason:
					"Low, a closed relation of the one fact Low, matched at the parameter t = High beside Item: R07 fixed only the key variables of the one fact and removed the occurrence, dropping the parameter's equality with the fact's key, so the read matched every item where Price holds no High (neon-cutover r-optimize#own-1)",
				since: "2026-12-11"
			},
			{
				token: ReplayToken(
					"test/pg/reads/closed-key.test.ts#aReadOfAClosedRelationKeyedByAParameterMatchesAnItemExactlyWhereTheRelationDeclaresTheKeyItStatesAtEveryValueOfTheParameter:-:5.1"
				),
				reason:
					"Pair, one fact (Low, High), matched at (t, the item's tier) with t = High: the item's tier was fixed to High and the parameter's equality with Low dropped, so item 2 matched a key Pair does not hold",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/lower/optimize/closed/index.ts",
				original: "\t\t\t\ttests.push(",
				replacement: "\t\t\t\tvoid (",
				why: "A one-fact closed relation's constant key term states no test, so its occurrence's removal drops the parameter's equality with the fact's key and the read matches at a key the relation does not hold."
			}
		]
	})
