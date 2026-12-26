import * as R from "@bjornpagen/grizzle-run"
import { isObject, type JsonObject, readJson } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Duration, Effect, Record as Rec, type Scope } from "effect"
import { noCommitSink } from "#edge/commit.ts"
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
	endpoint: (request, decode) => Effect.map(oracleCaller(request), decode),
	mcp: (request) => oracleCaller(request)
}

/**
 * The test host's MCP endpoints' protected resources, each at `/mcp/<name>` of an origin under `.invalid` (RFC 6761
 * §6.4), which no name ever resolves to, so the metadata and challenges it answers name resources no authorization
 * server issues a grant for; its callers are its header's.
 */
const oracleResources = <S>(
	modules: ReadonlyArray<Endpoints<string, S, boolean>>
): McpResources => ({
	authorizationServer: "https://clerk.oracle.invalid",
	endpoints: Rec.fromEntries(
		Arr.map(
			Arr.flatMap(modules, (module) => module.mcp),
			(mcp) => [
				mcp.name,
				{ uri: `https://oracle.invalid/mcp/${mcp.name}`, scopes: ["oracle"] as const }
			]
		)
	)
})

/**
 * Serves endpoints modules, one per login, on 127.0.0.1 at `port` (0: a free one) for the oracle, as `mount` serves
 * them (the MCP endpoints of one name, of every login, as one), its calls mounted with `services` (the runtime's NodeDb
 * of each login over the oracle's cluster), each within its login's SLA, and its SQL tools on `sqlTools` (each psql login's session, by its
 * name: none where the module serves no SQL tool), until the scope closes: the HTTP origin and the MCP endpoints' base
 * (`<origin>/mcp`), which `grizzle serve` prints as `listening <http> <mcp>`.
 */
export const serveOracle = <S>(
	modules: Arr.NonEmptyReadonlyArray<Endpoints<string, S, boolean>>,
	services: Kept<S>,
	sqlTools: ReadonlyArray<R.SqlToolSession>,
	mcpSettings: { readonly [name: string]: string },
	port: number
): Effect.Effect<{ readonly http: string; readonly mcp: string }, never, Scope.Scope> => {
	const handler = handlerOf(modules, mcpSettings, oracleResources(modules))
	const tools = { sessions: new Map(Arr.map(sqlTools, (s) => [s.login.name, s] as const)) }
	return Effect.map(
		listen(
			(request) =>
				handler(request, {
					sessions: oracleSessions,
					authorizedParties: [],
					provide: (self, slaMillis) =>
						services.provide(
							self.pipe(
								Effect.provideService(R.SqlToolDb, tools),
								R.Deadline.within(Duration.millis(slaMillis))
							)
						),
					onCommit: noCommitSink
				}),
			port
		),
		(origin) => ({ http: origin, mcp: `${origin}/mcp` })
	)
}
export { type Kept, kept } from "#edge/kept.ts"
