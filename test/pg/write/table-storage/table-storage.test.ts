/**
 * Every stored relation's table holds the storage parameters physical/ddl/fill.ts derives (addTableStorage), one object
 * a table, tableStorage: an immutable relation's table and its TOAST table freeze at their first vacuum,
 * autovacuum_freeze_min_age = 0, and a migration that changes what a table is resets each parameter it no longer
 * states.
 *
 * Why: PostgreSQL 19 sets a full page of inserted rows all-visible on its first read without freezing them (heapam.c
 * heap_insert sets the page's prune hint; pruneheap.c heap_page_prune_opt sets the visibility map on a read-only
 * access), and at its own freeze age, 50M transaction ids, every vacuum but an aggressive one then skips the page or
 * leaves it unfrozen, so an anti-wraparound vacuum reads and dirties it again, an 8 KiB full-page image each. An
 * immutable relation's rows never change once committed, so the freeze age that waits for a row to change waits for
 * nothing: at 0 (vacuum.c vacuum_get_cutoffs, FreezeLimit = OldestXmin) the first vacuum that reads a page freezes it.
 * Measured on PostgreSQL 19.0 under autovacuum (research/agent-raw/f-xid E2, stock settings, eight inserting and four
 * reading clients, eight minutes): at 0, 99 to 100% of a closed table's all-visible pages all-frozen; at the default,
 * 45%. This property holds the parameters as installed and migrated; autovacuum's naptime, a cluster's setting no case
 * changes, is a minute, so E2 holds the effect.
 *
 * Property, over table-storage.fixtures.ts's T: installed immutable or mutable, of fixed-width fields or with a
 * varlena; or migrated so its storage object is changed (a varlena dropped: its TOAST table stands, its parameter
 * reset; a varlena added: its TOAST table's parameter set), removed (turned mutable: every parameter reset, its TOAST
 * table's too), or added (turned immutable).
 *
 * Oracle: pg_class's reloptions of T's table and its TOAST table. Features: each case.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	featureOf,
	storageCases,
	storageGen,
	storedAfter
} from "#test/pg/write/table-storage/table-storage.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** Each table's storage parameters are the ones its relation's kind derives, through every migration. */
export const eachTableHoldsTheStorageParametersItsRelationDerivesThroughEveryMigration =
	property.exhaust(finite(storageGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: Arr.map(storageCases, featureOf) satisfies ReadonlyArray<Reached<string>>,
		check:
			({ substrate }, c: Case<string>) =>
			(storage) =>
				Effect.gen(function* () {
					c.note(featureOf(storage))
					yield* storedAfter(storage)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "pg_class's reloptions of T's table and of its TOAST table"
		},
		box: "T, one relation of two int4 fields, and bytes beside them or not, installed or migrated across nine histories",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/fill.ts",
				original: "\t\t\t: frozenAtFirstVacuum(row)\n",
				replacement: "\t\t\t: []\n",
				why: "No immutable relation's table states a freeze age: T's table and its TOAST table keep PostgreSQL's 50M."
			},
			{
				file: "packages/engine/src/physical/ddl/fill.ts",
				original: "\tholdsVarlena(row)\n",
				replacement: "\tfalse\n",
				why: "An immutable relation's TOAST table is left at PostgreSQL's freeze age, which vacuum.c vac_update_datfrozenxid counts apart."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "\t\t\t\t\t\t...storageDropped(installed(before), v),\n",
				replacement: "",
				why: "A changed storage object only sets its new parameters: the TOAST table a dropped varlena left keeps its freeze age."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: "\t\t\t\t\t\t...storageDropped(installed(before), v),\n\t\t\t\t\t\t...o.ddl\n",
				replacement: "\t\t\t\t\t\t...storageDropped(installed(before), v)\n",
				why: "A changed storage object sets nothing: a varlena added to an immutable relation leaves its new TOAST table at PostgreSQL's freeze age."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original:
					'\t\t\t\t\t\t\t\tchange: { kind: "reset", keys: mapNonEmpty(v.parameters, storageKeyOf) }\n',
				replacement: '\t\t\t\t\t\t\t\tchange: { kind: "set", parameters: v.parameters }\n',
				why: "A removed storage object sets its parameters again: a relation turned mutable keeps the freeze age of its immutable rows, on its TOAST table too."
			}
		]
	})
