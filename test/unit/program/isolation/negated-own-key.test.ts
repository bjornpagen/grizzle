/**
 * A rule's negation of the relation its ChangeSet inserts, at the key the inserted row stands at, is the insert's
 * arbitration, which PostgreSQL's unique check decides: a row another call inserts there meanwhile meets the insert's
 * arbiter, which waits for that call's commit and meets the row, an exact repeat, so the call changes nothing, as it
 * would in the serial order where that call ran first. A negation at another key is an absence no unique check
 * decides, which another call's insert of that key can change (the write skew of two calls each inserting where the
 * other's key is absent), so it stays a negated read outside every unit. `r.not` lowers to a NOT EXISTS over a derived
 * table of the relation, whose FROM stands in the probe the NOT EXISTS opens (program/isolation/extract.ts Context
 * `probe`), and the probe is the insert's arbitration only where it binds no field to another value than the insert
 * proposes there (agreesWithProposals). Before, a derived table's sources stood in no probe, so den's census, the insert
 * into Hour of the hour its request names where Hour holds no such row (test/pg/served/empty-level.fixtures.ts), was
 * refused "a negated read of a relation a role inserts, outside every unit" (suite B5, lane ABSENCE-NEG).
 *
 * The box: den's census of Hour(at, bell), insert-only and in no unit, its negation at the inserted row's key or at
 * another, compiled as generate compiles it.
 *
 * Oracle: the specification: at the row's own key every site is proven; at another key the member's faults are the
 * negated read of Hour and the gate of its insert, which no arbitration then seals, as on main before this rule.
 *
 * Features: each negation.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { compiledMembers } from "#test/support/change-login.ts"
import {
	censusLogin,
	type Negated,
	negatedGen
} from "#test/unit/program/isolation/negated-own-key.fixtures.ts"

/** A negation of the inserted relation at the inserted row's key is its arbitration; at another key, an absence. */
export const aNegationOfTheInsertedRelationAtTheInsertedRowsKeyIsItsArbitrationAndAtAnotherKeyAnAbsence =
	property.exhaust(finite(negatedGen), {
		box: "den's census of Hour(at, bell), insert-only and in no unit, its negation at the inserted row's key or at another, compiled as generate compiles it",
		needs: {},
		situations: [
			"the inserted row's own key",
			"another key of the relation"
		] satisfies ReadonlyArray<Reached<Negated>>,
		check: (_, c: Case<Negated>) => (negated: Negated) =>
			Effect.sync(() => {
				c.note(negated)
				const faults = Arr.flatMap(
					compiledMembers(censusLogin(negated)),
					({ entry }) => entry.compiled.locks.faults
				)
				assert.deepEqual(
					Arr.map(faults, (f) => `${f.relation}|${f.kind}|${f.kind === "absence" ? f.mode : "-"}`),
					negated === "the inserted row's own key" ? [] : ["Hour|absence|negated", "Hour|gate|-"],
					`the census negating Hour at ${negated}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a negation at the inserted row's key the insert's arbitration, at another key an absence"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\t\t\t\t\t\tsource.lateral ? here : { ...here, scope: enclosing },\n",
				replacement:
					"\t\t\t\t\t\t\t\tsource.lateral ? { ...here, probe: undefined } : { ...here, probe: undefined, scope: enclosing },\n",
				why: "A derived table's sources stand in no probe, as before: the census's NOT EXISTS over the derived table of Hour is a negated read outside every unit, and the own key's case faults."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\t\t\treturn at === undefined || sameBinding(at.by, b.by)\n",
				replacement: "\t\t\t\t\treturn true\n",
				why: "A probe of the inserted relation is its arbitration at any key: the negation at another key is sealed as an arbitration no unique check decides, and that case's fault is gone."
			}
		]
	})
