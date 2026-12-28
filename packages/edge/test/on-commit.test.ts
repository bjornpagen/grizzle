/**
 * Post-commit `onCommit` hook (`packages/edge/src/commit.ts`, `host.ts` `answersOf`/`handlerOf`, `mount.ts`):
 * - Fires ONLY when an HTTP `Write` endpoint commits (`expected: []` or `{ tag: "committed", row }` with `u.readBack`),
 *   scheduled via `ctx.waitUntil` (non-blocking: HTTP response returns before `onCommit` settles, 0 extra DB round trips).
 * - Delivers exact `{ login, role, program, method, path, input, output, principal }`, `env`, and `ctx` identically
 *   through both Web `handlerOf` (`worker.fetch`) and direct `answersOf` dispatch.
 * - Fires 0 times on rolled-back `200` expected arms, `409`/`412` expected refusals, unexpected `Refused`,
 *   `401`/`403`/`400` request/input refusals, and `GET` reads.
 * - Catches and logs any failure or defect inside `ctx.waitUntil` without breaking the committed HTTP response or
 *   leaking an unhandled Promise rejection.
 *
 * Oracle: specification of `CommitHook`, `CommittedWrite`, `commitSinkOf`, `writeCommitted`, `answersOf`, and `handlerOf`.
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
import { Array as Arr, Context, Deferred, Duration, Effect, String as Str } from "effect"
import { authorize } from "#edge/authorize.ts"
import { type CommitHook, type CommittedWrite, commitSinkOf, writeCommitted } from "#edge/commit.ts"
import { type CallError, RequestRefused } from "#edge/errors.ts"
import type { Endpoints } from "#edge/generated.ts"
import { answersOf, respondingWith } from "#edge/host.ts"
import { principalPayload } from "#edge/oauth/attest.ts"
import type { WorkerContext } from "#edge/runtime.ts"
import type { Sessions } from "#edge/sessions.ts"

const dispatches = ["fetch", "direct"] as const

const scenarios = [
	"committedBareWrite",
	"committedExpectedWrite",
	"rolledBack200Expected",
	"rolledBack409Expected",
	"rolledBack412Expected",
	"unexpectedRefused",
	"unauthenticated401",
	"forbidden403",
	"inputRefused400",
	"getRead"
] as const

type Scenario = (typeof scenarios)[number]

const faultKinds = ["defect", "syncThrow", "asyncDefect"] as const

const stmt = (name: string): R.Statement => ({
	name,
	text: "SELECT 1",
	advice: "",
	params: [],
	columns: []
})

const writerRole: R.Role<"app", "writer", { readonly sub: string }, false> = {
	login: "app",
	name: "writer",
	dbRole: "r_app_writer",
	admission: { tag: "AllOpen", open: ["saveBare", "saveDraft", "readDoc"] },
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

const appLogin: R.Login<"app", { readonly writer: typeof writerRole }> = {
	name: "app",
	bindingFormatVersion: 1,
	fingerprint: "on-commit-test",
	contractId: "0000000000000000000000000000000000000000000000000000000000000000",
	connections: 4,
	loadConnections: 0,
	slaMillis: 2_000,
	fence: { sqlstate: "GZ001", constraint: "grizzle__fence", diagnose: stmt("s_diagnose") },
	domains: [],
	callGate: { utility: "LOCK TABLE internals.call_gate IN ACCESS SHARE MODE" },
	prologue: stmt("s_prologue"),
	handshake: stmt("s_handshake"),
	cacheProbe: { read: stmt("s_probe_read"), bump: stmt("s_probe_bump") },
	lease: stmt("s_lease"),
	verifier: { lockKey: "1", record: stmt("s_verify"), cases: [] },
	roles: { writer: writerRole }
}

const emptyResources = {
	authorizationServer: "https://clerk.on-commit.example",
	endpoints: {}
} as const

type QuerySession = Context.Service.Shape<ReturnType<typeof R.QueryDb.of<"app">>>

const bareStmt = stmt("s_save_bare")
const draftStmt = stmt("s_save_draft")
const readStmt = stmt("s_read_doc")

const saveBareProgram: R.Write<
	{ readonly doc: string },
	{ readonly saved: ReadonlyArray<{ readonly doc: string }> },
	Record<string, never>,
	"app",
	"writer",
	readonly []
> = {
	tag: "Write",
	name: "saveBare",
	logins: ["app"],
	roles: ["writer"],
	patterns: [],
	calls: {
		writer: {
			statement: bareStmt,
			encode: (i) => ({ tag: "Encoded", value: [i.doc] })
		}
	},
	outcome: () => ({ saved: [{ doc: "d_bare" }] }),
	expected: [],
	refusals: [],
	footprint: { fixed: 2, perRow: [] },
	wakes: []
}

type DraftOutcome =
	| { readonly tag: "committed"; readonly row: { readonly rev: string } }
	| { readonly tag: "alreadyExists" }
	| { readonly tag: "duplicateCode" }
	| { readonly tag: "staleDraft" }

const draftExpectedArm = (
	constraint: string,
	sqlstate: R.RefusalSqlState,
	arm: "alreadyExists" | "duplicateCode" | "staleDraft",
	status: R.ExpectedStatus
): R.ExpectedArm<DraftOutcome> => ({
	constraint,
	sqlstate,
	arm,
	status,
	answer: { tag: arm }
})

const saveDraftProgram: R.Write<
	{ readonly doc: string; readonly title: string },
	DraftOutcome,
	{ readonly "App.other": { readonly doc: string } },
	"app",
	"writer",
	readonly []
> = {
	tag: "Write",
	name: "saveDraft",
	logins: ["app"],
	roles: ["writer"],
	patterns: [],
	calls: {
		writer: {
			statement: draftStmt,
			encode: (i) => ({ tag: "Encoded", value: [i.doc, i.title] })
		}
	},
	outcome: () => ({ tag: "committed", row: { rev: "rev_42" } }),
	expected: [
		draftExpectedArm("draft_slug_key", "23505", "alreadyExists", 200),
		draftExpectedArm("draft_code_key", "23505", "duplicateCode", 409),
		draftExpectedArm("stale_draft_law", "23514", "staleDraft", 412)
	],
	refusals: [
		{
			sqlstate: "23505",
			constraint: "draft_other_key",
			id: "App.other",
			violating: { tag: "Detail", decode: () => [{ doc: "d_1" }] },
			keyJson: (k) => jsonObject([["doc", k.doc]])
		}
	],
	footprint: { fixed: 2, perRow: [] },
	wakes: []
}

const readDocProgram: R.Read<{ readonly doc: string }, { readonly doc: string }, "app", "writer"> =
	{
		tag: "Read",
		name: "readDoc",
		logins: ["app"],
		roles: ["writer"],
		patterns: [],
		prepared: {
			statement: readStmt,
			encode: (i) => ({ tag: "Encoded", value: [i.doc] })
		},
		gate: { tag: "Ungated" },
		cardinality: "One",
		children: [],
		decode: () => ({ doc: "d_1" })
	}

const endpoints: Endpoints<"app", R.QueryDb<"app"> | R.Deadline | R.SqlToolDb, false> = {
	login: appLogin,
	readsAttestation: false,
	http: [
		{
			method: "POST",
			path: "/bare",
			segments: [{ kind: "literal", text: "bare" }],
			query: [],
			status: 200,
			body: "json",
			cache: { kind: "noStore" },
			ifMatch: { kind: "none" },
			role: "writer",
			readsAttestation: false,
			program: saveBareProgram,
			inputSchema: jsonObject([
				["type", "object"],
				["properties", jsonObject([["doc", jsonObject([["type", "string"]])]])],
				["required", jsonArray(["doc"])],
				["additionalProperties", false]
			]),
			outputSchema: jsonObject([["type", "object"]]),
			maxBodyBytes: 512,
			authorize: authorize.write(
				saveBareProgram,
				writerRole,
				(j) =>
					R.json.decode(512, (c) =>
						c.record(j, [], (o, k) => ({
							doc: k.text(k.member(o, "doc", []), 64, ["doc"])
						}))
					),
				(o) =>
					R.json.object([
						["saved", R.json.list(Arr.map(o.saved, (row) => R.json.object([["doc", row.doc]])))]
					])
			)
		},
		{
			method: "POST",
			path: "/docs/{doc}/draft",
			segments: [
				{ kind: "literal", text: "docs" },
				{ kind: "member", name: "doc", json: "string" },
				{ kind: "literal", text: "draft" }
			],
			query: [],
			status: 200,
			body: "json",
			cache: { kind: "noStore" },
			ifMatch: { kind: "none" },
			role: "writer",
			readsAttestation: false,
			program: saveDraftProgram,
			inputSchema: jsonObject([
				["type", "object"],
				[
					"properties",
					jsonObject([
						["doc", jsonObject([["type", "string"]])],
						["title", jsonObject([["type", "string"]])]
					])
				],
				["required", jsonArray(["doc", "title"])],
				["additionalProperties", false]
			]),
			outputSchema: jsonObject([["type", "object"]]),
			maxBodyBytes: 512,
			authorize: authorize.write(
				saveDraftProgram,
				writerRole,
				(j) =>
					R.json.decode(512, (c) =>
						c.record(j, [], (o, k) => ({
							doc: k.text(k.member(o, "doc", []), 64, ["doc"]),
							title: k.text(k.member(o, "title", []), 64, ["title"])
						}))
					),
				(o) =>
					R.json.sumOf(o, {
						committed: (a) =>
							R.json.object([
								["tag", "committed"],
								["row", R.json.object([["rev", a.row.rev]])]
							]),
						alreadyExists: () => R.json.object([["tag", "alreadyExists"]]),
						duplicateCode: () => R.json.object([["tag", "duplicateCode"]]),
						staleDraft: () => R.json.object([["tag", "staleDraft"]])
					})
			)
		},
		{
			method: "GET",
			path: "/docs/{doc}",
			segments: [
				{ kind: "literal", text: "docs" },
				{ kind: "member", name: "doc", json: "string" }
			],
			query: [],
			status: 200,
			body: "none",
			cache: { kind: "noCache" },
			ifMatch: { kind: "none" },
			role: "writer",
			readsAttestation: false,
			program: readDocProgram,
			inputSchema: jsonObject([
				["type", "object"],
				["properties", jsonObject([["doc", jsonObject([["type", "string"]])]])],
				["required", jsonArray(["doc"])],
				["additionalProperties", false]
			]),
			outputSchema: jsonObject([["type", "object"]]),
			maxBodyBytes: 512,
			authorize: authorize.read(
				readDocProgram,
				writerRole,
				(j) =>
					R.json.decode(512, (c) =>
						c.record(j, [], (o, k) => ({
							doc: k.text(k.member(o, "doc", []), 64, ["doc"])
						}))
					),
				(o) => R.json.object([["doc", o.doc]])
			)
		}
	],
	mcp: []
}

const sessionFor = (scenario: Scenario): QuerySession => {
	const failConstraint = (
		code: R.RefusalSqlState,
		constraint: string
	): Promise<R.StatementOutcome> =>
		Promise.resolve({
			tag: "Failed",
			failure: {
				tag: "Server",
				code: { tag: code },
				target: { tag: "Constraint", schema: "app", table: "Draft", constraint },
				detail: "d_1",
				message: "violated"
			}
		})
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
			if (name === draftStmt.name) {
				switch (scenario) {
					case "rolledBack200Expected":
						return failConstraint("23505", "draft_slug_key")
					case "rolledBack409Expected":
						return failConstraint("23505", "draft_code_key")
					case "rolledBack412Expected":
						return failConstraint("23514", "stale_draft_law")
					case "unexpectedRefused":
						return failConstraint("23505", "draft_other_key")
					case "committedBareWrite":
					case "committedExpectedWrite":
					case "unauthenticated401":
					case "forbidden403":
					case "inputRefused400":
					case "getRead":
						break
				}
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
	return {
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
			deploymentId: "on-commit-test"
		}
	}
}

const sessionsFor = (scenario: Scenario): Sessions<never> => {
	const payload = principalPayload(jsonObject([["sub", "user_author"]]), [])
	const badClaims = principalPayload(jsonObject([["other", "nope"]]), [])
	return {
		endpoint: (_request, decode) =>
			scenario === "unauthenticated401"
				? Effect.fail(new RequestRefused({ kind: "noToken", detail: "no bearer" }))
				: Effect.succeed(decode(scenario === "forbidden403" ? badClaims : payload)),
		mcp: () => Effect.succeed(payload)
	}
}

const requestFor = (scenario: Scenario): Request => {
	switch (scenario) {
		case "committedBareWrite":
			return new Request("https://edge-test.example/bare", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: writeJson(jsonObject([["doc", "d_bare"]]))
			})
		case "getRead":
			return new Request("https://edge-test.example/docs/d_1", { method: "GET" })
		case "inputRefused400":
			return new Request("https://edge-test.example/docs/d_1/draft", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: "{}"
			})
		case "committedExpectedWrite":
		case "rolledBack200Expected":
		case "rolledBack409Expected":
		case "rolledBack412Expected":
		case "unexpectedRefused":
		case "unauthenticated401":
		case "forbidden403":
			return new Request("https://edge-test.example/docs/d_1/draft", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: writeJson(jsonObject([["title", "Hello"]]))
			})
	}
}

export const onCommitFiresOnlyForCommittedWritesAcrossFetchAndDirect = property.exhaust(
	finite((source) => ({
		dispatch: source.draw(element(dispatches)),
		scenario: source.draw(element(scenarios))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ dispatch, scenario }) =>
				Effect.gen(function* () {
					const answers = answersOf([endpoints], {}, emptyResources)
					const handler = respondingWith(answers)
					const env = { roomNamespace: "CANON_ROOM" } as const
					const pending: Array<Promise<unknown>> = []
					const ctx: WorkerContext = {
						waitUntil: (promise) => {
							pending.push(promise)
						}
					}
					const seen: Array<{
						readonly event: CommittedWrite
						readonly env: typeof env
						readonly sameCtx: boolean
					}> = []
					const hook: CommitHook<typeof env> = {
						tag: "Notify",
						run: (event, e, c) =>
							Effect.sync(() => {
								seen.push({ event, env: e, sameCtx: c === ctx })
							})
					}
					const fakeSession = sessionFor(scenario)
					const emptyParties: ReadonlyArray<string> = []
					const serving = {
						sessions: sessionsFor(scenario),
						authorizedParties: emptyParties,
						provide: <A, E>(
							self: Effect.Effect<A, E, R.QueryDb<"app"> | R.Deadline | R.SqlToolDb>,
							slaMillis: number
						): Effect.Effect<A, E | CallError> =>
							self.pipe(
								Effect.provideService(R.QueryDb.of("app"), fakeSession),
								Effect.provideService(R.SqlToolDb, { sessions: new Map() }),
								R.Deadline.within(Duration.millis(slaMillis))
							),
						onCommit: commitSinkOf(hook, env, ctx)
					}
					const request = requestFor(scenario)
					const status =
						dispatch === "fetch"
							? (yield* Effect.promise(() => handler(request, serving))).status
							: (yield* answers(request, serving)).status
					yield* Effect.forEach(pending, (promise) => Effect.promise(() => promise), {
						concurrency: "unbounded"
					})

					const shouldCommit =
						scenario === "committedBareWrite" || scenario === "committedExpectedWrite"
					if (!shouldCommit) {
						assert.equal(
							pending.length,
							0,
							`${dispatch}/${scenario} (status ${String(status)}): zero waitUntil calls`
						)
						assert.equal(seen.length, 0, `${dispatch}/${scenario}: zero onCommit calls`)
						return
					}

					assert.equal(status, 200, `${dispatch}/${scenario}: committed write returns 200`)
					assert.equal(pending.length, 1, `${dispatch}/${scenario}: scheduled once via waitUntil`)
					assert.equal(seen.length, 1, `${dispatch}/${scenario}: onCommit ran once`)
					const entry = Arr.head(seen)
					assert.ok(entry._tag === "Some", "captured commit event")
					const captured = entry.value
					assert.equal(captured.env, env, "passes Worker env verbatim")
					assert.equal(captured.sameCtx, true, "passes WorkerContext verbatim")
					assert.equal(captured.event.login, "app", "login")
					assert.equal(captured.event.role, "writer", "role")
					assert.equal(captured.event.method, "POST", "method")
					assert.equal(
						writeJson(captured.event.principal),
						writeJson(principalPayload(jsonObject([["sub", "user_author"]]), [])),
						"principal payload"
					)
					if (scenario === "committedBareWrite") {
						assert.equal(captured.event.program, "saveBare", "bare write program")
						assert.equal(captured.event.path, "/bare", "bare write path")
						assert.equal(
							writeJson(captured.event.input),
							writeJson(jsonObject([["doc", "d_bare"]])),
							"bare write input"
						)
						assert.equal(
							writeJson(captured.event.output),
							writeJson(jsonObject([["saved", jsonArray([jsonObject([["doc", "d_bare"]])])]])),
							"bare write read-back output"
						)
					} else {
						assert.equal(captured.event.program, "saveDraft", "expected write program")
						assert.equal(captured.event.path, "/docs/{doc}/draft", "expected write path")
						assert.equal(
							writeJson(captured.event.input),
							writeJson(
								jsonObject([
									["title", "Hello"],
									["doc", "d_1"]
								])
							),
							"expected write input merges path and body"
						)
						assert.equal(
							writeJson(captured.event.output),
							writeJson(
								jsonObject([
									["tag", "committed"],
									["row", jsonObject([["rev", "rev_42"]])]
								])
							),
							"expected write output carries fresh read-back"
						)
					}
				}),
		oracle: {
			kind: "specification",
			name: "onCommit fires via ctx.waitUntil exclusively on committed Write endpoints across fetch and direct dispatch"
		},
		box: "every (dispatch, scenario) pair over {fetch, direct} x 10 committed/rolled-back/refused/GET scenarios",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/commit.ts",
				original: 'if (program.tag !== "Write") {\n\t\treturn false\n\t}',
				replacement: 'if (program.tag !== "Write") {\n\t\treturn true\n\t}',
				why: "Firing onCommit on non-Write programs would notify on GET reads."
			},
			{
				file: "packages/edge/src/commit.ts",
				original: 'return isObject(output) && output.members.get("tag") === "committed"',
				replacement: "return true",
				why: "Ignoring tag === 'committed' would fire onCommit on a rolled-back 200 expected arm."
			}
		]
	}
)

export const onCommitErrorsAreIsolatedAndNonBlockingInsideWaitUntil = property.exhaust(
	finite((source) => ({
		dispatch: source.draw(element(dispatches)),
		fault: source.draw(element(faultKinds))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ dispatch, fault }) =>
				Effect.gen(function* () {
					const answers = answersOf([endpoints], {}, emptyResources)
					const handler = respondingWith(answers)
					const env = { tag: "env" } as const
					const pending: Array<Promise<unknown>> = []
					const ctx: WorkerContext = {
						waitUntil: (promise) => {
							pending.push(promise)
						}
					}
					const gate = yield* Deferred.make<void>()
					let settled = false
					const hook: CommitHook<typeof env> = {
						tag: "Notify",
						run: () => {
							if (fault === "syncThrow") {
								throw new Error("sync boom")
							}
							if (fault === "defect") {
								return Effect.die(new Error("defect boom"))
							}
							return Deferred.await(gate).pipe(
								Effect.flatMap(() => {
									settled = true
									return Effect.die(new Error("async boom"))
								})
							)
						}
					}
					const fakeSession = sessionFor("committedExpectedWrite")
					const emptyParties: ReadonlyArray<string> = []
					const serving = {
						sessions: sessionsFor("committedExpectedWrite"),
						authorizedParties: emptyParties,
						provide: <A, E>(
							self: Effect.Effect<A, E, R.QueryDb<"app"> | R.Deadline | R.SqlToolDb>,
							slaMillis: number
						): Effect.Effect<A, E | CallError> =>
							self.pipe(
								Effect.provideService(R.QueryDb.of("app"), fakeSession),
								Effect.provideService(R.SqlToolDb, { sessions: new Map() }),
								R.Deadline.within(Duration.millis(slaMillis))
							),
						onCommit: commitSinkOf(hook, env, ctx)
					}
					const request = requestFor("committedExpectedWrite")
					const result =
						dispatch === "fetch"
							? yield* Effect.flatMap(
									Effect.promise(() => handler(request, serving)),
									(res) =>
										Effect.map(
											Effect.promise(() => res.text()),
											(text) => ({ status: res.status, body: readJson(text) })
										)
								)
							: yield* Effect.map(answers(request, serving), (ans) => ({
									status: ans.status,
									body:
										ans.body.kind === "json"
											? { tag: "Read" as const, value: ans.body.json }
											: { tag: "Read" as const, value: jsonObject([]) }
								}))

					assert.equal(result.status, 200, `${dispatch}/${fault}: HTTP response stays 200`)
					assert.ok(result.body.tag === "Read", `${dispatch}/${fault}: committed body is JSON`)
					if (fault === "asyncDefect") {
						assert.equal(
							settled,
							false,
							`${dispatch}/${fault}: response returns before waitUntil work completes`
						)
						yield* Deferred.succeed(gate, undefined)
					}
					assert.equal(pending.length, 1, `${dispatch}/${fault}: waitUntil scheduled`)
					const resolved = yield* Effect.forEach(
						pending,
						(promise) => Effect.promise(() => promise),
						{ concurrency: "unbounded" }
					)
					assert.equal(
						resolved.length,
						1,
						`${dispatch}/${fault}: waitUntil promise settles without unhandled rejection`
					)
				}),
		oracle: {
			kind: "specification",
			name: "commitSinkOf catches all failures/defects inside ctx.waitUntil without breaking or delaying the HTTP response"
		},
		box: "every (dispatch, fault) pair over {fetch, direct} x {defect, syncThrow, asyncDefect}",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/commit.ts",
				original: "Effect.suspend(() => hook.run(event, env, ctx)).pipe(",
				replacement: "hook.run(event, env, ctx).pipe(",
				why: "Calling hook.run outside Effect.suspend lets a synchronous throw break the HTTP response instead of being caught inside waitUntil."
			}
		]
	}
)

const armedOutcomes = [
	"committedFirstArm",
	"committedSecondArm",
	"committedArmedNoExpected",
	"unchanged200Arm",
	"refused403Arm",
	"refused409Arm"
] as const

type ArmedOutcome = (typeof armedOutcomes)[number]

type ArmedWriteOut =
	| { readonly tag: "completed"; readonly version: number; readonly row: { readonly rev: string } }
	| { readonly tag: "recorded"; readonly pending: boolean; readonly row: { readonly rev: string } }
	| { readonly tag: "alreadyApproved" }
	| { readonly tag: "notOwner" }
	| { readonly tag: "blocked" }

const armedOutcomeArm = (
	arm: "alreadyApproved" | "notOwner" | "blocked",
	status: R.ExpectedStatus
): R.ExpectedArm<ArmedWriteOut> => ({
	sqlstate: R.SqlStateCode.OutcomeArmRefused,
	arm,
	status,
	answer: { tag: arm }
})

const armedExpectedArms: ReadonlyArray<R.ExpectedArm<ArmedWriteOut>> = [
	armedOutcomeArm("alreadyApproved", 200),
	armedOutcomeArm("notOwner", 403),
	armedOutcomeArm("blocked", 409)
]

const armedStmt = stmt("s_approve_armed")
const armedOnlyStmt = stmt("s_finalize_armed")

/**
 * Post-commit `onCommit` hook and `writeCommitted` for armed writes (`commitTags`) and pre-state `GZ006` arms:
 * - Fires on every committed arm tag listed in `commitTags` (`completed`, `recorded`), both with and without
 *   co-existing pre-state arms, across both `fetch` and `direct` dispatch.
 * - Fires 0 times on 200 unchanged arms (`alreadyApproved`), 4xx refused arms (`notOwner`, `blocked`), and any
 *   output tag not listed in `commitTags` (including `"committed"`).
 * - Rings Den wakes on committed arms only, and 0 times on unchanged or refused arms.
 */
export const onCommitUsesCommitTagsForArmedWritesAndSkipsUnchangedAndRefusedArms = property.exhaust(
	finite((source) => ({
		dispatch: source.draw(element(dispatches)),
		outcome: source.draw(element(armedOutcomes))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ dispatch, outcome }) =>
				Effect.gen(function* () {
					const approveArmedProgram = R.frozen<
						R.Write<
							{ readonly doc: string },
							ArmedWriteOut,
							Record<string, never>,
							"app",
							"writer",
							readonly ["Mirror"]
						>
					>({
						tag: "Write",
						name: "approveArmed",
						logins: ["app"],
						roles: ["writer"],
						patterns: [],
						calls: {
							writer: {
								statement: armedStmt,
								encode: (i) => ({ tag: "Encoded", value: [i.doc] })
							}
						},
						outcome: () =>
							outcome === "committedSecondArm"
								? { tag: "recorded", pending: true, row: { rev: "rev_9" } }
								: { tag: "completed", version: 7, row: { rev: "rev_9" } },
						commitTags: ["completed", "recorded"],
						expected: armedExpectedArms,
						refusals: [],
						footprint: { fixed: 2, perRow: [] },
						wakes: ["Mirror"]
					})
					const finalizeArmedProgram = R.frozen<
						R.Write<
							{ readonly doc: string },
							Extract<ArmedWriteOut, { readonly tag: "completed" | "recorded" }>,
							Record<string, never>,
							"app",
							"writer",
							readonly ["Mirror"]
						>
					>({
						tag: "Write",
						name: "finalizeArmed",
						logins: ["app"],
						roles: ["writer"],
						patterns: [],
						calls: {
							writer: {
								statement: armedOnlyStmt,
								encode: (i) => ({ tag: "Encoded", value: [i.doc] })
							}
						},
						outcome: () => ({ tag: "completed", version: 7, row: { rev: "rev_9" } }),
						commitTags: ["completed", "recorded"],
						expected: [],
						refusals: [],
						footprint: { fixed: 2, perRow: [] },
						wakes: ["Mirror"]
					})

					assert.equal(
						writeCommitted(approveArmedProgram, jsonObject([["tag", "alreadyApproved"]])),
						false,
						"writeCommitted rejects unchanged arm tag on armed write"
					)
					assert.equal(
						writeCommitted(approveArmedProgram, jsonObject([["tag", "committed"]])),
						false,
						"writeCommitted rejects literal 'committed' when commitTags excludes it"
					)
					assert.equal(
						writeCommitted(finalizeArmedProgram, jsonObject([["tag", "alreadyApproved"]])),
						false,
						"writeCommitted checks commitTags even when expected is empty"
					)
					assert.equal(
						writeCommitted(
							{
								tag: "Write",
								name: "plainWithOutcomeArm",
								roles: ["writer"],
								expected: [
									{
										sqlstate: R.SqlStateCode.OutcomeArmRefused,
										arm: "alreadyApproved",
										status: 200
									}
								],
								wakes: []
							},
							jsonObject([["tag", "alreadyApproved"]])
						),
						false,
						"writeCommitted rejects 200 unchanged GZ006 arm on plain write"
					)

					const encodeArmed = (o: ArmedWriteOut) =>
						R.json.sumOf(o, {
							completed: (a) =>
								R.json.object([
									["tag", "completed"],
									["version", R.json.of.int4(a.version)],
									["row", R.json.object([["rev", a.row.rev]])]
								]),
							recorded: (a) =>
								R.json.object([
									["tag", "recorded"],
									["pending", R.json.of.bool(a.pending)],
									["row", R.json.object([["rev", a.row.rev]])]
								]),
							alreadyApproved: () => R.json.object([["tag", "alreadyApproved"]]),
							notOwner: () => R.json.object([["tag", "notOwner"]]),
							blocked: () => R.json.object([["tag", "blocked"]])
						})
					const decodeDoc = (j: Json) =>
						R.json.decode(512, (c) =>
							c.record(j, [], (o, k) => ({
								doc: k.text(k.member(o, "doc", []), 64, ["doc"])
							}))
						)
					const armedEndpoints: Endpoints<
						"app",
						R.QueryDb<"app"> | R.Deadline | R.SqlToolDb | R.DenQueue,
						false
					> = {
						login: appLogin,
						readsAttestation: false,
						http: [
							{
								method: "POST",
								path: "/docs/{doc}/approve",
								segments: [
									{ kind: "literal", text: "docs" },
									{ kind: "member", name: "doc", json: "string" },
									{ kind: "literal", text: "approve" }
								],
								query: [],
								status: 200,
								body: "emptyOrJson",
								cache: { kind: "noStore" },
								ifMatch: { kind: "none" },
								role: "writer",
								readsAttestation: false,
								program: approveArmedProgram,
								inputSchema: jsonObject([
									["type", "object"],
									["properties", jsonObject([["doc", jsonObject([["type", "string"]])]])],
									["required", jsonArray(["doc"])],
									["additionalProperties", false]
								]),
								outputSchema: jsonObject([["type", "object"]]),
								maxBodyBytes: 512,
								authorize: authorize.write(approveArmedProgram, writerRole, decodeDoc, encodeArmed)
							},
							{
								method: "POST",
								path: "/docs/{doc}/finalize",
								segments: [
									{ kind: "literal", text: "docs" },
									{ kind: "member", name: "doc", json: "string" },
									{ kind: "literal", text: "finalize" }
								],
								query: [],
								status: 200,
								body: "emptyOrJson",
								cache: { kind: "noStore" },
								ifMatch: { kind: "none" },
								role: "writer",
								readsAttestation: false,
								program: finalizeArmedProgram,
								inputSchema: jsonObject([
									["type", "object"],
									["properties", jsonObject([["doc", jsonObject([["type", "string"]])]])],
									["required", jsonArray(["doc"])],
									["additionalProperties", false]
								]),
								outputSchema: jsonObject([["type", "object"]]),
								maxBodyBytes: 512,
								authorize: authorize.write(finalizeArmedProgram, writerRole, decodeDoc, (o) =>
									encodeArmed(o)
								)
							}
						],
						mcp: []
					}

					const wakeRings: Array<ReadonlyArray<R.WakeRequest>> = []
					const bgEffects: Array<Effect.Effect<void>> = []
					const failOutcomeArm = (arm: string): Promise<R.StatementOutcome> =>
						Promise.resolve({
							tag: "Failed",
							failure: {
								tag: "Server",
								code: { tag: R.SqlStateCode.OutcomeArmRefused },
								target: { tag: "Constraint", schema: "", table: "", constraint: arm },
								detail: "",
								message: arm
							}
						})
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
							if (name === armedStmt.name) {
								if (outcome === "unchanged200Arm") {
									return failOutcomeArm("alreadyApproved")
								}
								if (outcome === "refused403Arm") {
									return failOutcomeArm("notOwner")
								}
								if (outcome === "refused409Arm") {
									return failOutcomeArm("blocked")
								}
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
					const armedSession: QuerySession = {
						login: appLogin,
						state: {
							scope: "PerRequest",
							facts: { tag: "Known", value: { mode: "Off", recorded: "Off", lockShare: 100 } }
						},
						transport: {
							mode: { tag: "Pooled" },
							acquire: Effect.succeed(lease),
							acquireFresh: Effect.succeed(lease),
							background: (effect) =>
								Effect.sync(() => {
									bgEffects.push(effect)
								}),
							deploymentId: "armed-on-commit"
						}
					}

					const answers = answersOf([armedEndpoints], {}, emptyResources)
					const handler = respondingWith(answers)
					const env = { room: "armed" } as const
					const pending: Array<Promise<unknown>> = []
					const ctx: WorkerContext = {
						waitUntil: (promise) => {
							pending.push(promise)
						}
					}
					const seenTags: Array<string> = []
					const hook: CommitHook<typeof env> = {
						tag: "Notify",
						run: (event) =>
							Effect.sync(() => {
								const tag = isObject(event.output) ? event.output.members.get("tag") : undefined
								if (typeof tag === "string") {
									seenTags.push(tag)
								}
							})
					}
					const payload = principalPayload(jsonObject([["sub", "user_author"]]), [])
					const armedSessions: Sessions<never> = {
						endpoint: (_request, decode) => Effect.succeed(decode(payload)),
						mcp: () => Effect.succeed(payload)
					}
					const emptyParties: ReadonlyArray<string> = []
					const serving = {
						sessions: armedSessions,
						authorizedParties: emptyParties,
						provide: <A, E>(
							self: Effect.Effect<A, E, R.QueryDb<"app"> | R.Deadline | R.SqlToolDb | R.DenQueue>,
							slaMillis: number
						): Effect.Effect<A, E | CallError> =>
							self.pipe(
								Effect.provideService(R.QueryDb.of("app"), armedSession),
								Effect.provideService(R.SqlToolDb, { sessions: new Map() }),
								Effect.provideService(R.DenQueue, {
									ring: (batch) =>
										Effect.sync(() => {
											wakeRings.push(batch)
										})
								}),
								R.Deadline.within(Duration.millis(slaMillis))
							),
						onCommit: commitSinkOf(hook, env, ctx)
					}
					const path =
						outcome === "committedArmedNoExpected" ? "/docs/d_1/finalize" : "/docs/d_1/approve"
					const request = new Request(`https://edge-test.example${path}`, {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: "{}"
					})
					const status =
						dispatch === "fetch"
							? (yield* Effect.promise(() => handler(request, serving))).status
							: (yield* answers(request, serving)).status
					yield* Effect.forEach(pending, (promise) => Effect.promise(() => promise), {
						concurrency: "unbounded"
					})
					yield* Effect.forEach(bgEffects, (effect) => effect)

					const expectedStatus = (o: ArmedOutcome): number => {
						switch (o) {
							case "committedFirstArm":
							case "committedSecondArm":
							case "committedArmedNoExpected":
							case "unchanged200Arm":
								return 200
							case "refused403Arm":
								return 403
							case "refused409Arm":
								return 409
						}
					}
					assert.equal(status, expectedStatus(outcome), `${dispatch}/${outcome}: exact HTTP status`)

					const committedTag =
						outcome === "committedFirstArm" || outcome === "committedArmedNoExpected"
							? "completed"
							: outcome === "committedSecondArm"
								? "recorded"
								: ""
					if (committedTag !== "") {
						assert.deepEqual(
							seenTags,
							[committedTag],
							`${dispatch}/${outcome}: onCommit fires once with winning commit tag`
						)
						assert.equal(wakeRings.length, 1, `${dispatch}/${outcome}: Den wake rung once`)
						return
					}
					assert.deepEqual(seenTags, [], `${dispatch}/${outcome}: zero onCommit calls`)
					assert.equal(pending.length, 0, `${dispatch}/${outcome}: zero waitUntil calls`)
					assert.equal(wakeRings.length, 0, `${dispatch}/${outcome}: zero Den wakes`)
				}),
		oracle: {
			kind: "specification",
			name: "writeCommitted and onCommit fire iff an armed write answers a tag in program.commitTags, and skip 200 unchanged and 4xx refused GZ006 arms"
		},
		box: "all 12 combinations of (dispatch: fetch | direct) x 6 armed/unchanged/refused outcomes",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/commit.ts",
				original:
					'if ("commitTags" in program) {\n\t\tconst tag = isObject(output) ? output.members.get("tag") : undefined\n\t\treturn typeof tag === "string" && Arr.contains(program.commitTags, tag)\n\t}',
				replacement:
					'if ("commitTags" in program) {\n\t\treturn isObject(output) && output.members.get("tag") === "committed"\n\t}',
				why: "Ignoring commitTags falls back to tag === 'committed' and skips onCommit for every committed outcome arm."
			},
			{
				file: "packages/edge/src/commit.ts",
				original: 'return typeof tag === "string" && Arr.contains(program.commitTags, tag)',
				replacement: 'return typeof tag === "string"',
				why: "Not checking membership in program.commitTags fires onCommit on a rolled-back 200 unchanged arm of an armed write."
			}
		]
	}
)
