/**
 * What switch-connections.test.ts reads: the two colours of a deployment that flips before it migrates (QTI's, on ECS
 * Fargate), met at the v1 crossing, and the connections the database holds for them and the migrate meanwhile.
 */

import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { assert } from "@bjornpagen/testing/assert"
import { type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Exit, Fiber, Layer, Ref, Scope } from "effect"
import { Db } from "#adapter/public/db.ts"
import { roleNameOf } from "#adapter/served/served.ts"
import type { DirectTlsTransport } from "#adapter/types/layer.ts"
import { sessionSealName } from "#compiler/physical/ddl/session.ts"
import { adoptedReader } from "#test/pg/migrate/v1-adoption.fixtures.ts"
import { asRan, cutoverRepinned, tagOf } from "#test/pg/migrate/v1-failures.fixtures.ts"
import { decodersIn, servedSourcedLayer } from "#test/support/live-layer.ts"
import { clusterConnection } from "#test/support/pg.ts"
import { commandConnections, servedAt } from "#test/support/pg/cli/support.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { servedConfigOf } from "#test/support/worlds.ts"

/**
 * A case: the old colour's sessions, each sealed by the former layout's image as an old task's pool seals its own; and
 * the new colour's instances, each a kept pool (types/layer.ts KeptPool) its tasks call at once, `width` calls each.
 */
export interface SwitchCase {
	readonly old: number
	readonly instances: number
	readonly width: number
}

export const switchCases: Gen<SwitchCase> = (s) => ({
	old: s.draw(int(1, 3)),
	instances: s.draw(int(1, 2)),
	width: s.draw(int(1, 3))
})

export type SwitchFeature =
	| "the crossing refused while the old colour runs"
	| "the new colour refused Behind before the crossing"
	| "the new colour served after the crossing"

/** `transport` counting the sockets it holds open at once, and the most it held, into `held`. */
const heldTransport = (
	transport: DirectTlsTransport,
	held: { live: number; most: number; opened: number }
): DirectTlsTransport => ({
	...transport,
	open: () => {
		const socket = transport.open()
		held.live += 1
		held.opened += 1
		held.most = Math.max(held.most, held.live)
		socket.once("close", () => {
			held.live -= 1
		})
		return socket
	}
})

/**
 * Runs `c`: the cutover's installation, holding items, repinned (v1-failures.fixtures.ts cutoverRepinned); the old
 * colour's sessions open and sealed by the former layout; the new colour's instances built, each a layer of the
 * repinned login with a kept pool of `instances` over a transport counting the sockets it holds; an observer reading,
 * at every look, the backends the database holds outside the harness's own (the observer's and the substrate's).
 *
 * The flip, then the migrate: the new colour's calls before the crossing, refused StaleSnapshot Behind; the crossing's
 * run, refused OldColourSessions (55Z06) naming the old colour's backends while they run; the old colour drained, its
 * sessions closed; the crossing's run again, which applies; then the new colour's calls, answered.
 *
 * Oracle: specification (the deployment's arithmetic): the database never holds more backends of the deployment than
 * the old colour's sessions, the new colour's pools' sessions (each at most its width, never past its share) and
 * migrate's own (commandConnections: its session and its cancel request's), the ceiling the deployment sizes
 * max_connections less the reserve by; the new colour opens no session past its calls' width; the crossing never
 * applies while a session of the old colour runs; and every new colour call after it is answered.
 */
export const runSwitch = (c: SwitchCase, note: (f: SwitchFeature) => void) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const { crossed, rooted, runOn, after } = yield* cutoverRepinned("rows in every level")
		const login = adoptedReader(crossed)
		const file = yield* servedAt(`${after}/migrations/${crossed}`, login)
		const credentials = yield* substrate.login(roleNameOf(file, file.file.key, { kind: "stems" }))
		const scope = yield* Effect.scope
		const decoderOf = yield* decodersIn(substrate, scope)

		const observer = yield* substrate.session({ ...ownerSession(), label: "observer" })
		const observerPid = yield* observer.values("SELECT pg_catalog.pg_backend_pid()", [])
		const adminPid = yield* substrate.admin.queryValues("SELECT pg_catalog.pg_backend_pid()", [])
		const harness = Arr.map([observerPid, adminPid], (rows) =>
			Number(defined(defined(rows[0], "a pid row")[0], "its pid"))
		)
		/** The deployment's backends in the case's database now: every one but the harness's. */
		const look = Effect.map(
			observer.values(
				"SELECT pg_catalog.count(*)::int4 FROM pg_catalog.pg_stat_activity AS a WHERE a.datname = pg_catalog.current_database() AND a.backend_type = 'client backend' AND NOT (a.pid = ANY ($1::int4[]))",
				[harness]
			),
			(rows) => Number(defined(defined(rows[0], "the count's row")[0], "the count"))
		)
		const most = yield* Ref.make(0)
		const looking = yield* Ref.make(true)
		const watcher = yield* Effect.gen(function* () {
			while (yield* Ref.get(looking)) {
				const count = yield* look
				yield* Ref.update(most, (m) => Math.max(m, count))
			}
		}).pipe(Effect.forkChild)

		const oldScope = yield* Scope.make()
		const sealed = rooted(sessionSealName)
		for (let i = 0; i < c.old; i += 1) {
			const session = yield* Scope.provide(
				substrate.session({ ...ownerSession(), label: `old colour ${i}` }),
				oldScope
			)
			yield* session.values(`SELECT ${sealed}() IS NOT NULL`, [])
		}

		const connection = clusterConnection(
			substrate.cluster,
			substrate.database,
			credentials.password
		)
		const instances = yield* Effect.forEach(
			Array.from({ length: c.instances }, (_, i) => i),
			() =>
				Effect.gen(function* () {
					const held = { live: 0, most: 0, opened: 0 }
					const context = yield* Layer.build(
						servedSourcedLayer(decoderOf, {
							...servedConfigOf(
								{ ...connection, transport: heldTransport(connection.transport, held) },
								file
							),
							pool: { kind: "kept", instances: c.instances }
						})
					)
					return { held, context }
				})
		)
		/** Each instance's `width` calls at once, each a Db.open and a read of an item's weight. */
		const calls = Effect.all(
			Arr.map(instances, (o) =>
				Effect.all(
					Array.from({ length: c.width }, () =>
						Effect.result(
							Db.open(file.roles.reader, {}).pipe(
								Effect.flatMap((db) => db.workload.item.once({ params: {}, facts: {} })),
								Effect.scoped,
								Effect.provideContext(o.context)
							)
						)
					),
					{ concurrency: "unbounded" }
				)
			),
			{ concurrency: "unbounded" }
		)

		const earlyCalls = yield* calls
		const early = Arr.flatten(earlyCalls)
		assert.ok(
			Arr.every(
				early,
				(r) =>
					r._tag === "Failure" &&
					r.failure._tag === "StaleSnapshot" &&
					r.failure.reason._tag === "Behind"
			),
			"every call of the new colour before the crossing is refused StaleSnapshot Behind"
		)
		note("the new colour refused Behind before the crossing")

		const refused = yield* asRan(runOn((m) => m))
		assert.equal(
			tagOf(refused),
			"OldColourSessions",
			"the crossing is refused while the old colour runs"
		)
		note("the crossing refused while the old colour runs")
		yield* Scope.close(oldScope, Exit.void)
		const applied = yield* asRan(runOn((m) => m))
		assert.equal(tagOf(applied), "applied", "once the old colour drained, the crossing applies")

		const servedCalls = yield* calls
		const served = Arr.flatten(servedCalls)
		assert.ok(
			Arr.every(served, (r) => r._tag === "Success"),
			"every call of the new colour after the crossing is answered"
		)
		note("the new colour served after the crossing")

		yield* Ref.set(looking, false)
		yield* Fiber.join(watcher)
		const seen = yield* Ref.get(most)
		const ceiling = c.old + c.instances * c.width + commandConnections
		assert.ok(
			seen <= ceiling,
			`the deployment held ${seen} backends at once, past old ${c.old} + new ${c.instances} x ${c.width} + migrate ${commandConnections}`
		)
		for (const o of instances) {
			assert.ok(
				o.held.most <= c.width,
				`an instance held ${o.held.most} sessions for ${c.width} calls at once`
			)
		}
	}).pipe(Effect.scoped)
