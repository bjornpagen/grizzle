/**
 * A login's declared connection limit (login(...)'s `connections`, core/connections.ts ConnectionLimit) is what PostgreSQL
 * holds and enforces, and a pool waits past it: a startup the limit refuses is asked again, never a call's failure.
 *
 * A case installs a schema whose login `desk` declares `first` sessions, through its generated migration, then migrates
 * to the same schema declaring `later` sessions (deploy/diff/diff.ts roleKept), each migrate ending in its drift check,
 * which reads every login's limit (adapter/admission/roles.ts attributeDifferences). After each version pg_roles holds
 * the login's rolconnlimit at the count that version declares. Then `later` sessions of `desk` are opened and held, and
 * `later` grizzle pools of the login, one session each, so together filling its limit, each ask for one at once:
 * PostgreSQL refuses each startup, 53300 too_many_connections raised in InitializeSessionUserId, and no lease fails: its
 * pool asks again after a wait (wire/pool.ts Cooling). Once the outside sessions end together, every pool connects,
 * the pools' startups racing each other and the outside backends' exits, which PostgreSQL counts until they have
 * exited (each starting backend counts itself first), and every lease's session answers. Beside them, while the limit
 * is full, a lease interrupted as it cools gives its permit back, and a pool ended as its lease cools refuses the lease
 * LayerReleased.
 *
 * Oracle: PostgreSQL's catalog (pg_roles.rolconnlimit), its refusal of each startup past the limit
 * (src/backend/utils/init/miscinit.c InitializeSessionUserId) seen as a second startup through each pool's tap, and
 * each lease's answer.
 *
 * Box, exhausted: every pair of a first and a later limit of one to three sessions. Features: the limit kept, raised
 * and lowered by the later version.
 */

import { assert, defined, nonEmpty } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Array as Arr,
	Cause,
	Effect,
	Exit,
	Fiber,
	Formatter,
	Option,
	Scope,
	String as Str
} from "effect"
import { roleNameOf } from "#adapter/served/served.ts"
import type { InstallationKey } from "#compiler/core/identity.ts"
import { int4 } from "#compiler/public/fields.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { leaseOf } from "#test/support/deadline.ts"
import { Id } from "#test/support/ids.ts"
import { noPlaceholders, type Version } from "#test/support/install-migrate.ts"
import { migrated } from "#test/support/installed.ts"
import { parsedKey } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { defaultPool, poolFor, rowsOn, until } from "#test/support/pg/adapter/support.ts"
import { sealText } from "#test/support/session-seal.ts"
import { roleSession, Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { makeTap, type Tap, type WireWindow } from "#test/support/wire-tap.ts"

const Note = relation("Note", { id: Id, n: int4 }, ["id"])

/** The login's limit at the first version and at the later one. */
interface Limits {
	readonly first: number
	readonly later: number
}

type LimitFeature = "limit kept" | "limit raised" | "limit lowered"

/** Every pair of limits of one to three sessions. */
const box: Gen<Limits> = (s) =>
	s.draw(
		element<Limits>(
			nonEmpty(
				Arr.flatMap([1, 2, 3], (first) => Arr.map([1, 2, 3], (later) => ({ first, later }))),
				"the pairs of limits"
			)
		)
	)

/** The version under `name` whose login `desk`, of the role `scribe`, admits `connections` sessions. */
const versionOf = (name: string, connections: number) => {
	const base = schema(name, [Note], [])
	const scribe = role(base, "scribe", { Note }, { writes: {}, contexts: [], scope: {} })
	return {
		base,
		desk: login(base, "desk", [scribe], { connections, sla: { millis: 600_000 }, workload: [] })
	}
}

/** Whether `window`'s server refused its startup for the role's connection limit: 53300 raised in InitializeSessionUserId. */
const roleFull = (window: WireWindow): boolean =>
	Arr.some(
		window.backend,
		(m) =>
			m.type === "E" && m.sqlstate === "53300" && Str.includes("InitializeSessionUserId")(m.said)
	)

/**
 * Waits until `tap`'s first two sessions were each refused for the role's connection limit, so the pool asked again
 * after a refusal and was refused again, its ask cooling or asking anew; or fails at once with the lease's exit, should
 * the lease end first: a lease that fails at the refusal, or connects with none, never leaves the wait hanging.
 */
const refusedTwice = <A, E>(tap: Tap, lease: Fiber.Fiber<A, E>) =>
	Effect.raceFirst(
		tap
			.until((sessions) => sessions.length >= 2 && Arr.every(sessions.slice(0, 2), roleFull))
			.pipe(Effect.as(Option.none<Exit.Exit<A, E>>())),
		Fiber.await(lease).pipe(Effect.asSome)
	).pipe(
		Effect.flatMap(
			Option.match({
				onNone: () => Effect.void,
				onSome: (exit) =>
					Effect.sync(() =>
						assert.fail(
							`the lease ended before its second startup was refused for the role's limit: ${Formatter.format(exit)}`
						)
					)
			})
		)
	)

const limitCase = (limits: Limits, c: Case<LimitFeature>) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const declared = [limits.first, limits.later] as const
		const desks: Array<ReturnType<typeof versionOf>["desk"]> = []
		const keys: Array<InstallationKey> = []
		const at =
			(connections: number) =>
			(name: string): Version => {
				keys.push(parsedKey(name))
				const v = versionOf(name, connections)
				desks.push(v.desk)
				return { schema: v.base, logins: [v.desk] }
			}
		const m = yield* migrated({
			label: "connlimit",
			schemaName: { kind: "unique" },
			first: at(limits.first),
			later: [at(limits.later)],
			apply: noPlaceholders,
			declared: () => noDeclarations,
			observe: Option.some((version, owner) =>
				Effect.gen(function* () {
					const desk = defined(desks[version], "the version's login")
					const [held] = yield* owner.values(
						"SELECT rolconnlimit FROM pg_catalog.pg_roles WHERE rolname = $1::text",
						[roleNameOf(desk, defined(keys[0], "the installation's key"), { kind: "stems" })]
					)
					assert.equal(
						Number(defined(held, "the login's role")[0]),
						defined(declared[version], "the version's limit"),
						`pg_roles holds the limit version ${version} declares`
					)
				})
			)
		})
		const desk = defined(desks[1], "the later version's login")
		const credentials = yield* substrate.login(roleNameOf(desk, m.key, { kind: "stems" }))
		const scope = yield* Effect.scope
		/** Outside sessions of the login holding every session its later limit admits, each closed on its own. */
		const held = yield* Effect.forEach(
			Array.from({ length: limits.later }, (_, at) => at + 1),
			(i) =>
				Effect.gen(function* () {
					const own = yield* Scope.fork(scope)
					yield* Scope.provide(
						substrate.session({ ...roleSession(credentials), label: `desk ${i}` }),
						own
					)
					return own
				})
		)
		/** As many pools of one session as the limit admits, each over a tap that counts its sessions' startups. */
		const pools = yield* Effect.forEach(held, () =>
			Effect.gen(function* () {
				const tap = makeTap(substrate.cluster)
				const pool = yield* poolFor(credentials, {
					...defaultPool,
					seal: sealText(m.installation.names.schema),
					transport: { kind: "given", transport: tap.transport },
					pool: { kind: "kept", max: 1 }
				})
				return { tap, pool }
			})
		)
		const leases = yield* Effect.forEach(pools, ({ pool }) =>
			Effect.forkScoped(
				leaseOf(pool).pipe(
					Effect.flatMap((session) => rowsOn(session, "SELECT 'leased'::text", [])),
					Effect.scoped
				)
			)
		)
		yield* Effect.forEach(Arr.zip(pools, leases), ([{ tap }, lease]) => refusedTwice(tap, lease), {
			concurrency: "unbounded"
		})
		assert.ok(
			Arr.every(leases, (lease) => lease.pollUnsafe() === undefined),
			"a lease whose startups the login's full limit refused waits; it never fails"
		)
		/**
		 * Two pools more while the limit is still full: one whose lease is interrupted as it cools, its permit back
		 * (every permit free again, none held by a lease gone); one whose scope closes as its lease cools, the lease
		 * refused LayerReleased at once.
		 */
		const pooledAside = (own: Scope.Scope) =>
			Effect.gen(function* () {
				const tap = makeTap(substrate.cluster)
				const pool = yield* Scope.provide(
					poolFor(credentials, {
						...defaultPool,
						seal: sealText(m.installation.names.schema),
						transport: { kind: "given", transport: tap.transport },
						pool: { kind: "kept", max: 1 }
					}),
					own
				)
				const lease = yield* Effect.forkScoped(leaseOf(pool).pipe(Effect.scoped))
				yield* refusedTwice(tap, lease)
				return { pool, lease }
			})
		const interrupted = yield* pooledAside(scope)
		yield* Fiber.interrupt(interrupted.lease)
		const interruption = yield* Fiber.await(interrupted.lease)
		assert.ok(
			Exit.isFailure(interruption) && Cause.hasInterruptsOnly(interruption.cause),
			`the cooling lease ended by its interruption alone: ${Formatter.format(interruption)}`
		)
		yield* until(interrupted.pool.state.pipe(Effect.map((state) => state.attempting === 0)))
		const settled = yield* interrupted.pool.state
		assert.deepEqual(
			settled,
			{ free: 1, attempting: 0, leased: 0, waiting: 0 },
			"a lease interrupted as it cooled gave its permit back"
		)
		const endsScope = yield* Scope.fork(scope)
		const ending = yield* pooledAside(endsScope)
		yield* Scope.close(endsScope, Exit.void)
		const released = yield* Fiber.await(ending.lease)
		assert.ok(
			Exit.isFailure(released) &&
				released.cause.pipe(
					Cause.findErrorOption,
					Option.exists((e) => e._tag === "LayerReleased")
				),
			`a lease whose pool ended as it cooled is refused LayerReleased: ${Formatter.format(released)}`
		)
		yield* Effect.forEach(held, (own) => Scope.close(own, Exit.void))
		const answers = yield* Effect.forEach(leases, Fiber.join)
		assert.deepEqual(
			answers,
			Arr.map(answers, () => [["leased"]]),
			"once the outside sessions end, every pool, the pools together filling the limit, connects at once and its session answers"
		)
		c.note(
			limits.later === limits.first
				? "limit kept"
				: limits.later > limits.first
					? "limit raised"
					: "limit lowered"
		)
	})

/** A login's declared connection limit is installed and migrated, and pools past it wait and connect once a session frees. */
export const aLoginsDeclaredConnectionLimitIsInstalledAndMigratedAndPoolsPastItWaitForASessionAndConnectOnceOneFrees =
	property.exhaust(finite(box), {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: ["limit kept", "limit raised", "limit lowered"] satisfies ReadonlyArray<
			Reached<LimitFeature>
		>,
		check:
			({ substrate }, c: Case<LimitFeature>) =>
			(limits) =>
				limitCase(limits, c).pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "pg_roles.rolconnlimit after each migration, PostgreSQL's refusal of each startup past a role's limit (miscinit.c InitializeSessionUserId), and each lease's answer"
		},
		box: "every pair of a first and a later limit of one to three sessions",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/print.ts",
				original: `\t\t\treturn \`LOGIN NOINHERIT CONNECTION LIMIT \${connectionLimitValue(attributes.connections)}\``,
				replacement: '\t\t\treturn "LOGIN NOINHERIT"',
				why: "A login is created unbounded: pg_roles holds -1 where the first version declares its count, and the session past the count is admitted."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: '\t\t\t\t\taction: { kind: "connectionLimit", connections: now.connections }',
				replacement:
					'\t\t\t\t\taction: { kind: "connectionLimit", connections: was.create.attributes.connections }',
				why: "A kept login's changed limit is set to the count it held: pg_roles holds the first version's count after the later one's migration."
			},
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: '\t\t? { _tag: "roleFull", refusal }\n',
				replacement: '\t\t? { _tag: "refused", failure: Effect.fail(refusal) }\n',
				why: "A startup the login's full limit refused fails its lease, as it did before: the lease past the limit fails at once, and pools exactly filling the limit fail where their startups race the outside backends' exits."
			},
			{
				file: "packages/grizzle/src/adapter/wire/failure.ts",
				original: "\t\troutine: saidOf(error.routine),",
				replacement: "\t\troutine: unsaid,",
				why: "The wire drops the routine the server raised its refusal in, so the startup past the login's limit reads as the server's every slot taken and fails its lease."
			}
		]
	})
