import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Order, Redacted, String as Str } from "effect"
import * as Pg from "pg"
/**
 * What one session costs to open on the network path every PlanetScale deployment takes (its direct endpoint, no
 * pooler): TCP, SSLRequest, the TLS 1.3 handshake under the one policy (X25519MLKEM768, verify-full), the startup
 * message and SCRAM-SHA-256 sign-in, then the backend's start, against a stock PostgreSQL 19 member here. Per-call
 * leasing opens one such session per call on a freezable host, so this is a call's added floor there.
 *
 * The bound, from first principles: five round trips (TCP, SSLRequest, TLS 1.3's one, SCRAM's two) plus the work no
 * round trip hides, the ML-KEM-768 and X25519 exchange and the certificate's verification (well under a millisecond
 * each), SCRAM's key derivation (4096 PBKDF2 iterations on each side, a few milliseconds) and the backend's fork. On
 * loopback the round trips cost microseconds, so the open is that CPU: a few milliseconds; over a network of round
 * trip r it adds 5r.
 *
 * @unit the network session open of packages/run/src/reach.ts clientConfigOf, measured
 * @scope one member of the test cluster over loopback, the web login signed in by password
 */
import { clientConfigOf } from "#run/reach.ts"
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"

/**
 * The CPU a worker may spend building the template: the web fixture installed.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of the web fixture
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

/**
 * The median session open's bound on loopback: SCRAM-SHA-256's 4096-iteration derivation on each side, the backend's
 * fork and the TLS 1.3 key exchange and verification, each a few milliseconds at most on this machine.
 *
 * @limitKind derived
 * @owner the runtime (packages/run/src/reach.ts)
 * @unit milliseconds of CPU, the median of the opens: the client process's (user and system) across its connect, and
 *   its backend's whole life to then (/proc/<pid>/schedstat), which holds its share of the fork and the server's
 *   handshake and sign-in
 * @scope one session open over loopback under the TLS policy, signed in by SCRAM-SHA-256
 * @source the bound stated in this module's header: no round trip costs on loopback, so the open is its CPU
 */
const openBudgetMillis = 25

/** How many sessions the median is of. */
const opens = 31

const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

const installed = Template.database({
	declaredIn: import.meta,
	name: "web-connect-cost",
	content: "packages/run/test/fixtures/web.install.sql",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const sql = yield* Effect.orDie(fs.readFileString(installFile))
			const client = new Pg.Client({
				host: target.member.socket,
				port: target.member.port,
				user: bootstrapSuperuser(),
				database: target.name
			})
			yield* Effect.acquireUseRelease(
				Effect.promise(() => client.connect()),
				() => Effect.promise(() => client.query(sql)),
				() => Effect.promise(() => client.end())
			)
		})
})

export const aSessionOpensUnderTheTlsPolicyWithinItsBound = property.exhaust(
	finite((source) => source.draw(element(["the web login over loopback"] as const))),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			() =>
				Effect.gen(function* () {
					const clone = yield* db
					assert.equal(clone.member.tls.kind, "tls", "the test cluster serves TLS")
					const config = clientConfigOf(
						reachOf(clone.member, clone.name, { tag: "Direct" }, memberCa),
						{ tag: "Password", secret: () => Effect.succeed(Redacted.make("web")) },
						"l_qti_web"
					)
					const fs = yield* FileSystem.FileSystem
					const millis = yield* Effect.forEach(
						Arr.makeBy(opens, (i) => i),
						() =>
							Effect.gen(function* () {
								const client = new Pg.Client(config)
								const before = process.cpuUsage()
								yield* Effect.promise(() => client.connect())
								const own = process.cpuUsage(before)
								const backend = yield* Effect.promise(() =>
									client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")
								)
								const schedstat = yield* Effect.orDie(
									fs.readFileString(`/proc/${String(backend.rows[0]?.pid)}/schedstat`)
								)
								yield* Effect.promise(() => client.end())
								const backendNanos = Number(Arr.getUnsafe(Str.split(Str.trim(schedstat), " "), 0))
								return (own.user + own.system) / 1000 + backendNanos / 1_000_000
							})
					)
					const median = Arr.getUnsafe(Arr.sort(millis, Order.Number), Math.floor(opens / 2))
					assert.equal(
						median <= openBudgetMillis,
						true,
						`a session opens in ${median.toFixed(2)} ms of CPU (median of ${opens}), within ${openBudgetMillis} ms`
					)
				}),
		oracle: { kind: "specification", name: "the bound in this module's header" },
		box: "31 session opens of the web login over loopback under the TLS policy",
		kept: [],
		kills: []
	}
)
