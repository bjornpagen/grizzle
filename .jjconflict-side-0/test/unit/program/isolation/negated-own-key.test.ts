/**
 * A rule's negation of the relation its ChangeSet inserts, at the key the inserted row stands at, is the insert's
 * arbitration, which PostgreSQL's unique check decides: a row another call inserts there meanwhile meets the insert's
 * arbiter, which waits for that call's commit and meets the row, an exact repeat, so the call changes nothing, as it
 * would in the serial order where that call ran first. A negation at another key is an absence no unique check
 * decides, which another call's insert of that key can change (the write skew of two calls each inserting where the
 * other's key is absent), so it stays a negated read: Hour, in no declared unit, sits in its derived unit at its whole
 * key, and a read of its row there is a group of its own (analysis/isolation/borrows.ts groupOf, lane GROUP-LOCK-3), so
 * the census borrows that unit exclusively at the negated key and at the key of the row it inserts, as every served
 * insert of Hour borrows the key it makes, and a call inserting at the negated key waits for it. `r.not` lowers to a
 * NOT EXISTS over a derived table of the relation, whose FROM stands in the probe the NOT EXISTS opens
 * (program/isolation/extract.ts Context `probe`), and the probe is the insert's arbitration only where it binds no
 * field to another value than the insert proposes there (agreesWithProposals). Before, a derived table's sources stood
 * in no probe, so den's census, the insert into Hour of the hour its request names where Hour holds no such row
 * (test/pg/served/empty-level.fixtures.ts), was refused "a negated read of a relation a role inserts, outside every
 * unit" (suite B5, lane ABSENCE-NEG).
 *
 * The box: den's census of Hour(at, bell), insert-only and in no declared unit, its negation at the inserted row's key
 * or at another, compiled as generate compiles it.
 *
 * Oracle: the specification: no fault either way; at the row's own key no lock, the arbitration sealing the negation;
 * at another key Hour's derived unit borrowed exclusively in flight at the negated key and at the inserted row's.
 *
 * Features: each negation.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { Borrow, KeySite } from "#compiler/core/certificate.ts"
import { compiledMembers } from "#test/support/change-login.ts"
import {
	censusLogin,
	type Negated,
	negatedGen
} from "#test/unit/program/isolation/negated-own-key.fixtures.ts"

/** Hour's derived unit at the key `at` names and the bell the request names, each a parameter of the census. */
const hourAt = (at: string): KeySite => ({
	kind: "bound",
	keys: [
		[
			{ field: "at", source: { kind: "param", name: at } },
			{ field: "bell", source: { kind: "param", name: "hourBell" } }
		]
	]
})

/** The census's borrows, by the specification: none at the row's own key; at another, Hour's at both keys. */
const expected = (negated: Negated): ReadonlyArray<Borrow> =>
	negated === "the inserted row's own key"
		? []
		: [
				{
					lock: { kind: "rows", relation: "Hour" },
					mode: "exclusive",
					at: "flight",
					keys: [hourAt("hourAt"), hourAt("otherAt")]
				}
			]

/** A negation of the inserted relation at the inserted row's key is its arbitration; at another key, an absence. */
export const aNegationOfTheInsertedRelationAtTheInsertedRowsKeyIsItsArbitrationAndAtAnotherKeyAnAbsence =
	property.exhaust(finite(negatedGen), {
		box: "den's census of Hour(at, bell), insert-only and in no declared unit, its negation at the inserted row's key or at another, compiled as generate compiles it",
		needs: {},
		situations: [
			"the inserted row's own key",
			"another key of the relation"
		] satisfies ReadonlyArray<Reached<Negated>>,
		check: (_, c: Case<Negated>) => (negated: Negated) =>
			Effect.sync(() => {
				c.note(negated)
				const members = compiledMembers(censusLogin(negated))
				assert.deepEqual(
					Arr.flatMap(members, ({ entry }) => entry.compiled.locks.faults),
					[],
					`the census's faults negating Hour at ${negated}`
				)
				assert.deepEqual<ReadonlyArray<Borrow>>(
					Arr.flatMap(members, ({ entry }) => entry.compiled.locks.borrows),
					expected(negated),
					`the census's borrows negating Hour at ${negated}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "no fault; a negation at the inserted row's key sealed by the insert's arbitration with no lock, at another key Hour's derived unit borrowed at both keys"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t\t\t\t\t\tsource.lateral !== false ? here : { ...here, scope: enclosing },\n",
				replacement:
					"\t\t\t\t\t\t\t\tsource.lateral !== false ? { ...here, probe: undefined } : { ...here, probe: undefined, scope: enclosing },\n",
				why: "A derived table's sources stand in no probe, as before: the census's NOT EXISTS over the derived table of Hour is a negated read no arbitration seals, and the own key's case borrows Hour's derived unit where no lock is needed."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\t\t\treturn at === undefined || sameBinding(at.by, b.by)\n",
				replacement: "\t\t\t\t\treturn true\n",
				why: "A probe of the inserted relation is its arbitration at any key: the negation at another key is sealed as an arbitration no unique check decides, and that case borrows no lock at the negated key, so another call's insert there is never waited for."
			}
		]
	})
