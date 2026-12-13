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
 * by its name. Its programs pair each program's tool with the wire its served file serves it by, and its admission the
 * admission read's (ParsedMcp `admission`), so a handler serves no catalogue beside a served file of another compile.
 * Its resources' texts are its own, so its digest, which the door states as its version, changes with any of them.
 * Runtime-free: its types and its one reader, which loads no compiler.
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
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

/** A tool as `tools/list` answers it: its name, its prose, its two schemas and its annotations. */
export interface CatalogueTool {
	readonly name: string
	readonly title: string
	readonly description: string
	readonly inputSchema: WireSchema
	readonly outputSchema: WireSchema
	readonly annotations: ToolAnnotations
}

/** A resource the door serves: its declaration's, and the URI it is listed and read by (resourceUri). */
export interface CatalogueResource {
	readonly uri: string
	readonly name: string
	readonly title: string
	readonly description: string
	readonly mimeType: string
	readonly text: string
}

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
 * A login's catalogue (see the module's header): its format; the login and the snapshot its served file was compiled
 * under; the server's title and instructions; its protected resource; the wire of its admission read, the program
 * named admissionProgram; its tools, in its
 * programs' order and then read_resource; the wire of each program's tool, by its name; and its resources, none or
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
	readonly programs: { readonly [tool: string]: WireDigest }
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
