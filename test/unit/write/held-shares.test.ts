/**
 * A share that carried members of a stratum read copies of is held by the stratum's one fill statement
 * (write/schedule/plan.ts heldShares): evaluated once there, a MATERIALIZED CTE of the statement, which the share's own
 * fill and every member's fill after it read in the share's carrier's place (write/program/compile.ts, its fill step;
 * write/carriers/carriers.ts buildFillCarriers `leading`), so a member reading a share's carrier is filled beside the
 * share, no statement of its own. No fill reads a carrier its own statement fills, so every member reading a share's
 * carrier was filled by a statement of its own after the share's: metis's admitStudent, whose two put members are
 * copies of the share its first statement fills, re-cast each from the share's carrier by a statement that only
 * unnested it, two round trips of copying alone (FOUND GATE-PUT-2, its statements 3 and 4).
 *
 * The box: Account(subject, access), insert-only and in no unit, which another role inserts, the admitting fact;
 * Person (insert-only), Mail and Post (open, of one heading) in unit Person. A case's one stratum is a put of Mail; a
 * put of Post whose member is the very query of Mail's (`same`, so the two members are copies of one share), one of a
 * parameter of its own (`other`), or none; and an insert of Person or none; each drawn through the account at the
 * call's subject: 6 cases.
 *
 * Oracle: the specification. The stratum fills every carrier in one statement, which fills the share and both puts'
 * members, holding the share, exactly where the two members are its copies, and fills the members alone otherwise;
 * that statement reads Account once a query, a share once for all its copies: once for Mail's member, and Post's where
 * it is a copy of Mail's, once more for Post's of its own, once more for the insert's; no other statement reads it; and
 * no site of a member is refused, the gate's among them.
 *
 * Features: two puts' members copies of one share, two puts' members each a query of its own, an insert beside a share.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Order } from "effect"
import type { CarrierFill } from "#compiler/write/schedule/plan.ts"
import {
	compiledOf,
	type Drawn,
	drawnGen,
	drawnName
} from "#test/unit/write/held-shares.fixtures.ts"

type Feature =
	| "two puts' members copies of one share"
	| "two puts' members each a query of its own"
	| "an insert beside a share"

/** A carrier a fill statement fills, as a message names it: a share's, of its copies, or a member's, of its relation. */
const filled = (fill: CarrierFill): string =>
	fill.kind === "share" ? `share of ${fill.share.copies.length} copies` : `member ${fill.relation}`

export const aShareCarriedMembersReadIsHeldInTheStratumsOneFillStatementAndReadOnce =
	property.exhaust(finite(drawnGen), {
		box: "a put of Mail, a put of Post of Mail's very member, of its own or none, and an insert of Person or none, in one stratum, each drawn through Account at the call's subject, insert-only and in no unit",
		needs: {},
		situations: [
			"two puts' members copies of one share",
			"two puts' members each a query of its own",
			"an insert beside a share"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				const name = drawnName(drawn)
				const sharing = drawn.post === "same"
				if (sharing) {
					c.note("two puts' members copies of one share")
					if (drawn.insert) {
						c.note("an insert beside a share")
					}
				}
				if (drawn.post === "other") {
					c.note("two puts' members each a query of its own")
				}
				const { steps, accountReads, faults } = compiledOf(drawn)
				const fills = Arr.flatMap(steps, (s) => (s.kind === "fill" ? [s] : []))
				assert.equal(fills.length, 1, `${name}: the stratum's fill statements`)
				for (const fill of fills) {
					const expected: ReadonlyArray<string> = [
						...(sharing ? ["share of 2 copies"] : []),
						"member Mail",
						...(drawn.post === "none" ? [] : ["member Post"]),
						...(drawn.insert ? ["member Person"] : [])
					]
					assert.deepEqual<ReadonlyArray<string>>(
						Arr.sort(Arr.map(fill.fills, filled), Order.String),
						Arr.sort(expected, Order.String),
						`${name}: the carriers the stratum's fill statement fills`
					)
					const shares = Arr.flatMap(fill.fills, (f) => (f.kind === "share" ? [f.share] : []))
					assert.ok(
						fill.held.length === shares.length &&
							Arr.every(fill.held, (share, i) => share === shares[i]),
						`${name}: the fill statement holds every share it fills, ${fill.held.length} of ${shares.length}`
					)
				}
				assert.deepEqual(
					Arr.map(
						Arr.filter(accountReads, (a) => a.carrier),
						(a) => a.reads
					),
					[(drawn.post === "other" ? 2 : 1) + (drawn.insert ? 1 : 0)],
					`${name}: the fill statement's reads of Account, once a query, a share once for all its copies`
				)
				assert.deepEqual(
					Arr.filter(accountReads, (a) => !a.carrier && a.reads !== 0),
					[],
					`${name}: the stratum's other statements reading Account`
				)
				assert.deepEqual(faults, [], `${name}: the member's borrow faults`)
			}),
		oracle: {
			kind: "specification",
			name: "one fill statement, holding the share exactly where the puts' members are its copies; Account read there once a query, nowhere else; no borrow fault"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original: "\t\t\t? [fill.share]\n",
				replacement: "\t\t\t? []\n",
				why: "No share is held: the fill statement fills the share and the members reading copies of it, each member's copy lowered again rather than read from the share's one evaluation, and it holds none of the shares it fills."
			},
			{
				file: "packages/engine/src/write/schedule/plan.ts",
				original:
					"\tif (isNonEmpty(fills)) {\n\t\tsteps.push({ kind: \"fill\", stratum, held: heldShares(fills), fills })\n",
				replacement:
					"\tfor (const fill of fills) {\n\t\tsteps.push({ kind: \"fill\", stratum, held: [], fills: [fill] })\n",
				why: "Each carrier filled from the stratum's start is a statement of its own: the puts' members, copies of one share, are each re-cast from the share's carrier by a statement of their own, admitStudent's statements 3 and 4, two round trips past the stratum's one fill statement."
			},
			{
				file: "packages/engine/src/write/program/compile.ts",
				original: "\t\t\t\t\t\tsharing.carry(share, { kind: \"enclosing\", name, columns })\n",
				replacement: "",
				why: "A held share's CTE is built but never read: the share's fill and each member's copy of it lower the share again, so the fill statement reads Account more often than the once its one query asks."
			},
			{
				file: "packages/engine/src/write/carriers/carriers.ts",
				original:
					"\t\t\tast: withLeading(isNonEmpty(rest) ? crossed() : stash(only), held),\n",
				replacement: "\t\t\tast: isNonEmpty(rest) ? crossed() : stash(only),\n",
				why: "The fill statement's WITH leaves out its held shares' CTEs, which its fills read in their carriers' place: the statement reads the share from a name it never defines, and Account in none of its CTEs."
			}
		]
	})
