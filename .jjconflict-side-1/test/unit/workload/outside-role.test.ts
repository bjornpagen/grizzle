/**
 * workload(role, programs) holds each program to a level of the role (program/input.ts levelSchema) and refuses one
 * that is not as that rule refuses it: a program over the role's base, which reads relations a role holding not every
 * relation of it whole does not hold, is OutsideRole naming the role and its base, the refusal the role's own compile
 * of that program states, never a MalformedDescription of its own.
 *
 * The role holds a drawn nonempty subset of the base's whole entries (schema/world.ts wholeEntriesOf), built as a
 * JavaScript caller builds it, and its workload holds one query over the base.
 *
 * Oracle: the specification (every whole entry held admits the program; any fewer is OutsideRole `wholeBase`).
 *
 * Features: a role holding the base whole, a role holding part of it.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite, subset } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
import { catchCompileError } from "#compiler/core/canonical.ts"
import { workload } from "#compiler/program/workload/value.ts"
import { roleBuilder, wholeEntriesOf } from "#compiler/schema/world.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import * as W from "#test/support/fixtures/api/work.ts"

/** Whether the drawn role holds the base whole, or only part of it. */
type HeldFeature = "the base whole" | "part of the base"

/** The base's whole entries, by name, in its record's order: what a role over it may hold. */
const entries = wholeEntriesOf(W.Work)

/** The names of the base's whole entries, in its record's order. */
const names = Rec.keys(entries)

/**
 * A workload over a role holding part of its base refuses a program over the base as OutsideRole, the role's own
 * refusal of it, and one over a role holding the base whole admits it.
 */
export const aWorkloadOverARoleHoldsAProgramOverItsBaseToTheRoleRefusingOneItHoldsNotWholeAsOutsideRole =
	property.exhaust(finite(subset(names, { min: 1, max: names.length })), {
		needs: {},
		situations: ["the base whole", "part of the base"] satisfies ReadonlyArray<
			Reached<HeldFeature>
		>,
		check: (_, c: Case<HeldFeature>) => (held) =>
			Effect.sync(() => {
				const reader = roleBuilder(
					W.Work,
					"reader",
					Rec.fromEntries(Arr.map(held, (name) => [name, entries[name]] as const)),
					{ writes: {}, contexts: [], scope: {} }
				)
				const built = catchCompileError(() => workload(reader, { accounts: W.accountsByPrefix }))
				if (held.length === names.length) {
					c.note("the base whole")
					succeeded(built, "a workload over a role holding its base whole")
					return
				}
				c.note("part of the base")
				const { reason } = refused(built, "OutsideRole")
				assert.equal(reason.role, "reader", "the role the program is outside of")
				assert.equal(reason.access.kind, "wholeBase", "the base the role holds not whole")
			}),
		oracle: {
			kind: "specification",
			name: "a program over a role's base is admitted where the role holds the base whole, else OutsideRole"
		},
		box: "every nonempty subset of Work's whole entries a role holds, a query over Work its workload's one program",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/workload/value.ts",
				original:
					'\tif (found !== undefined) {\n\t\torThrow(levelSchema(found.schema, built, builderLoc(label, ["programs", name])))\n',
				replacement:
					'\tif (found !== undefined) {\n\t\tif (!levelSchema(found.schema, built, builderLoc(label, ["programs", name])).ok) {\n\t\t\tthrow malformed(label, "a program over a level of the schema")\n\t\t}\n',
				why: "The level rule's refusal replaced by a MalformedDescription of the builder's own, the OutsideRole lost."
			}
		]
	})
