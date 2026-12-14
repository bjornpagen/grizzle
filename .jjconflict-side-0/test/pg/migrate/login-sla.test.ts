/**
 * A login's declared SLA (login(...)'s `sla`, core/sla.ts Sla) is its role's transaction_timeout, which PostgreSQL holds
 * and enforces: a transaction of the login whose client is gone, idle or mid-statement, ends at its SLA and releases
 * its locks, so a session waiting on one of them goes on.
 *
 * A case installs a schema whose login `desk` declares `first` milliseconds, through its generated migration, then
 * migrates to the same schema declaring `later` milliseconds (deploy/diff/diff.ts defaults), each migrate ending in its
 * drift check, which holds the login's stored settings to the snapshot's (adapter/admission/roles.ts roleDifferences).
 * After each version pg_db_role_setting holds the login's transaction_timeout at the milliseconds that version
 * declares. Then a session of `desk`, as its role `scribe`, opens a transaction and inserts a Note, holding the key's
 * lock until its transaction ends, and its client goes silent without closing: idle in its transaction, or running a
 * statement that outlasts the SLA, seen running (pg_stat_activity), or in the block a failed statement aborted, whose
 * locks the failure released (src/backend/access/transam/xact.c AbortTransaction, which disarms transaction_timeout).
 * The owner's session inserts a Note at the same key: seen waiting on the silent session's transaction
 * (pg_blocking_pids), it completes once PostgreSQL ends that transaction by its transaction_timeout (FATAL 25P04,
 * src/backend/tcop/postgres.c ProcessInterrupts), rolling its row back; after the aborted block, once the silent
 * backend is gone, ended by its idle_in_transaction_session_timeout (FATAL 25P03), which PostgreSQL arms only below a
 * positive transaction_timeout (postgres.c PostgresMain). The silent session's last statement, the sleep it runs or the
 * one its client sends after, fails with its session ended. No clock decides the verdict: with neither setting stored a
 * case would wait for good, and the stored timeouts, read after each migration, are judged after the case, so a
 * wrong one fails by what it does first; the first case's client is silent in an aborted block.
 *
 * Oracle: PostgreSQL's catalog (pg_db_role_setting) and its transaction_timeout (src/backend/access/transam/xact.c
 * StartTransaction arms it, postgres.c ends the session past it).
 *
 * Box, exhausted: every pair of a first and a later SLA of two or three seconds, each with the client silent while
 * idle in its transaction, while running a statement, or in an aborted block. Features: the SLA kept, raised and lowered by the later
 * version, and each silence.
 */

import { assert, defined, nonEmpty } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Fiber, Option, Result } from "effect"
import { roleNameOf } from "#adapter/served/served.ts"
import { identifierOf, identity, type InstallationKey } from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { int4 } from "#compiler/public/fields.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { noPlaceholders, type Version } from "#test/support/install-migrate.ts"
import { migrated } from "#test/support/installed.ts"
import { parsedKey, parsedName } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import type { RawQueryResult, SqlError } from "#test/support/pg.ts"
import { waitedOrEnded } from "#test/support/substrate/barrier.ts"
import { roleSession, Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

const Note = relation("Note", { id: int4, n: int4 }, ["id"])

/**
 * How the silent session's client goes silent: between statements, while one runs, or after one failed, in the aborted
 * transaction block, whose locks the failure released, waiting for a ROLLBACK.
 */
const silences = ["aborted", "idle", "running"] as const
type Silence = (typeof silences)[number]

/** The login's SLA at the first version and at the later one, in milliseconds, and the silence of the client. */
interface SlaCase {
	readonly first: number
	readonly later: number
	readonly silence: Silence
}

type SlaFeature = "sla kept" | "sla raised" | "sla lowered" | `silent ${Silence}`

/**
 * The SLAs a case declares: long enough that the silent session's BEGIN and INSERT, and the owner's wait on it being
 * seen, finish well inside it on a loaded machine, short enough that a case waits a few seconds.
 */
const slas = [2_000, 3_000] as const

/** Every pair of SLAs, each with either silence. */
const box: Gen<SlaCase> = (s) =>
	s.draw(
		element<SlaCase>(
			nonEmpty(
				Arr.flatMap(slas, (first) =>
					Arr.flatMap(slas, (later) => Arr.map(silences, (silence) => ({ first, later, silence })))
				),
				"the cases"
			)
		)
	)

/** A statement that outlasts every SLA a case declares, an hour, which the silent session runs when its client goes silent
 * mid-statement. */
const sleep = "SELECT pg_catalog.pg_sleep(3600)"

/** A statement of the silent session, its answer or its error. */
type Answered = Result.Result<RawQueryResult, SqlError>

/** How the silent session went silent: idle in its transaction, or running its sleep, whose answer is still to come. */
type Silent =
	| { readonly kind: "idle" }
	| { readonly kind: "running"; readonly statement: Fiber.Fiber<Answered> }
	| { readonly kind: "aborted" }

/** The version under `name` whose login `desk`, of the role `scribe` inserting Notes, takes at most `millis` a call. */
const versionOf = (name: string, millis: number) => {
	const base = schema(name, [Note], [])
	const scribe = role(
		base,
		"scribe",
		{ Note },
		{ writes: { Note: "insert" }, contexts: [], scope: {} }
	)
	return {
		base,
		scribe,
		desk: login(base, "desk", [scribe], { connections: 4, sla: { millis }, workload: [] })
	}
}

const slaCase = (spec: SlaCase, c: Case<SlaFeature>) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const declared = [spec.first, spec.later] as const
		const versions: Array<ReturnType<typeof versionOf>> = []
		/** Each version's login's stored timeouts, read after its migration and judged after the silent session's case,
		 * so a wrong setting fails by what it does to a silent client, and the catalog's reading after. */
		const observed: Array<ReadonlyArray<unknown>> = []
		const keys: Array<InstallationKey> = []
		const at =
			(millis: number) =>
			(name: string): Version => {
				keys.push(parsedKey(name))
				const v = versionOf(name, millis)
				versions.push(v)
				return { schema: v.base, logins: [v.desk] }
			}
		const m = yield* migrated({
			label: "loginsla",
			schemaName: { kind: "unique" },
			first: at(spec.first),
			later: [at(spec.later)],
			apply: noPlaceholders,
			declared: () => noDeclarations,
			observe: Option.some((version, owner) =>
				Effect.gen(function* () {
					const v = defined(versions[version], "the version's login")
					const held = yield* owner.values(
						"SELECT c FROM pg_catalog.pg_db_role_setting AS s, pg_catalog.unnest(s.setconfig) AS c WHERE s.setrole = $1::text::pg_catalog.regrole AND s.setdatabase = 0 AND (c LIKE 'transaction\\_timeout=%' OR c LIKE 'idle\\_in\\_transaction\\_session\\_timeout=%') ORDER BY c",
						[roleNameOf(v.desk, defined(keys[0], "the installation's key"), { kind: "stems" })]
					)
					observed[version] = Arr.map(held, (row) => row[0])
				})
			)
		})
		const v = defined(versions[1], "the later version")
		const table = `${quoteIdent(m.schema)}.${quoteIdent(identifierOf(identity.table(parsedName("Note"))))}`
		const credentials = yield* substrate.login(roleNameOf(v.desk, m.key, { kind: "stems" }))
		const silent = yield* substrate.session({
			...roleSession(credentials),
			role: Option.some({
				name: roleNameOf(v.scribe, m.key, { kind: "stems" }),
				installation: m.installation.names.schema,
				claims: { kind: "none" }
			}),
			label: "silent"
		})
		yield* silent.begin
		yield* silent.query(`INSERT INTO ${table} (id, n) VALUES (1, 1)`, [])
		/** The silent session's statement `sql`, its answer or its error. */
		const answered = (sql: string): Effect.Effect<Answered> => Effect.result(silent.query(sql, []))
		/** Whether the silent session's backend is seen running its sleep before the sleep's answer comes. */
		const seenSleeping = (statement: Fiber.Fiber<Answered>) =>
			Effect.gen(function* () {
				for (;;) {
					if (statement.pollUnsafe() !== undefined) {
						return false
					}
					const rows = yield* substrate.admin.queryValues(
						"SELECT 1 FROM pg_catalog.pg_stat_activity WHERE pid = $1::int4 AND state = 'active' AND wait_event = 'PgSleep'",
						[silent.pid]
					)
					if (rows.length > 0) {
						return true
					}
					yield* Effect.yieldNow
				}
			})
		/** Until the silent session's backend is gone: PostgreSQL ended its session. */
		const backendGone = Effect.gen(function* () {
			for (;;) {
				const rows = yield* substrate.admin.queryValues(
					"SELECT 1 FROM pg_catalog.pg_stat_activity WHERE pid = $1::int4",
					[silent.pid]
				)
				if (rows.length === 0) {
					return
				}
				yield* Effect.yieldNow
			}
		})
		/** How the silent session goes silent, from its open transaction holding the key's lock. */
		const silence = (kind: Silence): Effect.Effect<Silent, SqlError> => {
			switch (kind) {
				case "idle":
					return Effect.succeed({ kind: "idle" })
				case "running":
					return Effect.gen(function* () {
						const statement = yield* Effect.forkChild(answered(sleep))
						const seen = yield* seenSleeping(statement)
						assert.ok(seen, "the silent session is seen running its sleep inside its transaction")
						return { kind: "running", statement }
					})
				case "aborted":
					return Effect.map(answered("SELECT 1 / 0"), (failed) => {
						assert.ok(
							Result.isFailure(failed),
							"the silent session's division by zero fails its block"
						)
						return { kind: "aborted" }
					})
			}
		}
		const insert = m.owner.query(`INSERT INTO ${table} (id, n) VALUES (1, 2)`, [])
		/** The owner's insert at the silent session's key, seen waiting on the silent transaction, which holds the key,
		 * and completing once PostgreSQL ends that transaction. */
		const insertedPastWait = Effect.gen(function* () {
			const waiting = yield* Effect.forkChild(insert)
			const wait = yield* waitedOrEnded(
				substrate.admin,
				waiting,
				Effect.succeedSome(m.owner.pid),
				Effect.succeedSome(silent.pid)
			)
			assert.ok(
				wait !== "ended",
				"the owner's insert is seen waiting on the silent session's transaction before it completes"
			)
			yield* Fiber.join(waiting)
		})
		/** The silent session's last statement, once the owner's insert is through: after the silent transaction ended,
		 * the statement its idle client sends, or the sleep it ran; after the aborted block's session ended, the ROLLBACK
		 * its client sends, the owner's insert, which the failure's release of the block's locks let through, between. */
		const ended = (state: Silent): Effect.Effect<Answered, SqlError> => {
			switch (state.kind) {
				case "idle":
					return Effect.andThen(insertedPastWait, answered("SELECT 1"))
				case "running":
					return Effect.andThen(insertedPastWait, Fiber.join(state.statement))
				case "aborted":
					return backendGone.pipe(Effect.andThen(insert), Effect.andThen(answered("ROLLBACK")))
			}
		}
		const silenced = yield* silence(spec.silence)
		const last = yield* ended(silenced)
		for (const [version, sla] of declared.entries()) {
			assert.deepEqual(
				defined(observed[version], "the version's stored timeouts"),
				[`idle_in_transaction_session_timeout=${sla}`, `transaction_timeout=${sla + 1}`],
				`pg_db_role_setting holds the SLA version ${version} declares as the login's idle_in_transaction_session_timeout, and one millisecond past it as its transaction_timeout`
			)
		}
		assert.ok(
			Result.isFailure(last),
			"the silent session's last statement fails: PostgreSQL ended its session"
		)
		c.note(`silent ${spec.silence}`)
		c.note(
			spec.later === spec.first
				? "sla kept"
				: spec.later > spec.first
					? "sla raised"
					: "sla lowered"
		)
	})

/** A login's declared SLA is installed and migrated as its transaction_timeout, which ends a silent client's transaction. */
export const aLoginsDeclaredSlaIsInstalledAndMigratedAndEndsATransactionWhoseClientIsSilentReleasingItsLocks =
	property.exhaust(finite(box), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"sla kept",
			"sla raised",
			"sla lowered",
			"silent idle",
			"silent running",
			"silent aborted"
		] satisfies ReadonlyArray<Reached<SlaFeature>>,
		check:
			({ substrate }, c: Case<SlaFeature>) =>
			(spec) =>
				slaCase(spec, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "pg_db_role_setting after each migration, and PostgreSQL's transaction_timeout ending a silent client's transaction (xact.c StartTransaction, postgres.c ProcessInterrupts)"
		},
		box: "every pair of a first and a later SLA of two or three seconds, each with the client silent idle, running or in an aborted block",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/roles.ts",
				original:
					"\t\tappendAll(loginDefaults, settings([...roleDefaultSettings, ...slaSettings(login.login.sla)]))",
				replacement: "\t\tappendAll(loginDefaults, settings(roleDefaultSettings))",
				why: "A login's role stores neither timeout: pg_db_role_setting holds none, and the silent session holds its lock, or its aborted block, until its client closes."
			},
			{
				file: "packages/engine/src/core/sla.ts",
				original: "export const transactionTimeoutMillis = (sla: Sla): number => sla.millis + 1\n",
				replacement: "export const transactionTimeoutMillis = (sla: Sla): number => sla.millis\n",
				why: "transaction_timeout is stored at the SLA, equal to idle_in_transaction_session_timeout, so PostgreSQL never arms the idle timeout: the first case's silent client's aborted block is never ended, and its backend never goes."
			}
		]
	})
