/**
 * The crossing from a former internals layout, met by what runs beside it and before it, on PostgreSQL 19: the crossing
 * moves each object of an installation's internals into its internals schema `__grizzle_<root>` and renames it to the
 * name this grizzle gives it there, no lead `__` (deploy/diff/relocate.ts), in one transaction of the apply runner
 * (adapter/migrate/apply.ts ledgerPlaces, runCrossing).
 *
 * - **Sessions across its commit.** On an installation the cutover (2248ec04, PS-1280's pin, crossing.fixtures.ts crossedCutovers) installed, holding data,
 *   two READ COMMITTED sessions each end typed and none misresolves a name: one PREPAREs a read of the ledger the
 *   crossing moves before the run, as an old image would, and EXECUTEs it after the commit, refused undefined_table
 *   (42P01) or invalid_schema_name (3F000), never answered from anywhere; the other holds the rooted ledger's fence,
 *   ACCESS SHARE, as an old image's transaction does, while the run starts, and calls the claims reader, a PL/pgSQL
 *   function the crossing moves, once the run's NOWAIT lock is refused (underLockWait), against the layout as it stood,
 *   then commits; only then does the run, retrying, take the ledger and commit, so no PL/pgSQL frame straddles the
 *   commit. The run applies, and the function stands in the internals schema under its new name alone.
 * - **The seal's placement.** A Db of this grizzle over an installation whose internals schema stands but holds its
 *   seal under the name a former layout gave it answers every call StaleSnapshot whose reason is Behind, a migration
 *   serving it (adapter/wire/pool.ts sealPlacement, engine deploy/ledger/ledger.ts sealPlacedQuery); over one whose
 *   internals schema holds the seal under neither name, StaleSnapshot whose reason is Migrated; restored, it serves.
 * - **An old colour alive into it.** A session the cutover's own seal sealed, open while the run starts, refuses the
 *   crossing at its guard (deploy/diff/relocate.ts guarded, physical/ddl/session.ts oldColourGuard), typed
 *   OldColourSessions naming its pid, nothing of it committed; once the session ends, the crossing applies.
 * - **A replayed custom data step's re-check.** A fresh installation through the crossing replays, before it, the
 *   cutover's custom migrations, each data step bracketed by the re-check its own layout installed, under that layout's
 *   name (RunnerFile `place`, engine deploy/ledger/ledger.ts recheckNameAt): a step that deletes a parent's last child,
 *   breaking a rule the rule judge never probes there, is refused at its folder, never applied silently; one that deletes
 *   the family whole applies with the history.
 *
 * Oracle: the specification: what PostgreSQL answers a session over a moved object (sinval's re-analysis of a saved
 * parse tree, a lock held to its transaction's end), the lease's reading of the seal's layout, and the rule the re-check
 * holds a data step to.
 *
 * Features: whether the cutover held items; each layout of the seal; each replayed step.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, oneOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Deferred,
	Effect,
	Exit,
	Fiber,
	FileSystem,
	Formatter,
	Option,
	type Result,
	Scope,
	String as Str
} from "effect"
import { type AdviceUnloaded, ReadFailure, type StaleSnapshot } from "#adapter/errors/execution.ts"
import { applyOnSession } from "#adapter/migrate/apply.ts"
import { committedInput } from "#adapter/migrate/input.ts"
import type { MigrationSession } from "#adapter/migrate/session.ts"
import { leaseRefused } from "#adapter/wire/pool.ts"
import type { SealedSession } from "#adapter/wire/session.ts"
import { committedInstallations } from "#cli/committed.ts"
import { targetOf } from "#cli/files-check.ts"
import { crossings } from "#compiler/core/crossing.ts"
import {
	formerInternalName,
	identifierOf,
	identity,
	internalsSchema
} from "#compiler/core/identity.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { sessionSealName } from "#compiler/physical/ddl/session.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { replayedSteps, sealLayouts } from "#test/pg/migrate/crossing-sessions.dictionary.ts"
import {
	customAtCutover,
	ranOk,
	recheckCutoverText,
	recheckPlanOf,
	SealPlaced,
	sealPlacedInstall,
	sealPlacedTemplate,
	tableIn
} from "#test/pg/migrate/crossing-sessions.fixtures.ts"
import {
	type CrossingCase,
	crossingCases,
	crossingPlanOf,
	cutoverMembers,
	laterMembers,
	storedGrantPinText,
	itemsOf,
	generatedRetiringJudgeLogs,
	writtenAtCutover
} from "#test/pg/migrate/crossing.fixtures.ts"
import { letterKey, t1Pin } from "#test/pg/migrate/v1-adoption.fixtures.ts"
import { bounded, leaseOf } from "#test/support/deadline.ts"
import { repoRoot } from "#test/support/files.ts"
import { parsedKey } from "#test/support/kernel/key.ts"
import { noLockWait } from "#test/support/migrate/lock-wait.ts"
import { ownerOn, workspace, writeConfig } from "#test/support/pg/cli/support.ts"
import { treeAt, treeWorkspace, writeTreeConfig } from "#test/support/pg/migrate/previous.ts"
import { openMigrator, refusedIn } from "#test/support/pg/migrate/support.ts"
import { openedIn } from "#test/support/pg/reads/support.ts"
import { withServedDb } from "#test/support/served-db.ts"
import { awaitBlockedBy } from "#test/support/substrate/barrier.ts"
import { baseSubstrate, ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** metis production's last reinstall: the oldest pin an installation holding data was drafted at, the roster's first. */
const cutover = crossings[0].pin

type SealLayout = Parameters<(typeof sealLayouts)["includes"]>[0]
type ReplayedStep = Parameters<(typeof replayedSteps)["includes"]>[0]

/** The reason a Db's call is refused for, by where its seal stands (sealLayouts). */
const reasonOf = {
	"a former layout's seal": "Behind",
	"no seal": "Migrated"
} as const satisfies { readonly [L in SealLayout]: "Behind" | "Migrated" }

/** Two READ COMMITTED sessions across the crossing's commit each end typed: a prepared read of a moved table refused
 * undefined, and a PL/pgSQL call under the ledger's fence run against the old layout before the run commits. */
export const twoReadCommittedSessionsAcrossTheCrossingsCommitEachEndTypedAndNoneMisresolvesAMovedName =
	property.exhaust(
		finite((source) => ({ which: source.draw(element(crossingCases)) })),
		{
			needs: { caseSubstrate: Substrate.fresh(baseSubstrate), checkout: Checkout.dir },
			situations: [...crossingCases] satisfies ReadonlyArray<Reached<CrossingCase>>,
			box: "an installation at 95f9bdfb holding no item, and one holding items of both kinds, crossed while one session holds a prepared read of its ledger and another its ledger's fence around a call of its claims reader",
			check:
				({ caseSubstrate }, c: Case<CrossingCase>) =>
				({ which }: { readonly which: CrossingCase }) =>
					Effect.provideServiceEffect(
						Effect.gen(function* () {
							c.note(which)
							const substrate = yield* Substrate
							const fs = yield* FileSystem.FileSystem
							const caFile = substrate.cluster.tls.caFile
							const old = yield* treeAt(t1Pin, laterMembers)
							const crossed = yield* letterKey("sessions")
							const connection = ownerOn(substrate.cluster, substrate.database)
							const spec = {
								schemas: [{ name: crossed, fixture: "crossing", stage: "repinned" }],
								connection
							} as const
							const before = yield* treeWorkspace(old, "sessions")
							yield* writeTreeConfig(old, before, spec, storedGrantPinText(crossed))
							yield* ranOk(old.root, before, "generate", "at the cutover", caFile)
							yield* ranOk(old.root, before, "migrate", "at the cutover", caFile)
							const plan = yield* crossingPlanOf(crossed, "repinned")
							yield* writtenAtCutover(plan, crossed, itemsOf[which])
							const after = yield* workspace("sessions")
							yield* writeConfig(after, spec)
							yield* fs.copy(`${before}/migrations`, `${after}/migrations`)
							yield* generatedRetiringJudgeLogs(after, crossed, "migrated", caFile)
							yield* ranOk(repoRoot, after, "check", "repinned", caFile)

							/** An object of the internals as the cutover laid it: in the root's schema, under the lead. */
							const rooted = (name: string) =>
								printObjectName({ schema: crossed, name: formerInternalName(name) })
							const ledger = rooted(identifierOf(identity.ledger()))
							const claims = identifierOf(identity.claimsReader())

							const prepared = yield* substrate.session({ ...ownerSession(), label: "prepared" })
							yield* prepared.query(
								`PREPARE moved AS SELECT pg_catalog.count(*) FROM ${ledger}`,
								[]
							)
							const read = yield* prepared.values("EXECUTE moved", [])
							assert.equal(read.length, 1, "the prepared read answers before the crossing")

							const fenced = yield* substrate.session({ ...ownerSession(), label: "fenced" })
							yield* fenced.begin
							yield* fenced.query(`LOCK TABLE ${ledger} IN ACCESS SHARE MODE NOWAIT`, [])

							const [installation] = yield* committedInstallations(`${after}/migrations`)
							const target = yield* Effect.fromResult(
								committedInput(targetOf(defined(installation, "the repinned installation")))
							)
							const migrator = yield* openMigrator(substrate, substrate.owner)
							const run = yield* applyOnSession(migrator, [target], { millis: 3_600_000 }).pipe(
								Effect.result,
								Effect.forkChild
							)
							/** The run's ledger lock, queued first (adapter/migrate/apply.ts underLockWait), waits behind the fenced
							 * transaction's fence, never refused while it does: the case observes the wait in pg_locks, never by a
							 * 55P03 the queued lock no longer raises. */
							yield* awaitBlockedBy(substrate.admin, fenced.pid, substrate.owner.role)
							const called = yield* Effect.result(
								fenced.values(`SELECT ${rooted(claims)}() IS NULL`, [])
							)
							assert.ok(
								called._tag === "Success",
								`the claims reader runs against the layout as it stood while the run waits: ${called._tag === "Failure" ? called.failure.message : ""}`
							)
							yield* fenced.commit
							const outcome = yield* Fiber.join(run)
							assert.ok(
								outcome._tag === "Success",
								`the crossing applies once the fenced transaction commits: ${outcome._tag === "Failure" ? outcome.failure.message : ""}`
							)

							const executed = yield* Effect.result(prepared.values("EXECUTE moved", []))
							assert.ok(
								executed._tag === "Failure" && executed.failure.reason._tag === "ServerError",
								"the prepared read of the moved ledger is refused by the server after the commit, never answered"
							)
							assertThat(
								executed.failure.reason.fields.code,
								oneOf<string>([sqlstates.undefinedTable, sqlstates.invalidSchemaName]),
								"the prepared read of the moved ledger is refused as undefined"
							)
							const placed = yield* substrate.admin.queryValues(
								"SELECT pg_catalog.to_regprocedure($1) IS NULL, pg_catalog.to_regprocedure($2) IS NOT NULL",
								[
									`${rooted(claims)}()`,
									`${printObjectName({ schema: internalsSchema(parsedKey(crossed)), name: claims })}()`
								]
							)
							assert.deepEqual(
								placed,
								[[true, true]],
								"the claims reader stands in the internals schema under its new name alone"
							)
						}).pipe(Effect.scoped),
						Substrate,
						Effect.map(caseSubstrate, (taken) => taken.substrate)
					),
			oracle: {
				kind: "specification",
				name: "a saved parse tree over a moved table re-analyzed after the commit is refused as undefined, and a lock held to its transaction's end orders every call of the old layout before the crossing's commit"
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/migrate/apply.ts",
					original: "\t\t\t\tkind: \"queued\",\n\t\t\t\tmillis: Math.min(Option.getOrElse(bound, () => lockWait.millis), lockWait.millis),\n",
					replacement: "\t\t\t\tkind: \"nowait\",\n",
					why: "The run's first ledger lock is NOWAIT again: it never waits in the ledger's queue behind the fenced transaction, and tries again each deadlock_timeout, starvable by fences that overlap without a gap."
				}
			]
		}
	)

/** A session an image of the former layout sealed, alive into the crossing, refuses it at its guard, typed, naming its
 * pid, nothing of it committed; once that session ends, the crossing applies. */
export const aSessionTheFormerLayoutSealedAliveIntoTheCrossingRefusesItTypedAndOnceItEndsTheCrossingApplies =
	property.exhaust(
		finite((source) => source.draw(element(["items of both kinds"] as const))),
		{
			needs: { caseSubstrate: Substrate.fresh(baseSubstrate), checkout: Checkout.dir },
			situations: [],
			box: "an installation at 95f9bdfb holding items of both kinds, repinned into a crossing while a session its own seal sealed stays open, then once it closed",
			check:
				({ caseSubstrate }) =>
				(which) =>
					Effect.provideServiceEffect(
						Effect.gen(function* () {
							const substrate = yield* Substrate
							const fs = yield* FileSystem.FileSystem
							const caFile = substrate.cluster.tls.caFile
							const old = yield* treeAt(t1Pin, laterMembers)
							const crossed = yield* letterKey("colour")
							const connection = ownerOn(substrate.cluster, substrate.database)
							const spec = {
								schemas: [{ name: crossed, fixture: "crossing", stage: "repinned" }],
								connection
							} as const
							const before = yield* treeWorkspace(old, "colour")
							yield* writeTreeConfig(old, before, spec, storedGrantPinText(crossed))
							yield* ranOk(old.root, before, "generate", "at the cutover", caFile)
							yield* ranOk(old.root, before, "migrate", "at the cutover", caFile)
							const plan = yield* crossingPlanOf(crossed, "repinned")
							yield* writtenAtCutover(plan, crossed, itemsOf[which])
							const after = yield* workspace("colour")
							yield* writeConfig(after, spec)
							yield* fs.copy(`${before}/migrations`, `${after}/migrations`)
							yield* generatedRetiringJudgeLogs(after, crossed, "migrated", caFile)
							const [installation] = yield* committedInstallations(`${after}/migrations`)
							const target = yield* Effect.fromResult(
								committedInput(targetOf(defined(installation, "the repinned installation")))
							)

							/** The installation's own standing: whether its ledger stands where the cutover laid it, and whether
							 * its internals schema exists. */
							const ledger = printObjectName({
								schema: crossed,
								name: formerInternalName(identifierOf(identity.ledger()))
							})
							const standing = substrate.admin.queryValues(
								"SELECT pg_catalog.to_regclass($1) IS NOT NULL, pg_catalog.to_regnamespace($2) IS NULL",
								[ledger, internalsSchema(parsedKey(crossed))]
							)
							const sessionScope = yield* Scope.make()
							const sealed = yield* Scope.provide(
								substrate.session({ ...ownerSession(), label: "old colour" }),
								sessionScope
							)
							yield* sealed.values(
								`SELECT ${printObjectName({ schema: crossed, name: formerInternalName(sessionSealName) })}() IS NOT NULL`,
								[]
							)
							const pids = yield* sealed.values("SELECT pg_catalog.pg_backend_pid()", [])
							const pid = Number(
								defined(defined(pids[0], "the sealed session's pid row")[0], "its pid")
							)
							/** A run of migrate on a migrator session of its own, its outcome. */
							const migrated = openMigrator(substrate, substrate.owner).pipe(
								Effect.flatMap((m) => Effect.result(applyOnSession(m, [target], noLockWait))),
								Effect.scoped
							)
							const refused = yield* migrated
							assert.ok(
								refused._tag === "Failure" && refused.failure.reason._tag === "OldColourSessions",
								`the crossing is refused at its guard while a session the former layout sealed runs: ${refused._tag === "Failure" ? refused.failure.message : "it applied"}`
							)
							assert.ok(
								refused.failure.reason.pids.includes(pid),
								`the refusal names the sealed session's pid ${String(pid)}: ${refused.failure.message}`
							)
							const stood = yield* standing
							assert.deepEqual(
								stood,
								[[true, true]],
								"nothing of the crossing committed: the ledger stands where the cutover laid it and no internals schema exists"
							)
							yield* Scope.close(sessionScope, Exit.void)
							const applied = yield* migrated
							assert.ok(
								applied._tag === "Success",
								`once the sealed session ended, the crossing applies: ${applied._tag === "Failure" ? applied.failure.message : ""}`
							)
						}).pipe(Effect.scoped),
						Substrate,
						Effect.map(caseSubstrate, (taken) => taken.substrate)
					),
			oracle: {
				kind: "specification",
				name: "a backend whose pid a sealed session's row holds, of the crossing's database, is an old colour the guard refuses; its end clears the guard"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/deploy/diff/relocate.ts",
					original: "\t\t\t...carriedInOrder(carried),\n\t\t\t...guarded(carried)\n",
					replacement: "\t\t\t...carriedInOrder(carried)\n",
					why: "The crossing carries the installation under a live session the former layout sealed: it applies at once, and the property fails at its refusal."
				},
				{
					file: "packages/grizzle/src/adapter/migrate/apply.ts",
					original: "\t\t\t\t\t\trefusal.sqlstate === sqlstates.grizzleOldColourSessions\n",
					replacement: "\t\t\t\t\t\trefusal.sqlstate === sqlstates.grizzleSessionSealed\n",
					why: "The guard's refusal reads as a statement of the crossing failing, untyped: no OldColourSessions names the pids to drain."
				}
			]
		}
	)

/**
 * `m`, which, once its first transaction commits, the crossing's (the run's first transaction over an installation the
 * cutover installed), resolves `crossed` and holds the run until `resume` resolves, before the folder after it runs.
 */
const pausingAfterCrossing = (
	m: MigrationSession,
	crossed: Deferred.Deferred<void>,
	resume: Deferred.Deferred<void>
): MigrationSession => {
	let first = true
	return {
		...m,
		transaction: (statements) =>
			Effect.tap(m.transaction(statements), () => {
				if (!first) {
					return Effect.void
				}
				first = false
				return Deferred.succeed(crossed, undefined).pipe(Effect.andThen(Deferred.await(resume)))
			})
	}
}

/** A Db of the draft's target, between the crossing's commit and the next folder's first file, reads Migrating, never
 * Migrated: the crossing's transaction entered the next folder unfinished. */
export const aDbOfTheTargetBetweenTheCrossingAndTheFolderAfterItReadsMigratingNeverMigrated =
	property.exhaust(
		finite((source) => source.draw(element(["items of both kinds"] as const))),
		{
			needs: { caseSubstrate: Substrate.fresh(baseSubstrate), checkout: Checkout.dir },
			situations: [],
			box: "an installation at 95f9bdfb holding items of both kinds, repinned into a crossing and the folder after it, held between the two",
			check:
				({ caseSubstrate }) =>
				(which) =>
					Effect.provideServiceEffect(
						Effect.gen(function* () {
							const substrate = yield* Substrate
							const fs = yield* FileSystem.FileSystem
							const caFile = substrate.cluster.tls.caFile
							const old = yield* treeAt(t1Pin, laterMembers)
							const crossed = yield* letterKey("between")
							const connection = ownerOn(substrate.cluster, substrate.database)
							const spec = {
								schemas: [{ name: crossed, fixture: "crossing", stage: "repinned" }],
								connection
							} as const
							const before = yield* treeWorkspace(old, "between")
							yield* writeTreeConfig(old, before, spec, storedGrantPinText(crossed))
							yield* ranOk(old.root, before, "generate", "at the cutover", caFile)
							yield* ranOk(old.root, before, "migrate", "at the cutover", caFile)
							const plan = yield* crossingPlanOf(crossed, "repinned")
							yield* writtenAtCutover(plan, crossed, itemsOf[which])
							const after = yield* workspace("between")
							yield* writeConfig(after, spec)
							yield* fs.copy(`${before}/migrations`, `${after}/migrations`)
							yield* generatedRetiringJudgeLogs(after, crossed, "migrated", caFile)
							const [installation] = yield* committedInstallations(`${after}/migrations`)
							const target = yield* Effect.fromResult(
								committedInput(targetOf(defined(installation, "the repinned installation")))
							)
							const crossing = target.folders.at(-2)
							assert.ok(
								crossing !== undefined && Str.endsWith("_crossing")(crossing.name),
								"generate drafts the crossing's folder before the draft's own"
							)
							const crossedAt = yield* Deferred.make<void>()
							const resume = yield* Deferred.make<void>()
							const opened = yield* openMigrator(substrate, substrate.owner)
							const run = yield* applyOnSession(
								pausingAfterCrossing(opened, crossedAt, resume),
								[target],
								noLockWait
							).pipe(
								Effect.result,
								Effect.tap(() => Deferred.succeed(crossedAt, undefined)),
								Effect.forkChild
							)
							yield* Deferred.await(crossedAt)
							const guard = `${printObjectName({ schema: internalsSchema(parsedKey(crossed)), name: identifierOf(identity.snapshotGuard()) })}($1::pg_catalog.text)`
							const probe = yield* substrate.session({ ...ownerSession(), label: "probe" })
							const between = yield* Effect.result(
								probe.values(`SELECT ${guard} IS NULL`, [target.snapshot.fingerprint])
							)
							if (
								between._tag === "Failure" &&
								between.failure.reason._tag === "ServerError" &&
								between.failure.reason.fields.code === sqlstates.invalidSchemaName
							) {
								const ended = yield* Fiber.join(run)
								return assert.fail(
									`the run ended before its crossing committed: ${ended._tag === "Failure" ? ended.failure.message : "applied"}`
								)
							}
							assert.ok(
								between._tag === "Failure" && between.failure.reason._tag === "ServerError",
								`the target's Db is refused between the crossing and the folder after it: ${between._tag === "Failure" ? between.failure.message : "admitted"}`
							)
							assert.equal(
								between.failure.reason.fields.code,
								sqlstates.grizzleMigrating,
								`a Db of the target reads Migrating between the crossing and the folder after it, never Migrated: ${Formatter.format(between.failure.reason.fields)}`
							)
							yield* Deferred.succeed(resume, undefined)
							const outcome = yield* Fiber.join(run)
							assert.ok(
								outcome._tag === "Success",
								`the folder after the crossing applies: ${outcome._tag === "Failure" ? outcome.failure.message : ""}`
							)
							const admitted = yield* Effect.result(
								probe.values(`SELECT ${guard} IS NULL`, [target.snapshot.fingerprint])
							)
							assert.ok(
								admitted._tag === "Success",
								"the target's Db is admitted once the run completes"
							)
						}).pipe(Effect.scoped),
						Substrate,
						Effect.map(caseSubstrate, (taken) => taken.substrate)
					),
			oracle: {
				kind: "specification",
				name: "the snapshot guard reads the ledger's head: unfinished is Migrating, a complete other target Migrated"
			},
			kept: [],
			kills: [
				{
					file: "packages/grizzle/src/adapter/migrate/apply.ts",
					original:
						'\t\t\t\t\t: [\n\t\t\t\t\t\t\trecordOf("folder", folderRecord(statements, r.folder)),\n\t\t\t\t\t\t\trecordOf("head", headRecord(statements, r.folder, 0))\n\t\t\t\t\t\t]\n',
					replacement: "\t\t\t\t\t: []\n",
					why: "The crossing commits with the head complete at its own target: a Db of the draft's target reads Migrated, which fences it, until the next folder's first file commits."
				}
			]
		}
	)

/** A lease of a Db's pool as a call surfaces it: the session leased, or its refusal (adapter/wire/pool.ts leaseRefused). */
type LeaseOutcome = Result.Result<SealedSession, ReadFailure | AdviceUnloaded | StaleSnapshot>

/** A Db over an installation whose seal stands under a former layout's name answers StaleSnapshot Behind; under
 * neither name, StaleSnapshot Migrated; restored, it serves. */
export const aDbOverASealUnderAFormerLayoutsNameIsBehindOverNoSealMigratedAndRestoredItServes =
	property.exhaust(finite(word(sealLayouts)), {
		needs: { fixture: Substrate.fresh(sealPlacedTemplate) },
		situations: ["a former layout's seal", "no seal"] satisfies ReadonlyArray<Reached<SealLayout>>,
		box: "the seal of a fresh installation's internals schema renamed to its former layout's name, or to neither name",
		check:
			({ fixture }, c: Case<SealLayout>) =>
			(layout: SealLayout) =>
				fixture.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								c.note(layout)
								const substrate = yield* Substrate
								const o = yield* openedIn(SealPlaced, {}, sealPlacedInstall, taken)
								const internals = o.installed.installation.names.schema
								const aside =
									layout === "a former layout's seal"
										? formerInternalName(sessionSealName)
										: formerInternalName(formerInternalName(sessionSealName))
								const owner = yield* substrate.session({ ...ownerSession(), label: "owner" })
								/** Renames the seal from `from` to `to` in the internals schema, as the owner. */
								const renamed = (from: string, to: string) =>
									owner.query(
										`ALTER FUNCTION ${printObjectName({ schema: internals, name: from })}() RENAME TO ${quoteIdent(to)}`,
										[]
									)
								/**
								 * The lease every call of a Db opened on a pool of its own takes first, twice, as a call surfaces its
								 * refusal (adapter/wire/pool.ts leaseRefused): the first read of each session, its seal, refused or
								 * the session leased.
								 */
								const calls = withServedDb(o.installed, o.server.roles.app, {}, (db) =>
									Effect.forEach(["first", "second"] as const, () =>
										leaseOf(db.ctx.pool).pipe(
											Effect.mapError(
												leaseRefused(
													db.ctx.prologue.snapshot,
													(reason) => new ReadFailure({ reason })
												)
											),
											Effect.scoped,
											Effect.result
										)
									)
								)
								yield* renamed(sessionSealName, aside)
								const refusals: ReadonlyArray<LeaseOutcome> = yield* calls
								for (const answered of refusals) {
									assert.ok(
										answered._tag === "Failure" &&
											answered.failure._tag === "StaleSnapshot" &&
											answered.failure.reason._tag === reasonOf[layout],
										`${layout}: every lease is StaleSnapshot whose reason is ${reasonOf[layout]}: ${answered._tag === "Failure" ? answered.failure.message : "it served"}`
									)
								}
								yield* renamed(aside, sessionSealName)
								const leases: ReadonlyArray<LeaseOutcome> = yield* calls
								for (const answered of leases) {
									assert.ok(
										answered._tag === "Success",
										`${layout}, restored: every lease is taken: ${answered._tag === "Failure" ? answered.failure.message : ""}`
									)
								}
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped,
					bounded
				),
		oracle: {
			kind: "specification",
			name: "a seal under a former layout's name is an installation behind this layout, one under neither name an installation migrated past it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/ledger/ledger.ts",
				original: "\t\t\t\t\t\tsealOf(formerInternalName(sessionSealName)),\n",
				replacement: "",
				why: "The seal's placement reads no former layout's name: an installation not yet migrated to this layout reads as migrated past it, every call StaleSnapshot Migrated where a migration serves it."
			},
			{
				file: "packages/grizzle/src/adapter/wire/pool.ts",
				original: '\t\t\t\t\t\t\t\tbehind === "t"\n',
				replacement: '\t\t\t\t\t\t\t\tbehind === "f"\n',
				why: "The lease reads the seal's placement backwards: a former layout's seal is Migrated and no seal Behind."
			}
		]
	})

/** A replayed custom data step of the cutover finds the re-check its layout installed: one breaking the rule it holds
 * is refused at its folder, one keeping it applies with the history. */
export const aReplayedCustomDataStepOfTheCutoverFindsItsLayoutsRecheckRefusedAtItsFolderWhereItBreaksTheRule =
	property.exhaust(finite(word(replayedSteps)), {
		needs: { caseSubstrate: Substrate.fresh(baseSubstrate), checkout: Checkout.dir },
		situations: [
			"a step that deletes a parent's last child",
			"a step that deletes a family whole"
		] satisfies ReadonlyArray<Reached<ReplayedStep>>,
		box: "a cutover's history of its first folder, a custom migration seeding a family and one deleting its child or the family whole, replayed fresh through the crossing",
		check:
			({ caseSubstrate }, c: Case<ReplayedStep>) =>
			(step: ReplayedStep) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						c.note(step)
						const substrate = yield* Substrate
						const fs = yield* FileSystem.FileSystem
						const caFile = substrate.cluster.tls.caFile
						const old = yield* treeAt(cutover, cutoverMembers)
						const root = yield* letterKey("replayed")
						const connection = ownerOn(substrate.cluster, substrate.database)
						const spec = {
							schemas: [{ name: root, fixture: "recheck family" }],
							connection
						} as const
						const before = yield* treeWorkspace(old, "replayed")
						yield* writeTreeConfig(old, before, spec, recheckCutoverText(root))
						yield* ranOk(old.root, before, "generate", "at the cutover", caFile)
						const plan = yield* recheckPlanOf(root)
						const parent = tableIn(plan, root, "Parent")
						const child = tableIn(plan, root, "Child")
						const directory = `${before}/migrations/${root}`
						yield* customAtCutover(
							old.root,
							before,
							directory,
							"seed",
							[
								`INSERT INTO ${parent.name} (${parent.column("g")}, ${parent.column("p")}) VALUES (1, 1);`,
								`INSERT INTO ${child.name} (${child.column("c")}, ${child.column("g")}, ${child.column("p")}) VALUES (1, 1, 1);`
							],
							caFile
						)
						const deleteChild = `DELETE FROM ${child.name} WHERE ${child.column("c")} = 1;`
						const stepFolder = yield* customAtCutover(
							old.root,
							before,
							directory,
							"step",
							step === "a step that deletes a parent's last child"
								? [deleteChild]
								: [
										deleteChild,
										`DELETE FROM ${parent.name} WHERE ${parent.column("g")} = 1 AND ${parent.column("p")} = 1;`
									],
							caFile
						)
						const after = yield* workspace("replayed")
						yield* writeConfig(after, spec)
						yield* fs.copy(`${before}/migrations`, `${after}/migrations`)
						yield* generatedRetiringJudgeLogs(after, root, "drafted only", caFile)
						yield* ranOk(repoRoot, after, "check", "repinned", caFile)
						const [installation] = yield* committedInstallations(`${after}/migrations`)
						const target = yield* Effect.fromResult(
							committedInput(targetOf(defined(installation, "the repinned installation")))
						)
						const migrator = yield* openMigrator(substrate, substrate.owner)
						const outcome = yield* Effect.result(applyOnSession(migrator, [target], noLockWait))
						if (step === "a step that deletes a parent's last child") {
							assert.ok(
								outcome._tag === "Failure",
								"the step that leaves a parent childless is refused, never applied silently"
							)
							assert.deepEqual(
								refusedIn(outcome.failure),
								Option.some(stepFolder),
								`the refusal is the step's folder's: ${outcome.failure.message}`
							)
							return
						}
						assert.ok(
							outcome._tag === "Success",
							`the step that keeps the rule applies with the history: ${outcome._tag === "Failure" ? outcome.failure.message : ""}`
						)
					}).pipe(Effect.scoped),
					Substrate,
					Effect.map(caseSubstrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "the rule Childless_none over every row after a data step, which only the re-check judges of a deleted child"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original: "recheck: recheckNameAt(f.place) },",
				replacement: 'recheck: recheckNameAt("internals") },',
				why: "A file before the crossing seeks the re-check under this layout's name, which its layout never installed: the bracket finds none, and the step that leaves a parent childless applies silently."
			}
		]
	})
