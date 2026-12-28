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
import { type CallError, ExpectedRefusal, OutcomeRefusal } from "#edge/errors.ts"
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

const outcomeArmCases = ["committed", "preStateByRef", "preStateByTag", "constraint422"] as const
const commitShapes = ["plain", "armed"] as const

/**
 * Pre-state outcome arms (`GZ006`) on HTTP write endpoints (`authorize.write`, `errors.ts` `OutcomeRefusal`,
 * `host.ts` `handlerOf`):
 * - A `4xx` pre-state refused arm answers its exact HTTP status (`403 | 404 | 409 | 412 | 422`) with R1 envelope
 *   `{ _tag: "OutcomeRefusal", code: "<arm>" }` (no `constraint` member), via both reference match and tag match.
 * - A `200` pre-state unchanged arm answers HTTP 200 with `{ tag: "<arm>" }`.
 * - A co-existing constraint-backed 4xx expected refusal still answers `{ _tag: "ExpectedRefusal", code, constraint }`.
 * - A committed write answers HTTP 200 with its committed arm (`committed` for plain, `completed` for armed).
 */
export const outcomeRefusalAndUnchangedArmsAnswerExactStatusAndR1Envelope = property.exhaust(
	finite((source) => ({
		status: source.draw(element(statuses)),
		commitShape: source.draw(element(commitShapes)),
		outcome: source.draw(element(outcomeArmCases))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ status, commitShape, outcome }) =>
				Effect.gen(function* () {
					type Out =
						| { readonly tag: "committed"; readonly row: { readonly doc: string } }
						| {
								readonly tag: "completed"
								readonly version: number
								readonly row: { readonly doc: string }
						  }
						| {
								readonly tag: "recorded"
								readonly pending: boolean
								readonly row: { readonly doc: string }
						  }
						| { readonly tag: "guardArm" }
						| { readonly tag: "badNote" }
					const preStateArm: R.ExpectedArm<Out> = {
						sqlstate: R.SqlStateCode.OutcomeArmRefused,
						arm: "guardArm",
						status,
						answer: { tag: "guardArm" }
					}
					const constraintArm: R.ExpectedArm<Out> = {
						constraint: "note_non_empty",
						sqlstate: "23514",
						arm: "badNote",
						status: 422,
						answer: { tag: "badNote" }
					}
					const baseProgram = {
						tag: "Write" as const,
						name: "saveDraft",
						logins: ["app"] as const,
						roles: ["staff"] as const,
						patterns: [] as const,
						calls: {
							staff: {
								statement: baseStatement,
								encode: (i: { readonly doc: string }) => ({
									tag: "Encoded" as const,
									value: [i.doc]
								})
							}
						},
						outcome: (): Out =>
							outcome === "preStateByTag"
								? { tag: "guardArm" }
								: commitShape === "armed"
									? { tag: "completed", version: 7, row: { doc: "d_1" } }
									: { tag: "committed", row: { doc: "d_1" } },
						expected: [preStateArm, constraintArm],
						refusals: [] as const,
						footprint: { fixed: 2, perRow: [] },
						wakes: [] as const
					}
					const program: R.Write<
						{ readonly doc: string },
						Out,
						Record<string, never>,
						"app",
						"staff",
						readonly []
					> = commitShape === "armed"
						? { ...baseProgram, commitTags: ["completed", "recorded"] as const }
						: baseProgram
					const encodeOut = (o: Out): Json =>
						R.json.sumOf(o, {
							committed: (a) =>
								R.json.object([
									["tag", "committed"],
									["row", R.json.object([["doc", a.row.doc]])]
								]),
							completed: (a) =>
								R.json.object([
									["tag", "completed"],
									["version", R.json.of.int4(a.version)],
									["row", R.json.object([["doc", a.row.doc]])]
								]),
							recorded: (a) =>
								R.json.object([
									["tag", "recorded"],
									["pending", R.json.of.bool(a.pending)],
									["row", R.json.object([["doc", a.row.doc]])]
								]),
							guardArm: () => R.json.object([["tag", "guardArm"]]),
							badNote: () => R.json.object([["tag", "badNote"]])
						})
					const decodeInput = (j: Json) =>
						R.json.decode(1024, (c) =>
							c.record(j, [], (o, k) => ({
								doc: k.text(k.member(o, "doc", []), 64, ["doc"])
							}))
						)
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
							if (name === baseStatement.name && outcome === "preStateByRef") {
								return Promise.resolve({
									tag: "Failed",
									failure: {
										tag: "Server",
										code: { tag: R.SqlStateCode.OutcomeArmRefused },
										target: {
											tag: "Constraint",
											schema: "",
											table: "",
											constraint: "guardArm"
										},
										detail: "",
										message: "guardArm"
									}
								})
							}
							if (name === baseStatement.name && outcome === "constraint422") {
								return Promise.resolve({
									tag: "Failed",
									failure: {
										tag: "Server",
										code: { tag: "23514" },
										target: {
											tag: "Constraint",
											schema: "app",
											table: "Draft",
											constraint: "note_non_empty"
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
						copyIn: () => Effect.die("unused")
					}
					const lease = {
						origin: "Fresh" as const,
						connection,
						release: () => Effect.void
					}
					const fakeSession: QuerySession = {
						login: appLogin,
						state: {
							scope: "PerRequest",
							facts: { tag: "Known", value: { mode: "Off", recorded: "Off", lockShare: 100 } }
						},
						transport: {
							mode: { tag: "Pooled" },
							acquire: Effect.succeed(lease),
							acquireFresh: Effect.succeed(lease),
							background: () => Effect.void,
							deploymentId: "outcome-refusal-test"
						}
					}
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
								authorize: authorize.write(program, staffRole, decodeInput, encodeOut)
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
					assert.ok(parsed.tag === "Read", "response is JSON")

					if (outcome === "committed") {
						assert.equal(response.status, 200, "committed write answers 200")
						assert.equal(
							writeJson(parsed.value),
							writeJson(
								commitShape === "armed"
									? jsonObject([
											["tag", "completed"],
											["version", R.json.of.int4(7)],
											["row", jsonObject([["doc", "d_1"]])]
										])
									: jsonObject([
											["tag", "committed"],
											["row", jsonObject([["doc", "d_1"]])]
										])
							),
							"committed write returns expected arm body"
						)
						return
					}
					if (outcome === "constraint422") {
						assert.equal(response.status, 422, "co-existing constraint refusal answers 422")
						assert.equal(
							writeJson(parsed.value),
							writeJson(
								jsonObject([
									["_tag", "ExpectedRefusal"],
									["code", "badNote"],
									["constraint", "note_non_empty"]
								])
							),
							"constraint refusal keeps ExpectedRefusal envelope"
						)
						return
					}
					if (status === 200) {
						assert.equal(response.status, 200, "200 unchanged arm answers 200")
						assert.equal(
							writeJson(parsed.value),
							writeJson(jsonObject([["tag", "guardArm"]])),
							"200 unchanged arm answers { tag }"
						)
						return
					}
					assert.equal(response.status, status, `4xx refused arm answers ${String(status)}`)
					assert.equal(
						writeJson(parsed.value),
						writeJson(
							jsonObject([
								["_tag", "OutcomeRefusal"],
								["code", "guardArm"]
							])
						),
						"4xx refused arm answers R1 OutcomeRefusal envelope without constraint"
					)
					assert.ok(
						isObject(parsed.value) && !parsed.value.members.has("constraint"),
						"R1 OutcomeRefusal carries no constraint field"
					)
					const directErr = new OutcomeRefusal({ status, code: "guardArm" })
					assert.equal(directErr._tag, "OutcomeRefusal", "OutcomeRefusal _tag")
				}),
		oracle: {
			kind: "specification",
			name: "authorize.write + errors.ts answer 200 { tag } on unchanged GZ006 arms, exact 4xx + R1 { _tag: 'OutcomeRefusal', code } on refused GZ006 arms, and keep ExpectedRefusal intact for constraint arms"
		},
		box: "all 48 combinations of 6 statuses x 2 commit shapes (plain, armed) x 4 outcomes (committed, preStateByRef, preStateByTag, constraint422)",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/authorize.ts",
				original:
					"arm.sqlstate === R.SqlStateCode.OutcomeArmRefused\n\t\t? new OutcomeRefusal({ status, code: arm.arm })",
				replacement:
					'arm.sqlstate === R.SqlStateCode.OutcomeArmRefused\n\t\t? new ExpectedRefusal({ status, code: arm.arm, constraint: "" })',
				why: "Answering ExpectedRefusal with empty constraint for a GZ006 arm violates R1's OutcomeRefusal envelope."
			},
			{
				file: "packages/edge/src/authorize.ts",
				original:
					"return arm.status === 200\n\t\t\t? Effect.succeed(encode(out))\n\t\t\t: Effect.fail(refusalOfArm(arm, arm.status))",
				replacement: "return Effect.succeed(encode(out))",
				why: "Treating byRef matches as 200 returns HTTP 200 { tag } instead of the declared 4xx OutcomeRefusal."
			},
			{
				file: "packages/edge/src/authorize.ts",
				original:
					'if (byTag._tag === "Some" && byTag.value.status !== 200) {\n\t\t\treturn Effect.fail(refusalOfArm(byTag.value, byTag.value.status))\n\t\t}',
				replacement:
					'if (byTag._tag === "Some" && byTag.value.status !== 200) {\n\t\t\treturn Effect.succeed(json)\n\t\t}',
				why: "Skipping the byTag refusal branch returns HTTP 200 { tag } when an arm output is matched by tag."
			},
			{
				file: "packages/edge/src/errors.ts",
				original: 'error._tag === "OutcomeRefusal"\n\t\t\t\t? error.status',
				replacement: 'error._tag === "OutcomeRefusal"\n\t\t\t\t? 409',
				why: "Hardcoding 409 breaks 403, 404, 412 and 422 OutcomeRefusal HTTP status mapping."
			}
		]
	}
)
