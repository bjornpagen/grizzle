/**
 * What the codemod knows across a consumer's modules (project.ts): for each module's top-level bindings, whether each
 * is a read or a write, and the name a v1 workload serves it under, read from every module of the run before any is
 * rewritten. A v1 read or write was named by its workload's key, never by its binding; Next names each program at its
 * declaration, so the declaration takes the key its one workload entry gives it.
 *
 * Imports resolve as Node resolves them from the importing module (package names, `#` imports, relative paths).
 */

import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { parseSync } from "oxc-parser"
import {
	type AstNode,
	child,
	childList,
	childrenOf,
	identName,
	isNode,
	memberName,
	stringValue
} from "#scripts/codemod/rewrite.ts"

/** What a binding holds: a read (live, as v1's reads are unless answered), a read answered once, a write, or a relation. */
export type Kind = "read" | "answeredRead" | "write" | "relation"

export interface Project {
	/** The name a module's top-level binding is served under, where its workload entries name it one way. */
	readonly servedName: (file: string, binding: string) => string | undefined
	/** What a module's local name holds, through its imports. */
	readonly kindOf: (file: string, local: string) => Kind | undefined
	/** Whether a module's top-level binding is a record of programs a v1 login serves as a workload, by its keys. */
	readonly isWorkload: (file: string, binding: string) => boolean
}

/** A project that knows nothing: each module alone. */
export const noProject: Project = {
	servedName: () => undefined,
	kindOf: () => undefined,
	isWorkload: () => false
}

interface Module {
	readonly ns: ReadonlySet<string>
	readonly bindings: ReadonlyMap<string, AstNode>
	readonly imports: ReadonlyMap<string, { readonly from: string; readonly name: string }>
	readonly entries: ReadonlyArray<{ readonly key: string; readonly value: AstNode }>
	readonly loginWorkloads: ReadonlyArray<string>
}

const moduleOf = (file: string): Module | undefined => {
	const source = readFileSync(file, "utf8")
	const parsed = parseSync(file, source, { lang: file.endsWith(".tsx") ? "tsx" : "ts" })
	const program: unknown = parsed.program
	if (!isNode(program)) {
		return undefined
	}
	const ns = new Set<string>()
	const imports = new Map<string, { readonly from: string; readonly name: string }>()
	const bindings = new Map<string, AstNode>()
	const resolve = createRequire(file)
	for (const decl of childList(program, "body")) {
		if (decl.type === "ImportDeclaration") {
			const from = stringValue(child(decl, "source"))
			if (from === undefined) {
				continue
			}
			let resolved: string | undefined
			try {
				resolved = resolve.resolve(from)
			} catch {
				resolved = undefined
			}
			for (const s of childList(decl, "specifiers")) {
				const local = identName(child(s, "local"))
				if (
					from === "@bjornpagen/grizzle" &&
					s.type === "ImportNamespaceSpecifier" &&
					local !== undefined
				) {
					ns.add(local)
				}
				const imported = child(s, "imported")
				const name = identName(imported) ?? stringValue(imported)
				if (
					s.type === "ImportSpecifier" &&
					local !== undefined &&
					name !== undefined &&
					resolved !== undefined
				) {
					imports.set(local, { from: resolved, name })
				}
			}
			continue
		}
		const declaration = decl.type === "ExportNamedDeclaration" ? child(decl, "declaration") : decl
		if (declaration?.type === "VariableDeclaration") {
			for (const d of childList(declaration, "declarations")) {
				const id = identName(child(d, "id"))
				const init = child(d, "init")
				if (id !== undefined && init !== undefined) {
					bindings.set(id, init)
				}
			}
		}
	}
	const entries: Array<{ readonly key: string; readonly value: AstNode }> = []
	const loginWorkloads: Array<string> = []
	const walk = (n: AstNode): void => {
		if (n.type === "CallExpression" && gPathOf(ns, child(n, "callee")) === "login") {
			const options = childList(n, "arguments")[3]
			const workload = (options === undefined ? [] : childList(options, "properties")).find(
				(p) => identName(child(p, "key")) === "workload"
			)
			const list = workload === undefined ? undefined : child(workload, "value")
			for (const e of list === undefined ? [] : childList(list, "elements")) {
				const local = identName(e)
				if (local !== undefined) {
					loginWorkloads.push(local)
				}
			}
		}
		if (n.type === "CallExpression" && gPathOf(ns, child(n, "callee")) === "workload") {
			const record = childList(n, "arguments")[1]
			const named = identName(record)
			if (named !== undefined) {
				loginWorkloads.push(named)
			}
			for (const p of record === undefined ? [] : childList(record, "properties")) {
				const k = child(p, "key")
				const key = identName(k) ?? stringValue(k)
				const value = child(p, "value")
				if (p.type === "Property" && key !== undefined && value !== undefined) {
					entries.push({ key, value })
				}
			}
		}
		childrenOf(n).forEach(walk)
	}
	walk(program)
	return { ns, bindings, imports, entries, loginWorkloads }
}

const gPathOf = (ns: ReadonlySet<string>, n: AstNode | undefined): string | undefined => {
	if (n === undefined) {
		return undefined
	}
	const name = identName(n)
	if (name !== undefined) {
		return ns.has(name) ? "" : undefined
	}
	const m = memberName(n)
	const base = m === undefined ? undefined : gPathOf(ns, child(n, "object"))
	return base === undefined || m === undefined ? undefined : base === "" ? m : `${base}.${m}`
}

/** The root call of a method chain: `g.query(L)` of `g.query(L).rule(...).orderBy(...)`. */
const chainHead = (n: AstNode): AstNode => {
	let at = n
	for (;;) {
		const callee = at.type === "CallExpression" ? child(at, "callee") : undefined
		const object = callee?.type === "MemberExpression" ? child(callee, "object") : undefined
		if (object?.type !== "CallExpression") {
			return at
		}
		at = object
	}
}

/** Reads the modules, then answers for each binding. */
export const projectOf = (files: ReadonlyArray<string>): Project => {
	const modules = new Map<string, Module>()
	for (const f of files) {
		const m = moduleOf(f)
		if (m !== undefined) {
			modules.set(f, m)
		}
	}
	/** Where a local name of a module is declared: the module and the binding, through its imports. */
	const declared = (
		file: string,
		local: string,
		depth: number
	): readonly [string, string] | undefined => {
		const m = modules.get(file)
		if (m === undefined || depth > 8) {
			return undefined
		}
		if (m.bindings.has(local)) {
			return [file, local]
		}
		const i = m.imports.get(local)
		return i === undefined ? undefined : declared(i.from, i.name, depth + 1)
	}
	const kindOfValue = (file: string, n: AstNode, depth: number): Kind | undefined => {
		const m = modules.get(file)
		if (m === undefined || depth > 8) {
			return undefined
		}
		if (n.type === "TSAsExpression" || n.type === "TSSatisfiesExpression") {
			const inner = child(n, "expression")
			return inner === undefined ? undefined : kindOfValue(file, inner, depth + 1)
		}
		const local = identName(n)
		if (local !== undefined) {
			const at = declared(file, local, 0)
			const init = at === undefined ? undefined : modules.get(at[0])?.bindings.get(at[1])
			return at === undefined || init === undefined
				? undefined
				: kindOfValue(at[0], init, depth + 1)
		}
		if (n.type !== "CallExpression") {
			return undefined
		}
		const path = gPathOf(m.ns, child(n, "callee"))
		const first = childList(n, "arguments")[0]
		if (path === "answered") {
			return first !== undefined && kindOfValue(file, first, depth + 1) === "read"
				? "answeredRead"
				: undefined
		}
		if (path === "relation" || path === "relation.generated") {
			return "relation"
		}
		const second = childList(n, "arguments")[1]
		if (path === "law" && second !== undefined) {
			return kindOfValue(file, second, depth + 1)
		}
		if ((path === "clocked" || path === "paged") && first !== undefined) {
			return kindOfValue(file, first, depth + 1)
		}
		const head = gPathOf(m.ns, child(chainHead(n), "callee"))
		return head === "query" ? "read" : head?.startsWith("ChangeSet.") === true ? "write" : undefined
	}
	const workloads = new Set<string>()
	const recordEntries = new Map<string, Array<{ readonly key: string; readonly value: AstNode }>>()
	for (const [file, m] of modules) {
		for (const local of m.loginWorkloads) {
			const at = declared(file, local, 0)
			let init = at === undefined ? undefined : modules.get(at[0])?.bindings.get(at[1])
			while (
				init !== undefined &&
				(init.type === "TSAsExpression" || init.type === "TSSatisfiesExpression")
			) {
				init = child(init, "expression")
			}
			if (at !== undefined && init?.type === "ObjectExpression") {
				workloads.add(`${at[0]}\u0000${at[1]}`)
				const list = recordEntries.get(at[0]) ?? []
				for (const p of childList(init, "properties")) {
					const k = child(p, "key")
					const key = identName(k) ?? stringValue(k)
					const value = child(p, "value")
					if (p.type === "Property" && key !== undefined && value !== undefined) {
						list.push({ key, value })
					}
				}
				recordEntries.set(at[0], list)
			}
		}
	}
	const served = new Map<string, Set<string>>()
	for (const [file, m] of modules) {
		for (const e of [...m.entries, ...(recordEntries.get(file) ?? [])]) {
			let value = e.value
			while (value.type === "CallExpression") {
				const path = gPathOf(m.ns, child(value, "callee"))
				const first = childList(value, "arguments")[0]
				if (
					first === undefined ||
					(path !== "answered" && path !== "clocked" && path !== "paged")
				) {
					break
				}
				value = first
			}
			const local = identName(value)
			const at = local === undefined ? undefined : declared(file, local, 0)
			if (at !== undefined) {
				const k = `${at[0]}\u0000${at[1]}`
				served.set(k, (served.get(k) ?? new Set()).add(e.key))
			}
		}
	}
	return {
		servedName: (file, binding) => {
			const names = served.get(`${file}\u0000${binding}`)
			const [only, ...more] = names === undefined ? [] : [...names]
			return more.length === 0 ? only : undefined
		},
		kindOf: (file, local) => {
			const m = modules.get(file)
			const at = m === undefined ? undefined : declared(file, local, 0)
			const init = at === undefined ? undefined : modules.get(at[0])?.bindings.get(at[1])
			return at === undefined || init === undefined ? undefined : kindOfValue(at[0], init, 0)
		},
		isWorkload: (file, binding) => workloads.has(`${file}\u0000${binding}`)
	}
}
