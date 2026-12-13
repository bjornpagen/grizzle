/**
 * A login's MCP catalogue, `mcp/<login>.json` (served/forms.ts mcpPath): what its MCP door (program/workload/mcp.ts
 * ParsedMcp) states to a person's agent, which `grizzle generate` writes beside the login's served file
 * (served/catalogue.ts mcpCatalogue) and `grizzle check` compares by its bytes; the door's handler (packages/grizzle mcp)
 * reads it back here, paired with the served file it was written from.
 *
 * Its tools are its `tools/list` answer as it stands: one per program of the login's one role, by its name, its title and
 * description the declaration's, its input schema the program's arguments (live/shape.ts argumentsSchema) and its output
 * schema what one call answers whole (live/shape.ts answerSchema), each schema a document of its own, every schema
 * repeated in it written once under its `$defs`; and, where the door serves resources, `read_resource`, which reads one
 * by its name; a tool with a view states it in its `_meta.ui` (MCP Apps), the `ui://` URI of one of the door's app
 * resources. Its programs pair each program's tool with the wire its served file serves it by and with its
 * confirmation, a write's form its person answers before a call commits (core/door.ts McpConfirm), and its admission the
 * admission read's (ParsedMcp `admission`), so a handler serves no catalogue beside a served file of another compile.
 * Its resources' texts are its own, so its digest, which the door states as its version, changes with any of them.
 * Runtime-free: its types, its one reader, and an app's `_meta.ui` once its settings are bound, which load no compiler.
 */
import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import {
	type AppCspField,
	appCspFields,
	type appMimeType,
	type CspSource,
	type McpAppPermission,
	type McpConfirm,
	type McpVisibility
} from "#compiler/core/door.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { formatKey } from "#compiler/core/format.ts"
import { formattedValue } from "#compiler/core/formatted.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type { WireDigest } from "#compiler/live/member.ts"
import type { WireSchema } from "#compiler/live/wire.ts"

/**
 * What a tool states of its calls to a person's agent (MCP ToolAnnotations), every hint stated: a read's calls read
 * only and may be repeated; a write's are destructive exactly where its author declares it final (core/effect.ts), and
 * idempotent exactly where its compile proves a repeat of a call changes nothing (write/program/repeat.ts); no tool
 * reaches beyond the login's installation.
 */
export interface ToolAnnotations {
	readonly readOnlyHint: boolean
	readonly destructiveHint: boolean
	readonly idempotentHint: boolean
	readonly openWorldHint: false
}

/** A tool as `tools/list` answers it, its view aside: its name, its prose, its two schemas and its annotations. */
export interface CataloguePlainTool {
	readonly name: string
	readonly title: string
	readonly description: string
	readonly inputSchema: WireSchema
	readonly outputSchema: WireSchema
	readonly annotations: ToolAnnotations
}

/**
 * A tool's view as MCP Apps states it in the tool's `_meta.ui` (`McpUiToolMeta`): the `ui://` URI of the app resource
 * the host renders its results in, and who calls it; or, for a tool of no view, who alone calls it.
 */
export type CatalogueToolUi =
	| { readonly resourceUri: string; readonly visibility: McpVisibility }
	| { readonly visibility: readonly ["model"] | readonly ["app"] }

/**
 * A tool as `tools/list` answers it: a plain tool, or one with a view, which states it in its `_meta` under `ui`, the
 * key MCP Apps reads.
 */
export type CatalogueTool =
	| CataloguePlainTool
	| (CataloguePlainTool & { readonly _meta: { readonly ui: CatalogueToolUi } })

/**
 * An app resource's `_meta.ui` as MCP Apps states it (`UIResourceMeta`), each setting bound: its CSP, each list that
 * names an origin, by its field; each permission it asks for, by its name, holding `{}`; and whether it prefers its
 * host's border. A list or a permission left out is the host's restrictive default.
 */
export interface AppUiMeta {
	readonly csp: { readonly [field: string]: NonEmptyReadonlyArray<string> }
	readonly permissions: { readonly [permission: string]: { readonly [key: string]: never } }
	readonly prefersBorder: boolean
}

/**
 * A resource the door serves, listed and read by its URI: a text, its declaration's, at `grizzle://<login>/<name>`; or
 * an app, at `ui://<login>/<name>`, its media type `text/html;profile=mcp-app`, its text its HTML document, its CSP's
 * sources as declared (core/door.ts CspSource), its permissions and its border, which its handler states as its
 * `_meta.ui` (appUiMeta) once each setting is bound.
 */
export type CatalogueResource = CatalogueText | CatalogueApp

/** A text resource of a door (CatalogueResource). */
export interface CatalogueText {
	readonly kind: "text"
	readonly uri: string
	readonly name: string
	readonly title: string
	readonly description: string
	readonly mimeType: string
	readonly text: string
}

/** An app resource of a door (CatalogueResource). */
export interface CatalogueApp {
	readonly kind: "app"
	readonly uri: string
	readonly name: string
	readonly title: string
	readonly description: string
	readonly mimeType: typeof appMimeType
	readonly text: string
	readonly csp: { readonly [F in AppCspField]: ReadonlyArray<CspSource> }
	readonly permissions: ReadonlyArray<McpAppPermission>
	readonly prefersBorder: boolean
}

/**
 * An app's `_meta.ui` (AppUiMeta), each setting its CSP names bound by `bound`, which the handler that serves it has
 * checked binds every one to an origin its list takes (core/door.ts isCspOrigin), each origin stated once in its list
 * however many of its sources name it.
 */
export const appUiMeta = (app: CatalogueApp, bound: (setting: string) => string): AppUiMeta => ({
	csp: Object.fromEntries(
		appCspFields.flatMap((field) => {
			const stated = app.csp[field].map((source) =>
				source.kind === "origin" ? source.origin : bound(source.name)
			)
			const origins = stated.filter((origin, at) => stated.indexOf(origin) === at)
			return isNonEmpty(origins) ? [[field, origins] as const] : []
		})
	),
	permissions: Object.fromEntries(app.permissions.map((p) => [p, {}] as const)),
	prefersBorder: app.prefersBorder
})

/** Each setting a catalogue's apps name, with the app and the CSP list that names it. */
export const settingUses = (
	catalogue: McpCatalogue
): ReadonlyArray<{ readonly app: string; readonly field: AppCspField; readonly setting: string }> =>
	catalogue.resources.kind === "none"
		? []
		: catalogue.resources.items.flatMap((r) =>
				r.kind === "text"
					? []
					: appCspFields.flatMap((field) =>
							r.csp[field].flatMap((source) =>
								source.kind === "setting" ? [{ app: r.name, field, setting: source.name }] : []
							)
						)
			)

/** The protected resource a door is, its texts canonical (text resource.ts ProtectedResource). */
export interface CatalogueProtected {
	readonly uri: string
	readonly path: string
	readonly metadataPath: string
	readonly metadataUrl: string
	readonly authorizationServers: NonEmptyReadonlyArray<string>
	readonly scopes: NonEmptyReadonlyArray<string>
}

/**
 * A program's tool as the door calls it: the wire its served file serves the program by, and its confirmation, a
 * read's none.
 */
export interface CatalogueProgram {
	readonly wire: WireDigest
	readonly confirm: McpConfirm
}

/**
 * A login's catalogue (see the module's header): its format; the login and the snapshot its served file was compiled
 * under; the server's title and instructions; its protected resource; the wire of its admission read, the program
 * named admissionProgram; its tools, in its
 * programs' order and then read_resource; the wire and the confirmation of each program's tool, by its name; and its
 * resources, none or
 * listed.
 */
export interface McpCatalogue {
	readonly [formatKey]: string
	readonly login: string
	readonly fingerprint: string
	readonly server: { readonly title: string; readonly instructions: string }
	readonly resource: CatalogueProtected
	readonly admission: WireDigest
	readonly tools: NonEmptyReadonlyArray<CatalogueTool>
	readonly programs: { readonly [tool: string]: CatalogueProgram }
	readonly resources:
		| { readonly kind: "none" }
		| { readonly kind: "listed"; readonly items: NonEmptyReadonlyArray<CatalogueResource> }
}

/**
 * The catalogue a file's JSON value holds, trusted as the file `grizzle generate` wrote and `grizzle check` holds equal
 * to the compile once its format member is this grizzle's (core/formatted.ts formattedValue), as a served file is
 * (served/json.ts servedFile): a value of another format, or of none, is refused before any member is read.
 */
export const readMcpCatalogue = (json: unknown): Result.Result<McpCatalogue, CompileError> =>
	Result.map(formattedValue("mcp", json), (value) => trusted<McpCatalogue>(value))
