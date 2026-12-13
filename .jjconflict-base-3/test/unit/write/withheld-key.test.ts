/**
 * An insert's withheld verdict rows hold the request's key, never one read off the stored row (write/insert/protocol.ts
 * `withheld`), so a read of the statement's rows at that key binds the call's own values, which the unit's borrow
 * proves. qti-pie design T's catOpen, cut down: a take of a sitting, then its start, sequenced after it, the sitting's
 * moment and first visit inserted, each a plain INSERT under the learner's unit that withholds a request a stored row
 * holds the key of (statement.ts Arbitration `plain`), and the visit read back in the same statement, joined with the
 * session the take wrote at the visit's key. With the withheld key read off the stored row, the read-back's read of
 * TestSession bound a column of the statement's own rows that no borrow proves, and generate refused catOpen
 * BorrowRefused (statement 2, TestSession, unit Learner, child unbound) at P6 before its fix (f93b55a0); found by
 * bisecting design T's laws (none needed) and then its program.
 *
 * The box, exhausted: the start with its read-back of the visit it entered, or without. Oracle: the specification:
 * every read of a Learner relation binds the child, no site goes unproved.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { faultsOf, type Form, formGen } from "#test/unit/write/withheld-key.fixtures.ts"

/** A read back of an insert's rows at their key binds the call's own values, the request's key, under the unit's borrow. */
export const aReadBackOfAPlainInsertsRowsAtTheirKeyBindsTheRequestsKeyWhichTheUnitsBorrowProves =
	property.exhaust(finite(formGen), {
		box: "qti-pie design T's catOpen cut down: a take, then a start inserting a moment and a visit under the learner's unit, with or without its read-back of the visit joined with the session at the visit's key",
		needs: {},
		situations: ["read back", "no read-back"] satisfies ReadonlyArray<Reached<Form>>,
		check: (_, c: Case<Form>) => (form: Form) =>
			Effect.sync(() => {
				c.note(form)
				assert.deepEqual(faultsOf(form), [], `no site goes unproved: ${form}`)
			}),
		oracle: {
			kind: "specification",
			name: "every read of a Learner relation binds the child"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\t\t\tif (body.onConflict.kind !== "none") {\n',
				replacement: "\t\t\tif (true) {\n",
				why: "A plain INSERT's RETURNING carries no binding, as before: the verdict, which reads the INSERT's rows alone, holds a key no borrow proves, and the read-back of the visit at it is refused BorrowRefused at TestSession."
			},
			{
				file: "packages/engine/src/write/insert/protocol.ts",
				original:
					"\t\t\t\t\tconst out = (f: LawField): Expr => (keyed(f) ? request(f) : stored(f))\n",
				replacement: "\t\t\t\t\tconst out = (f: LawField): Expr => stored(f)\n",
				why: "A withheld verdict row's key read off the stored row, as at P6 before f93b55a0's fix: the read-back reads TestSession at a column of the statement's own rows, statement 2 binding no child of unit Learner, the BorrowRefused design T's catOpen met."
			}
		]
	})
