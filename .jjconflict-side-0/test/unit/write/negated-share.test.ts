/**
 * A derived relation whose rows an existence test keeps (a semi or an anti join over stored relations), which a write's
 * single statement holds as one part for the members that read it, is computed at the keys its readers read it at
 * (lower/shapes/share/keys.ts Lookups: an existence test whose sides an index reads is itself read at keys, its rows its
 * left side's, its test a probe at each row's pair values), never whole: qti-pie's ledger evaluationGraded held its
 * pending applications, every learner's demands with no processed attempt and no evaluation, anti-joined whole in one
 * MATERIALIZED part, for three members that each read them at the call's own rows; O(the table) where the bound is
 * O(the call's keys) probes, and the one site left between the READ COMMITTED flip and none of qti-pie's members
 * refused (RCFLIP's census of qti-pie ae1c5a38, evaluationGraded's nine key sites, all of that part).
 *
 * The box, exhausted: the pending applications read by two members (an evaluation's and a feedback's) or three (a
 * decline's too), each meeting them at its call rows by shared variables or, as qti-pie's do, its instant by an
 * equality.
 *
 * Oracle: specification, the demands read once, in one part that reads them LATERAL per key of its key set.
 *
 * Features: by shared variables; by an equality of the instant.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	boxGen,
	demandParts,
	demandReads,
	type Meeting,
	statementsOf
} from "#test/unit/write/negated-share.fixtures.ts"

/** A derived relation an anti join keeps, which a write's members read at their call rows, is held at their keys. */
export const aDerivedRelationAnAntiJoinKeepsIsHeldAtItsReadersKeysNeverWhole = property.exhaust(
	finite(boxGen),
	{
		needs: {},
		situations: ["by shared variables", "by an equality of the instant"],
		check: (_, k: Case<Meeting>) => (box) =>
			Effect.sync(() => {
				k.note(box.meeting)
				const statements = statementsOf(box)
				const sql = Arr.join(
					Arr.map(statements, (s) => s.text),
					"\n"
				)
				assert.equal(
					Arr.reduce(statements, 0, (n, s) => n + demandReads(s.bound)),
					1,
					`${box.readers} members reading the pending applications ${box.meeting}: the demands read once\n${sql}`
				)
				const parts = demandParts(statements)
				assert.deepEqual(
					Arr.map(parts, (p) => p.keptByKeys),
					[true],
					`${box.readers} members reading the pending applications ${box.meeting}: one part holds them, read LATERAL per key of its key set (${Arr.join(
						Arr.map(parts, (p) => p.name),
						", "
					)})\n${sql}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the demands read once, in one part that reads them LATERAL per key of its key set"
		},
		box: "the pending applications, demands no processed attempt or evaluation is of, read by two members or three, each at its call rows by shared variables or by an equality of the instant",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original:
					'\t\t\t\tcase "SemiJoin":\n\t\t\t\tcase "AntiJoin":\n\t\t\t\tcase "MarkJoin":\n\t\t\t\t\treturn this.readByLookup(node.left) && this.readByLookup(node.right)\n',
				replacement:
					'\t\t\t\tcase "SemiJoin":\n\t\t\t\tcase "AntiJoin":\n\t\t\t\tcase "MarkJoin":\n\t\t\t\t\treturn false\n',
				why: "An existence test is never read at keys by an index lookup, as before: the part holding the pending applications computes them whole, every learner's demands anti-joined, for readers that each read them at the call's rows."
			}
		]
	}
)
