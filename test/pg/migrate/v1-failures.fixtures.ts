/**
 * What v1-failures.test.ts reads: an installation drafted before keys at PS-1280's pin, holding data, met at its crossing by each failure the
 * matrix draws, and the facts a case reads around it.
 */

import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Cause, Effect, Exit, Fiber, FileSystem, String as Str } from "effect"
import { applyMigrations, type SchemaApplyReport } from "#adapter/migrate/apply.ts"
import { committedInput } from "#adapter/migrate/input.ts"
import { committedInstallations } from "#cli/committed.ts"
import { targetOf } from "#cli/files-check.ts"
import {
	formerInternalName,
	parseRolePrefix,
	identifierOf,
	identity,
	internalsSchema
} from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import {
	adoptedWorkspace,
	installedAtPin,
	loginRenames,
	type Population,
	ranOk,
	t1Pin
} from "#test/pg/migrate/v1-adoption.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"
import { parsedKey } from "#test/support/kernel/key.ts"
import { migrationConnection } from "#test/support/pg/migrate/support.ts"
import { textOfValue } from "#test/support/schedules/actors.ts"
import { exploreEnv } from "#test/support/schedules/interleave.ts"
import { awaitBlockedBy } from "#test/support/substrate/barrier.ts"
import { ownerSession, Substrate, type TextRows } from "#test/support/substrate/substrate.ts"

/**
 * The failures the matrix meets the crossing with, each its own:
 *
 * - **interrupted**: the run's caller interrupts it while a statement of its one transaction waits on a lock a stray
 *   transaction holds (an operator's ALTER of the claims reader, a function the crossing moves after its up-front table
 *   locks), as a deploy's deadline or a person's ^C does;
 * - **beside a second run**: a second migrate of the installation is sent while the first holds the installation's apply
 *   lock, its crossing waiting out a stray holder of the ledger;
 * - **an internals schema standing**: `__grizzle_<key>` stands before the crossing, made by hand, holding a table under
 *   the name the crossing gives the ledger: the crossing's CREATE SCHEMA meets it;
 * - **a hand change**: an index made by hand on a client table before the run, which the crossing carries as it stands
 *   and the drift check after every folder reads.
 */
export const failureWays = [
	"interrupted",
	"beside a second run",
	"an internals schema standing",
	"a hand change"
] as const

export type FailureWay = (typeof failureWays)[number]

/** A case: the failure and the data the pin's installation holds. */
export interface FailureCase {
	readonly way: FailureWay
	readonly population: Population
}

/**
 * Every object of the case's database outside PostgreSQL's own schemas, with its OID: each schema, relation and
 * function, so a run that committed nothing reads the same rows before and after it, no object moved, renamed, made,
 * dropped or rebuilt; and every role of the installation's role namespace.
 */
const standingQuery = `SELECT 'schema', n.nspname::text, '', n.oid::int8::text FROM pg_catalog.pg_namespace AS n WHERE n.nspname !~ '^(pg_|information_schema)'
UNION ALL SELECT 'relation', n.nspname::text, c.relname::text, c.oid::int8::text FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname !~ '^(pg_|information_schema)'
UNION ALL SELECT 'function', n.nspname::text, p.proname::text || '(' || pg_catalog.oidvectortypes(p.proargtypes) || ')', p.oid::int8::text FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace WHERE n.nspname !~ '^(pg_|information_schema)'
UNION ALL SELECT 'role', r.rolname::text, '', r.oid::int8::text FROM pg_catalog.pg_roles AS r WHERE starts_with(r.rolname::text, $1::text || '__')
ORDER BY 1, 2, 3`

/** An apply's outcome: its report, or its refusal's tag and message. */
export type Ran =
	| { readonly kind: "applied"; readonly reports: ReadonlyArray<SchemaApplyReport> }
	| { readonly kind: "refused"; readonly reason: string; readonly message: string }
	| { readonly kind: "interrupted" }

/** The folders each report applied, by name. */
const appliedFolders = (ran: Ran): ReadonlyArray<string> =>
	ran.kind === "applied" ? Arr.flatMap(ran.reports, (r) => Arr.map(r.applied, (a) => a.folder)) : []

/** What a case observed: each run's outcome, the standing around the failed run, and the folders applied in all. */
export interface FailureRun {
	/** The run the failure met. */
	readonly met: Ran
	/** The database's objects before the failed run and after it. */
	readonly before: TextRows
	readonly after: TextRows
	/** A run once the failure is gone: the crossing and every folder after it, or nothing where one run applied them. */
	readonly again: Ran
	/** A run after that, which finds nothing left to apply. */
	readonly rerun: Ran
	/** Each folder the target holds past the pin's, in order. */
	readonly folders: ReadonlyArray<string>
	/** Each folder every run applied, in the order they applied them. */
	readonly applied: ReadonlyArray<string>
}

/**
 * The QTI-shaped installation drafted before keys at PS-1280's pin (v1-adoption.fixtures.ts installedAtPin, t1Pin),
 * holding `population`, and repinned as V1 adopts it (its committed directory copied into V1's workspace,
 * adoptedWorkspace, and this grizzle's generate, every login renamed by its declared rename): the repinned target, the
 * folders it holds past the pin's, the pin's internal names (each in its root's schema, the key, under the lead), its
 * Item table, the workspace, and a run of migrate.
 */
export const cutoverRepinned = (population: Population) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const fs = yield* FileSystem.FileSystem
		const caFile = substrate.cluster.tls.caFile
		const old = yield* installedAtPin(t1Pin, population)
		const crossed = old.key
		const after = yield* adoptedWorkspace(crossed, {
			kind: "copied",
			from: `${old.workspace}/migrations`
		})
		/** Every name under the pin's migrations directory, its folders' among them, at any depth. */
		const pinnedEntries = yield* fs.readDirectory(`${old.workspace}/migrations`, {
			recursive: true
		})
		const pinnedFolders = new Set(Arr.flatMap(pinnedEntries, (entry) => Str.split(entry, "/")))
		yield* ranOk(repoRoot, after, ["generate", ...loginRenames], "repinned", caFile)
		const [installation] = yield* committedInstallations(`${after}/migrations`)
		const committed = defined(installation, "the repinned installation")
		const target = yield* Effect.fromResult(committedInput(targetOf(committed)))
		/** An object of the internals as the pin laid it: in the root's schema, under the lead. */
		const rooted = (name: string) =>
			printObjectName({ schema: crossed, name: formerInternalName(name) })
		/** One run of migrate on a migrator session of its own, `wrap`ped. */
		/**
		 * One run of migrate as `grizzle migrate --former-role-prefix <prefix>` runs it (adapter/migrate/apply.ts
		 * applyMigrations): a migration session of its own, the crossing's former roles bound under the pin's prefix, as
		 * PS-1280's are under `timeback`.
		 */
		const parsedPrefix = parseRolePrefix(old.prefix)
		if (!parsedPrefix.ok) {
			return yield* Effect.die(new Error(`the pin's role prefix ${old.prefix} is a role prefix`))
		}
		const prefix = parsedPrefix.value
		const runOn = applyMigrations(
			{
				connection: migrationConnection(substrate, substrate.owner),
				targets: [target],
				formerRoles: { kind: "stated", space: { kind: "prefixed", prefix } },
				ready: { kind: "immediate" }
			},
			{ millis: 3_600_000 }
		)
		/** The pid of a backend of the migration identity outside `apart` holding an advisory lock: a run's apply lock. */
		const applyLockHolder = (apart: ReadonlyArray<number>) =>
			substrate.admin.queryValues(
				"SELECT l.pid FROM pg_catalog.pg_locks AS l JOIN pg_catalog.pg_stat_activity AS a ON a.pid = l.pid WHERE l.locktype = 'advisory' AND l.granted AND l.database = (SELECT d.oid FROM pg_catalog.pg_database AS d WHERE d.datname = pg_catalog.current_database()) AND a.usename = $1::name AND NOT (l.pid = ANY ($2::int4[]))",
				[substrate.owner.role, apart]
			)
		const items = yield* substrate.admin.queryValues(
			"SELECT pg_catalog.format('%I.%I', n.nspname, c.relname), (SELECT pg_catalog.quote_ident(a.attname) FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = c.oid AND a.attnum = 1) FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relkind = 'r' AND (c.relname = 'item' OR c.relname LIKE '%\\_item') ORDER BY 1",
			[crossed]
		)
		const [itemTable, itemColumn] = Arr.map(defined(items[0], "the pin's Item table"), String)
		return {
			crossed,
			prefix: old.prefix,
			target,
			folders: Arr.filter(
				Arr.map(target.folders, (f) => f.name),
				(name) => !pinnedFolders.has(name)
			),
			rooted,
			ledger: rooted(identifierOf(identity.ledger())),
			internals: internalsSchema(parsedKey(crossed)),
			item: {
				table: defined(itemTable, "its name"),
				column: defined(itemColumn, "its first column")
			},
			after,
			runOn,
			applyLockHolder
		}
	})

/** A run's outcome as Ran: its reports, or its refusal's reason and message. */
export const asRan = <
	E extends { readonly reason: { readonly _tag: string }; readonly message: string },
	R
>(
	run: Effect.Effect<ReadonlyArray<SchemaApplyReport>, E, R>
): Effect.Effect<Ran, never, R> =>
	Effect.match(run, {
		onFailure: (e): Ran => ({ kind: "refused", reason: e.reason._tag, message: e.message }),
		onSuccess: (reports): Ran => ({ kind: "applied", reports })
	})

/**
 * Runs `c`: the pin's installation repinned (cutoverRepinned), its migrate met by `c.way`'s failure; reads the
 * database's objects around the run the failure met, then, the failure gone, migrates again, and again once more.
 */
export const runFailure = (c: FailureCase) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const { crossed, folders, rooted, ledger, internals, item, runOn, applyLockHolder } =
			yield* cutoverRepinned(c.population)
		const standing = Effect.map(
			substrate.admin.queryValues(standingQuery, [crossed]),
			(rows): TextRows => Arr.map(rows, (row) => Arr.map(row, textOfValue))
		)
		const itemTable = item.table
		const handIndex = quoteIdent(`hand_${crossed}`)
		const firstColumn = item.column

		const stood = yield* standing
		/** The folders a first run beside the met one applied (beside a second run): the met run is the second. */
		const besides: Array<string> = []
		const met: Ran = yield* (() => {
			switch (c.way) {
				case "interrupted":
					return Effect.gen(function* () {
						const stray = yield* substrate.session({ ...ownerSession(), label: "stray" })
						yield* stray.begin
						yield* stray.query(
							`ALTER FUNCTION ${rooted(identifierOf(identity.claimsReader()))}() OWNER TO ${quoteIdent(substrate.owner.role)}`,
							[]
						)
						const pids = yield* stray.values("SELECT pg_catalog.pg_backend_pid()", [])
						const strayPid = Number(defined(defined(pids[0], "the stray's pid row")[0], "its pid"))
						const fiber = yield* runOn.pipe(Effect.forkChild)
						const env = yield* exploreEnv(substrate)
						/** The run waits on the stray's lock, or ends first: a run that never reaches the function the
						 * stray holds is the setup's failure, reported with how it ended, never a wait without end. */
						const reached = yield* Effect.raceFirst(
							awaitBlockedBy(env.observer, strayPid, substrate.owner.role).pipe(
								Effect.as({ kind: "waiting" as const })
							),
							Fiber.await(fiber).pipe(Effect.map((exit) => ({ kind: "ended" as const, exit })))
						)
						if (reached.kind === "ended") {
							return yield* Effect.die(
								new Error(
									`the run ended before it waited on the stray's lock of the claims reader: ${Cause.pretty(Exit.isFailure(reached.exit) ? reached.exit.cause : Cause.empty)}${Exit.isSuccess(reached.exit) ? " (it applied)" : ""}`
								)
							)
						}
						yield* Fiber.interrupt(fiber)
						yield* stray.rollback
						return { kind: "interrupted" } satisfies Ran
					}).pipe(Effect.scoped)
				case "beside a second run":
					return Effect.gen(function* () {
						const stray = yield* substrate.session({ ...ownerSession(), label: "stray" })
						yield* stray.begin
						yield* stray.query(`LOCK TABLE ${ledger} IN ACCESS SHARE MODE NOWAIT`, [])
						const strayPids = yield* stray.values("SELECT pg_catalog.pg_backend_pid()", [])
						const strayPid = Number(
							defined(defined(strayPids[0], "the stray's pid row")[0], "its pid")
						)
						const first = yield* runOn.pipe(asRan, Effect.forkChild)
						/** Until the first run holds the installation's apply lock, its crossing refused NOWAIT by the stray
						 * and tried again: a fact on the server, observed. */
						const firstHolds = Effect.gen(function* () {
							for (;;) {
								const holders = yield* applyLockHolder([strayPid])
								if (holders.length > 0) {
									return
								}
							}
						})
						yield* firstHolds
						const second = yield* asRan(runOn)
						yield* stray.commit
						const firstRan = yield* Fiber.join(first)
						assert.ok(
							firstRan.kind === "applied",
							`the first run applies once the stray holder of the ledger commits: ${firstRan.kind === "refused" ? firstRan.message : firstRan.kind}`
						)
						for (const folder of appliedFolders(firstRan)) {
							besides.push(folder)
						}
						return second
					}).pipe(Effect.scoped)
				case "an internals schema standing":
					return Effect.gen(function* () {
						yield* substrate.superuser(
							`CREATE SCHEMA ${quoteIdent(internals)} AUTHORIZATION ${quoteIdent(substrate.owner.role)}`
						)
						yield* substrate.superuser(
							`CREATE TABLE ${quoteIdent(internals)}.${quoteIdent(identifierOf(identity.ledger()))} (hand int4)`
						)
						const planted = yield* standing
						const ran = yield* asRan(runOn)
						const left = yield* standing
						assert.deepEqual(
							left,
							planted,
							"a refused crossing leaves every object as it stood, the hand-made schema among them"
						)
						yield* substrate.superuser(`DROP SCHEMA ${quoteIdent(internals)} CASCADE`)
						return ran
					})
				case "a hand change":
					return Effect.gen(function* () {
						yield* substrate.superuser(`CREATE INDEX ${handIndex} ON ${itemTable} (${firstColumn})`)
						const ran = yield* asRan(runOn)
						/** The hand-made index where it stands now: in whichever schema the crossing moved its table to. */
						const placed = yield* substrate.admin.queryValues(
							"SELECT c.oid::pg_catalog.regclass::pg_catalog.text FROM pg_catalog.pg_class AS c WHERE c.relname = $1 AND c.relkind = 'i'",
							[`hand_${crossed}`]
						)
						const index = String(defined(defined(placed[0], "the hand-made index")[0], "its name"))
						yield* substrate.superuser(`DROP INDEX ${index}`)
						return ran
					})
			}
		})()
		const left = yield* standing
		const again = yield* asRan(runOn)
		const rerun = yield* asRan(runOn)
		return {
			met,
			before: stood,
			after: left,
			again,
			rerun,
			folders,
			applied: [
				...besides,
				...(met.kind === "refused" && met.reason === "Drifted" ? folders : appliedFolders(met)),
				...appliedFolders(again),
				...appliedFolders(rerun)
			]
		} satisfies FailureRun
	}).pipe(Effect.scoped)

/**
 * The verdict the specification gives `c`'s run that the failure met, by its way:
 *
 * - interrupted, an internals schema standing: nothing committed (no object of the database changed), the one by its
 *   caller's interrupt, the other refused LedgerDamaged before any statement, the hand-made table standing as a second
 *   ledger of the installation beside the pin's;
 * - beside a second run: the second refused ApplyBusy before any statement, the first applied;
 * - a hand change: the crossing and every folder after it applied, the carried index with them, and the run refused
 *   Drifted by the drift check after every folder: an edit is allowed and stands, drift is not. Drifted states every
 *   folder applied (adapter/migrate/errors.ts Drifted), so the exactly-once count reads the run's folders from it.
 */
export const expectedMet = (way: FailureWay): ReadonlyArray<string> => {
	switch (way) {
		case "interrupted":
			return ["interrupted"]
		case "beside a second run":
			return ["ApplyBusy"]
		case "an internals schema standing":
			return ["LedgerDamaged"]
		case "a hand change":
			return ["Drifted"]
	}
}

/** The tag a run's outcome is judged by: its refusal's reason, `interrupted`, or `applied`. */
export const tagOf = (ran: Ran): string => (ran.kind === "refused" ? ran.reason : ran.kind)
