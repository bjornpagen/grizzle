/**
 * No statement reads a carrier before its fill (write/schedule/plan.ts planWrite): a carried bound input is filled
 * before the first statement whose reads reach it, the steps of its own stratum or of one before. A stratum's share
 * holds a node the write DAG shares between its members and a later stratum's reader of the input at the keys every
 * read of it gives (lower/shapes/share/keys.ts), so the share's key set reads the input's carrier, and its statement,
 * run before the carrier's own stratum, read it before its fill: metis's proctoring stop at grizzle 2e7857ff, a
 * sequence of the stop's facts, each read where the open sittings hold the call's, and the abandonment binding
 * `acting`, carried since its two readers, refused (BorrowRefused, statement 1, unit Learner, child unbound), the stop's
 * statement reading the open sittings at keys it read from `acting`'s carrier before its fill (FOUND V102, lane
 * G-BORROWS).
 *
 * The box, exhausted: Sitting(child, n), Ended(child, n, step), Stop, Proctor and Stamp, each keyed (child, n) and open
 * in unit Learner at child; Open, derived, the sittings no end closes; a change, metis's stop: the stop's own facts,
 * the stop alone or the stop and its proctor (two statements' reads of Open, which the stratum shares), each at the
 * open sitting the call's parameters name, then, sequenced after them, the abandonment binding `acting` to the named
 * sitting, each open one's end, then its stamp a stratum after or not (two readers, `acting` carried). Two axes: 4
 * cases.
 *
 * Oracle: the specification. Every carrier a statement reads (its setting's current_setting) a statement before it
 * fills (set_config), and no site goes unproved: every read of a Learner relation binds the child.
 *
 * Features: each stop and each reader of `acting`; `acting` carried and filled before its own stratum.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { carrierFills, carrierReads } from "#test/support/carrier-reads.ts"
import {
	compiledOf,
	type Drawn,
	drawnGen,
	type Feature
} from "#test/unit/write/carrier-fill-order.fixtures.ts"

/** Every carrier a statement reads, a statement before it fills, however the write DAG shares a node across strata. */
export const noStatementReadsACarrierBeforeItsFillHoweverAShareKeysANodeTheWriteDagShares =
	property.exhaust(finite(drawnGen), {
		box: "metis's stop: the stop alone or with its proctor at the open sitting the call names, then the abandonment binding acting to it, its end alone or with its stamp after it, every relation in unit Learner at child",
		needs: {},
		situations: [
			"the stop alone, its event alone",
			"the stop alone, its event and its stamp after it",
			"the stop and its proctor, its event alone",
			"the stop and its proctor, its event and its stamp after it",
			"acting carried, filled before its own stratum"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				c.note(`${drawn.stopped}, ${drawn.acting}`)
				const { statements, faults } = compiledOf(drawn)
				const filled = new Set<string>()
				for (const [at, statement] of statements.entries()) {
					const unfilled = Arr.filter([...carrierReads(statement.ast)], (name) => !filled.has(name))
					assert.deepEqual(
						unfilled,
						[],
						`statement ${at} (${statement.step.kind}) reads no carrier before its fill: ${drawn.stopped}, ${drawn.acting}`
					)
					for (const name of carrierFills(statement.ast)) {
						filled.add(name)
					}
					const step = statement.step
					const own =
						step.kind === "carrier" && step.scope.kind !== "around" ? step.scope.stratum : undefined
					if (
						step.kind === "carrier" &&
						own !== undefined &&
						Arr.some(
							statements.slice(at + 1),
							(later) =>
								later.step.kind === "single" &&
								later.step.stratum < own &&
								Arr.some([...carrierReads(later.ast)], (name) => step.carriers.includes(name))
						)
					) {
						c.note("acting carried, filled before its own stratum")
					}
				}
				assert.deepEqual(faults, [], `no site goes unproved: ${drawn.stopped}, ${drawn.acting}`)
			}),
		oracle: {
			kind: "specification",
			name: "a statement reads a carrier's setting after the statement that sets it, and every read of a Learner relation binds the child"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original:
					"\t\t\tif (read !== undefined) {\n\t\t\t\thead += fillAt(read.input, head)\n\t\t\t}\n",
				replacement: "",
				why: "A share's key set's reads of a carried input fill nothing first, as at 2e7857ff: the stop's statement reads acting's carrier before its fill, in its own stratum, and no borrow proves its read of the open sittings."
			}
		]
	})
