/**
 * A mounted Worker answers every request as the edge's contract states (docs/edge.md), over a hand-written endpoints
 * module (qti.endpoints.ts) and a model of the runtime (edge.fixtures.ts modelRuntime), its callers holding Clerk test
 * tokens: session tokens of Clerk's version 2 payload, signed RS256 by a test instance's 3,072-bit key (as Clerk's newer
 * instances sign) or the 2,048-bit key it rotated from, both PEM blocks in the Worker's `CLERK_JWT_KEY`, or by a key of
 * no instance of the application's.
 *
 * - The oracle is the contract's table: each case's request, its status and what its JSON body holds (docs/edge.md
 *   "Statuses" and "MCP"), written by hand per case, sharing no code with the edge.
 * - The box, exhausted: every request of edge.fixtures.ts requestCases, each against a fresh store holding item i_a.
 * - Situations: a refusal at the mcp, a runtime error, a mounted answer, an MCP exchange.
 */

import * as R from "@bjornpagen/grizzle-run"
import { writeJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Clock, Duration, Effect, Fiber, Result, String as Str } from "effect"
import { HttpClient } from "effect/http"
import { TestClock } from "effect/testing"
import {
	answered,
	brokenModules,
	brokenSettings,
	settingsRefused,
	endpoints,
	confirmRoundTrip,
	confirmTitles,
	doorRefused,
	elicitCommitCases,
	elicitCommitRun,
	directAnswer,
	directCases,
	hostAnswer,
	hostCases,
	mountRefuses,
	originCases,
	oracleAnswer,
	oracleCases,
	requestCases,
	callerAs,
	callerCases,
	type Situation
} from "#edge-test/edge.fixtures.ts"
import { isCspOrigin } from "#edge/apps.ts"
import { requestJson } from "#edge/body.ts"
import { backendCall } from "#edge/oauth/backend.ts"

/** A mounted Worker answers each request with its contract's status and body. */
export const aMountedWorkerAnswersEachRequestWithItsContractsStatusAndBody = property.exhaust(
	finite((source) => Arr.getUnsafe(requestCases, source.draw(int(0, requestCases.length - 1)))),
	{
		needs: {},
		situations: [
			"refused at the MCP endpoint",
			"a runtime error",
			"a mounted answer",
			"an MCP exchange"
		] satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (value) =>
			Effect.gen(function* () {
				c.note(value.situation)
				const answer = yield* answered(value)
				assert.equal(answer.status, value.expected.status, `${value.name}: the status`)
				assert.ok(
					value.expected.body(answer.json),
					`${value.name}: the body holds ${value.expected.holds}`
				)
				if (answer.status === 401) {
					assert.ok(
						Str.startsWith("Bearer")(answer.headers.get("www-authenticate") ?? ""),
						`${value.name}: a Bearer challenge`
					)
				}
				if (answer.status === 405) {
					const expectedAllow = value.name === "a POST to a GET endpoint's path" ? "GET" : "POST"
					assert.equal(answer.headers.get("allow"), expectedAllow, `${value.name}: Allow header`)
				}
			}),
		show: (value) => value.name,
		oracle: { kind: "specification", name: "docs/edge.md's statuses and MCP answers, per request" },
		box: "every request of requestCases",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/clerk.ts",
				original: "if (azp === undefined || !Arr.contains(keys.authorizedParties, azp)) {",
				replacement: "if (azp === undefined) {",
				why: "A token minted for another origin passes (Clerk's azp check, the subdomain cookie leaking attack): the case of another origin's token answers 200."
			},
			{
				file: "packages/edge/src/clerk.ts",
				original: 'if (textClaim(payload, "sts") !== "active") {',
				replacement: 'if (textClaim(payload, "sts") === "deleted") {',
				why: "A pending session, which Clerk treats as signed out, is mounted."
			},
			{
				file: "packages/edge/src/clerk.ts",
				original: 'if (payload.members.has("act")) {',
				replacement: "if (false) {",
				why: "A Clerk impersonation session token carrying an act claim is mounted on HTTP endpoints."
			},
			{
				file: "packages/edge/src/body.ts",
				original: "if (length > maxBytes) {",
				replacement: "if (length > maxBytes * 4) {",
				why: "A body past its endpoint's bound is read whole and answered as the program's input."
			},
			{
				file: "packages/edge/src/clerk.ts",
				original: 'if (textClaim(payload, "iss") !== keys.issuer) {',
				replacement: 'if (textClaim(payload, "iss") === "") {',
				why: "A token of another Clerk instance's issuer is mounted."
			},
			{
				file: "packages/edge/src/clerk.ts",
				original:
					"if (exp - iat > keys.tokenLifetimeSeconds || exp < nbf || iat > nowSeconds + clockSkewSeconds) {",
				replacement: "if (exp < nbf || iat > nowSeconds + clockSkewSeconds) {",
				why: "A token whose window passes the instance's token lifetime is mounted."
			},
			{
				file: "packages/text/src/json.ts",
				original: "if (frame.members.has(key.value)) {",
				replacement: "if (frame.members.size < 0) {",
				why: "A payload or body holding a key twice is read, its last value taken."
			},
			{
				file: "packages/edge/src/mcp.ts",
				original: "return tools.size + sqlTools.size === 0",
				replacement: "return tools.size + sqlTools.size < 0",
				why: "An MCP endpoint lists its tools and resources to a session its principal's claims refuse (metis's Blueprint Builder endpoint: a session of no editor or admin role reaches nothing): the tools/list and resources/list cases of such a session answer 200."
			},
			{
				file: "packages/edge/src/errors.ts",
				original: "\tRefused: 409,",
				replacement: "\tRefused: 400,",
				why: "A write its constraint refuses answers as a bad input, which a client would not retry differently."
			},
			{
				file: "packages/edge/src/confirm.ts",
				original: "return value === true",
				replacement: 'return typeof value === "boolean"',
				why: "An unchecked boolean confirmation checkbox ({ understood: false }) executes a confirmed write."
			},
			{
				file: "packages/edge/src/host.ts",
				original: 'headers: [["allow", methods]],',
				replacement: 'headers: [["allow", "POST"]],',
				why: "A 405 on a GET-only HTTP endpoint emits Allow: POST instead of Allow: GET (violating RFC 9110 §15.5.6)."
			}
		]
	}
)

/** Mounting a module the engine never emits throws, so its Worker never deploys; the fixture module mounts. */
export const mountingAModuleTheEngineNeverEmitsThrowsSoItsWorkerNeverDeploys = property.exhaust(
	finite((source) => Arr.getUnsafe(brokenModules, source.draw(int(0, brokenModules.length - 1)))),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.sync(() => {
				assert.ok(mountRefuses(value.modules), `${value.name}: mount throws`)
				assert.ok(!mountRefuses([endpoints]), "the fixture module mounts")
			}),
		show: (value) => value.name,
		oracle: {
			kind: "specification",
			name: "serve.ts mounted: the facts that make a module no engine's"
		},
		box: "every one-mutation break of the fixture module in brokenModules",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/serve.ts",
				original: "tool.call.role !== admission.role",
				replacement: 'tool.call.role === ""',
				why: "An MCP endpoint whose tools run as two roles mounts, so its admission (its first tool's role) decides for a tool of another role."
			},
			{
				file: "packages/edge/src/serve.ts",
				original: "if (module.readsAttestation !== anyAttested) {",
				replacement: "if (false) {",
				why: "A module stating readsAttestation false while an HTTP endpoint reads attested memberships mounts without failing tablesOf."
			}
		]
	}
)

/**
 * The oracle's test host (its own entry, @bjornpagen/grizzle-edge/oracle) takes a request's claims from its
 * x-oracle-claims header, read strictly, and serves the endpoint over Node; a production host refuses that header
 * (the case "claims in an x-oracle-claims header, no bearer token" above).
 */
export const theOraclesTestHostTakesClaimsFromItsHeaderAlone = property.exhaust(
	finite((source) => Arr.getUnsafe(oracleCases, source.draw(int(0, oracleCases.length - 1)))),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.map(oracleAnswer(value), (status) => {
				assert.equal(status, value.status, `${value.name}: the status`)
			}),
		show: (value) => value.name,
		oracle: { kind: "specification", name: "oracle.ts: the header's claims, or 401" },
		box: "every oracle case",
		kept: [],
		kills: []
	}
)

/**
 * mount serves the same module on every host, each over grizzle's runtime itself (R.CloudflareDb, R.NodeDb on a
 * long-lived or a freezable host) and a database nothing listens for: an unverified request answers 401 before any
 * service is built, a verified one reaches the runtime and answers Unavailable (503).
 */
export const mountServesOneModuleOnEveryHost = property.exhaust(
	finite((source) => Arr.getUnsafe(hostCases, source.draw(int(0, hostCases.length - 1)))),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.map(hostAnswer(value), (answer) => {
				assert.equal(answer.status, value.status, `${value.name}: the status`)
			}),
		show: (value) => value.name,
		oracle: {
			kind: "specification",
			name: "docs/edge.md Hosts: 401 before services, the runtime's Unavailable after"
		},
		box: "every host, with and without a session",
		kept: [],
		kills: []
	}
)

/**
 * A mounted Worker's direct part (mount.ts Direct) verifies a Clerk session once via `direct.verify`, decodes its role
 * via `direct.caller`, and answers a request via `direct.call` as `fetch` answers it: the same route, method, role's
 * claims and input refusals in the same order, the runtime reached after them, the matched `route` on `DirectAnswer`,
 * an MCP endpoint's path refused 401, and a `VerifiedSession` minted by another mount refused 401 on both `call` and
 * `caller`.
 */
export const aDirectCallAnswersItsVerifiedCallerAsFetchAnswersASession = property.exhaust(
	finite((source) => Arr.getUnsafe(directCases, source.draw(int(0, directCases.length - 1)))),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.map(directAnswer(value), ({ direct, route, fetched, sessionMeta, callerOutcome }) => {
				assert.equal(direct.status, value.status, `${value.name}: the status`)
				assert.deepEqual(route, value.route, `${value.name}: the matched route`)
				assert.equal(sessionMeta.subject, value.session.sub, `${value.name}: verified subject`)
				assert.equal(
					sessionMeta.expiresAtSeconds,
					value.session.exp,
					`${value.name}: verified expiresAtSeconds`
				)
				if (value.crossMount) {
					assert.deepEqual(
						callerOutcome,
						{ kind: "refused", refusal: "unauthenticated" },
						`${value.name}: cross-mount caller refused unauthenticated`
					)
				} else if (Str.startsWith("user_")(value.session.sub)) {
					assert.deepEqual(
						callerOutcome,
						{ kind: "ok", sub: value.session.sub },
						`${value.name}: direct.caller decodes role claims`
					)
				} else {
					assert.deepEqual(
						callerOutcome,
						{ kind: "refused", refusal: "forbidden" },
						`${value.name}: direct.caller refuses non-role claims`
					)
				}
				if (value.asFetch) {
					assert.deepEqual(direct, fetched, `${value.name}: the direct call's answer, and fetch's`)
				}
			}),
		show: (value) => value.name,
		oracle: {
			kind: "specification",
			name: "docs/edge.md Answers and Direct: VerifiedSession minted by direct.verify, mount-bound, matching fetch's status, body and route; MCP refused 401"
		},
		box: "every direct case: each refusal of the order, the runtime reached, an MCP endpoint's path, and a cross-mount VerifiedSession",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/sessions.ts",
				original:
					"endpoint: (_request, decode) => sessionDecodeVerified(mount, sources, session, decode),\n\tmcp: () =>\n\t\tEffect.fail(",
				replacement:
					"endpoint: (_request, decode) => sessionDecodeVerified(mount, sources, session, decode),\n\tmcp: () =>\n\t\tEffect.succeed(session.payload) ?? Effect.fail(",
				why: "A verified session passes for an MCP endpoint's grant: a caller no authorization server issued a grant for its resource reaches the MCP endpoint's exchange."
			},
			{
				file: "packages/edge/src/sessions.ts",
				original: "return session.#mount === mount",
				replacement: "return session.#mount === mount || true",
				why: "A VerifiedSession minted by one mount is accepted by another mount's direct.call and direct.caller."
			}
		]
	}
)

/**
 * A mount states whether it serves MCP endpoints (mount.ts McpDoor), and its modules agree or it throws: `Unserved`
 * over a module that lists an MCP endpoint, and `Served` over one that lists none, never mount, so no mount's
 * statement of its MCP endpoints is an empty one standing for none.
 */
export const aMountsStatementOfItsMcpEndpointsAgreesWithItsModules = property.exhaust(
	finite((source) => ({ lists: source.draw(boolean), served: source.draw(boolean) })),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.map(doorRefused(value.lists, value.served), (refused) => {
				assert.equal(refused, value.lists !== value.served, "whether mount throws")
			}),
		show: (value) =>
			`a module that lists ${value.lists ? "an MCP endpoint" : "none"}, mounted ${value.served ? "Served" : "Unserved"}`,
		oracle: {
			kind: "specification",
			name: "mount.ts McpDoor: Unserved where no module lists an MCP endpoint, Served where one does"
		},
		box: "whether the module lists an MCP endpoint, by whether the mount states them served",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/mount.ts",
				original: "if (listed.length === 0) {",
				replacement: "if (listed.length < 0) {",
				why: "A mount that states MCP endpoints served, with no resources, over a module that lists none mounts: the empty statement standing for none."
			}
		]
	}
)

/**
 * A confirmation's form shows the call's exact arguments, verbatim, and the accept runs the write on exactly those
 * arguments: for every title of confirmTitles, round one's message is the tool's message, its name and the arguments'
 * JSON text, and after round two's accept the store holds the item with that very title.
 */
export const aConfirmationShowsTheExactArgumentsAndTheWriteRunsOnThem = property.exhaust(
	finite((source) => Arr.getUnsafe(confirmTitles, source.draw(int(0, confirmTitles.length - 1)))),
	{
		needs: {},
		situations: [],
		check: () => (title) =>
			Effect.map(confirmRoundTrip(title), (round) => {
				assert.equal(round.form, round.expected, "the form's text: the exact arguments")
				assert.equal(round.stored?.title, title, "the write ran on exactly the accepted arguments")
			}),
		show: (title) => writeJson(title),
		oracle: {
			kind: "specification",
			name: "MCP-ELICIT's confirm: the message names the arguments verbatim"
		},
		box: "every title of confirmTitles",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/mcp.ts",
				original: '["message", confirmMessage(message, tool.tool.name, args)]',
				replacement: '["message", message]',
				why: "The form no longer shows the arguments the write runs on."
			}
		]
	}
)

/** A mount whose CSP settings cannot be bound throws: a setting left unbound, bound to no origin, or named by no app. */
export const aMountRefusesSettingsItCannotBind = property.exhaust(
	finite((source) => Arr.getUnsafe(brokenSettings, source.draw(int(0, brokenSettings.length - 1)))),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.sync(() => {
				assert.ok(settingsRefused(value.settings), `${value.name}: mount throws`)
			}),
		show: (value) => value.name,
		oracle: {
			kind: "specification",
			name: "apps.ts: settings bound at deploy, each an origin an app names"
		},
		box: "every broken binding of the fixture's settings",
		kept: [],
		kills: []
	}
)

/** A CSP source is an origin exactly when it is https and an RFC 1123 DNS host, in canonical spelling (apps.ts). */
export const aCspOriginIsAnHttpsDnsHostAlone = property.exhaust(
	finite((source) => Arr.getUnsafe(originCases, source.draw(int(0, originCases.length - 1)))),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.sync(() => {
				assert.equal(isCspOrigin(value.text), value.origin, value.text)
			}),
		show: (value) => value.text,
		oracle: {
			kind: "specification",
			name: "RFC 1123 host names; WHATWG URL's origin serialization"
		},
		box: "every text of originCases",
		kept: [],
		kills: []
	}
)

/**
 * A caller that is no endpoint (a Next.js server action, or a route an MCP client reaches with its grant) reads its
 * bearer through the edge's one reader (mount.ts callerPrincipal): read once into its kind, verified by that kind's one
 * verifier as an HTTP endpoint's session or an MCP endpoint's grant is, its claims decoded as a generated endpoint's
 * `authorize` decodes them, refused as an endpoint refuses, a grant where sessions alone are admitted included.
 */
export const aCallerReadsItsCredentialAsAnEndpointDoes = property.exhaust(
	finite((source) => Arr.getUnsafe(callerCases, source.draw(int(0, callerCases.length - 1)))),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.map(callerAs(value.role, value.admits, value.token), (caller) =>
				assert.deepEqual(caller, value.caller, value.name)
			),
		show: (value) => value.name,
		oracle: {
			kind: "specification",
			name: "Clerk's session token (version 2), Clerk's OAuth access token (oat_, RFC 8707 audience) and the role's claims, per bearer"
		},
		box: "every bearer of callerCases",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/mount.ts",
				original: "? yield* notRoleClaims(role.name, caller.fault)",
				replacement: "? yield* Effect.die(caller.fault)",
				why: "Claims not the role's escape as a defect, not 403 forbidden: the org_ sub case dies."
			},
			{
				file: "packages/edge/src/mount.ts",
				original: 'kind: "unauthenticated",',
				replacement: 'kind: "forbidden",',
				why: "A grant where session tokens alone are admitted is refused as a caller the role forbids, not as no credential: the grant-where-sessions case answers forbidden."
			}
		]
	}
)

const deadlineModes = ["expired", "stalled"] as const

/**
 * `backendCall` enforces an active `R.Deadline` (returning `unanswered` on expired or stalled Clerk calls instead of
 * hanging), and `requestJson` returns `413 inputTooLarge` even when cancelling an oversized stream rejects.
 */
export const backendCallEnforcesDeadlineAndOversizeBodyCancelRejectionStillAnswers413 =
	property.exhaust(
		finite((source) => source.draw(element(deadlineModes))),
		{
			needs: {},
			situations: [],
			check: () => (mode) =>
				Effect.gen(function* () {
					const stalledClient = HttpClient.make(() => Effect.never)
					const backendAnswer = yield* Effect.gen(function* () {
						const bound = mode === "expired" ? Duration.zero : Duration.millis(25)
						const fiber = yield* backendCall(
							{ apiUrl: "https://api.clerk.example", secretKey: "sk_test_123" },
							{ method: "GET", path: "users/user_1", query: [], body: { kind: "none" } }
						).pipe(
							R.Deadline.within(bound),
							Effect.provideService(HttpClient.HttpClient, stalledClient),
							Effect.timeoutOption(Duration.millis(200)),
							Effect.forkChild
						)
						yield* TestClock.adjust(Duration.millis(50))
						yield* TestClock.adjust(Duration.millis(200))
						return yield* Fiber.join(fiber)
					}).pipe(Effect.provideServiceEffect(Clock.Clock, TestClock.make()))
					assert.ok(
						backendAnswer._tag === "Some" &&
							backendAnswer.value.kind === "unanswered" &&
							backendAnswer.value.detail === "deadline exceeded",
						`backendCall enforces ${mode} R.Deadline`
					)

					const oversized = new ReadableStream<Uint8Array>({
						start(controller) {
							controller.enqueue(new Uint8Array(64))
						},
						cancel() {
							return Promise.reject(new Error("client aborted during cancel"))
						}
					})
					const request = new Request("https://edge.example/test", {
						method: "POST",
						body: oversized,
						duplex: "half"
					})
					const read = yield* Effect.result(requestJson(request, 16))
					assert.ok(
						Result.isFailure(read) && read.failure.kind === "inputTooLarge",
						"rejected reader.cancel() still answers 413 inputTooLarge instead of dying"
					)
				}),
			oracle: {
				kind: "specification",
				name: "PGL-01 backendCall R.Deadline enforcement and body.ts cancel() resilience on 413"
			},
			box: "expired and stalled R.Deadline on backendCall, plus rejecting ReadableStream.cancel() on oversize requestJson",
			kept: [],
			kills: [
				{
					file: "packages/edge/src/oauth/backend.ts",
					original:
						"\t\tconst answered = yield* call.pipe(Effect.timeoutOption(Duration.nanos(left)))",
					replacement:
						"\t\tconst answered = yield* Effect.map(call, (value) => (Duration.toMillis(Duration.nanos(left)) >= 0 ? Option.some(value) : Option.none()))",
					why: "A stalled Clerk Backend API call ignores R.Deadline and hangs the request until platform force-kill."
				},
				{
					file: "packages/edge/src/body.ts",
					original: "yield* Effect.promise(() => reader.cancel().catch(() => undefined))",
					replacement: "yield* Effect.promise(() => reader.cancel())",
					why: "A rejecting reader.cancel() on an oversized body crashes with an unhandled defect instead of 413 inputTooLarge."
				}
			]
		}
	)

/**
 * An elicited tool commits human-entered field values over any caller-supplied arguments for declared confirmation
 * fields, refuses invalid or incomplete form content without running the write, preserves zero-field elicitation, and
 * directs clients without form-elicitation support to upgrade.
 */
export const anElicitedToolCommitsHumanEnteredFieldsOverCallerArguments = property.exhaust(
	finite((source) =>
		Arr.getUnsafe(elicitCommitCases, source.draw(int(0, elicitCommitCases.length - 1)))
	),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.map(elicitCommitRun(value), (answer) => {
				assert.equal(answer.status, value.status, `${value.name}: status`)
				assert.ok(
					value.holds(answer),
					`${value.name}: expected ${value.expects}, got ${writeJson(answer.json)}`
				)
			}),
		show: (value) => value.name,
		oracle: {
			kind: "specification",
			name: "elicitation accept commits human-entered fields over caller arguments"
		},
		box: "every case of elicitCommitCases",
		kept: [],
		kills: [
			{
				file: "packages/edge/src/mcp.ts",
				original: "? runPrepared(confirmMergedArgs(args, confirm.fields, reply.content))",
				replacement: "? runPrepared(args)",
				why: "Human-entered elicited fields are discarded and the update program commits the caller's spoofed arguments instead."
			},
			{
				file: "packages/edge/src/mcp.ts",
				original: "Effect.succeed(confirmPrefillArgs(args, confirm.fields))",
				replacement: "Effect.succeed(args)",
				why: "Round one refuses a caller that omits elicited fields instead of prompting a person for them."
			}
		]
	}
)
