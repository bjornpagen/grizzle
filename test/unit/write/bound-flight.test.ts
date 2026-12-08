/**
 * A write binds each single statement of its flight once (write/program/artifact.ts UnboundStatement): a single
 * statement is placed unbound, the passes over the flight that rewrite a statement after it is placed, staging a
 * member slot two statements read into a carrier (write/program/slot-carriers.ts) and admitting a caller parameter
 * (write/program/admission.ts), rewrite it unbound, and the flight binds it as it settles; the flight whose facts its
 * borrows are proved from is never bound (write/program/compile.ts optimizedArtifact). A single statement was bound
 * where it was placed, again by each pass that rewrote it, and the whole flight was settled twice where it borrowed, so
 * a statement staged and admitted in a borrowing flight was bound five times. On metis's suite generate at grizzle
 * 0a6e28ed: 46 s of binding single statements where they were placed, 26 s more again in staging and 26 s in
 * admission, every borrowing flight's twice. The work is counted, never timed (test/support/kernel/calls.ts): the
 * calls of sql/emit.ts emitSelect, which binds a single statement alone (artifact.ts boundForm), every other
 * statement's whole text bound by emitText.
 *
 * The box: Item, Pick and Log of a box's ids, each keyed by its box and id, Item's and Pick's code a pattern PostgreSQL
 * checks beyond its base, all closed, or each box a unit whose items are mutable in it, which a call borrows, an item's
 * code a candidate key of its box's, so a put's displacing deletion and its insert read the items' slot, which is
 * staged. A case writes the call's own items, inserted, or in a unit deleted or put, or none, logs ids or not, and
 * picks into Pick by a query each stored item with the caller parameter `p` as its code, with its own code, or nothing,
 * beside its items in one stratum or sequenced after them.
 *
 * Oracle: the specification, one binding of each single statement the artifact sends: the calls of emitSelect are its
 * statements sent by their units.
 *
 * Features: a single statement admitted, a flight staging a slot, a borrowing flight, a flight of no single statement.
 */

import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { succeeded } from "#test/support/assert.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { slotCarriers } from "#test/support/slot-carriers.ts"
import { compiledFlight, flightGen } from "#test/unit/write/bound-flight.fixtures.ts"

type Situation =
	| "a single statement admitted"
	| "a flight staging a slot"
	| "a borrowing flight"
	| "a flight of no single statement"

/** A write binds each single statement of its flight once, wherever a pass rewrote it and however often its flight settles. */
export const aWriteBindsEachSingleStatementOfItsFlightOnceWhereverAPassRewroteItAndHoweverOftenItsFlightSettles =
	property.exhaust(finite(flightGen), {
		box: "the call's own items inserted, deleted, put or none, logged or not, and picks into Pick with the parameter, with their own codes or none, beside them or after them, over closed relations and in a unit",
		needs: { calls: callCounting },
		situations: [
			"a single statement admitted",
			"a flight staging a slot",
			"a borrowing flight",
			"a flight of no single statement"
		] satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (d) =>
			Effect.gen(function* () {
				const [compiled, counts] = yield* callCounts(
					Effect.sync(() => compiledFlight(d)),
					{ binds: { file: "packages/engine/src/sql/emit.ts", name: "emitSelect" } }
				)
				const artifact = succeeded(compiled).artifact
				const singles = Arr.filter(artifact.statements, (s) => s.text.kind === "parted")
				assert.equal(
					counts.binds,
					singles.length,
					`each single statement is bound once: ${Formatter.format(d)}`
				)
				const staged = new Set(slotCarriers(artifact).keys())
				if (
					Arr.some(singles, (s) => Arr.some(s.spec.paramSlots, (slot) => slot.kind === "admission"))
				) {
					c.note("a single statement admitted")
				}
				if (staged.size > 0) {
					c.note("a flight staging a slot")
				}
				if (Arr.some(artifact.statements, (s) => s.step.kind === "borrow")) {
					c.note("a borrowing flight")
				}
				if (singles.length === 0) {
					c.note("a flight of no single statement")
				}
			}),
		oracle: {
			kind: "specification",
			name: "one binding of each single statement the artifact sends"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/program/compile.ts",
				original: "\tconst facts = options.locks.facts(sentFlightOf(candidate.statements))\n",
				replacement: "\tconst facts = options.locks.facts(settled(candidate))\n",
				why: "The flight with no borrow is settled to read its facts, as at 0a6e28ed: every single statement is bound for the facts, then again in the artifact, and the property fails."
			},
			{
				file: "packages/engine/src/write/program/artifact.ts",
				original: "\tconst sent = boundForm(p.ast, p.names, p.text, binding)\n",
				replacement:
					"\tconst sent = (boundForm(p.ast, p.names, p.text, binding), boundForm(p.ast, p.names, p.text, binding))\n",
				why: "A statement is bound once more after it is bound, as each pass that rewrote it bound it at 0a6e28ed: the property fails."
			}
		]
	})
