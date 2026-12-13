/** What budget.test.ts reads: its batch of Shelf documents, its apply and the load's statements as PostgreSQL counts them. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"
import { apply } from "#adapter/load/run.ts"
import { servedCompiler } from "#adapter/public/compile.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { type Document, factsOf } from "#test/pg/load/shelf.documents.ts"
import { shelfFacts, textOfDocument } from "#test/pg/load/shelf.facts.ts"
import { shelfAt } from "#test/pg/load/shelf.fixtures.ts"
import { pgCluster } from "#test/support/env.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { loginLoad } from "#test/support/load/open.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { snapshotValue } from "#test/support/snapshot-json.ts"
import { superuserClient } from "#test/support/substrate/shared.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/** The books each apply loads, each its own: two editions a book. */
const booksPerApply = 100

/**
 * A batch: books `from` to `from` + `booksPerApply` - 1, each its first edition and its second, both of one text of its
 * own (Uses' law holds two editions a text), its body under Read's law (ten times the text), with all three pages of
 * each: two strata (an edition's predecessor is its book's first), so the apply's statements run twice, as a
 * QTI load's, whose documents are each their own key, run once a stratum.
 */
const batchOf = (from: number): ReadonlyArray<Document> =>
	Arr.flatMap([0, 1], (n) =>
		Array.from({ length: booksPerApply }, (_, i): Document => ({
			book: from + i,
			n,
			text: 1 + ((from + i) % 99),
			pages: 3,
			states: [],
			sources: [],
			kind: "edition"
		}))
	)

/** The first apply's batch, which warms the load's session. */
export const warming = batchOf(1)

/** The counted apply's batch, other books. */
export const counted = batchOf(1 + booksPerApply)

/** Every book the two batches load, shelved by the owner before them. */
const books = Array.from({ length: 2 * booksPerApply }, (_, i) => i + 1)

/** The rows a document states, every relation's facts of its call. */
export const rowsOf = (d: Document): number =>
	Arr.reduce(Rec.values(factsOf(d)), 0, (sum, rows: ReadonlyArray<unknown>) => sum + rows.length)

/** The settings that count every statement of the clone's, its plans' time among them, each the owner's to set. */
const tracked = [
	"compute_query_id = 'on'",
	"pg_stat_statements.track = 'all'",
	"pg_stat_statements.track_planning = 'on'"
] as const

/**
 * The bar QTI's load lands inside (QTI-service's landing condition, 13 Dec), measured on its CROSSING slice: an apply's
 * server time at most 1.84 ms a document, its laws' (the guards, checks, refills, the judge and the cut) at most 1.34,
 * over CROSSING's 55.7 rows a document (T1's tables, 9,106 documents, 507,000 rows). A Shelf document states fewer
 * rows, so the bar is held per row: each document's milliseconds over its rows, the work a load does growing with its
 * rows.
 *
 * The bar is reachable, as measured: CROSSING's real12 run (tree d0ce0c1d, advice absent, 7,671 documents attempted)
 * executed in 1.72 server ms a document, its laws in 0.78, before its stages' COPY; its 658 ms a document were its
 * plans, every statement planned again at every call (167,334 calls, 214,631 plans), which planning once a session
 * removes. The floor under it, CROSSING's rows COPYed and inserted into T1's indexed tables with no law, is 0.50 ms a
 * document.
 *
 * @limitKind ruling
 * @unit server milliseconds (pg_stat_statements' execution and planning) a row a document states
 * @scope one warm apply of a load, every statement it runs
 * @source QTI-service's landing condition; BULK-E's CROSSING census (rows a document) and floor
 */
export const barMsPerRow = { apply: 1.84 / 55.7, laws: 1.34 / 55.7 } as const

/** The one situation a case reaches: a warm apply, counted. */
export const budgetSituations = ["a warm apply"] as const

export const budgetGen: Gen<(typeof budgetSituations)[number]> = element(budgetSituations)

/** The kind of work a load statement does, by what its text writes and reads. */
export type Work = "stage" | "insert" | "law" | "catalog" | "frame"

/**
 * A load statement's kind, by its text: a COPY into a stage; a law's, a guard or a check answering (document, state,
 * owner, constraint, witness) or (document, state, constraint, detail), a refill writing a stored relation, the judge,
 * or the cut deleting a refused document's rows; the bracket's reads of the catalog; an insert of the documents' rows;
 * else its frame, the settings, locks and transaction ends.
 */
export const workOf = (text: string): Work => {
	const upper = Str.toUpperCase(Str.trimStart(text))
	if (Str.startsWith("COPY")(upper)) {
		return "stage"
	}
	if (Str.includes("pg_depend")(text) || Str.includes('"pg_rewrite"')(text)) {
		return "catalog"
	}
	if (
		Str.includes('"constraint", "witness"')(text) ||
		Str.includes('"constraint", "detail"')(text) ||
		Str.includes("__judge")(text) ||
		Str.includes("MERGE INTO")(upper) ||
		(Str.includes("INSERT INTO")(upper) && Str.includes('"."__stored_')(text)) ||
		Str.includes("DELETE FROM ")(upper)
	) {
		return "law"
	}
	if (Str.includes("INSERT INTO ")(upper)) {
		return "insert"
	}
	return "frame"
}

/** One statement's count: its calls, its plans, its execution's and planning's server milliseconds, and its text. */
export interface Counted {
	readonly calls: number
	readonly plans: number
	readonly ms: number
	readonly text: string
}

/**
 * Shelf, its loaded member compiled with plan advice `absent` (core/advice.ts PlanAdvice), as PlanetScale serves it
 * and QTI's PS-1280 load runs, shelved on the case's clone and loaded as the owner (adapter/load/run.ts) by two applies
 * on one load session,
 * `warming` then `counted`, each storing every document, the statement statistics reset between them; then every
 * statement of the clone's the counted apply ran, as PostgreSQL counts it, read as the bootstrap superuser, each under
 * its query id; and the text of the replay's end, the ROLLBACK a refused document's own call ends with and an apply,
 * which ends in COMMIT, never sends (the login's served session's `rollback`, adapter/load/run.ts calledRefusal), so
 * no apply that stores every document sends it.
 */
export const loadCounted = (installed: Installed) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const owner = yield* s.session({ ...ownerSession(), label: "budget owner" })
		const shelf = shelfAt(installed.declared)
		const names = namesOf(installed)
		yield* owner.query(
			`INSERT INTO ${names.table(shelf.Shelved)} (${names.column(shelf.Shelved, "book")}) SELECT b FROM pg_catalog.unnest($1::int4[]) AS b`,
			[`{${Arr.join(Arr.map(books, String), ",")}}`]
		)
		const [served] = yield* servedCompiler(
			shelf.login,
			snapshotValue({ ...installed.snapshot, planAdvice: "absent" }, installed.installation)
		).servedLoadsOf(
			shelf.login.workload,
			Arr.filter(installed.installation.loads, (load) => load.login === shelf.login.name)
		)
		if (served === undefined) {
			return yield* Effect.die(new Error("Shelf's login serves its loaded member's load file"))
		}
		for (const setting of tracked) {
			yield* s.admin.query(`ALTER DATABASE ${quoteIdent(s.database)} SET ${setting}`, [])
		}
		const loading = yield* loginLoad(installed, shelf.login).pipe(withLayer(NodeFileSystem.layer))
		const statistics = yield* Effect.orDie(
			superuserClient(s.cluster, pgCluster.owner, "load statement statistics")
		)
		const applied = (documents: ReadonlyArray<Document>, what: string) =>
			Effect.map(
				apply(
					loading,
					served,
					{ facts: shelfFacts, documents: Arr.map(documents, textOfDocument) },
					{}
				).pipe(withLayer(NodeFileSystem.layer)),
				(outcome) => {
					assert.deepEqual(
						Arr.map(outcome.verdicts, (v) => v.kind),
						Arr.map(documents, (): "stored" => "stored"),
						`${what} stores every document`
					)
				}
			)
		yield* applied(warming, "the warming apply")
		yield* Effect.orDie(statistics.query("SELECT public.pg_stat_statements_reset()", []))
		yield* applied(counted, "the counted apply")
		const rows = yield* Effect.orDie(
			statistics.query(
				"SELECT s.queryid::text, s.calls::text, s.plans::text, (s.total_exec_time + s.total_plan_time)::text, s.query FROM public.pg_stat_statements AS s JOIN pg_catalog.pg_database AS d ON d.oid = s.dbid WHERE d.datname = $1::text",
				[s.database]
			)
		)
		assert.ok(
			Arr.every(rows, (row) => row[0] !== null),
			"every statement of the clone's is counted under its query id"
		)
		return {
			statements: Arr.map(rows, (row): Counted => ({
				calls: Number(row[1]),
				plans: Number(row[2]),
				ms: Number(row[3]),
				text: String(row[4])
			})),
			replay: [(yield* servedFixture(installed, shelf.login)).login.file.session.rollback]
		}
	})
