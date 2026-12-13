import { isObject, type JsonObject, readJson } from "@bjornpagen/grizzle-text/json"
import { Effect, type Scope } from "effect"
import { RequestRefused } from "#edge/errors.ts"
import type { Endpoints } from "#edge/generated.ts"
import { handlerOf } from "#edge/host.ts"
import type { Kept } from "#edge/kept.ts"
import { listen } from "#edge/node.ts"
import type { Sessions } from "#edge/sessions.ts"

/**
 * TEST HOST ONLY: the differential oracle's (packages/oracle, tier 2's HTTP and MCP workloads), never a production
 * host's. Its own entry (`@bjornpagen/grizzle-edge/oracle`), which no production module imports; `mount` takes Clerk's
 * sessions alone, and a production host refuses a request bearing this header and no Clerk token (packages/edge/test).
 *
 * A request's session is the JSON object of its `x-oracle-claims` header, as a verified Clerk payload would be, read
 * strictly (one JSON object, no key twice); a request without it is unauthenticated.
 */
export const oracleClaimsHeader = "x-oracle-claims"

const oracleSessions: Sessions<never> = {
	verify: (request) => {
		const header = request.headers.get(oracleClaimsHeader)
		const read = header === null ? undefined : readJson(header)
		return read?.tag === "Read" && isObject(read.value)
			? Effect.succeed<JsonObject>(read.value)
			: Effect.fail(
					new RequestRefused({
						kind: "unauthenticated",
						detail: `no ${oracleClaimsHeader} JSON object`
					})
				)
	}
}

/**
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
	const handler = handlerOf(module, mcpSettings)
	return Effect.map(
		listen(
			(request) =>
				handler(request, {
					sessions: oracleSessions,
					authorizedParties: [],
					provide: services.provide
				}),
			port
		),
		(origin) => ({ http: origin, mcp: `${origin}/mcp` })
	)
}
export { type Kept, kept } from "#edge/kept.ts"
