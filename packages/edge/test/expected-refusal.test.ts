/**
 * Expected constraint refusal status mapping and uniform JSON envelope on HTTP write endpoints (`authorize.write`,
 * `errors.ts` `ExpectedRefusal`, `host.ts` `handlerOf`):
 * - A committed write answers HTTP 200 with `{ tag: "committed", row: ... }`.
 * - A `200` expected arm (`g.expected`) answers HTTP 200 with `{ tag: "<arm>" }`.
 * - A `4xx` expected refusal arm (`g.expectedRefusal`) answers its exact HTTP status (`403 | 404 | 409 | 412 | 422`)
 *   with `{ _tag: "ExpectedRefusal", code: "<arm>", constraint: "<constraint>" }`.
 *
 * Oracle: specification of `ExpectedRefusal`, `statusOf`, `errorJson`, and `authorize.write`.
 */

import * as R from "@bjornpagen/grizzle-run"
import {
	isObject,
	type Json,
	jsonArray,
	jsonObject,
	readJson,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Context, Duration, Effect, String as Str } from "effect"
import { authorize } from "#edge/authorize.ts"
import { type CallError, ExpectedRefusal } from "#edge/errors.ts"
import type { Endpoints } from "#edge/generated.ts"
import { handlerOf } from "#edge/host.ts"
import { principalPayload } from "#edge/oauth/attest.ts"
import type { Sessions } from "#edge/sessions.ts"

const statuses = [200, 403, 404, 409, 412, 422] as const
const outcomes = ["committed", "refusedArm"] as const

const baseStatement: R.Statement = {
	name: "s_save_draft",
	text: "SELECT 1",
	advice: "",
	params: [],
	columns: []
}

const utilityStatement = (name: string): R.Statement => ({
	name,
	text: "SELECT 1",
	advice: "",
	params: [],
	columns: []
})

const staffRole: R.Role<"app", "staff", { readonly sub: string }, false> = {
	login: "app",
	name: "staff",
	dbRole: "r_app_staff",
	admission: { tag: "AllOpen", open: ["saveDraft"] },
	readsAttestation: false,
	json: (c) => writeJson(jsonObject([["sub", c.sub]])),
	claims: (payload) => {
		const token = payload.members.get("token")
		const sub = token !== undefined && isObject(token) ? token.members.get("sub") : undefined
		return typeof sub === "string"
			? { tag: "Encoded", value: { sub } }
			: { tag: "InputRefused", fault: { path: ["token", "sub"], fault: "missing" } }
	}
}

const appLogin: R.Login<"app", { readonly staff: typeof staffRole }> = {
	name: "app",
	bindingFormatVersion: 1,
	fingerprint: "expected-refusal-test",
	contractId: "0000000000000000000000000000000000000000000000000000000000000000",
	connections: 4,
	loadConnections: 0,
	slaMillis: 2_000,
	fence: {
		sqlstate: "GZ001",
		constraint: "grizzle__fence",
		diagnose: utilityStatement("s_diagnose")
	},
	domains: [],
	callGate: { utility: "LOCK TABLE internals.call_gate IN ACCESS SHARE MODE" },
	prologue: utilityStatement("s_prologue"),
	handshake: utilityStatement("s_handshake"),
	cacheProbe: { read: utilityStatement("s_probe_read"), bump: utilityStatement("s_probe_bump") },
	lease: utilityStatement("s_lease"),
	verifier: { lockKey: "1", record: utilityStatement("s_verify"), cases: [] },
	roles: { staff: staffRole }
}

const staffSessions: Sessions<never> = {
	endpoint: (_request, decode) =>
		Effect.succeed(decode(principalPayload(jsonObject([["sub", "u_1"]]), []))),
	mcp: () => Effect.succeed(principalPayload(jsonObject([["sub", "u_1"]]), []))
}

const emptyResources = {
	authorizationServer: "https://clerk.expected-refusal.example",
	endpoints: {}
} as const

const sqlstateForStatus = (status: R.ExpectedStatus): R.RefusalSqlState => {
	switch (status) {
		case 200:
			return "23505"
		case 403:
			return "23514"
		case 404:
			return "23503"
		case 409:
			return "23P01"
		case 412:
			return "23514"
		case 422:
			return "23514"
	}
}

type QuerySession = Context.Service.Shape<ReturnType<typeof R.QueryDb.of<"app">>>

const fakeSessionOf = (
	outcome: (typeof outcomes)[number],
	sqlstate: R.RefusalSqlState,
	constraintName: string
): QuerySession => {
	const connection: R.Connection = {
		key: { tag: "Pooled" },
		utility: (text) =>
			Promise.resolve({
				tag: "Answered",
				answer: {
					command: Str.startsWith("LOCK")(text)
						? "LOCK"
						: Str.startsWith("BEGIN")(text)
							? "BEGIN"
							: text,
					rows: []
				}
			}),
		statement: (name) => {
			if (name === baseStatement.name && outcome === "refusedArm") {
				return Promise.resolve({
					tag: "Failed",
					failure: {
						tag: "Server",
						code: { tag: sqlstate },
						target: {
							tag: "Constraint",
							schema: "app",
							table: "Draft",
							constraint: constraintName
						},
						detail: "",
						message: "violated"
					}
				})
			}
			return Promise.resolve({
				tag: "Answered",
				answer: { command: "SELECT", rows: [["1"]] }
			})
		},
		copyIn: () => Effect.die("unused in expected-refusal unit test")
	}
	const lease = {
		origin: "Fresh" as const,
		connection,
		release: () => Effect.void
	}
	return {
		login: appLogin,
		state: {
			scope: "PerRequest",
			facts: {
				tag: "Known",
				value: { mode: "Off", recorded: "Off", lockShare: 100 }
			}
		},
		transport: {
			mode: { tag: "Pooled" },
			acquire: Effect.succeed(lease),
			acquireFresh: Effect.succeed(lease),
			background: () => Effect.void,
			deploymentId: "expected-refusal-test"
		}
	}
}

export const expectedRefusalArmsAnswerExactStatusAndUniformEnvelope = property.exhaust(
	finite((source) => ({
		status: source.draw(element(statuses)),
		outcome: source.draw(element(outcomes))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ status, outcome }) =>
				Effect.gen(function* () {
					type Out =
						| { readonly tag: "committed"; readonly row: { readonly doc: string } }
						| { readonly tag: "staleDraft" }
					const constraintName = `draft_law_${String(status)}`
					const sqlstate = sqlstateForStatus(status)
					const expectedArm: R.ExpectedArm<Out> = {
						constraint: constraintName,
						sqlstate,
						arm: "staleDraft",
						status,
						answer: { tag: "staleDraft" }
					}
					const program: R.Write<
						{ readonly doc: string },
						Out,
						Record<string, never>,
						"app",
						"staff",
						readonly []
					> = {
						tag: "Write",
						name: "saveDraft",
						logins: ["app"],
						roles: ["staff"],
						patterns: [],
						calls: {
							staff: {
								statement: baseStatement,
								encode: (i) => ({ tag: "Encoded", value: [i.doc] })
							}
						},
						outcome: () => ({ tag: "committed", row: { doc: "d_1" } }),
						expected: [expectedArm],
						refusals: [],
						footprint: { fixed: 2, perRow: [] },
						wakes: []
					}
					const encodeOut = (o: Out): Json =>
						R.json.sumOf(o, {
							committed: (a) =>
								R.json.object([
									["tag", "committed"],
									["row", R.json.object([["doc", a.row.doc]])]
								]),
							staleDraft: () => R.json.object([["tag", "staleDraft"]])
						})
					const decodeInput = (j: Json) =>
						R.json.decode(1024, (c) =>
							c.record(j, [], (o, k) => ({
								doc: k.text(k.member(o, "doc", []), 64, ["doc"])
							}))
						)
					const rawAuthorize = authorize.write(program, staffRole, decodeInput, encodeOut)
					const fakeSession = fakeSessionOf(outcome, sqlstate, constraintName)
					const endpoints: Endpoints<"app", R.QueryDb<"app"> | R.Deadline | R.SqlToolDb, false> = {
						login: appLogin,
						readsAttestation: false,
						http: [
							{
								method: "POST",
								path: "/drafts",
								segments: [{ kind: "literal", text: "drafts" }],
								query: [],
								status: 200,
								body: "json",
								cache: { kind: "noStore" },
								ifMatch: { kind: "none" },
								role: "staff",
								readsAttestation: false,
								program,
								inputSchema: jsonObject([
									["type", "object"],
									["properties", jsonObject([["doc", jsonObject([["type", "string"]])]])],
									["required", jsonArray(["doc"])],
									["additionalProperties", false]
								]),
								outputSchema: jsonObject([["type", "object"]]),
								maxBodyBytes: 512,
								authorize: rawAuthorize
							}
						],
						mcp: []
					}
					const handler = handlerOf([endpoints], {}, emptyResources)
					const request = new Request("https://edge-test.example/drafts", {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: writeJson(jsonObject([["doc", "d_1"]]))
					})
					const response = yield* Effect.promise(() =>
						handler(request, {
							sessions: staffSessions,
							authorizedParties: [],
							provide: <A, E>(
								self: Effect.Effect<A, E, R.QueryDb<"app"> | R.Deadline | R.SqlToolDb>,
								slaMillis: number
							): Effect.Effect<A, E | CallError> =>
								self.pipe(
									Effect.provideService(R.QueryDb.of("app"), fakeSession),
									Effect.provideService(R.SqlToolDb, { sessions: new Map() }),
									R.Deadline.within(Duration.millis(slaMillis))
								),
							onCommit: { tag: "None" }
						})
					)
					const text = yield* Effect.promise(() => response.text())
					const parsed = readJson(text)
					assert.ok(parsed.tag === "Read", `${String(status)}/${outcome}: response is JSON`)
					if (outcome === "committed") {
						assert.equal(response.status, 200, "committed write answers 200")
						assert.equal(
							writeJson(parsed.value),
							writeJson(
								jsonObject([
									["tag", "committed"],
									["row", jsonObject([["doc", "d_1"]])]
								])
							),
							"committed write returns tagged row"
						)
						return
					}
					if (status === 200) {
						assert.equal(response.status, 200, "200 expected arm answers 200")
						assert.equal(
							writeJson(parsed.value),
							writeJson(jsonObject([["tag", "staleDraft"]])),
							"200 expected arm returns { tag }"
						)
						return
					}
					assert.equal(response.status, status, `4xx expected refusal answers ${String(status)}`)
					assert.equal(
						writeJson(parsed.value),
						writeJson(
							jsonObject([
								["_tag", "ExpectedRefusal"],
								["code", "staleDraft"],
								["constraint", constraintName]
							])
						),
						"4xx expected refusal returns uniform ExpectedRefusal envelope"
					)
					const directErr = new ExpectedRefusal({
						status,
						code: "staleDraft",
						constraint: constraintName
					})
					assert.equal(directErr._tag, "ExpectedRefusal", "ExpectedRefusal _tag")
				}),
		oracle: {
			kind: "specification",
			name: "authorize.write + host.ts answer 200 on commit or 200-arm, and exact 403|404|409|412|422 + { _tag: 'ExpectedRefusal', code, constraint } on 4xx expected refusal arms"
		},
		box: "every (status, outcome) pair over {200, 403, 404, 409, 412, 422} x {committed, refusedArm}",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/authorize.ts",
				original: "if (expected.length === 0) {",
				replacement: "if (expected.length >= 0) {",
				why: "Short-circuiting encodeWriteOutput answers 200 with { tag } instead of the declared 4xx ExpectedRefusal status and envelope."
			},
			{
				file: "packages/edge/src/errors.ts",
				original: 'error._tag === "ExpectedRefusal"\n\t\t\t? error.status',
				replacement: 'error._tag === "ExpectedRefusal"\n\t\t\t? 409',
				why: "Hardcoding 409 breaks 403, 404, 412 and 422 expected refusal status mapping."
			}
		]
	}
)
