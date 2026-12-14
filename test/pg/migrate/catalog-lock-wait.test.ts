/**
 * Every statement of `grizzle migrate`'s session waits on a lock no longer than its lock wait, a read of the installed
 * catalog among them, and one refused so ends LockWaitExpired naming the holder (adapter/migrate/apply.ts boundSession,
 * lockWaitOfRead): the QTI-shaped installation at 2248ec04, adopted and repinned (v1-adoption.fixtures.ts), its Item
 * table held ACCESS EXCLUSIVE by a session idle in its transaction, which every whole view over Item's deparse waits on
 * (PostgreSQL 19 ruleutils.c, AcquireRewriteLocks); `grizzle migrate --lock-wait 0` is refused LockWaitExpired in
 * milliseconds, the holder's pid among its holders, where it waited with no bound before (11's stall, PIN 6).
 *
 * Oracle: specification, the lock wait's bound. Features: one box.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Clock, Effect, Fiber, String as Str } from "effect"
import { applyMigrations } from "#adapter/migrate/apply.ts"
import { committedInput } from "#adapter/migrate/input.ts"
import { committedInstallations } from "#cli/committed.ts"
import { targetOf } from "#cli/files-check.ts"
import { formerInternalName, identifierOf, identity, parseRolePrefix } from "#compiler/core/identity.ts"
import {
	adoptedWorkspace,
	installedAtPin,
	loginRenames,
	ranOk,
	t1Pin
} from "#test/pg/migrate/v1-adoption.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"
import { migrationConnection } from "#test/support/pg/migrate/support.ts"
import { awaitBlockedBy } from "#test/support/substrate/barrier.ts"
import { baseSubstrate, ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** A migrate under no lock wait beside a holder of Item's table is refused LockWaitExpired in milliseconds. */
export const aMigrateBesideAHolderOfItemIsRefusedLockWaitExpiredInMilliseconds = property.exhaust(
	finite((source) => source.draw(element(["a holder of Item"] as const))),
	{
		needs: { caseSubstrate: Substrate.fresh(baseSubstrate), checkout: Checkout.dir },
		situations: ["a holder of Item"],
		box: "the QTI-shaped installation at 2248ec04 holding no rows, adopted; Item held ACCESS EXCLUSIVE idle in transaction; migrate --lock-wait 0",
		check:
			({ caseSubstrate }, c: Case<"a holder of Item">) =>
			(box) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						c.note(box)
						const substrate = yield* Substrate
						const caFile = substrate.cluster.tls.caFile
						const old = yield* installedAtPin(t1Pin, "no rows")
						const after = yield* adoptedWorkspace(old.key, {
							kind: "copied",
							from: `${old.workspace}/migrations`
						})
						yield* ranOk(repoRoot, after, ["generate", ...loginRenames], "repinned", caFile)
						const [installation] = yield* committedInstallations(`${after}/migrations`)
						const target = yield* Effect.fromResult(
							committedInput(targetOf(defined(installation, "the repinned installation")))
						)
						const parsedPrefix = parseRolePrefix(old.prefix)
						if (!parsedPrefix.ok) {
							return yield* Effect.die(new Error(`the pin's role prefix ${old.prefix} is a role prefix`))
						}
						const [itemRow] = yield* substrate.admin.queryValues(
							"SELECT pg_catalog.format('%I.%I', n.nspname, c.relname) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relkind = 'r' AND (c.relname = 'item' OR c.relname LIKE '%\\_item') ORDER BY 1",
							[old.key]
						)
						const item = String(defined(itemRow?.[0], "the pin's Item table"))
						const holder = yield* substrate.session({ ...ownerSession(), label: "holder of Item" })
						yield* Effect.orDie(holder.begin)
						yield* Effect.orDie(holder.query(`LOCK TABLE ${item} IN ACCESS EXCLUSIVE MODE NOWAIT`, []))
						const run = (millis: number) =>
							applyMigrations(
								{
									connection: migrationConnection(substrate, substrate.owner),
									targets: [target],
									formerRoles: { kind: "stated", space: { kind: "prefixed", prefix: parsedPrefix.value } },
									ready: { kind: "immediate" }
								},
								{ millis }
							)
						/** First, under a lock wait long enough to watch: migrate's backend is seen waiting on the holder, at its
						 * read of the installed catalog, so the case cannot pass without the read reaching the held table. */
						const watched = 3000
						const waiting = yield* run(watched).pipe(Effect.result, Effect.forkScoped)
						const wait = yield* awaitBlockedBy(substrate.admin, holder.pid, substrate.owner.role)
						const [query] = yield* substrate.admin.queryValues(
							"SELECT a.query FROM pg_catalog.pg_stat_activity AS a WHERE a.pid = $1",
							[wait.pid]
						)
						const blockedText = String(query?.[0] ?? "")
						assert.ok(
							Str.includes("namespace_member")(blockedText),
							`migrate waits on the holder at its read of the installed catalog: ${Str.slice(0, 200)(blockedText)}`
						)
						const watchedRan = yield* Fiber.join(waiting)
						assert.ok(
							watchedRan._tag === "Failure" && watchedRan.failure.reason._tag === "LockWaitExpired",
							`past its lock wait the read is refused LockWaitExpired: ${watchedRan._tag === "Failure" ? watchedRan.failure.message : "applied"}`
						)
						/** Then under no lock wait: refused at once. */
						const asked = yield* Clock.currentTimeMillis
						const ran = yield* Effect.result(run(0))
						const answered = yield* Clock.currentTimeMillis
						yield* Effect.orDie(holder.rollback)
						assert.ok(ran._tag === "Failure", "migrate beside the holder is refused")
						if (ran._tag === "Failure") {
							const e = ran.failure
							assert.equal(e.reason._tag, "LockWaitExpired", `refused LockWaitExpired: ${e.message}`)
							assert.ok(
								Str.includes(`pid ${holder.pid}`)(e.message),
								`the refusal names the holder, pid ${holder.pid}: ${e.message}`
							)
						}
						assert.ok(answered - asked < 5000, `refused in ${answered - asked} ms, never stalled`)
					}).pipe(Effect.scoped),
					Substrate,
					Effect.map(caseSubstrate, (taken) => taken.substrate)
				),
		oracle: { kind: "specification", name: "the lock wait bounds every lock wait of migrate's session" },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original: "\t\t\tlockWaitOfRead(session, bound, checked, error)\n",
				replacement: "\t\t\tEffect.fail(error)\n",
				why: "A catalog read refused 55P03 under the session's lock_timeout ends as the read's own failure, naming no holder."
			}
		]
	}
)

/**
 * The crossing's ledger fence, where a write is pending: on a fresh adoption of the QTI-shaped installation at 2248ec04,
 * a session holding the ledger's fence (ACCESS SHARE) at the place the crossing finds it, the rooted `<key>.__ledger`
 * (apply.ts ledgerAt), in an open transaction, before any migrate; `grizzle migrate --lock-wait 2s` waits in the
 * ledger's queue behind it and is refused LockWaitExpired at about 2 s, naming the holder, nothing of it committed.
 */
export const aCrossingBehindAnOpenFenceIsRefusedLockWaitExpiredAtItsLockWait = property.exhaust(
	finite((source) => source.draw(element(["a fence on the rooted ledger"] as const))),
	{
		needs: { caseSubstrate: Substrate.fresh(baseSubstrate), checkout: Checkout.dir },
		situations: ["a fence on the rooted ledger"],
		box: "the QTI-shaped installation at 2248ec04 holding no rows, adopted, its rooted ledger held ACCESS SHARE in an open transaction; migrate --lock-wait 2000",
		check:
			({ caseSubstrate }, c: Case<"a fence on the rooted ledger">) =>
			(box) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						c.note(box)
						const substrate = yield* Substrate
						const caFile = substrate.cluster.tls.caFile
						const old = yield* installedAtPin(t1Pin, "no rows")
						const after = yield* adoptedWorkspace(old.key, {
							kind: "copied",
							from: `${old.workspace}/migrations`
						})
						yield* ranOk(repoRoot, after, ["generate", ...loginRenames], "repinned", caFile)
						const [installation] = yield* committedInstallations(`${after}/migrations`)
						const target = yield* Effect.fromResult(
							committedInput(targetOf(defined(installation, "the repinned installation")))
						)
						const parsedPrefix = parseRolePrefix(old.prefix)
						if (!parsedPrefix.ok) {
							return yield* Effect.die(new Error(`the pin's role prefix ${old.prefix} is a role prefix`))
						}
						const [ledgerRow] = yield* substrate.admin.queryValues(
							"SELECT pg_catalog.format('%I.%I', n.nspname, c.relname) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE c.relkind = 'r' AND n.nspname = $1 AND c.relname = $2",
							[old.key, formerInternalName(identifierOf(identity.ledger()))]
						)
						const ledger = String(defined(ledgerRow?.[0], "the pin's rooted ledger"))
						const fenced = yield* substrate.session({ ...ownerSession(), label: "fenced" })
						yield* Effect.orDie(fenced.begin)
						yield* Effect.orDie(fenced.query(`LOCK TABLE ${ledger} IN ACCESS SHARE MODE NOWAIT`, []))
						const asked = yield* Clock.currentTimeMillis
						const ran = yield* Effect.result(
							applyMigrations(
								{
									connection: migrationConnection(substrate, substrate.owner),
									targets: [target],
									formerRoles: { kind: "stated", space: { kind: "prefixed", prefix: parsedPrefix.value } },
									ready: { kind: "immediate" }
								},
								{ millis: 2000 }
							)
						)
						const answered = yield* Clock.currentTimeMillis
						const [still] = yield* substrate.admin.queryValues("SELECT pg_catalog.to_regclass($1) IS NOT NULL", [ledger])
						yield* Effect.orDie(fenced.rollback)
						assert.ok(
							ran._tag === "Failure" && ran.failure.reason._tag === "LockWaitExpired",
							`behind the open fence the crossing is refused LockWaitExpired: ${ran._tag === "Failure" ? ran.failure.message : "applied"}`
						)
						if (ran._tag === "Failure") {
							assert.ok(
								Str.includes(`pid ${fenced.pid}`)(ran.failure.message),
								`the refusal names the fence's holder, pid ${fenced.pid}: ${ran.failure.message}`
							)
						}
						assert.ok(
							answered - asked >= 2000 && answered - asked < 4000,
							`refused at its lock wait of 2 s, never later: after ${answered - asked} ms`
						)
						assert.deepEqual(still, [true], "nothing of the crossing committed: the ledger stands where the pin laid it")
					}).pipe(Effect.scoped),
					Substrate,
					Effect.map(caseSubstrate, (taken) => taken.substrate)
				),
		oracle: { kind: "specification", name: "the lock wait bounds the crossing's queued ledger lock behind any fence" },
		kept: [],
		kills: []
	}
)
