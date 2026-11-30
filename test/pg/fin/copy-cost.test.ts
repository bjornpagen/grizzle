/**
 * A put of an owner that changes a column its family's owner axis carries writes its members' copies itself, at most
 * once each, in pages linear in them, on PostgreSQL 19: the put's statement updates the owner's row and, by one UPDATE of
 * the members at the owner's key through the family's (group, index) index (write/family/copies.ts), each of the owner's
 * members whose copy changed, never another owner's, and the family's row probes judge each written row at COMMIT, one
 * probe of a key each. So its rows written are the owner and its n members, and its pages a + b · n plus a part per
 * B-tree level, never a term in the members of other owners, nor one above linear.
 *
 * Property: at 100, 200 and 400 members of the written owner, beside another owner of as many, each on a fresh
 * installation, the put updates exactly one owner row and exactly its n member rows (append-cost.fixtures.ts readCost,
 * what the backend counts in the write's own transaction, its deferred checks fired before its COMMIT), and its pages
 * grow at most linearly: the growth from 200 to 400 is at most twice the growth from 100 to 200, Δ(4n − 2n) ≤
 * 2 · Δ(2n − n), which a cost a + b · n meets with equality, a part per B-tree level under it, and a cost with a term
 * above linear fails: no slack, no threshold, no clock.
 *
 * The oracle is the law itself; test/pg/laws/copy-race judges the copies the same writes leave under concurrency.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type CopyCost,
	copyCostOf,
	copyCostText,
	type CopyCostFeature,
	copyCostFeatures,
	copySizes
} from "#test/pg/fin/copy-cost.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A put of an owner changing a value its n members copy updates the owner and its n members once each, in pages linear in n. */
export const aPutOfAnOwnerChangingAValueItsMembersCopyUpdatesTheOwnerAndEachMemberOnceInPagesLinearInThem =
	property.exhaust(
		finite(() => ({})),
		{
			needs: { substrate: Substrate.fresh(baseSubstrate) },
			situations: copyCostFeatures satisfies ReadonlyArray<Reached<CopyCostFeature>>,
			check:
				({ substrate }, c: Case<CopyCostFeature>) =>
				() =>
					Effect.provideServiceEffect(
						Effect.gen(function* () {
							const costs: ReadonlyArray<CopyCost> = yield* Effect.forEach(copySizes, (n) =>
								copyCostOf(n)
							)
							c.note(copyCostFeatures[0])
							const text = Arr.join(Arr.map(costs, copyCostText), "; ")
							for (const cost of costs) {
								assert.equal(cost.ownersUpdated, 1, `the put updates its owner once: ${text}`)
								assert.equal(
									cost.membersUpdated,
									cost.n,
									`the put updates each of its owner's members once and no other owner's: ${text}`
								)
							}
							const [small, middle, large] = costs
							assert.ok(
								small !== undefined && middle !== undefined && large !== undefined,
								"a cost at each size"
							)
							assert.ok(
								large.pages - middle.pages <= 2 * (middle.pages - small.pages),
								`the put's pages grow above linear in its owner's members: ${text}`
							)
						}),
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					),
			oracle: {
				kind: "specification",
				name: "linear growth: a cost a + b · n grows from 2n to 4n by exactly twice its growth from n to 2n, a part per B-tree level by less, and a cost above linear by more; a copy write updates exactly the written owner's members whose copy changed"
			},
			box: "one family of a mutable owner whose owner axis carries its `v`, the written owner at 100, 200 and 400 members beside another of as many, each size on a fresh installation",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/write/family/copies.ts",
					original:
						'\t\t\t\t\t...joinedAtKey(\n\t\t\t\t\t\tw,\n\t\t\t\t\t\tsupply,\n\t\t\t\t\t\tname,\n\t\t\t\t\t\tm,\n\t\t\t\t\t\t{ name: changed.name, at: c1 },\n\t\t\t\t\t\tmapNonEmpty(family.group, (g, i) => ({\n\t\t\t\t\t\t\tfield: g.member,\n\t\t\t\t\t\t\tcolumn: defined(changed.group[i], "a copied key")\n\t\t\t\t\t\t}))\n\t\t\t\t\t),\n',
					replacement: "",
					why: "The copy write reaches its members by their copies alone, not at the changed owner's key: every member of every owner whose copy differs from the written owner's new value takes it, the other owner's n among them, so the put updates 2n member rows, reading both owners' members whole; the property fails at every size."
				}
			]
		}
	)
