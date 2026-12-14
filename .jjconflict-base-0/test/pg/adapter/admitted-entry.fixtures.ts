import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Predicate, Result, String as Str } from "effect"
import {
	nothingImmediate,
	type Frame,
	oneShotStatement,
	readFrame,
	writeFrame
} from "#adapter/wire/batch.ts"
import { SchemaFingerprint } from "#compiler/core/ids.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { ledgerStatements } from "#compiler/deploy/ledger/ledger.ts"
import { ledgerHeadTableName } from "#compiler/physical/ddl/ledger.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { framedNow } from "#test/support/deadline.ts"
import { pgCluster } from "#test/support/env.ts"
import { fenceSql, ledgerPrologue, prologueIn, unclaimed } from "#test/support/flight/model.ts"
import { sealSession } from "#test/support/session-seal.ts"
import { testSql } from "#test/support/sql.ts"
import { openSession } from "#test/support/substrate/session.ts"
import { freshSchema, Substrate } from "#test/support/substrate/substrate.ts"
import { tappedSession } from "#test/support/wire-tap.ts"

/** What a case runs behind the prologue: a Db's read, or its write, one framed flight each. */
const paths = ["read", "write"] as const
type EntryPath = (typeof paths)[number]

/**
 * The snapshot the case's Db stands at: the ledger head's own target, every folder complete (`admitted`); or another
 * one (`stale`), a Db admitted before a migration that has since completed.
 */
const standings = ["admitted", "stale"] as const
type Standing = (typeof standings)[number]

/** A case: what runs, and at what snapshot. */
interface EntryCase {
	readonly path: EntryPath
	readonly standing: Standing
}

/** Every path at every standing, one case each. */
export const entryCases: Gen<EntryCase> = (source) => ({
	path: source.draw(element(paths)),
	standing: source.draw(element(standings))
})

/**
 * What a case ends in: its flight ran, the snapshot guard's read of the ledger head run inside a routine as many times
 * as `guardCalls` says (pg_stat_statements' nested executions of a statement over the head, which only the guard runs);
 * or it was refused, by its tag.
 */
type EntryOutcome =
	| { readonly kind: "ran"; readonly guardCalls: string }
	| { readonly kind: "refused"; readonly tag: string }

/**
 * The specification: an admitted Db's transaction runs and enters no routine of the snapshot guard, its entry reading
 * the ledger head itself (physical/ddl/ledger.ts snapshotAdmission); a stale Db's is refused, by the guard, as
 * StaleSnapshot.
 */
export const expectedOf = (x: EntryCase): EntryOutcome =>
	x.standing === "admitted"
		? { kind: "ran", guardCalls: "0" }
		: { kind: "refused", tag: "StaleSnapshot" }

/**
 * The settings that turn pg_stat_statements on in the case's database alone, nested statements counted (each the
 * owner's to set, pg.config.ts ownerParameters).
 */
const tracked = ["compute_query_id = 'on'", "pg_stat_statements.track = 'all'"] as const

/** A fingerprint no folder of the case's ledger targets. */
const elsewhere = SchemaFingerprint(Str.repeat(32)("00"))

/**
 * The case's run on its substrate: the real fence and guard in a fresh schema (test/support/flight/model.ts fenceSql),
 * one complete folder; the database counting every statement for the sessions opened after, nested ones apart
 * (`tracked`); then, on a sealed session opened after, one framed flight behind the real prologue, at the ledger's
 * target or elsewhere, a read or a write of one row; then the executions of the ledger head's reads inside a routine,
 * read from pg_stat_statements by the owner.
 */
export const runCase = (x: EntryCase) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const owner = s.owner.role
		const raw = yield* s.schema(freshSchema)
		const table = `${quoteIdent(raw)}."p"`
		for (const { sql, params } of fenceSql(raw, owner)) {
			yield* s.admin.query(sql, params)
		}
		yield* s.admin.query(`CREATE TABLE ${table} ("k" int4 PRIMARY KEY)`, [])
		for (const setting of tracked) {
			yield* s.admin.query(`ALTER DATABASE ${quoteIdent(s.database)} SET ${setting}`, [])
		}
		const tapped = yield* tappedSession({
			cluster: s.cluster,
			database: s.database,
			role: owner,
			password: s.owner.password
		})
		const ledger = ledgerStatements(raw)
		if (!ledger.ok) {
			return yield* Effect.die(ledger.error)
		}
		const prologue =
			x.standing === "admitted"
				? prologueIn(raw)
				: ledgerPrologue(raw, ledger.value, "none", unclaimed, elsewhere)
		const frame: Frame =
			x.path === "read"
				? readFrame(prologue, noAdvice)
				: writeFrame(prologue, nothingImmediate, noAdvice)
		const statement = oneShotStatement(
			testSql(
				x.path === "read"
					? `SELECT count(*)::text FROM ${table}`
					: `INSERT INTO ${table} ("k") VALUES (1)`
			),
			[]
		)
		const sealed = yield* Effect.orDie(sealSession(tapped.session, raw))
		const ran = yield* Effect.result(framedNow(sealed, frame, [statement]))
		if (Result.isFailure(ran)) {
			const refused: EntryOutcome = { kind: "refused", tag: ran.failure._tag }
			return refused
		}
		const statistics = yield* openSession(s.cluster, {
			database: pgCluster.owner,
			credentials: s.owner,
			label: "statement statistics"
		})
		const rows = yield* statistics.values(
			"SELECT coalesce(sum(s.calls), 0)::text FROM public.pg_stat_statements AS s JOIN pg_catalog.pg_database AS d ON d.oid = s.dbid WHERE d.datname = $1::text AND NOT s.toplevel AND pg_catalog.strpos(s.query, $2::text) > 0",
			[s.database, ledgerHeadTableName]
		)
		const cells = Arr.flatMap(rows, (row) => Arr.filter(row, Predicate.isString))
		const outcome: EntryOutcome = { kind: "ran", guardCalls: Arr.join(cells, ",") }
		return outcome
	})
