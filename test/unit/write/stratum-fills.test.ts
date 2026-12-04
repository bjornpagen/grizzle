/**
 * A stratum realized one statement after another reads its described members once, in its first statement, wherever
 * it fills any carrier from its start (write/schedule/plan.ts sequentialSteps): every member a later write would have
 * read inline is carried, filled by the one statement that fills every carrier of the stratum's start
 * (write/carriers/carriers.ts buildFillCarriers), so the stratum sends no more statements than before. A member read inline by a later statement
 * read the stratum's facts outside every unit again after its first statement had read them, so another call's commit
 * in between could make them true for it alone: metis's admitStudent, whose Person insert read the admitting service
 * account inline after the statement that filled its puts' carrier from it, was refused `gate unowned` (main's ruling:
 * never loosen `unowned`, lane GATE-PUT-2).
 *
 * The box: Account(subject, access), insert-only and in no unit, which another role inserts, the admitting fact; Person,
 * Mail (open) and Tag (open) in unit Person. A case's one stratum is a nonempty subset of an insert of Person, a put of Mail and a delete of a Tag,
 * each drawn through the account at the call's subject: 7 cases.
 *
 * Oracle: the specification. The stratum fills carriers in one statement where a put is among its actions, whose
 * three statements read its member, and in none otherwise: the statement count of the rule before, where a put's
 * member was carried and every other read inline (the budget); every write of a stratum that fills reads its member
 * through a carrier; and no site of the member is refused, the gate's among them.
 *
 * Features: an insert beside a put (admitStudent's shape), a delete beside a put, a stratum filling nothing.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { compiledOf, type Drawn, drawnGen } from "#test/unit/write/stratum-fills.fixtures.ts"

type Feature = "an insert beside a put" | "a delete beside a put" | "a stratum filling nothing"

export const aStratumReadsItsMembersOnceInItsFirstStatementAndSendsNoMoreStatements =
	property.exhaust(finite(drawnGen), {
		box: "an insert of Person, a put of Mail and a delete of a Tag, each subset in one stratum, each drawn through Account at the call's subject, insert-only and in no unit",
		needs: {},
		situations: [
			"an insert beside a put",
			"a delete beside a put",
			"a stratum filling nothing"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				const putting = drawn.includes("put Mail")
				if (putting && drawn.includes("insert Person")) {
					c.note("an insert beside a put")
				}
				if (putting && drawn.includes("delete Tag")) {
					c.note("a delete beside a put")
				}
				if (!putting) {
					c.note("a stratum filling nothing")
				}
				const { steps, faults } = compiledOf(drawn)
				const fills = Arr.filter(steps, (s) => s.kind === "fill")
				assert.equal(
					fills.length,
					putting ? 1 : 0,
					`${Arr.join(drawn, ", ")}: the stratum's fill statements, one where a put's member is carried, as before`
				)
				if (putting) {
					assert.deepEqual(
						Arr.flatMap(steps, (s) =>
							s.kind === "write" && s.input.kind === "described" ? [s.relation.name] : []
						),
						[],
						`${Arr.join(drawn, ", ")}: the writes reading their members inline after the stratum's first statement`
					)
				}
				assert.deepEqual(faults, [], `${Arr.join(drawn, ", ")}: the member's borrow faults`)
			}),
		oracle: {
			kind: "specification",
			name: "one fill statement where a put's member is carried, none otherwise; every member then carried; no borrow fault"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original:
					"\t\tif (inline !== undefined && (!filling || readsCarried(reads.node, carried))) {\n",
				replacement: "\t\tif (inline !== undefined) {\n",
				why: "A member is read inline by its own statement wherever it may be, as before: an insert beside a put reads the admitting account again after the put's carrier was filled from it, and the gate refuses it `unowned`, admitStudent's Person insert."
			},
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original:
					'\tif (isNonEmpty(fills)) {\n\t\tsteps.push({ kind: "fill", stratum, held: heldShares(fills), fills })\n',
				replacement:
					'\tfor (const fill of fills) {\n\t\tsteps.push({ kind: "fill", stratum, held: [], fills: [fill] })\n',
				why: "Each carrier filled from the stratum's start is a statement of its own: a member carried beside a put's adds a statement, past the stratum's budget."
			},
			{
				file: "packages/engine/src/write/carriers/carriers.ts",
				original: "\t\t\tast: withLeading(stashesOf(supply, origin, fills, stash), held),\n",
				replacement: "\t\t\tast: withLeading(stash(fills[0]), held),\n",
				why: "A fill statement fills its first carrier alone: every other carrier it fills is never filled, so the write reading it reads no row the call's gate held, and the gate refuses it."
			}
		]
	})
