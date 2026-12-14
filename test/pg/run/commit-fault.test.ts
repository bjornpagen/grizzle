/**
 * A write whose connection fails at COMMIT, against PostgreSQL 19 (packages/run over node-postgres, NodeDb, the web
 * fixture's installation), through a wire proxy that faults the server's answer to COMMIT (scripts/boundary/proxy.ts):
 * the connection dropped after the server committed and before the client read COMMIT's completion, or a FATAL sent
 * in that completion's place. The write answers CommitUnknown (retry never), the row is committed, and the process
 * lives on to answer the next call. And a write its key refuses leaves its connection destroyed: the next call runs on
 * another connection, whose backend is a new process, so no later call inherits a connection a failure touched.
 *
 * Oracle: the server, seen through the proxy: the row the faulted write committed, the backend each call ran on and
 * which connections ended.
 *
 * Features: each fault, and the refused write.
 */

import { Deadline, load, NodeDb, principal, read, write } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { Array as Arr, Duration, Effect, FileSystem, Layer } from "effect"
import * as Pg from "pg"
import { align, author, loadItems, titles, web } from "#run-fixtures/web.schema.g.js"
import { type Seen, startFaultProxy } from "#scripts/boundary/proxy.ts"

/**
 * The CPU a worker may spend opening the installation's template: one install of a few dozen statements.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of web.install.sql on one member
 * @guards a build that hangs or grows holds a worker without bound
 */
const templateBudgetMillis = 30_000

const installFile = new URL("../../../packages/run/test/fixtures/web.install.sql", import.meta.url)
	.pathname

const superuserClient = (member: PgMember, database: string): Promise<Pg.Client> => {
	const client = new Pg.Client({
		host: member.socket,
		port: member.port,
		user: bootstrapSuperuser(),
		database
	})
	return client.connect().then(() => client)
}

const installed = Template.database({
	declaredIn: import.meta,
	name: "web commit fault",
	content: "packages/run/test/fixtures/web.install.sql",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const sql = yield* Effect.orDie(fs.readFileString(installFile))
			yield* Effect.acquireUseRelease(
				Effect.promise(() => superuserClient(target.member, target.name)),
				(client) => Effect.promise(() => client.query(sql)),
				(client) => Effect.promise(() => client.end())
			)
		})
})

type Situation = "a connection lost after COMMIT" | "a FATAL in COMMIT's place" | "a refused write"

/** What a call answered: a value, or its error's tag. */
const tagOf = <A, E extends { readonly _tag: string }, R>(
	call: Effect.Effect<A, E, R>
): Effect.Effect<string, never, R> =>
	Effect.match(call, { onSuccess: () => "Value", onFailure: (e) => e._tag })

/** The backend process a proxied connection reached. */
const pidOf = (seen: ReadonlyArray<Seen>, connection: number): number | undefined => {
	const backend = Arr.findFirst(seen, (s) => s.tag === "Backend" && s.connection === connection)
	return backend._tag === "Some" && backend.value.tag === "Backend" ? backend.value.pid : undefined
}

/** A write whose connection fails at COMMIT answers CommitUnknown with its row committed; a refused write's connection is destroyed. */
export const aWriteWhoseConnectionFailsAtCommitAnswersCommitUnknownAndARefusedWritesConnectionIsDestroyed =
	property.exhaust(finite(element(["Lost", "Fatal", "Refused"] as const)), {
		needs: { db: Database.fresh(installed) },
		situations: [
			"a connection lost after COMMIT",
			"a FATAL in COMMIT's place",
			"a refused write"
		] satisfies ReadonlyArray<Reached<Situation>>,
		check:
			({ db }, c: Case<Situation>) =>
			(fault) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const member = clone.member
						const proxy = yield* Effect.acquireRelease(
							Effect.promise(() =>
								startFaultProxy({ tag: "Socket", dir: member.socket, port: member.port })
							),
							(p) => Effect.promise(() => p.close())
						)
						const services = yield* Layer.build(
							NodeDb.layer({
								login: web,
								connection: {
									host: "127.0.0.1",
									port: proxy.port,
									user: "l_qti_web",
									password: "web",
									database: clone.name
								},
								deploymentId: "d_test"
							})
						)
						const who = principal(author, { sub: "user_1" })
						const run = <A, E extends { readonly _tag: string }, R>(call: Effect.Effect<A, E, R>) =>
							tagOf(call.pipe(Deadline.within(Duration.seconds(10)))).pipe(
								Effect.provideContext(services)
							)
						const loaded = yield* run(
							load(loadItems, { items: [{ id: "i_a", title: "a", standard: "S.1" }] }, who)
						)
						assert.equal(loaded, "Value", "the case's item loads")
						if (fault === "Refused") {
							c.note("a refused write")
							assert.equal(yield* run(write(align, { item: "i_a" }, who)), "Value")
							const before = proxy.seen.length
							assert.equal(yield* run(write(align, { item: "i_a" }, who)), "Refused")
							const after = proxy.seen.length
							assert.equal(yield* run(read(titles, { standard: "S.1" }, who)), "Value")
							const failed = Arr.findFirst(
								proxy.seen.slice(before, after),
								(s) => s.tag === "Error" && s.code === "23505"
							)
							const next = Arr.findFirst(
								proxy.seen.slice(after),
								(s) => s.tag === "Complete" && s.command.startsWith("SELECT")
							)
							assert.ok(
								failed._tag === "Some" && next._tag === "Some",
								"both calls reached the server"
							)
							if (failed._tag === "Some" && next._tag === "Some") {
								const refusedOn = failed.value.connection
								assert.ok(
									Arr.some(proxy.seen, (s) => s.tag === "Ended" && s.connection === refusedOn),
									"the refused write's connection is destroyed"
								)
								assert.notEqual(
									next.value.connection,
									refusedOn,
									"the next call runs on another connection"
								)
								assert.notEqual(
									pidOf(proxy.seen, next.value.connection),
									pidOf(proxy.seen, refusedOn),
									"the next call runs on a new backend"
								)
							}
							return
						}
						c.note(
							fault === "Lost" ? "a connection lost after COMMIT" : "a FATAL in COMMIT's place"
						)
						proxy.arm(fault)
						assert.equal(yield* run(write(align, { item: "i_a" }, who)), "CommitUnknown")
						const committed = yield* Effect.acquireUseRelease(
							Effect.promise(() => superuserClient(member, clone.name)),
							(client) =>
								Effect.promise(() =>
									client.query(`SELECT 1 FROM qti."Alignment" WHERE item = 'i_a'`)
								),
							(client) => Effect.promise(() => client.end())
						)
						assert.equal(committed.rowCount, 1, "the faulted write committed")
						assert.equal(
							yield* run(read(titles, { standard: "S.1" }, who)),
							"Value",
							"the process answers the next call"
						)
					})
				),
		show: (fault) => fault,
		oracle: {
			kind: "specification",
			name: "the server through the proxy: the committed row, each call's backend, the ended connections"
		},
		box: "each fault at COMMIT and a refused write",
		kept: [],
		kills: [
			{
				file: "packages/run/src/run.ts",
				original: 'const settledUnknown = failure.tag === "Lost" || (failure.fatal && atCommit)',
				replacement: "const settledUnknown = false",
				why: "A connection lost after COMMIT, or a FATAL in its place, answers Unavailable (retry safe) though the row committed."
			},
			{
				file: "packages/run/src/layers.ts",
				original:
					'client.release(how === "destroy" ? new Error("grizzle destroyed the client") : false)',
				replacement: "client.release(false)",
				why: "A refused write's connection goes back to the pool, and the next call runs on it."
			}
		]
	})
