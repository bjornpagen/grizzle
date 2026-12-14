import { awaitFact } from "@bjornpagen/testing/fact"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Duration, Effect, Fiber, Option, Result } from "effect"
import { after, Sla } from "#adapter/deadline.ts"
import { fenceOf } from "#adapter/migrate/apply.ts"
import { type HeadVerdict, watchOf } from "#adapter/pool/head.ts"
import { oneShotStatement, readFrame } from "#adapter/wire/batch.ts"
import { controlTexts } from "#adapter/wire/batch.ts"
import { SchemaFingerprint } from "#compiler/core/ids.ts"
import { prepared } from "#compiler/core/prepared.ts"
import { ledgerStatements } from "#compiler/deploy/ledger/ledger.ts"
import { servedSession } from "#compiler/program/session.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { framedNow } from "#test/support/deadline.ts"
import {
	digestHexOf,
	fenceSql,
	flightSnapshot,
	ledgerPrologue,
	unclaimed
} from "#test/support/flight/model.ts"
import { clusterConnection, parsedConnection } from "#test/support/pg.ts"
import { sealSession } from "#test/support/session-seal.ts"
import { testSql } from "#test/support/sql.ts"
import { openSession } from "#test/support/substrate/session.ts"
import { freshSchema, Substrate } from "#test/support/substrate/substrate.ts"
import { tappedSession } from "#test/support/wire-tap.ts"

/**
 * Where the head stands as a wait joins, and the image it waits for:
 *
 * - `atHead`: the image is the head's complete target, no migration: AtHead at once.
 * - `behind`: an ordinary migration, flip before migrate: the image is the next folder's target, which no folder
 *   records yet, its served call refused Behind (not Migrated); the migration begins after the wait joined: AtHead once
 *   it commits, whether the watch's first check ran before the migration took the ledger or queued behind it.
 * - `midMigration`: the same image, the migration holding the ledger as the wait joins, committed once the watch's
 *   check waits on its lock: AtHead.
 * - `oldMidMigration`: the old image, the head's target, alike: PastHead, never AtHead read from the head the running
 *   migration has not yet moved.
 * - `past`: the old image after the migration committed, its served call refused Migrated: PastHead.
 * - `deadline`: the new image, the migration holding the ledger past the wait's deadline: StoreBehind.
 */
export const headSituations = [
	"atHead",
	"behind",
	"midMigration",
	"oldMidMigration",
	"past",
	"deadline"
] as const
export type HeadSituation = (typeof headSituations)[number]

/** Each situation, one case each. */
export const headCases: Gen<HeadSituation> = (source) => source.draw(element(headSituations))

/** The deadline of the `deadline` situation's wait, which the migration it waits for outlasts. */
const shortMillis = 400

/** The next folder's target: the new image's snapshot, which no folder records before the migration. */
const nextSnapshot = SchemaFingerprint(digestHexOf("head-wait-next"))

/** The image each situation waits for (see headSituations). */
const imageOf = (x: HeadSituation): SchemaFingerprint =>
	x === "atHead" || x === "oldMidMigration" || x === "past" ? flightSnapshot : nextSnapshot

/**
 * What a situation answers: its verdict's tag, or StoreBehind where its deadline passed first, and the served call's
 * refusal reason where it makes one.
 */
export interface HeadOutcome {
	readonly verdict: HeadVerdict["_tag"] | "StoreBehind"
	readonly served: string
}

/** The specification of each situation (headSituations). */
export const expectedHead = (x: HeadSituation): HeadOutcome => {
	switch (x) {
		case "atHead":
			return { verdict: "AtHead", served: "none" }
		case "behind":
			return { verdict: "AtHead", served: "Behind" }
		case "midMigration":
			return { verdict: "AtHead", served: "none" }
		case "oldMidMigration":
			return { verdict: "PastHead", served: "none" }
		case "past":
			return { verdict: "PastHead", served: "Migrated" }
		case "deadline":
			return { verdict: "StoreBehind", served: "none" }
	}
}

/** A Sla of `millis`, parsed as a caller's. */
const slaOf = (millis: number): Sla => Result.getOrThrow(Sla.parse(Duration.millis(millis)))

/**
 * The case: the real fence and guard in a fresh schema (test/support/flight/model.ts fenceSql), one complete folder
 * at flightSnapshot; the layer's head watch over a session of the owner (adapter/pool/head.ts watchOf), its texts the
 * served file's (engine deploy/ledger/ledger.ts HeadStatements); and a migration on a session of its own, one transaction
 * of the apply runner's own statements: its fence (adapter/migrate/apply.ts fenceOf: the ledger's lock taken in its
 * queue, as the runner's queued attempt takes it, since a watch's check may hold the ledger's ACCESS SHARE as the
 * migration begins, and the head's NOTIFY), the next folder's row and the head at its target, complete. Returns the
 * outcome.
 */
export const runHeadCase = (x: HeadSituation) =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const owner = s.owner.role
		const raw = yield* s.schema(freshSchema)
		for (const { sql, params } of fenceSql(raw, owner)) {
			yield* s.admin.query(sql, params)
		}
		const ledger = ledgerStatements(raw)
		if (!ledger.ok) {
			return yield* Effect.die(ledger.error)
		}
		const statements = ledger.value
		const migration = yield* openSession(s.cluster, {
			database: s.database,
			credentials: s.owner,
			label: "the migration"
		})
		/** The migration's transaction up to its COMMIT, holding the ledger. */
		const begin = Effect.gen(function* () {
			yield* migration.values("BEGIN", [])
			for (const f of fenceOf(statements, "open", {
				kind: "queued",
				millis: 60_000,
				hold: 60_000
			})) {
				if (f.statement._tag !== "oneShot") {
					return yield* Effect.die(new Error("a fence statement sent one-shot"))
				}
				yield* migration.values(f.statement.sql, [])
			}
			yield* migration.values(
				statements.recordFolder.text,
				statements.recordFolder.bind<string | number>({
					folder: "2_next",
					source: flightSnapshot,
					target: nextSnapshot,
					files: 0,
					meta: digestHexOf("head-wait"),
					started: 0
				})
			)
			yield* migration.values(
				statements.recordHead.text,
				statements.recordHead.bind<string | number>({
					folder: "2_next",
					target: nextSnapshot,
					recorded: 0,
					files: 0
				})
			)
		})
		/** The migration's COMMIT. */
		const commit = Effect.asVoid(migration.values("COMMIT", []))
		/**
		 * Done once a backend waits on the migration's lock: the watch's check queued behind the ledger's ACCESS
		 * EXCLUSIVE, as pg_blocking_pids reports it.
		 */
		const queuedBehind = awaitFact(
			s.admin
				.queryValues(
					"SELECT count(*)::text FROM pg_catalog.pg_stat_activity AS a WHERE $1::int4 = ANY (pg_catalog.pg_blocking_pids(a.pid))",
					[migration.pid]
				)
				.pipe(Effect.map((rows) => (rows[0]?.[0] === "0" ? Option.none() : Option.some(rows))))
		)
		/** A served call of the image, a read behind the real prologue: the reason its fence refused it, or none. */
		const served = (image: SchemaFingerprint) =>
			Effect.gen(function* () {
				const tapped = yield* tappedSession({
					cluster: s.cluster,
					database: s.database,
					role: owner,
					password: s.owner.password
				})
				const sealed = yield* Effect.orDie(sealSession(tapped.session, raw))
				const ran = yield* Effect.result(
					framedNow(
						sealed,
						readFrame(ledgerPrologue(raw, statements, "none", unclaimed, image), noAdvice),
						[oneShotStatement(testSql("SELECT 1::text"), [])]
					)
				)
				return Result.isFailure(ran) && ran.failure._tag === "StaleSnapshot"
					? ran.failure.reason._tag
					: "none"
			})
		const watch = yield* watchOf({
			session: {
				...parsedConnection(clusterConnection(s.cluster, s.database, s.owner.password), owner),
				startup: { kind: "owner" },
				controls: controlTexts(servedSession)
			},
			head: {
				listen: prepared(statements.head.listen),
				bound: prepared(statements.head.bound),
				lock: prepared(statements.head.lock),
				admission: prepared(statements.head.admission)
			},
			fingerprint: imageOf(x)
		}).pipe(Effect.orDie)
		const wait = (millis: number) =>
			Effect.flatMap(after(slaOf(millis)), (deadline) =>
				watch.join(deadline).pipe(
					Effect.map((verdict): HeadOutcome["verdict"] => verdict._tag),
					Effect.catchTag("StoreBehind", (behind) => Effect.succeed(behind._tag)),
					Effect.orDie
				)
			)
		const long = 10_000
		switch (x) {
			case "atHead":
			case "past": {
				if (x === "past") {
					yield* begin
					yield* commit
				}
				const refused = x === "past" ? yield* served(flightSnapshot) : "none"
				const verdict = yield* wait(long)
				return { verdict, served: refused }
			}
			case "behind": {
				const refused = yield* served(nextSnapshot)
				const waiting = yield* Effect.forkChild(wait(long), { startImmediately: true })
				yield* begin
				yield* commit
				const verdict = yield* Fiber.join(waiting)
				return { verdict, served: refused }
			}
			case "midMigration":
			case "oldMidMigration": {
				yield* begin
				const waiting = yield* Effect.forkChild(wait(long), { startImmediately: true })
				yield* queuedBehind
				yield* commit
				const verdict = yield* Fiber.join(waiting)
				return { verdict, served: "none" }
			}
			case "deadline": {
				yield* begin
				const verdict = yield* wait(shortMillis)
				yield* commit
				return { verdict, served: "none" }
			}
		}
	})
