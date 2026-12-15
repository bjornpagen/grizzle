<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { isObject, type JsonObject, readJson } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect, Record as Rec, type Scope } from "effect"
=======
import * as R from "@bjornpagen/grizzle-run"
import { isObject, type JsonObject, readJson } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Duration, Effect, Record as Rec, type Scope } from "effect"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import * as R from "@bjornpagen/grizzle-run"
import { isObject, type JsonObject, readJson } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Duration, Effect, Record as Rec, type Scope } from "effect"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import * as R from "@bjornpagen/grizzle-run"
import { isObject, type JsonObject, readJson } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Duration, Effect, Record as Rec, type Scope } from "effect"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import * as R from "@bjornpagen/grizzle-run"
import { isObject, type JsonObject, readJson } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Duration, Effect, Record as Rec, type Scope } from "effect"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { RequestRefused } from "#edge/errors.ts"
import type { Endpoints } from "#edge/generated.ts"
import { handlerOf } from "#edge/host.ts"
import type { Kept } from "#edge/kept.ts"
import { listen } from "#edge/node.ts"
import { principalPayload } from "#edge/oauth/attest.ts"
import type { McpResources } from "#edge/oauth/resource.ts"
import type { Sessions } from "#edge/sessions.ts"

/**
 * TEST HOST ONLY: the differential oracle's (packages/oracle, tier 2's HTTP and MCP workloads), never a production
 * host's. Its own entry (`@bjornpagen/grizzle-edge/oracle`), which no production module imports; `mount` takes Clerk's
 * sessions alone, and a production host refuses a request bearing this header and no Clerk token (packages/edge/test).
 *
 * A request's caller, at an HTTP endpoint and an MCP endpoint alike, is the JSON object of its `x-oracle-claims` header
 * as a verified credential's claims would be, read strictly (one JSON object, no key twice), its payload a production
 * host's (oauth/attest.ts principalPayload) with no attested membership, as the test host names no Organization; a
 * request without it is refused as tokenless.
 */
export const oracleClaimsHeader = "x-oracle-claims"

const oracleCaller = (request: Request): Effect.Effect<JsonObject, RequestRefused> => {
	const header = request.headers.get(oracleClaimsHeader)
	const read = header === null ? undefined : readJson(header)
	return read?.tag === "Read" && isObject(read.value)
		? Effect.succeed(principalPayload(read.value, []))
		: Effect.fail(
				new RequestRefused({ kind: "noToken", detail: `no ${oracleClaimsHeader} JSON object` })
			)
}

const oracleSessions: Sessions<never> = {
	endpoint: oracleCaller,
	mcp: (request) => oracleCaller(request)
}

/**
 * The test host's MCP endpoints' protected resources, each at `/mcp/<name>` of an origin under `.invalid` (RFC 6761
 * §6.4), which no name ever resolves to, so the metadata and challenges it answers name resources no authorization
 * server issues a grant for; its callers are its header's.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const oracleResources = <S>(module: Endpoints<S>): McpResources => ({
	authorizationServer: "https://clerk.oracle.invalid",
	endpoints: Rec.fromEntries(
		Arr.map(module.mcp, (mcp) => [
			mcp.name,
			{ uri: `https://oracle.invalid/mcp/${mcp.name}`, scopes: ["oracle"] as const }
		])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const oracleResources = <S>(modules: ReadonlyArray<Endpoints<string, S>>): McpResources => ({
	authorizationServer: "https://clerk.oracle.invalid",
	endpoints: Rec.fromEntries(
		Arr.map(
			Arr.flatMap(modules, (module) => module.mcp),
			(mcp) => [
				mcp.name,
				{ uri: `https://oracle.invalid/mcp/${mcp.name}`, scopes: ["oracle"] as const }
			]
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
	)
})

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * Serves an endpoints module on 127.0.0.1 at `port` (0: a free one) for the oracle, its calls mounted with `services`
 * (the runtime's NodeDb over the oracle's cluster), until the scope closes: the HTTP origin and the MCP endpoints' base
 * (`<origin>/mcp`), which `grizzle serve` prints as `listening <http> <mcp>`.
 */
export const serveOracle = <S>(
	module: Endpoints<S>,
	services: Kept<S>,
	mcpSettings: { readonly [name: string]: string },
	port: number
): Effect.Effect<{ readonly http: string; readonly mcp: string }, never, Scope.Scope> => {
	const handler = handlerOf(module, mcpSettings, oracleResources(module))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * Serves endpoints modules, one per login, on 127.0.0.1 at `port` (0: a free one) for the oracle, as `mount` serves
 * them (the MCP endpoints of one name, of every login, as one), its calls mounted with `services` (the runtime's NodeDb
 * of each login over the oracle's cluster), each within its login's SLA, and its SQL tools on `sqlTools` (each psql login's session, by its
 * name: none where the module serves no SQL tool), until the scope closes: the HTTP origin and the MCP endpoints' base
 * (`<origin>/mcp`), which `grizzle serve` prints as `listening <http> <mcp>`.
 */
export const serveOracle = <S>(
	modules: Arr.NonEmptyReadonlyArray<Endpoints<string, S>>,
	services: Kept<S>,
	sqlTools: ReadonlyArray<R.SqlToolSession>,
	mcpSettings: { readonly [name: string]: string },
	port: number
): Effect.Effect<{ readonly http: string; readonly mcp: string }, never, Scope.Scope> => {
	const handler = handlerOf(modules, mcpSettings, oracleResources(modules))
	const tools = { sessions: new Map(Arr.map(sqlTools, (s) => [s.login.name, s] as const)) }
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
	return Effect.map(
		listen(
			(request) =>
				handler(request, {
					sessions: oracleSessions,
					authorizedParties: [],
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					provide: services.provide
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					provide: (self, slaMillis) =>
						services.provide(
							self.pipe(
								Effect.provideService(R.SqlToolDb, tools),
								R.Deadline.within(Duration.millis(slaMillis))
							)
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
				}),
			port
		),
		(origin) => ({ http: origin, mcp: `${origin}/mcp` })
	)
}
export { type Kept, kept } from "#edge/kept.ts"
