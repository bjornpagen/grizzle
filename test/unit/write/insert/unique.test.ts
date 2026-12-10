/**
 * The host's refusal of overlapping additions under a range key, against a host interval model: enumerated additions,
 * each a booking of a room over a half-open range, are refused before any SQL with the range key's law exactly when two
 * of them hold one room over overlapping ranges, the witness one of those facts' key at the range key's fields;
 * adjacent ranges, and overlapping ranges in other rooms, are admitted. The range key is a candidate key, Booking's,
 * where every booking has an id and a reference of its own, so the primary key and the plain candidate key never decide;
 * or a primary key, Stay's, whose overlapping pair the INSERT would otherwise propose whole and meet at the exclusion
 * constraint as an unseen occupant, a concurrent commit, so a caller retrying it would retry forever.
 *
 * Features: a range candidate key, a range primary key, overlapping ranges in one room refused, adjacent ranges in one
 * room admitted, overlapping ranges in two rooms admitted.
 */

import { assert, assertVariant, deepEquals } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { statementLawId, lawNamesOf } from "#test/support/kernel/naming.ts"
import {
	additionsGen,
	bind,
	Booking,
	bookingRange,
	clash,
	Stay,
	U,
	type UniqueFeature
} from "#test/unit/write/insert/unique.fixtures.ts"

/**
 * Host normalization of a range key, a candidate or a primary key, refuses additions exactly when two hold one room over
 * overlapping ranges, before any SQL.
 *
 * Budget: 300 runs and 200 steered cases, what its suite stated before it became a property
 * (test/unit/write/insert/unique.test.ts:94 at 8cad5bce, its runs and its coverage's cases).
 */
export const hostNormalizationOfARangeKeyRefusesAdditionsExactlyWhenTwoHoldOneRoomOverOverlappingRangesBeforeAnySQL =
	property.explore(additionsGen, {
		needs: {},
		budget: { floor: 75, steered: 200 },
		situations: [
			"a range candidate key",
			"a range primary key",
			"overlapping ranges in one room refused",
			"adjacent ranges in one room admitted",
			"overlapping ranges in two rooms admitted"
		] satisfies ReadonlyArray<Reached<UniqueFeature>>,
		check:
			(_, c: Case<UniqueFeature>) =>
			({ keyed, bookings }) =>
				Effect.gen(function* () {
					c.note(keyed === "candidate" ? "a range candidate key" : "a range primary key")
					const stated = Arr.map(bookings, (b, i) => ({
						room: b.room,
						during: { start: b.start, end: b.end },
						ref: i + 1
					}))
					const pairs = Arr.flatMap(bookings, (a, i) =>
						Arr.map(bookings.slice(i + 1), (b) => [a, b] as const)
					)
					const clashing = Arr.filter(bookings, (a, i) =>
						Arr.some(bookings, (b, j) => i !== j && clash(a, b))
					)
					const bound = yield* bind(
						keyed === "candidate"
							? ChangeSet.empty(U).insert(
									Booking,
									Arr.map(stated, (s, i) => ({ id: i + 1, ...s }))
								)
							: ChangeSet.empty(U).insert(Stay, stated)
					)
					if (clashing.length === 0) {
						assertVariant(bound, "kind", "bound", "no two bookings of one room overlap")
						if (
							Arr.some(
								pairs,
								([a, b]) => a.room === b.room && (a.end === b.start || b.end === a.start)
							)
						) {
							c.note("adjacent ranges in one room admitted")
						}
						if (
							Arr.some(pairs, ([a, b]) => a.room !== b.room && a.start < b.end && b.start < a.end)
						) {
							c.note("overlapping ranges in two rooms admitted")
						}
						return
					}
					c.note("overlapping ranges in one room refused")
					assertVariant(bound, "kind", "invariant-rejected", "two bookings of one room overlap")
					assert.equal(
						bound.law,
						keyed === "candidate"
							? statementLawId(U, bookingRange)
							: lawNamesOf(U).primaryKeyLaw(Stay)
					)
					const witness = bound.witness
					assert.ok(
						Arr.some(clashing, (b) =>
							deepEquals(witness, {
								kind: "key",
								relation: keyed === "candidate" ? "Booking" : "Stay",
								values: { room: b.room, during: { start: b.start, end: b.end } }
							})
						),
						"the witness is one overlapping booking's key at the range key's fields"
					)
				}),
		oracle: { kind: "specification", name: "a host interval model of the range key" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/write/normalize.ts",
				original: "\t\t\t\tif (reach !== undefined && position(value.start) < reach) {",
				replacement: "\t\t\t\tif (reach !== undefined && position(value.start) <= reach) {",
				why: "Adjacent ranges in one room taken to overlap (runtime/write/normalize.ts, a range starting at the reach refused)."
			},
			{
				file: "packages/engine/src/runtime/write/normalize.ts",
				original: "\t\t\t\tif (reach === undefined || position(value.end) > reach) {",
				replacement: "\t\t\t\tif (reach === undefined) {",
				why: "The reach kept at the first range's end, never moved past it, so a range overlapping a later, longer one is admitted."
			},
			{
				file: "packages/engine/src/write/normalize/normalize.ts",
				original: "\tfor (const { object: check, pairs } of hostPaired(uniques)) {",
				replacement: "\tfor (const { object: check, pairs } of uniques.checks) {",
				why: "The host compares no pair at a range primary key: two facts at one room whose ranges overlap are both proposed, and the INSERT meets its own row at the exclusion constraint, read as a concurrent commit (adapter/outcomes/index.ts unseenOccupantRefusal), a TransientFailure a caller retries forever."
			}
		]
	})
