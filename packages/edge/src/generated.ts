import type * as R from "@bjornpagen/grizzle-run"
import type { Json, JsonObject } from "@bjornpagen/grizzle-text/json"
import type { Effect } from "effect"
import type { CallError } from "#edge/errors.ts"

/**
 * What the edge serves of a generated module (`<m>.schema.g.js`): its `endpoints` export, which the engine's
 * Grizzle.Emit.Endpoints emits only with each endpoint's access proofs (ReadsWithin, WritesWithin, ErrorChannelWithin):
 * the login every endpoint is mounted under, its HTTP endpoints and its MCP endpoints. The edge serves exactly what it
 * lists, reads it as data and holds no compiler logic. `S` is what an endpoint's call needs: the runtime's
 * `QueryDb | Deadline` in a generated module, a model's in a test.
 *
 * PROVISIONAL (lane NEXT-EDGE's half of the generated-module contract, beside NEXT-RUN's docs/generated-module.md):
 * C-EMIT's Grizzle.Emit.Endpoints prints this shape; a change to it is made here and in that document together.
 */
export interface Endpoints<S> {
	readonly login: R.Login<string, unknown>
	readonly http: ReadonlyArray<HttpEndpoint<S>>
	readonly mcp: ReadonlyArray<McpEndpoint>
}

/**
 * An HTTP endpoint: a POST to its path (`/<login>/<role>/<program>`, the one spelling the OpenAPI document and the
 * client read), the role it runs as, its program (a read, a page or a write: QueryDb's, since Hyperdrive serves no
 * COPY and no replication), its description, its JSON Schemas (the documents OpenAPI and MCP's catalogue print), the
 * most bytes its body may hold, and `authorize`.
 *
 * `authorize` is the endpoint's whole typed path, printed by the engine so the edge calls nothing at an unknown type:
 * a verified session's payload to the role's claims (`role.claims`, refused as `InputRefused`, which the edge answers
 * as `forbidden`), and with them the call, its principal fixed (R.principal): the body's JSON to the program's input
 * (refused as R.InputRefused, with the member's path), the program run (R.read, R.page or R.write), its output to JSON.
 */
export interface HttpEndpoint<S> {
	readonly method: "POST"
	readonly path: string
	readonly role: string
	readonly program: {
		readonly tag: "Read" | "Page" | "Write"
		readonly name: string
		readonly roles: ReadonlyArray<string>
	}
	readonly description: string
	readonly inputSchema: JsonObject
	readonly outputSchema: JsonObject
	readonly maxInputBytes: number
	readonly authorize: (payload: JsonObject) => R.Encoded<EndpointCall<S>>
}

/** An authorized call of an endpoint: its body's JSON to its output's, or the call's error. */
export interface EndpointCall<S> {
	readonly run: (json: Json) => Effect.Effect<Json, CallError, S>
}

/**
 * An MCP endpoint: its name (its endpoint is `/mcp/<name>`), its description, what its MCP Apps views may call (`reads`:
 * only tools whose programs read, which the engine's Check.Access proves and the edge refuses otherwise at mount;
 * `readsAndWrites`: any of its tools), the most bytes one JSON-RPC request to it may hold (its tools' largest input
 * bound and the envelope's, which the engine sums), its tools and the MCP Apps views its tools render with. A tool is
 * an HTTP endpoint of the module, called as its role.
 */
export interface McpEndpoint {
	readonly name: string
	readonly description: string
	readonly appAccess: "reads" | "readsAndWrites"
	readonly maxRequestBytes: number
	readonly tools: ReadonlyArray<McpTool>
	readonly views: ReadonlyArray<McpView>
}

/** A tool: its name, the HTTP endpoint it calls, by path, and whether it renders an MCP Apps view (McpToolUi). */
export interface McpTool {
	readonly name: string
	readonly endpoint: string
	readonly ui: McpToolUi
}

/**
 * How a tool shows its result: as content alone (`plain`, callable by the model and by apps, MCP Apps' default), or in
 * a view, the `ui://` resource it names, the tool callable by the model and the view or by the view alone (MCP Apps
 * `_meta.ui.visibility`).
 */
export type McpToolUi =
	| { readonly kind: "plain" }
	| {
			readonly kind: "view"
			readonly resourceUri: string
			readonly visibility: ReadonlyArray<"model" | "app">
	  }

/**
 * An MCP Apps view: a `ui://` resource whose text is one HTML5 document, its name, and the origins its content
 * security policy admits (MCP Apps `_meta.ui.csp`), each list possibly empty.
 */
export interface McpView {
	readonly uri: string
	readonly name: string
	readonly html: string
	readonly csp: {
		readonly connectDomains: ReadonlyArray<string>
		readonly resourceDomains: ReadonlyArray<string>
	}
}
