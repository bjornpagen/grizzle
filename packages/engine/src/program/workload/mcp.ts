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
import { admissionProgram, readResourceTool } from "#compiler/core/door.ts"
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
import type { McpConstructor } from "#compiler/types/db/mcp.ts"
import type { AnyLogin } from "#compiler/types/schema/world.ts"

/** A tool of a door, by its program: a read's prose, or a write's prose and effect. */
export type ParsedMcpTool =
	| {
			readonly kind: "read"
			readonly name: ProgramName
			readonly title: string
			readonly description: string
	  }
	| {
			readonly kind: "write"
			readonly name: ProgramName
			readonly title: string
			readonly description: string
			readonly effect: WriteEffect
	  }

/** A resource a door serves, as declared, its name checked (resourceNameOf). */
export interface ParsedMcpResource {
	readonly name: string
	readonly title: string
	readonly description: string
	readonly mimeType: string
	readonly text: string
}

/** The resources a door serves: none, or at least one. */
export type ParsedMcpResources =
	| { readonly kind: "none" }
	| { readonly kind: "listed"; readonly items: NonEmptyReadonlyArray<ParsedMcpResource> }

/**
 * A door's declaration read (mcp): its title and instructions, the resources it serves, its protected resource, its
 * admission read, a workload of the login's role of one program, named `admission` (core/door.ts admissionProgram), answered and
 * taking no input, which the login serves beside its own workloads (adapter/served/login.ts builtLogin) and the door
 * alone runs; and its tools, one per program of the login's own workloads, in the login's order of them.
 */
export interface ParsedMcp {
	readonly title: string
	readonly instructions: string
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
	"resources",
	"resource",
	"admission",
	"tools"
] as const
const readToolMembers = ["title", "description"] as const
const writeToolMembers = ["title", "description", "effect"] as const
const resourceMembers = ["name", "title", "description", "mimeType", "text"] as const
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
	switch (program.kind) {
		case "query":
		case "ordered":
		case "paged":
		case "key":
			if (!exactly(entry, readToolMembers)) {
				return Result.err(malformedTool("a read's tool: { title, description }"))
			}
			return readCalled(program.desc) === "answered"
				? Result.ok({ kind: "read", name: program.name, title, description })
				: Result.err(refused({ kind: "live", program: program.name }))
		case "changeSet": {
			const effect = entry["effect"]
			if (!exactly(entry, writeToolMembers) || !isWriteEffect(effect)) {
				return Result.err(
					malformedTool(
						'a write\'s tool: { title, description, effect }, its effect "additive" or "final"'
					)
				)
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
			return Result.ok({ kind: "write", name: program.name, title, description, effect })
		}
	}
}

/** A door's resources read from their declaration, or the reason they are refused. */
const resourcesOf = (
	declared: unknown,
	malformedAt: (what: string) => CompileError,
	refused: (rule: McpRule) => CompileError
): Result.Result<ParsedMcpResources, CompileError> => {
	const shape =
		'resources: { kind: "none" }, or { kind: "listed", items }, at least one { name, title, description, mimeType, text }'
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
	const read: Array<ParsedMcpResource> = []
	for (const item of itemsOf(items)) {
		if (!isPlainRecord(item) || !exactly(item, resourceMembers)) {
			return Result.err(malformedAt(shape))
		}
		const { name, title, description, mimeType, text } = item
		if (
			typeof name !== "string" ||
			!isProse(title) ||
			!isProse(description) ||
			!isProse(mimeType) ||
			!isProse(text)
		) {
			return Result.err(malformedAt(shape))
		}
		if (!isResourceName(name) || read.some((other) => other.name === name)) {
			return Result.err(refused({ kind: "resourceName", name }))
		}
		read.push({ name, title, description, mimeType, text })
	}
	return isNonEmpty(read)
		? Result.ok({ kind: "listed", items: read })
		: Result.err(malformedAt(shape))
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
 * under hostRead, into the parse the door holds: a record of exactly its members, its title and instructions prose;
 * its tools a record of exactly the login's programs, each a read's `{ title, description }` or a write's `{ title,
 * description, effect }`; its resources none or listed, each named apart; its protected resource canonical; its
 * admission an answered read of the login's one role. A login of more roles than one, a live read, a program named as no
 * tool may be, an additive write that changes rows, and a refused resource, admission or protected resource are each
 * LoginRefused by its McpRule.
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
			const malformedAt = (what: string): CompileError => malformed(at, what)
			return Result.flatMap(resourcesOf(data["resources"], malformedAt, refused), (resources) =>
				Result.map(protectedOf(data["resource"], malformedAt, refused), (resource) => ({
					title,
					instructions,
					resources,
					resource,
					admission: declaration["admission"],
					tools: read
				}))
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
