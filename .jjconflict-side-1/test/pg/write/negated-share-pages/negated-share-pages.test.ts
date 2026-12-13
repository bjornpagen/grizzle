/**
 * A derived relation an anti join keeps, which a write's single statement holds as one part for the members that read it
 * at their call rows, reads only the call's keys of the stored relations it is over, on PostgreSQL 19: the part is
 * computed at its readers' key set, each key a probe of the demands' primary key (lower/shapes/share/keys.ts Lookups,
 * an existence test read at keys by an index lookup), so the pages it reads are the call's keys' probes, whatever the
 * table holds. qti-pie's ledger evaluationGraded computed its pending applications whole, every learner's demands
 * anti-joined, for three members that each read them at the call's rows: O(the table) where the bound is O(the call's
 * keys) probes (RCFLIP's census of qti-pie ae1c5a38).
 *
 * The bound, from first principles: the call's rows name one application, so the demands are read by probes of their
 * primary key at that one key, each its root, its leaf and the heap page of its row; at 512 and at 8,192 demands the key is of
 * two levels, so a probe reads the same pages at both sizes, where a read of every demand reads some four heap pages at
 * the first and some sixty at the second.
 *
 * The box, exhausted: the application the call's rows name the first demand or one inside the table; each case writes
 * at 512 demands and at 8,192, none processed or evaluated, each on a fresh installation, its evaluation's and its
 * feedback's members each reading the pending applications at the call's own rows (its relation parameters, qti-pie's
 * call rows). Each write is applied once, its statements each
 * under EXPLAIN (ANALYZE, BUFFERS, SETTINGS, FORMAT JSON) in its place, its transaction ended by ROLLBACK
 * (bench/write/support/writes.ts explainedChange).
 *
 * Property, for each case: every scan of the demands is an index scan by its index condition, at both sizes, and the
 * pages they read at 8,192 demands are no more than at 512: they grow with the call's keys, never with the table
 * (oracle: PostgreSQL's plan). Its kill reads no existence test at keys: the part computes the pending applications
 * whole, a scan of every demand.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	placementGen,
	type Placement,
	plannedAt
} from "#test/pg/write/negated-share-pages/negated-share-pages.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** The pending applications a write's members read at the call's row are read at its key, by its probe alone. */
export const aDerivedRelationAnAntiJoinKeepsReadsOnlyTheCallsKeysWhateverTheTableHolds =
	property.exhaust(finite(placementGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["the first demand", "a demand inside the table"],
		check:
			({ substrate }, c: Case<Placement>) =>
			(placement) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						c.note(placement)
						const small = yield* plannedAt(512, placement)
						const large = yield* plannedAt(8192, placement)
						const scans = `at 512: ${Arr.join(small.scans, "; ")}; at 8192: ${Arr.join(large.scans, "; ")}`
						assert.deepEqual(
							[...small.unkeyed, ...large.unkeyed],
							[],
							`${placement}: a scan of the demands by no key (${scans})`
						)
						assert.ok(
							small.pages > 0 && large.pages <= small.pages,
							`${placement}: the demands read in ${small.pages} pages at 512 and ${large.pages} at 8192, where the call's one key's probes read as many at both (${scans})`
						)
					}),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "postgresql",
			name: "EXPLAIN ANALYZE of each statement in its place: the demands read by an index condition, in no more pages at 8,192 demands than at 512"
		},
		box: "the application the call's rows name the first demand or one inside the table, each case written at 512 demands and at 8,192, none processed or evaluated, each on a fresh installation, its evaluation's and its feedback's members each reading the pending applications at the call's own rows",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original:
					'\t\t\t\tcase "SemiJoin":\n\t\t\t\tcase "AntiJoin":\n\t\t\t\tcase "MarkJoin":\n\t\t\t\t\treturn this.readByLookup(node.left) && this.readByLookup(node.right)\n',
				replacement:
					'\t\t\t\tcase "SemiJoin":\n\t\t\t\tcase "AntiJoin":\n\t\t\t\tcase "MarkJoin":\n\t\t\t\t\treturn false\n',
				why: "An existence test is never read at keys by an index lookup: the part holding the pending applications computes them whole, a scan of every demand, its pages growing with the table."
			}
		]
	})
