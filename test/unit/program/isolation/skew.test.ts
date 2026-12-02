/**
 * Each shape here is a real READ COMMITTED anomaly, and generate refuses each at the sites no borrow proves
 * (analysis/isolation/borrows.ts, docs/errors-and-concurrency.md "READ COMMITTED writes"), so none is served:
 *
 * - the exclusion shape: a booking of a room where no block of it is, and a block where no booking is, each a negation
 *   of the other relation at the room. At READ COMMITTED a booking and a block of one room at once both commit, a write
 *   skew on an absence. Each member's negation is an absence of a relation the role inserts, outside every unit, at a
 *   group by room no declared key holds;
 * - the sitting shape, QTI's learner in small: a Sitting started with the count of its Doc's Pools, then served each Pool
 *   of its Doc in a later statement, beside a Pool added to a Doc. At READ COMMITTED a Pool committed between a start's
 *   two statements leaves a Sitting that counts one Pool and is served two, a read of no one snapshot. The start's count
 *   and its reads of Pool are absences of a relation the role inserts, outside every unit, its later read of rows of no
 *   one group, and its Sitting is written before its last first read of a fact; the extension, reading Doc alone, is
 *   proven. Under the Doc's unit the same learner is proven (test/unit/live/certification.test.ts);
 * - the meeting shape: an arrival that records its caller came and that it met its friend where its friend came already.
 *   At READ COMMITTED two callers arriving at once, each awaiting the other, both come and neither meets the other, a
 *   write skew through a row written beside the read that misses the other's: the gate refuses the arrival's writes,
 *   which its read of Came is not joined with.
 *
 * Each shape's login compiles with no database, as generate compiles it (test/support/change-login.ts compiledMembers).
 *
 * Oracle: specification: each member's faults, exactly, in the order the borrow rules give them.
 *
 * Features: each shape.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import type { BorrowFault } from "#compiler/core/certificate.ts"
import {
	memberFaults,
	type SkewShape,
	skewShapeGen
} from "#test/unit/program/isolation/skew.fixtures.ts"

/** The faults of each member of each shape, by the specification. */
const expected: {
	readonly [S in SkewShape]: ReadonlyArray<readonly [string, ReadonlyArray<BorrowFault>]>
} = {
	exclusion: [
		[
			"book",
			[
				{ statement: 0, relation: "Blocked", kind: "absence", mode: "negated" },
				{
					statement: 0,
					relation: "Blocked",
					kind: "borrow",
					detail: "its group by room is neither a family's counted members nor a whole declared key"
				}
			]
		],
		[
			"block",
			[
				{ statement: 0, relation: "Booked", kind: "absence", mode: "negated" },
				{
					statement: 0,
					relation: "Booked",
					kind: "borrow",
					detail: "its group by room is neither a family's counted members nor a whole declared key"
				}
			]
		]
	],
	sitting: [
		["extend", []],
		[
			"start",
			[
				{ statement: 0, relation: "Pool", kind: "absence", mode: "counted" },
				{ statement: 0, relation: "Pool", kind: "absence", mode: "negated" },
				{ statement: 1, relation: "Pool", kind: "borrow", detail: "it reads rows of no one group" },
				{ statement: 1, relation: "Sitting", kind: "absence", mode: "negated" },
				{ statement: 1, relation: "Pool", kind: "absence", mode: "negated" },
				{ statement: 0, relation: "Sitting", kind: "gate", why: "early" }
			]
		]
	],
	meeting: [["arrive", [{ statement: 0, relation: "Came", kind: "gate", why: "unjoined" }]]]
}

/** Generate refuses each shape's anomalous members at exactly the sites no borrow proves. */
export const generateRefusesEachReadCommittedAnomalyAtExactlyTheSitesNoBorrowProves =
	property.exhaust(finite(skewShapeGen), {
		box: "the exclusion, sitting and meeting shapes, each one login compiled as generate compiles it",
		needs: {},
		situations: ["exclusion", "sitting", "meeting"] satisfies ReadonlyArray<Reached<SkewShape>>,
		check: (_, c: Case<SkewShape>) => (shape: SkewShape) =>
			Effect.sync(() => {
				c.note(shape)
				assert.deepEqual(
					memberFaults(shape),
					expected[shape],
					`the faults of the ${shape} shape's members`
				)
			}),
		oracle: {
			kind: "specification",
			name: "each anomalous member refused at its absences, its unsealed reads and its gate, exactly"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t} else if (!foundedGroups(member, p, at)) {\n",
				replacement: "\t\t} else if (false) {\n",
				why: "A read of a relation a role inserts, outside every unit, is admitted whatever it reads: the exclusion's negations and the start's count are served, a write skew and a read of no one snapshot."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t...(facts.some((p) => p.statement === statement && !(fed?.joined.has(groupAt(p)) ?? false))\n",
				replacement: "\t\t...(false\n",
				why: "The gate admits a write its statement's read of a fact is not joined with: the arrival is served, two callers each awaiting the other both come and neither meets the other."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\t...(lastFirst > statement ? (["early"] as const) : [])\n',
				replacement: "\t\t...([] as const)\n",
				why: "The gate admits a write before the call's last first read of a fact: the start's Sitting is inserted before it reads Pool again, and that fault is gone."
			}
		]
	})
