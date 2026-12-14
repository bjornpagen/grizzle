/**
 * What the codemod knows across a consumer's modules (project.ts): for each module's top-level bindings, whether each
 * is a read or a write, and the name a v1 workload serves it under, read from every module of the run before any is
 * rewritten. A v1 read or write was named by its workload's key, never by its binding; Next names each program at its
 * declaration, so the declaration takes the key its one workload entry gives it.
 *
 * The modules are read once, by syntax.ts, for the index and the rewrite alike. Imports resolve as Node resolves them from the importing module (package names, `#` imports, relative paths).
 */

import { dirname, join } from "node:path"
import { regex } from "arkregex"
import {
	type AstNode,
	child,
	childList,
	childrenOf,
	identName,
	memberName,
	stringValue,
	objectFields
} from "#scripts/codemod/ast.ts"
import { resolveImport } from "#scripts/codemod/resolve.ts"
import type { ModuleTree } from "#scripts/codemod/syntax.ts"

/** What a binding holds: a read (live, as v1's reads are unless answered), a read answered once, a write, a relation, or a
 * session's claims. */
export type Kind = "read" | "answeredRead" | "write" | "relation" | "claims"

export interface Project {
	/** The name a module's top-level binding is served under, where its workload entries name it one way. */
	readonly servedName: (file: string, binding: string) => string | undefined
	/** What a module's local name holds, through its imports. */
	readonly kindOf: (file: string, local: string) => Kind | undefined
	/** Whether a module's top-level binding is a record of programs a v1 login serves as a workload, by its keys. */
	readonly isWorkload: (file: string, binding: string) => boolean
	/**
	 * The parameters of a module's program that every workload serving it binds to the database's clock (v1's
	 * `g.clocked(P, spec)`), or a conflict where one serves it clocked and another not, or the spec says what Next
	 * cannot.
	 */
	readonly clockOf: (file: string, binding: string) => ClockOf
	/** The lock group module a v1 unit's mutable relations share where one of them is in another module than the unit. */
	readonly groupOfUnit: (file: string, unitStart: number) => GroupRef | undefined
	/** The lock group module a mutable relation declared here is under. */
	readonly groupOfRelation: (file: string, binding: string) => GroupRef | undefined
	/** Whether a `g.mutable(local)` here names a relation a lock group module holds. */
	readonly isGrouped: (file: string, local: string) => boolean
	/** The lock group module a module's unit moved its key types into, with the declarations moved. */
	readonly movedFrom: (file: string) => ReadonlyArray<GroupModule>
	/** Each lock group module to write: its path, its export, and the v1 unit it is written from (as a module). */
	readonly groupModules: ReadonlyArray<GroupModule>
}

/** A lock group in a module of its own (`<unit>.group.ts`), which its unit's module and its relations' import. */
export interface GroupRef {
	readonly module: string
	readonly name: string
}

export interface GroupModule extends GroupRef {
	readonly v1: string
	/** The unit module's declarations the group module now holds (its key types and what they read), by their range. */
	readonly moved: ReadonlyArray<{
		readonly start: number
		readonly end: number
		readonly names: ReadonlyArray<string>
		readonly exported: boolean
	}>
}

/** A parameter bound to the database's clock: in milliseconds or microseconds, typed by a domain or not. */
export interface Clock {
	readonly unit: "millis" | "micros"
	readonly keyed: boolean
}

export type ClockOf =
	| { readonly kind: "unclocked" }
	| { readonly kind: "clocked"; readonly params: ReadonlyMap<string, Clock> }
	| { readonly kind: "conflict" }

/** A v1 clock spec (`{ now: "micros", at: { unit: "millis", keys: [k] } }`), or none where it names a nested read's. */
export const clockSpec = (spec: AstNode | undefined): ReadonlyMap<string, Clock> | undefined => {
	if (spec?.type !== "ObjectExpression") {
		return undefined
	}
	const out = new Map<string, Clock>()
	for (const p of childList(spec, "properties")) {
		const k = child(p, "key")
		const name = identName(k) ?? stringValue(k)
		const v = child(p, "value")
		const direct = stringValue(v)
		const unitProp =
			v === undefined
				? undefined
				: childList(v, "properties").find((q) => identName(child(q, "key")) === "unit")
		const keysProp =
			v === undefined
				? undefined
				: childList(v, "properties").find((q) => identName(child(q, "key")) === "keys")
		const unit =
			direct ?? stringValue(unitProp === undefined ? undefined : child(unitProp, "value"))
		const keys = keysProp === undefined ? undefined : child(keysProp, "value")
		if (name === undefined || name.includes(".") || (unit !== "millis" && unit !== "micros")) {
			return undefined
		}
		out.set(name, { unit, keyed: keys !== undefined && childList(keys, "elements").length > 0 })
	}
	return out
}

/** A project that knows nothing: each module alone. */
export const noProject: Project = {
	servedName: () => undefined,
	kindOf: () => undefined,
	isWorkload: () => false,
	clockOf: () => ({ kind: "unclocked" }),
	groupOfUnit: () => undefined,
	groupOfRelation: () => undefined,
	movedFrom: () => [],
	isGrouped: () => false,
	groupModules: []
}

/** A v1 unit: its call, name, key fields with their types, whether sealed, and how its calls borrow it. */
interface UnitDecl {
	readonly call: AstNode
	readonly name: string
	readonly heading: AstNode
	readonly fields: ReadonlyArray<readonly [string, AstNode]>
	readonly sealed: boolean
	readonly borrows: string
}

/** A relation a module declares: its key attributes, and each attribute's type. */
interface RelationDecl {
	readonly keys: ReadonlyArray<string>
	readonly types: ReadonlyMap<string, AstNode>
}

interface Module {
	readonly text: string
	readonly specifiers: ReadonlyMap<
		string,
		{ readonly specifier: string; readonly imported: string }
	>
	readonly units: ReadonlyArray<UnitDecl>
	readonly relations: ReadonlyMap<string, RelationDecl>
	readonly mutables: ReadonlyArray<string>
	readonly ns: ReadonlySet<string>
	readonly bindings: ReadonlyMap<string, AstNode>
	/** Each top-level binding's statement (an exported one's `export` among it). */
	readonly statements: ReadonlyMap<string, AstNode>
	readonly imports: ReadonlyMap<string, { readonly from: string; readonly name: string }>
	readonly entries: ReadonlyArray<{ readonly key: string; readonly value: AstNode }>
	readonly loginWorkloads: ReadonlyArray<string>
}

const moduleOf = (file: string, text: string, program: AstNode): Module => {
	const specifiers = new Map<string, { readonly specifier: string; readonly imported: string }>()
	const ns = new Set<string>()
	const imports = new Map<string, { readonly from: string; readonly name: string }>()
	const bindings = new Map<string, AstNode>()
	const statements = new Map<string, AstNode>()
	for (const decl of childList(program, "body")) {
		if (decl.type === "ImportDeclaration") {
			const from = stringValue(child(decl, "source"))
			if (from === undefined) {
				continue
			}
			const resolved = resolveImport(from, file)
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
				if (s.type === "ImportSpecifier" && local !== undefined && name !== undefined) {
					specifiers.set(local, { specifier: from, imported: name })
				}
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
					statements.set(id, decl)
					bindings.set(id, init)
				}
			}
		}
	}
	const entries: Array<{ readonly key: string; readonly value: AstNode }> = []
	const loginWorkloads: Array<string> = []
	const units: Array<UnitDecl> = []
	const mutables: Array<string> = []
	const relations = new Map<string, RelationDecl>()
	for (const [id, init] of bindings) {
		const call =
			gPathOf(ns, child(init, "callee")) === "law" ? childList(init, "arguments")[1] : init
		const path = call === undefined ? undefined : gPathOf(ns, child(call, "callee"))
		const [, heading, keys] = call === undefined ? [] : childList(call, "arguments")
		const keyName = identName(keys)
		let list = keyName === undefined ? keys : bindings.get(keyName)
		while (
			list !== undefined &&
			(list.type === "TSAsExpression" || list.type === "TSSatisfiesExpression")
		) {
			list = child(list, "expression")
		}
		const names =
			list?.type === "ArrayExpression" ? childList(list, "elements").map(stringValue) : []
		const fields = heading === undefined ? undefined : objectFields(heading, (n) => bindings.get(n))
		if (
			(path === "relation" || path === "relation.generated") &&
			fields !== undefined &&
			names.length > 0 &&
			names.every((k) => k !== undefined)
		) {
			relations.set(id, { keys: names, types: new Map(fields) })
		}
	}
	const walk = (n: AstNode): void => {
		if (n.type === "CallExpression") {
			const path = gPathOf(ns, child(n, "callee"))
			const [a0, a1, a2] = childList(n, "arguments")
			const name = stringValue(a0)
			const borrows = stringValue(a2)
			if (
				(path === "unit" || path === "unit.sealed") &&
				name !== undefined &&
				a1?.type === "ObjectExpression" &&
				borrows !== undefined
			) {
				units.push({
					call: n,
					name,
					heading: a1,
					sealed: path === "unit.sealed",
					borrows,
					fields: childList(a1, "properties").flatMap((p) => {
						const k = identName(child(p, "key")) ?? stringValue(child(p, "key"))
						const v = child(p, "value")
						return k === undefined || v === undefined ? [] : [[k, v] as const]
					})
				})
			}
			const target = identName(a0)
			if (path === "mutable" && target !== undefined) {
				mutables.push(target)
			}
		}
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
	return {
		text,
		specifiers,
		units,
		relations,
		mutables,
		ns,
		bindings,
		statements,
		imports,
		entries,
		loginWorkloads
	}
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

const NON_WORD = regex("[^\\w$]", "gu")

/** A clock binding as one comparable text. */
const clockKey = (c: ClockOf): string =>
	c.kind === "clocked"
		? [...c.params]
				.map(([k, v]) => `${k}:${v.unit}:${String(v.keyed)}`)
				.toSorted()
				.join(",")
		: c.kind

/** Reads the modules, then answers for each binding. */
export const projectOf = (trees: ReadonlyArray<ModuleTree>): Project => {
	const modules = new Map<string, Module>()
	for (const t of trees) {
		if (t.tree !== undefined) {
			modules.set(t.file, moduleOf(t.file, t.text, t.tree))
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
		if (path?.startsWith("context.") === true) {
			return "claims"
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
	const clocks = new Map<string, ClockOf>()
	for (const [file, m] of modules) {
		for (const e of [...m.entries, ...(recordEntries.get(file) ?? [])]) {
			let value = e.value
			let clock: ClockOf = { kind: "unclocked" }
			while (value.type === "CallExpression") {
				const path = gPathOf(m.ns, child(value, "callee"))
				const [first, second] = childList(value, "arguments")
				if (
					first === undefined ||
					(path !== "answered" && path !== "clocked" && path !== "paged")
				) {
					break
				}
				if (path === "clocked") {
					const params = clockSpec(second)
					clock = params === undefined ? { kind: "conflict" } : { kind: "clocked", params }
				}
				value = first
			}
			const local = identName(value)
			const at = local === undefined ? undefined : declared(file, local, 0)
			if (at !== undefined) {
				const k = `${at[0]}\u0000${at[1]}`
				served.set(k, (served.get(k) ?? new Set()).add(e.key))
				const had = clocks.get(k)
				clocks.set(
					k,
					had === undefined || clockKey(had) === clockKey(clock) ? clock : { kind: "conflict" }
				)
			}
		}
	}
	/** A type as one comparable key: the declaration an identifier names, the text of anything else. */
	const typeKey = (file: string, n: AstNode): string => {
		const m = modules.get(file)
		const id = identName(n)
		if (m === undefined) {
			return ""
		}
		if (id !== undefined) {
			const at = declared(file, id, 0)
			const i = m.imports.get(id)
			return at !== undefined
				? `${at[0]}\u0000${at[1]}`
				: i === undefined
					? `${file}\u0000${id}`
					: `${i.from}\u0000${i.name}`
		}
		let text = m.text.slice(n.start, n.end)
		for (const name of m.ns) {
			text = text.replaceAll(`${name}.`, "g.")
		}
		return text
	}
	const units = [...modules].flatMap(([file, m]) => m.units.map((u) => ({ file, u })))
	const unitOf = (file: string, binding: string): (typeof units)[number] | undefined => {
		const r = modules.get(file)?.relations.get(binding)
		if (r === undefined) {
			return undefined
		}
		const matching = units.filter(
			({ file: uf, u }) =>
				u.fields.length <= r.keys.length &&
				u.fields.every(([field, type], i) => {
					const t = r.types.get(field)
					return r.keys[i] === field && t !== undefined && typeKey(file, t) === typeKey(uf, type)
				})
		)
		const [only, ...more] = matching
		return more.length === 0 ? only : undefined
	}
	/** Every mutable relation, by its declaration, with its unit. */
	const mutableRelations = new Map<
		string,
		{ readonly file: string; readonly binding: string; readonly unit: (typeof units)[number] }
	>()
	for (const [file, m] of modules) {
		for (const local of m.mutables) {
			const at = declared(file, local, 0)
			const unit = at === undefined ? undefined : unitOf(at[0], at[1])
			if (at !== undefined && unit !== undefined) {
				mutableRelations.set(`${at[0]}\u0000${at[1]}`, { file: at[0], binding: at[1], unit })
			}
		}
	}
	/**
	 * The units one of whose mutable relations another module declares. A key type the unit's module declares moves
	 * into the group module, with every declaration of that module it reads, and the unit's module imports them back.
	 */
	const groups = new Map<AstNode, GroupModule>()
	const claimed = new Set<string>()
	for (const { file, unit } of mutableRelations.values()) {
		if (file === unit.file || groups.has(unit.u.call)) {
			continue
		}
		const m = modules.get(unit.file)
		if (m === undefined) {
			continue
		}
		const names = new Set<string>()
		const refs = (n: AstNode): void => {
			const id = identName(n)
			const object = n.type === "MemberExpression" ? child(n, "object") : undefined
			if (id !== undefined && !m.ns.has(id)) {
				names.add(id)
			} else if (object !== undefined) {
				refs(object)
			} else {
				childrenOf(n).forEach(refs)
			}
		}
		unit.u.fields.forEach(([, t]) => {
			refs(t)
		})
		const moving = new Set<string>()
		const work = [...names].filter((id) => m.statements.has(id))
		for (let id = work.pop(); id !== undefined; id = work.pop()) {
			const statement = m.statements.get(id)
			if (moving.has(id) || statement === undefined) {
				continue
			}
			moving.add(id)
			const before = names.size
			refs(statement)
			if (names.size !== before) {
				for (const n of names) {
					if (m.statements.has(n) && !moving.has(n)) {
						work.push(n)
					}
				}
			}
		}
		const local = [...names].filter((id) => m.statements.has(id))
		if (local.some((id) => claimed.has(`${unit.file}\u0000${id}`))) {
			continue
		}
		local.forEach((id) => claimed.add(`${unit.file}\u0000${id}`))
		const imports = [...names].flatMap((id) => {
			const s0 = m.specifiers.get(id)
			return s0 === undefined
				? []
				: [
						`import { ${s0.imported === id ? id : `${s0.imported} as ${id}`} } from ${JSON.stringify(s0.specifier)}`
					]
		})
		const movedStatements = [
			...new Set(
				local.flatMap((id) => {
					const st = m.statements.get(id)
					return st === undefined ? [] : [st]
				})
			)
		].toSorted((a, b) => a.start - b.start)
		const moved = movedStatements.map((st) => {
			const doc: unknown = Reflect.get(st, "docStart")
			const start = typeof doc === "number" ? doc : st.start
			const text = m.text.slice(start, st.end)
			return {
				start,
				end: st.end,
				text:
					st.type === "ExportNamedDeclaration"
						? text
						: `${m.text.slice(start, st.start)}export ${m.text.slice(st.start, st.end)}`,
				exported: st.type === "ExportNamedDeclaration"
			}
		})
		const ns0 = [...m.ns][0] ?? "g"
		const name = `${unit.u.name.replaceAll(NON_WORD, "_")}LockGroup`
		const module = join(dirname(unit.file), `${unit.u.name}.group.ts`)
		const call = m.text.slice(unit.u.call.start, unit.u.call.end)
		groups.set(unit.u.call, {
			module,
			name,
			v1: [
				`import * as ${ns0} from "@bjornpagen/grizzle"`,
				...imports,
				"",
				...moved.map((x) => `${x.text}\n`),
				`export const ${name} = ${call}`,
				""
			].join("\n"),
			moved: moved.map((x) => ({
				start: x.start,
				end: x.end,
				names: local.filter((id) => {
					const st = m.statements.get(id)
					return st !== undefined && x.end === st.end
				}),
				exported: x.exported
			}))
		})
	}
	return {
		groupOfUnit: (file, unitStart) => {
			const u = units.find((x) => x.file === file && x.u.call.start === unitStart)
			return u === undefined ? undefined : groups.get(u.u.call)
		},
		groupOfRelation: (file, binding) => {
			const r = mutableRelations.get(`${file}\u0000${binding}`)
			return r === undefined ? undefined : groups.get(r.unit.u.call)
		},
		isGrouped: (file, local) => {
			const at = declared(file, local, 0)
			const r = at === undefined ? undefined : mutableRelations.get(`${at[0]}\u0000${at[1]}`)
			return r !== undefined && groups.has(r.unit.u.call)
		},
		groupModules: [...groups.values()],
		movedFrom: (file) =>
			[...groups]
				.filter(([call]) => units.some((u) => u.file === file && u.u.call === call))
				.map(([, g]) => g),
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
		isWorkload: (file, binding) => workloads.has(`${file}\u0000${binding}`),
		clockOf: (file, binding) => clocks.get(`${file}\u0000${binding}`) ?? { kind: "unclocked" }
	}
}
