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

import { writeJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import {
	answered,
	brokenModules,
	brokenSettings,
	settingsRefused,
	endpoints,
	confirmRoundTrip,
	confirmTitles,
	hostAnswer,
	hostCases,
	mountRefuses,
	originCases,
	oracleAnswer,
	oracleCases,
	requestCases,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	callerAs,
	callerCases,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	callerAs,
	callerCases,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	callerAs,
	callerCases,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	callerAs,
	callerCases,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	type Situation
} from "#edge-test/edge.fixtures.ts"
import { isCspOrigin } from "#edge/apps.ts"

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				original: "yield* admitted(route.admission, payload)",
				replacement: "",
=======
				original: "const parts = new Set(Arr.filter(door.parts, (part) => decodes(part, payload)))",
				replacement: "const parts = new Set(door.parts)",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				original: "return tools.size + sqlTools.size === 0",
				replacement: "return tools.size + sqlTools.size < 0",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				original: "return tools.size + sqlTools.size === 0",
				replacement: "return tools.size + sqlTools.size < 0",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				original: "return tools.size + sqlTools.size === 0",
				replacement: "return tools.size + sqlTools.size < 0",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				why: "An MCP endpoint lists its tools and resources to a session its principal's claims refuse (metis's Blueprint Builder endpoint: a session of no editor or admin role reaches nothing): the tools/list and resources/list cases of such a session answer 200."
			},
			{
				file: "packages/edge/src/errors.ts",
				original: "\tRefused: 409,",
				replacement: "\tRefused: 400,",
				why: "A write its constraint refuses answers as a bad input, which a client would not retry differently."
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				assert.ok(mountRefuses(value.module), `${value.name}: mount throws`)
				assert.ok(!mountRefuses(endpoints), "the fixture module mounts")
=======
				assert.ok(mountRefuses(value.modules), `${value.name}: mount throws`)
				assert.ok(!mountRefuses([endpoints]), "the fixture module mounts")
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				assert.ok(mountRefuses(value.modules), `${value.name}: mount throws`)
				assert.ok(!mountRefuses([endpoints]), "the fixture module mounts")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				assert.ok(mountRefuses(value.modules), `${value.name}: mount throws`)
				assert.ok(!mountRefuses([endpoints]), "the fixture module mounts")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				assert.ok(mountRefuses(value.modules), `${value.name}: mount throws`)
				assert.ok(!mountRefuses([endpoints]), "the fixture module mounts")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				original: "({ route }) => route.endpoint.role !== first.route.endpoint.role",
				replacement: '({ route }) => route.endpoint.role === ""',
=======
				original: "const other = Arr.findFirst(rest, (tool) => tool.call.role !== first.call.role)",
				replacement: 'const other = Arr.findFirst(rest, (tool) => tool.call.role === "")',
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
				original: "const other = Arr.findFirst(rest, (tool) => tool.call.role !== first.call.role)",
				replacement: 'const other = Arr.findFirst(rest, (tool) => tool.call.role === "")',
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				original: "const other = Arr.findFirst(rest, (tool) => tool.call.role !== first.call.role)",
				replacement: 'const other = Arr.findFirst(rest, (tool) => tool.call.role === "")',
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				original: "const other = Arr.findFirst(rest, (tool) => tool.call.role !== first.call.role)",
				replacement: 'const other = Arr.findFirst(rest, (tool) => tool.call.role === "")',
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				why: "An MCP endpoint whose tools run as two roles mounts, so its admission (its first tool's role) decides for a tool of another role."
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * mount serves the same module on every host, each over grizzle's runtime itself (R.CloudflareDb, R.NodeDb,
 * R.VercelDb) and a database nothing listens for: an unverified request answers 401 before any service is built, a
 * verified one reaches the runtime and answers Unavailable (503); Vercel's pools are handed to attachDatabasePool.
=======
 * mount serves the same module on every host, each over grizzle's runtime itself (R.CloudflareDb, R.NodeDb on a
 * long-lived or a freezable host) and a database nothing listens for: an unverified request answers 401 before any
 * service is built, a verified one reaches the runtime and answers Unavailable (503).
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * mount serves the same module on every host, each over grizzle's runtime itself (R.CloudflareDb, R.NodeDb on a
 * long-lived or a freezable host) and a database nothing listens for: an unverified request answers 401 before any
 * service is built, a verified one reaches the runtime and answers Unavailable (503).
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * mount serves the same module on every host, each over grizzle's runtime itself (R.CloudflareDb, R.NodeDb on a
 * long-lived or a freezable host) and a database nothing listens for: an unverified request answers 401 before any
 * service is built, a verified one reaches the runtime and answers Unavailable (503).
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * mount serves the same module on every host, each over grizzle's runtime itself (R.CloudflareDb, R.NodeDb on a
 * long-lived or a freezable host) and a database nothing listens for: an unverified request answers 401 before any
 * service is built, a verified one reaches the runtime and answers Unavailable (503).
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 */
export const mountServesOneModuleOnEveryHost = property.exhaust(
	finite((source) => Arr.getUnsafe(hostCases, source.draw(int(0, hostCases.length - 1)))),
	{
		needs: {},
		situations: [],
		check: () => (value) =>
			Effect.map(hostAnswer(value), (answer) => {
				assert.equal(answer.status, value.status, `${value.name}: the status`)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				if (value.host === "vercel" && value.token === "valid") {
					assert.ok(answer.attached > 0, `${value.name}: its pools attached`)
				}
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
				original: ': admits.kind === "sessions"',
				replacement: ": admits.kind !== admits.kind",
				why: "A grant opens a caller that admits session tokens alone: the grant-where-sessions case answers the author."
			}
		]
	}
)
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
