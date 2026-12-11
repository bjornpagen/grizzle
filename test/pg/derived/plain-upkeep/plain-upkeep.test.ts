/**
 * A stored relation's upkeep inserts the rows it gains by a plain INSERT, never a speculative one, on PostgreSQL 19
 * (physical/ddl/rules.ts upkeepBlock `inserting`): the judge borrows the stored relation's unit exclusively at every key
 * the transaction wrote before any upkeep runs, so the upkeep's snapshot holds every row of it there, and a row it
 * already holds is withheld by one probe of its key's index; so each row it adds is one heap INSERT record, with no
 * speculative token and no HEAP_CONFIRM, where ON CONFLICT DO NOTHING wrote a HEAP_CONFIRM for every row: 347 of
 * qti-pie design T's 1,743 WAL records a 20-item submit (research/n-pm F-PUT-2).
 *
 * The budget, per case: one or 16 notes of a child added beside none or four kept, Kept's table holding one heap INSERT
 * record per row its upkeep adds and no HEAP_CONFIRM, read as stored (pg_walinspect at its relfilenode), and Kept every
 * note.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runUpkeep,
	type UpkeepFeature,
	upkeepGen
} from "#test/pg/derived/plain-upkeep/plain-upkeep.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A stored relation's upkeep is a plain INSERT: no HEAP_CONFIRM per row it adds. */
export const aStoredRelationsUpkeepInsertsItsGainedRowsByAPlainInsertWritingNoHeapConfirm =
	property.exhaust(finite(upkeepGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"an upkeep of new rows beside none",
			"an upkeep of new rows beside kept ones"
		] satisfies ReadonlyArray<Reached<UpkeepFeature>>,
		check:
			({ substrate }, c: Case<UpkeepFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runUpkeep(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "universal",
			name: "a structural budget: one heap INSERT record per kept row the upkeep adds and no HEAP_CONFIRM at the stored relation's table, and every note kept"
		},
		box: "one or 16 notes of a child added beside none or four kept",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\tonConflict: { kind: "none" },\n\t\t\t\treturning: [],\n\t\t\t\tcolumns: heading.map(columnOf),\n',
				replacement:
					'\t\t\t\tonConflict: {\n\t\t\t\t\tkind: "columns",\n\t\t\t\t\tcolumns: mapNonEmpty(kept.primary.fields, (f) => columnOf(f.name)),\n\t\t\t\t\taction: { kind: "doNothing" }\n\t\t\t\t},\n\t\t\t\treturning: [],\n\t\t\t\tcolumns: heading.map(columnOf),\n',
				why: "The upkeep's INSERT speculative again, ON CONFLICT DO NOTHING: a HEAP_CONFIRM for every row it adds, under a borrow that already holds every row of the stored relation at its keys."
			}
		]
	})
