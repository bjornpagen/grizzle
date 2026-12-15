import type * as R from "@bjornpagen/grizzle-run"
import type { Json, JsonObject } from "@bjornpagen/grizzle-text/json"
import type { Effect } from "effect"
import type { CallError } from "#edge/errors.ts"

/**
 * What the edge serves of a generated module (`<m>.schema.g.js`): one `<login>Endpoints` export per login it serves (a module may serve two logins), which the engine's
 * Grizzle.Emit.Http and Grizzle.Emit.Mcp emit only with each endpoint's access proofs (ReadsWithin, WritesWithin, ErrorChannelWithin):
 * the login every endpoint is mounted under, its HTTP endpoints and its MCP endpoints. The edge serves exactly what it
 * lists, reads it as data and holds no compiler logic. `S` is what an endpoint's call needs: the runtime's
 * `QueryDb | Deadline` in a generated module, a model's in a test.
 *
 * PROVISIONAL (lane NEXT-EDGE's half of the generated-module contract, beside NEXT-RUN's docs/generated-module.md):
 * C-EMIT's Grizzle.Emit.Http and Grizzle.Emit.Mcp print this shape; a change to it is made here and in that document together.
 */
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export interface Endpoints<L extends string, S> {
	readonly login: R.Login<L, unknown>
	readonly http: ReadonlyArray<HttpEndpoint<S>>
	readonly mcp: ReadonlyArray<McpEndpoint<S>>
}

/**
 * A program as a role calls it: the role it runs as, its program (a read, a page or a write: QueryDb's, since
 * Hyperdrive serves no COPY and no replication), its JSON Schemas (the documents OpenAPI and MCP's catalogue print),
 * the most bytes its input may hold, and `authorize`. An MCP tool holds its call as this alone: it has no HTTP address,
 * so no HTTP request reaches it (only its MCP endpoint resolves it, by the tool's name).
 *
 * `authorize` is the call's whole typed path, printed by the engine so the edge calls nothing at an unknown type:
 * a verified session's payload to the role's claims (`role.claims`, refused as `InputRefused`, which the edge answers
 * as `forbidden`), and with them the call, its principal fixed (R.principal): the input's JSON to the program's input
 * (refused as R.InputRefused, with the member's path), the program run (R.read, R.page or R.write), its output to JSON.
 */
export interface ToolCall<S> {
	readonly role: string
	readonly program: {
		readonly tag: "Read" | "RoleRead" | "Page" | "Write"
		readonly name: string
		readonly roles: ReadonlyArray<string>
	}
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
	readonly inputSchema: JsonObject
	readonly outputSchema: JsonObject
	readonly maxBodyBytes: number
	readonly authorize: (payload: JsonObject) => R.Encoded<EndpointCall<S>>
}

/**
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
 * An HTTP endpoint: a call (ToolCall) at a declared method and path (its endpoint declaration's), with its path's
 * segments as the edge matches them. A GET binds every member of its program's input by its path and has no body (the
 * engine serves only reads by GET); a POST binds the members its path names by its path and the rest by its body. Only
 * declared routes are HTTP endpoints: an MCP tool's call is none (ToolCall).
 */
export interface HttpEndpoint<S> extends ToolCall<S> {
	readonly method: "GET" | "POST"
	readonly path: string
	readonly segments: readonly [PathSegment, ...ReadonlyArray<PathSegment>]
}

/**
 * One segment of an endpoint's path: a literal, matched as itself, or a member of the program's input the path binds,
 * its text read as the member's JSON (a number's text, `true` or `false`, or the text itself).
 */
export type PathSegment =
	| { readonly kind: "literal"; readonly text: string }
	| {
			readonly kind: "member"
			readonly name: string
			readonly json: "number" | "boolean" | "string"
	  }

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
 * An authorized call of an endpoint: its body's JSON decoded into the program's input (refused with the member's
 * path, before anything runs), and then, decoded, the call itself: the program run, its output as JSON.
 */
export interface EndpointCall<S> {
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * An authorized call of an endpoint: the caller's admission (`admitted`: every program its role serves, by name, with
 * whether the caller's claims meet the program's gates, R.admittedAll: one read-only statement on the database, under
 * the database's clock, each column the term the program's own call is gated by), and its body's JSON decoded into
 * the program's input (refused with the member's path, before anything runs), and then, decoded, the call itself: the
 * program run, its output as JSON.
 */
export interface EndpointCall<S> {
	readonly admitted: Effect.Effect<ReadonlyMap<string, R.Verdict>, CallError, S>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly input: (json: Json) => R.Encoded<PreparedCall<S>>
}

/** A call whose input decoded: run, it answers the program's output as JSON or the call's error. */
export interface PreparedCall<S> {
	readonly run: Effect.Effect<Json, CallError, S>
}

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * An MCP endpoint: its name (its endpoint is `/mcp/<name>`), its description, what its MCP Apps views may call (`reads`:
 * only tools whose programs read, which the engine's Check.Access proves and the edge refuses otherwise at mount;
 * `readsAndWrites`: any of its tools), the most bytes one JSON-RPC request to it may hold (its tools' largest input
 * bound and the envelope's, which the engine sums), its tools and its resources (a text, or an MCP Apps view a tool renders with). A tool is
 * an HTTP endpoint of the module, called as its role.
 */
export interface McpEndpoint {
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * An MCP endpoint: its name (where it is reached is the protected resource its mount declares for it, mount.ts mcpResources), its description, what its MCP Apps views may call (`reads`:
 * only tools whose programs read, which the engine's Check.Access proves and the edge refuses otherwise at mount;
 * `readsAndWrites`: any of its tools), the most bytes one JSON-RPC request to it may hold (its tools' largest input
 * bound and the envelope's, which the engine sums), its tools and its resources (a text, or an MCP Apps view a tool renders with). Every
 * tool is one principal's: each tool's call, and each SQL tool's audit, runs as the one role of the endpoint's principal. A
 * mount serves the MCP endpoints of one name, of every login it mounts, as one MCP endpoint (mount.ts): each the part
 * of one principal.
 */
export interface McpEndpoint<S> {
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
	readonly name: string
	readonly description: string
	readonly appAccess: "reads" | "readsAndWrites"
	readonly maxRequestBytes: number
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	readonly tools: ReadonlyArray<McpTool>
=======
	readonly tools: ReadonlyArray<McpTool<S>>
	readonly sqlTools: ReadonlyArray<McpSqlTool<S>>
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	readonly tools: ReadonlyArray<McpTool<S>>
	readonly sqlTools: ReadonlyArray<McpSqlTool<S>>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	readonly tools: ReadonlyArray<McpTool<S>>
	readonly sqlTools: ReadonlyArray<McpSqlTool<S>>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	readonly tools: ReadonlyArray<McpTool<S>>
	readonly sqlTools: ReadonlyArray<McpSqlTool<S>>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	readonly resources: ReadonlyArray<McpResource>
}

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * A tool: its name, the HTTP endpoint it calls, by path, whether it renders an MCP Apps view (McpToolUi), and whether a
 * person confirms each call before it runs (McpConfirm).
 */
export interface McpTool {
	readonly name: string
	readonly endpoint: string
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * A read-only SQL tool (Grizzle.Emit.Mcp McpSqlTool): its name (its psql login's), the PostgreSQL login it runs
 * under, its cursor function's call (`$1` the statements as a text[]), its answer's budget in characters, and its
 * audit: a write of the endpoint's role (ToolCall), which the edge commits with the call's statements (its input
 * member `auditRows`, rows of one member `auditStatement`) before any statement is opened; an audit refused reads
 * nothing.
 */
export interface McpSqlTool<S> {
	readonly name: string
	readonly login: string
	readonly call: string
	readonly budget: number
	readonly audit: ToolCall<S>
	readonly auditRows: string
	readonly auditStatement: string
}

/**
 * A tool: its name, its title (what it tells its caller it does), its call (ToolCall: no HTTP endpoint, so only its MCP
 * endpoint reaches it), whether it renders an MCP Apps view (McpToolUi), and whether a person confirms each call before
 * it runs (McpConfirm).
 */
export interface McpTool<S> {
	readonly name: string
	readonly title: string
	readonly call: ToolCall<S>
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
	readonly ui: McpToolUi
	readonly confirm: McpConfirm
}

/**
 * Whether a call is confirmed by a person before it runs: `none`; or `elicit`, a write's alone, asked over MCP
 * 2026-07-28's form elicitation (MRTR): the form states `message` and the call's exact arguments, and asks `fields`;
 * the accept and the arguments arrive in one request, and the write runs on exactly those arguments. A client of a 2025
 * revision, or one that declares no form elicitation, is refused (-32021) and nothing runs.
 */
export type McpConfirm =
	| { readonly kind: "none" }
	| {
			readonly kind: "elicit"
			readonly message: string
			readonly fields: ReadonlyArray<McpConfirmField>
	  }

/** A field a confirmation form asks, every one required: a yes or no, a text, or one of its options. */
export type McpConfirmField =
	| {
			readonly kind: "boolean" | "text"
			readonly name: string
			readonly title: string
			readonly description: string
	  }
	| {
			readonly kind: "choice"
			readonly name: string
			readonly title: string
			readonly description: string
			readonly options: readonly [McpConfirmOption, ...ReadonlyArray<McpConfirmOption>]
	  }

/** One option of a choice field: the value it answers and its title. */
export interface McpConfirmOption {
	readonly value: string
	readonly title: string
}

/**
 * How a tool meets MCP Apps (ext-apps 2026-01-26): `none`, content alone, callable by the model and by apps (MCP Apps'
 * default); `app`, rendered in one of its MCP endpoint's app resources, by name, callable as `visibility` says; or
 * `viewless`, no view of its own, callable by the model alone or by views alone (`visibility`).
 */
export type McpToolUi =
	| { readonly kind: "none" }
	| { readonly kind: "app"; readonly resource: string; readonly visibility: McpVisibility }
	| { readonly kind: "viewless"; readonly visibility: McpVisibility }

/** Who may call a tool: the model, apps (views), or both; never neither. */
export type McpVisibility = readonly ["model"] | readonly ["app"] | readonly ["model", "app"]

/**
 * A resource of an MCP endpoint, by name: a `text` (`grizzle://<login>/<name>`, plain text), or an `app`, an MCP Apps
 * view (`ui://<login>/<name>`, `text/html;profile=mcp-app`): its HTML5 document, its content security policy's four
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * lists of sources, the permissions it asks, and its border.
=======
 * lists of sources, the permissions it asks, and its border. A resource states no description: the schema gives it none.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * lists of sources, the permissions it asks, and its border. A resource states no description: the schema gives it none.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * lists of sources, the permissions it asks, and its border. A resource states no description: the schema gives it none.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * lists of sources, the permissions it asks, and its border. A resource states no description: the schema gives it none.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 */
export type McpResource =
	| {
			readonly kind: "text"
			readonly name: string
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			readonly description: string
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			readonly text: string
	  }
	| {
			readonly kind: "app"
			readonly name: string
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			readonly description: string
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			readonly html: string
			readonly csp: McpCsp
			readonly permissions: McpPermissions
			readonly border: "visible" | "none" | "host"
	  }

/** An app's content security policy (MCP Apps `_meta.ui.csp`): each list's sources, any list possibly empty. */
export interface McpCsp {
	readonly connectDomains: ReadonlyArray<CspSource>
	readonly resourceDomains: ReadonlyArray<CspSource>
	readonly frameDomains: ReadonlyArray<CspSource>
	readonly baseUriDomains: ReadonlyArray<CspSource>
}

/**
 * One source of a CSP list: an origin as the schema wrote it (`https://<dns host>`, no address, path or port), or a
 * setting the mount binds at deploy (`mcpSettings`), an origin fixed per deployment, such as a signed media host.
 */
export type CspSource =
	| { readonly kind: "origin"; readonly origin: string }
	| { readonly kind: "setting"; readonly name: string }

/** The device permissions an app asks (MCP Apps `_meta.ui.permissions`), each asked or not. */
export interface McpPermissions {
	readonly camera: boolean
	readonly microphone: boolean
	readonly geolocation: boolean
	readonly clipboardWrite: boolean
}
