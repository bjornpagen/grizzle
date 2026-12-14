/**
 * A statement of a migration's transaction the server refuses for want of shared memory (SQLSTATE 53200), which a
 * transaction that creates more objects than the server's lock table holds meets, is refused as the lock table
 * exhausted (LockTableExhausted): the refusal keeps the server's report and states the six settings that size the
 * table, max_locks_per_transaction among them, read in the migration's session once the transaction rolled back.
 *
 * The shared cluster's lock table is no thing a test may fill (it serves every session at once), so a session stands
 * in for the server's answer at one place: it sends the transaction with the statement there replaced by one the
 * server refuses (a read of a relation no schema holds), so every statement before it ran and rolled back, and answers
 * that refusal with the server's own 53200 report. The statement is drawn, the k-th from either end of the first file's
 * transaction of a shop's first or second version (the ledger's lock, a statement of the file, or a ledger row) or of
 * the drift check's replay. The
 * oracle is the migration's own record, restated: the refusal is the one its place names (LedgerUnlocked,
 * StatementFailed with its number, RecordFailed, or the replay's ReplayRefused under DriftUnchecked), its failure
 * LockTableExhausted with the server's report and the settings the server holds, and nothing is left committed: the
 * ledger and the schema's relations are as they were before the refused transaction. The refusal is asserted by its
 * tag and fields, never its words.
 *
 * Features: each place, the ledger's lock, a file's statement, a ledger row and the drift check's replay.
 *
 * Before any of that, the survey holds the server's table to the apply's largest transaction as its folders state it
 * (lockTablePreflight): a session answers the survey's read of the six settings with a table sized at the apply's
 * demand, max_locks_per_transaction drawn and max_connections the least that holds the largest stated transaction (a
 * file's meta.json count, or the drift check's replay of every object of the target its held proofs do not prove, and
 * what each is created after, specifiedReplay) with the session's one apply lock, or one slot of backends short of it.
 * The apply is a first install of the shop's first version, or the migration to its second of an installation of the
 * first whose proofs hold none, as one whose drift check recorded nothing leaves it, or hold one proof of an object no
 * snapshot holds, which proves nothing. The oracle is the folder's own stated counts against PostgreSQL 19's product:
 * short, the apply is refused as LockTableShort naming the largest count, the one apply lock and the settings, and no
 * relation of the schema changed; at the demand, it applies.
 *
 * Features: a table at the demand, and one slot short, each of a first install, an installation holding no proof and
 * one holding a proof of nothing.
 */

import { assert, assertVariant, defined } from "@bjornpagen/testing/assert"

import { finite, int } from "@bjornpagen/testing/gen"
import { type Case as CaseOf, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import type { ReplayRange } from "#adapter/admission/drift.ts"
import { applyOnSession, checkDrift, checkTarget, readLedger } from "#adapter/migrate/apply.ts"
import { LockTableShort } from "#adapter/migrate/errors.ts"
import type { CommittedTarget } from "#adapter/migrate/input.ts"
import { statementsFor } from "#adapter/migrate/ledger.ts"
import { migrationSession, proofsStage, type StagedStatement } from "#adapter/migrate/session.ts"
import { uninstallOnSession } from "#adapter/migrate/uninstall.ts"
import { oneShotStatement } from "#adapter/wire/batch.ts"
import { identifierOf, internalsSchema } from "#compiler/core/identity.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { proofStatements } from "#compiler/deploy/ledger/ledger.ts"
import { replayLocks } from "#compiler/deploy/locks/demand.ts"
import { readMeta } from "#compiler/deploy/render/folder.ts"
import type { GenerateResult } from "#compiler/deploy/render/generate.ts"
import { proofsHeld } from "#test/pg/migrate/drift-proofs.fixtures.ts"
import {
	answeringLockTable,
	atReplay,
	caseSettings,
	lockSpace,
	type PreflightFeature,
	preflightSpace,
	exhaustedOf,
	indexAmong,
	outOfLocks,
	type LockPlace,
	lockPlaceOf,
	reasonAt,
	refusingAlongside,
	refusingTransaction,
	serverLockTable
} from "#test/pg/migrate/lock-table.fixtures.ts"
import { succeeded } from "#test/support/assert.ts"
import { firstCodes } from "#test/support/compile.ts"
import { atKey, keyedSchema, parsedKey } from "#test/support/kernel/naming.ts"
import { draftChain, fromEmpty, noDeclarations } from "#test/support/migrate/kit.ts"
import { noLockWait } from "#test/support/migrate/lock-wait.ts"
import { specifiedReplay } from "#test/support/migrate/proofs.ts"
import { standingOfText } from "#test/support/migrate/review.ts"
import {
	committedOf,
	kept,
	parsedTarget,
	reviewedSource
} from "#test/support/pg/migrate/support.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { shopV1, shopV2 } from "#test/support/unit/deploy/schemas.ts"
import { tappedSession } from "#test/support/wire-tap.ts"

/** A migration that runs out of the server's lock table is refused by name at its place, with the server's report and lock-table settings, and commits nothing. */
export const lockTable = property.explore(lockSpace, {
	needs: { caseSubstrate: Substrate.fresh(baseSubstrate) },
	/** Every place is aimed at by a case refusing the first statement at it (lock-table.fixtures.ts lockSpace), so its
	 * steered phase is one case per place, derived. */
	budget: { floor: 3 },
	check:
		({ caseSubstrate }, c: CaseOf<LockPlace>) =>
		(x) =>
			Effect.provideServiceEffect(
				Effect.gen(function* () {
					const substrate = yield* Substrate
					const owner = substrate.owner.role
					const held = yield* serverLockTable(substrate.admin)
					const [locks, connections, autovacuum, workers, senders, prepared] =
						trusted<readonly [string, string, string, string, string, string]>(held)
					return yield* Effect.scoped(
						Effect.gen(function* () {
							const allocated = yield* substrate.schema({ create: false, label: "locks" })
							const key = parsedKey(allocated)
							const schema = identifierOf(keyedSchema(key, shopV1.name))
							const ledgerStatements = succeeded(statementsFor(key))
							const proofs = succeeded(proofStatements(internalsSchema(key)))
							const tapped = yield* tappedSession({
								cluster: substrate.cluster,
								database: substrate.database,
								role: owner,
								password: substrate.owner.password
							})
							const m = migrationSession(
								tapped.session,
								{ database: substrate.database, roles: { kind: "stems" } },
								tapped.signIns
							)
							const over = {
								schema: atKey(allocated),
								logins: [],
								extensions: [],
								codes: firstCodes
							}
							const folders: ReadonlyArray<GenerateResult> = draftChain(
								Arr.map([shopV1, shopV2].slice(0, x.versions), (desc) => ({
									desc,
									options: over,
									declared: noDeclarations
								})),
								fromEmpty
							)
							const sources = Arr.map(folders, (g) => reviewedSource(g, kept))
							const target = (n: number): CommittedTarget =>
								committedOf({
									snapshot: defined(folders[n - 1], "a drafted folder").snapshot,
									folders: sources.slice(0, n)
								})
							if (x.versions === 2 || atReplay(x)) {
								yield* applyOnSession(m, [target(1)], noLockWait)
							}
							const relations = () =>
								substrate.admin.queryValues(
									"SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1",
									[schema]
								)
							const ledgerBefore = yield* Effect.result(
								readLedger(m, key, schema, ledgerStatements)
							)
							const relationsBefore = yield* relations()
							/** The place the refused statement is at, which `pick` notes. */
							let place: LockPlace = "the drift check's replay"
							/** The case's statement among a file transaction's, at the place its stage names (lockPlaceOf). */
							const pick = (statements: ReadonlyArray<StagedStatement>): number => {
								const index =
									x.kind === "indexed"
										? indexAmong(x, statements.length)
										: defined(
												Arr.findFirstIndex(
													statements,
													(st) => lockPlaceOf(st.stage) === x.place
												).pipe(Option.getOrUndefined),
												`a statement of the first file's transaction at ${x.place}`
											)
								place = lockPlaceOf(defined(statements[index], "the refused statement").stage)
								return index
							}
							/** The case's statement among the drift check's replay, where its second flight places it. */
							const pickReplay = (replay: ReplayRange): number =>
								replay.from + (x.kind === "indexed" ? indexAmong(x, replay.objects.length) : 0)
							if (atReplay(x)) {
								yield* m.transaction([
									{ stage: proofsStage, statement: oneShotStatement(proofs.clear.text, []) }
								])
							}
							const failed = atReplay(x)
								? yield* Effect.flip(
										checkDrift(
											refusingAlongside(m, pickReplay),
											succeeded(checkTarget(target(1), m.installation)),
											{ kind: "read" }
										)
									)
								: yield* Effect.flip(
										applyOnSession(refusingTransaction(m, pick), [target(x.versions)], noLockWait)
									)
							const exhausted = defined(
								exhaustedOf(failed),
								`the refusal carries the lock table exhausted: ${failed.message}`
							)
							c.note(place)
							assert.equal(failed.reason._tag, reasonAt[place], failed.message)
							assert.equal(exhausted.error, outOfLocks, "the server's report is kept")
							assert.deepEqual(
								exhausted.table,
								{
									kind: "read",
									settings: {
										maxLocksPerTransaction: Number(locks),
										maxConnections: Number(connections),
										autovacuumWorkerSlots: Number(autovacuum),
										maxWorkerProcesses: Number(workers),
										maxWalSenders: Number(senders),
										maxPreparedTransactions: Number(prepared)
									}
								},
								"the settings are the server's, read after the rollback"
							)
							const ledgerAfter = yield* Effect.result(readLedger(m, key, schema, ledgerStatements))
							assert.deepEqual(ledgerAfter, ledgerBefore, "the ledger is as it was")
							const relationsAfter = yield* relations()
							assert.deepEqual(relationsAfter, relationsBefore, "no relation was committed")
						})
					)
				}),
				Substrate,
				Effect.map(caseSubstrate, (taken) => taken.substrate)
			),
	oracle: {
		kind: "specification",
		name: "the refusal its place names, the server's report and settings, and the ledger and relations as before"
	},
	kept: [],
	kills: [
		{
			file: "packages/grizzle/src/adapter/migrate/locks.ts",
			original:
				"\t\tmaxLocksPerTransaction: count(cells, 0),\n\t\tmaxConnections: count(cells, 1),",
			replacement:
				"\t\tmaxLocksPerTransaction: count(cells, 1),\n\t\tmaxConnections: count(cells, 0),",
			why: "The refusal reports max_connections as max_locks_per_transaction and the other way round."
		}
	]
})

/**
 * An uninstall the server refuses for want of shared memory (53200) is refused as the lock table exhausted, as a
 * migration's transaction is (apply.ts refusalOf): the shop's first version installed, then its uninstall
 * (uninstall.ts uninstallOnSession) on a session that stands in for the server's 53200 at the k-th statement from its
 * transaction's end, drawn. The oracle: the refusal is UninstallRefused with LockTableExhausted, the server's report and
 * the settings the server holds, and nothing is dropped: the installation's roles and relations are as before.
 */
export const uninstallLockTable = property.exhaust(finite(int(0, 3)), {
	needs: { caseSubstrate: Substrate.fresh(baseSubstrate) },
	situations: [],
	check:
		({ caseSubstrate }) =>
		(fromEnd) =>
			Effect.gen(function* () {
				const substrate = yield* Substrate
				const held = yield* serverLockTable(substrate.admin)
				const [locks, connections, autovacuum, workers, senders, prepared] =
					trusted<readonly [string, string, string, string, string, string]>(held)
				const allocated = yield* substrate.schema({ create: false, label: "uninstall_locks" })
				const key = parsedKey(allocated)
				const schema = identifierOf(keyedSchema(key, shopV1.name))
				const tapped = yield* tappedSession({
					cluster: substrate.cluster,
					database: substrate.database,
					role: substrate.owner.role,
					password: substrate.owner.password
				})
				const m = migrationSession(
					tapped.session,
					{ database: substrate.database, roles: { kind: "stems" } },
					tapped.signIns
				)
				const [drafted] = draftChain(
					[
						{
							desc: shopV1,
							options: {
								schema: atKey(allocated),
								logins: [],
								extensions: [],
								codes: firstCodes
							},
							declared: noDeclarations
						}
					],
					fromEmpty
				)
				const g = defined(drafted, "the drafted folder")
				const texts = { snapshot: g.snapshot, folders: [reviewedSource(g, kept)] }
				const target = parsedTarget(texts)
				yield* applyOnSession(m, [committedOf(texts)], noLockWait)
				const relations = () =>
					substrate.admin.queryValues(
						"SELECT count(*)::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1",
						[schema]
					)
				const before = yield* relations()
				const failed = yield* uninstallOnSession(
					refusingTransaction(m, (statements) => Math.max(0, statements.length - 1 - fromEnd)),
					[target]
				).pipe(Effect.scoped, Effect.flip)
				const exhausted = defined(
					exhaustedOf(failed),
					`the refusal carries the lock table exhausted: ${failed.message}`
				)
				assert.equal(failed.reason._tag, "UninstallRefused", failed.message)
				assert.equal(exhausted.error, outOfLocks, "the server's report is kept")
				assert.deepEqual(
					exhausted.table,
					{
						kind: "read",
						settings: {
							maxLocksPerTransaction: Number(locks),
							maxConnections: Number(connections),
							autovacuumWorkerSlots: Number(autovacuum),
							maxWorkerProcesses: Number(workers),
							maxWalSenders: Number(senders),
							maxPreparedTransactions: Number(prepared)
						}
					},
					"the settings are the server's, read after the rollback"
				)
				const after = yield* relations()
				assert.deepEqual(after, before, "nothing was dropped")
			}).pipe(
				Effect.scoped,
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(caseSubstrate, (taken) => taken.substrate)
				)
			),
	oracle: {
		kind: "specification",
		name: "the refusal is UninstallRefused with the lock table exhausted, the server's report and settings, and nothing dropped"
	},
	box: "the k-th statement from the end of the uninstall's one transaction, k from 0 to 3",
	kept: [],
	kills: [
		{
			file: "packages/grizzle/src/adapter/migrate/uninstall.ts",
			original: '\t\t\t\t\tfailure._tag === "BatchRefused"\n',
			replacement: "\t\t\t\t\tfalse\n",
			why: "An uninstall's refusal is the server's raw 53200, never the lock table exhausted with its settings, as migrate's and drift's are."
		}
	]
})

/**
 * A migration whose largest transaction, as its folders state it, the server's lock table cannot hold beside the
 * session's apply lock is refused in the survey, before anything runs, naming the transaction, its locks, the apply
 * lock and the settings; one the table holds at exactly its demand applies.
 */
export const lockTablePreflight = property.explore(preflightSpace, {
	needs: { caseSubstrate: Substrate.fresh(baseSubstrate) },
	budget: { floor: 4 },
	check:
		({ caseSubstrate }, c: CaseOf<PreflightFeature>) =>
		(x) =>
			Effect.gen(function* () {
				const substrate = yield* Substrate
				const allocated = yield* substrate.schema({ create: false, label: "preflight" })
				const key = parsedKey(allocated)
				const schema = identifierOf(keyedSchema(key, shopV1.name))
				const tapped = yield* tappedSession({
					cluster: substrate.cluster,
					database: substrate.database,
					role: substrate.owner.role,
					password: substrate.owner.password
				})
				const m = migrationSession(
					tapped.session,
					{ database: substrate.database, roles: { kind: "stems" } },
					tapped.signIns
				)
				const over = {
					schema: atKey(allocated),
					logins: [],
					extensions: [],
					codes: firstCodes
				}
				const folders: ReadonlyArray<GenerateResult> = draftChain(
					Arr.map([shopV1, shopV2], (desc) => ({
						desc,
						options: over,
						declared: noDeclarations
					})),
					fromEmpty
				)
				const sources = Arr.map(folders, (g) => reviewedSource(g, kept))
				/** The target of the shop's first `n` versions. */
				const target = (n: number): CommittedTarget =>
					committedOf({
						snapshot: defined(folders[n - 1], "a drafted folder").snapshot,
						folders: sources.slice(0, n)
					})
				/** The version the case's apply reaches: the first over nothing, the second over the first. */
				const reached = x.history === "a first install" ? 1 : 2
				if (x.history !== "a first install") {
					yield* applyOnSession(m, [target(1)], noLockWait)
					yield* proofsHeld(
						m,
						succeeded(proofStatements(internalsSchema(key))),
						x.history === "an installation holding no proof"
							? []
							: [{ object: "nothing", ddl: Str.repeat(64)("0"), description: Str.repeat(64)("0") }]
					)
				}
				const g = defined(folders[reached - 1], "the reached folder")
				const source = defined(sources[reached - 1], "the reached folder's source")
				const meta = succeeded(readMeta(g.folder.metaText))
				const files = Arr.map(source.files, (f) => {
					const standing = standingOfText(meta, f)
					assertVariant(standing, "kind", "asWritten", `${f.name} states its locks`)
					return standing.locks
				})
				/** Its files' stated locks, and its drift check's replay of every object of its target, none proven
				 * (specifiedReplay). */
				const replayed = new Set(specifiedReplay(undefined, g.snapshot))
				const largest = Arr.reduce(
					files,
					replayLocks(g.snapshot, (ident) => replayed.has(ident)),
					(most, n) => Math.max(most, n)
				)
				const total = largest + 1
				const settings = caseSettings(x, total)
				const held = yield* serverLockTable(substrate.admin)
				c.note(`${x.at}, ${x.history}`)
				const relations = () =>
					substrate.admin.queryValues(
						"SELECT count(*)::text FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1",
						[schema]
					)
				const before = yield* relations()
				const outcome = yield* Effect.result(
					applyOnSession(answeringLockTable(m, held, settings), [target(reached)], noLockWait)
				)
				const after = yield* relations()
				if (x.at === "the demand") {
					assert.ok(outcome._tag === "Success", "a table that holds the demand applies")
					return
				}
				assert.ok(outcome._tag === "Failure", "a table one slot short refuses")
				const reason = outcome.failure.reason
				assert.ok(reason instanceof LockTableShort, outcome.failure.message)
				assert.equal(reason.locks, largest, "the largest stated transaction is named")
				assert.equal(reason.held, 1, "the session's one apply lock is counted")
				assert.deepEqual(reason.table, settings, "the settings are the survey's")
				assert.deepEqual(after, before, "nothing ran")
			}).pipe(
				Effect.scoped,
				Effect.provideServiceEffect(
					Substrate,
					Effect.map(caseSubstrate, (taken) => taken.substrate)
				)
			),
	oracle: {
		kind: "specification",
		name: "the folders' stated locks with the apply lock, against max_locks_per_transaction × (MaxBackends + max_prepared_transactions)"
	},
	kept: [],
	kills: [
		{
			file: "packages/grizzle/src/adapter/migrate/apply.ts",
			original: "largest.locks + held <= lockTableCapacity(lockTable)",
			replacement: "largest.locks <= lockTableCapacity(lockTable)",
			why: "The preflight leaves out the apply lock the session holds through every transaction."
		},
		{
			file: "packages/grizzle/src/adapter/migrate/apply.ts",
			original: '\t{ key: p.plan.key, at: { kind: "replay" }, locks: p.replay }\n',
			replacement:
				'\t{ key: p.plan.key, at: { kind: "replay" }, locks: p.ledger === "absent" ? p.replay : 0 }\n',
			why: "The preflight counts the drift check's replay by the ledger's absence: an installation holding no proof migrates past it, its replay uncounted, to meet 53200 in the drift check after its files committed."
		},
		{
			file: "packages/grizzle/src/adapter/admission/drift.ts",
			original:
				"isDescribed(object.ident) && proofs.get(object.ident)?.ddl !== digest ? [object.ident] : []",
			replacement: "isDescribed(object.ident) && proofs.size === 0 ? [object.ident] : []",
			why: "A proofs' table that holds any row spares the whole replay from the preflight: an installation whose proofs prove nothing of its target migrates past it, its replay uncounted."
		}
	]
})
