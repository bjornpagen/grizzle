/**
 * `grizzle migrate --ready line` takes the installation's apply lock within a fixed budget of the go, and touches the
 * database not at all before it.
 *
 * Each case adopts the QTI-shaped installation the keyless pin 2248ec04 installed, holding rows in every level
 * (v1-adoption.fixtures.ts installedAtPin), up to its migrate: V1's generate with the declared login renames, and check.
 * It then spawns `grizzle migrate --ready line --former-role-prefix <prefix>` and reads its stdout to its line `ready
 * <key>` (the keys it will run, one here); its go is the first line on its stdin, whatever its text. Between the spawn and the go, an observer session, opened before the spawn, reads the server's own state:
 *
 * - **Nothing read or locked before the go.** Migrate opens its session before it says ready (adapter/migrate/ready.ts),
 *   and holds it idle: every backend of the case's database started since the spawn (but the observer's own) is idle,
 *   its last statement naming neither the installation's key nor grizzle's internals; no session holds the apply
 *   advisory lock (sql/catalog.ts advisoryKey, `{ kind: "apply", key }`), and none holds any lock on a relation of the
 *   installation's schemas: migrate has read nothing and locked nothing of the installation when it says it is ready.
 * - **The lock right after the go.** The test writes the go line to migrate's stdin and the observer polls pg_locks every
 *   millisecond for the apply lock granted; it is held within goToLockBudget of the go, both instants read off the
 *   server's own clock (clock_timestamp), and migrate then exits 0.
 *
 * Oracle: PostgreSQL's own activity and lock tables, read by a session apart from migrate's.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { assert } from "@bjornpagen/testing/assert"
import { awaitFact } from "@bjornpagen/testing/fact"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Array as Arr,
	Deferred,
	Duration,
	Effect,
	Fiber,
	Option,
	Stream,
	String as Str
} from "effect"
import { ChildProcess } from "effect/process"
import { parseInstallationKey } from "#compiler/core/identity.ts"
import { advisoryKey } from "#compiler/sql/catalog.ts"
import {
	adoptedWorkspace,
	installedAtPin,
	loginRenames,
	ranOk,
	schemasOf,
	t1Pin
} from "#test/pg/migrate/v1-adoption.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"
import { configName, harnessCaVariable } from "#test/support/pg/cli/support.ts"
import { hardenedNode } from "#test/support/process.ts"
import { ownerSession, Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * The most a go may take to reach the apply lock, by the server's clock: the go is read off a pipe and the lock is the
 * first statement of a session migrate opened when it said ready, so the bound is a round trip and a lock, not a
 * connection.
 *
 * @limitKind budget: owner ruling (Bjorn's lead, PIN 7), go to apply lock within 50 ms
 */
const goToLockBudget = Duration.millis(50)

/** The halves of a bigint advisory key as pg_locks shows them: `classid` its high 32 bits and `objid` its low, unsigned. */
const lockHalves = (key: bigint) => {
	const unsigned = BigInt.asUintN(64, key)
	return { classid: `${unsigned >> 32n}`, objid: `${unsigned & 0xffffffffn}` }
}

type ReadyFeature = "ready before any read" | "the apply lock within the budget of the go"

const readyCase = (c: Case<ReadyFeature>) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const caFile = substrate.cluster.tls.caFile
		const old = yield* installedAtPin(t1Pin, "rows in every level")
		const ws = yield* adoptedWorkspace(old.key, {
			kind: "copied",
			from: `${old.workspace}/migrations`
		})
		yield* ranOk(repoRoot, ws, ["generate", ...loginRenames], "adopting", caFile)
		yield* ranOk(repoRoot, ws, ["check"], "adopting", caFile)
		const key = parseInstallationKey(old.key)
		assert.ok(key.ok, `${old.key} is an installation key`)
		const lock = lockHalves(advisoryKey({ kind: "apply", key: key.value }))
		const schemas = yield* schemasOf(old.key)

		const observer = yield* substrate.session({ ...ownerSession(), label: "ready observer" })
		/** The server's clock now, as text, read by the observer. */
		const clock = Effect.map(
			observer.values("SELECT pg_catalog.clock_timestamp()::pg_catalog.text", []),
			(rows) => {
				const cell = defined(rows[0], "the clock's row")[0]
				assert.ok(typeof cell === "string", "the clock reads as text")
				return cell
			}
		)
		const spawned = yield* clock
		/** What of the database migrate has touched: backends of the database started since the spawn (but the observer),
		 * and sessions holding the apply lock or a lock on a relation of the installation. */
		const touched = Effect.map(
			observer.values(
				`SELECT 'backend ' || a.pid::pg_catalog.text || ' ' || a.state || ' after ' || a.query FROM pg_catalog.pg_stat_activity AS a WHERE a.datname = pg_catalog.current_database() AND a.backend_start > $1::pg_catalog.timestamptz AND a.pid <> pg_catalog.pg_backend_pid() AND (a.state IS DISTINCT FROM 'idle' OR pg_catalog.strpos(a.query, $5) > 0 OR pg_catalog.strpos(a.query, '__grizzle_') > 0)
				UNION ALL SELECT 'apply lock held by ' || l.pid::pg_catalog.text FROM pg_catalog.pg_locks AS l WHERE l.locktype = 'advisory' AND l.classid::pg_catalog.text = $2 AND l.objid::pg_catalog.text = $3
				UNION ALL SELECT 'relation lock of ' || l.pid::pg_catalog.text || ' on ' || c.oid::pg_catalog.regclass::pg_catalog.text FROM pg_catalog.pg_locks AS l JOIN pg_catalog.pg_class AS c ON c.oid = l.relation JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = ANY ($4::pg_catalog.text[]) AND l.pid <> pg_catalog.pg_backend_pid()
				ORDER BY 1`,
				[spawned, lock.classid, lock.objid, schemas, old.key]
			),
			(rows) => Arr.map(rows, (r) => String(r[0]))
		)

		const handle = yield* ChildProcess.make(
			process.execPath,
			[
				...hardenedNode,
				`${repoRoot}packages/grizzle/src/cli/bin.ts`,
				"migrate",
				"--ready",
				"line",
				"--former-role-prefix",
				old.prefix,
				`${ws}/${configName}`,
				"--lock-wait",
				"0"
			],
			{
				cwd: repoRoot,
				env: { [harnessCaVariable]: caFile },
				extendEnv: true,
				stdin: "pipe"
			}
		)
		const ready = yield* Deferred.make<string>()
		const lines: Array<string> = []
		const reading = yield* Effect.forkScoped(
			handle.stdout.pipe(
				Stream.decodeText,
				Stream.splitLines,
				Stream.runForEach((line) =>
					Effect.gen(function* () {
						lines.push(line)
						if (Str.startsWith("ready ")(line)) {
							yield* Deferred.succeed(ready, line)
						}
					})
				)
			)
		)
		const stderr = yield* Effect.forkScoped(handle.stderr.pipe(Stream.decodeText, Stream.mkString))
		const said = yield* Deferred.await(ready)
		assert.equal(
			said,
			`ready ${old.key}`,
			`migrate says it is ready for its key: ${Arr.join(lines, "\n")}`
		)
		const before = yield* touched
		assert.deepEqual(
			before,
			[],
			"migrate read and locked nothing of the installation before the go"
		)
		c.note("ready before any read")

		const go = yield* clock
		yield* Stream.make(new TextEncoder().encode("go\n")).pipe(Stream.run(handle.stdin))
		const held = Effect.map(
			observer.values(
				"SELECT (EXTRACT(EPOCH FROM pg_catalog.clock_timestamp() - $1::pg_catalog.timestamptz) * 1000)::pg_catalog.float8 FROM pg_catalog.pg_locks AS l WHERE l.locktype = 'advisory' AND l.classid::pg_catalog.text = $2 AND l.objid::pg_catalog.text = $3 AND l.granted LIMIT 1",
				[go, lock.classid, lock.objid]
			),
			(rows) => Arr.head(rows)
		)
		const latency = yield* awaitFact(
			held.pipe(
				Effect.map((row) => Option.map(row, (r) => Number(defined(r[0], "the lock's instant"))))
			)
		)
		assert.ok(
			latency <= Duration.toMillis(goToLockBudget),
			`the apply lock is held ${latency} ms after the go, within ${Duration.toMillis(goToLockBudget)} ms`
		)
		c.note("the apply lock within the budget of the go")
		const status = yield* handle.exitCode
		yield* Fiber.join(reading)
		const errors = yield* Fiber.join(stderr)
		assert.equal(
			Number(status),
			0,
			`migrate exits 0 after the go: ${errors}${Arr.join(lines, "\n")}`
		)
	}).pipe(Effect.scoped)

/** `grizzle migrate --ready line` touches nothing of the database before the go and holds the apply lock within
 * goToLockBudget after it. */
export const migrateReadyTouchesNothingBeforeTheGoAndHoldsTheApplyLockWithinItsBudgetAfterIt =
	property.exhaust(
		finite((source) => source.draw(element(["adopted at 2248ec04"] as const))),
		{
			needs: { caseSubstrate: Substrate.fresh(baseSubstrate) },
			situations: ["ready before any read", "the apply lock within the budget of the go"],
			box: "one adoption of the 2248ec04 installation holding rows in every level, migrated by --ready line",
			check:
				({ caseSubstrate }, c: Case<ReadyFeature>) =>
				() =>
					Effect.provideServiceEffect(
						readyCase(c),
						Substrate,
						Effect.map(caseSubstrate, (taken) => taken.substrate)
					),
			oracle: {
				kind: "postgresql",
				name: "PostgreSQL's activity and lock tables, read by a session apart from migrate's, on the server's clock"
			},
			kept: [],
			kills: []
		}
	)
