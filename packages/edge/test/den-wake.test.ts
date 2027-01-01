/**
 * `gEdge.mount` wires `DenQueue` into every mounted host (`workers`, `node`, `vercel`) and refuses at mount time any
 * module whose HTTP endpoint, MCP tool, or MCP SQL tool audit carries non-empty `wakes` when `denWake` is `None`
 * (defense-in-depth runtime guard behind the compile-time enforcement in `den-wake.types.ts`).
 *
 * Oracle: specification of `DenWake` on `mount` (mount.ts `wokenFlowsOf` and `DenWake`).
 */

import * as R from "@bjornpagen/grizzle-run"
import { jsonObject } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, Layer, String as Str } from "effect"
import { author, insertItem } from "#edge-test/qti.endpoints.ts"
import type { Query } from "#edge/authorize.ts"
import type { ClerkConfig } from "#edge/clerk.ts"
import type { Endpoints, ToolCall } from "#edge/generated.ts"
import { type McpDoor, mount, type Mounted, type Worker } from "#edge/mount.ts"

interface TestEnv {
	readonly jwtKey: string
	readonly queueId: string
}

const clerk = {
	issuer: "https://clerk.den-wake.example",
	jwtKey: (env: TestEnv) => env.jwtKey,
	authorizedParties: ["https://app.den-wake.example"],
	tokenLifetimeSeconds: 60,
	backend: {
		tag: "Api",
		apiUrl: "https://api.clerk.den-wake.example",
		secretKey: () => "sk_test_den_wake",
		organizations: []
	}
} as const satisfies ClerkConfig<TestEnv>

const dummyStatement: R.Statement = {
	name: "s_dummy",
	text: "SELECT 1",
	advice: "",
	params: [],
	columns: []
}

const login: R.Login<"web", { readonly author: typeof author }> = {
	name: "web",
	bindingFormatVersion: 1,
	fingerprint: "den_wake_fixture",
	contractId: "den_wake_fixture",
	connections: 1,
	loadConnections: 0,
	slaMillis: 2_000,
	fence: { sqlstate: "GZ001", constraint: "grizzle__fence", diagnose: dummyStatement },
	domains: [],
	callGate: { utility: "LOCK TABLE internals.call_gate IN ACCESS SHARE MODE" },
	prologue: dummyStatement,
	handshake: dummyStatement,
	cacheProbe: { read: dummyStatement, bump: dummyStatement },
	lease: dummyStatement,
	verifier: { lockKey: "1", record: dummyStatement, cases: [] },
	roles: { author }
}

const sqlToolLogin: R.SqlToolLogin = {
	name: "p_web_sql",
	slaMillis: 2_000
}

const emptySchema = jsonObject([["type", "object"]])

/**
 * A hand-crafted `ToolCall<Query<"web">>` whose runtime `program.wakes` is non-empty when `wakes` is `"waking"`
 * (simulating a JS caller or cast that bypassed `den-wake.types.ts` compile-time checking).
 */
const toolCallOf = (wakes: "waking" | "quiet"): ToolCall<Query<"web">> => ({
	role: "author",
	readsAttestation: false,
	program: {
		...insertItem,
		wakes: wakes === "waking" ? ["Works"] : []
	},
	inputSchema: emptySchema,
	outputSchema: emptySchema,
	maxBodyBytes: 256,
	authorize: () => ({
		tag: "Encoded",
		value: {
			viewerHash: "viewer",
			admitted: Effect.succeed(new Map([["Item.insert", { tag: "Admitted" }]])),
			input: () => ({
				tag: "Encoded",
				value: { run: Effect.succeed(jsonObject([])) }
			})
		}
	})
})

const moduleFor = (
	surface: "http" | "mcpTool" | "mcpSqlAudit",
	wakes: "waking" | "quiet"
): Endpoints<"web", Query<"web">, false> => {
	const call = toolCallOf(wakes)
	switch (surface) {
		case "http":
			return {
				login,
				readsAttestation: false,
				http: [
					{
						...call,
						method: "POST",
						path: "/wake",
						segments: [{ kind: "literal", text: "wake" }],
						query: [],
						status: 200,
						body: "json",
						cache: { kind: "noStore" },
						ifMatch: { kind: "none" }
					}
				],
				mcp: []
			}
		case "mcpTool":
			return {
				login,
				readsAttestation: false,
				http: [],
				mcp: [
					{
						name: "door",
						description: "Den wake test door.",
						appAccess: "readsAndWrites",
						maxRequestBytes: 4096,
						tools: [
							{
								name: "ask",
								title: "Ask",
								call,
								ui: { kind: "none" },
								confirm: { kind: "none" }
							}
						],
						sqlTools: [],
						resources: []
					}
				]
			}
		case "mcpSqlAudit":
			return {
				login,
				readsAttestation: false,
				http: [],
				mcp: [
					{
						name: "door",
						description: "Den wake SQL audit door.",
						appAccess: "readsAndWrites",
						maxRequestBytes: 4096,
						tools: [],
						sqlTools: [
							{
								name: "sql",
								login: sqlToolLogin.name,
								call: "SELECT 1",
								budget: 2048,
								audit: call,
								auditRows: "statements",
								auditStatement: "statement"
							}
						],
						resources: []
					}
				]
			}
	}
}

const hosts = ["workers", "node", "vercel"] as const
const surfaces = ["http", "mcpTool", "mcpSqlAudit"] as const
const wakeModes = ["waking", "quiet"] as const
const denWakeTags = ["None", "Queue"] as const

interface GuardCase {
	readonly host: (typeof hosts)[number]
	readonly surface: (typeof surfaces)[number]
	readonly wakes: (typeof wakeModes)[number]
	readonly denWake: (typeof denWakeTags)[number]
}

const unreachableReach: R.Reach = {
	tag: "Socket",
	directory: "/nonexistent",
	port: 1,
	database: "den_wake"
}

const mountGuardCheck = (c: GuardCase) =>
	Effect.gen(function* () {
		const mod = moduleFor(c.surface, c.wakes)
		const mcp: McpDoor =
			c.surface === "http"
				? { tag: "Unserved" }
				: {
						tag: "Served",
						resources: {
							door: { uri: "https://edge.den-wake.example/mcp/door", scopes: ["profile"] }
						},
						settings: {}
					}
		const env: TestEnv = { jwtKey: "unused", queueId: "q_1" }
		const denWake =
			c.denWake === "None"
				? ({ tag: "None" } as const)
				: ({
						tag: "Queue",
						layer: () => Layer.succeed(R.DenQueue, { ring: () => Effect.void })
					} as const)
		const sqlTools =
			c.surface === "mcpSqlAudit"
				? [{ login: sqlToolLogin, reach: unreachableReach, credential: { tag: "Peer" as const } }]
				: []
		const runMount = (): Mounted | Worker<TestEnv, "web", "Api"> => {
			switch (c.host) {
				case "workers":
					return mount({
						modules: [mod],
						clerk,
						mcp,
						onCommit: { tag: "None" },
						denWake,
						kind: "workers",
						host: {
							pooler: {
								tag: "Hyperdrive",
								binding: () => ({
									connectionString: "postgresql://web@127.0.0.1:1/den_wake"
								}),
								deployToken: () => "t_1"
							},
							deployment: () => "d_1"
						}
					})
				case "node":
					return mount({
						modules: [mod],
						clerk,
						mcp,
						onCommit: { tag: "None" },
						denWake,
						kind: "node",
						host: {
							env,
							reach: unreachableReach,
							credential: { tag: "Peer" },
							deploymentId: "d_1",
							sqlTools
						}
					})
				case "vercel":
					return mount({
						modules: [mod],
						clerk,
						mcp,
						onCommit: { tag: "None" },
						denWake,
						kind: "vercel",
						host: {
							env,
							reach: unreachableReach,
							credential: { tag: "Peer" },
							deploymentId: "d_1",
							sqlTools,
							waitUntil: () => undefined,
							attachPool: () => undefined
						}
					})
			}
		}
		const workersSqlToolRefused = c.host === "workers" && c.surface === "mcpSqlAudit"
		const wakeGuardRefused = c.wakes === "waking" && c.denWake === "None"
		const outcome = yield* Effect.try({
			try: runMount,
			catch: (cause) => (Error.isError(cause) ? cause.message : String(cause))
		}).pipe(Effect.result)
		if (outcome._tag === "Success") {
			const mounted = outcome.success
			if ("dispose" in mounted) {
				yield* Effect.promise(() => mounted.dispose())
			}
			assert.ok(
				!wakeGuardRefused && !workersSqlToolRefused,
				`${c.host}/${c.surface}/${c.wakes}/${c.denWake}: mount succeeded when refusal was required`
			)
			return
		}
		if (wakeGuardRefused) {
			assert.ok(
				Str.includes("Works")(outcome.failure) && Str.includes("denWake is None")(outcome.failure),
				`wake guard refusal must name the woken flow and denWake None, got: ${outcome.failure}`
			)
		} else if (workersSqlToolRefused) {
			assert.ok(
				Str.includes("SQL tool")(outcome.failure),
				`expected Workers SQL tool refusal, got: ${outcome.failure}`
			)
		} else {
			assert.fail(
				`${c.host}/${c.surface}/${c.wakes}/${c.denWake}: unexpected mount refusal: ${outcome.failure}`
			)
		}
	})

/**
 * Mounting any module whose HTTP endpoint, MCP tool, or MCP SQL tool audit has non-empty `wakes` with
 * `denWake: { tag: "None" }` throws synchronously on every host, even if compile-time typing is bypassed.
 */
export const mountRefusesWakingEndpointsWhenDenWakeIsNone = property.exhaust(
	finite((source): GuardCase => ({
		host: source.draw(element(hosts)),
		surface: source.draw(element(surfaces)),
		wakes: source.draw(element(wakeModes)),
		denWake: source.draw(element(denWakeTags))
	})),
	{
		needs: {},
		situations: [],
		check: () => mountGuardCheck,
		show: (c) => `${c.host}/${c.surface}/${c.wakes}/${c.denWake}`,
		oracle: {
			kind: "specification",
			name: "mount throws whenever any HTTP endpoint, MCP tool, or MCP SQL audit wakes a flow and denWake is None"
		},
		box: "every host (workers, node, vercel), endpoint surface (HTTP, MCP tool, MCP SQL audit), wake state (waking, quiet), and DenWake arm (None, Queue)",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/mount.ts",
				original: '\tif (denWake.tag === "None" && woken.length > 0) {',
				replacement: '\tif (denWake.tag === "None" && woken.length < 0) {',
				why: "Disabling the mount-time wake guard lets a waking module mount under denWake None without throwing."
			}
		]
	}
)
