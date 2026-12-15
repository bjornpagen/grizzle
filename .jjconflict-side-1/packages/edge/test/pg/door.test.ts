/**
 * metis's one door over several logins on stock PostgreSQL 19 (G1): two logins' modules (door.endpoints.ts) over one
 * installation (door.install.sql), mounted together with the sessions mount.ts builds for a long-lived host
 * (boundModules: each module bound to its own login's QueryDb alone), served by the edge's handler, and called over MCP as an
 * agent calls them, concurrently. Each tool's answer is what PostgreSQL says of the session that ran it: its login
 * (`session_user`) and the role its prologue set (`current_user`).
 *
 * What it holds: a call of login A's tool runs on login A's session as A's role, and login B's on B's, every call of a
 * drawn interleaving, so no call runs under another login's session. The isolation holds by construction: each module is
 * bound to its own login's sessions alone (mount.ts boundModules: its calls are provided that login's QueryDb and need no
 * other), and a module of login L cannot hold a call of another login's (door.types.ts). This test is the
 * PostgreSQL-observed half; its kill binds a module to the other login's sessions.
 *
 * Oracle: PostgreSQL's own `session_user` and `current_user` of the session that answered.
 */

import * as R from "@bjornpagen/grizzle-run"
import { isObject, type Json, jsonObject, readJson, writeJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { array, element } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { Array as Arr, Duration, Effect, FileSystem, Redacted } from "effect"
import * as Pg from "pg"
import { doorA, doorB } from "#edge-test/pg/door.endpoints.ts"
import { handlerOf } from "#edge/host.ts"
import { boundModules } from "#edge/mount.ts"
import { principalPayload } from "#edge/oauth/attest.ts"
import type { Sessions } from "#edge/sessions.ts"

/**
 * The CPU one build of the door's installation may take: a few dozen statements.
 *
 * @limitKind provisional
 * @owner the edge's PostgreSQL door test (packages/edge/test/pg)
 * @unit milliseconds of CPU
 * @scope one template build of door.install.sql on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const installFile = new URL("door.install.sql", import.meta.url).pathname

const installed = Template.database({
	declaredIn: import.meta,
	name: "edge-door",
	content: "packages/edge/test/pg/door.install.sql",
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

const superuserClient = (member: PgMember, database: string): Promise<Pg.Client> => {
	const client = new Pg.Client({
		host: member.socket,
		port: member.port,
		user: bootstrapSuperuser(),
		database
	})
	return client.connect().then(() => client)
}

/** The member as the runtime reaches it: over TLS where it serves TLS, else over its socket. */
const reachOf = (member: PgMember, database: string): R.Reach =>
	member.tls.kind === "tls"
		? {
				tag: "Network",
				host: "localhost",
				port: member.port,
				database,
				servername: "localhost",
				ca: [member.tls.ca],
				routing: { tag: "Direct" }
			}
		: { tag: "Socket", directory: member.socket, port: member.port, database }

/** Each login signs in with its password (door.install.sql). */
const credential: R.Credential = {
	tag: "Password",
	secret: (role) => Effect.succeed(Redacted.make(role === "l_door_a" ? "door_a" : "door_b"))
}

const doorUri = "https://door.example/m/mcp"

/** The caller's payload: a token of `sub` alone, which both logins' roles admit. */
const sessions: Sessions<never> = {
	endpoint: () => Effect.succeed(principalPayload(jsonObject([["sub", "user_2door"]]), [])),
	mcp: () => Effect.succeed(principalPayload(jsonObject([["sub", "user_2door"]]), []))
}

/** A tools/call of `tool`, MCP 2026-07-28, stateless. */
const callOf = (tool: string): Request =>
	new Request(doorUri, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
			"mcp-protocol-version": "2026-07-28",
			"mcp-method": "tools/call",
			"mcp-name": tool
		},
		body: writeJson(
			jsonObject([
				["jsonrpc", "2.0"],
				["id", "1"],
				["method", "tools/call"],
				[
					"params",
					jsonObject([
						["name", tool],
						["arguments", jsonObject([])],
						[
							"_meta",
							jsonObject([
								["io.modelcontextprotocol/protocolVersion", "2026-07-28"],
								["io.modelcontextprotocol/clientCapabilities", jsonObject([])]
							])
						]
					])
				]
			])
		)
	})

const member = (json: Json, ...path: ReadonlyArray<string>): Json =>
	Arr.reduce(path, json, (value, key) => (isObject(value) ? (value.members.get(key) ?? "") : ""))

/** Which tool a drawn call calls, and what PostgreSQL must say served it. */
const expected = {
	whoA: { login: "l_door_a", role: "r_door_a" },
	whoB: { login: "l_door_b", role: "r_door_b" }
} as const

type Tool = keyof typeof expected

/**
 * Every call of a drawn interleaving of the two logins' tools, run concurrently through one mount, ran on its own
 * login's session as its own role.
 */
export const eachCallOfOneDoorRunsOnItsOwnLoginsSession = property.explore(
	array(element<Tool>(["whoA", "whoB"]), { min: 2, max: 12 }),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			(tools) =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const bound = yield* Effect.acquireRelease(
							Effect.sync(() =>
								boundModules(
									[doorA, doorB],
									{ reach: reachOf(clone.member, clone.name), credential, deploymentId: "d_door" },
									{ tag: "LongLived" }
								)
							),
							(b) => Effect.promise(() => b.dispose())
						)
						const handler = handlerOf(
							bound.modules,
							{},
							{
								authorizationServer: "https://clerk.door.example",
								endpoints: { staff: { uri: doorUri, scopes: ["profile"] } }
							}
						)
						const answers = yield* Effect.forEach(
							tools,
							(tool) =>
								Effect.gen(function* () {
									const response = yield* Effect.promise(() =>
										handler(callOf(tool), {
											sessions,
											authorizedParties: [],
											provide: (self, slaMillis) =>
												self.pipe(
													R.Deadline.within(Duration.millis(slaMillis)),
													Effect.provideService(R.SqlToolDb, { sessions: new Map() })
												)
										})
									)
									const text = yield* Effect.promise(() => response.text())
									return { tool, status: response.status, text }
								}),
							{ concurrency: "unbounded" }
						)
						for (const answer of answers) {
							const read = readJson(answer.text)
							const json = read.tag === "Read" ? read.value : jsonObject([])
							const served = member(json, "result", "structuredContent")
							assert.deepEqual(
								{ login: member(served, "login"), role: member(served, "role") },
								expected[answer.tool],
								`${answer.tool} ran on its own login's session as its role: ${answer.text}`
							)
						}
					})
				),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's session_user and current_user of the serving session"
		},
		kept: [],
		kills: [
			{
				file: "packages/edge/src/mount.ts",
				original: "const first = each(head)",
				replacement: "const first = each(tail[0] ?? head)",
				why: "The first module is bound to the second login's sessions: login A's tool runs on login B's session (its SET ROLE r_door_a refused there)."
			}
		]
	}
)
