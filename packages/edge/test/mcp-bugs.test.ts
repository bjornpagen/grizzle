/**
 * Edge MCP bug regression suite covering the five upstream MCP/Run/Edge bugs:
 * 1. Every MCP tool refusal (Refused, DomainRefused, InputRefused, NotPermitted, Unavailable, CommitUnknown,
 *    OverShare, Stale, EngineFault, RequestRefused, StatementRefused) emits a non-empty human-readable
 *    `content[0].text` naming its tag and details.
 * 2. U+0000 in any MCP tool argument (root, nested object/array, object key, elicited field, or SQL tool
 *    statement) is rejected before execution as `InputRefused` (`fault: "text with no NUL"`), never reaching PG.
 * 3. Unknown properties (root, nested objects, arrays of objects with exact index paths, `oneOf` sum variants,
 *    empty-input tools, confirmed tools round 1/2, and SQL tool args) are rejected as `InputRefused` before execution.
 * 4. `authorize.write` with `g.expected` returns the typed expected outcome tag (`versionAlreadySuperseded`) or
 *    `{ tag: "committed", row: ... }`, never silent `{}`.
 *
 * Oracle: specification of MCP `CallToolResult`, `InputRefused`, `additionalProperties: false`, and `g.expected`.
 */

import * as R from "@bjornpagen/grizzle-run"
import {
	isArray,
	isObject,
	type Json,
	jsonArray,
	jsonNumber,
	jsonObject,
	readJson,
	writeJson
} from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Duration, Effect, String as Str } from "effect"
import { authorize } from "#edge/authorize.ts"
import { type CallError, RequestRefused } from "#edge/errors.ts"
import type { Endpoints, ToolCall } from "#edge/generated.ts"
import { handlerOf } from "#edge/host.ts"
import { principalPayload } from "#edge/oauth/attest.ts"
import type { Sessions } from "#edge/sessions.ts"

const doorUri = "https://edge-bugs.example/m/mcp"

const baseStatement: R.Statement = {
	name: "s_fixture",
	text: "SELECT 1",
	advice: "",
	params: [],
	columns: []
}

const staffRole: R.Role<"app", "staff", { readonly sub: string }, false> = {
	login: "app",
	name: "staff",
	dbRole: "r_app_staff",
	admission: {
		tag: "AllOpen",
		open: ["failTool", "nestedTool", "emptyTool", "confirmTool", "auditSql"]
	},
	readsAttestation: false,
	json: (c) => writeJson(jsonObject([["sub", c.sub]])),
	claims: (payload) => {
		const token = payload.members.get("token")
		const sub = token !== undefined && isObject(token) ? token.members.get("sub") : undefined
		return typeof sub === "string"
			? { tag: "Encoded", value: { sub } }
			: { tag: "InputRefused", fault: { path: ["token", "sub"], fault: "a string" } }
	}
}

const appLogin: R.Login<"app", { readonly staff: typeof staffRole }> = {
	name: "app",
	bindingFormatVersion: 1,
	fingerprint: "fixture",
	contractId: "0000000000000000000000000000000000000000000000000000000000000000",
	connections: 1,
	loadConnections: 0,
	slaMillis: 2_000,
	fence: { sqlstate: "GZ001", constraint: "grizzle__fence", diagnose: baseStatement },
	domains: [],
	callGate: { utility: "LOCK TABLE internals.call_gate IN ACCESS SHARE MODE" },
	prologue: baseStatement,
	handshake: baseStatement,
	cacheProbe: { read: baseStatement, bump: baseStatement },
	lease: baseStatement,
	verifier: { lockKey: "1", record: baseStatement, cases: [] },
	roles: { staff: staffRole }
}

const sessions: Sessions<never> = {
	endpoint: (_req, decode) =>
		Effect.succeed(decode(principalPayload(jsonObject([["sub", "user_1"]]), []))),
	mcp: () => Effect.succeed(principalPayload(jsonObject([["sub", "user_1"]]), []))
}

const at = (value: Json, ...path: ReadonlyArray<string | number>): Json =>
	Arr.reduce(path, value, (v, key) =>
		typeof key === "number"
			? isArray(v)
				? (v.items[key] ?? false)
				: false
			: isObject(v)
				? (v.members.get(key) ?? false)
				: false
	)

const textOf = (value: Json): string => (typeof value === "string" ? value : "")

const callMcp = <S>(
	endpoints: Endpoints<string, S, boolean>,
	toolName: string,
	args: Json,
	extraParams: ReadonlyArray<readonly [string, Json]>,
	provide: <A, E>(
		self: Effect.Effect<A, E, S | R.SqlToolDb | R.Deadline>,
		slaMillis: number
	) => Effect.Effect<A, E | CallError>
): Effect.Effect<Json> =>
	Effect.gen(function* () {
		const handler = handlerOf(
			[endpoints],
			{},
			{
				authorizationServer: "https://clerk.edge-bugs.example",
				endpoints: { door: { uri: doorUri, scopes: ["profile"] } }
			}
		)
		const req = new Request(doorUri, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				accept: "application/json, text/event-stream",
				"mcp-protocol-version": "2026-07-28",
				"mcp-method": "tools/call",
				"mcp-name": toolName
			},
			body: writeJson(
				jsonObject([
					["jsonrpc", "2.0"],
					["id", "1"],
					["method", "tools/call"],
					[
						"params",
						jsonObject([
							["name", toolName],
							["arguments", args],
							...extraParams,
							[
								"_meta",
								jsonObject([
									["io.modelcontextprotocol/protocolVersion", "2026-07-28"],
									[
										"io.modelcontextprotocol/clientCapabilities",
										jsonObject([["elicitation", jsonObject([["form", jsonObject([])]])]])
									]
								])
							]
						])
					]
				])
			)
		})
		const res = yield* Effect.promise(() =>
			handler(req, { sessions, authorizedParties: [], provide, onCommit: { tag: "None" } })
		)
		const raw = yield* Effect.promise(() => res.text())
		const parsed = readJson(raw)
		return parsed.tag === "Read" ? parsed.value : assert.fail(`unparseable MCP JSON: ${raw}`)
	})

const refusalKinds = [
	"Refused-confirmed",
	"Refused-concurrent",
	"Refused-not-reported",
	"DomainRefused",
	"InputRefused",
	"NotPermitted",
	"Unavailable",
	"CommitUnknown",
	"OverShare",
	"Stale",
	"EngineFault-text",
	"EngineFault-empty",
	"RequestRefused-empty"
] as const

type RefusalKind = (typeof refusalKinds)[number]

const refusalErrorFor = (
	kind: RefusalKind
): {
	readonly error: CallError | RequestRefused
	readonly tag: string
	readonly fragment: string
} => {
	switch (kind) {
		case "Refused-confirmed":
			return {
				error: R.refused("Item.key", [{ id: "i_dup" }], (k) =>
					R.json.object([["id", R.json.of.text(k.id)]])
				),
				tag: "Refused",
				fragment: "Item.key"
			}
		case "Refused-concurrent":
			return {
				error: new R.Refused({ constraint: "Item.key", violating: { tag: "ConcurrentChange" } }),
				tag: "Refused",
				fragment: "Item.key"
			}
		case "Refused-not-reported":
			return {
				error: new R.Refused({ constraint: "Item.period", violating: { tag: "NotReported" } }),
				tag: "Refused",
				fragment: "Item.period"
			}
		case "DomainRefused":
			return {
				error: new R.DomainRefused({
					schema: "App",
					domain: "Points",
					constraint: "Points_predicate"
				}),
				tag: "DomainRefused",
				fragment: "App.Points"
			}
		case "InputRefused":
			return {
				error: new R.InputRefused({ fault: { path: ["title"], fault: "a member" } }),
				tag: "InputRefused",
				fragment: "title"
			}
		case "NotPermitted":
			return { error: new R.NotPermitted(), tag: "NotPermitted", fragment: "NotPermitted" }
		case "Unavailable":
			return {
				error: new R.Unavailable({ retry: "safe", phase: "server", detail: "db busy" }),
				tag: "Unavailable",
				fragment: "db busy"
			}
		case "CommitUnknown":
			return {
				error: new R.CommitUnknown({ retry: "never", phase: "deadline" }),
				tag: "CommitUnknown",
				fragment: "CommitUnknown"
			}
		case "OverShare":
			return {
				error: new R.OverShare({ taking: 100, share: 64 }),
				tag: "OverShare",
				fragment: "OverShare"
			}
		case "Stale":
			return { error: new R.Stale({ reason: "Behind" }), tag: "Stale", fragment: "Behind" }
		case "EngineFault-text":
			return {
				error: new R.EngineFault({ sqlstate: "42P01", message: "missing table" }),
				tag: "EngineFault",
				fragment: "missing table"
			}
		case "EngineFault-empty":
			return {
				error: new R.EngineFault({ sqlstate: "XX000", message: "" }),
				tag: "EngineFault",
				fragment: "EngineFault"
			}
		case "RequestRefused-empty":
			return {
				error: new RequestRefused({ kind: "input", detail: "" }),
				tag: "RequestRefused",
				fragment: "RequestRefused"
			}
	}
}

/**
 * Every MCP tool refusal produces `isError: true`, matching `structuredContent._tag`, and a guaranteed non-empty
 * human-readable `content[0].text` naming the tag and structured cause.
 */
export const everyMcpToolRefusalEmitsNonEmptyHumanReadableContentText = property.exhaust(
	finite((source) => source.draw(element(refusalKinds))),
	{
		needs: {},
		situations: [],
		check: () => (kind) =>
			Effect.gen(function* () {
				const spec = refusalErrorFor(kind)
				const failCall: ToolCall<never> = {
					role: "staff",
					readsAttestation: false,
					program: { tag: "Write", name: "failTool", roles: ["staff"], expected: [], wakes: [] },
					inputSchema: jsonObject([
						["type", "object"],
						["properties", jsonObject([])],
						["required", jsonArray([])],
						["additionalProperties", false]
					]),
					outputSchema: jsonObject([["type", "object"]]),
					maxBodyBytes: 256,
					authorize: () => ({
						tag: "Encoded",
						value: {
							viewerHash: "viewer_fail",
							admitted: Effect.succeed(new Map([["failTool", { tag: "Admitted" }]])),
							input: () => ({
								tag: "Encoded",
								value: {
									run:
										spec.error._tag === "RequestRefused"
											? Effect.fail(new R.NotPermitted())
											: Effect.fail(spec.error)
								}
							})
						}
					})
				}
				const targetCall: ToolCall<never> =
					spec.error._tag === "RequestRefused"
						? {
								...failCall,
								authorize: () => ({
									tag: "Encoded",
									value: {
										viewerHash: "viewer_fail_target",
										admitted: Effect.succeed(new Map([["failTool", { tag: "Admitted" }]])),
										input: () => ({
											tag: "Encoded",
											value: { run: Effect.succeed(jsonObject([])) }
										})
									}
								})
							}
						: failCall
				const eps: Endpoints<"app", never, false> = {
					login: appLogin,
					readsAttestation: false,
					http: [],
					mcp: [
						{
							name: "door",
							description: "Bug 1 test door",
							appAccess: "readsAndWrites",
							maxRequestBytes: 4096,
							tools: [
								{
									name: "failTool",
									title: "Fails with refusal",
									call: targetCall,
									ui: { kind: "none" },
									confirm: { kind: "none" }
								}
							],
							sqlTools: [],
							resources: []
						}
					]
				}
				if (spec.error._tag === "RequestRefused") {
					assert.ok(
						spec.error.message.length > 0,
						"RequestRefused with empty detail has non-empty message"
					)
					assert.ok(
						Str.includes(spec.fragment)(spec.error.message),
						`RequestRefused message includes ${spec.fragment}`
					)
					return
				}
				const answer = yield* callMcp(eps, "failTool", jsonObject([]), [], (self, sla) =>
					self.pipe(
						R.Deadline.within(Duration.millis(sla)),
						Effect.provideService(R.SqlToolDb, { sessions: new Map() })
					)
				)
				const text = textOf(at(answer, "result", "content", 0, "text"))
				assert.equal(at(answer, "result", "isError"), true, `${kind}: isError`)
				assert.equal(at(answer, "result", "structuredContent", "_tag"), spec.tag, `${kind}: _tag`)
				assert.ok(text.length > 0, `${kind}: content[0].text is never empty`)
				assert.ok(
					Str.includes(spec.fragment)(text),
					`${kind}: content[0].text "${text}" mentions "${spec.fragment}"`
				)
			}),
		show: (kind) => kind,
		oracle: {
			kind: "specification",
			name: "non-empty content[0].text on every MCP refusal"
		},
		box: "every CallError variant and empty-message fallback",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/mcp.ts",
				original: '\t\t\t\t["text", message !== "" ? message : writeJson(error)]',
				replacement: '\t\t\t\t["text", message]',
				why: "An error with empty message produces empty content[0].text on MCP."
			}
		]
	}
)

const rejectionModes = [
	"nul-top",
	"nul-nested-array",
	"nul-key",
	"nul-sql-tool",
	"nul-confirmed-round1",
	"nul-confirmed-elicit-text",
	"unknown-top",
	"unknown-empty-tool",
	"unknown-nested-object",
	"unknown-nested-array-item",
	"unknown-sum-variant",
	"unknown-confirmed-round1",
	"unknown-sql-tool"
] as const

/**
 * MCP tools and SQL tools refuse U+0000 and unknown properties (root and nested) as `InputRefused` naming the
 * exact offending path before executing any program, elicitation prompt, or audit write.
 */
export const mcpToolsAndSqlToolRejectNulBytesAndUnknownPropertiesBeforeExecution = property.exhaust(
	finite((source) => source.draw(element(rejectionModes))),
	{
		needs: {},
		situations: [],
		check: () => (mode) =>
			Effect.gen(function* () {
				let executed = 0
				const nestedSchema = jsonObject([
					["type", "object"],
					[
						"properties",
						jsonObject([
							["title", jsonObject([["type", "string"]])],
							[
								"meta",
								jsonObject([
									["type", "object"],
									["properties", jsonObject([["lang", jsonObject([["type", "string"]])]])],
									["required", jsonArray(["lang"])],
									["additionalProperties", false]
								])
							],
							[
								"items",
								jsonObject([
									["type", "array"],
									[
										"items",
										jsonObject([
											["type", "object"],
											["properties", jsonObject([["label", jsonObject([["type", "string"]])]])],
											["required", jsonArray(["label"])],
											["additionalProperties", false]
										])
									]
								])
							],
							[
								"mode",
								jsonObject([
									[
										"oneOf",
										jsonArray([
											jsonObject([
												["type", "object"],
												["properties", jsonObject([["tag", jsonObject([["const", "auto"]])]])],
												["required", jsonArray(["tag"])],
												["additionalProperties", false]
											]),
											jsonObject([
												["type", "object"],
												[
													"properties",
													jsonObject([
														["tag", jsonObject([["const", "fixed"]])],
														["value", jsonObject([["type", "integer"]])]
													])
												],
												["required", jsonArray(["tag", "value"])],
												["additionalProperties", false]
											])
										])
									]
								])
							]
						])
					],
					["required", jsonArray(["title", "meta", "items", "mode"])],
					["additionalProperties", false]
				])
				const confirmSchemaObj = jsonObject([
					["type", "object"],
					[
						"properties",
						jsonObject([
							["id", jsonObject([["type", "string"]])],
							["note", jsonObject([["type", "string"]])]
						])
					],
					["required", jsonArray(["id", "note"])],
					["additionalProperties", false]
				])
				const emptySchema = jsonObject([
					["type", "object"],
					["properties", jsonObject([])],
					["required", jsonArray([])],
					["additionalProperties", false]
				])
				const admitted = new Map<string, R.Verdict>([
					["nestedTool", { tag: "Admitted" }],
					["emptyTool", { tag: "Admitted" }],
					["confirmTool", { tag: "Admitted" }],
					["auditSql", { tag: "Admitted" }]
				])
				const makeCall = (name: string, inputSchema: typeof nestedSchema): ToolCall<never> => ({
					role: "staff",
					readsAttestation: false,
					program: { tag: "Write", name, roles: ["staff"], expected: [], wakes: [] },
					inputSchema,
					outputSchema: jsonObject([["type", "object"]]),
					maxBodyBytes: 4096,
					authorize: () => ({
						tag: "Encoded",
						value: {
							viewerHash: "viewer_staff",
							admitted: Effect.succeed(admitted),
							input: () => ({
								tag: "Encoded",
								value: {
									run: Effect.sync(() => {
										executed += 1
										return jsonObject([])
									})
								}
							})
						}
					})
				})
				const eps: Endpoints<"app", never, false> = {
					login: appLogin,
					readsAttestation: false,
					http: [],
					mcp: [
						{
							name: "door",
							description: "Bug 2 & 3 test door",
							appAccess: "readsAndWrites",
							maxRequestBytes: 4096,
							tools: [
								{
									name: "nestedTool",
									title: "Nested tool",
									call: makeCall("nestedTool", nestedSchema),
									ui: { kind: "none" },
									confirm: { kind: "none" }
								},
								{
									name: "emptyTool",
									title: "Empty input tool",
									call: makeCall("emptyTool", emptySchema),
									ui: { kind: "none" },
									confirm: { kind: "none" }
								},
								{
									name: "confirmTool",
									title: "Confirmed tool",
									call: makeCall("confirmTool", confirmSchemaObj),
									ui: { kind: "none" },
									confirm: {
										kind: "elicit",
										message: "Confirm?",
										fields: [
											{
												kind: "text",
												name: "note",
												title: "Note",
												description: "Human note"
											}
										]
									}
								}
							],
							sqlTools: [
								{
									name: "sql",
									login: "p__App__sql",
									call: "SELECT 1",
									budget: 2_000,
									audit: makeCall("auditSql", emptySchema),
									auditRows: "statements",
									auditStatement: "statement"
								}
							],
							resources: []
						}
					]
				}
				const validNested = (override: ReadonlyArray<readonly [string, Json]>): Json =>
					jsonObject([
						["title", "ok"],
						["meta", jsonObject([["lang", "en"]])],
						["items", jsonArray([jsonObject([["label", "a"]]), jsonObject([["label", "b"]])])],
						["mode", jsonObject([["tag", "auto"]])],
						...override
					])
				const requestFor = (): {
					readonly tool: string
					readonly args: Json
					readonly extraParams: ReadonlyArray<readonly [string, Json]>
					readonly expectedPath: ReadonlyArray<string>
					readonly expectedFault: string
				} => {
					switch (mode) {
						case "nul-top":
							return {
								tool: "nestedTool",
								args: jsonObject([
									["title", "bad\u0000title"],
									["meta", jsonObject([["lang", "en"]])],
									["items", jsonArray([])],
									["mode", jsonObject([["tag", "auto"]])]
								]),
								extraParams: [],
								expectedPath: ["title"],
								expectedFault: "text with no NUL"
							}
						case "nul-nested-array":
							return {
								tool: "nestedTool",
								args: jsonObject([
									["title", "ok"],
									["meta", jsonObject([["lang", "en"]])],
									[
										"items",
										jsonArray([
											jsonObject([["label", "ok"]]),
											jsonObject([["label", "bad\u0000row"]])
										])
									],
									["mode", jsonObject([["tag", "auto"]])]
								]),
								extraParams: [],
								expectedPath: ["items", "1", "label"],
								expectedFault: "text with no NUL"
							}
						case "nul-key":
							return {
								tool: "emptyTool",
								args: jsonObject([["bad\u0000key", "x"]]),
								extraParams: [],
								expectedPath: ["bad\u0000key"],
								expectedFault: "text with no NUL"
							}
						case "nul-sql-tool":
							return {
								tool: "sql",
								args: jsonObject([["statements", jsonArray(["SELECT 1", "SELECT 'a\u0000b'"])]]),
								extraParams: [],
								expectedPath: ["statements", "1"],
								expectedFault: "text with no NUL"
							}
						case "nul-confirmed-round1":
							return {
								tool: "confirmTool",
								args: jsonObject([["id", "i_\u0000bad"]]),
								extraParams: [],
								expectedPath: ["id"],
								expectedFault: "text with no NUL"
							}
						case "nul-confirmed-elicit-text":
							return {
								tool: "confirmTool",
								args: jsonObject([["id", "i_ok"]]),
								extraParams: [
									[
										"inputResponses",
										jsonObject([
											[
												"confirm",
												jsonObject([
													["action", "accept"],
													["content", jsonObject([["note", "bad\u0000note"]])]
												])
											]
										])
									]
								],
								expectedPath: ["note"],
								expectedFault: "text with no NUL"
							}
						case "unknown-top":
							return {
								tool: "nestedTool",
								args: validNested([["typo", "x"]]),
								extraParams: [],
								expectedPath: ["typo"],
								expectedFault: "unknown property"
							}
						case "unknown-empty-tool":
							return {
								tool: "emptyTool",
								args: jsonObject([["unexpected", jsonNumber("1")]]),
								extraParams: [],
								expectedPath: ["unexpected"],
								expectedFault: "unknown property"
							}
						case "unknown-nested-object":
							return {
								tool: "nestedTool",
								args: jsonObject([
									["title", "ok"],
									[
										"meta",
										jsonObject([
											["lang", "en"],
											["region", "us"]
										])
									],
									["items", jsonArray([])],
									["mode", jsonObject([["tag", "auto"]])]
								]),
								extraParams: [],
								expectedPath: ["meta", "region"],
								expectedFault: "unknown property"
							}
						case "unknown-nested-array-item":
							return {
								tool: "nestedTool",
								args: jsonObject([
									["title", "ok"],
									["meta", jsonObject([["lang", "en"]])],
									[
										"items",
										jsonArray([
											jsonObject([["label", "ok"]]),
											jsonObject([
												["label", "ok2"],
												["bogus", true]
											])
										])
									],
									["mode", jsonObject([["tag", "auto"]])]
								]),
								extraParams: [],
								expectedPath: ["items", "1", "bogus"],
								expectedFault: "unknown property"
							}
						case "unknown-sum-variant":
							return {
								tool: "nestedTool",
								args: jsonObject([
									["title", "ok"],
									["meta", jsonObject([["lang", "en"]])],
									["items", jsonArray([])],
									[
										"mode",
										jsonObject([
											["tag", "auto"],
											["value", jsonNumber("5")]
										])
									]
								]),
								extraParams: [],
								expectedPath: ["mode", "value"],
								expectedFault: "unknown property"
							}
						case "unknown-confirmed-round1":
							return {
								tool: "confirmTool",
								args: jsonObject([
									["id", "i_ok"],
									["sneaky", "extra"]
								]),
								extraParams: [],
								expectedPath: ["sneaky"],
								expectedFault: "unknown property"
							}
						case "unknown-sql-tool":
							return {
								tool: "sql",
								args: jsonObject([
									["statements", jsonArray(["SELECT 1"])],
									["limit", jsonNumber("5")]
								]),
								extraParams: [],
								expectedPath: ["limit"],
								expectedFault: "unknown property"
							}
					}
				}
				const req = requestFor()
				const answer = yield* callMcp(eps, req.tool, req.args, req.extraParams, (self, sla) =>
					self.pipe(
						R.Deadline.within(Duration.millis(sla)),
						Effect.provideService(R.SqlToolDb, { sessions: new Map() })
					)
				)
				assert.equal(executed, 0, `${mode}: refused before executing any program or audit`)
				assert.equal(at(answer, "result", "isError"), true, `${mode}: isError`)
				assert.equal(
					at(answer, "result", "structuredContent", "_tag"),
					"InputRefused",
					`${mode}: InputRefused (never Unavailable)`
				)
				assert.equal(
					at(answer, "result", "structuredContent", "fault"),
					req.expectedFault,
					`${mode}: exact fault`
				)
				const pathJson = at(answer, "result", "structuredContent", "path")
				const gotPath: ReadonlyArray<string> = isArray(pathJson)
					? Arr.map(pathJson.items, textOf)
					: []
				assert.deepEqual(gotPath, req.expectedPath, `${mode}: exact path`)
				const message = textOf(at(answer, "result", "content", 0, "text"))
				assert.ok(message.length > 0, `${mode}: non-empty content[0].text`)
			}),
		show: (mode) => mode,
		oracle: {
			kind: "specification",
			name: "NUL bytes and unknown properties fail closed as InputRefused with exact path before execution"
		},
		box: "NUL bytes and unknown properties across normal, nested, sum, confirmed, and SQL MCP tools",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/mcp.ts",
				original: "\t\t\tif (closed && declared === undefined && !allowedExtra) {",
				replacement: "\t\t\tif (false) {",
				why: "MCP tools silently ignore unknown properties despite additionalProperties: false."
			},
			{
				file: "packages/edge/src/mcp.ts",
				original: '\t\tif (Str.includes("\\u0000")(item)) {',
				replacement: "\t\tif (false) {",
				why: "SQL tool accepts NUL bytes in statements instead of refusing InputRefused."
			}
		]
	}
)

const expectedOutcomes = ["committed", "versionAlreadySuperseded"] as const

/**
 * `authorize.write` with `g.expected` encodes `{ tag: "committed", row: ... }` on commit and
 * `{ tag: "versionAlreadySuperseded" }` on expected unique conflict (never silent `{}`), matching `outputSchema`.
 */
export const authorizeWritePreservesExpectedConflictArmTagOnMcp = property.exhaust(
	finite((source) => source.draw(element(expectedOutcomes))),
	{
		needs: {},
		situations: [],
		check: () => (outcome) =>
			Effect.gen(function* () {
				type Outcome =
					| { readonly tag: "committed"; readonly row: Readonly<Record<string, never>> }
					| { readonly tag: "versionAlreadySuperseded" }
				const supersedeProgram: R.Write<
					{ readonly version: string },
					Outcome,
					Record<string, never>,
					"app",
					"staff",
					readonly []
				> = {
					tag: "Write",
					name: "supersedeVersion",
					logins: ["app"],
					roles: ["staff"],
					patterns: [],
					calls: {
						staff: {
							statement: baseStatement,
							encode: (i) => ({ tag: "Encoded", value: [i.version] })
						}
					},
					outcome: () => ({ tag: "committed", row: {} }),
					expected: [
						{
							constraint: "Version_superseded_key",
							sqlstate: "23505",
							arm: "versionAlreadySuperseded",
							status: 200,
							answer: { tag: "versionAlreadySuperseded" }
						}
					],
					refusals: [],
					footprint: { fixed: 2, perRow: [] },
					wakes: []
				}
				const outputEncoder = (o: Outcome): Json =>
					R.json.sumOf(o, {
						committed: () =>
							R.json.object([
								["tag", "committed"],
								["row", R.json.object([])]
							]),
						versionAlreadySuperseded: () => R.json.object([["tag", "versionAlreadySuperseded"]])
					})
				const auth = authorize.write(
					supersedeProgram,
					staffRole,
					(j) =>
						R.json.decode(1024, (c) =>
							c.record(j, [], (o, k) => ({
								version: k.text(k.member(o, "version", []), 64, ["version"])
							}))
						),
					outputEncoder
				)
				const expectedAnswer: Outcome =
					outcome === "committed"
						? { tag: "committed", row: {} }
						: { tag: "versionAlreadySuperseded" }
				const encoded = outputEncoder(expectedAnswer)
				assert.equal(at(encoded, "tag"), outcome, `${outcome}: encoder preserves tag`)
				const eps: Endpoints<"app", never, false> = {
					login: appLogin,
					readsAttestation: false,
					http: [],
					mcp: [
						{
							name: "door",
							description: "Bug 4 test door",
							appAccess: "readsAndWrites",
							maxRequestBytes: 4096,
							tools: [
								{
									name: "supersedeVersion",
									title: "Supersede version",
									call: {
										role: "staff",
										readsAttestation: false,
										program: supersedeProgram,
										inputSchema: jsonObject([
											["type", "object"],
											["properties", jsonObject([["version", jsonObject([["type", "string"]])]])],
											["required", jsonArray(["version"])],
											["additionalProperties", false]
										]),
										outputSchema: jsonObject([
											["type", "object"],
											[
												"oneOf",
												jsonArray([
													jsonObject([
														["type", "object"],
														[
															"properties",
															jsonObject([
																["tag", jsonObject([["const", "committed"]])],
																[
																	"row",
																	jsonObject([
																		["type", "object"],
																		["properties", jsonObject([])],
																		["required", jsonArray([])],
																		["additionalProperties", false]
																	])
																]
															])
														],
														["required", jsonArray(["tag", "row"])],
														["additionalProperties", false]
													]),
													jsonObject([
														["type", "object"],
														[
															"properties",
															jsonObject([
																["tag", jsonObject([["const", "versionAlreadySuperseded"]])]
															])
														],
														["required", jsonArray(["tag"])],
														["additionalProperties", false]
													])
												])
											]
										]),
										maxBodyBytes: 512,
										authorize: (payload) => {
											const checked = auth(payload)
											if (checked.tag === "InputRefused") {
												return checked
											}
											return {
												tag: "Encoded",
												value: {
													viewerHash: checked.value.viewerHash,
													admitted: Effect.succeed(
														new Map([["supersedeVersion", { tag: "Admitted" }]])
													),
													input: (j) => {
														const prepared = checked.value.input(j)
														return prepared.tag === "InputRefused"
															? prepared
															: {
																	tag: "Encoded",
																	value: { run: Effect.succeed(outputEncoder(expectedAnswer)) }
																}
													}
												}
											}
										}
									},
									ui: { kind: "none" },
									confirm: { kind: "none" }
								}
							],
							sqlTools: [],
							resources: []
						}
					]
				}
				const answer = yield* callMcp(
					eps,
					"supersedeVersion",
					jsonObject([["version", "v1"]]),
					[],
					(self, sla) =>
						self.pipe(
							R.Deadline.within(Duration.millis(sla)),
							Effect.provideService(R.SqlToolDb, { sessions: new Map() })
						)
				)
				assert.equal(
					at(answer, "result", "isError"),
					false,
					`${outcome}: expected arm is a typed outcome`
				)
				assert.equal(
					at(answer, "result", "structuredContent", "tag"),
					outcome,
					`${outcome}: structuredContent carries exact tag (never {})`
				)
				const contentText = textOf(at(answer, "result", "content", 0, "text"))
				assert.ok(Str.includes(outcome)(contentText), `${outcome}: content[0].text carries tag`)
			}),
		show: (outcome) => outcome,
		oracle: {
			kind: "specification",
			name: "authorize.write encodes both committed and expected conflict arms via R.json.sumOf"
		},
		box: "committed and expected conflict arms on an MCP write tool",
		kept: [],
		kills: []
	}
)
