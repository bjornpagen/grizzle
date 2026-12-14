/**
 * EvalPlanQual against grizzle's own writes (PostgreSQL 19, READ COMMITTED): a statement that waits on a row another
 * transaction changes re-reads only that row once the other commits, every other relation it joins still at its own
 * snapshot (RESEARCH-B probe P3). A row two calls write under two units, an Item's own score under Item(id) and its copy
 * and hidden slot under its owner's Owner(owner), is the one place two served calls meet at a row without meeting at a
 * lock first, so a write there must decide nothing from a stored row it read before its wait.
 *
 * The shape (epq.fixtures.ts): Owner(owner, v, items) counting Item(id, owner, score, cv), cv its owner's v; each
 * relation mutable, in a unit at its own key. Each witness races `score`, item 5's score put to 99, against a rival that
 * writes item 5's row under owner 1's unit: a recolor of the owner (the copy write), a delete of item 3 beside a put of
 * item 4 (the merged write, item 5 redrawn), a recolor beside a put of item 4 (the copies merged with the put), and a
 * delete of the owner whole (the unit delete). Either call goes first and stays open while the other runs.
 *
 * Every write of an item, its own put among them, borrows its owner's unit and the item keys of its group exclusively
 * (analysis/isolation/borrows.ts memberBorrows), so the second call waits on the first's advisory lock, before its
 * snapshot, and never on a row: no statement of a served write is ever re-read by EvalPlanQual against another's. A call
 * refused as a concurrent change (40Z01, a new member of the group its borrow statement did not lock) is run again, as
 * the runtime runs it.
 *
 * Oracle: specification, serializability: the race leaves the state, and each call the outcome, that the two calls run
 * one after the other in the order they committed leave; and the second call waits on an advisory lock or on nothing,
 * never on a row.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite, element } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type EpqFeature,
	epqTemplates,
	runWitness,
	witnessesOf
} from "#test/pg/isolation/epq.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** Two calls that write one item's row under two units, raced, leave what they leave run one after the other. */
export const twoCallsThatWriteOneRowUnderTwoUnitsLeaveWhatTheyLeaveRunOneAfterTheOther =
	property.exhaust(
		finite((s) => s.draw(element(witnessesOf()))),
		{
			box: "item 5's score put beside each rival writing item 5's row under its owner's unit, either one first",
			needs: {
				byId: Substrate.fresh(epqTemplates["by id"]),
				byIdSerial: Substrate.fresh(epqTemplates["by id"]),
				byOwner: Substrate.fresh(epqTemplates["by id and owner"]),
				byOwnerSerial: Substrate.fresh(epqTemplates["by id and owner"])
			},
			situations: [
				"keyed by id",
				"keyed by id and owner",
				"rival recolor",
				"rival dropAndScore",
				"rival recolorAndScore",
				"rival dropOwner",
				"rival append",
				"waited on advisory",
				"score first",
				"rival first"
			] satisfies ReadonlyArray<Reached<EpqFeature>>,
			check:
				({ byId, byIdSerial, byOwner, byOwnerSerial }, c: Case<EpqFeature>) =>
				(w) =>
					Effect.gen(function* () {
						const r = yield* w.keyed === "by id" ? byId : byOwner
						const s = yield* w.keyed === "by id" ? byIdSerial : byOwnerSerial
						yield* runWitness(
							{ shape: r.value, substrate: r.substrate },
							{ shape: s.value, substrate: s.substrate },
							w,
							(f) => c.note(f)
						)
					}),
			oracle: {
				kind: "specification",
				name: "serializability: the race's state and outcomes are the two calls' run one after the other in commit order"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/write/borrow/function.ts",
					original: '\t\t\t\t\tresult: call("pg_advisory_xact_lock", [atWalk(idsParam)])',
					replacement: '\t\t\t\t\tresult: call("pg_advisory_xact_lock_shared", [atWalk(idsParam)])',
					why: "Every borrow taken shared: two writers of item 5 no longer meet at a lock, so the second waits on the row and EvalPlanQual re-reads it alone: the merged write of a delete or a recolor beside a put sets item 5's score back to the value its snapshot read (a lost update), the unit delete skips item 5 and is refused 23503, and a put behind a rival is refused 23503."
				}
			]
		}
	)
