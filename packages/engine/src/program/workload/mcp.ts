/**
 * A login served through an MCP door (mcp(login, declaration)): the door's declaration read once, where it is made, into
 * the parse every later step reads (ParsedMcp), and the value that stands in a configuration's logins in place of the
 * login (McpLogin). A door serves its login's one role, each program a tool of the program's name; every read is
 * answered at its call's instant, never live; each tool states what it does, a write its effect (core/effect.ts); the
 * door admits a call by one answered read of the role, before any byte of its body; and its protected resource is
 * canonical (text resource.ts). Pure: the declaration is a caller's, copied once by readCaller (core/host.ts), its
 * admission alone read off the caller's value, and every check reads the copy; it is refused as MalformedDescription
 * where it is no record of exactly its members, or as LoginRefused where it breaks a door's rule
 * (core/causes.ts McpRule).
 */
import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { type ProtectedResource, parseProtectedResource } from "@bjornpagen/grizzle-text/resource"
import { builderOfStatedArity } from "#compiler/core/builder.ts"
import { orThrow } from "#compiler/core/canonical.ts"
import type { McpRule } from "#compiler/core/causes.ts"
import {
	admissionProgram,
	type AppCspField,
	appCspFields,
	type CspSource,
	isCspOrigin,
	type McpAppPermission,
	isSettingName,
	type McpVisibility,
	readResourceTool
} from "#compiler/core/door.ts"
import { isWriteEffect, type WriteEffect } from "#compiler/core/effect.ts"
import { CompileError } from "#compiler/core/errors.ts"
import { hostRead, readCaller } from "#compiler/core/host.ts"
import type { ProgramName } from "#compiler/core/ids.ts"
import { hasProperties, isList, isPlainRecord } from "#compiler/core/record.ts"
import { loginWorkloads } from "#compiler/program/workload/login.ts"
import {
	type ParsedWorkload,
	parseWorkload,
	readCalled,
	type WorkloadProgram,
	workload
} from "#compiler/program/workload/value.ts"
import { builderLoc, malformed, ownedEntry } from "#compiler/schema/protocol.ts"
import type {
	McpAppCsp,
	McpAppsCall,
	McpConfirm,
	McpConfirmField,
	McpConstructor,
	McpResource,
	McpToolUi
} from "#compiler/types/db/mcp.ts"
import type { AnyLogin } from "#compiler/types/schema/world.ts"

/**
 * A tool of a door, by its program: a read's prose and view, or a write's prose, effect, confirmation and view, its view
 * an app resource of the door where it names one.
 */
export type ParsedMcpTool =
	| {
			readonly kind: "read"
			readonly name: ProgramName
			readonly title: string
			readonly description: string
			readonly ui: McpToolUi
	  }
	| {
			readonly kind: "write"
			readonly name: ProgramName
			readonly title: string
			readonly description: string
			readonly effect: WriteEffect
			readonly confirm: McpConfirm
			readonly ui: McpToolUi
	  }

/** The resources a door serves: none, or at least one, each named apart and checked by its kind's rules. */
export type ParsedMcpResources =
	| { readonly kind: "none" }
	| { readonly kind: "listed"; readonly items: NonEmptyReadonlyArray<McpResource> }

/**
 * A door's declaration read (mcp): its title and instructions, the resources it serves, its protected resource, its
 * admission read, a workload of the login's role of one program, named `admission` (core/door.ts admissionProgram), answered and
 * taking no input, which the login serves beside its own workloads (adapter/served/login.ts builtLogin) and the door
 * alone runs; and its tools, one per program of the login's own workloads, in the login's order of them.
 */
export interface ParsedMcp {
	readonly title: string
	readonly instructions: string
	readonly apps: McpAppsCall
	readonly resources: ParsedMcpResources
	readonly resource: ProtectedResource
	readonly admission: ParsedWorkload
	readonly tools: NonEmptyReadonlyArray<ParsedMcpTool>
}

/** Each door mcp(...) made, with its declaration read. A registry of handles, never enumerated. */
const doors = new WeakMap<object, { readonly login: AnyLogin; readonly mcp: ParsedMcp }>()

/**
 * The login and the door's declaration of a value mcp(...) made; undefined for any other value, a login among them:
 * what a configuration's read of its logins takes apart.
 */
export const parseMcpLogin = (
	value: unknown
): { readonly login: AnyLogin; readonly mcp: ParsedMcp } | undefined =>
	hasProperties(value) ? doors.get(value) : undefined

const label = "mcp"

/** The one member of a declaration readCaller leaves unread: its admission, a program, read once off the caller's value. */
const admissionMember: ReadonlySet<string> = new Set(["admission"])

/** The members of a door's declaration, of a tool's of each kind, and of a resource, each exactly these. */
const declarationMembers = [
	"title",
	"instructions",
	"apps",
	"resources",
	"resource",
	"admission",
	"tools"
] as const
const readToolMembers = ["title", "description", "ui"] as const
const writeToolMembers = ["title", "description", "effect", "confirm", "ui"] as const
const textResourceMembers = ["kind", "name", "title", "description", "mimeType", "text"] as const
const appResourceMembers = [
	"kind",
	"name",
	"title",
	"description",
	"html",
	"csp",
	"permissions",
	"prefersBorder"
] as const
const appPermissions: ReadonlyArray<McpAppPermission> = [
	"camera",
	"microphone",
	"geolocation",
	"clipboardWrite"
]
const protectedMembers = ["uri", "authorizationServers", "scopes"] as const

/** Whether a record's own keys, enumerable or not, symbols among them, are exactly `members`. */
const exactly = (
	record: Readonly<Record<string, unknown>>,
	members: ReadonlyArray<string>
): boolean => {
	const own = Reflect.ownKeys(record)
	return own.length === members.length && members.every((m) => own.includes(m))
}

/**
 * A copied list's items, read by index up to its length: a copy (readCaller) holds only data, so this runs no caller
 * code, and it reads no member a caller's list held beside its items (an own `filter` or `Symbol.iterator`).
 */
const itemsOf = (list: ReadonlyArray<unknown>): ReadonlyArray<unknown> =>
	Array.from({ length: list.length }, (_, i) => list[i])

/** A text a door states to a person's agent: a string holding more than white space. */
const isProse = (value: unknown): value is string =>
	typeof value === "string" && value.trim() !== ""

/** A tool's name a model's API takes: `[A-Za-z0-9_-]{1,64}`. */
const isToolName = (name: string): boolean =>
	name.length >= 1 &&
	name.length <= 64 &&
	Array.from(name).every(
		(c) =>
			(c >= "a" && c <= "z") ||
			(c >= "A" && c <= "Z") ||
			(c >= "0" && c <= "9") ||
			c === "_" ||
			c === "-"
	)

/** A resource's name: `[A-Za-z0-9_.-]`, one or more, never `.` or `..`, a URI's dot segments. */
const isResourceName = (name: string): boolean =>
	name !== "." &&
	name !== ".." &&
	name.length > 0 &&
	Array.from(name).every(
		(c) =>
			(c >= "a" && c <= "z") ||
			(c >= "A" && c <= "Z") ||
			(c >= "0" && c <= "9") ||
			c === "_" ||
			c === "." ||
			c === "-"
	)

/** A tool's view read from its entry's `ui`, or undefined where it is none of a view's shapes. */
const uiOf = (declared: unknown): McpToolUi | undefined => {
	if (!isPlainRecord(declared)) {
		return undefined
	}
	const kind = declared["kind"]
	if (kind === "none") {
		return exactly(declared, ["kind"]) ? { kind: "none" } : undefined
	}
	const { resource, visibility } = declared
	if (kind === "viewless") {
		const [only, ...more] = isList(visibility) ? itemsOf(visibility) : []
		return exactly(declared, ["kind", "visibility"]) && more.length === 0
			? only === "model"
				? { kind: "viewless", visibility: ["model"] }
				: only === "app"
					? { kind: "viewless", visibility: ["app"] }
					: undefined
			: undefined
	}
	if (
		kind !== "app" ||
		!exactly(declared, ["kind", "resource", "visibility"]) ||
		typeof resource !== "string" ||
		!isList(visibility)
	) {
		return undefined
	}
	const seen = itemsOf(visibility)
	const read: McpVisibility | undefined =
		seen.length === 2 && seen[0] === "model" && seen[1] === "app"
			? ["model", "app"]
			: seen.length === 1 && seen[0] === "model"
				? ["model"]
				: seen.length === 1 && seen[0] === "app"
					? ["app"]
					: undefined
	return read === undefined ? undefined : { kind: "app", resource, visibility: read }
}

/**
 * Whether a view may call a tool of view `ui`: one of no stated view (MCP Apps' visibility, by default the model's and
 * the views'), or one whose visibility holds `app`.
 */
const viewCalls = (ui: McpToolUi): boolean => {
	switch (ui.kind) {
		case "none":
			return true
		case "app":
		case "viewless":
			return ui.visibility.some((who) => who === "app")
	}
}

/** The shape a tool's view takes, as a refusal of a malformed one names it. */
const uiShape =
	'ui: { kind: "none" }, { kind: "app", resource, visibility }, its visibility ["model", "app"], ["model"] or ["app"], or { kind: "viewless", visibility }, its visibility ["model"] or ["app"]'

/** The shape a write's confirmation takes, as a refusal of a malformed one names it. */
const confirmShape =
	'confirm: { kind: "none" }, or { kind: "elicit", message, fields }, its message a text of more than white space, its fields a list of { kind: "boolean", name, title, description }, { kind: "text", name, title, description } or { kind: "choice", name, title, description, options }, its options at least one { value, title }, each a text of more than white space'

/** A choice's options read from a copy, or undefined where they are no list of at least one `{ value, title }`. */
const optionsOf = (
	declared: unknown
): NonEmptyReadonlyArray<{ readonly value: string; readonly title: string }> | undefined => {
	if (!isList(declared)) {
		return undefined
	}
	const read: Array<{ readonly value: string; readonly title: string }> = []
	for (const option of itemsOf(declared)) {
		if (!isPlainRecord(option) || !exactly(option, ["value", "title"])) {
			return undefined
		}
		const { value, title } = option
		if (!isProse(value) || !isProse(title)) {
			return undefined
		}
		read.push({ value, title })
	}
	return isNonEmpty(read) ? read : undefined
}

/** One field of a confirmation form read from a copy, or undefined where it is none of a field's shapes. */
const fieldOf = (declared: unknown): McpConfirmField | undefined => {
	if (!isPlainRecord(declared)) {
		return undefined
	}
	const { kind, name, title, description } = declared
	if (typeof name !== "string" || !isProse(title) || !isProse(description)) {
		return undefined
	}
	const shown = ["kind", "name", "title", "description"] as const
	if (kind === "boolean" || kind === "text") {
		return exactly(declared, shown) ? { kind, name, title, description } : undefined
	}
	const options = optionsOf(declared["options"])
	return kind === "choice" && exactly(declared, [...shown, "options"]) && options !== undefined
		? { kind, name, title, description, options }
		: undefined
}

/**
 * A write's confirmation read from its tool's entry, or the reason it is refused: malformed where it is none of its
 * shapes (confirmShape), refused where a field is named outside a tool's names or twice, or a choice states an option's
 * value twice.
 */
const confirmOf = (
	program: ProgramName,
	declared: unknown,
	malformedTool: (what: string) => CompileError,
	refused: (rule: McpRule) => CompileError
): Result.Result<McpConfirm, CompileError> => {
	if (!isPlainRecord(declared)) {
		return Result.err(malformedTool(confirmShape))
	}
	const kind = declared["kind"]
	if (kind === "none" && exactly(declared, ["kind"])) {
		return Result.ok({ kind: "none" })
	}
	const { message, fields } = declared
	if (
		kind !== "elicit" ||
		!exactly(declared, ["kind", "message", "fields"]) ||
		!isProse(message) ||
		!isList(fields)
	) {
		return Result.err(malformedTool(confirmShape))
	}
	const read: Array<McpConfirmField> = []
	for (const item of itemsOf(fields)) {
		const field = fieldOf(item)
		if (field === undefined) {
			return Result.err(malformedTool(confirmShape))
		}
		const why = !isToolName(field.name)
			? "name"
			: read.some((other) => other.name === field.name)
				? "twice"
				: field.kind === "choice" &&
					  new Set(field.options.map((o) => o.value)).size !== field.options.length
					? "value"
					: undefined
		if (why !== undefined) {
			return Result.err(refused({ kind: "confirmField", program, field: field.name, why }))
		}
		read.push(field)
	}
	return Result.ok({ kind: "elicit", message, fields: read })
}

/** The ops of a ChangeSet that change rows already held: what no additive write does. */
const mutating = (op: string): op is "put" | "delete" | "update" =>
	op === "put" || op === "delete" || op === "update"

/** A door's tool for `program`, read from its entry `entry`, or the reason it is refused. */
const toolOf = (
	program: WorkloadProgram,
	entry: unknown,
	malformedTool: (what: string) => CompileError,
	refused: (rule: McpRule) => CompileError
): Result.Result<ParsedMcpTool, CompileError> => {
	if (!isPlainRecord(entry)) {
		return Result.err(malformedTool("a record"))
	}
	const title = entry["title"]
	const description = entry["description"]
	if (!isProse(title) || !isProse(description)) {
		return Result.err(
			malformedTool("a title and a description, each a text of more than white space")
		)
	}
	const ui = uiOf(entry["ui"])
	if (ui === undefined) {
		return Result.err(malformedTool(uiShape))
	}
	switch (program.kind) {
		case "query":
		case "ordered":
		case "paged":
		case "key":
			if (!exactly(entry, readToolMembers)) {
				return Result.err(malformedTool("a read's tool: { title, description, ui }"))
			}
			return readCalled(program.desc) === "answered"
				? Result.ok({ kind: "read", name: program.name, title, description, ui })
				: Result.err(refused({ kind: "live", program: program.name }))
		case "changeSet": {
			const effect = entry["effect"]
			if (!exactly(entry, writeToolMembers) || !isWriteEffect(effect)) {
				return Result.err(
					malformedTool(
						'a write\'s tool: { title, description, effect, confirm, ui }, its effect "additive" or "final"'
					)
				)
			}
			const confirm = confirmOf(program.name, entry["confirm"], malformedTool, refused)
			if (Result.isErr(confirm)) {
				return confirm
			}
			const changed = program.change.desc.strata
				.flatMap((stratum) => stratum.members)
				.find((member) => mutating(member.op))
			if (effect === "additive" && changed !== undefined && mutating(changed.op)) {
				return Result.err(
					refused({
						kind: "additive",
						program: program.name,
						op: changed.op,
						relation: changed.relation
					})
				)
			}
			return Result.ok({
				kind: "write",
				name: program.name,
				title,
				description,
				effect,
				confirm: confirm.value,
				ui
			})
		}
	}
}

/** Whether `c` is ASCII white space as HTML reads it: tab, line feed, form feed, carriage return, space. */
const isHtmlSpace = (c: string): boolean =>
	c === "\t" || c === "\n" || c === "\f" || c === "\r" || c === " "

/** `text` past its leading characters that `skip` holds. */
const past = (text: string, skip: (c: string) => boolean): string => {
	const at = Array.from(text).findIndex((c) => !skip(c))
	return at === -1 ? "" : text.slice(at)
}

/**
 * Whether `html` is an HTML document: past a byte order mark and ASCII white space, the HTML doctype in any case,
 * `<!doctype`, white space, `html`, white space where stated, `>`.
 */
const isHtmlDocument = (html: string): boolean => {
	const lead = past(html.startsWith("\uFEFF") ? html.slice(1) : html, isHtmlSpace).toLowerCase()
	if (!lead.startsWith("<!doctype")) {
		return false
	}
	const name = lead.slice("<!doctype".length)
	const afterSpace = past(name, isHtmlSpace)
	return (
		afterSpace.length < name.length &&
		afterSpace.startsWith("html") &&
		past(afterSpace.slice("html".length), isHtmlSpace).startsWith(">")
	)
}

/**
 * Whether a media type states MCP Apps' profile: a parameter of it, past white space, quotes and case, is
 * `profile=mcp-app`, whatever else it states.
 */
const statesAppProfile = (mimeType: string): boolean =>
	mimeType
		.split(";")
		.slice(1)
		.some(
			(parameter) =>
				Array.from(parameter.toLowerCase())
					.filter((c) => !isHtmlSpace(c) && c !== '"' && c !== "\\")
					.join("") === "profile=mcp-app"
		)

/** A list of texts read from a copy, or undefined where it is no list or holds another value. */
const textsOf = (list: unknown): ReadonlyArray<string> | undefined => {
	if (!isList(list)) {
		return undefined
	}
	const items = itemsOf(list)
	return items.every((item): item is string => typeof item === "string") ? items : undefined
}

/** A CSP source read from a copy: an origin or a setting, by exactly its members; undefined for any other value. */
const sourceOf = (declared: unknown): CspSource | undefined => {
	if (!isPlainRecord(declared)) {
		return undefined
	}
	const { kind, origin, name } = declared
	return kind === "origin" && exactly(declared, ["kind", "origin"]) && typeof origin === "string"
		? { kind, origin }
		: kind === "setting" && exactly(declared, ["kind", "name"]) && typeof name === "string"
			? { kind, name }
			: undefined
}

/** Whether two CSP sources state one source: one origin, or one setting. */
const sameSource = (a: CspSource, b: CspSource): boolean =>
	a.kind === "origin"
		? b.kind === "origin" && a.origin === b.origin
		: b.kind === "setting" && a.name === b.name

/**
 * One list of an app's CSP, `field`, read from its declaration: undefined where it is no list of sources, else its
 * sources, or the reason one is refused: an origin the list does not take (isCspOrigin), a setting of no setting's
 * name (isSettingName), or a source stated twice.
 */
const sourcesOf = (
	resource: string,
	field: AppCspField,
	declared: unknown,
	refused: (rule: McpRule) => CompileError
): Result.Result<ReadonlyArray<CspSource>, CompileError> | undefined => {
	if (!isList(declared)) {
		return undefined
	}
	const read: Array<CspSource> = []
	for (const item of itemsOf(declared)) {
		const source = sourceOf(item)
		if (source === undefined) {
			return undefined
		}
		const taken =
			source.kind === "origin" ? isCspOrigin(source.origin, field) : isSettingName(source.name)
		if (!taken || read.some((other) => sameSource(other, source))) {
			return Result.err(refused({ kind: "appOrigin", resource, field, source }))
		}
		read.push(source)
	}
	return Result.ok(read)
}

/** An app's CSP read from its declaration, malformed where it is no record of four lists of texts, else refused. */
const cspOf = (
	resource: string,
	declared: unknown,
	malformedAt: () => CompileError,
	refused: (rule: McpRule) => CompileError
): Result.Result<McpAppCsp, CompileError> => {
	if (!isPlainRecord(declared) || !exactly(declared, appCspFields)) {
		return Result.err(malformedAt())
	}
	const read = (field: AppCspField): Result.Result<ReadonlyArray<CspSource>, CompileError> =>
		sourcesOf(resource, field, declared[field], refused) ?? Result.err(malformedAt())
	return Result.flatMap(read("connectDomains"), (connectDomains) =>
		Result.flatMap(read("resourceDomains"), (resourceDomains) =>
			Result.flatMap(read("frameDomains"), (frameDomains) =>
				Result.map(read("baseUriDomains"), (baseUriDomains) => ({
					connectDomains,
					resourceDomains,
					frameDomains,
					baseUriDomains
				}))
			)
		)
	)
}

/**
 * An app's permissions read from its declaration, in the four's order: each a permission of the four, stated once;
 * undefined for any other value.
 */
const permissionsOf = (declared: unknown): ReadonlyArray<McpAppPermission> | undefined => {
	const texts = textsOf(declared)
	if (texts === undefined) {
		return undefined
	}
	const read = appPermissions.filter((p) => texts.includes(p))
	return read.length === texts.length ? read : undefined
}

/** One resource of a door read from its declaration, or the reason it is refused. */
const resourceOf = (
	item: unknown,
	malformedAt: () => CompileError,
	refused: (rule: McpRule) => CompileError
): Result.Result<McpResource, CompileError> => {
	if (!isPlainRecord(item)) {
		return Result.err(malformedAt())
	}
	const { kind, name, title, description } = item
	if (typeof name !== "string" || !isProse(title) || !isProse(description)) {
		return Result.err(malformedAt())
	}
	switch (kind) {
		case "text": {
			const { mimeType, text } = item
			if (!exactly(item, textResourceMembers) || !isProse(mimeType) || !isProse(text)) {
				return Result.err(malformedAt())
			}
			return statesAppProfile(mimeType)
				? Result.err(refused({ kind: "appProfile", resource: name }))
				: Result.ok({ kind: "text", name, title, description, mimeType, text })
		}
		case "app": {
			const { html, prefersBorder } = item
			const permissions = permissionsOf(item["permissions"])
			if (
				!exactly(item, appResourceMembers) ||
				typeof html !== "string" ||
				typeof prefersBorder !== "boolean" ||
				permissions === undefined
			) {
				return Result.err(malformedAt())
			}
			if (!isHtmlDocument(html)) {
				return Result.err(refused({ kind: "appHtml", resource: name }))
			}
			return Result.map(cspOf(name, item["csp"], malformedAt, refused), (csp) => ({
				kind: "app",
				name,
				title,
				description,
				html,
				csp,
				permissions,
				prefersBorder
			}))
		}
		default:
			return Result.err(malformedAt())
	}
}

/** A door's resources read from their declaration, or the reason they are refused. */
const resourcesOf = (
	declared: unknown,
	malformedAt: (what: string) => CompileError,
	refused: (rule: McpRule) => CompileError
): Result.Result<ParsedMcpResources, CompileError> => {
	const shape =
		'resources: { kind: "none" }, or { kind: "listed", items }, at least one { kind: "text", name, title, description, mimeType, text } or { kind: "app", name, title, description, html, csp: { connectDomains, resourceDomains, frameDomains, baseUriDomains }, each a list of { kind: "origin", origin } or { kind: "setting", name }, permissions, prefersBorder }'
	if (!isPlainRecord(declared)) {
		return Result.err(malformedAt(shape))
	}
	const kind = declared["kind"]
	if (kind === "none" && exactly(declared, ["kind"])) {
		return Result.ok({ kind: "none" })
	}
	const items = declared["items"]
	if (kind !== "listed" || !exactly(declared, ["kind", "items"]) || !isList(items)) {
		return Result.err(malformedAt(shape))
	}
	const read: Array<McpResource> = []
	for (const item of itemsOf(items)) {
		const resource = resourceOf(item, () => malformedAt(shape), refused)
		if (Result.isErr(resource)) {
			return resource
		}
		const name = resource.value.name
		if (!isResourceName(name) || read.some((other) => other.name === name)) {
			return Result.err(refused({ kind: "resourceName", name }))
		}
		read.push(resource.value)
	}
	return isNonEmpty(read)
		? Result.ok({ kind: "listed", items: read })
		: Result.err(malformedAt(shape))
}

/**
 * The tools whose view names a resource, each held to the door's resources: refused where it names none of its app
 * resources, a text resource or a name it serves nothing by.
 */
const viewsOf = (
	tools: NonEmptyReadonlyArray<ParsedMcpTool>,
	resources: ParsedMcpResources,
	refused: (rule: McpRule) => CompileError
): Result.Result<NonEmptyReadonlyArray<ParsedMcpTool>, CompileError> => {
	const apps = resources.kind === "none" ? [] : resources.items.filter((r) => r.kind === "app")
	for (const tool of tools) {
		const ui = tool.ui
		if (ui.kind === "app" && !apps.some((app) => app.name === ui.resource)) {
			return Result.err(refused({ kind: "toolApp", program: tool.name, resource: ui.resource }))
		}
	}
	return Result.ok(tools)
}

/** A door's protected resource read from its declaration, or the reason it is refused. */
const protectedOf = (
	declared: unknown,
	malformedAt: (what: string) => CompileError,
	refused: (rule: McpRule) => CompileError
): Result.Result<ProtectedResource, CompileError> => {
	const shape =
		"resource: { uri, authorizationServers, scopes }, a text and two lists of at least one text each"
	if (!isPlainRecord(declared) || !exactly(declared, protectedMembers)) {
		return Result.err(malformedAt(shape))
	}
	const { uri, authorizationServers, scopes } = declared
	const texts = (list: unknown): Result.Result<NonEmptyReadonlyArray<string>, CompileError> => {
		const items = isList(list) ? itemsOf(list) : []
		return items.every((item): item is string => typeof item === "string") && isNonEmpty(items)
			? Result.ok(items)
			: Result.err(malformedAt(shape))
	}
	const servers = texts(authorizationServers)
	const required = texts(scopes)
	if (typeof uri !== "string" || Result.isErr(servers) || Result.isErr(required)) {
		return Result.err(malformedAt(shape))
	}
	const read = parseProtectedResource({
		uri,
		authorizationServers: servers.value,
		scopes: required.value
	})
	return Result.isErr(read)
		? Result.err(refused({ kind: "resource", fault: read.error }))
		: Result.ok(read.value)
}

/**
 * The admission read of a door over `role`, the login's one role: answered(...) or clocked(...) of a query or an ordered
 * query over a level of the role, read as a workload over the role of its one program, named admissionProgram (value.ts
 * workload), or the reason it is refused: a write, a live read, a page or a key, whose calls take the caller's input.
 */
const admissionOf = (
	declared: unknown,
	role: unknown,
	refused: (rule: McpRule) => CompileError
): ParsedWorkload => {
	const parsed = parseWorkload(workload(role, { [admissionProgram]: declared }))
	const [program] = parsed === undefined ? [] : parsed.programs
	if (parsed === undefined || program === undefined) {
		throw malformed(
			label,
			"admission: answered(read) or clocked(read, binding) of a query or an ordered query"
		)
	}
	switch (program.kind) {
		case "changeSet":
			throw refused({ kind: "admission", why: "write" })
		case "paged":
		case "key":
			throw refused({ kind: "admission", why: "input" })
		case "query":
		case "ordered":
			if (readCalled(program.desc) !== "answered") {
				throw refused({ kind: "admission", why: "live" })
			}
			return parsed
	}
}

/**
 * The door of `login` its declaration states, read (see the module's header), what mcp(login, declaration) holds and a
 * test reads with any value a JavaScript caller may pass. The login is read first, so
 * every refusal names it: a value login(...) did not build is MalformedDescription. The declaration is read once,
 * under hostRead, into the parse the door holds: a record of exactly its members, its title and instructions prose,
 * what its views call `"reads"` or `"readsAndWrites"`; its tools a record of exactly the login's programs, each a
 * read's `{ title, description, ui }` or a write's `{ title, description, effect, confirm, ui }`, its confirmation
 * none or a form the person answers before a call commits, its view an app resource of
 * the door where it names one; its resources none or listed, each named apart and held to its kind's rules; its
 * protected resource canonical; its admission an answered read of the login's one role. A login of more roles than
 * one, a live read, a program named as no tool may be, an additive write that changes rows, a confirmation form's
 * field named as no field may be or twice or a choice's option stated twice, a write a view may call
 * where views call reads alone (its program's compile, never a flag, tells a write), and a refused view, resource,
 * admission or protected resource are each LoginRefused by its McpRule.
 */
export const readMcpDeclaration = (login: unknown, declaration: unknown): ParsedMcp => {
	const entry = ownedEntry(login, "login")
	const workloads = loginWorkloads(login)
	if (entry === undefined || workloads === undefined) {
		throw malformed(label, "mcp(login, declaration): a login built by login(...)")
	}
	const name = entry.desc.name
	const at = `${label} ${name}`
	const refused = (rule: McpRule): CompileError =>
		CompileError.make({
			_tag: "LoginRefused",
			at: builderLoc(at, []),
			login: name,
			rule: { kind: "mcp", rule }
		})
	const roles = Object.values(entry.value.roles)
	const [only] = roles
	if (roles.length !== 1 || only === undefined) {
		throw refused({ kind: "roles", count: roles.length })
	}
	const programs = workloads.flatMap((w) => w.programs)
	for (const program of programs) {
		if (
			!isToolName(program.name) ||
			program.name === readResourceTool ||
			program.name === admissionProgram
		) {
			throw refused({ kind: "toolName", program: program.name })
		}
	}
	const shape = `declaration { ${declarationMembers.join(", ")} }`
	const unread = (): CompileError =>
		malformed(
			at,
			`${shape}, a record of data, holding no getter or setter, whose reading throws nothing`
		)
	const parsed = orThrow(
		hostRead(unread, () => {
			if (!isPlainRecord(declaration)) {
				return Result.err(malformed(at, shape))
			}
			const copied = readCaller(declaration, admissionMember)
			if (!copied.ok) {
				return Result.err(unread())
			}
			const { keys, data } = copied.value
			if (
				keys.length !== declarationMembers.length ||
				!declarationMembers.every((m) => keys.includes(m))
			) {
				return Result.err(malformed(at, shape))
			}
			const { title, instructions, tools } = data
			if (!isProse(title) || !isProse(instructions)) {
				return Result.err(malformed(at, "title and instructions: texts of more than white space"))
			}
			const apps: McpAppsCall | undefined =
				data["apps"] === "reads"
					? "reads"
					: data["apps"] === "readsAndWrites"
						? "readsAndWrites"
						: undefined
			if (apps === undefined) {
				return Result.err(malformed(at, 'apps: "reads" or "readsAndWrites"'))
			}
			const toolsShape = "tools: a record of the login's programs, by their names"
			if (!isPlainRecord(tools)) {
				return Result.err(malformed(at, toolsShape))
			}
			const toolKeys = Reflect.ownKeys(tools)
			if (!toolKeys.every((key) => typeof key === "string")) {
				return Result.err(malformed(at, toolsShape))
			}
			const extraTool = toolKeys.find((tool) => !programs.some((p) => p.name === tool))
			if (extraTool !== undefined) {
				return Result.err(refused({ kind: "toolExtra", tool: extraTool }))
			}
			const read: Array<ParsedMcpTool> = []
			for (const program of programs) {
				if (!Object.hasOwn(tools, program.name)) {
					return Result.err(refused({ kind: "toolMissing", program: program.name }))
				}
				const tool = toolOf(
					program,
					tools[program.name],
					(what) => malformed(`${at} tools ${program.name}`, what),
					refused
				)
				if (Result.isErr(tool)) {
					return tool
				}
				read.push(tool.value)
			}
			if (!isNonEmpty(read)) {
				return Result.err(malformed(at, "a login of at least one program, each a tool"))
			}
			const appWrite = read.find((tool) => tool.kind === "write" && viewCalls(tool.ui))
			if (apps === "reads" && appWrite !== undefined) {
				return Result.err(refused({ kind: "appWrite", program: appWrite.name }))
			}
			const malformedAt = (what: string): CompileError => malformed(at, what)
			return Result.flatMap(resourcesOf(data["resources"], malformedAt, refused), (resources) =>
				Result.flatMap(viewsOf(read, resources, refused), (viewed) =>
					Result.map(protectedOf(data["resource"], malformedAt, refused), (resource) => ({
						title,
						instructions,
						apps,
						resources,
						resource,
						admission: declaration["admission"],
						tools: viewed
					}))
				)
			)
		})
	)
	return Object.freeze({
		...parsed,
		admission: admissionOf(parsed.admission, only.role, refused)
	})
}

/** mcp(login, declaration): the login served through an MCP door, its declaration read once (readMcpDeclaration). */
export const mcp: McpConstructor = builderOfStatedArity(
	"mcp",
	[2, 2],
	"Parameters of mcp is never: its declaration's checks read the login's workloads",
	(login, declaration) => {
		const read = readMcpDeclaration(login, declaration)
		const value = Object.freeze({ kind: "mcp" as const, login })
		doors.set(value, { login, mcp: read })
		return value
	}
)
