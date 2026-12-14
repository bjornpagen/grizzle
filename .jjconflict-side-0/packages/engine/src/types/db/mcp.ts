import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type {
	AppCspField,
	CspSource,
	McpAppPermission,
	McpConfirm,
	McpVisibility
} from "#compiler/core/door.ts"
import type { WriteEffect } from "#compiler/core/effect.ts"
import type { MembersTyped, Refusal } from "#compiler/types/core/phantom.ts"
import type { Answered, AnyWorkload, Clocked } from "#compiler/types/db/workload.ts"
import type { OrderedBase, QueryBase } from "#compiler/types/query/query.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import type { AnyLogin, AnyRole, Login } from "#compiler/types/schema/world.ts"

export type { McpConfirm, McpConfirmField } from "#compiler/core/door.ts"

/**
 * A tool's view: none, a tool the model and any view call; an app, the door's app resource `resource` by its name,
 * which the host renders for the tool's results, the tool called by whom `visibility` states; or viewless, a tool of no
 * view called by the model alone or by the door's views alone (a view's helper, which no model sees).
 */
export type McpToolUi =
	| { readonly kind: "none" }
	| { readonly kind: "app"; readonly resource: string; readonly visibility: McpVisibility }
	| { readonly kind: "viewless"; readonly visibility: readonly ["model"] | readonly ["app"] }

/** The tool a read program is: what it does, in a title and a description, and its view. */
export interface ReadTool {
	readonly title: string
	readonly description: string
	readonly ui: McpToolUi
}

/**
 * The tool a write program is: what it does, in a title and a description, its effect (core/effect.ts WriteEffect),
 * whether its person confirms each call before it commits (McpConfirm), neither of which a read's tool has a member
 * for, and its view.
 */
export interface WriteTool {
	readonly title: string
	readonly description: string
	readonly effect: WriteEffect
	readonly confirm: McpConfirm
	readonly ui: McpToolUi
}

/** The program a clocked member serves, or the member itself: what tells a read from a write. */
type Unclocked<X> = X extends unknown
	? "clocked" extends keyof X
		? X["clocked" & keyof X]
		: X
	: never

/**
 * The tool a program is, told by its keys alone, never by its schema: a ChangeSet's (its reads), clocked or not, is a
 * write's; every other, an answered, paged or clocked read's among them, a read's.
 */
type ToolOf<X> = [Unclocked<X>] extends [never]
	? never
	: "reads" extends keyof Unclocked<X>
		? WriteTool
		: ReadTool

/** The programs of a login's workloads, a union of their records. */
type ProgramsOfWorkloads<Ws> =
	Ws extends ReadonlyArray<infer W> ? (W extends { readonly programs: infer P } ? P : never) : never

/** Every key of a union of records. */
type UnionKeys<P> = P extends unknown ? keyof P : never

/** The member of a union of records at `K`, from whichever record holds it. */
type ValueAt<P, K extends PropertyKey> = P extends unknown
	? K extends keyof P
		? P[K]
		: never
	: never

/** The tools of a login's workloads `Ws`: one per program, by its name, a read's or a write's (ToolOf). */
export type ToolsOf<Ws> = {
	readonly [K in UnionKeys<ProgramsOfWorkloads<Ws>> & string]: ToolOf<
		ValueAt<ProgramsOfWorkloads<Ws>, K>
	>
}

/** The names of `Tools`' entries that name no program of `Expected`, and its read tools that state an effect. */
type Excess<Tools, Expected> =
	| Exclude<keyof Tools, keyof Expected>
	| {
			readonly [K in keyof Tools & keyof Expected]: [
				Exclude<keyof Tools[K], keyof Expected[K]>
			] extends [never]
				? never
				: K
	  }[keyof Tools & keyof Expected]

/**
 * The verdict on a door's tools: unknown where they state exactly the login's programs, each exactly its kind's
 * members, else the refusal. A record of programs it lacks fails ToolsOf itself; excess members are this check's, as a
 * record a variable holds is never checked for them.
 */
type ToolsExact<Tools, Expected> = [Excess<Tools, Expected>] extends [never]
	? unknown
	: Refusal<"an MCP door's tools name exactly the login's programs: a read's { title, description, ui }, a write's { title, description, effect, confirm, ui }">

/**
 * The origins an app's view may reach beyond its own document (MCP Apps `McpUiResourceCsp`), each list of sources
 * (core/door.ts CspSource): an origin as written, `https://host[:port]`, a host's leading label `*` for its subdomains,
 * the view's connections also `wss://`; or a setting by its name, bound to such an origin when the door's handler is
 * built. Its lists: its connections (`connectDomains`), its images, scripts, styles, fonts and media
 * (`resourceDomains`), its frames (`frameDomains`) and its base URI (`baseUriDomains`). An empty list adds none to the
 * host's restrictive default.
 */
export type McpAppCsp = { readonly [F in AppCspField]: ReadonlyArray<CspSource> }

/**
 * What a door's MCP Apps views may call: its reads alone, so no tool a view may call writes; or its reads and its
 * writes.
 */
export type McpAppsCall = "reads" | "readsAndWrites"

/**
 * A resource a door serves: a text, its name, title, description, media type and text, each as written; or an app, an
 * MCP Apps view, its name, title, description and HTML document, the origins it reaches (csp), the permissions it asks
 * for, and whether it prefers its host's border, served as `text/html;profile=mcp-app` at `ui://<login>/<name>`.
 */
export type McpResource =
	| {
			readonly kind: "text"
			readonly name: string
			readonly title: string
			readonly description: string
			readonly mimeType: string
			readonly text: string
	  }
	| {
			readonly kind: "app"
			readonly name: string
			readonly title: string
			readonly description: string
			readonly html: string
			readonly csp: McpAppCsp
			readonly permissions: ReadonlyArray<McpAppPermission>
			readonly prefersBorder: boolean
	  }

/**
 * The resources a door serves: none, or at least one, listed; a door listing some answers resources/list and
 * resources/read, and its own tool read_resource reads them.
 */
export type McpResources =
	| { readonly kind: "none" }
	| { readonly kind: "listed"; readonly items: NonEmptyReadonlyArray<McpResource> }

/**
 * A door's protected resource as its declaration states it (text resource.ts): its canonical https URI, the
 * authorization servers that issue its tokens, and the scopes every token holds.
 */
export interface McpProtectedResource {
	readonly uri: string
	readonly authorizationServers: NonEmptyReadonlyArray<string>
	readonly scopes: NonEmptyReadonlyArray<string>
}

/** A door's admission read: answered(...) or clocked(...) of a query or an ordered query. */
export type McpAdmission =
	| Answered<QueryBase | OrderedBase>
	| Clocked<QueryBase | OrderedBase, { readonly [name: string]: unknown }>

/**
 * A door's declaration over a login of workloads `Ws`: its title and instructions, what its views may call, the
 * resources it serves, its
 * protected resource, its admission read, and its tools, one per program of the login (ToolsOf).
 */
export interface McpDeclaration<Ws, Tools> {
	readonly title: string
	readonly instructions: string
	readonly apps: McpAppsCall
	readonly resources: McpResources
	readonly resource: McpProtectedResource
	readonly admission: McpAdmission
	readonly tools: Tools & ToolsExact<Tools, ToolsOf<Ws>> & MembersTyped<Tools>
}

/** The refusal of a login whose programs take a name the door's own tool holds. */
type NamesApart<Ws> =
	"read_resource" extends UnionKeys<ProgramsOfWorkloads<Ws>>
		? Refusal<"an MCP door names no program read_resource, the name of its own tool">
		: unknown

/**
 * A login served through an MCP door, which stands in a configuration's logins in place of its login: the login, and,
 * held by the value apart from it, its door's declaration parsed (program/workload/mcp.ts).
 */
export interface McpLogin<L extends AnyLogin> {
	readonly kind: "mcp"
	readonly login: L
}

/** Any login served through an MCP door. */
export type AnyMcpLogin = McpLogin<AnyLogin>

/**
 * mcp(login, declaration): the login served through an MCP door, its declaration's tools one per program of the login's
 * one role, each a read's or a write's (ToolsOf), checked against the login's workloads by their keys alone.
 */
export type McpConstructor = <
	Base extends AnySchema,
	const Name extends string,
	const Role extends AnyRole,
	const Ws extends ReadonlyArray<AnyWorkload>,
	const Tools extends ToolsOf<Ws>
>(
	login: Login<Base, Name, readonly [Role], Ws> & NamesApart<Ws>,
	declaration: McpDeclaration<Ws, Tools>
) => McpLogin<Login<Base, Name, readonly [Role], Ws>>
