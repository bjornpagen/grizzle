/**
 * The ledger of an installation read back as the migrate suites read it: its rows straight from its tables, held to the
 * runner's own reading of them, and the snapshot guard's verdicts as a Db's transaction calls it.
 */

import { ChunkView } from "@bjornpagen/grizzle-text/chunks"
import { assert, defined } from "@bjornpagen/testing/assert"
import { regex } from "arkregex"
import { Array as Arr, Effect, Option, Result, String as Str } from "effect"
import { readLedger } from "#adapter/migrate/apply.ts"
import type { MigrateError } from "#adapter/migrate/errors.ts"
import type { FolderTexts } from "#adapter/migrate/input.ts"
import { statementsFor } from "#adapter/migrate/ledger.ts"
import { identifierOf, identity, internalsSchema } from "#compiler/core/identity.ts"
import { SchemaFingerprint } from "#compiler/core/ids.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { folderSteps, nothingCatalogued } from "#compiler/deploy/ledger/compat.ts"
import type { LedgerFileRow, LedgerFolderRow, LedgerState } from "#compiler/deploy/ledger/ledger.ts"
import { isNoTransaction, splitStatements } from "#compiler/deploy/render/markers.ts"
import {
	ledgerFilesTableName,
	ledgerTableName,
	snapshotGuardName
} from "#compiler/physical/ddl/ledger.ts"
import { succeeded } from "#test/support/assert.ts"
import { type InstalledCatalog, readCatalog } from "#test/support/catalog/read.ts"
import { type apply, refusal } from "#test/support/pg/migrate/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

type MigrationSession = Parameters<typeof apply>[0]

/** The relations a call of the snapshot guard may read, each by its name in the schema: the ledger's folders, its
 * files, its head, its run and their keys. */
const guardRelations = [
	identity.ledger(),
	identity.ledgerKey(),
	identity.ledgerFiles(),
	identity.ledgerFilesKey(),
	identity.ledgerRun(),
	identity.ledgerRunKey(),
	identity.ledgerHead(),
	identity.ledgerHeadKey()
] as const

/**
 * A call of the snapshot guard of the schema at `fingerprint`, as a Db's transaction makes it, by the administrator in a
 * transaction of its own: refused, its SQLSTATE; or admitted, the pages a call of it reads of each of `guardRelations`,
 * in their order, which the transaction's own statistics count (pg_stat_get_xact_blocks_fetched), with the pages the
 * head holds. The pages are a second call's, its statement planned by the first, so what they count is the read alone,
 * never the planner's look at an index's metapage, as every Db's session calls the guard again under its cached plan.
 */
export const guardCall = (schema: string, fingerprint: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const admin = yield* (yield* Substrate).admin.pin
			const qualified = (name: string) =>
				`${quoteIdent(internalsSchema(schema))}.${quoteIdent(name)}`
			const fetched = Arr.map(
				guardRelations,
				(_, i) =>
					`pg_catalog.pg_stat_get_xact_blocks_fetched(pg_catalog.to_regclass($${i + 1}::text))`
			)
			const headPages = `pg_catalog.pg_relation_size(pg_catalog.to_regclass($${guardRelations.length + 1}::text)) / pg_catalog.current_setting('block_size')::bigint`
			yield* admin.queryValues("BEGIN", [])
			const called = yield* Effect.result(
				admin.queryValues(`SELECT ${qualified(snapshotGuardName)}($1::text)`, [fingerprint])
			)
			if (Result.isFailure(called)) {
				yield* admin.queryValues("ROLLBACK", [])
				const reason = called.failure.reason
				return {
					kind: "refused" as const,
					sqlstate: reason._tag === "ServerError" ? reason.fields.code : reason.message
				}
			}
			const counted = Effect.map(
				admin.queryValues(`SELECT ${Arr.join([...fetched, headPages], ", ")}`, [
					...Arr.map(guardRelations, (n) => qualified(identifierOf(n))),
					qualified(identifierOf(identity.ledgerHead()))
				]),
				([read]) => Arr.map(defined(read, "the guard's pages"), Number)
			)
			const before = yield* counted
			yield* admin.queryValues(`SELECT ${qualified(snapshotGuardName)}($1::text)`, [fingerprint])
			const after = yield* counted
			yield* admin.queryValues("ROLLBACK", [])
			return {
				kind: "admitted" as const,
				pages: Arr.zipWith(after.slice(0, -1), before.slice(0, -1), (a, b) => a - b),
				headPages: defined(after.at(-1), "the head's pages")
			}
		})
	)

/** What the snapshot guard of an installation answers: nothing before the first folder records a file (`unwritten`),
 * every Db refused while a folder is unfinished (`migrating`), else a Db admitted at the latest target (`at`); and in
 * either, a Db admitted at every target of the ledger's run (runOf). */
type GuardState =
	| { readonly kind: "unwritten" }
	| { readonly kind: "migrating" | "at"; readonly latest: string }

/**
 * The ledger's run the rule states (deploy/ledger/ledger.ts runTable), read off the ledger `ledger` and the folders that
 * wrote it, `folders`, of the installation whose root is `schema`, each classed from its files over what the folders
 * before it leave standing from an empty database (deploy/ledger/compat.ts folderSteps), as a model apart from the
 * runner's SQL: each folder in its order, the one left partial last, adds the target of the complete folder before it
 * where it is compatible, and empties the run where it is breaking, so the run is the targets of the contiguous run of
 * compatible folders that ends at the latest folder, before it.
 */
export const runOf = (
	schema: string,
	ledger: LedgerState,
	folders: ReadonlyArray<FolderTexts>
): ReadonlyArray<string> => {
	const steps = folderSteps(
		Arr.map(folders, (folder) => ({
			name: folder.name,
			completed: 0,
			files: Arr.map(folder.files, (f) => ({
				name: f.name,
				standing: { mode: isNoTransaction(new ChunkView(f.text)) ? "apart" : "transaction" },
				statements: splitStatements(new ChunkView(f.text))
			}))
		})),
		nothingCatalogued(internalsSchema(schema))
	)
	const byName = new Map(Arr.zip(Arr.map(folders, (f) => f.name), steps))
	const stepOf = (name: string) => defined(byName.get(name), `the folder ${name}`)
	const ran = [...ledger.complete, ...(ledger.kind === "partial" ? [ledger.partial] : [])]
	const start: { readonly run: ReadonlyArray<string>; readonly before: Option.Option<string> } = {
		run: [],
		before: Option.none()
	}
	return Arr.reduce(ran, start, ({ run, before }, f) => ({
		run:
			stepOf(f.folder).kind === "breaking"
				? []
				: Option.match(before, {
						onNone: () => run,
						onSome: (t) => (run.includes(t) ? run : [...run, t])
					}),
		before: Option.some<string>(f.target)
	})).run
}

/**
 * The snapshot guard of `schema` holds `state`, called at its latest target and at `another`, a fingerprint the ledger
 * never reached: refused (55Z02) at every snapshot while a folder is unfinished; else admitted at the latest target and
 * refused (55Z01) at another. Admitted, it reads no page of the ledger and of the head's key, and of the head no more
 * pages than it holds, one where its one row's versions are pruned, whatever the ledger holds: one keyed read of a
 * derived fact, where the ledger's rule read every folder row and counted each one's files in every Db transaction.
 */
export const expectGuard = (
	schema: string,
	state: GuardState,
	another: string,
	run: ReadonlyArray<string>
) =>
	Effect.gen(function* () {
		for (const t of run) {
			const atRun = yield* guardCall(schema, t)
			assert.equal(
				atRun.kind,
				"admitted",
				`the guard admits a Db at ${t}, a target of the ledger's run`
			)
		}
		const inRun = run.includes(state.kind === "unwritten" ? "" : state.latest)
		switch (state.kind) {
			case "unwritten":
				return
			case "migrating": {
				const atLatest = yield* guardCall(schema, state.latest)
				const atAnother = yield* guardCall(schema, another)
				if (!inRun) {
					assert.deepEqual(
						atLatest,
						{ kind: "refused", sqlstate: sqlstates.grizzleMigrating },
						"the guard refuses a Db while a folder is unfinished, at no target of the run"
					)
				}
				assert.deepEqual(
					atAnother,
					{ kind: "refused", sqlstate: sqlstates.grizzleMigrating },
					"the guard refuses every Db while a folder is unfinished"
				)
				return
			}
			case "at": {
				const atLatest = yield* guardCall(schema, state.latest)
				const atAnother = yield* guardCall(schema, another)
				assert.deepEqual(
					atAnother,
					{ kind: "refused", sqlstate: sqlstates.grizzleMigrated },
					"the guard refuses a Db at another snapshot"
				)
				if (atLatest.kind !== "admitted") {
					return assert.fail(`the guard admits a Db at the latest target, not ${atLatest.sqlstate}`)
				}
				const [ledger, ledgerKey, files, filesKey, runTable, runKey, head, headKey] = atLatest.pages
				assert.deepEqual(
					[ledger, ledgerKey, files, filesKey, runTable, runKey, headKey],
					[0, 0, 0, 0, 0, 0, 0],
					`the guard reads no page of the ledger's folders, its files, its run, their keys or the head's key: a call read ${Arr.join(Arr.map(atLatest.pages, String), ", ")} of the folders, their key, the files, their key, the run, its key, the head and the head's key`
				)
				assert.ok(
					head !== undefined && head >= 1 && head <= atLatest.headPages,
					`the guard reads the head's ${atLatest.headPages} page(s) at most, ${head} read`
				)
				return
			}
		}
	})

/** A ledger's rows: its folders' and its files'. */
interface LedgerRows {
	readonly folders: ReadonlyArray<LedgerFolderRow>
	readonly files: ReadonlyArray<LedgerFileRow>
}

/** Every row a state records, its folders' by folder and its files' by folder and ordinal: each folder's row, with its
 * file count, every file of it for a complete one, and each file of it recorded. */
const ledgerRows = (state: LedgerState): LedgerRows => {
	const folders = [
		...Arr.map(state.complete, (f) => ({ f, files: f.completed.length, entered: 0 })),
		...(state.kind === "partial"
			? [
					{
						f: state.partial,
						files: state.partial.files,
						entered: state.partial.stopped === "withinFile" ? 1 : 0
					}
				]
			: [])
	]
	return {
		folders: Arr.map(folders, ({ f, files, entered }): LedgerFolderRow => ({
			folder: f.folder,
			source: f.source,
			target: f.target,
			files,
			meta: f.meta,
			started: f.completed.length + entered
		})),
		files: Arr.flatMap(folders, ({ f }) =>
			Arr.map(f.completed, (x): LedgerFileRow => ({ folder: f.folder, ...x }))
		)
	}
}

/** A ledger integer cell read strictly: PostgreSQL's output of an integer at least zero. */
const nonNegativeInteger = regex("^(?:0|[1-9][0-9]*)$")

/** The cells of a row read strictly, by its column names, `what` naming it: each a nonempty text, and each integer
 * PostgreSQL's output of an integer at least zero. */
const strictCells = (row: ReadonlyArray<unknown>, columns: ReadonlyArray<string>, what: string) => {
	const text = (column: string): string => {
		const cell = row[columns.indexOf(column)]
		if (typeof cell !== "string" || cell === "") {
			return assert.fail(`${what}'s ${column} is no nonempty text`)
		}
		return cell
	}
	const integer = (column: string): number => {
		const cell = text(column)
		assert.ok(
			nonNegativeInteger.test(cell),
			`${what}'s ${column} is no integer at least zero: ${cell}`
		)
		return Number(cell)
	}
	return { text, integer }
}

/**
 * The ledger's rows read strictly, straight from its tables, its folders' by folder and its files' by folder and
 * ordinal, in the stored columns' order (ordinal 10 after 2, never its text's), none while it does not exist: every cell
 * a nonempty text, each digest its hex, and files and ordinal PostgreSQL's output of an integer at least zero. The apply runner converts its rows and trusts them
 * (adapter/migrate/ledger.ts), so what it writes is checked here, by reads of this file's own.
 */
const strictLedgerRows = (schema: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const present = yield* substrate.admin.queryValues(
			"SELECT 1 FROM pg_catalog.pg_tables WHERE schemaname = $1::text AND tablename = $2::text",
			[internalsSchema(schema), ledgerTableName]
		)
		if (present.length === 0) {
			return { folders: [], files: [] } satisfies LedgerRows
		}
		const table = (name: string): string =>
			`${quoteIdent(internalsSchema(schema))}.${quoteIdent(name)}`
		const folderColumns = ["folder", "source", "target", "files", "meta", "started"]
		const folderRows = yield* substrate.admin.queryValues(
			`SELECT "folder"::text, pg_catalog.encode("source", 'hex'), pg_catalog.encode("target", 'hex'), "files"::text, pg_catalog.encode("meta", 'hex'), "started"::text FROM ${table(ledgerTableName)} AS r ORDER BY r."folder"`,
			[]
		)
		const fileColumns = ["folder", "ordinal", "file", "digest"]
		const fileRows = yield* substrate.admin.queryValues(
			`SELECT "folder"::text, "ordinal"::text, "file"::text, pg_catalog.encode("digest", 'hex') FROM ${table(ledgerFilesTableName)} AS r ORDER BY r."folder", r."ordinal"`,
			[]
		)
		return {
			folders: Arr.map(folderRows, (row, i): LedgerFolderRow => {
				const { text, integer } = strictCells(row, folderColumns, `folder row ${i}`)
				return {
					folder: text("folder"),
					source: SchemaFingerprint(text("source")),
					target: SchemaFingerprint(text("target")),
					files: integer("files"),
					meta: text("meta"),
					started: integer("started")
				}
			}),
			files: Arr.map(fileRows, (row, i): LedgerFileRow => {
				const { text, integer } = strictCells(row, fileColumns, `file row ${i}`)
				return {
					folder: text("folder"),
					ordinal: integer("ordinal"),
					file: text("file"),
					digest: text("digest")
				}
			})
		} satisfies LedgerRows
	})

/** The ledger of `schema` as the runner reads it, by `m`, its rows read strictly from its tables and held to it. */
export const observedLedger = (m: MigrationSession, schema: string) =>
	Effect.gen(function* () {
		const ledger = yield* readLedger(m, schema, succeeded(statementsFor(schema)))
		const rows = yield* strictLedgerRows(schema)
		assert.deepEqual(
			ledgerRows(ledger),
			rows,
			"the ledger's rows read strictly as the runner reads them"
		)
		return ledger
	})

/**
 * The catalog as a file of a migration leaves it, each column's statistics its declared target alone: what an ANALYZE
 * samples (pg_stats' distinct values and its sampled statistics) is autovacuum's to write at any moment, of a table
 * changed past its threshold, the ledger's head first, which every file's transaction updates, so no comparison of two
 * reads around a refused file reads it.
 */
const declared = (read: InstalledCatalog): InstalledCatalog =>
	read.kind === "absent"
		? read
		: {
				kind: "present",
				catalog: {
					...read.catalog,
					tables: Arr.map(read.catalog.tables, (t) => ({
						...t,
						columns: Arr.map(t.columns, (c) => ({
							...c,
							statistics: Option.map(c.statistics, (st) =>
								Arr.join(Arr.take(Str.split(" ")(st), 2), " ")
							)
						}))
					}))
				}
			}

/** The ledger (observedLedger) and the declared catalog of `schema`, read back. */
export const observedState = (m: MigrationSession, schema: string) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const ledger = yield* observedLedger(m, schema)
		const catalog = yield* readCatalog(substrate.admin, [schema])
		return { ledger, catalog: declared(catalog) }
	})

/** An apply refused before any statement of it ran: its refusal, the ledger and the catalog of `schema` read back
 * unchanged around it, and the ledger after it. */
export const ranNothing = <A>(
	m: MigrationSession,
	schema: string,
	attempt: Effect.Effect<A, MigrateError>
) =>
	Effect.gen(function* () {
		const before = yield* observedState(m, schema)
		const refused = yield* refusal(attempt)
		const after = yield* observedState(m, schema)
		assert.deepEqual(after.ledger, before.ledger, "nothing ran: the ledger")
		assert.deepEqual(after.catalog, before.catalog, "nothing ran: the catalog")
		return { refused, ledger: after.ledger }
	})
