/**
 * A Worker's pooler on stock PostgreSQL 19: login `l_door_a`'s module (door.endpoints.ts doorWorker) over the door's
 * installation (door.install.sql), mounted as a Worker by `mount` itself over each pooler a Worker's host states
 * (mount.ts WorkerPooler), and called once on a cold isolate, by a Clerk session, at its one HTTP endpoint.
 *
 * What it holds: the pooler the host states is the one the runtime's session is made for. Over `Hyperdrive` the cold
 * isolate proves the binding caches nothing before its call (the cache probe: read, bump, read), so the installation's
 * probe counter moved; over `Pooled`, a pooler with no cache, no probe runs: the counter stands where it stood, and
 * the cold call cost no statement and no row lock beyond its handshake, its lease and itself.
 *
 * Oracle: PostgreSQL's own row, the installation's probe counter (`cache_probe.n`), read by a superuser after the
 * call was answered.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember } from "@bjornpagen/testing/resources"
import { Effect } from "effect"
import { mountCaller } from "#edge-test/edge.fixtures.ts"
import { doorWorker } from "#edge-test/pg/door.endpoints.ts"
import { installed, superuserClient } from "#edge-test/pg/door.fixtures.ts"
import { mount, type WorkerPooler } from "#edge/mount.ts"

/** The member as a Worker's pooler would reach it for login `l_door_a`: its connection string, over its socket. */
const connectionOf = (member: PgMember, database: string): string =>
	`postgresql://l_door_a:door_a@localhost/${encodeURIComponent(database)}?host=${encodeURIComponent(member.socket)}&port=${member.port}`

/** Each pooler a Worker's host states, reaching `connection`. */
const poolerOf = (tag: WorkerPooler<unknown>["tag"], connection: string): WorkerPooler<unknown> => {
	switch (tag) {
		case "Hyperdrive":
			return {
				tag,
				binding: () => ({ connectionString: connection }),
				deployToken: () => "deploy-token-of-the-test"
			}
		case "Pooled":
			return { tag, connectionString: () => connection }
	}
}

/** The installation's probe counter, as PostgreSQL holds it. */
const probeCount = (member: PgMember, database: string): Effect.Effect<string> =>
	Effect.acquireUseRelease(
		Effect.promise(() => superuserClient(member, database)),
		(client) =>
			Effect.promise(() =>
				client.query<{ readonly n: string }>(
					'SELECT n::text AS n FROM "__grizzle_door".cache_probe'
				)
			),
		(client) => Effect.promise(() => client.end())
	).pipe(Effect.map((result) => result.rows[0]?.n ?? ""))

/**
 * A cold isolate's first call through a mounted Worker runs the cache probe exactly when its host's pooler is
 * Hyperdrive: over a pooler that caches nothing, the probe counter does not move.
 */
export const aWorkersColdCallProbesTheCacheOnlyOverHyperdrive = property.exhaust(
	finite((source) => source.draw(element(["Hyperdrive", "Pooled"] as const))),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			(tag) =>
				Effect.gen(function* () {
					const clone = yield* db
					const { clerk, env, get } = yield* mountCaller
					const worker = mount({
						modules: [doorWorker],
						clerk,
						mcp: { tag: "Unserved" },
						kind: "workers",
						host: {
							pooler: poolerOf(tag, connectionOf(clone.member, clone.name)),
							deployment: () => "d_pooler"
						}
					})
					const background: Array<Promise<unknown>> = []
					const response = yield* Effect.promise(() =>
						worker.fetch(get("/who"), env, {
							waitUntil: (promise) => background.push(promise)
						})
					)
					const text = yield* Effect.promise(() => response.text())
					yield* Effect.forEach(background, (settling) => Effect.promise(() => settling), {
						concurrency: "unbounded",
						discard: true
					})
					assert.equal(response.status, 200, `the Worker answered its endpoint: ${text}`)
					const probes = yield* probeCount(clone.member, clone.name)
					assert.equal(
						probes !== "0",
						tag === "Hyperdrive",
						`whether the cold isolate's call ran the cache probe over ${tag}: the counter reads ${probes}`
					)
				}),
		show: (tag) => tag,
		oracle: {
			kind: "specification",
			name: "PostgreSQL's own row: the installation's cache probe counter after the call"
		},
		box: "each pooler a Worker's host states",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/mount.ts",
				original: "pooler: pooler.tag,",
				replacement: 'pooler: "Hyperdrive" as const,',
				why: "Every Worker's session is made for Hyperdrive, as it was until 26 Dec 2026: a Worker over a pooler that caches nothing runs the cache probe on each cold isolate, an extra pipeline and a row lock on the installation's one probe row."
			}
		]
	}
)
