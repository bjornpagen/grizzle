/**
 * By-construction `grizzle-run` liveness, deadline-clamping, socket-bound, and one-shot `Warm -> Fresh` proofs:
 * - `Deadline.clamp` / `withinLogin` clamps every served call (`read`, `readAnswers`, `snapshot`, `write`) to
 *   `min(callerDeadline, now + login.slaMillis)` so `statement_timeout`, lease waits, and silent waits never outlive
 *   the login's SLA while preserving tighter caller deadlines, and `exchanged` caps post-deadline cancel grace at
 *   `Math.min(login.slaMillis, cancelGraceCeilingMillis)`.
 * - `clientConfigOf` sets a non-zero `connectionTimeoutMillis` on every reach and enables TCP `keepAlive` with
 *   `keepAliveInitialDelayMillis` strictly below `longLivedIdleMillis` on network reaches.
 * - On recoverable `READ ONLY` `Warm` leases, the O(1) opening prefix (`BEGIN`, `LOCK TABLE call_gate`, `prologue`) is
 *   bounded by `warmOpeningLivenessMillis`, destroying blackholed sockets in milliseconds while letting statements that
 *   pass the opening execute under the full clamped `Deadline`; pipelined writes (`form === "write"`, `transactFresh`)
 *   never trip `warmOpeningLivenessMillis` because `SELECT w__(...)` and `COMMIT` are already on the wire and cannot
 *   retry, so live slow writes run to completion under the full clamped `Deadline` instead of firing a false 500 ms
 *   `CommitUnknown`.
 * - Side-effect-free `READ ONLY` calls execute the exact closed two-state transition `Warm -> Fresh` at most once on a
 *   Round-1 pre-answer connection or opening-liveness failure; `Fresh` leases, post-answer drops, server errors,
 *   `25P04`, caller deadlines, and writes (`transact` with `form === "write"`) never transition.
 *
 * Oracle: closed protocol state-machine specification over deterministic `TestClock` runs.
 */
import {
	Deadline,
	principal,
	QueryDb,
	read,
	snapshot,
	verifyPlans,
	write
} from "@bjornpagen/grizzle-run"
import type {
	Encoded,
	Login,
	Param,
	Read,
	Role,
	Snapshot,
	Statement,
	Write,
	WriteError
} from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Array as Arr,
	Cause,
	Clock,
	Context,
	Deferred,
	Duration,
	Effect,
	Exit,
	Fiber,
	Option,
	Redacted,
	Scheduler,
	String as Str
} from "effect"
import { TestClock } from "effect/testing"
import { idlePolicyOf } from "#run/layers.ts"
import { failureOf, type StatementOutcome } from "#run/pg.ts"
import {
	clientConfigOf,
	connectTimeoutMillis,
	type Credential,
	keepAliveInitialDelayMillis,
	type Reach,
	type Routing
} from "#run/reach.ts"
import { cancelGraceCeilingMillis, readAnswers, warmOpeningLivenessMillis } from "#run/run.ts"
import type { Lease, LeaseOrigin, Session } from "#run/session.ts"

const makeStatement = (name: string, text: string): Statement => ({
	name,
	text,
	advice: "",
	params: ["text"],
	columns: [{ name: "v", type: "text" }]
})

const encodedOk = <A>(value: A): Encoded<A> => ({ tag: "Encoded", value })

const readerRole: Role<"qti", "reader", { readonly sub: string }, false> = {
	login: "qti",
	name: "reader",
	dbRole: "r_qti_reader",
	admission: { tag: "AllOpen", open: [] },
	readsAttestation: false,
	claims: () => encodedOk({ sub: "learner_1" }),
	json: (claims) => `{"sub":"${claims.sub}"}`
}

const makeLogin = (slaMillis: number): Login<"qti", { readonly reader: typeof readerRole }> => ({
	name: "qti",
	bindingFormatVersion: 1,
	fingerprint: "fp_qti",
	contractId: "a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1",
	connections: 48,
	loadConnections: 0,
	slaMillis,
	fence: {
		sqlstate: "GZ001",
		constraint: "grizzle__fence",
		diagnose: makeStatement("s_diagnose", "SELECT diagnose($1)")
	},
	domains: [],
	callGate: { utility: 'LOCK TABLE "__grizzle__qti".call_gate IN ACCESS SHARE MODE' },
	prologue: makeStatement("s_prologue", "SELECT prologue($1, $2, $3, $4, $5)"),
	cacheProbe: {
		read: makeStatement("s_probe_read", "SELECT n FROM probe"),
		bump: makeStatement("s_probe_bump", "SELECT bump()")
	},
	handshake: makeStatement("s_handshake", "SELECT handshake()"),
	lease: makeStatement("s_lease", "SELECT lease_binding($1, $2)"),
	verifier: {
		lockKey: "9",
		record: makeStatement("s_record", "SELECT record_verdict($1, $2, $3, $4)"),
		cases: []
	},
	roles: { reader: readerRole }
})

const itemRead: Read<{ readonly id: string }, ReadonlyArray<string>, "qti", "reader"> = {
	tag: "Read",
	name: "itemRead",
	logins: ["qti"],
	roles: ["reader"],
	patterns: [],
	gate: { tag: "Ungated" },
	prepared: {
		statement: makeStatement("s_item", "SELECT title FROM items WHERE id = $1"),
		encode: (i) => encodedOk([i.id])
	},
	cardinality: "Many",
	children: [],
	decode: (level) => Arr.map(level.rows, (r) => r[0] ?? "")
}

const nestedRead: Read<
	{ readonly id: string },
	ReadonlyArray<{ readonly id: string; readonly kids: ReadonlyArray<string> }>,
	"qti",
	"reader"
> = {
	tag: "Read",
	name: "nestedRead",
	logins: ["qti"],
	roles: ["reader"],
	patterns: [],
	gate: { tag: "Ungated" },
	prepared: {
		statement: makeStatement("s_parent", "SELECT id FROM parents WHERE id = $1"),
		encode: (i) => encodedOk([i.id])
	},
	cardinality: "Many",
	children: [
		{
			name: "kids",
			prepared: {
				statement: makeStatement("s_child", "SELECT ord, label FROM kids WHERE parent = ANY($1)"),
				encode: ({ parents }) =>
					encodedOk([
						`{${Arr.join(
							Arr.map(parents, (r) => r[0] ?? ""),
							","
						)}}`
					])
			},
			children: []
		}
	],
	decode: (level) =>
		Arr.map(level.rows, (row, idx) => {
			const nest = level.kids[0]
			const start = nest?.starts[idx] ?? 0
			const end = nest?.starts[idx + 1] ?? 0
			const slice = nest === undefined ? [] : nest.level.rows.slice(start, end)
			return { id: row[0] ?? "", kids: Arr.map(slice, (k) => k[0] ?? "") }
		})
}

const multiRootSnapshot: Snapshot<
	{ readonly id: string },
	{ readonly first: ReadonlyArray<string>; readonly second: ReadonlyArray<string> },
	"qti",
	"reader"
> = {
	tag: "Snapshot",
	name: "multiRootSnapshot",
	logins: ["qti"],
	roles: ["reader"],
	patterns: [],
	bodies: [
		{
			name: "first",
			prepared: {
				statement: makeStatement("s_root_first", "SELECT v FROM first WHERE id = $1"),
				encode: (i) => encodedOk([i.id])
			},
			cardinality: "Many",
			children: []
		},
		{
			name: "second",
			prepared: {
				statement: makeStatement("s_root_second", "SELECT v FROM second WHERE id = $1"),
				encode: (i) => encodedOk([i.id])
			},
			cardinality: "Many",
			children: []
		}
	],
	decode: (levels) => ({
		first: Arr.map(levels.get("first")?.rows ?? [], (r) => r[0] ?? ""),
		second: Arr.map(levels.get("second")?.rows ?? [], (r) => r[0] ?? "")
	})
}

type EmptyRefusals = { readonly none: { readonly id: string } }

const itemWrite: Write<
	{ readonly id: string },
	string,
	EmptyRefusals,
	"qti",
	"reader",
	readonly []
> = {
	tag: "Write",
	name: "itemWrite",
	logins: ["qti"],
	roles: ["reader"],
	patterns: [],
	calls: {
		reader: {
			statement: makeStatement("s_write", "SELECT w_item($1)"),
			encode: (i) => encodedOk([i.id])
		}
	},
	outcome: (rows) => rows[0]?.[0] ?? "",
	expected: [],
	footprint: { fixed: 2, perRow: [] },
	wakes: [],
	refusals: []
}

const knownFacts = {
	tag: "Known",
	value: { mode: "Off", recorded: "Off", lockShare: 64 }
} as const

const who = principal(readerRole, { sub: "learner_1" })

/** Captures the fiber's `Clock` and `Scheduler` so test sockets can delay deterministically on `TestClock`. */
const clockContext: Effect.Effect<Context.Context<never>> = Effect.gen(function* () {
	const clock = yield* Clock.Clock
	const scheduler = yield* Scheduler.Scheduler
	return Context.make(Clock.Clock, clock).pipe(Context.add(Scheduler.Scheduler, scheduler))
})

const delayOutcome = (
	ctx: Context.Context<never>,
	millis: number,
	outcome: StatementOutcome
): Promise<StatementOutcome> =>
	Effect.runPromiseWith(ctx)(Duration.millis(millis).pipe(Effect.sleep, Effect.as(outcome)))

const neverSettlingOutcome = (): Promise<StatementOutcome> => Effect.runPromise(Effect.never)

const okOutcome = (
	command: string,
	rows: ReadonlyArray<ReadonlyArray<string>>
): StatementOutcome => ({
	tag: "Answered",
	answer: { command, rows }
})

const defaultOutcome = (
	name: string,
	text: string,
	diagnoseReason: "Behind" | "Migrated"
): StatementOutcome => {
	switch (name) {
		case "s_prologue":
			return okOutcome("SELECT", [["ok"]])
		case "s_item":
			return okOutcome("SELECT", [["item-row"]])
		case "s_parent":
			return okOutcome("SELECT", [["p1"]])
		case "s_child":
			return okOutcome("SELECT", [["1", "k1"]])
		case "s_root_first":
			return okOutcome("SELECT", [["r1"]])
		case "s_root_second":
			return okOutcome("SELECT", [["r2"]])
		case "s_write":
			return okOutcome("SELECT", [["written"]])
		case "s_diagnose":
			return okOutcome("SELECT", [[diagnoseReason]])
		case "":
			return okOutcome(
				text === "COMMIT"
					? "COMMIT"
					: Str.startsWith("BEGIN")(text)
						? "BEGIN"
						: Str.startsWith("LOCK TABLE")(text)
							? "LOCK"
							: "SELECT",
				[]
			)
		default:
			return okOutcome("SELECT", [[""]])
	}
}

const serverErrorOutcome = (
	code: string,
	fatal: boolean,
	constraint: string
): StatementOutcome => ({
	tag: "Failed",
	failure: failureOf(
		Object.assign(new Error(`pg ${code}`), {
			code,
			severity: fatal ? "FATAL" : "ERROR",
			constraint,
			schema: "",
			dataType: "",
			detail: ""
		})
	)
})

const lostOutcome: StatementOutcome = {
	tag: "Failed",
	failure: { tag: "Lost", message: "Connection terminated unexpectedly" }
}

type ClampSituation =
	| "caller looser than login SLA clamps to SLA"
	| "caller tighter than login SLA preserves caller bound"
	| "caller equal to login SLA"

const clampSituations: ReadonlyArray<Reached<ClampSituation>> = [
	"caller looser than login SLA clamps to SLA",
	"caller tighter than login SLA preserves caller bound",
	"caller equal to login SLA"
]

const clampCallKinds = ["read", "readAnswers", "snapshot", "write"] as const

/**
 * Every served call clamps its effective `Deadline` to `min(callerDeadline, now + login.slaMillis)`:
 * `statement_timeout` sent to `prologue`, blocked-acquire waits, and post-deadline cancel grace never exceed the
 * login's SLA (and tighter caller deadlines stay intact).
 */
export const deadlineClampsEveryCallToLoginSlaAndPreservesTighterCallerDeadlines = property.explore(
	(source) => {
		const slaMillis = source.draw(int(100, 60_000))
		const mode = source.draw(element(["looser", "tighter", "equal"] as const))
		const callerMillis =
			mode === "equal"
				? slaMillis
				: mode === "looser"
					? slaMillis + source.draw(int(1, 120_000))
					: source.draw(int(20, slaMillis - 1))
		const callKind = source.draw(element(clampCallKinds))
		return { slaMillis, callerMillis, callKind }
	},
	{
		needs: {},
		situations: clampSituations,
		check:
			(_, c: Case<ClampSituation>) =>
			({ slaMillis, callerMillis, callKind }) =>
				Effect.gen(function* () {
					const expected = Math.min(callerMillis, slaMillis)
					c.note(
						callerMillis > slaMillis
							? "caller looser than login SLA clamps to SLA"
							: callerMillis < slaMillis
								? "caller tighter than login SLA preserves caller bound"
								: "caller equal to login SLA"
					)

					const clampedCheck = yield* Effect.gen(function* () {
						const { at } = yield* Deadline
						const now = yield* Clock.monotonicTimeNanos
						return Number((at - now) / 1_000_000n)
					}).pipe(
						Deadline.clamp(Duration.millis(slaMillis)),
						Deadline.within(Duration.millis(callerMillis))
					)
					assert.equal(clampedCheck, expected, "Deadline.clamp produces min(caller, bound)")

					const observedTimeouts: Array<number> = []
					const lease: Lease = {
						origin: "Fresh",
						connection: {
							statement: (name, text, values: ReadonlyArray<Param>) => {
								if (name === "s_prologue") {
									observedTimeouts.push(Number(values[1]))
								}
								return Promise.resolve(defaultOutcome(name, text, "Behind"))
							},
							utility: (text) => Promise.resolve(defaultOutcome("", text, "Behind")),
							copyIn: () => Effect.void,
							key: { tag: "Backend", key: { pid: 10, secret: 20 } }
						},
						release: () => Effect.void
					}
					const login = makeLogin(slaMillis)
					const session: Session = {
						login,
						transport: {
							mode: { tag: "Direct", cancel: () => Effect.void },
							acquire: Effect.succeed(lease),
							acquireFresh: Effect.succeed(lease),
							background: () => Effect.void,
							deploymentId: "d_clamp"
						},
						state: { scope: "Shared", facts: knownFacts }
					}

					const runCall = (): Effect.Effect<
						unknown,
						WriteError<EmptyRefusals>,
						QueryDb<"qti"> | Deadline
					> => {
						switch (callKind) {
							case "read":
								return read(itemRead, { id: "x" }, who)
							case "readAnswers":
								return readAnswers(
									session,
									who,
									"read",
									{ tag: "Ungated" },
									[],
									itemRead.prepared.statement,
									["x"],
									"Commit"
								)
							case "snapshot":
								return snapshot(multiRootSnapshot, { id: "x" }, who)
							case "write":
								return write(itemWrite, { id: "x" }, who)
						}
					}

					yield* runCall().pipe(
						Deadline.within(Duration.millis(callerMillis)),
						Effect.provideService(QueryDb.of("qti"), session)
					)
					assert.deepEqual(
						observedTimeouts,
						[expected],
						`${callKind}: prologue statement_timeout is min(${String(callerMillis)}, ${String(slaMillis)}) = ${String(expected)}`
					)

					const blockedAcquireEntered = yield* Deferred.make<void>()
					const blockedSession: Session = {
						...session,
						transport: {
							...session.transport,
							acquire: Deferred.succeed(blockedAcquireEntered, undefined).pipe(
								Effect.andThen(Effect.never)
							),
							acquireFresh: Effect.never
						}
					}
					const blockedFiber = yield* read(itemRead, { id: "x" }, who).pipe(
						Deadline.within(Duration.millis(callerMillis)),
						Effect.provideService(QueryDb.of("qti"), blockedSession),
						Effect.forkChild
					)
					yield* Deferred.await(blockedAcquireEntered)
					yield* TestClock.adjust(Duration.millis(expected - 1))
					yield* Effect.yieldNow
					assert.equal(
						blockedFiber.pollUnsafe(),
						undefined,
						`blocked acquire still waits before clamped ${String(expected)} ms`
					)
					yield* TestClock.adjust(Duration.millis(1))
					yield* Effect.yieldNow
					const blockedExit = blockedFiber.pollUnsafe()
					assert.ok(
						blockedExit !== undefined &&
							Exit.isFailure(blockedExit) &&
							blockedExit.cause.pipe(
								Cause.findErrorOption,
								Option.exists((e) => e._tag === "Unavailable" && e.phase === "deadline")
							),
						`blocked acquire expires with Unavailable(deadline) at clamped ${String(expected)} ms`
					)

					const silentStatementEntered = yield* Deferred.make<void>()
					const silentLease: Lease = {
						origin: "Fresh",
						connection: {
							statement: (name, text) => {
								if (name === "s_item") {
									Deferred.doneUnsafe(silentStatementEntered, Exit.void)
									return neverSettlingOutcome()
								}
								return Promise.resolve(defaultOutcome(name, text, "Behind"))
							},
							utility: (text) => Promise.resolve(defaultOutcome("", text, "Behind")),
							copyIn: () => Effect.void,
							key: { tag: "Backend", key: { pid: 11, secret: 22 } }
						},
						release: () => Effect.void
					}
					const silentSession: Session = {
						...session,
						transport: {
							...session.transport,
							acquire: Effect.succeed(silentLease),
							acquireFresh: Effect.succeed(silentLease)
						}
					}
					const expectedGrace = Math.min(slaMillis, cancelGraceCeilingMillis)
					const silentFiber = yield* read(itemRead, { id: "x" }, who).pipe(
						Deadline.within(Duration.millis(callerMillis)),
						Effect.provideService(QueryDb.of("qti"), silentSession),
						Effect.forkChild
					)
					yield* Deferred.await(silentStatementEntered)
					yield* TestClock.adjust(Duration.millis(expected))
					yield* Effect.yieldNow
					yield* TestClock.adjust(Duration.millis(expectedGrace - 1))
					yield* Effect.yieldNow
					assert.equal(
						silentFiber.pollUnsafe(),
						undefined,
						`silent read still waits during capped cancel grace (${String(expectedGrace)} ms)`
					)
					yield* TestClock.adjust(Duration.millis(1))
					yield* Effect.yieldNow
					const silentExit = silentFiber.pollUnsafe()
					assert.ok(
						silentExit !== undefined &&
							Exit.isFailure(silentExit) &&
							silentExit.cause.pipe(
								Cause.findErrorOption,
								Option.exists((e) => e._tag === "Unavailable" && e.phase === "deadline")
							),
						`silent read settles with Unavailable(deadline) within clamped deadline (${String(expected)} ms) + capped cancel grace (${String(expectedGrace)} ms)`
					)
				}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped),
		oracle: {
			kind: "specification",
			name: "effective Deadline === min(callerDeadline, now + login.slaMillis) and cancel grace <= min(slaMillis, cancelGraceCeilingMillis)"
		},
		kept: [],
		kills: [
			{
				file: "packages/run/src/deadline.ts",
				original: "Effect.provideService(self, Deadline, { at: at < ceiling ? at : ceiling })",
				replacement: "Effect.provideService(self, Deadline, { at })",
				why: "Ignoring the clamp ceiling lets callers inflate deadlines past login.slaMillis."
			},
			{
				file: "packages/run/src/run.ts",
				original: "\tDeadline.clamp(Duration.millis(login.slaMillis))",
				replacement: "\tDeadline.clamp(Duration.hours(24))",
				why: "Disabling withinLogin allows caller deadlines like 120_000 ms to set statement_timeout past login.slaMillis."
			},
			{
				file: "packages/run/src/run.ts",
				original: "const graceMillis = Math.min(session.login.slaMillis, cancelGraceCeilingMillis)",
				replacement: "const graceMillis = session.login.slaMillis",
				why: "Uncapped cancel grace doubles silent stalls on long-SLA logins."
			}
		]
	}
)

/**
 * `clientConfigOf` always sets a non-zero `connectionTimeoutMillis`, and on network reaches enables TCP `keepAlive`
 * with `keepAliveInitialDelayMillis` strictly below `longLivedIdleMillis`.
 */
export const clientConfigEnforcesNonZeroConnectTimeoutAndKeepAliveBelowIdleWindow =
	property.exhaust(
		finite((source) => ({
			reachKind: source.draw(element(["Socket", "Network"] as const)),
			routingKind: source.draw(element(["Direct", "Branch", "BranchReplica"] as const)),
			credentialKind: source.draw(element(["Peer", "Password"] as const))
		})),
		{
			needs: {},
			situations: [],
			check:
				() =>
				({ reachKind, routingKind, credentialKind }) =>
					Effect.sync(() => {
						const routing: Routing =
							routingKind === "Direct"
								? { tag: "Direct" }
								: routingKind === "Branch"
									? { tag: "Branch", branch: { tag: "BranchId", id: "b1" } }
									: { tag: "BranchReplica", branch: { tag: "BranchId", id: "b1" } }
						const reach: Reach =
							reachKind === "Socket"
								? { tag: "Socket", directory: "/var/run/postgresql", port: 5432, database: "db" }
								: {
										tag: "Network",
										host: "localhost",
										port: 5432,
										database: "db",
										servername: "localhost",
										ca: ["-----BEGIN CERTIFICATE-----\n-----END CERTIFICATE-----\n"],
										routing
									}
						const credential: Credential =
							credentialKind === "Peer"
								? { tag: "Peer" }
								: { tag: "Password", secret: () => Effect.succeed(Redacted.make("pw")) }
						const config = clientConfigOf(reach, credential, "l_qti_reader")
						assert.equal(
							config.connectionTimeoutMillis,
							connectTimeoutMillis,
							"connectionTimeoutMillis is set to connectTimeoutMillis"
						)
						assert.ok(
							typeof config.connectionTimeoutMillis === "number" &&
								config.connectionTimeoutMillis > 0,
							"connectionTimeoutMillis is strictly positive, never 0"
						)
						if (reachKind !== "Network") {
							return
						}
						const idlePolicy = idlePolicyOf({ tag: "LongLived" }, 48)
						assert.equal(idlePolicy.kind, "bounded", "LongLived uses bounded idle policy")
						const idleMillis = idlePolicy.kind === "bounded" ? idlePolicy.idleMillis : 0
						assert.equal(config.keepAlive, true, "Network config enables TCP keepAlive")
						assert.equal(
							config.keepAliveInitialDelayMillis,
							keepAliveInitialDelayMillis,
							"Network config sets keepAliveInitialDelayMillis"
						)
						assert.ok(
							typeof config.keepAliveInitialDelayMillis === "number" &&
								config.keepAliveInitialDelayMillis > 0 &&
								config.keepAliveInitialDelayMillis < idleMillis,
							`keepAliveInitialDelayMillis (${String(config.keepAliveInitialDelayMillis)}) is strictly below longLivedIdleMillis (${String(idleMillis)})`
						)
					}),
			oracle: {
				kind: "specification",
				name: "clientConfigOf sets connectionTimeoutMillis > 0 and Network keepAlive with delay < longLivedIdleMillis"
			},
			box: "Socket and Network reaches across routing and credential variants",
			kept: [],
			kills: [
				{
					file: "packages/run/src/reach.ts",
					original: "export const connectTimeoutMillis = 3_000",
					replacement: "export const connectTimeoutMillis = 0",
					why: "connectionTimeoutMillis = 0 disables startup timeout and lets stalled connects hang indefinitely."
				},
				{
					file: "packages/run/src/reach.ts",
					original: "\t\t\t\tkeepAlive: true,",
					replacement: "\t\t\t\tkeepAlive: false,",
					why: "Disabling TCP keepAlive leaves dead idle middlebox sockets undetected while parked."
				},
				{
					file: "packages/run/src/reach.ts",
					original: "export const keepAliveInitialDelayMillis = 5_000",
					replacement: "export const keepAliveInitialDelayMillis = 20_000",
					why: "Setting keepAlive delay above longLivedIdleMillis (15_000 ms) prevents probes from firing during idle retention."
				}
			]
		}
	)

type CallSurface = "read" | "readAnswers" | "snapshotMultiRoot" | "nestedRead" | "write"
type FaultPoint = "begin" | "gate" | "prologue" | "statementBeforeAnswer" | "afterPartialAnswer"
type FaultKind = "Stalled" | "Lost" | "Ended57P05" | "Ended25P04" | "Server42P01" | "ServerGZ001"

const callSurfaces: ReadonlyArray<CallSurface> & Readonly<{ 0: CallSurface }> = [
	"read",
	"readAnswers",
	"snapshotMultiRoot",
	"nestedRead",
	"write"
]
const leaseOrigins: ReadonlyArray<LeaseOrigin> & Readonly<{ 0: LeaseOrigin }> = ["Warm", "Fresh"]
const faultPoints: ReadonlyArray<FaultPoint> & Readonly<{ 0: FaultPoint }> = [
	"begin",
	"gate",
	"prologue",
	"statementBeforeAnswer",
	"afterPartialAnswer"
]
const faultKinds: ReadonlyArray<FaultKind> & Readonly<{ 0: FaultKind }> = [
	"Stalled",
	"Lost",
	"Ended57P05",
	"Ended25P04",
	"Server42P01",
	"ServerGZ001"
]
const freshOutcomes = ["Ok", "Lost"] as const

const isOpeningPoint = (point: FaultPoint): boolean =>
	point === "begin" || point === "gate" || point === "prologue"

const isReadOnlySurface = (surface: CallSurface): boolean => surface !== "write"

const matchesFaultPoint = (
	surface: CallSurface,
	point: FaultPoint,
	name: string,
	text: string
): boolean => {
	switch (point) {
		case "begin":
			return name === "" && Str.startsWith("BEGIN")(text)
		case "gate":
			return name === "" && Str.startsWith("LOCK TABLE")(text)
		case "prologue":
			return name === "s_prologue"
		case "statementBeforeAnswer":
			switch (surface) {
				case "read":
				case "readAnswers":
					return name === "s_item"
				case "snapshotMultiRoot":
					return name === "s_root_first"
				case "nestedRead":
					return name === "s_parent"
				case "write":
					return name === "s_write"
			}
		case "afterPartialAnswer":
			switch (surface) {
				case "read":
				case "readAnswers":
				case "write":
					return name === "" && text === "COMMIT"
				case "snapshotMultiRoot":
					return name === "s_root_second"
				case "nestedRead":
					return name === "s_child"
			}
	}
}

const faultOutcomeOf = (kind: FaultKind): Promise<StatementOutcome> => {
	switch (kind) {
		case "Stalled":
			return Effect.runPromise(Effect.never)
		case "Lost":
			return Promise.resolve(lostOutcome)
		case "Ended57P05":
			return Promise.resolve(serverErrorOutcome("57P05", true, ""))
		case "Ended25P04":
			return Promise.resolve(serverErrorOutcome("25P04", true, ""))
		case "Server42P01":
			return Promise.resolve(serverErrorOutcome("42P01", false, ""))
		case "ServerGZ001":
			return Promise.resolve(serverErrorOutcome("GZ001", false, "grizzle__fence"))
	}
}

interface ModelVerdict {
	readonly expectsFresh: boolean
	readonly warmLivenessFires: boolean
	readonly outcomeTag: "Success" | "Unavailable" | "CommitUnknown" | "EngineFault" | "Stale"
	readonly phase: string
}

/** Pure protocol-state oracle for one combination of surface, lease origin, fault point, fault kind, and fresh reply. */
const protocolOracle = (
	surface: CallSurface,
	initialOrigin: LeaseOrigin,
	point: FaultPoint,
	kind: FaultKind,
	freshOutcome: "Ok" | "Lost"
): ModelVerdict => {
	const warmOpeningStall =
		isReadOnlySurface(surface) &&
		initialOrigin === "Warm" &&
		isOpeningPoint(point) &&
		kind === "Stalled"
	const connectionFault = kind === "Lost" || kind === "Ended57P05" || warmOpeningStall
	const preAnswer = isOpeningPoint(point) || point === "statementBeforeAnswer"
	const expectsFresh =
		isReadOnlySurface(surface) && initialOrigin === "Warm" && preAnswer && connectionFault
	if (expectsFresh) {
		return freshOutcome === "Ok"
			? {
					expectsFresh: true,
					warmLivenessFires: warmOpeningStall,
					outcomeTag: "Success",
					phase: ""
				}
			: {
					expectsFresh: true,
					warmLivenessFires: warmOpeningStall,
					outcomeTag: "Unavailable",
					phase: "connection"
				}
	}
	switch (kind) {
		case "Stalled":
			return surface === "write"
				? {
						expectsFresh: false,
						warmLivenessFires: false,
						outcomeTag: "CommitUnknown",
						phase: "deadline"
					}
				: {
						expectsFresh: false,
						warmLivenessFires: false,
						outcomeTag: "Unavailable",
						phase: "deadline"
					}
		case "Lost":
			return surface === "write"
				? {
						expectsFresh: false,
						warmLivenessFires: false,
						outcomeTag: "CommitUnknown",
						phase: "connection"
					}
				: {
						expectsFresh: false,
						warmLivenessFires: false,
						outcomeTag: "Unavailable",
						phase: "connection"
					}
		case "Ended57P05":
			return surface === "write" && point === "afterPartialAnswer"
				? {
						expectsFresh: false,
						warmLivenessFires: false,
						outcomeTag: "CommitUnknown",
						phase: "connection"
					}
				: {
						expectsFresh: false,
						warmLivenessFires: false,
						outcomeTag: "Unavailable",
						phase: "connection"
					}
		case "Ended25P04":
			return surface === "write" && point === "afterPartialAnswer"
				? {
						expectsFresh: false,
						warmLivenessFires: false,
						outcomeTag: "CommitUnknown",
						phase: "deadline"
					}
				: {
						expectsFresh: false,
						warmLivenessFires: false,
						outcomeTag: "Unavailable",
						phase: "deadline"
					}
		case "Server42P01":
			return {
				expectsFresh: false,
				warmLivenessFires: false,
				outcomeTag: "EngineFault",
				phase: "42P01"
			}
		case "ServerGZ001":
			return {
				expectsFresh: false,
				warmLivenessFires: false,
				outcomeTag: "Stale",
				phase: "Migrated"
			}
	}
}

type ProtocolSituation =
	| "warm opening stall recovers on fresh read"
	| "warm pre-answer drop recovers on fresh read"
	| "warm recovery fails once when fresh also drops"
	| "warm post-answer drop never recovers"
	| "fresh connection drop never retries"
	| "warm server error never recovers"
	| "warm write never recovers"

const protocolSituations: ReadonlyArray<Reached<ProtocolSituation>> = [
	"warm opening stall recovers on fresh read",
	"warm pre-answer drop recovers on fresh read",
	"warm recovery fails once when fresh also drops",
	"warm post-answer drop never recovers",
	"fresh connection drop never retries",
	"warm server error never recovers",
	"warm write never recovers"
]

const matrixSlaMillis = 5_000

/**
 * Across every call surface, lease origin, protocol fault point, fault kind, and fresh outcome, `grizzle-run` obeys
 * the exact opening-liveness and closed 2-state `Warm -> Fresh` protocol contract with zero retry loops.
 */
export const warmLeaseLivenessAndOneShotWarmToFreshObeyTheProtocolStateMachine = property.exhaust(
	finite((source) => ({
		surface: source.draw(element(callSurfaces)),
		initialOrigin: source.draw(element(leaseOrigins)),
		point: source.draw(element(faultPoints)),
		kind: source.draw(element(faultKinds)),
		freshOutcome: source.draw(element(freshOutcomes))
	})),
	{
		needs: {},
		situations: protocolSituations,
		check:
			(_, c: Case<ProtocolSituation>) =>
			({ surface, initialOrigin, point, kind, freshOutcome }) =>
				Effect.gen(function* () {
					const expected = protocolOracle(surface, initialOrigin, point, kind, freshOutcome)
					let acquireCount = 0
					let acquireFreshCount = 0
					const releases: Array<{
						readonly which: "first" | "fresh" | "diag"
						readonly how: "clean" | "destroy"
					}> = []
					const diagnoseReason: "Behind" | "Migrated" =
						kind === "Server42P01" ? "Behind" : "Migrated"
					const faultEntered = yield* Deferred.make<void>()

					const makeLease = (which: "first" | "fresh" | "diag", origin: LeaseOrigin): Lease => {
						let deadSocketFault: Option.Option<FaultKind> = Option.none()
						const replyFor = (name: string, text: string): Promise<StatementOutcome> => {
							if (which === "first") {
								if (Option.isSome(deadSocketFault)) {
									return faultOutcomeOf(deadSocketFault.value)
								}
								if (matchesFaultPoint(surface, point, name, text)) {
									Deferred.doneUnsafe(faultEntered, Exit.void)
									if (kind === "Lost" || kind === "Ended57P05" || kind === "Ended25P04") {
										deadSocketFault = Option.some(kind)
									}
									return faultOutcomeOf(kind)
								}
							}
							if (which === "fresh" && freshOutcome === "Lost" && name === "s_prologue") {
								return Promise.resolve(lostOutcome)
							}
							return Promise.resolve(defaultOutcome(name, text, diagnoseReason))
						}
						return {
							origin,
							connection: {
								statement: (name, text) => replyFor(name, text),
								utility: (text) => replyFor("", text),
								copyIn: () => Effect.void,
								key: {
									tag: "Backend",
									key: { pid: which === "first" ? 1 : which === "fresh" ? 2 : 3, secret: 99 }
								}
							},
							release: (how) =>
								Effect.sync(() => {
									releases.push({ which, how })
								})
						}
					}

					const session: Session = {
						login: makeLogin(matrixSlaMillis),
						transport: {
							mode: { tag: "Direct", cancel: () => Effect.void },
							acquire: Effect.sync(() => {
								acquireCount += 1
								return acquireCount === 1
									? makeLease("first", initialOrigin)
									: makeLease("diag", "Fresh")
							}),
							acquireFresh: Effect.sync(() => {
								acquireFreshCount += 1
								return makeLease("fresh", "Fresh")
							}),
							background: () => Effect.void,
							deploymentId: "d_matrix"
						},
						state: { scope: "Shared", facts: knownFacts }
					}

					const runSurface = (): Effect.Effect<
						unknown,
						WriteError<EmptyRefusals>,
						QueryDb<"qti"> | Deadline
					> => {
						switch (surface) {
							case "read":
								return read(itemRead, { id: "x" }, who)
							case "readAnswers":
								return readAnswers(
									session,
									who,
									"read",
									{ tag: "Ungated" },
									[],
									itemRead.prepared.statement,
									["x"],
									"Commit"
								)
							case "snapshotMultiRoot":
								return snapshot(multiRootSnapshot, { id: "x" }, who)
							case "nestedRead":
								return read(nestedRead, { id: "x" }, who)
							case "write":
								return write(itemWrite, { id: "x" }, who)
						}
					}

					const startNanos = yield* Clock.monotonicTimeNanos
					const fiber = yield* runSurface().pipe(
						Deadline.within(Duration.millis(matrixSlaMillis)),
						Effect.provideService(QueryDb.of("qti"), session),
						Effect.exit,
						Effect.forkChild
					)
					if (kind === "Stalled") {
						yield* Deferred.await(faultEntered)
					}
					let steps = 0
					while (fiber.pollUnsafe() === undefined && steps < 200) {
						steps += 1
						yield* kind === "Stalled" ? TestClock.adjust(Duration.millis(100)) : Effect.yieldNow
					}
					const exit = yield* Fiber.join(fiber)
					const elapsedMillis = Number(
						((yield* Clock.monotonicTimeNanos) - startNanos) / 1_000_000n
					)

					assert.equal(
						acquireFreshCount,
						expected.expectsFresh ? 1 : 0,
						`${surface}/${initialOrigin}/${point}/${kind}/${freshOutcome}: acquireFresh count`
					)
					assert.ok(
						acquireFreshCount <= 1,
						"acquireFresh is called at most once (closed Warm -> Fresh, never Fresh -> Fresh)"
					)
					const firstRelease = Arr.findFirst(releases, (r) => r.which === "first")
					assert.ok(
						Option.isSome(firstRelease) && firstRelease.value.how === "destroy",
						"failed initial lease is always destroyed before recovery or surfacing error"
					)

					if (expected.warmLivenessFires) {
						assert.equal(
							elapsedMillis,
							warmOpeningLivenessMillis,
							`warm opening liveness fires at exactly ${String(warmOpeningLivenessMillis)} ms (not ${String(matrixSlaMillis)} ms)`
						)
					}

					if (expected.outcomeTag === "Success") {
						assert.ok(Exit.isSuccess(exit), "expected successful recovery on Fresh lease")
						const freshRelease = Arr.findFirst(releases, (r) => r.which === "fresh")
						assert.ok(
							Option.isSome(freshRelease) && freshRelease.value.how === "clean",
							"succeeded fresh lease is released clean"
						)
					} else {
						assert.ok(Exit.isFailure(exit), `expected failure ${expected.outcomeTag}`)
						if (Exit.isFailure(exit)) {
							const err = Cause.findErrorOption(exit.cause)
							assert.ok(Option.isSome(err), "failure is a typed error, never a defect")
							if (Option.isSome(err)) {
								assert.equal(err.value._tag, expected.outcomeTag, "typed error tag matches oracle")
								const actualPhase =
									err.value._tag === "Unavailable" || err.value._tag === "CommitUnknown"
										? err.value.phase
										: err.value._tag === "EngineFault"
											? err.value.sqlstate
											: err.value._tag === "Stale"
												? err.value.reason
												: ""
								assert.equal(actualPhase, expected.phase, "error phase/detail matches oracle")
							}
						}
					}

					if (expected.expectsFresh && freshOutcome === "Ok" && kind === "Stalled") {
						c.note("warm opening stall recovers on fresh read")
					}
					if (expected.expectsFresh && freshOutcome === "Ok" && kind !== "Stalled") {
						c.note("warm pre-answer drop recovers on fresh read")
					}
					if (expected.expectsFresh && freshOutcome === "Lost") {
						c.note("warm recovery fails once when fresh also drops")
					}
					if (
						isReadOnlySurface(surface) &&
						initialOrigin === "Warm" &&
						point === "afterPartialAnswer" &&
						(kind === "Lost" || kind === "Ended57P05")
					) {
						c.note("warm post-answer drop never recovers")
					}
					if (
						isReadOnlySurface(surface) &&
						initialOrigin === "Fresh" &&
						(kind === "Lost" || kind === "Ended57P05")
					) {
						c.note("fresh connection drop never retries")
					}
					if (
						isReadOnlySurface(surface) &&
						initialOrigin === "Warm" &&
						(kind === "Server42P01" || kind === "ServerGZ001")
					) {
						c.note("warm server error never recovers")
					}
					if (surface === "write" && initialOrigin === "Warm") {
						c.note("warm write never recovers")
					}
				}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped),
		oracle: {
			kind: "second-implementation",
			name: "closed Warm -> Fresh protocol-state oracle over all call surfaces, origins, fault points, and fault kinds"
		},
		box: "5 call surfaces x 2 lease origins x 5 protocol fault points x 6 fault kinds x 2 fresh outcomes",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original:
					"\t\t\tEffect.catchIf(\n\t\t\t\t(e): e is WarmRecoverable => e instanceof WarmRecoverable,\n\t\t\t\t() =>\n\t\t\t\t\tnotPast.pipe(\n\t\t\t\t\t\tEffect.andThen(leasedWith(session, session.transport.acquireFresh, runFresh))\n\t\t\t\t\t)\n\t\t\t)",
				replacement:
					'\t\t\tEffect.catchIf(\n\t\t\t\t(e): e is WarmRecoverable => e instanceof WarmRecoverable,\n\t\t\t\t(e) => Effect.fail(unavailable("connection", e.ran.tag))\n\t\t\t)',
				why: "Removing Warm -> Fresh recovery turns dead warm sockets into read 503s."
			},
			{
				file: "packages/run/src/run.ts",
				original: '\t\t\tlease.origin === "Warm" ? runWarm(lease) : runFresh(lease)',
				replacement: "\t\t\trunWarm(lease)",
				why: "Allowing an initially Fresh lease to enter runWarm permits Fresh -> Fresh retries."
			},
			{
				file: "packages/run/src/run.ts",
				original: 'withLeasedFacts(session, "Write", runWrite, runWrite)',
				replacement:
					'withLeasedFacts(session, "ReadOnly", (facts, lease) => runWrite(facts, lease).pipe(Effect.catchTag("NotAnswered", (e) => Effect.fail(new WarmRecoverable({ ran: e.ran })))), runWrite)',
				why: "Allowing write transactions to transition Warm -> Fresh risks double-committing non-idempotent writes."
			},
			{
				file: "packages/run/src/run.ts",
				original:
					'\t\tif (allowWarmRecovery === "Warm" && form !== "write" && lease.origin === "Warm") {\n\t\t\tconst opened = yield* awaitWarmOpening([opening.begin, opening.gate, prologued])',
				replacement:
					'\t\tif (allowWarmRecovery === "Warm" && form !== "write" && lease.origin === "Warm") {\n\t\t\tconst opened: WarmOpening = yield* Effect.succeed<WarmOpening>({ tag: "Live" })',
				why: "Removing the warm opening-frame liveness guard in transactAttempt lets blackholed READ ONLY warm sockets stall until full SLA."
			},
			{
				file: "packages/run/src/run.ts",
				original:
					'\t\t\t\t\tif (lease.origin === "Warm") {\n\t\t\t\t\t\tconst opened = yield* awaitWarmOpening([opening.begin, opening.gate, prologued])',
				replacement:
					'\t\t\t\t\tif (lease.origin === "Warm") {\n\t\t\t\t\t\tconst opened: WarmOpening = yield* Effect.succeed<WarmOpening>({ tag: "Live" })',
				why: "Removing the warm opening-frame liveness guard in readForest lets blackholed read sockets stall until full SLA."
			},
			{
				file: "packages/run/src/run.ts",
				original: "\t\t\t\t\t\t\tif (!anyRootAnswered) {",
				replacement: "\t\t\t\t\t\t\tif (true) {",
				why: "Skipping the pre-answer check would trigger Warm -> Fresh after partial root answers were already received."
			}
		]
	}
)

/**
 * Once a `Warm` lease's opening prefix answers within `warmOpeningLivenessMillis`, legitimate multi-second statements
 * run to completion under the full clamped `Deadline`; conversely, when the caller's own deadline is tighter than
 * `warmOpeningLivenessMillis`, a stalled opening reports `deadline` instead of triggering `Warm -> Fresh`.
 */
export const slowStatementsPastWarmOpeningLivenessSucceedAndTightCallerDeadlineWins =
	property.exhaust(
		finite((source) => ({
			call: source.draw(element(["read", "write"] as const)),
			statementMillis: source.draw(element([1_200, 2_500] as const))
		})),
		{
			needs: {},
			situations: [],
			check:
				() =>
				({ call, statementMillis }) =>
					Effect.gen(function* () {
						const ctx = yield* clockContext
						let acquireFreshCount = 0
						const releases: Array<"clean" | "destroy"> = []
						const slowLease: Lease = {
							origin: "Warm",
							connection: {
								statement: (name, text) =>
									name === "s_item" || name === "s_write"
										? delayOutcome(ctx, statementMillis, defaultOutcome(name, text, "Behind"))
										: delayOutcome(ctx, 5, defaultOutcome(name, text, "Behind")),
								utility: (text) => delayOutcome(ctx, 5, defaultOutcome("", text, "Behind")),
								copyIn: () => Effect.void,
								key: { tag: "Backend", key: { pid: 50, secret: 60 } }
							},
							release: (how) =>
								Effect.sync(() => {
									releases.push(how)
								})
						}
						const session: Session = {
							login: makeLogin(matrixSlaMillis),
							transport: {
								mode: { tag: "Direct", cancel: () => Effect.void },
								acquire: Effect.succeed(slowLease),
								acquireFresh: Effect.sync(() => {
									acquireFreshCount += 1
									return { ...slowLease, origin: "Fresh" as const }
								}),
								background: () => Effect.void,
								deploymentId: "d_slow"
							},
							state: { scope: "Shared", facts: knownFacts }
						}

						const callEffect: Effect.Effect<
							unknown,
							WriteError<EmptyRefusals>,
							QueryDb<"qti"> | Deadline
						> = call === "read"
							? read(itemRead, { id: "x" }, who)
							: write(itemWrite, { id: "x" }, who)
						const fiber = yield* callEffect.pipe(
							Deadline.within(Duration.millis(matrixSlaMillis)),
							Effect.provideService(QueryDb.of("qti"), session),
							Effect.forkChild
						)
						yield* TestClock.adjust(Duration.millis(10))
						yield* TestClock.adjust(Duration.millis(warmOpeningLivenessMillis))
						yield* TestClock.adjust(Duration.millis(statementMillis))
						const value = yield* Fiber.join(fiber)
						assert.deepEqual(
							value,
							call === "read" ? ["item-row"] : "written",
							`${call} lasting ${String(statementMillis)} ms (> warmOpeningLivenessMillis) succeeds after fast opening`
						)
						assert.equal(acquireFreshCount, 0, "live warm socket never triggers acquireFresh")
						assert.deepEqual(releases, ["clean"], "completed warm socket returns clean")

						const tightDeadlineMillis = Math.floor(warmOpeningLivenessMillis / 2)
						let tightFreshCount = 0
						let cancelCount = 0
						const stalledLease: Lease = {
							origin: "Warm",
							connection: {
								statement: () => neverSettlingOutcome(),
								utility: () => neverSettlingOutcome(),
								copyIn: () => Effect.void,
								key: { tag: "Backend", key: { pid: 51, secret: 61 } }
							},
							release: () => Effect.void
						}
						const tightSession: Session = {
							login: makeLogin(matrixSlaMillis),
							transport: {
								mode: {
									tag: "Direct",
									cancel: () =>
										Effect.sync(() => {
											cancelCount += 1
										})
								},
								acquire: Effect.succeed(stalledLease),
								acquireFresh: Effect.sync(() => {
									tightFreshCount += 1
									return { ...stalledLease, origin: "Fresh" as const }
								}),
								background: () => Effect.void,
								deploymentId: "d_tight"
							},
							state: { scope: "Shared", facts: knownFacts }
						}
						const tightFiber = yield* read(itemRead, { id: "x" }, who).pipe(
							Deadline.within(Duration.millis(tightDeadlineMillis)),
							Effect.provideService(QueryDb.of("qti"), tightSession),
							Effect.exit,
							Effect.forkChild
						)
						yield* TestClock.adjust(Duration.millis(tightDeadlineMillis))
						yield* TestClock.adjust(Duration.millis(cancelGraceCeilingMillis))
						const tightExit = yield* Fiber.join(tightFiber)
						assert.ok(Exit.isFailure(tightExit), "tight caller deadline fails")
						if (Exit.isFailure(tightExit)) {
							const err = Cause.findErrorOption(tightExit.cause)
							assert.ok(
								Option.isSome(err) &&
									err.value._tag === "Unavailable" &&
									err.value.phase === "deadline",
								"caller deadline tighter than warmOpeningLivenessMillis reports deadline"
							)
						}
						assert.equal(
							tightFreshCount,
							0,
							"expired tight caller deadline does not trigger Warm -> Fresh"
						)
						assert.equal(cancelCount, 1, "expired tight caller deadline sends CancelRequest")
					}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped),
			oracle: {
				kind: "specification",
				name: "opening-prefix liveness never aborts slow post-opening statements, and a tighter caller deadline takes precedence"
			},
			box: "read and write taking 1_200 or 2_500 ms after 5 ms opening, plus tight 250 ms caller deadline",
			kept: [],
			kills: []
		}
	)

/**
 * A live pipelined write on a `Warm` lease (`BEGIN`, `LOCK TABLE call_gate`, `prologue`, `SELECT w__(...)`, `COMMIT`
 * sent in one pipeline) NEVER fires a false `warmOpeningLivenessMillis` (500 ms) `CommitUnknown` when PG/pooler
 * execution takes longer than 500 ms within the caller's clamped `Deadline` (whether replies coalesce until the write
 * finishes or the opening prefix itself waits >500 ms), while a genuinely hung write still settles with
 * `CommitUnknown(deadline)` at the clamped deadline + cancel grace.
 */
export const pipelinedWarmWriteExceedingWarmOpeningLivenessSucceedsWithinCallerDeadline =
	property.exhaust(
		finite((source) => ({
			delivery: source.draw(element(["coalescedPipeline", "slowOpeningPrefix"] as const)),
			writeMillis: source.draw(element([600, 700, 1_500, 3_000] as const))
		})),
		{
			needs: {},
			situations: [],
			check:
				() =>
				({ delivery, writeMillis }) =>
					Effect.gen(function* () {
						const ctx = yield* clockContext
						const sentInOrder: Array<string> = []
						let acquireFreshCount = 0
						const releases: Array<"clean" | "destroy"> = []
						const replyDelay = (name: string, text: string): number =>
							delivery === "coalescedPipeline"
								? writeMillis
								: name === "s_write" || (name === "" && text === "COMMIT")
									? writeMillis + 50
									: writeMillis
						const warmWriteLease: Lease = {
							origin: "Warm",
							connection: {
								statement: (name, text) => {
									sentInOrder.push(name)
									return delayOutcome(
										ctx,
										replyDelay(name, text),
										defaultOutcome(name, text, "Behind")
									)
								},
								utility: (text) => {
									sentInOrder.push(text)
									return delayOutcome(ctx, replyDelay("", text), defaultOutcome("", text, "Behind"))
								},
								copyIn: () => Effect.void,
								key: { tag: "Backend", key: { pid: 70, secret: 80 } }
							},
							release: (how) =>
								Effect.sync(() => {
									releases.push(how)
								})
						}
						const session: Session = {
							login: makeLogin(matrixSlaMillis),
							transport: {
								mode: { tag: "Direct", cancel: () => Effect.void },
								acquire: Effect.succeed(warmWriteLease),
								acquireFresh: Effect.sync(() => {
									acquireFreshCount += 1
									return { ...warmWriteLease, origin: "Fresh" as const }
								}),
								background: () => Effect.void,
								deploymentId: "d_pipelined_write"
							},
							state: { scope: "Shared", facts: knownFacts }
						}

						const fiber = yield* write(itemWrite, { id: "x" }, who).pipe(
							Deadline.within(Duration.millis(matrixSlaMillis)),
							Effect.provideService(QueryDb.of("qti"), session),
							Effect.exit,
							Effect.forkChild
						)
						yield* Effect.yieldNow
						assert.equal(
							sentInOrder.length,
							5,
							"warm write sends BEGIN, call_gate, prologue, w__(), COMMIT in one pipeline"
						)
						yield* TestClock.adjust(Duration.millis(warmOpeningLivenessMillis))
						yield* Effect.yieldNow
						assert.equal(
							fiber.pollUnsafe(),
							undefined,
							`${delivery} (${String(writeMillis)} ms): warm write MUST NOT abort at ${String(warmOpeningLivenessMillis)} ms`
						)
						assert.deepEqual(
							releases,
							[],
							"live warm write socket MUST NOT be destroyed at warmOpeningLivenessMillis"
						)
						yield* TestClock.adjust(Duration.millis(writeMillis))
						yield* Effect.yieldNow
						const exit = yield* Fiber.join(fiber)
						assert.ok(
							Exit.isSuccess(exit),
							`${delivery} (${String(writeMillis)} ms): live warm pipelined write succeeds instead of false CommitUnknown (got ${String(exit)})`
						)
						if (Exit.isSuccess(exit)) {
							assert.equal(exit.value, "written", "write returns its committed outcome")
						}
						assert.equal(acquireFreshCount, 0, "live warm write never triggers acquireFresh")
						assert.deepEqual(releases, ["clean"], "completed warm write returns its lease clean")

						let hungFreshCount = 0
						let hungCancelCount = 0
						const hungReleases: Array<"clean" | "destroy"> = []
						const hungLease: Lease = {
							origin: "Warm",
							connection: {
								statement: () => neverSettlingOutcome(),
								utility: () => neverSettlingOutcome(),
								copyIn: () => Effect.void,
								key: { tag: "Backend", key: { pid: 71, secret: 81 } }
							},
							release: (how) =>
								Effect.sync(() => {
									hungReleases.push(how)
								})
						}
						const hungSession: Session = {
							login: makeLogin(matrixSlaMillis),
							transport: {
								mode: {
									tag: "Direct",
									cancel: () =>
										Effect.sync(() => {
											hungCancelCount += 1
										})
								},
								acquire: Effect.succeed(hungLease),
								acquireFresh: Effect.sync(() => {
									hungFreshCount += 1
									return { ...hungLease, origin: "Fresh" as const }
								}),
								background: () => Effect.void,
								deploymentId: "d_pipelined_write_hung"
							},
							state: { scope: "Shared", facts: knownFacts }
						}
						const hungFiber = yield* write(itemWrite, { id: "x" }, who).pipe(
							Deadline.within(Duration.millis(matrixSlaMillis)),
							Effect.provideService(QueryDb.of("qti"), hungSession),
							Effect.exit,
							Effect.forkChild
						)
						yield* Effect.yieldNow
						yield* TestClock.adjust(Duration.millis(warmOpeningLivenessMillis))
						yield* Effect.yieldNow
						assert.equal(
							hungFiber.pollUnsafe(),
							undefined,
							"hung warm write does not abort prematurely at 500 ms warmOpeningLivenessMillis"
						)
						yield* TestClock.adjust(Duration.millis(matrixSlaMillis - warmOpeningLivenessMillis))
						yield* Effect.yieldNow
						yield* TestClock.adjust(Duration.millis(cancelGraceCeilingMillis))
						yield* Effect.yieldNow
						const hungExit = yield* Fiber.join(hungFiber)
						assert.ok(Exit.isFailure(hungExit), "hung warm write fails after clamped deadline")
						if (Exit.isFailure(hungExit)) {
							const err = Cause.findErrorOption(hungExit.cause)
							assert.ok(
								Option.isSome(err) &&
									err.value._tag === "CommitUnknown" &&
									err.value.phase === "deadline",
								"hung warm write reports CommitUnknown(deadline) after full deadline + cancel grace"
							)
						}
						assert.equal(hungFreshCount, 0, "hung warm write never retries on acquireFresh")
						assert.equal(hungCancelCount, 1, "hung warm write sends CancelRequest at deadline")
						assert.deepEqual(hungReleases, ["destroy"], "hung warm write destroys its socket")
					}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()), Effect.scoped),
			oracle: {
				kind: "specification",
				name: "a live pipelined write on a Warm lease never triggers the 500 ms warmOpeningLivenessMillis guillotine and completes cleanly within its clamped Deadline"
			},
			box: "coalescedPipeline and slowOpeningPrefix warm pipelined writes taking 600, 700, 1_500, or 3_000 ms under a 5_000 ms deadline, plus genuinely hung warm write",
			kept: [],
			kills: [
				{
					file: "packages/run/src/run.ts",
					original:
						'\t\tif (allowWarmRecovery === "Warm" && form !== "write" && lease.origin === "Warm") {',
					replacement: '\t\tif (lease.origin === "Warm") {',
					why: "Running awaitWarmOpening on Warm writes kills live pipelined writes taking >500 ms and returns a false CommitUnknown."
				}
			]
		}
	)

/**
 * By-construction proof that the background plan verifier (`verify()`) runs every case in its own short transaction
 * bounded by `SET LOCAL lock_timeout` and `SET LOCAL idle_in_transaction_session_timeout`, releases every advisory,
 * `plan_verdict`, and table `AccessShareLock` between cases, stops immediately on `55P03` (`lock_not_available`) so
 * concurrent DDL migrations never stall behind a full pass, and stops cleanly when another verifier holds `lockKey`.
 */
export const backgroundVerifierCommitsPerCaseAndYieldsOnLockContention = property.exhaust(
	finite((source) => ({
		outcome: source.draw(
			element(["all-commit", "lock-busy-mid-pass", "advisory-lost", "skipped-case"] as const)
		)
	})),
	{
		box: "all 4 per-case verifier transaction outcomes (all-commit, lock-busy-mid-pass, advisory-lost, skipped-case)",
		needs: {},
		situations: [],
		kept: [],
		kills: [],
		oracle: {
			kind: "specification",
			name: "verify() opens one short BEGIN..COMMIT per case with lock_timeout and idle_in_transaction_session_timeout, yields immediately on 55P03, stops when advisory lock is busy, and continues past non-lock role skips"
		},
		check:
			() =>
			({ outcome }) =>
				Effect.gen(function* () {
					const statements: Array<string> = []
					const recorded: Array<string> = []
					const bgEffects: Array<Effect.Effect<void>> = []
					let leaseCount = 0

					const baseLogin = makeLogin(5_000)
					const verifyCases = Arr.map(["s_case_0", "s_case_1", "s_case_2"], (stmt) => ({
						statement: stmt,
						prepare: `PREPARE p_${stmt} AS SELECT 1`,
						explain: {
							Off: `EXPLAIN (COSTS OFF, FORMAT JSON) EXECUTE p_${stmt}`,
							On: `EXPLAIN (COSTS OFF, FORMAT JSON, PLAN_ADVICE) EXECUTE p_${stmt}`
						},
						deallocate: `DEALLOCATE p_${stmt}`,
						verdictOf: () => ({ tag: "Agrees" as const })
					}))
					const loginWithCases = {
						...baseLogin,
						verifier: {
							...baseLogin.verifier,
							cases: verifyCases
						}
					}

					const makeVerifyConnection = () => ({
						key: { tag: "Backend" as const, key: { pid: 1, secret: 1 } },
						utility: (sql: string) => {
							statements.push(sql)
							if (
								outcome === "lock-busy-mid-pass" &&
								Str.includes("EXPLAIN")(sql) &&
								Str.includes("p_s_case_1")(sql)
							) {
								return Promise.resolve(serverErrorOutcome("55P03", false, ""))
							}
							if (
								outcome === "skipped-case" &&
								Str.includes("EXPLAIN")(sql) &&
								Str.includes("p_s_case_0")(sql)
							) {
								return Promise.resolve(serverErrorOutcome("42501", false, ""))
							}
							if (Str.includes("EXPLAIN")(sql)) {
								return Promise.resolve(okOutcome("EXPLAIN", [['[{"Plan":{}}]']]))
							}
							return Promise.resolve(defaultOutcome("", sql, "Migrated"))
						},
						statement: (name: string, text: string, params: ReadonlyArray<Param>) => {
							statements.push(text)
							if (name === "s_handshake") {
								return Promise.resolve(
									okOutcome("SELECT", [
										[
											"Off",
											"Off",
											"190000",
											"force_generic_plan",
											"f",
											"f",
											"12",
											"8",
											"8",
											"",
											"64"
										]
									])
								)
							}
							if (name === "s_lease") {
								return Promise.resolve(okOutcome("SELECT", [["t"]]))
							}
							if (Str.includes("pg_try_advisory_xact_lock")(text)) {
								return Promise.resolve(
									okOutcome("SELECT", [[outcome === "advisory-lost" ? "f" : "t"]])
								)
							}
							if (name === "s_record") {
								const stmtName = params[1]
								if (typeof stmtName === "string") {
									recorded.push(stmtName)
								}
								return Promise.resolve(okOutcome("SELECT", [["t"]]))
							}
							if (name === "s_item") {
								return Promise.resolve(okOutcome("SELECT", [["item-row"]]))
							}
							return Promise.resolve(okOutcome("SELECT", [["ok"]]))
						},
						copyIn: () => Effect.void,
						end: () => Promise.resolve(),
						destroy: () => Promise.resolve()
					})

					const session: Session = {
						login: loginWithCases,
						state: { scope: "Shared", facts: { tag: "Unknown" } },
						transport: {
							deploymentId: "verify-tx-test",
							mode: { tag: "Pooled" },
							acquire: Effect.sync((): Lease => {
								leaseCount += 1
								return {
									origin: "Fresh",
									connection: makeVerifyConnection(),
									release: () => Effect.void
								}
							}),
							acquireFresh: Effect.sync((): Lease => {
								leaseCount += 1
								return {
									origin: "Fresh",
									connection: makeVerifyConnection(),
									release: () => Effect.void
								}
							}),
							background: (eff) =>
								Effect.sync(() => {
									bgEffects.push(eff)
								})
						}
					}

					const who = principal(readerRole, { sub: "learner_1" })
					yield* read(itemRead, { id: "a" }, who).pipe(
						Deadline.within(Duration.seconds(5)),
						Effect.provideService(QueryDb.of("qti"), session)
					)
					assert.equal(
						bgEffects.length,
						0,
						"cold handshake NEVER schedules background verify on request servers"
					)
					const verifyStart = statements.length
					yield* verifyPlans(loginWithCases).pipe(
						Deadline.within(Duration.seconds(5)),
						Effect.provideService(QueryDb.of("qti"), session)
					)
					const verifySql = statements.slice(verifyStart)
					const begins = Arr.filter(verifySql, (s) => Str.startsWith("BEGIN")(s)).length
					const commits = Arr.filter(verifySql, (s) => s === "COMMIT").length
					const rollbacks = Arr.filter(verifySql, (s) => s === "ROLLBACK").length
					const lockTimeouts = Arr.filter(verifySql, (s) =>
						Str.includes("SET LOCAL lock_timeout")(s)
					).length
					const idleTimeouts = Arr.filter(verifySql, (s) =>
						Str.includes("SET LOCAL idle_in_transaction_session_timeout")(s)
					).length

					assert.equal(
						leaseCount,
						2,
						"cold call reuses 1 lease; deferred verifier acquires 1 separate lease"
					)
					assert.equal(
						lockTimeouts,
						begins,
						"every per-case verifier transaction sets SET LOCAL lock_timeout"
					)
					assert.equal(
						idleTimeouts,
						begins,
						"every per-case verifier transaction sets SET LOCAL idle_in_transaction_session_timeout"
					)

					if (outcome === "all-commit") {
						assert.equal(begins, 3, "each of 3 verifier cases runs in its own transaction")
						assert.equal(commits, 3, "each of 3 verifier cases commits separately")
						assert.equal(rollbacks, 0, "0 rollbacks when uncontended")
						assert.deepEqual(recorded, ["s_case_0", "s_case_1", "s_case_2"])
					} else if (outcome === "lock-busy-mid-pass") {
						assert.equal(
							begins,
							2,
							"stops immediately after case 1 hits 55P03 (never touches case 2)"
						)
						assert.equal(commits, 1, "case 0 already committed before case 1 hit 55P03")
						assert.equal(rollbacks, 1, "case 1 rolls back cleanly on 55P03")
						assert.deepEqual(recorded, ["s_case_0"])
					} else if (outcome === "advisory-lost") {
						assert.equal(begins, 1, "stops immediately when another verifier holds lockKey")
						assert.equal(commits, 1, "closes the single probe tx cleanly")
						assert.deepEqual(recorded, [])
					} else {
						assert.equal(begins, 3, "non-lock role skip still proceeds through remaining cases")
						assert.equal(commits, 3, "all 3 per-case transactions commit")
						assert.deepEqual(recorded, ["s_case_1", "s_case_2"])
					}
				})
	}
)
