/**
 * The erasure lint (CUTOVER-3 T2): a generated module is specialized code, never a disguised interpreter. An
 * interpreter branches at run time on a static description of the schema; specialized code has no such description
 * left, so every branch it takes is on a run-time value (an input, a reply, a deadline). Each rule refuses one shape a
 * description survives in. It is an oxlint plugin (oxlint parses, this module judges), run by lintGenerated over every
 * emitted `.g.js` and `.g.ts`.
 *
 * - specifier: a module loads `effect` (or one of its subpaths), `pg` in a type position, and its own login module
 *   (`./<login>.login.g.js`) alone. No package of grizzle's, no absolute, `file:`, escaping or computed specifier, no
 *   `/// <reference>`, no `require`: the dependency closure is what the module spells.
 * - descriptor-export: no export holds, outside a function body, an object literal with a descriptor's key (a program's
 *   `tag`, `prepared`, `calls`, `refusals`, `form`, `stagingTables`, a statement's `params` or `columns`, a codec's
 *   `encode` or `decode`): a table an interpreter would walk.
 * - freeze: no `Object.freeze` and no `frozen(...)`: freezing is what a shared descriptor needs, never a function.
 * - interpreter-parameter: no function takes a program, its refusals, its form, its staging tables or a login, nor a
 *   statement's text beside a decode callback.
 * - descriptor-index: no `calls[...]`, `refusals[...]`, `roles[...]` or `stagingTables[...]`, and no computed index
 *   into a module-level table of records.
 * - descriptor-search: no `find`, `findFirst`, `findIndex`, `filter`, `some`, `every`, `forEach`, `map` or `reduce`
 *   over refusals, domains, checks or constraints, nor over a module-level table of records: print a switch.
 * - dead-declaration: every declaration of the module is reached from an export, so no unused codec or protocol is
 *   carried along.
 */
import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import type { AnyNode, Context, NodeOf, Plugin } from "@bjornpagen/devtools/oxlint/rule"
import { problem } from "@bjornpagen/devtools/oxlint/rule"
import { ancestorsOf, bindingOf, parametersOf } from "@bjornpagen/devtools/oxlint/syntax"

/** The keys a description of a program, a statement or a codec is made of. */
const DESCRIPTOR_KEYS: ReadonlyArray<string> = [
	"tag",
	"prepared",
	"calls",
	"refusals",
	"form",
	"stagingTables",
	"params",
	"columns",
	"cardinality",
	"bindingFormatVersion",
	"encode",
	"decode"
]

/** The parameter names an interpreter takes its description by. */
const DESCRIPTION_PARAMETERS: ReadonlyArray<string> = [
	"program",
	"refusals",
	"form",
	"stagingTables",
	"login",
	"descriptor"
]

/** The fields an interpreter indexes by a run-time key. */
const INDEXED_TABLES: ReadonlyArray<string> = ["calls", "refusals", "roles", "stagingTables"]

/** The searches and walks of an array. */
const WALKS: ReadonlyArray<string> = [
	"find",
	"findFirst",
	"findIndex",
	"findLast",
	"filter",
	"some",
	"every",
	"forEach",
	"map",
	"reduce"
]

/** What a walk over a name like these walks: a refusal table, a domain's checks. */
const SEARCHED = /refusal|domain|check|constraint/i

/** A specifier a generated module may load at run time. */
const isRuntimeSpecifier = (specifier: string): boolean =>
	specifier === "effect" ||
	/^effect\/[a-z][a-z-]*$/.test(specifier) ||
	/^\.\/[A-Za-z0-9_-]+\.login\.g\.js$/.test(specifier)

/** A specifier a declaration may name: the run-time ones and `pg`'s types. */
const isTypeSpecifier = (specifier: string): boolean =>
	isRuntimeSpecifier(specifier) || specifier === "pg"

const isFunction = (node: AnyNode): boolean =>
	node.type === "FunctionDeclaration" ||
	node.type === "FunctionExpression" ||
	node.type === "ArrowFunctionExpression"

/** The names a parameter binds: an identifier, or every name of a destructuring. */
const boundNames = (node: AnyNode): ReadonlyArray<string> => {
	switch (node.type) {
		case "Identifier":
			return [node.name]
		case "AssignmentPattern":
			return boundNames(node.left)
		case "RestElement":
			return boundNames(node.argument)
		case "ArrayPattern":
			return node.elements.flatMap((e) => (e === null ? [] : boundNames(e)))
		case "ObjectPattern":
			return node.properties.flatMap((p) =>
				p.type === "RestElement" ? boundNames(p.argument) : boundNames(p.value)
			)
		default:
			return []
	}
}

/** The property name a member access or an object key spells, if it spells one. */
const keyName = (node: AnyNode): string | null => {
	if (node.type === "Identifier") {
		return node.name
	}
	if (node.type === "Literal" && typeof node.value === "string") {
		return node.value
	}
	return null
}

/** The last name of an access path: `a.b.calls` is `calls`, `calls` is `calls`. */
const lastName = (node: AnyNode): string | null => {
	if (node.type === "Identifier") {
		return node.name
	}
	if (node.type === "MemberExpression" && !node.computed) {
		return keyName(node.property)
	}
	return null
}

/** The top-level statement a node is part of. */
const topStatementOf = (node: AnyNode): AnyNode | null => {
	const chain = [node, ...ancestorsOf(node)]
	const index = chain.findIndex((n) => n.parent !== null && n.parent.type === "Program")
	return index === -1 ? null : (chain[index] ?? null)
}

/** Whether a node lies inside a function body below the top-level statement holding it. */
const insideFunction = (node: AnyNode): boolean => ancestorsOf(node).some(isFunction)

/** A module-level table of records: `const t = [{...}, ...]` at the top level. */
const recordTablesOf = (program: NodeOf<"Program">): ReadonlySet<string> =>
	new Set(
		program.body.flatMap((statement) => {
			const declaration =
				statement.type === "ExportNamedDeclaration" ? statement.declaration : statement
			if (declaration === null || declaration.type !== "VariableDeclaration") {
				return []
			}
			return declaration.declarations.flatMap((d) =>
				d.id.type === "Identifier" &&
				d.init !== null &&
				((d.init.type === "ArrayExpression" &&
					d.init.elements.some((e) => e !== null && e.type === "ObjectExpression")) ||
					d.init.type === "ObjectExpression")
					? [d.id.name]
					: []
			)
		})
	)

/** The names a top-level statement declares, and whether it is exported. */
const declared = (
	statement: AnyNode
): { readonly names: ReadonlyArray<string>; readonly exported: boolean } => {
	const exported =
		statement.type === "ExportNamedDeclaration" || statement.type === "ExportDefaultDeclaration"
	const declaration =
		statement.type === "ExportNamedDeclaration"
			? statement.declaration
			: statement.type === "ExportDefaultDeclaration"
				? statement.declaration
				: statement
	if (declaration === null) {
		return { names: [], exported }
	}
	switch (declaration.type) {
		case "VariableDeclaration":
			return { names: declaration.declarations.flatMap((d) => boundNames(d.id)), exported }
		case "FunctionDeclaration":
		case "ClassDeclaration":
			return { names: declaration.id === null ? [] : [declaration.id.name], exported }
		default:
			return { names: [], exported }
	}
}

/** Whether an identifier is a reference, not a key, a member name or a declaration's own name. */
const isReference = (node: NodeOf<"Identifier">): boolean => {
	const parent = node.parent
	if (parent === null) {
		return false
	}
	if (parent.type === "MemberExpression" && parent.property === node && !parent.computed) {
		return false
	}
	if (
		(parent.type === "Property" || parent.type === "MethodDefinition") &&
		parent.key === node &&
		!parent.computed &&
		!(parent.type === "Property" && parent.shorthand)
	) {
		return false
	}
	if (
		(parent.type === "VariableDeclarator" ||
			parent.type === "FunctionDeclaration" ||
			parent.type === "ClassDeclaration") &&
		parent.id === node
	) {
		return parent.parent?.type === "Program" ? false : true
	}
	return true
}

const report = (context: Context, node: AnyNode, message: string): void => {
	context.report({ node, message })
}

const specifier = problem((context) => {
	const runtimeOnly = !context.filename.endsWith(".d.ts")
	const judge = (node: AnyNode, source: AnyNode | null, typeOnly: boolean): void => {
		if (source === null) {
			return
		}
		if (source.type !== "Literal" || typeof source.value !== "string") {
			report(context, node, "a computed specifier: the closure is what the module spells")
			return
		}
		const ok =
			typeOnly || !runtimeOnly ? isTypeSpecifier(source.value) : isRuntimeSpecifier(source.value)
		if (!ok) {
			report(
				context,
				node,
				`loads ${source.value}: a generated module loads effect and its login module alone`
			)
		}
	}
	return {
		ImportDeclaration: (node) => judge(node, node.source, node.importKind === "type"),
		ExportNamedDeclaration: (node) => judge(node, node.source, node.exportKind === "type"),
		ExportAllDeclaration: (node) => judge(node, node.source, node.exportKind === "type"),
		ImportExpression: (node) => judge(node, node.source, false),
		CallExpression: (node) => {
			if (
				node.callee.type === "Identifier" &&
				(node.callee.name === "require" || node.callee.name === "createRequire")
			) {
				report(context, node, "CommonJS loading: a generated module loads by static import")
			}
		},
		Program: (node) => {
			for (const comment of context.sourceCode.getAllComments()) {
				if (/^\/\s*<reference\b/.test(comment.value)) {
					report(context, node, `a triple-slash reference (${comment.value.trim()})`)
				}
			}
		}
	}
})

const descriptorExport = problem((context) => ({
	ObjectExpression: (node) => {
		const top = topStatementOf(node)
		if (
			top === null ||
			(top.type !== "ExportNamedDeclaration" && top.type !== "ExportDefaultDeclaration") ||
			insideFunction(node)
		) {
			return
		}
		const keys = node.properties.flatMap((p) =>
			p.type === "Property" && !p.computed ? [keyName(p.key)] : []
		)
		const found = keys.filter((k) => k !== null && DESCRIPTOR_KEYS.includes(k))
		if (found.length > 0) {
			report(
				context,
				node,
				`an exported description (${found.join(", ")}): export the specialized function instead`
			)
		}
	}
}))

const freeze = problem((context) => ({
	CallExpression: (node) => {
		const name = lastName(node.callee)
		if (name === "freeze" || name === "frozen") {
			report(context, node, `${name}(...): a frozen value is a shared description`)
		}
	}
}))

const interpreterParameter = problem((context) => {
	const judge = (node: AnyNode): void => {
		const names = parametersOf(node).flatMap((p) => boundNames(bindingOf(p)))
		const description = names.filter((n) => DESCRIPTION_PARAMETERS.includes(n))
		if (description.length > 0) {
			report(
				context,
				node,
				`takes ${description.join(", ")}: a function of a description interprets it`
			)
		}
		const text = names.some((n) => /^(sql|text|statement|query)$/.test(n))
		const decode = names.some((n) => /^decode/.test(n))
		if (text && decode) {
			report(context, node, "takes a statement's text and its decoder: print the call instead")
		}
	}
	return {
		FunctionDeclaration: judge,
		FunctionExpression: judge,
		ArrowFunctionExpression: judge
	}
})

const descriptorIndex = problem((context) => {
	const tables = new Set<string>()
	return {
		Program: (node) => {
			for (const name of recordTablesOf(node)) {
				tables.add(name)
			}
		},
		MemberExpression: (node) => {
			if (!node.computed || node.property.type === "Literal") {
				return
			}
			const name = lastName(node.object)
			if (name !== null && (INDEXED_TABLES.includes(name) || tables.has(name))) {
				report(context, node, `${name}[...]: a run-time index into a description`)
			}
		}
	}
})

const descriptorSearch = problem((context) => {
	const tables = new Set<string>()
	return {
		Program: (node) => {
			for (const name of recordTablesOf(node)) {
				tables.add(name)
			}
		},
		CallExpression: (node) => {
			const walk = lastName(node.callee)
			if (walk === null || !WALKS.includes(walk)) {
				return
			}
			// `refusals.find(f)` walks its receiver; `Arr.findFirst(refusals, f)` its first argument.
			const receiver = node.callee.type === "MemberExpression" ? lastName(node.callee.object) : null
			const first = node.arguments[0]
			const argument = first === undefined ? null : lastName(first)
			for (const over of [receiver, argument]) {
				if (over !== null && (SEARCHED.test(over) || tables.has(over))) {
					report(context, node, `${walk} over ${over}: a walk over a description; print a switch`)
					return
				}
			}
		}
	}
})

const deadDeclaration = problem((context) => {
	const edges = new Map<AnyNode, Set<string>>()
	return {
		Identifier: (node) => {
			if (!isReference(node)) {
				return
			}
			const top = topStatementOf(node)
			if (top === null) {
				return
			}
			const set = edges.get(top) ?? new Set<string>()
			set.add(node.name)
			edges.set(top, set)
		},
		"Program:exit": (program) => {
			const owner = new Map<string, AnyNode>()
			const roots: Array<AnyNode> = []
			for (const statement of program.body) {
				const { names, exported } = declared(statement)
				for (const name of names) {
					owner.set(name, statement)
				}
				if (exported || names.length === 0) {
					roots.push(statement)
				}
			}
			const reached = new Set<AnyNode>(roots)
			const queue = [...roots]
			for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
				for (const name of edges.get(next) ?? []) {
					const target = owner.get(name)
					if (target !== undefined && !reached.has(target)) {
						reached.add(target)
						queue.push(target)
					}
				}
			}
			for (const statement of program.body) {
				if (!reached.has(statement)) {
					report(
						context,
						statement,
						`${declared(statement).names.join(", ")} is reached from no export: emit only what is called`
					)
				}
			}
		}
	}
})

/** The erasure lint as oxlint loads it. */
const plugin: Plugin = {
	meta: { name: "erasure" },
	rules: {
		specifier,
		"descriptor-export": descriptorExport,
		freeze,
		"interpreter-parameter": interpreterParameter,
		"descriptor-index": descriptorIndex,
		"descriptor-search": descriptorSearch,
		"dead-declaration": deadDeclaration
	}
}
export default plugin

/** One finding: the rule, the file and line, and what it saw. */
export interface Finding {
	readonly rule: string
	readonly file: string
	readonly line: number
	readonly message: string
}

/** A JSON text's value, of no type until a reader narrows it. */
const parsed = (text: string): unknown => JSON.parse(text)

const member = (value: unknown, key: string): unknown =>
	typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined

/**
 * Lints `files` (absolute paths) with this repository's oxlint and this plugin alone (no built-in rule), and answers
 * every finding. A file the lint cannot read is a finding too, never a pass.
 */
export const lintGenerated = (
	root: string,
	files: ReadonlyArray<string>
): ReadonlyArray<Finding> => {
	const dir = mkdtempSync(join(tmpdir(), "grizzle-erasure-lint-"))
	try {
		const config = join(dir, "oxlintrc.json")
		writeFileSync(
			config,
			JSON.stringify({
				plugins: [],
				jsPlugins: [resolve(dirname(new URL(import.meta.url).pathname), "lint.ts")],
				categories: {
					correctness: "off",
					nursery: "off",
					pedantic: "off",
					perf: "off",
					restriction: "off",
					style: "off",
					suspicious: "off"
				},
				rules: Object.fromEntries(Object.keys(plugin.rules).map((r) => [`erasure/${r}`, "error"]))
			})
		)
		const out = (() => {
			try {
				return execFileSync(
					join(root, "node_modules/.bin/oxlint"),
					["-c", config, "--format=json", "--no-ignore", ...files],
					{ cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }
				)
			} catch (e) {
				const stdout = member(e, "stdout")
				if (typeof stdout === "string" && stdout.trim() !== "") {
					return stdout
				}
				throw e
			}
		})()
		const diagnostics = member(parsed(out), "diagnostics")
		const linted = member(parsed(out), "number_of_files")
		if (!Array.isArray(diagnostics) || linted !== files.length) {
			throw new Error(`erasure lint: oxlint linted ${String(linted)} of ${files.length} files`)
		}
		return diagnostics.map((d: unknown): Finding => {
			const code = String(member(d, "code"))
			const labels = member(d, "labels")
			const first = Array.isArray(labels) ? labels[0] : undefined
			return {
				rule: code.replace(/^erasure\((.*)\)$/, "$1"),
				file: String(member(d, "filename")),
				line: Number(member(member(first, "span"), "line")),
				message: String(member(d, "message"))
			}
		})
	} finally {
		rmSync(dir, { recursive: true, force: true })
	}
}
