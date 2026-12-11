/** What the property of reindex.test.ts reads: the installation each case loads, and what it reads after. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Cause, Effect, Exit, Formatter, Option } from "effect"
import { checkDriftOf } from "#adapter/migrate/apply.ts"
import { reindexTargets } from "#adapter/migrate/reindex.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { int4, range } from "#compiler/public/fields.ts"
import { key, on, relation, schema } from "#compiler/public/schema.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { installFirst, serverOf } from "#test/support/pg/closed/codes.fixtures.ts"
import { committedOf, migrationConnection, parsedTarget } from "#test/support/pg/migrate/support.ts"
import type { RawSession } from "#test/support/substrate/session.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A package's items: keyed by the package and the item, and unique by their serial number, v. */
const Item = relation("Item", { pkg: int4, n: int4, v: int4 }, ["pkg", "n"])

/** A relation with a candidate key of a range alone, which PostgreSQL holds by an exclusion constraint's GiST index, and
 * whose range column, of no fixed width, gives its table a TOAST table and its index. */
const Slot = relation("Slot", { id: int4, during: range(int4) }, ["id"])

/** The writers a load runs at once, each over its own ascending range of packages, and the packages and items each
 * writes. */
const writers = 16
const packagesPerWriter = 120
const itemsPerPackage = 40

/**
 * Who runs `grizzle reindex`: the migration identity, which owns every table and so holds MAINTAIN on it; or a login
 * of no grant at all but USAGE on the installation's schemas, which REINDEX refuses at the table (42501).
 */
export const runners = ["the migration identity", "a login without MAINTAIN"] as const
export type Runner = (typeof runners)[number]

/** An index of the installation, as the catalog states it: what a rebuild keeps, and the file it writes anew. */
interface IndexStood {
	readonly oid: string
	readonly name: string
	readonly definition: string
	/** Its constraint's name, if it holds one. */
	readonly constraint: string
	/** Its constraint's kind (pg_constraint.contype: p, u or x), if it holds one. */
	readonly kind: string
	/** Whose index it is: Item's, Slot's, or a TOAST table's. */
	readonly of: "item" | "slot" | "toast"
	readonly file: string
}

/** `role` given USAGE on every schema of the installation, `levels`, by its owner, and nothing else. */
const usageOnly = (
	levels: ReadonlyArray<{ readonly schema: string }>,
	owner: RawSession,
	role: string
) =>
	Effect.forEach(
		levels,
		(l) => owner.query(`GRANT USAGE ON SCHEMA ${quoteIdent(l.schema)} TO ${quoteIdent(role)}`, []),
		{ discard: true }
	)

/**
 * One case: Item and Slot installed through their first migration, with a unique key of Item's (v) beside its
 * primary key; Item loaded as `writers` concurrent writers load disjoint ascending ranges of packages, their rows
 * interleaved (one package of each writer in turn), so every page of the unique key's B-tree but the rightmost splits
 * 50/50 (nbtsplitloc.c) and its leaves stand about half full, as qti-pie's package keys' did (the primary key's own
 * splits, a composite key whose last column is an integer inserted in runs, are placed after the new item,
 * nbtsplitloc.c _bt_afternewitemoff, so it stands near packed); Slot given rows; then `grizzle reindex`
 * (adapter/migrate/reindex.ts reindexTargets) as `runner`.
 *
 * As the migration identity: every index of the installation, the primary keys', the unique key's, the exclusion
 * constraint's and the TOAST tables', keeps its oid, its name, its definition and its constraint, and is written to a
 * new file; Item's B-trees' leaves are packed to their fillfactor (pgstattuple's pgstatindex, avg_leaf_density at least
 * 85 of the 90 a B-tree fills to); and the drift check passes. As a login without MAINTAIN: the run is refused at the
 * installation's first table, 42501, and Item's unique key's leaves stand as the load left them.
 */
export const reindexedAfterALoad = (runner: Runner) =>
	Effect.gen(function* () {
		const { m } = yield* installFirst("reindex", (name) => ({
			version: {
				schema: schema(name, [Item, Slot], [key(on(Item, "v")), key(on(Slot, "during"))]),
				logins: []
			}
		}))
		const item = printObjectName(m.names.relation("Item"))
		const slot = printObjectName(m.names.relation("Slot"))
		const substrate = yield* Substrate
		yield* m.owner.query(
			`INSERT INTO ${item} (pkg, n, v) SELECT w * ${String(packagesPerWriter)} + p, n, (w * ${String(packagesPerWriter)} + p) * ${String(itemsPerPackage)} + n FROM pg_catalog.generate_series(0, ${String(packagesPerWriter - 1)}) AS p, pg_catalog.generate_series(0, ${String(writers - 1)}) AS w, pg_catalog.generate_series(1, ${String(itemsPerPackage)}) AS n ORDER BY p, w, n`,
			[]
		)
		yield* m.owner.query(
			`INSERT INTO ${slot} (id, during) SELECT i, pg_catalog.int4range(i * 2, i * 2 + 1) FROM pg_catalog.generate_series(1, 1000) AS i`,
			[]
		)
		yield* substrate.superuser("CREATE EXTENSION IF NOT EXISTS pgstattuple")
		const tables = `ARRAY['${item}', '${slot}']::pg_catalog.regclass[]`
		/** Every index of the installation's two tables and their TOAST tables, by name. */
		const indexes = substrate.superuserRead((rows) =>
			Effect.gen(function* () {
				const found = yield* rows(
					`SELECT i.indexrelid::text, ic.relname::text, pg_catalog.pg_get_indexdef(i.indexrelid), coalesce(k.conname::text, ''), coalesce(k.contype::text, ''), CASE WHEN i.indrelid = t.reltoastrelid THEN 'toast' WHEN t.oid = '${item}'::pg_catalog.regclass THEN 'item' ELSE 'slot' END, ic.relfilenode::text
					FROM pg_catalog.pg_class AS t
					JOIN pg_catalog.pg_index AS i ON i.indrelid IN (t.oid, t.reltoastrelid)
					JOIN pg_catalog.pg_class AS ic ON ic.oid = i.indexrelid
					LEFT JOIN pg_catalog.pg_constraint AS k ON k.conindid = i.indexrelid AND k.conrelid = i.indrelid
					WHERE t.oid = ANY (${tables})
					ORDER BY ic.relname COLLATE "C"`
				)
				return Arr.map(found, (row): IndexStood => ({
					oid: String(row[0]),
					name: String(row[1]),
					definition: String(row[2]),
					constraint: String(row[3]),
					kind: String(row[4]),
					of: row[5] === "toast" ? "toast" : row[5] === "item" ? "item" : "slot",
					file: String(row[6])
				}))
			})
		)
		/** The leaf density of each B-tree index of Item (pgstatindex avg_leaf_density), by name. */
		const densities = substrate.superuserRead((rows) =>
			Effect.gen(function* () {
				const at = yield* rows(
					"SELECT extnamespace::pg_catalog.regnamespace::text FROM pg_catalog.pg_extension WHERE extname = 'pgstattuple'"
				)
				assert.equal(at.length, 1, "pgstattuple is installed once")
				const ns = String(at[0]?.[0])
				const found = yield* rows(
					`SELECT ic.relname::text, s.avg_leaf_density::text
					FROM pg_catalog.pg_index AS i
					JOIN pg_catalog.pg_class AS ic ON ic.oid = i.indexrelid
					JOIN pg_catalog.pg_am AS a ON a.oid = ic.relam AND a.amname = 'btree',
					LATERAL ${ns}.pgstatindex(i.indexrelid::pg_catalog.regclass) AS s
					WHERE i.indrelid = '${item}'::pg_catalog.regclass
					ORDER BY ic.relname COLLATE "C"`
				)
				return Arr.map(found, (row) => ({ name: String(row[0]), density: Number(row[1]) }))
			})
		)
		const before = yield* indexes
		const kinds = Arr.map(before, (i) => i.kind)
		assert.ok(
			Arr.contains(kinds, "p") &&
				Arr.contains(kinds, "u") &&
				Arr.contains(kinds, "x") &&
				Arr.some(before, (i) => i.of === "toast"),
			`the installation holds a primary key's, a unique key's, an exclusion constraint's and a TOAST table's index: ${Formatter.format(before)}`
		)
		const loaded = yield* densities
		const serial = defined(
			Option.getOrUndefined(Arr.findFirst(before, (i) => i.of === "item" && i.kind === "u")),
			"Item's unique key"
		)
		const serialDensity = (d: ReadonlyArray<{ name: string; density: number }>) =>
			defined(
				Option.getOrUndefined(Arr.findFirst(d, (x) => x.name === serial.name)),
				"Item's unique key's density"
			).density
		assert.ok(
			serialDensity(loaded) < 70,
			`the interleaved load left Item's unique key's leaves about half full: ${Formatter.format(loaded)}`
		)
		const directory = { snapshot: m.snapshot, folders: m.folders }
		switch (runner) {
			case "the migration identity": {
				const connection = migrationConnection(substrate, m.ambientOwner.credentials)
				const reports = yield* reindexTargets({ connection, targets: [parsedTarget(directory)] })
				assert.equal(reports.length, 1, "one report, the one installation's")
				const rebuilt = Arr.flatMap(reports, (r) => Arr.map(r.reindexed, (t) => t.name))
				assert.deepEqual(
					Arr.filter(
						[m.names.relation("Item").name, m.names.relation("Slot").name],
						(name) => !Arr.contains(rebuilt, name)
					),
					[],
					"grizzle reindex rebuilds the indexes of every table of the installation"
				)
				const after = yield* indexes
				assert.deepEqual(
					Arr.map(after, ({ file: _, ...kept }) => kept),
					Arr.map(before, ({ file: _, ...kept }) => kept),
					"every index keeps its oid, its name, its definition and its constraint"
				)
				assert.deepEqual(
					Arr.filter(after, (a) => Arr.some(before, (b) => b.oid === a.oid && b.file === a.file)),
					[],
					"every index, the exclusion constraint's and each TOAST table's among them, is written to a new file"
				)
				const packed = yield* densities
				assert.ok(
					packed.length === 2 && Arr.every(packed, (d) => d.density >= 85),
					`every B-tree of Item is packed to its fillfactor: ${Formatter.format(packed)}`
				)
				const drift = yield* Effect.exit(
					checkDriftOf({ connection, targets: [committedOf(directory)] })
				)
				assert.ok(
					Exit.isSuccess(drift),
					`the drift check passes after the rebuild: ${Exit.isFailure(drift) ? Cause.pretty(drift.cause) : ""}`
				)
				break
			}
			case "a login without MAINTAIN": {
				const stranger = yield* substrate.role(m.names.relation("Item").schema, "stranger")
				yield* usageOnly(m.snapshot.levels, m.owner, stranger.role)
				const refused = yield* Effect.flip(
					reindexTargets({
						connection: migrationConnection(substrate, stranger),
						targets: [parsedTarget(directory)]
					})
				)
				assert.deepEqual(
					{
						reason: refused.reason._tag,
						step: refused.reason._tag === "ReindexFailed" ? refused.reason.step.kind : "",
						code: String(serverOf(refused).sqlstate)
					},
					{ reason: "ReindexFailed", step: "table", code: "42501" },
					`a login without MAINTAIN is refused at a table, 42501: ${refused.message}`
				)
				const unrebuilt = yield* densities
				assert.ok(serialDensity(unrebuilt) < 70, "a refused run rebuilt no index of Item")
				break
			}
		}
	})
