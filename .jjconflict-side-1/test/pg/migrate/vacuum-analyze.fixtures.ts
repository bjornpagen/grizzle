/** What the property of vacuum-analyze.test.ts reads: the installation each case loads, and what it reads after. */

import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect } from "effect"
import { vacuumAnalyzeTargets } from "#adapter/migrate/statistics.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { int4 } from "#compiler/public/fields.ts"
import { mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { installFirst, serverOf } from "#test/support/pg/closed/codes.fixtures.ts"
import { migrationConnection, parsedTarget } from "#test/support/pg/migrate/support.ts"
import type { RawSession } from "#test/support/substrate/session.ts"
import { autovacuumOff, Substrate } from "#test/support/substrate/substrate.ts"

/** An immutable relation: a sitting's answer to an item, written once, never updated or deleted. */
const Answer = relation("Answer", { sitting: int4, item: int4, n: int4 }, ["sitting", "item"])

/** A mutable relation: a sitting's notes, which a later write may update in place. */
const Note = relation("Note", { sitting: int4, k: int4, n: int4 }, ["sitting", "k"])

/** A table the installation holds and no case writes a row of. */
const Unused = relation("Unused", { id: int4 }, ["id"])

/** The sittings, the items a case loads an answer of every sitting to, and the notes it loads of every sitting. */
const sittings = 500
const items = 20
const notes = 8

/**
 * Who runs `grizzle vacuum-analyze`: the migration identity, which owns every table and so holds MAINTAIN on it; or a
 * login of no grant at all, which VACUUM warns of and skips, table by table.
 */
export const runners = ["the migration identity", "a login without MAINTAIN"] as const
export type Runner = (typeof runners)[number]

/**
 * A relation's table's pages, as its visibility map counts them (pg_visibility_map_summary), its counted rows, and
 * the columns ANALYZE gave statistics (pg_statistic), which no VACUUM writes.
 */
interface Stood {
	readonly pages: string
	readonly allVisible: string
	readonly allFrozen: string
	readonly rows: string
	readonly analyzed: string
}

/**
 * `role` given USAGE on every schema of the installation, `levels`, by its owner, and nothing else, so VACUUM finds each
 * table, warns and skips it, and the restatement after it, which checks MAINTAIN, refuses.
 */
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

/** How a table stood, for a message. */
const shown = (s: Stood): string =>
	`${s.pages} pages, ${s.allVisible} all-visible, ${s.allFrozen} all-frozen, ${s.rows} rows counted, ${s.analyzed} columns analyzed`

/**
 * One case: Answer, Note and Unused installed through their first migration; every sitting's answer to every item and
 * each sitting's notes loaded, each sitting's rows in a transaction of their own; both tables read whole once, as a load's reads read
 * them, so the first read of each full page sets it all-visible on access without freezing it (PostgreSQL 19 heapam.c
 * heap_insert sets the page's prune hint, pruneheap.c heap_page_prune_opt sets the visibility map of a full page a
 * read-only scan reads, HEAP_PAGE_PRUNE_SET_VM with no FREEZE), and a later plain VACUUM skips each such page; then
 * `grizzle vacuum-analyze` (adapter/migrate/statistics.ts vacuumAnalyzeTargets) as `runner`.
 *
 * As the migration identity: every page of Answer, immutable, is all-visible and all-frozen, so no anti-wraparound
 * vacuum after the load reads or writes one again; every page of Note, mutable, is all-visible, and the full pages the
 * read set all-visible stay unfrozen, since a later write may replace their rows; each loaded table is counted its rows
 * and its columns analyzed (pg_statistic, which an aggressive VACUUM's own count of rows never writes); and Unused, of
 * no row, is of unknown size (-1), never counted 0. As a login without MAINTAIN: the
 * run is refused (42501) at the installation's first table, where VACUUM alone would warn and skip it, and Answer's
 * pages stand as the load's read left them, all-visible and none frozen.
 */
export const vacuumedAfterALoad = (runner: Runner) =>
	Effect.gen(function* () {
		const { m } = yield* installFirst("vacuum_analyze", (name) => ({
			version: {
				schema: schema(
					name,
					[Answer, Note, Unused],
					[mutable(Note), unit("Sitting", { sitting: int4 }, "keyed")]
				),
				logins: []
			}
		}))
		const answer = printObjectName(m.names.relation("Answer"))
		const note = printObjectName(m.names.relation("Note"))
		const unused = printObjectName(m.names.relation("Unused"))
		yield* (yield* Substrate).admin.query(
			autovacuumOff(`ARRAY['${answer}', '${note}', '${unused}']::pg_catalog.regclass[]`),
			[]
		)
		yield* Effect.forEach(
			Arr.range(1, sittings),
			(s) =>
				Effect.andThen(
					m.owner.query(
						`INSERT INTO ${answer} (sitting, item, n) SELECT ${String(s)}, i, i FROM pg_catalog.generate_series(1, ${String(items)}) AS i`,
						[]
					),
					m.owner.query(
						`INSERT INTO ${note} (sitting, k, n) SELECT ${String(s)}, k, 0 FROM pg_catalog.generate_series(1, ${String(notes)}) AS k`,
						[]
					)
				),
			{ discard: true }
		)
		yield* m.owner.query(`SELECT count(*) FROM ${answer}`, [])
		yield* m.owner.query(`SELECT count(*) FROM ${note}`, [])
		const substrate = yield* Substrate
		yield* substrate.superuser("CREATE EXTENSION IF NOT EXISTS pg_visibility")
		const stood = (table: string) =>
			substrate.superuserRead((rows) =>
				Effect.gen(function* () {
					const at = yield* rows(
						"SELECT extnamespace::pg_catalog.regnamespace::text FROM pg_catalog.pg_extension WHERE extname = 'pg_visibility'"
					)
					assert.equal(at.length, 1, "pg_visibility is installed once")
					const ns = String(at[0]?.[0])
					const found = yield* rows(
						`SELECT (pg_catalog.pg_relation_size('${table}') / 8192)::text, v.all_visible::text, v.all_frozen::text, c.reltuples::pg_catalog.int8::text, (SELECT count(*) FROM pg_catalog.pg_statistic AS s WHERE s.starelid = c.oid)::text FROM ${ns}.pg_visibility_map_summary('${table}') AS v, pg_catalog.pg_class AS c WHERE c.oid = '${table}'::pg_catalog.regclass`
					)
					assert.equal(found.length, 1, `${table} stands once`)
					const row = found[0]
					return {
						pages: String(row?.[0]),
						allVisible: String(row?.[1]),
						allFrozen: String(row?.[2]),
						rows: String(row?.[3]),
						analyzed: String(row?.[4])
					} satisfies Stood
				})
			)
		const loaded = yield* stood(answer)
		const loadedNotes = yield* stood(note)
		/** Every full page set all-visible by the read, the last page, partly filled, perhaps not; none frozen. */
		const readAllVisible = (t: Stood) =>
			Number(t.pages) >= 2 && Number(t.allVisible) >= Number(t.pages) - 1 && t.allFrozen === "0"
		assert.ok(
			readAllVisible(loaded) && readAllVisible(loadedNotes),
			`the load's read set the full pages all-visible and froze none: Answer ${shown(loaded)}, Note ${shown(loadedNotes)}`
		)
		const directory = { snapshot: m.snapshot, folders: m.folders }
		switch (runner) {
			case "the migration identity": {
				const reports = yield* vacuumAnalyzeTargets({
					connection: migrationConnection(substrate, m.ambientOwner.credentials),
					targets: [parsedTarget(directory)]
				})
				assert.equal(reports.length, 1, "one report, the one installation's")
				const vacuumed = Arr.flatMap(reports, (r) => Arr.map(r.vacuumed, (t) => t.name))
				assert.deepEqual(
					Arr.filter(
						[
							m.names.relation("Answer").name,
							m.names.relation("Note").name,
							m.names.relation("Unused").name
						],
						(name) => !Arr.contains(vacuumed, name)
					),
					[],
					"grizzle vacuum-analyze vacuums every table of the installation"
				)
				const answered = yield* stood(answer)
				assert.deepEqual(
					answered,
					{
						pages: loaded.pages,
						allVisible: loaded.pages,
						allFrozen: loaded.pages,
						rows: String(sittings * items),
						analyzed: "3"
					},
					"every page of an immutable relation is all-visible and all-frozen, its rows counted and its columns analyzed"
				)
				const noted = yield* stood(note)
				assert.deepEqual(
					{ allVisible: noted.allVisible, rows: noted.rows, analyzed: noted.analyzed },
					{ allVisible: noted.pages, rows: String(sittings * notes), analyzed: "3" },
					"every page of a mutable relation is all-visible, its rows counted and its columns analyzed"
				)
				assert.ok(
					Number(noted.allFrozen) <= Number(noted.pages) - Number(loadedNotes.allVisible),
					`a mutable relation's pages the load's read set all-visible stay unfrozen: ${shown(noted)}`
				)
				const none = yield* stood(unused)
				assert.equal(none.rows, "-1", "a table of no row is of unknown size, never counted 0")
				break
			}
			case "a login without MAINTAIN": {
				const stranger = yield* substrate.role(m.names.relation("Answer").schema, "stranger")
				yield* usageOnly(m.snapshot.levels, m.owner, stranger.role)
				const refused = yield* Effect.flip(
					vacuumAnalyzeTargets({
						connection: migrationConnection(substrate, stranger),
						targets: [parsedTarget(directory)]
					})
				)
				assert.deepEqual(
					{
						reason: refused.reason._tag,
						step: refused.reason._tag === "VacuumAnalyzeFailed" ? refused.reason.step.kind : "",
						code: String(serverOf(refused).sqlstate)
					},
					{ reason: "VacuumAnalyzeFailed", step: "table", code: "42501" },
					`a login without MAINTAIN is refused at a table, 42501: ${refused.message}`
				)
				const after = yield* stood(answer)
				assert.equal(after.allFrozen, "0", "a refused run froze no page")
				break
			}
		}
	})
