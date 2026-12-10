/**
 * No statement reads a carrier before its fill (write/schedule/plan.ts planWrite): a carried bound input is filled first
 * among its own stratum's steps, and a stratum's share of a node the write DAG shares with a later stratum's reader of
 * the input is keyed only at its own statements' reads (lower/shapes/share/statements.ts keyedShares), never at that
 * reader's, evaluated in another state. Keyed at every read of the node, the share's key set read the input's carrier
 * in a stratum before its fill: metis's proctoring stop at grizzle 2e7857ff, a sequence of the stop's facts, each read
 * where the open sittings hold the call's, and the abandonment binding `acting`, carried since its two readers, refused
 * (BorrowRefused, statement 1, unit Learner, child unbound), the stop's statement reading the open sittings at keys it
 * read from `acting`'s carrier before its fill (FOUND V102, lane G-BORROWS); and where the abandonment bound `acting` to
 * the stop the stop's facts write, the fill 1e8e3e61 moved before the stop's statement to serve that key set died an
 * internal defect, its query reading Stop before the statement writing it (neon-cutover w-schedule#own-1).
 *
 * The box, exhausted: Sitting(child, n), Ended(child, n, step), Stop, Proctor and Stamp, each keyed (child, n) and open
 * in unit Learner at child; Open, derived, the sittings no end closes; a change, metis's stop: the stop's own facts,
 * the stop alone or the stop and its proctor (two statements' reads of Open, which the stratum shares), each at the
 * open sitting the call's parameters name, then, sequenced after them, the abandonment binding `acting` to the named
 * sitting or to the named stop, each open one's end, then its stamp a stratum after or not (two readers, `acting`
 * carried). Three axes: 8 cases.
 *
 * Oracle: the specification. The change compiles, every carrier a statement reads (its setting's current_setting) a
 * statement before it fills (set_config), every fill answers one `true` over its stashes and none of its carriers'
 * text (write/carriers/carriers.ts stashesOf), and no site goes unproved: every read of a Learner relation binds the
 * child.
 *
 * Features: each stop, each reader of `acting` and each binding of it.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { printStatement } from "#compiler/sql/print.ts"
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
		box: "metis's stop: the stop alone or with its proctor at the open sitting the call names, then the abandonment binding acting to it or to the stop just written there, its end alone or with its stamp after it, every relation in unit Learner at child",
		needs: {},
		situations: [
			"the stop alone, its event alone, the named sitting",
			"the stop alone, its event alone, the named stop",
			"the stop alone, its event and its stamp after it, the named sitting",
			"the stop alone, its event and its stamp after it, the named stop",
			"the stop and its proctor, its event alone, the named sitting",
			"the stop and its proctor, its event alone, the named stop",
			"the stop and its proctor, its event and its stamp after it, the named sitting",
			"the stop and its proctor, its event and its stamp after it, the named stop"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				const named = `${drawn.stopped}, ${drawn.acting}, ${drawn.bound}` as const
				c.note(named)
				const { statements, faults } = compiledOf(drawn)
				const filled = new Set<string>()
				for (const [at, statement] of statements.entries()) {
					const unfilled = Arr.filter([...carrierReads(statement.ast)], (name) => !filled.has(name))
					assert.deepEqual(
						unfilled,
						[],
						`statement ${at} (${statement.step.kind}) reads no carrier before its fill: ${named}`
					)
					for (const name of carrierFills(statement.ast)) {
						filled.add(name)
					}
					if (statement.step.kind === "carrier") {
						assert.ok(
							Str.includes("SELECT true FROM (")(
								Str.replaceAll("\n", " ")(printStatement(statement.ast))
							),
							`statement ${at}, a fill, answers one true over its stashes, none of its carriers' text: ${printStatement(statement.ast)}`
						)
					}
				}
				assert.deepEqual(faults, [], `no site goes unproved: ${named}`)
			}),
		oracle: {
			kind: "specification",
			name: "a statement reads a carrier's setting after the statement that sets it, and every read of a Learner relation binds the child"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/carriers/carriers.ts",
				original: "\t\t[target(lit.bool(true))],\n",
				replacement:
					'\t\t[target(call("current_setting", [lit.text("grizzle.__borrowed", types.text), lit.bool(true)]))],\n',
				why: "A fill answers a setting's text, as every fill answered its carriers' arrays, which the host reads as strings and drops."
			},
			{
				file: "packages/engine/src/lower/shapes/share/statements.ts",
				original: "\t\ttopoOrder(index.dag).filter((node) => read.has(node)),\n",
				replacement: "\t\ttopoOrder(index.dag),\n",
				why: "A stratum's share is keyed at every read of its node in the write DAG, as at 2e7857ff: the stop's statement reads the open sittings at acting's carrier, a stratum before its fill."
			}
		]
	})
