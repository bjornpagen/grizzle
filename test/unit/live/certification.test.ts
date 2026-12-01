/**
 * The borrows stay put: what a login's served writes borrow is decided by their writes alone, so the live source a
 * login's reads install over their footprint tables (the publication and the replica identity its plan asks for)
 * changes no borrow. Over the QTI-shaped learner (the isolation oracle's sitting shape,
 * test/support/pg/isolation/support/shapes.ts: an importer writing a Doc and its Pools, a learner starting a Sitting by
 * reading the Doc's group, or naming every value of it) and the platform fixture (test/support/fixtures/api/platform.ts,
 * its billing role's served workload), each drafted as `grizzle generate` drafts it from the empty snapshot
 * (cli/generate.ts draftSchema):
 *
 * - the installation's borrows (its lock order and what its roles may write, deploy/snapshot/types.ts SnapshotDerived
 *   `borrows`) and every served write's borrows, under a drawn set of the login's reads, are the ones they are under
 *   no read at all, where no table is a live source;
 * - the draft with no read plans no live table (its snapshot's live plan is empty), and the sitting shape's draft with
 *   reads plans exactly the relations its reads match as footprint tables, so the two drafts borrow over installations
 *   that differ by their live source, and the first property is not met by two equal drafts. The platform's reads run
 *   through derived relations, whose footprints the live suites judge; here their draft is held to the borrows alone.
 *
 * The oracle is the borrow rules' proof without the live source: the same logins' draft with every read left out,
 * whose workloads hold their writes alone, and whose roles, privileges and writes are the drawn draft's.
 *
 * Reads drawn: for the sitting shape, a drawn set of reads over its four relations (a Doc by its node, a Doc's Pools,
 * a Doc's Sittings, a Sitting's Served rows, every Doc), served to a reader of its own login, which holds every relation
 * whole and writes nothing, and serves nothing in the draft without reads; for the platform, a drawn subset of the
 * billing workload's reads, its billing role and login built again over the same schema.
 *
 * The live source is a publication and a replica identity, and the borrow rules read neither: their installation holds
 * the law model's facts and what the roles may write alone (program/isolation/borrows.ts installedBorrows), so no field
 * of it can carry a read, a bug that couples a borrow to the reads is unrepresentable, and a borrow rule's bug moves
 * both drafts alike. The bug this file can catch is the one that would make its first property hold of two equal
 * drafts: a live plan without the reads' footprint tables.
 *
 * Features: each fixture, a role whose writes borrow a lock, one whose writes borrow none, a live table a role writes,
 * no read kept, a read kept.
 */

import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { subset } from "@bjornpagen/testing/gen"
import { type Case as CaseOf, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import {
	caseGen,
	certificationSituations,
	draftOf,
	type Feature,
	platformBillingReads,
	sittingFootprint
} from "#test/unit/live/certification.fixtures.ts"

/**
 * What a login's served writes borrow is the same with the live source of any reads as with none, for the QTI-shaped
 * learner and the platform.
 *
 * Budget: its rotating stream runs its suite's 12 independent cases from before the conversion (unit/live/certification,
 * Vitest at grizzle 4ca3036a); its space is aimed at each of its situations (caseGen), so its steered phase is one case
 * per situation, derived.
 */
export const theBorrowsOfALoginsServedWritesAreTheSameWithTheLiveSourceOfAnyReadsAsWithNoneForTheQTIShapedLearnerAndThePlatform =
	property.explore(caseGen, {
		needs: {},
		situations: certificationSituations satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, notes: CaseOf<Feature>) => (c) =>
			Effect.gen(function* () {
				notes.note(c.fixture.kind === "platform" ? "the platform" : "the sitting shape")
				const platformReads = notes.draw(
					subset(platformBillingReads, { min: 0, max: platformBillingReads.length })
				)
				const withTriggers = yield* draftOf(c, platformReads, true)
				const without = yield* draftOf(c, platformReads, false)
				notes.note(Arr.isReadonlyArrayNonEmpty(withTriggers.kept) ? "a read kept" : "no read kept")
				assert.deepEqual(
					withTriggers.borrows,
					without.borrows,
					`the installation borrows as it does with no live source\n${Formatter.format(c)}`
				)
				for (const [role, locks] of without.locks) {
					assert.deepEqual(
						withTriggers.locks.get(role),
						locks,
						`every served write of ${role} borrows as it does with no live source\n${Formatter.format(c)}`
					)
				}
				assert.deepEqual([...without.live], [], "a draft with no read plans no live table")
				if (c.fixture.kind === "sitting") {
					unorderedEqual(
						[...withTriggers.live],
						Arr.dedupe(Arr.map(c.sitting, (read) => sittingFootprint[read])),
						"the sitting shape's draft with reads plans exactly the relations its reads match"
					)
				}
				for (const locks of withTriggers.locks.values()) {
					notes.note(
						Arr.some(locks, (l) => Arr.isReadonlyArrayNonEmpty(l.borrows))
							? "a role whose writes borrow a lock"
							: "a role whose writes borrow none"
					)
				}
				for (const writes of withTriggers.writes.values()) {
					if (Arr.some(writes, (relation) => withTriggers.live.has(relation))) {
						notes.note("a live table a role writes")
					}
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the borrow rules' proof over the same logins' draft with no read, which holds no live source"
		},
		budget: { floor: 3, steered: certificationSituations.length },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/workload/compile.ts",
				original:
					"\t\ttables: [...tables]\n\t\t\t.toSorted(([a], [b]) => compareStrings(a, b))\n\t\t\t.map(([relation, fields]) => ({ relation, routes: [...fields].toSorted(compareStrings) }))\n",
				replacement: "\t\ttables: []\n",
				why: "The live plan holds no footprint table whatever the reads (program/workload/compile.ts livePlanOf), so the drafts with and without reads install the same tables; the sitting shape's draft with reads fails the footprint property."
			}
		]
	})
