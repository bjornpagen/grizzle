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
	bare,
	child,
	childList,
	childrenOf,
	identName,
	memberName,
	stringValue,
	objectFields
} from "#scripts/codemod/ast.ts"
import { tsString } from "#scripts/codemod/literal.ts"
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
	/** A closed relation's key (`g.closed.relation(name, heading, ["k"], rows)`), by the name a module reads it by. */
	readonly closedKeysOf: (file: string, local: string) => ReadonlyArray<string> | undefined
	/** A v1 relation's attributes in its heading's order, through imports; undefined where the name is no relation. */
	readonly attributesOf: (file: string, local: string) => ReadonlyArray<string> | undefined
	/** Whether a name a module reads is a named type (an enumeration, a domain, a sum): one no Next layer lists. */
	readonly isNamedType: (file: string, local: string) => boolean
	/**
	 * Whether a v1 sum (`g.variant(n, E, arms)`) holds a range in an arm: Next's sumDigest digests no range, so its
	 * digest stays a gap. A range is an arm attribute written as a range type (`g.tstzrange`, `g.range(...)`).
	 */
	readonly sumHoldsRange: (file: string, local: string) => boolean
	/** A v1 role a module reads (`g.role(L, "name", reads, options)`): its name and its declaration's place. */
	readonly roleOf: (
		file: string,
		local: string
	) => { readonly name: string; readonly file: string; readonly binding: string } | undefined
	/**
	 * A v1 workload a module reads (`g.workload(Role, { key: program, ... })`): its role's declaration and each entry,
	 * a read (a query) or an update program, by its key.
	 */
	readonly workloadOf: (
		file: string,
		local: string
	) =>
		| {
				readonly role: { readonly file: string; readonly binding: string } | undefined
				readonly entries: ReadonlyArray<{
					readonly key: string
					readonly kind: Kind | undefined
					readonly text: string
				}>
		  }
		| undefined
	/** Whether a module's top-level binding is a record of programs a v1 login serves as a workload, by its keys. */
	readonly isWorkload: (file: string, binding: string) => boolean
	/** Where a module's local name is declared: the declaring module and its binding there, through the imports. */
	readonly declaredAt: (file: string, local: string) => RelationAt | undefined
	/**
	 * A v1 role's relation grants (`g.role(L, name, reads, { writes })`), each a stored relation and what the role may
	 * do to it: Next's policies (an unnamed (principal, relation, operation) is no access). den's flow state (what a
	 * module under `generated/` declares: a flow graph's relations, its writer, its request writes) is den's own and no
	 * grant; an entry a role reads under a key of its own (a gated entry) is its program's gate, never a grant. What
	 * names nothing known is listed, unresolved.
	 */
	readonly grantsOf: (file: string, local: string) => Grants | undefined
	/**
	 * Every top-level declaration a v1 workload's programs reach (each entry's value, a `g.clocked` or `g.answered`
	 * wrapper's program among it, and what each declaration it names names in turn, through imports), by its module and
	 * binding: the relations its programs read and write are among them, whatever local name they are read by.
	 */
	readonly workloadReaches: (file: string, local: string) => ReadonlyArray<RelationAt> | undefined
	/** The strings a module's const list holds (`["a", ...other]`, spreads laid out), through its imports. */
	readonly listOf: (file: string, local: string) => ReadonlyArray<string | undefined> | undefined
	/**
	 * The freshness, in milliseconds, its consumer states for a workload read it watches (`--freshness`: v1 states
	 * none), by the read's key.
	 */
	readonly freshnessOf: (entry: string) => number | undefined
	/**
	 * The layer a module's name aliases, through its imports: a v1 role (`g.role(L, ...)`, Next's layer L) or a const
	 * naming a layer or a role (`const Metis = Ops`). Next emits no alias: every read of one reads the layer itself.
	 */
	readonly aliasOf: (file: string, local: string) => RelationAt | undefined
	/** The values a v1 enumeration (`g.closed.ordered`, `g.closed.unordered`) lists, through imports. */
	readonly enumValuesOf: (
		file: string,
		local: string
	) => ReadonlyArray<string | undefined> | undefined
	/**
	 * The pattern a module's text type is (`g.str.regex(src, flags)`, under a `g.law` too), its source a string
	 * literal or a const holding one, through imports: the source and the flags.
	 */
	readonly regexOf: (
		file: string,
		local: string
	) => { readonly source: string; readonly flags: string } | undefined
	/**
	 * The parameters of a module's program that every workload serving it binds to the database's clock (v1's
	 * `g.clocked(P, spec)`), or a conflict where one serves it clocked and another not, or the spec says what Next
	 * cannot.
	 */
	readonly clockOf: (file: string, binding: string) => ClockOf
	/** A module's program factory every call of which names its program: it takes the name (and, paged, the form). */
	readonly factoryOf: (file: string, binding: string) => Factory | undefined
	/** A call of such a factory: the name it stands under and, paged, the page forms its callers use. */
	readonly factorySite: (file: string, callStart: number) => FactorySite | undefined
	/** The page forms the callers of a workload entry read it in, or none where no caller states one. */
	readonly pageForms: (entry: string) => ReadonlyArray<string> | undefined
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

/** A stored relation by its declaring module and binding. */
export interface RelationAt {
	readonly file: string
	readonly binding: string
}

/** A grant: a stored relation, its attributes, and the grant's kind (`@bjornpagen/grizzle-oracle/grants`). */
export interface Grant extends RelationAt {
	readonly kind: "whole" | "insert" | "write"
	readonly attributes: ReadonlyArray<string>
}

/** A role's grants, and the grant texts that name nothing known. */
export interface Grants {
	readonly grants: ReadonlyArray<Grant>
	readonly unresolved: ReadonlyArray<string>
}

/**
 * A program factory: a function returning a program; a variant, a function ordering a read the module declares (each
 * call its own read, reading the base as an atom, the lead's ruling); or a paged read, a declared ordered read g.paged
 * serves, which becomes a factory of its name and form. `base` is a variant's read, empty otherwise.
 */
export interface Factory {
	readonly paged: boolean
	readonly kind: "program" | "variant" | "pagedRead"
	readonly base: string
}

/** A call of a program factory: its name, whether g.paged serves it, the forms its callers read pages in, and its property. */
export interface FactorySite {
	readonly name: string
	readonly paged: boolean
	readonly forms: ReadonlyArray<string>
	readonly property: AstNode | undefined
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
	closedKeysOf: () => undefined,
	attributesOf: () => undefined,
	isNamedType: () => false,
	sumHoldsRange: () => false,
	roleOf: () => undefined,
	workloadOf: () => undefined,
	isWorkload: () => false,
	declaredAt: () => undefined,
	grantsOf: () => undefined,
	workloadReaches: () => undefined,
	listOf: () => undefined,
	freshnessOf: () => undefined,
	aliasOf: () => undefined,
	enumValuesOf: () => undefined,
	regexOf: () => undefined,
	clockOf: () => ({ kind: "unclocked" }),
	factoryOf: () => undefined,
	factorySite: () => undefined,
	pageForms: () => undefined,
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
	readonly program: AstNode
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
		const names = keyNamesIn(keys, bindings)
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
		program,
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

/** A key's attribute names: an array literal's, spreads of the module's constants laid out. */
const keyNamesIn = (
	list: AstNode | undefined,
	bindings: ReadonlyMap<string, AstNode>
): ReadonlyArray<string | undefined> => {
	const id = identName(list)
	const at = bare(id === undefined ? list : bindings.get(id))
	return at?.type === "ArrayExpression"
		? childList(at, "elements").flatMap((e) =>
				e.type === "SpreadElement" ? keyNamesIn(child(e, "argument"), bindings) : [stringValue(e)]
			)
		: []
}

/** The v1 constructors of named types, which a v1 level listed among its relations and no Next layer lists. */
const NAMED_TYPES: ReadonlySet<string> = new Set([
	"closed.ordered",
	"closed.unordered",
	"enumeration",
	"domain",
	"variant"
])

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
const WHITESPACE_RUN = regex("\\s+", "gu")
/** A range type as a v1 sum arm writes it (`g.tstzrange`, `g.range(...)`, `g.int8range`): Next digests no range. */
const RANGE_TYPE = regex("\\bg\\.[a-z0-9]*range\\b", "u")

/** The v1 declarations a program names without reading what they hold: its role (every relation it grants), a layer, a workload, a login. */
const OPAQUE: ReadonlySet<string> = new Set([
	"role",
	"schema",
	"schema.extend",
	"workload",
	"login"
])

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
						`import { ${s0.imported === id ? id : `${s0.imported} as ${id}`} } from ${tsString(s0.specifier)}`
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
	/** Each module's parents, for the names call sites stand under. */
	const parentsOf = new Map<string, ReadonlyMap<AstNode, AstNode>>()
	const parentMap = (file: string): ReadonlyMap<AstNode, AstNode> => {
		const had = parentsOf.get(file)
		const m = modules.get(file)
		if (had !== undefined || m === undefined) {
			return had ?? new Map()
		}
		const map = new Map<AstNode, AstNode>()
		const walk = (n: AstNode): void => {
			for (const c of childrenOf(n)) {
				map.set(c, n)
				walk(c)
			}
		}
		walk(m.program)
		parentsOf.set(file, map)
		return map
	}
	/** The program a function returns: its expression body, or its body's last return. */
	const returnedProgram = (m: Module, fn: AstNode): AstNode | undefined => {
		if (fn.type !== "ArrowFunctionExpression" && fn.type !== "FunctionExpression") {
			return undefined
		}
		const body = child(fn, "body")
		const last = body?.type === "BlockStatement" ? childList(body, "body").at(-1) : undefined
		const out =
			body?.type === "BlockStatement"
				? last?.type === "ReturnStatement"
					? child(last, "argument")
					: undefined
				: body
		const head = out === undefined ? undefined : gPathOf(m.ns, child(chainHead(out), "callee"))
		return head === "query" ||
			head === "ChangeSet.empty" ||
			(out !== undefined && variantBase(m, out) !== undefined)
			? out
			: undefined
	}
	/** The read a variant orders (`listedOf.orderBy(...)`): a read the module declares, ordered and nothing else. */
	const variantBase = (m: Module, out: AstNode): string | undefined => {
		const callee = out.type === "CallExpression" ? child(out, "callee") : undefined
		const base = identName(callee === undefined ? undefined : child(callee, "object"))
		const init = base === undefined ? undefined : m.bindings.get(base)
		const head = init === undefined ? undefined : gPathOf(m.ns, child(chainHead(init), "callee"))
		return memberName(callee) === "orderBy" && head === "query" ? base : undefined
	}
	/** A read the module declares with an order, which a factory of (name, form) can page. */
	const isOrderedRead = (m: Module, init: AstNode): boolean => {
		let at: AstNode | undefined = init
		while (at?.type === "CallExpression") {
			const callee = child(at, "callee")
			if (memberName(callee) === "orderBy") {
				return gPathOf(m.ns, child(chainHead(init), "callee")) === "query"
			}
			at = callee === undefined ? undefined : child(callee, "object")
		}
		return false
	}
	/** The page forms the corpus's windows state: each direct call's, and every form any window states for dynamic calls. */
	const windows = new Map<string, Set<string>>()
	let dynamicCalls = false
	const corpusKinds = new Set<string>()
	for (const [, m] of modules) {
		const walk = (n: AstNode): void => {
			if (n.type === "Property" && identName(child(n, "key")) === "kind") {
				const p = child(n, "value")
				const kind = stringValue(p)
				if (kind !== undefined && ["start", "at", "after", "before"].includes(kind)) {
					corpusKinds.add(kind)
				}
			}
			const callee = n.type === "CallExpression" ? child(n, "callee") : undefined
			if (callee !== undefined && memberName(callee) === "once") {
				const target = child(callee, "object")
				const key =
					target?.type === "MemberExpression"
						? Reflect.get(target, "computed") === true
							? undefined
							: memberName(target)
						: undefined
				if (target?.type === "MemberExpression" && key === undefined) {
					dynamicCalls = true
				}
				const window = childList(childList(n, "arguments")[0] ?? n, "properties").find(
					(p) => identName(child(p, "key")) === "window"
				)
				const anchor =
					window === undefined
						? undefined
						: childList(child(window, "value") ?? window, "properties").find(
								(p) => identName(child(p, "key")) === "anchor"
							)
				const kindProp =
					anchor === undefined
						? undefined
						: childList(child(anchor, "value") ?? anchor, "properties").find(
								(p) => identName(child(p, "key")) === "kind"
							)
				const kind = stringValue(kindProp === undefined ? undefined : child(kindProp, "value"))
				if (key !== undefined && window !== undefined) {
					windows.set(key, (windows.get(key) ?? new Set()).add(kind ?? "*"))
				}
			}
			childrenOf(n).forEach(walk)
		}
		walk(m.program)
	}
	const formsOf = (key: string): ReadonlyArray<string> | undefined => {
		const kinds = new Set(windows.get(key) ?? [])
		if (kinds.has("*") || dynamicCalls) {
			corpusKinds.forEach((k) => kinds.add(k))
		}
		const forms = new Set<string>()
		if (kinds.has("at")) {
			forms.add("positioned")
		}
		if (kinds.has("before")) {
			forms.add("bidirectional")
		} else if (kinds.has("after") || kinds.has("start")) {
			forms.add("keyset")
		}
		return forms.size === 0 ? undefined : [...forms].toSorted()
	}
	/** The name a call site's program stands under (its binding, its property's key), and whether g.paged wraps it. */
	const siteOf = (
		file: string,
		call: AstNode
	): {
		readonly name: string | undefined
		readonly paged: boolean
		readonly property: AstNode | undefined
	} => {
		const m = modules.get(file)
		const parents = parentMap(file)
		let at = call
		let paged = false
		for (let p = parents.get(at); p !== undefined; p = parents.get(at)) {
			if (
				p.type === "TSAsExpression" ||
				p.type === "TSSatisfiesExpression" ||
				p.type === "ParenthesizedExpression"
			) {
				at = p
				continue
			}
			const wrapper =
				p.type === "CallExpression" && m !== undefined
					? gPathOf(m.ns, child(p, "callee"))
					: undefined
			if (
				wrapper !== undefined &&
				["answered", "clocked", "paged"].includes(wrapper) &&
				childList(p, "arguments")[0] === at
			) {
				paged ||= wrapper === "paged"
				at = p
				continue
			}
			if (p.type === "VariableDeclarator" && child(p, "init") === at) {
				return { name: identName(child(p, "id")), paged, property: undefined }
			}
			if (p.type === "Property" && child(p, "value") === at) {
				const k = child(p, "key")
				return { name: identName(k) ?? stringValue(k), paged, property: p }
			}
			return { name: undefined, paged, property: undefined }
		}
		return { name: undefined, paged, property: undefined }
	}
	/** The program factories of the corpus and every call of each, a factory transformable where each call has a name. */
	const factories = new Set<string>()
	const factoryKinds = new Map<
		string,
		{ readonly kind: "program" | "variant" | "pagedRead"; readonly base: string }
	>()
	const sitesOf = new Map<
		string,
		Array<{ readonly file: string; readonly start: number; readonly site: FactorySite }>
	>()
	for (const [file, m] of modules) {
		for (const [binding, init] of m.bindings) {
			const out = returnedProgram(m, init)
			const k = `${file}\u0000${binding}`
			if (out !== undefined) {
				factories.add(k)
				const base = variantBase(m, out)
				factoryKinds.set(
					k,
					base === undefined ? { kind: "program", base: "" } : { kind: "variant", base }
				)
			} else if (isOrderedRead(m, init)) {
				factories.add(k)
				factoryKinds.set(k, { kind: "pagedRead", base: "" })
			}
		}
	}
	const refused = new Set<string>()
	for (const [file, m] of modules) {
		const walk = (n: AstNode): void => {
			const local = n.type === "Identifier" ? identName(n) : undefined
			const at = local === undefined ? undefined : declared(file, local, 0)
			const k = at === undefined ? undefined : `${at[0]}\u0000${at[1]}`
			const factory = k !== undefined && factories.has(k) ? k : undefined
			const parent = parentMap(file).get(n)
			const isDeclaration = parent?.type === "VariableDeclarator" && child(parent, "id") === n
			const isImport = parent?.type.startsWith("Import") === true
			if (
				factory !== undefined &&
				k !== undefined &&
				!isDeclaration &&
				!isImport &&
				!(
					parent?.type === "Property" &&
					child(parent, "key") === n &&
					Reflect.get(parent, "shorthand") !== true
				)
			) {
				const pagedRead = factoryKinds.get(k)?.kind === "pagedRead"
				const called = parent?.type === "CallExpression" && child(parent, "callee") === n
				if (pagedRead === called || parent === undefined) {
					refused.add(k)
				} else {
					const site = siteOf(file, pagedRead ? n : parent)
					if (pagedRead && !site.paged) {
						refused.add(k)
					}
					const forms = site.paged && site.name !== undefined ? formsOf(site.name) : undefined
					if (site.name === undefined || (site.paged && forms === undefined)) {
						refused.add(k)
					} else {
						const list = sitesOf.get(k) ?? []
						list.push({
							file,
							start: pagedRead ? n.start : parent.start,
							site: {
								name: site.name,
								paged: site.paged,
								forms: forms ?? [],
								property: site.property
							}
						})
						sitesOf.set(k, list)
					}
				}
			}
			childrenOf(n).forEach(walk)
		}
		walk(m.program)
	}
	const isGenerated = (file: string): boolean => file.includes("/generated/")
	/** A stored relation a module's expression names, through its imports. */
	const relationAt = (
		file: string,
		n: AstNode | undefined
	): (RelationDecl & RelationAt) | undefined => {
		const local = identName(bare(n))
		const at = local === undefined ? undefined : declared(file, local, 0)
		const r = at === undefined ? undefined : modules.get(at[0])?.relations.get(at[1])
		return at === undefined || r === undefined ? undefined : { ...r, file: at[0], binding: at[1] }
	}
	/** The value a module's identifier is bound to, with the module it is in. */
	const valueOf = (
		file: string,
		n: AstNode | undefined
	): readonly [string, AstNode] | undefined => {
		const local = identName(bare(n))
		const at = local === undefined ? undefined : declared(file, local, 0)
		const init = at === undefined ? undefined : modules.get(at[0])?.bindings.get(at[1])
		return at === undefined || init === undefined ? undefined : [at[0], init]
	}
	/** The elements of a list a module states, spreads and named lists laid out, each with the module it is in. */
	const elementsOf = (
		file: string,
		n: AstNode | undefined,
		depth: number
	): ReadonlyArray<readonly [string, AstNode]> => {
		const at = bare(n)
		if (at === undefined || depth > 8) {
			return []
		}
		if (at.type === "ArrayExpression") {
			return childList(at, "elements").flatMap((e) =>
				e.type === "SpreadElement"
					? elementsOf(file, child(e, "argument"), depth + 1)
					: [[file, e] as const]
			)
		}
		const v = at.type === "Identifier" ? valueOf(file, at) : undefined
		return v === undefined ? [] : elementsOf(v[0], v[1], depth + 1)
	}
	/** Every stored relation of a v1 layer's tower (`g.schema(n, rs, ss)`, `g.schema.extend(bs, n, rs, ss)`), bases first. */
	const towerOf = (
		file: string,
		n: AstNode | undefined,
		depth: number
	): ReadonlyArray<RelationDecl & RelationAt> => {
		const v = valueOf(file, n)
		const m = v === undefined ? undefined : modules.get(v[0])
		const path =
			v === undefined || m === undefined ? undefined : gPathOf(m.ns, child(v[1], "callee"))
		if (v === undefined || depth > 16 || (path !== "schema" && path !== "schema.extend")) {
			return []
		}
		const args = childList(v[1], "arguments")
		const [bases, relations] = path === "schema" ? [undefined, args[1]] : [args[0], args[2]]
		return [
			...elementsOf(v[0], bases, 0).flatMap(([f, b]) => towerOf(f, b, depth + 1)),
			...elementsOf(v[0], relations, 0).flatMap(([f, e]) => {
				const r = relationAt(f, e)
				return r === undefined ? [] : [r]
			})
		]
	}
	/** The relation name a stored relation is declared under (`g.relation("Name", ...)`). */
	const relationName = (r: RelationAt): string | undefined => {
		const init = bare(modules.get(r.file)?.bindings.get(r.binding))
		const call =
			init?.type === "CallExpression" && memberName(child(init, "callee")) === "law"
				? childList(init, "arguments")[1]
				: init
		return stringValue(call === undefined ? undefined : childList(call, "arguments")[0])
	}
	/** Each declaration a module's expression names, and what those name, through imports, each once. */
	const reachOf = (file: string, n: AstNode, out: Map<string, RelationAt>): void => {
		const walk = (x: AstNode): void => {
			if (x.type === "MemberExpression") {
				const object = child(x, "object")
				if (object !== undefined) {
					walk(object)
				}
				if (Reflect.get(x, "computed") === true) {
					childrenOf(x).forEach(walk)
				}
				return
			}
			if (x.type === "Property") {
				const value = child(x, "value")
				if (value !== undefined) {
					walk(value)
				}
				if (Reflect.get(x, "computed") === true) {
					const key = child(x, "key")
					if (key !== undefined) {
						walk(key)
					}
				}
				return
			}
			const local = x.type === "Identifier" ? identName(x) : undefined
			const at = local === undefined ? undefined : declared(file, local, 0)
			if (at !== undefined) {
				const key = `${at[0]}\u0000${at[1]}`
				const init = modules.get(at[0])?.bindings.get(at[1])
				if (!out.has(key)) {
					out.set(key, { file: at[0], binding: at[1] })
					const path =
						init === undefined
							? undefined
							: gPathOf(modules.get(at[0])?.ns ?? new Set(), child(bare(init) ?? init, "callee"))
					if (init !== undefined && (path === undefined || !OPAQUE.has(path))) {
						reachOf(at[0], init, out)
					}
				}
				return
			}
			childrenOf(x).forEach(walk)
		}
		walk(n)
	}
	const workloadReaches = (file: string, local: string): ReadonlyArray<RelationAt> | undefined => {
		const at = declared(file, local, 0)
		const m = at === undefined ? undefined : modules.get(at[0])
		const init = at === undefined ? undefined : bare(m?.bindings.get(at[1]))
		const record = init?.type === "CallExpression" ? childList(init, "arguments")[1] : undefined
		if (at === undefined || m === undefined || record?.type !== "ObjectExpression") {
			return undefined
		}
		const out = new Map<string, RelationAt>()
		for (const p of childList(record, "properties")) {
			const value = p.type === "Property" ? child(p, "value") : child(p, "argument")
			if (value !== undefined) {
				reachOf(at[0], value, out)
			}
		}
		return [...out.values()]
	}
	const grantsOf = (file: string, local: string): Grants | undefined => {
		const at0 = declared(file, local, 0)
		const init0 = at0 === undefined ? undefined : modules.get(at0[0])?.bindings.get(at0[1])
		const role = at0 === undefined || init0 === undefined ? undefined : ([at0[0], init0] as const)
		const m = role === undefined ? undefined : modules.get(role[0])
		const args = role === undefined ? [] : childList(role[1], "arguments")
		if (
			role === undefined ||
			m === undefined ||
			gPathOf(m.ns, child(role[1], "callee")) !== "role"
		) {
			return undefined
		}
		const [layer, , reads, options] = args
		const tower = towerOf(role[0], layer, 0)
		const reachable = new Map<string, RelationDecl & RelationAt>()
		for (const r of tower) {
			reachable.set(r.binding, r)
			const name = relationName(r)
			if (name !== undefined) {
				reachable.set(name, r)
			}
		}
		const grants: Array<Grant> = []
		const unresolved: Array<string> = []
		const gated = new Set<string>()
		const grant = (r: RelationDecl & RelationAt, kind: Grant["kind"]): void => {
			grants.push({
				kind,
				file: r.file,
				binding: r.binding,
				attributes: [...r.types.keys()]
			})
		}
		const textOf = (f: string, n: AstNode): string =>
			(modules.get(f)?.text ?? "").slice(n.start, n.end).replace(WHITESPACE_RUN, " ")
		/** A role's read record, or what it spreads. */
		const readsOf = (f: string, n: AstNode | undefined, depth: number): void => {
			const at = bare(n)
			const fm = modules.get(f)
			if (at === undefined || fm === undefined || depth > 8) {
				return
			}
			if (at.type === "ObjectExpression") {
				for (const p of childList(at, "properties")) {
					if (p.type === "SpreadElement") {
						readsOf(f, child(p, "argument"), depth + 1)
						continue
					}
					const key = identName(child(p, "key")) ?? stringValue(child(p, "key"))
					const r = relationAt(f, child(p, "value"))
					if (r !== undefined && !isGenerated(r.file)) {
						grant(r, "whole")
						if (key !== undefined) {
							reachable.set(key, r)
						}
					} else if (r === undefined && key !== undefined) {
						gated.add(key)
					}
				}
				return
			}
			if (
				at.type === "CallExpression" &&
				gPathOf(fm.ns, child(at, "callee")) === "wholeEntriesOf"
			) {
				const whole = towerOf(f, childList(at, "arguments")[0], 0)
				if (whole.length === 0) {
					unresolved.push(textOf(f, at))
				}
				whole.forEach((r) => grant(r, "whole"))
				return
			}
			if (at.type === "MemberExpression" || at.type === "Identifier") {
				const r = relationAt(f, at)
				const v = at.type === "Identifier" ? valueOf(f, at) : valueOf(f, child(at, "object"))
				if (v !== undefined && isGenerated(v[0])) {
					return
				}
				if (r !== undefined) {
					grant(r, "whole")
					return
				}
				if (at.type === "Identifier" && v !== undefined) {
					readsOf(v[0], v[1], depth + 1)
					return
				}
			}
			unresolved.push(textOf(f, at))
		}
		/** A write of a name the role reaches, by its mode. */
		const write = (name: string, mode: string): void => {
			const r = reachable.get(name)
			if (r !== undefined && (mode === "insert" || mode === "write")) {
				grant(r, mode === "insert" ? "insert" : "write")
			} else if (!gated.has(name)) {
				unresolved.push(`${name}: ${mode}`)
			}
		}
		/**
		 * The relation names a `g.writesUnder` lists: strings, a relation's `.name`, a named list of either, or the keys of
		 * a record (`Rec.keys(R)`, `Object.keys(R)`).
		 */
		const namesOf = (f: string, n: AstNode | undefined): ReadonlyArray<string | undefined> => {
			const at = bare(n)
			if (at?.type === "CallExpression" && memberName(child(at, "callee")) === "keys") {
				const v = valueOf(f, childList(at, "arguments")[0])
				const record = v === undefined ? undefined : bare(v[1])
				return record?.type === "ObjectExpression"
					? childList(record, "properties").map(
							(p) => identName(child(p, "key")) ?? stringValue(child(p, "key"))
						)
					: [undefined]
			}
			return elementsOf(f, at, 0).map(([ef, e]) => {
				const text = stringValue(e)
				const r =
					e.type === "MemberExpression" && memberName(e) === "name"
						? relationAt(ef, child(e, "object"))
						: undefined
				return text ?? (r === undefined ? undefined : (relationName(r) ?? r.binding))
			})
		}
		/** A role's write record, or what it spreads. */
		const writesOf = (f: string, n: AstNode | undefined, depth: number): void => {
			const at = bare(n)
			const fm = modules.get(f)
			if (at === undefined || fm === undefined || depth > 8) {
				return
			}
			if (at.type === "ObjectExpression") {
				for (const p of childList(at, "properties")) {
					if (p.type === "SpreadElement") {
						writesOf(f, child(p, "argument"), depth + 1)
						continue
					}
					const key = identName(child(p, "key")) ?? stringValue(child(p, "key"))
					const mode = stringValue(child(p, "value"))
					if (key === undefined || mode === undefined) {
						unresolved.push(textOf(f, p))
					} else {
						write(key, mode)
					}
				}
				return
			}
			if (at.type === "CallExpression" && gPathOf(fm.ns, child(at, "callee")) === "writesUnder") {
				const [mode, names] = childList(at, "arguments")
				const listed = namesOf(f, names)
				const m0 = stringValue(mode)
				if (m0 === undefined || listed.some((x) => x === undefined)) {
					unresolved.push(textOf(f, at))
					return
				}
				listed.forEach((x) => write(x ?? "", m0))
				return
			}
			const v = at.type === "Identifier" ? valueOf(f, at) : valueOf(f, child(at, "object"))
			if (v !== undefined && isGenerated(v[0])) {
				return
			}
			if (at.type === "Identifier" && v !== undefined) {
				writesOf(v[0], v[1], depth + 1)
				return
			}
			unresolved.push(textOf(f, at))
		}
		readsOf(role[0], reads, 0)
		const writes = (
			options === undefined ? [] : childList(bare(options) ?? options, "properties")
		).find((p) => identName(child(p, "key")) === "writes")
		writesOf(role[0], writes === undefined ? undefined : child(writes, "value"), 0)
		const seen = new Set<string>()
		return {
			grants: grants.filter((g0) => {
				const k = `${g0.kind}\u0000${g0.file}\u0000${g0.binding}`
				return seen.has(k) ? false : (seen.add(k), true)
			}),
			unresolved
		}
	}
	/** The factories every call of which is named, and either every call paged or none. */
	const transformable = new Map<string, Factory>()
	const siteAt = new Map<string, FactorySite>()
	for (const k of factories) {
		const list = sitesOf.get(k) ?? []
		const paged = list.filter((x) => x.site.paged).length
		if (!refused.has(k) && list.length > 0 && (paged === 0 || paged === list.length)) {
			transformable.set(k, {
				paged: paged > 0,
				kind: factoryKinds.get(k)?.kind ?? "program",
				base: factoryKinds.get(k)?.base ?? ""
			})
			list.forEach((x) => siteAt.set(`${x.file}\u0000${String(x.start)}`, x.site))
		}
	}
	return {
		factoryOf: (file, binding) => transformable.get(`${file}\u0000${binding}`),
		pageForms: formsOf,
		factorySite: (file, callStart) => siteAt.get(`${file}\u0000${String(callStart)}`),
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
		attributesOf: (file, local) => {
			const at = modules.has(file) ? declared(file, local, 0) : undefined
			const types = at === undefined ? undefined : modules.get(at[0])?.relations.get(at[1])?.types
			return types === undefined ? undefined : [...types.keys()]
		},
		closedKeysOf: (file, local) => {
			const at = modules.has(file) ? declared(file, local, 0) : undefined
			const m = at === undefined ? undefined : modules.get(at[0])
			const init = at === undefined ? undefined : m?.bindings.get(at[1])
			const args = init?.type === "CallExpression" ? childList(init, "arguments") : []
			const keys = args[2]
			const named =
				keys?.type === "ArrayExpression" ? childList(keys, "elements").map(stringValue) : []
			return m === undefined ||
				init?.type !== "CallExpression" ||
				gPathOf(m.ns, child(init, "callee")) !== "closed.relation" ||
				args.length !== 4 ||
				named.length === 0 ||
				named.some((k) => k === undefined)
				? undefined
				: named.flatMap((k) => (k === undefined ? [] : [k]))
		},
		isNamedType: (file, local) => {
			const at = modules.has(file) ? declared(file, local, 0) : undefined
			const m = at === undefined ? undefined : modules.get(at[0])
			const init = at === undefined ? undefined : m?.bindings.get(at[1])
			const path =
				m === undefined || init?.type !== "CallExpression"
					? undefined
					: gPathOf(m.ns, child(init, "callee"))
			return path !== undefined && NAMED_TYPES.has(path)
		},
		sumHoldsRange: (file, local) => {
			const at = modules.has(file) ? declared(file, local, 0) : undefined
			const m = at === undefined ? undefined : modules.get(at[0])
			const init = at === undefined ? undefined : m?.bindings.get(at[1])
			const arms = init?.type === "CallExpression" ? childList(init, "arguments")[2] : undefined
			return (
				arms !== undefined && m !== undefined && RANGE_TYPE.test(m.text.slice(arms.start, arms.end))
			)
		},
		roleOf: (file, local) => {
			const at = modules.has(file) ? declared(file, local, 0) : undefined
			const m = at === undefined ? undefined : modules.get(at[0])
			const init = at === undefined ? undefined : m?.bindings.get(at[1])
			const path =
				m === undefined || init?.type !== "CallExpression"
					? undefined
					: gPathOf(m.ns, child(init, "callee"))
			const name =
				path === "role"
					? stringValue(init === undefined ? undefined : childList(init, "arguments")[1])
					: undefined
			return at === undefined || name === undefined
				? undefined
				: { name, file: at[0], binding: at[1] }
		},
		workloadOf: (file, local) => {
			const at = modules.has(file) ? declared(file, local, 0) : undefined
			const m = at === undefined ? undefined : modules.get(at[0])
			const init = at === undefined ? undefined : m?.bindings.get(at[1])
			const path =
				m === undefined || init?.type !== "CallExpression"
					? undefined
					: gPathOf(m.ns, child(init, "callee"))
			const [roleArg, record] = init?.type === "CallExpression" ? childList(init, "arguments") : []
			if (
				at === undefined ||
				m === undefined ||
				path !== "workload" ||
				record?.type !== "ObjectExpression"
			) {
				return undefined
			}
			const roleName = identName(roleArg)
			const roleAt = roleName === undefined ? undefined : declared(at[0], roleName, 0)
			return {
				role: roleAt === undefined ? undefined : { file: roleAt[0], binding: roleAt[1] },
				entries: childList(record, "properties").flatMap((q) => {
					const key = identName(child(q, "key")) ?? stringValue(child(q, "key"))
					const value = child(q, "value")
					return key === undefined || value === undefined || q.type !== "Property"
						? []
						: [
								{
									key,
									kind: kindOfValue(at[0], value, 0),
									text: m.text.slice(value.start, value.end)
								}
							]
				})
			}
		},
		isWorkload: (file, binding) => workloads.has(`${file}\u0000${binding}`),
		declaredAt: (file, local) => {
			const at = declared(file, local, 0)
			return at === undefined ? undefined : { file: at[0], binding: at[1] }
		},
		grantsOf,
		workloadReaches,
		freshnessOf: () => undefined,
		regexOf: (file, local) => {
			const at = declared(file, local, 0)
			const m = at === undefined ? undefined : modules.get(at[0])
			const init = at === undefined ? undefined : bare(m?.bindings.get(at[1]))
			const call =
				init?.type === "CallExpression" && memberName(child(init, "callee")) === "law"
					? bare(childList(init, "arguments")[1])
					: init
			const [src, flags] = call?.type === "CallExpression" ? childList(call, "arguments") : []
			const isRegex =
				m !== undefined &&
				call?.type === "CallExpression" &&
				gPathOf(m.ns, child(call, "callee")) === "str.regex"
			const named = identName(src)
			const through =
				named === undefined || at === undefined ? undefined : declared(at[0], named, 0)
			const source =
				stringValue(src) ??
				(through === undefined
					? undefined
					: stringValue(bare(modules.get(through[0])?.bindings.get(through[1]))))
			const flag = flags === undefined ? "u" : stringValue(flags)
			return !isRegex || source === undefined || flag === undefined
				? undefined
				: { source, flags: flag }
		},
		enumValuesOf: (file, local) => {
			const at = declared(file, local, 0)
			const m = at === undefined ? undefined : modules.get(at[0])
			const init = at === undefined ? undefined : bare(m?.bindings.get(at[1]))
			const call =
				init?.type === "CallExpression" && memberName(child(init, "callee")) === "law"
					? bare(childList(init, "arguments")[1])
					: init
			const path =
				m === undefined || call?.type !== "CallExpression"
					? undefined
					: gPathOf(m.ns, child(call, "callee"))
			const list = call === undefined ? undefined : childList(call, "arguments")[1]
			return at === undefined || (path !== "closed.ordered" && path !== "closed.unordered")
				? undefined
				: elementsOf(at[0], list, 0).map(([, e]) => stringValue(e))
		},
		aliasOf: (file, local) => {
			const layerAt = (
				f: string,
				name: string,
				depth: number,
				aliased: boolean
			): RelationAt | undefined => {
				const at = declared(f, name, 0)
				const m = at === undefined ? undefined : modules.get(at[0])
				const init = at === undefined ? undefined : bare(m?.bindings.get(at[1]))
				if (at === undefined || m === undefined || init === undefined || depth > 8) {
					return undefined
				}
				const path =
					init.type === "CallExpression" ? gPathOf(m.ns, child(init, "callee")) : undefined
				if (path === "schema" || path === "schema.extend") {
					return aliased ? { file: at[0], binding: at[1] } : undefined
				}
				const next =
					path === "role"
						? identName(childList(init, "arguments")[0])
						: init.type === "Identifier"
							? identName(init)
							: undefined
				return next === undefined ? undefined : layerAt(at[0], next, depth + 1, true)
			}
			return layerAt(file, local, 0, false)
		},
		listOf: (file, local) => {
			const at = declared(file, local, 0)
			const init = at === undefined ? undefined : modules.get(at[0])?.bindings.get(at[1])
			const v = at === undefined || init === undefined ? undefined : ([at[0], init] as const)
			const names = v === undefined ? [] : elementsOf(v[0], v[1], 0).map(([, e]) => stringValue(e))
			return names.length === 0 ? undefined : names
		},
		clockOf: (file, binding) => clocks.get(`${file}\u0000${binding}`) ?? { kind: "unclocked" }
	}
}
