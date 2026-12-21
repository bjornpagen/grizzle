import { assert } from "@bjornpagen/testing/assert"
import type { PgMember } from "@bjornpagen/testing/resources"
/**
 * What the crossing's properties over qti-pie's document history share (test/pg/adopt/crossing-stamp.test.ts and
 * crossing-budget.test.ts): QTI's v1 installation at C4 (T1's committed folders, then C4's renamed layout, each by its
 * own engine's deployment entry point) in a case's database, its DocumentChange alone holding rows, and next-history
 * (layer Changes over History, DocumentChange's `at` a clock stamp) installed beside it by Next's command line as the
 * case's installer, the crossing drafted.
 */
import { Effect } from "effect"
import {
	c4QtiLayout,
	c4QtiMigrations,
	type Codes,
	codeOf,
	inTransaction,
	installNext,
	installerOf,
	jsonFile,
	makeInstaller,
	type NextRun,
	nextHeld,
	type QtiV1,
	ranText,
	type Services,
	t1Qti,
	v1Codes
} from "#test/pg/adopt/adopt.fixtures.ts"
import { dropRoles } from "#test/pg/cli/cli.fixtures.ts"

/** The Next project of the history crossing. */
export const historyFixture = "next-history"

/** The installation's root, as test/fixtures/next-history declares it: layer Changes over History. */
export const historyRoot = "Changes"

/** The schema of next-history's DocumentChange (layer History, v1's layer of the same name). */
export const historyStored = "History"

/** v1's table of DocumentChange at C4. */
export const v1Changes = "qti_history.document_change"

/**
 * QTI's installation at C4 in the case's database, empty: T1's committed folders migrated by T1's engine, then C4's
 * renamed layout by C4's; v1's codebook (its rosters) answered.
 */
export const installQtiC4 = (q: QtiV1): Effect.Effect<Codes, never, Services> =>
	Effect.gen(function* () {
		const installed = yield* t1Qti(q, "migrate")
		assert.equal(installed.exit, 0, `T1 migrate: ${ranText(installed)}`)
		const layout = yield* c4QtiLayout(q)
		assert.ok(layout.kind === "held", layout.kind === "failed" ? layout.detail : "")
		return v1Codes(yield* jsonFile(`${c4QtiMigrations(q)}/qti/snapshot.json`))
	})

/** Documents `from` + 1 to `to`, each with `changes` changes (seq 0 to changes - 1), stamped at `at`. */
interface Changes {
	readonly from: number
	readonly to: number
	readonly changes: number
	/** Each change's stamp: an int8 expression over the document's number `i` and the change's `seq`. */
	readonly at: string
}

/** A document's identifier, by its number. */
export const identifierOf = (i: number): string => `doc-${String(i)}`

/**
 * v1's DocumentChange rows of `docs`, every other v1 relation left empty, as the superuser in one transaction with
 * session_replication_role replica: v1 holds DocumentChange to DocumentKey and VersionDocument by native foreign keys
 * and guards its tables by triggers, all of which replica leaves unfired, so DocumentChange alone holds rows (a
 * crossing of any other populated v1 relation is refused: Next holds none of them). Every row meets v1's checks: a
 * live, store-sourced item created and updated at one millisecond instant, its sequence gapless from 0.
 */
export const seedChanges = (member: PgMember, database: string, codes: Codes, docs: Changes) =>
	inTransaction(
		member,
		database,
		"superuser",
		`SET LOCAL session_replication_role = replica;
INSERT INTO ${v1Changes} (identifier, kind, at, created_at, floor, has_metadata, has_owner, has_tools, metadata_seq, owner_seq, seq, source, standing, tools_seq, updated_at, version)
SELECT 'doc-' || i, ${codeOf(codes, "DocumentRoot", "item")}, ${docs.at}, 1700000000000000, 0, false, false, false, 0, 0, seq, ${codeOf(codes, "ChangeSource", "store")}, ${codeOf(codes, "Standing", "live")}, 0, 1700000000000000, 0
  FROM pg_catalog.generate_series(${String(docs.from + 1)}, ${String(docs.to)}) AS i
 CROSS JOIN pg_catalog.generate_series(0, ${String(docs.changes - 1)}) AS seq;
SET LOCAL session_replication_role = origin`
	)

/** next-history installed fresh beside v1 in the case's database, as the case's installer, and the crossing drafted. */
export const crossHistory = (
	checkout: string,
	project: string,
	member: PgMember,
	database: string
) =>
	Effect.gen(function* () {
		yield* dropRoles(member, database, historyRoot)
		const installer = installerOf(database)
		yield* makeInstaller(member, database, installer)
		const run: NextRun = { checkout, project, member, database, installer }
		yield* installNext(run, historyFixture)
		return run
	})

/** `grizzle migrate cross` of v1's QTI installation at C4 into next-history, with no rename (v1's History is Next's). */
const historyCrossArgv = (q: QtiV1): ReadonlyArray<string> => [
	"migrate",
	"cross",
	"grizzle.config.ts",
	historyRoot,
	"--from",
	`${c4QtiMigrations(q)}/qti`
]

/** The crossing of v1's QTI installation drafted as next-history's next folder. */
export const draftHistoryCrossing = (run: NextRun, q: QtiV1) => nextHeld(run, historyCrossArgv(q))
