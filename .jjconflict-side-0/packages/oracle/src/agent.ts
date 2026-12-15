import { Array as Arr, String as Str } from "effect"
import { literal } from "#oracle/process.ts"

/**
 * The reference's test host, as text the oracle writes beside a prepared configuration (`oracle-agent.ts`): v1's
 * runtime serving every login the configuration's migrations directory serves, over the database the configuration file
 * its one argument names connects to, on a local port: v1's HTTP endpoint (`POST /<login>/<role>/<program>`, answered by an event
 * stream) at the root and each MCP endpoint the directory catalogues at `/mcp/<login>`. A call's claims are its
 * `x-oracle-claims` header, which the agent presents to v1 as its bearer token (the claims' JSON in base64url) where
 * the call's role reads a token (its OpenAPI document's `bearer`), and `verify` decodes; an attested context reads `x-oracle-attested`. Once it listens it prints
 * `listening <login> <http base> <mcp base>` for each login, then `ready`, and serves until it is stopped. It is a test host: nothing in it
 * is any deployment's.
 */
export const referenceAgentText = `import fs from "node:fs"
import http from "node:http"
import path from "node:path"
import { pathToFileURL } from "node:url"
import * as gHttp from "@bjornpagen/grizzle/http"
import * as gMcp from "@bjornpagen/grizzle/mcp"
import * as gRuntime from "@bjornpagen/grizzle/runtime"
import { Effect, Layer, ManagedRuntime, Result } from "effect"

const configFile = process.argv[2]
const config = (await import(pathToFileURL(configFile).href)).default
const migrations = path.resolve(path.dirname(configFile), config.migrations)
const connection = await Effect.runPromise(config.connection)
const sla = Result.getOrThrow(gRuntime.Sla.parse("60 seconds"))
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"))
const servedFiles = []
for (const schema of fs.readdirSync(migrations).sort()) {
	const dir = path.join(migrations, schema, "served")
	if (!fs.existsSync(dir)) continue
	for (const file of fs.readdirSync(dir).sort()) {
		if (file.endsWith(".json")) servedFiles.push({ schema, login: file.slice(0, -5), file: path.join(dir, file) })
	}
}
const bearerOf = (schema, login) => {
	const file = path.join(migrations, schema, "openapi", login + ".json")
	if (!fs.existsSync(file)) return false
	const roles = readJson(file)["x-grizzle-wire"]?.roles ?? {}
	return Object.values(roles).some((role) => role.bearer === true)
}
const served = servedFiles.map(({ schema, login, file }) => ({
	schema,
	login,
	value: Result.getOrThrow(gRuntime.servedLogin(readJson(file), login))
}))
const layers = served.map(({ schema, login, value }) =>
	gRuntime.DbLayer.make({
		driver: connection.driver,
		transport: connection.transport,
		database: connection.database,
		roleSpace: connection.roleSpace,
		login: value,
		pool: { kind: "kept", instances: 1 },
		...(bearerOf(schema, login)
			? {
					verify: (token) =>
						Effect.try({
							try: () => JSON.parse(Buffer.from(token, "base64url").toString("utf8")),
							catch: (cause) => new gRuntime.TokenRefused({ cause })
						})
				}
			: {})
	})
)
const runtime = ManagedRuntime.make(Layer.mergeAll(...layers))
const attested = (request) => JSON.parse(request.headers.get("x-oracle-attested") ?? "{}")
const httpConfig = { logins: served.map((s) => s.value), heartbeatMs: 1000, sla }
const handler = await runtime
	.runPromise(gHttp.httpHandler(httpConfig))
	.catch(() => runtime.runPromise(gHttp.httpHandler({ ...httpConfig, attest: attested })))
const mcp = new Map()
const mcpLogins = new Set()
for (const { schema, login, value } of served) {
	const file = path.join(migrations, schema, "mcp", login + ".json")
	if (fs.existsSync(file)) {
		mcp.set(login, await runtime.runPromise(gMcp.mcpHandler({ login: value, catalogue: readJson(file), sla })))
		mcpLogins.add(login)
	}
}
const bearerRoles = new Set()
for (const { schema, login } of servedFiles) {
	const file = path.join(migrations, schema, "openapi", login + ".json")
	if (!fs.existsSync(file)) continue
	const roles = readJson(file)["x-grizzle-wire"]?.roles ?? {}
	for (const [role, wire] of Object.entries(roles)) if (wire.bearer === true) bearerRoles.add(login + "/" + role)
}
const presented = (request) => {
	const claims = request.headers.get("x-oracle-claims")
	const [, first, second] = new URL(request.url).pathname.split("/")
	const bearer = first === "mcp" ? mcpLogins.has(second) : bearerRoles.has(first + "/" + second)
	if (claims === null || !bearer) return request
	const headers = new Headers(request.headers)
	headers.set("authorization", "Bearer " + Buffer.from(claims, "utf8").toString("base64url"))
	return new Request(request, { headers })
}
const routed = (raw) => {
	const request = presented(raw)
	const url = new URL(request.url)
	const parts = url.pathname.split("/")
	if (parts[1] === "mcp" && mcp.has(parts[2])) return mcp.get(parts[2])(request)
	return handler(request)
}
const server = http.createServer(gHttp.nodeListener(routed))
server.listen(0, "127.0.0.1", () => {
	const base = "http://127.0.0.1:" + server.address().port
	for (const { login } of served) process.stdout.write("listening " + login + " " + base + " " + base + "/mcp\\n")
	process.stdout.write("ready\\n")
})
`

/**
 * The candidate's test host, as text the oracle writes beside a prepared v2 configuration (`oracle-host.ts`): every
 * login's endpoints export of every module the configuration lists (`modules`, each schema module's generated
 * `<m>.schema.g.js`, imported statically; Grizzle.Emit.Http names each login's export `<login>Endpoints`, a module
 * serving two logins exports two) served through the candidate's own edge test entry (`@bjornpagen/grizzle-edge/oracle`'s
 * serveOracle, by its path in the candidate's grizzle, `grizzle`, with no MCP settings), each call's claims its
 * `x-oracle-claims` header, each login's pools the runtime's NodeDb over the database its arguments name (`<socket>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * <port> <database> <user>`), each call under a deadline well past any call of a local database. It prints `listening
=======
 * <port> <database>`), each session its login's own role over the socket, by peer, each call under a deadline well past any call of a local database. It prints `listening
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * <port> <database>`), each session its login's own role over the socket, by peer, each call under a deadline well past any call of a local database. It prints `listening
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * <port> <database>`), each session its login's own role over the socket, by peer, each call under a deadline well past any call of a local database. It prints `listening
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * <port> <database>`), each session its login's own role over the socket, by peer, each call under a deadline well past any call of a local database. It prints `listening
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * <login> <http> <mcp>` for each login, then `ready`, and serves until it is stopped; a module that exports no
 * endpoints fails the host before it listens. It is a test host: nothing in it is any deployment's.
 */
export const candidateHostText = (grizzle: string, modules: ReadonlyArray<string>): string => {
	const generated = Arr.map(modules, (module, index) => {
		const path = Str.endsWith(".ts")(module) ? `${Str.slice(0, -3)(module)}.g.js` : `${module}.g.js`
		return `import * as m${String(index)} from ${literal(Str.startsWith(".")(path) ? path : `./${path}`)}`
	})
	const names = Arr.join(
		Arr.map(modules, (_module, index) => `m${String(index)}`),
		", "
	)
	return `${Arr.join(generated, "\n")}
import { kept, serveOracle } from ${literal(`${grizzle}/packages/edge/src/oracle.ts`)}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { Deadline, NodeDb } from ${literal(`${grizzle}/packages/run/src/index.ts`)}
import { Duration, Effect } from "effect"

const [socket, port, database, user] = process.argv.slice(2)
const connection = { host: socket, port: Number(port), database, user }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { NodeDb } from ${literal(`${grizzle}/packages/run/src/index.ts`)}
import { Effect } from "effect"

const [socket, port, database] = process.argv.slice(2)
const reach = { tag: "Socket", directory: socket, port: Number(port), database }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const logins = [${names}].flatMap((module, index) => {
	const served = Object.entries(module).filter(([name]) => name.endsWith("Endpoints")).map(([, value]) => value)
	if (served.length === 0) throw new Error("oracle host: module " + index + " exports no <login>Endpoints")
	return served
})
const program = Effect.gen(function* () {
	for (const endpoints of logins) {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		const pools = kept(NodeDb.layer({ login: endpoints.login, connection, deploymentId: "oracle" }))
		const services = {
			provide: (self) => pools.provide(Deadline.within(Duration.seconds(60))(self)),
			dispose: pools.dispose
		}
		const served = yield* serveOracle(endpoints, services, {}, 0)
=======
		const pools = kept(NodeDb.layer({ login: endpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "oracle" }))
		const served = yield* serveOracle([endpoints], pools, [], {}, 0)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		const pools = kept(NodeDb.layer({ login: endpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "oracle" }))
		const served = yield* serveOracle([endpoints], pools, [], {}, 0)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		const pools = kept(NodeDb.layer({ login: endpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "oracle" }))
		const served = yield* serveOracle([endpoints], pools, [], {}, 0)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		const pools = kept(NodeDb.layer({ login: endpoints.login, reach, credential: { tag: "Peer" }, host: { tag: "LongLived" }, deploymentId: "oracle" }))
		const served = yield* serveOracle([endpoints], pools, [], {}, 0)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		process.stdout.write("listening " + endpoints.login.name + " " + served.http + " " + served.mcp + "\\n")
	}
	process.stdout.write("ready\\n")
	return yield* Effect.never
})
Effect.runFork(Effect.scoped(program))
`
}
