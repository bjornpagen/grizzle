/**
 * A write whose rows sit in one unit at two places, their own key and the group of the row they reference, takes that
 * unit at both (analysis/isolation/borrows.ts memberBorrows): a put of a tagged arm's payload (test/support/laws/boxes.ts
 * runs), keyed by its own `id`, mirrored with its run's `id` at its `run`, both open in the unit their keys lead with
 * (test/support/open.ts opened, `id_integer`), reads its stored row at its input `id`, a lookup held under that unit, and
 * borrows the unit exclusively at the input `id`, at the old run that row holds, a key found under the very unit it
 * keys, and at the new run its input names. The call takes every lock in one borrow statement and its guard reads the
 * stored row again once they are taken (write/borrow/plan.ts guardedSites), so a run moved before then is refused
 * LookupMoved and the call runs again. The rule before it held no key found under the unit it keys a site, a cycle of
 * one when a held lookup's `under` was borrowed before the locks its rows key (580c94589b took every flight lock in one
 * statement), so the old run was no key and generate refused the put (test/schedules/laws/races-tagged-arms.test.ts,
 * never run past its install).
 *
 * The box: Run(id, stage) and Pay(id, run, amount), keyed by `id`, Pay's `run` a candidate key mirrored with the runs at
 * stage `s0`, both open in unit id_integer; one role writes both, its members a put of Pay and an insert of Run, the
 * rows the call states.
 *
 * Oracle: the borrow rules restated: no fault; id_integer borrowed exclusively at the input `id`, at the run the Pay row
 * held under id_integer at that `id` holds, and at the input `run`.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { putsOf, siteText, UNIT } from "#test/unit/program/isolation/one-unit-places.fixtures.ts"

/** A put of a row placed in one unit at its own key and at its run's borrows the unit at its key and at both runs. */
export const aPutOfARowPlacedInOneUnitAtItsKeyAndItsRunsBorrowsTheUnitAtBoth = property.exhaust(
	finite((s) => s.draw(element(["the put"] as const))),
	{
		box: "Run(id, stage) and Pay(id, run, amount) open in unit id_integer, Pay mirrored with the runs at s0; a put of Pay",
		needs: {},
		situations: [],
		check: () => () =>
			Effect.sync(() => {
				const puts = putsOf()
				assert.ok(puts.length > 0, "the put compiles a variant")
				for (const put of puts) {
					assert.deepEqual(
						Arr.map(put.faults, (f) => `${f.statement} ${f.relation} ${f.kind}`),
						[],
						"the put's faults"
					)
					assert.equal(put.mode, "exclusive", `the put borrows ${UNIT} exclusively`)
					assertThat(
						Arr.dedupe(Arr.map(put.unit, siteText)),
						setOf([
							"bound id=input.id",
							"bound id=input.run",
							`held Pay(id=input.id).run under ${UNIT}`
						]),
						`${UNIT}'s sites: the input id, the input run, and the run the stored row at the input id holds, held under ${UNIT}`
					)
					assert.deepEqual(
						put.guarded,
						["Pay"],
						"the guard reads the Pay row again once the locks are taken"
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "no fault; id_integer exclusive at the input id, the input run, and the run the Pay row held under id_integer at the input id holds; the guard reads Pay again"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\t\t\t: reads.flatMap((p) => lookupSite(at, reach, siteOf(member, p), heldBy(grouped)) ?? [])\n",
				replacement:
					"\t\t\t\t\t: reads.flatMap((p) => lookupSite(at, reach, siteOf(member, p), heldBy(grouped)) ?? []).filter((site) => !heldWithin(site).some((h) => sameLock(h.under, grouped.lock)))\n",
				why: "A key found under the very unit it keys is no site, the rule before the one-statement borrow: the old run the stored Pay row holds is no key of id_integer, and the put faults or moves that run's group unborrowed."
			},
			{
				file: "packages/engine/src/write/borrow/plan.ts",
				original: "\t\t\tconst held = heldUnder(site)[0]\n",
				replacement:
					'\t\t\tconst held = heldUnder(site).some((h) => h.under.kind === "unit" && lock.kind === "unit" && h.under.unit === lock.unit) ? undefined : heldUnder(site)[0]\n',
				why: "The guard reads again no lookup held under the very unit its borrow takes: Pay is read under id_integer before the locks, and a call that moved its run between that read and the lock goes unrefused, the old run's group borrowed at a run the row no longer holds."
			}
		]
	}
)
