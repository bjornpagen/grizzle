/**
 * A write reads a union that a union it reads reads again at the region's own values, each stored row of the call's
 * child once at each scan: a restricted region reads each union its restriction walk stopped above at the region's own
 * values (lower/shapes/region heldSources). qti-pie's ledger answerGraded reads its pending items, a union over the
 * call's sittings, inside its due items, a union read at the call's keys, and negates it again at other places, so the
 * walk from the due items' keys stops above the pending union.
 *
 * Property: the write's statements, each under EXPLAIN ANALYZE in its place (bench/write/support/writes.ts
 * explainedChange), the call naming child 0's sitting of 16 items, read no stored relation at any scan past the rows
 * child 0 holds of it, over all the scan's loops, and the same rows with 64 children stored as with 1024 (oracle:
 * PostgreSQL's plan, its nodes' rows). Its kill reads no source the walk stopped above at the region's values: the
 * pending union is read at the keys of every due row, each session and snapshot of the child read again beside the
 * others, 31 rows of a relation the child holds 16 of.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	childRows,
	plannedAt,
	type Scan,
	sizes
} from "#test/pg/write/held-union/held-union.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A write reads a union its restriction walk stopped above at the region's own values, each row of the call's child once at each scan. */
export const aWriteReadsAUnionTheRestrictionWalkStoppedAboveAtTheRegionsOwnValuesEachRowOfTheCallsChildOnceAtEachScan =
	property.exhaust(
		finite((source) => source.draw(element(["the call's child"] as const))),
		{
			needs: { substrate: Substrate.fresh(baseSubstrate) },
			situations: ["the call's child"] satisfies ReadonlyArray<Reached<"the call's child">>,
			check:
				({ substrate }, c: Case<"the call's child">) =>
				(situation) =>
					Effect.provideServiceEffect(
						Effect.gen(function* () {
							const small = yield* plannedAt(sizes[0])
							const large = yield* plannedAt(sizes[1])
							const shown = (scans: ReadonlyArray<Scan>) =>
								Arr.join(
									Arr.map(
										scans,
										(sc) =>
											`statement ${sc.statement}: ${sc.node} of ${sc.relation}, ${sc.rows} rows`
									),
									"\n"
								)
							assert.deepEqual(
								Arr.filter(large.scans, (sc) => sc.rows > childRows[sc.relation]),
								[],
								`a scan reads more rows than the call's child holds of its relation:\n${shown(large.scans)}`
							)
							assert.equal(
								large.rows,
								small.rows,
								`the write reads ${large.rows} stored rows at ${sizes[1]} children, ${small.rows} at ${sizes[0]}:\n${shown(large.scans)}`
							)
							c.note(situation)
						}),
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					),
			oracle: {
				kind: "postgresql",
				name: "EXPLAIN ANALYZE of each statement in its place: the rows every scan of a stored relation handled, over all its loops, within the rows the call's child holds of it, and alike at either store"
			},
			box: "a write over one sitting of child 0 whose due items, a union over the call's rows, read the pending items, a union over them, at the item's place and negate it at the place stage and item swapped name, child 0 of 16 items, over 64 and over 1024 children stored, each on a fresh installation",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/shapes/region/index.ts",
					original: "\t\t\treadAtKeys(o.source) &&\n",
					replacement: "\t\t\tfalse &&\n",
					why: "A restricted region reads no union its restriction walk stopped above at the region's own values: the pending union, read in the due items at the item's place, is read at the keys of every due row, each session and snapshot of the child read again beside the others, a scan reading 31 rows of a relation the child holds 16 of."
				}
			]
		}
	)
