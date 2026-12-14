/**
 * The writer of a login's MCP catalogue (live/catalogue.ts McpCatalogue), read off the login's served file
 * (served/forms.ts ServedFile) and its door's declaration (program/workload/mcp.ts ParsedMcp): what `grizzle generate`
 * writes to `mcp/<login>.json` for a login served through a door, as the OpenAPI document is read off the served file
 * alone. Each tool's schemas are documents of their own, every schema repeated in one written once under its root's
 * `$defs` (live/schema.ts shareSchemas).
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { type Json, writeArtifactJson } from "#compiler/core/canonical.ts"
import { admissionProgram, appMimeType, readResourceTool } from "#compiler/core/door.ts"
import type { Repeat } from "#compiler/core/effect.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { formatOf } from "#compiler/core/format-version.ts"
import { formatKey } from "#compiler/core/format.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type {
	CataloguePlainTool,
	CatalogueProgram,
	CatalogueResource,
	CatalogueTool,
	McpCatalogue,
	ToolAnnotations
} from "#compiler/live/catalogue.ts"
import { memberShape } from "#compiler/live/member.ts"
import { LeafSchemas, pointerReference, shareSchemas } from "#compiler/live/schema.ts"
import { answerSchema, argumentsSchema, type ReferencingSchema } from "#compiler/live/shape.ts"
import type { WireSchema } from "#compiler/live/wire.ts"
import type { ParsedMcp, ParsedMcpTool } from "#compiler/program/workload/mcp.ts"
import type { ServedFile, ServedMember } from "#compiler/served/forms.ts"

/** A resource of a door, as its declaration was read. */
type McpResource = Extract<ParsedMcp["resources"], { readonly kind: "listed" }>["items"][number]

/** A tool's view, as its declaration was read. */
type McpToolUi = ParsedMcpTool["ui"]

/** Where a tool's schema's definitions stand, before a definition's name: its own root's `$defs`. */
const defsPointer = "#/$defs/" as const

/**
 * A tool's schema as a document of its own: the schema, each schema repeated in it, and each it names, defined once
 * under its root's `$defs`, referenced from every place it stood. A root that stands once is never a definition, so it
 * stays the object schema it is.
 */
const toolSchema = (referencing: ReferencingSchema): WireSchema => {
	const shared = shareSchemas(
		referencing.named,
		[referencing.schema],
		pointerReference(defsPointer)
	)
	const [root] = shared.roots
	if (root === undefined || typeof root !== "object" || Array.isArray(root)) {
		return defect("a tool's schema shared to one object root")
	}
	const schema = trusted<WireSchema>(root)
	return Object.keys(shared.definitions).length === 0
		? schema
		: { ...schema, $defs: shared.definitions }
}

/**
 * The annotations of a tool (ToolAnnotations): a write's idempotent exactly where a repeat of its call changes nothing
 * (write/program/repeat.ts), `repeats` holding each write program's.
 */
const annotationsOf = (
	tool: ParsedMcpTool,
	repeats: ReadonlyMap<string, Repeat>
): ToolAnnotations => {
	if (tool.kind === "read") {
		return {
			readOnlyHint: true,
			destructiveHint: false,
			idempotentHint: true,
			openWorldHint: false
		}
	}
	const repeat = repeats.get(tool.name)
	if (repeat === undefined) {
		return defect(`the repeat of the door's write ${tool.name}`)
	}
	return {
		readOnlyHint: false,
		destructiveHint: tool.effect === "final",
		idempotentHint: repeat.kind === "unchanged",
		openWorldHint: false
	}
}

/**
 * The URI a door's resource is listed and read by, its name a URI segment as it is: a text's `grizzle://<login>/<name>`,
 * an app's `ui://<login>/<name>`, the scheme MCP Apps reads a view by.
 */
const resourceUri = (kind: McpResource["kind"], login: string, name: string): string =>
	`${kind === "app" ? "ui" : "grizzle"}://${login}/${name}`

/** A door's resource as its catalogue lists and reads it (live/catalogue.ts CatalogueResource). */
const catalogueResource = (login: string, r: McpResource): CatalogueResource => {
	const shown = {
		uri: resourceUri(r.kind, login, r.name),
		name: r.name,
		title: r.title,
		description: r.description
	}
	switch (r.kind) {
		case "text":
			return { kind: "text", ...shown, mimeType: r.mimeType, text: r.text }
		case "app":
			return {
				kind: "app",
				...shown,
				mimeType: appMimeType,
				text: r.html,
				csp: r.csp,
				permissions: r.permissions,
				prefersBorder: r.prefersBorder
			}
	}
}

/** A tool's view as its `_meta` states it, where it has one (live/catalogue.ts CatalogueTool). */
const viewed = (tool: CataloguePlainTool, ui: McpToolUi, login: string): CatalogueTool => {
	switch (ui.kind) {
		case "none":
			return tool
		case "app":
			return {
				...tool,
				_meta: {
					ui: {
						resourceUri: resourceUri("app", login, ui.resource),
						visibility: ui.visibility
					}
				}
			}
		case "viewless":
			return { ...tool, _meta: { ui: { visibility: ui.visibility } } }
	}
}

/**
 * The tool that reads a door's resources: its argument the name of one, of exactly the door's, and its answer the
 * resource's name, media type and text.
 */
const readResourceOf = (items: NonEmptyReadonlyArray<CatalogueResource>): CatalogueTool => ({
	name: readResourceTool,
	title: "Read a resource",
	description: `Reads one of the resources this server lists, by its name: ${items.map((r) => `${r.name} (${r.title})`).join(", ")}.`,
	inputSchema: {
		type: "object",
		properties: { name: { enum: items.map((r) => r.name) } },
		required: ["name"],
		additionalProperties: false
	},
	outputSchema: {
		type: "object",
		properties: {
			name: { type: "string" },
			mimeType: { type: "string" },
			text: { type: "string" }
		},
		required: ["name", "mimeType", "text"],
		additionalProperties: false
	},
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		idempotentHint: true,
		openWorldHint: false
	}
})

/** The served member of a door's program, a member of its login's one role by its name. */
const memberNamed = (members: ReadonlyArray<ServedMember>, name: string): ServedMember => {
	const member = members.find((m) => m.name === name)
	if (member === undefined) {
		return defect(`the served file serving the door's program ${name}`)
	}
	return member
}

/**
 * The catalogue of a door `mcp` over its login's served file `file` (see the module's header), `repeats` what a repeat
 * of each of its write programs' calls does, as their compile read it (write/program/repeat.ts); a member whose wire
 * shape is refused refuses it, as it refuses the login's OpenAPI document.
 */
export const mcpCatalogue = (
	file: ServedFile,
	mcp: ParsedMcp,
	repeats: ReadonlyMap<string, Repeat>
): Result.Result<McpCatalogue, CompileError> => {
	const [role] = file.roles
	const leaves = new LeafSchemas(file.schema)
	const read = Result.each(mcp.tools, (tool) => {
		const member = memberNamed(role.members, tool.name)
		return Result.map(memberShape(member, role.name, file.schema), (shape) => ({
			tool: viewed(
				{
					name: tool.name,
					title: tool.title,
					description: tool.description,
					inputSchema: toolSchema(
						argumentsSchema(shape.input, tool.name, leaves.of, pointerReference(defsPointer))
					),
					outputSchema: toolSchema({ schema: answerSchema(shape, leaves.of), named: [] }),
					annotations: annotationsOf(tool, repeats)
				},
				tool.ui,
				file.login
			),
			program: {
				wire: member.wire.digest,
				confirm: tool.kind === "write" ? tool.confirm : { kind: "none" }
			} satisfies CatalogueProgram
		}))
	})
	if (!read.ok) {
		return read
	}
	const [first, ...rest] = read.value
	if (first === undefined) {
		return defect("a tool for each of the door's programs, one at least")
	}
	const programs: NonEmptyReadonlyArray<CatalogueTool> = [first.tool, ...rest.map((t) => t.tool)]
	const resources: McpCatalogue["resources"] =
		mcp.resources.kind === "none"
			? { kind: "none" }
			: {
					kind: "listed",
					items: mapNonEmpty(mcp.resources.items, (r) => catalogueResource(file.login, r))
				}
	const tools: NonEmptyReadonlyArray<CatalogueTool> =
		resources.kind === "none" ? programs : [...programs, readResourceOf(resources.items)]
	const { uri, path, metadataPath, metadataUrl, authorizationServers, scopes } = mcp.resource
	return Result.ok({
		[formatKey]: formatOf.mcp,
		login: file.login,
		fingerprint: file.fingerprint,
		server: { title: mcp.title, instructions: mcp.instructions },
		resource: { uri, path, metadataPath, metadataUrl, authorizationServers, scopes },
		admission: memberNamed(role.members, admissionProgram).wire.digest,
		tools,
		programs: Object.fromEntries(read.value.map((t) => [t.tool.name, t.program])),
		resources
	})
}

/** The catalogue's text: canonical JSON, keys in code-unit order, and a final newline, as a served file's. */
export const mcpCatalogueText = (
	file: ServedFile,
	mcp: ParsedMcp,
	repeats: ReadonlyMap<string, Repeat>
): Result.Result<TextChunks, CompileError> =>
	Result.flatMap(mcpCatalogue(file, mcp, repeats), (catalogue) =>
		writeArtifactJson(trusted<Json>(catalogue))
	)
