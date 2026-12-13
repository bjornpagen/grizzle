/**
 * A stored table built again by a migration (a stored derived relation given a field, so its table stands under a new
 * definition's name) migrates incrementally from the installation before it, rows and all: each of its indexes whose
 * name the standing table's index holds is built under a temporary name and swapped in at publish, once the standing
 * one is dropped (deploy/diff/diff.ts Differ `index`), so no drafted CREATE INDEX names an index that stands where it
 * runs. Drafted under the standing index's name in 02-indexes, beside the first version's table, which publish drops,
 * the migration failed with 42P07 (qti-pie REBUILD-NAMES, LiveFacet given a stored column).
 *
 * Box: Kept rebuilt with every index kept by name, or with one kept and one added, over two documents of no, one or
 * three places each, some values below Kept's condition.
 *
 * Oracle: PostgreSQL's catalog, the migrated installation's against a fresh install of the rebuilt version
 * (test/support/install-migrate.ts installGeneratedThrough, expectFreshCatalog), and the rows Kept's table holds after
 * the migration, its definition's over the items loaded before it.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	factsOf,
	keptRows,
	type RebuildCase,
	type RebuildFeature,
	rebuildFeatures,
	rebuildGen,
	rebuiltKept,
	versionOf
} from "#test/pg/migrate/stored-rebuild.fixtures.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { installGeneratedThrough, loadMigrated } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** The rebuild of `c`: Kept's first version installed and loaded, migrated to its rebuilt one, its rows counted. */
const rebuilt = (c: RebuildCase) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const history = yield* installGeneratedThrough(
			[
				(name) => ({ ...versionOf(name, "first", c.feature), declarations: noDeclarations }),
				(name) => ({ ...versionOf(name, "rebuilt", c.feature), declarations: noDeclarations })
			],
			{ label: "stored_rebuild", ambient: ordinarySession }
		)
		yield* loadMigrated(history.first.installed, factsOf(c.places))
		const { installed } = yield* history.migrate
		const counted = yield* substrate.admin.query(
			`SELECT count(*) AS n FROM ${namesOf(installed).table(rebuiltKept(installed.declared))}`,
			[]
		)
		assert.equal(
			Number(counted.rows[0]?.["n"]),
			keptRows(c.places),
			"the rebuilt Kept holds its definition's rows over the items loaded before the migration"
		)
	})

/** A stored table built again migrates from the installation before it to a fresh install's catalog, its rows its
 * definition's. */
export const aStoredTableBuiltAgainMigratesIncrementallyToAFreshInstallsCatalogItsIndexesSwappedInAtPublish =
	property.exhaust(finite(rebuildGen), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: rebuildFeatures satisfies ReadonlyArray<Reached<RebuildFeature>>,
		check:
			({ substrate }, k: Case<RebuildFeature>) =>
			(c) =>
				Effect.gen(function* () {
					k.note(c.feature)
					yield* rebuilt(c)
				}).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's catalog of the migrated installation against a fresh install of the rebuilt version, and the rows the rebuilt table holds"
		},
		box: "Kept rebuilt with a field, every index kept by name or one kept and one added, over two documents of no to three places each",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original:
					'\t\tconst name = before === "anew" ? create.name : this.swapName(t, create.name)\n',
				replacement:
					'\t\tconst name = before === "anew" || !this.mayHoldRows(t) ? create.name : this.swapName(t, create.name)\n',
				why: "A rebuilt stored table's index drafted under the name its standing table's index holds, in 02-indexes, before publish drops that table: the migration fails with 42P07 (qti-pie REBUILD-NAMES)."
			}
		]
	})
