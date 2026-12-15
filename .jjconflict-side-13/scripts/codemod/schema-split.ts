/**
 * The schema modules of an installation, split out of the modules that declare its levels: Next's `grizzle generate`
 * runs only `*.schema.ts` modules, each importing nothing but the schema API and other schema modules. For each module
 * an installation's levels are declared in (the entries), every top-level `const` whose value is built of the schema
 * API (it names its namespace) moves to `<module>.schema.ts`, with every `const` it reads, in its own module or another,
 * moved the same way; what it imports from another module it imports from that module's schema split, by the same kind
 * of specifier (relative, `#`, or the package's, an `exports` entry beside the module's own added for it). The module
 * keeps the rest and re-exports its split. A declaration that reads anything else at run time (a package outside the
 * schema API, a function declaration, a module not ported) stays where it is, named as a gap: a schema module cannot
 * hold it. Names a split reads only as types are imported as types from where they stood.
 */

import { existsSync, readFileSync } from "node:fs"
import { basename, dirname, join, relative, sep } from "node:path"
import { isJsonMembers, type Json, jsonFileText, jsonValue } from "@bjornpagen/grizzle-text/utf8"
import { regex } from "arkregex"
import {
	type AstNode,
	child,
	childList,
	childrenOf,
	identName,
	memberName,
	stringValue
} from "#scripts/codemod/ast.ts"
import { editsOf } from "#scripts/codemod/edits.ts"
import type { Root } from "#scripts/codemod/layers.ts"
import { tsString } from "#scripts/codemod/literal.ts"
import { localSpecifier, resolveImport } from "#scripts/codemod/resolve.ts"
import type { ModuleTree } from "#scripts/codemod/syntax.ts"

/** The specifiers a schema module may import beside other schema modules (packages/cli/src/config.ts schemaImports). */
const SCHEMA_IMPORTS: ReadonlySet<string> = new Set([
	"@bjornpagen/grizzle/schema",
	"@bjornpagen/grizzle/schema/flow",
	"@bjornpagen/den/flow"
])

/** The schema API's policy declarations, which a login's module lists for the installation beside its principals. */
const POLICIES: ReadonlySet<string> = new Set([
	"readPolicy",
	"insertPolicy",
	"updatePolicy",
	"deletePolicy"
])

/** The globals a schema module's values may read. */
const GLOBALS: ReadonlySet<string> = new Set([
	"Object",
	"Array",
	"Math",
	"Number",
	"String",
	"BigInt",
	"Boolean",
	"Symbol",
	"Set",
	"Map",
	"JSON",
	"undefined",
	"Infinity",
	"NaN",
	"RegExp",
	"Error",
	"Date",
	"Reflect",
	"WeakMap",
	"WeakSet",
	"Intl",
	"TextEncoder",
	"TextDecoder",
	"URL",
	"Uint8Array",
	"globalThis"
])

/** A declaration a split could not take, and what it reads that a schema module cannot. */
export interface SplitGap {
	readonly file: string
	readonly line: number
	readonly name: string
	readonly cause: string
}

/**
 * What the split writes: each module's new text by path (schema modules, package manifests and the configuration among
 * them), the gaps, and the configuration's `modules`: each schema module by its path inside the configuration's
 * directory, or by its package's specifier.
 */
export interface Split {
	readonly texts: ReadonlyMap<string, string>
	readonly gaps: ReadonlyArray<SplitGap>
	readonly modules: ReadonlyArray<string>
}

interface Imported {
	readonly specifier: string
	readonly imported: string
	readonly kind: "named" | "namespace" | "default"
	readonly typeOnly: boolean
	readonly resolved: string | undefined
}

interface Declared {
	readonly statement: AstNode
	readonly init: AstNode | undefined
	readonly names: ReadonlyArray<string>
}

interface Module {
	readonly file: string
	readonly text: string
	readonly tree: AstNode
	readonly imports: ReadonlyMap<string, Imported>
	readonly consts: ReadonlyMap<string, Declared>
	/** Names a statement other than a `const` declares (a function, a class): never a schema module's. */
	readonly fixed: ReadonlySet<string>
	/** Names it exports from another module (`export { a as b } from "x"`), by the name it exports. */
	readonly reexports: ReadonlyMap<string, Imported>
	/** The modules it exports every name of (`export * from "x"`), resolved. */
	readonly stars: ReadonlyArray<string>
	readonly parents: ReadonlyMap<AstNode, AstNode>
}

const patternNames = (p: AstNode | undefined): ReadonlyArray<string> => {
	const name = identName(p)
	if (name !== undefined || p === undefined) {
		return name === undefined ? [] : [name]
	}
	if (p.type === "ObjectPattern") {
		return childList(p, "properties").flatMap((q) =>
			patternNames(q.type === "RestElement" ? child(q, "argument") : child(q, "value"))
		)
	}
	if (p.type === "ArrayPattern") {
		return childList(p, "elements").flatMap(patternNames)
	}
	return p.type === "AssignmentPattern"
		? patternNames(child(p, "left"))
		: p.type === "RestElement"
			? patternNames(child(p, "argument"))
			: []
}

const parentsOf = (tree: AstNode): ReadonlyMap<AstNode, AstNode> => {
	const map = new Map<AstNode, AstNode>()
	const walk = (n: AstNode): void => {
		for (const c of childrenOf(n)) {
			map.set(c, n)
			walk(c)
		}
	}
	walk(tree)
	return map
}

/** The statements and nodes whose first identifier is a name they declare (a function's, a parameter's, a type's). */
const DECLARING: ReadonlySet<string> = new Set([
	"FunctionDeclaration",
	"Parameter",
	"TypeAliasDeclaration",
	"InterfaceDeclaration",
	"ClassDeclaration",
	"EnumDeclaration"
])

/** Every name declared inside a node (its parameters, its own declarations), which shadow the module's. */
const declaredIn = (n: AstNode): ReadonlySet<string> => {
	const out = new Set<string>()
	const walk = (x: AstNode): void => {
		if (x.type === "VariableDeclarator") {
			patternNames(child(x, "id")).forEach((v) => out.add(v))
		}
		if (x.type === "ArrowFunctionExpression" || x.type === "FunctionExpression") {
			childList(x, "params").forEach((p) => patternNames(p).forEach((v) => out.add(v)))
		}
		if (DECLARING.has(x.type)) {
			const name = childrenOf(x).find((c) => c.type === "Identifier")
			const id = identName(name)
			if (id !== undefined) {
				out.add(id)
			}
		}
		childrenOf(x).forEach(walk)
	}
	walk(n)
	return out
}

/** Whether an identifier stands where it is read: not a member's or a property's name, nor a binding. */
const isReference = (n: AstNode, parents: ReadonlyMap<AstNode, AstNode>): boolean => {
	const p = parents.get(n)
	if (p === undefined) {
		return false
	}
	if (
		p.type === "MemberExpression" &&
		child(p, "property") === n &&
		Reflect.get(p, "computed") === false
	) {
		return false
	}
	if (p.type === "Property" && child(p, "key") === n && child(p, "value") !== n) {
		return false
	}
	return !(
		(p.type === "VariableDeclarator" && child(p, "id") === n) ||
		p.type.startsWith("Import") ||
		[
			"ObjectPattern",
			"ArrayPattern",
			"AssignmentPattern",
			"RestElement",
			"ArrowFunctionExpression",
			"FunctionExpression",
			"PropertyAccessExpression",
			"LabeledStatement",
			"TypeAliasDeclaration",
			"InterfaceDeclaration",
			"FunctionDeclaration",
			"ClassDeclaration",
			"EnumDeclaration",
			"BreakStatement",
			"ContinueStatement"
		].includes(p.type)
	)
}

/** The names a node reads at run time from outside itself. */
const freeNames = (n: AstNode, parents: ReadonlyMap<AstNode, AstNode>): ReadonlySet<string> => {
	const shadowed = declaredIn(n)
	const out = new Set<string>()
	const walk = (x: AstNode): void => {
		const id = x.type === "Identifier" ? identName(x) : undefined
		if (id !== undefined && !shadowed.has(id) && isReference(x, parents)) {
			out.add(id)
		}
		childrenOf(x).forEach(walk)
	}
	walk(n)
	return out
}

const moduleOf = (t: ModuleTree): Module | undefined => {
	const tree = t.tree
	if (tree === undefined) {
		return undefined
	}
	const imports = new Map<string, Imported>()
	const consts = new Map<string, Declared>()
	const fixed = new Set<string>()
	const reexports = new Map<string, Imported>()
	const stars: Array<string> = []
	for (const stmt of childList(tree, "body")) {
		if (stmt.type === "ImportDeclaration") {
			const specifier = stringValue(child(stmt, "source"))
			if (specifier === undefined) {
				continue
			}
			const resolved = resolveImport(specifier, t.file)
			for (const s of childList(stmt, "specifiers")) {
				const local = identName(child(s, "local"))
				const imported = child(s, "imported")
				if (local !== undefined) {
					imports.set(local, {
						specifier,
						imported: identName(imported) ?? stringValue(imported) ?? local,
						kind:
							s.type === "ImportNamespaceSpecifier"
								? "namespace"
								: s.type === "ImportDefaultSpecifier"
									? "default"
									: "named",
						typeOnly: Reflect.get(stmt, "typeOnly") === true || Reflect.get(s, "typeOnly") === true,
						resolved
					})
				}
			}
			continue
		}
		if (stmt.type === "ExportDeclaration") {
			const kids = childrenOf(stmt)
			const specifier = stringValue(kids.find((c) => c.type === "Literal"))
			const named = kids.find((c) => c.type === "NamedExports")
			const resolved = specifier === undefined ? undefined : resolveImport(specifier, t.file)
			if (specifier !== undefined && named === undefined && resolved !== undefined) {
				stars.push(resolved)
			}
			for (const e of named === undefined || specifier === undefined ? [] : childrenOf(named)) {
				const ids = childrenOf(e).flatMap((c) => {
					const id = c.type === "Identifier" ? identName(c) : undefined
					return id === undefined ? [] : [id]
				})
				const exported = ids.at(-1)
				const imported = ids[0]
				if (exported !== undefined && imported !== undefined && specifier !== undefined) {
					reexports.set(exported, { specifier, imported, kind: "named", typeOnly: false, resolved })
				}
			}
			continue
		}
		const declaration = stmt.type === "ExportNamedDeclaration" ? child(stmt, "declaration") : stmt
		if (declaration?.type === "VariableDeclaration") {
			const declarators = childList(declaration, "declarations")
			const [d] = declarators
			const names = declarators.flatMap((x) => patternNames(child(x, "id")))
			const declared: Declared = {
				statement: stmt,
				init: declarators.length === 1 && d !== undefined ? child(d, "init") : undefined,
				names
			}
			names.forEach((n) => consts.set(n, declared))
			continue
		}
		for (const c of childrenOf(declaration ?? stmt)) {
			const name = c.type === "Identifier" ? identName(c) : undefined
			if (name !== undefined) {
				fixed.add(name)
				break
			}
		}
	}
	return {
		file: t.file,
		text: t.text,
		tree,
		imports,
		consts,
		fixed,
		reexports,
		stars,
		parents: parentsOf(tree)
	}
}

/** The schema module beside a module: `x.ts` is `x.schema.ts`. */
const schemaFile = (file: string): string => file.replace(SOURCE_SUFFIX, ".schema.ts")

/**
 * The package a file stands in: its root directory and its manifest. An installed package (under node_modules, shared
 * by hard link) is never the tree's: its manifest is never written.
 */
const packageOf = (
	file: string
): { readonly root: string; readonly manifest: string } | undefined => {
	if (file.split(sep).includes("node_modules")) {
		return undefined
	}
	let dir = dirname(file)
	while (dir !== dirname(dir)) {
		const manifest = join(dir, "package.json")
		if (existsSync(manifest)) {
			return { root: dir, manifest }
		}
		dir = dirname(dir)
	}
	return undefined
}

/** A name standing as a whole word of a text (no member's, no longer name's). */
const WORD = (name: string): { readonly test: (text: string) => boolean } => ({
	test: (text) => {
		const word = (c: string | undefined): boolean => c !== undefined && IDENTIFIER_CHARACTER.test(c)
		for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
			const before = text[at - 1]
			if (!word(before) && before !== "." && !word(text[at + name.length])) {
				return true
			}
		}
		return false
	}
})

const IDENTIFIER_CHARACTER = regex("^[\\w$]$", "u")

/** A specifier that names a schema module already (`@metis/vocabulary/schema`, `#x.schema.ts`), never suffixed again. */
const NAMES_SCHEMA = regex("(?:/schema|\\.schema(?:\\.ts)?)$", "u")
const SOURCE_SUFFIX = regex("\\.tsx?$", "u")
const SCHEMA_SUFFIX = regex("\\.schema\\.ts$", "u")
const TS_SUFFIX = regex("\\.ts$", "u")

/** A JSON object's members, a copy a manifest's edit may write, or none where the value is no object. */
const membersOf = (v: Json | undefined): { [member: string]: Json } =>
	v !== undefined && isJsonMembers(v) ? { ...v } : {}

/**
 * Effect's array pipeline over plain arrays, as the same computation in plain JavaScript, so a schema module's value
 * computed by it (a level's enumeration of a roster) holds no import of `effect`: `pipe(xs, Arr.map(f))` is
 * `xs.map(f)`, and so for `flatMap`, `filter`, `some`, `every`; `Arr.dedupe(xs)` is `[...new Set(xs)]` (every value
 * the registry dedupes is a string, which `Set` and Effect's `Equal` compare alike); `Arr.appendAll(a, b)` is
 * `[...a, ...b]`; `Arr.drop(xs, n)` is `xs.slice(n)`; `Arr.findFirst(p)` then `Option.match({ onNone, onSome })` is
 * the value `find` gives matched by whether it is undefined (a roster holds no undefined element). Each call is
 * data-first or data-last within a `pipe`; any other use of `effect` leaves the value where it stood.
 */
type Lowering = { readonly effect: ReadonlySet<string> } & {
	readonly text: (n: AstNode) => string | undefined
}

/** Each Effect Array operation the lowering takes: its data-last arity, and its text over the array's and its argument's. */
const OPS: ReadonlyMap<
	string,
	{ readonly arity: 0 | 1; readonly lower: (xs: string, a: string) => string }
> = new Map([
	["map", { arity: 1, lower: (xs, a) => `(${xs}).map(${a})` }],
	["flatMap", { arity: 1, lower: (xs, a) => `(${xs}).flatMap(${a})` }],
	["filter", { arity: 1, lower: (xs, a) => `(${xs}).filter(${a})` }],
	["some", { arity: 1, lower: (xs, a) => `(${xs}).some(${a})` }],
	["every", { arity: 1, lower: (xs, a) => `(${xs}).every(${a})` }],
	["dedupe", { arity: 0, lower: (xs) => `[...new Set(${xs})]` }],
	["appendAll", { arity: 1, lower: (xs, a) => `[...(${xs}), ...(${a})]` }],
	["drop", { arity: 1, lower: (xs, a) => `(${xs}).slice(${a})` }],
	["findFirst", { arity: 1, lower: (xs, a) => `(${xs}).find(${a})` }]
])

/** The plain-JavaScript text of `op` over the array text `xs` with its further arguments' texts. */
const loweredOp = (op: string, xs: string, args: ReadonlyArray<string>): string | undefined => {
	const o = OPS.get(op)
	return o === undefined || args.length !== o.arity ? undefined : o.lower(xs, args[0] ?? "")
}

const lowering = (m: Module): Lowering => {
	const effect = new Set(
		[...m.imports].flatMap(([local, i]) => (i.specifier === "effect" && !i.typeOnly ? [local] : []))
	)
	const arr = [...m.imports].find(
		([, i]) => i.specifier === "effect" && i.imported === "Array"
	)?.[0]
	const option = [...m.imports].find(
		([, i]) => i.specifier === "effect" && i.imported === "Option"
	)?.[0]
	const pipeName = [...m.imports].find(
		([, i]) => i.specifier === "effect" && i.imported === "pipe"
	)?.[0]
	/** The Effect namespace member a call calls (`Arr.map`), as [namespace, member]. */
	const memberOf = (call: AstNode): readonly [string, string] | undefined => {
		const callee = call.type === "CallExpression" ? child(call, "callee") : undefined
		const ns = callee?.type === "MemberExpression" ? identName(child(callee, "object")) : undefined
		const member = callee === undefined ? undefined : memberName(callee)
		return ns === undefined || member === undefined ? undefined : [ns, member]
	}
	const text = (n: AstNode): string | undefined => {
		const lowered = call(n)
		if (lowered !== undefined || isEffectCall(n)) {
			return lowered
		}
		const ms = editsOf(m.text)
		const walk = (x: AstNode): boolean => {
			if (x !== n && isEffectCall(x)) {
				const t = call(x)
				if (t === undefined) {
					return false
				}
				ms.overwrite(x.start, x.end, t)
				return true
			}
			const id = x.type === "Identifier" ? identName(x) : undefined
			if (id !== undefined && effect.has(id) && isReference(x, m.parents)) {
				return false
			}
			return childrenOf(x).every(walk)
		}
		return walk(n) ? ms.slice(n.start, n.end) : undefined
	}
	const isEffectCall = (n: AstNode): boolean => {
		const callee = n.type === "CallExpression" ? child(n, "callee") : undefined
		const head = identName(callee) ?? memberOf(n)?.[0]
		return head !== undefined && effect.has(head)
	}
	/** A data-last step of a pipe applied to `xs`. */
	const step = (xs: string, f: AstNode): string | undefined => {
		const at = memberOf(f)
		const args = childList(f, "arguments")
		const texts = args.map(text)
		if (at === undefined || texts.some((t) => t === undefined)) {
			return undefined
		}
		const [ns, op] = at
		const [cases] = args
		if (ns === option && op === "match" && args.length === 1 && cases !== undefined) {
			const onNone = childList(cases, "properties").find(
				(p) => identName(child(p, "key")) === "onNone"
			)
			const onSome = childList(cases, "properties").find(
				(p) => identName(child(p, "key")) === "onSome"
			)
			const none = onNone === undefined ? undefined : child(onNone, "value")
			const some = onSome === undefined ? undefined : child(onSome, "value")
			const noneText = none === undefined ? undefined : text(none)
			const someText = some === undefined ? undefined : text(some)
			return noneText === undefined || someText === undefined
				? undefined
				: `((found) => (found === undefined ? (${noneText})() : (${someText})(found)))(${xs})`
		}
		return ns === arr && OPS.get(op)?.arity === args.length
			? loweredOp(
					op,
					xs,
					texts.flatMap((t) => (t === undefined ? [] : [t]))
				)
			: undefined
	}
	const call = (n: AstNode): string | undefined => {
		if (n.type !== "CallExpression") {
			return undefined
		}
		const args = childList(n, "arguments")
		if (identName(child(n, "callee")) === pipeName && pipeName !== undefined) {
			const [first, ...steps] = args
			let at = first === undefined ? undefined : text(first)
			for (const f of steps) {
				at = at === undefined ? undefined : step(at, f)
			}
			return at
		}
		const member = memberOf(n)
		if (member === undefined || member[0] !== arr) {
			return undefined
		}
		const [, op] = member
		const [first, ...rest] = args
		const xs = first === undefined ? undefined : text(first)
		const restTexts = rest.map(text)
		return xs === undefined ||
			OPS.get(op)?.arity !== rest.length ||
			restTexts.some((t) => t === undefined)
			? undefined
			: loweredOp(
					op,
					xs,
					restTexts.flatMap((t) => (t === undefined ? [] : [t]))
				)
	}
	return { effect, text }
}

/**
 * A Next module that stands for a v1 module (`--substitute`): a den flow's port, or the level a v1 flow level stood
 * over (Next describes a flow with its layer, so a level that only added den's graph is its base); each v1 name read
 * of it by the name it has there.
 */
export interface Substitute {
	readonly file: string
	readonly names: ReadonlyMap<string, string>
}

/** Splits the schema of every entry module, and of each module their schema reads, into its schema module. */
export const splitSchema = (
	trees: ReadonlyArray<ModuleTree>,
	entries: ReadonlyArray<string>,
	ported: (file: string) => boolean,
	configDir: string,
	substitutes: ReadonlyMap<string, Substitute>,
	root: Root
): Split => {
	const modules = new Map<string, Module>()
	for (const t of trees) {
		const m = moduleOf(t)
		if (m !== undefined) {
			modules.set(t.file, m)
		}
	}
	const gaps: Array<SplitGap> = []
	/** Whether a module is a v1 module the split takes from (not a Next schema module already). */
	const splits = (file: string): boolean =>
		modules.has(file) && ported(file) && !file.endsWith(".schema.ts")
	/** Each module's declarations moving to its schema module (by declaration), and why each impure one stays. */
	const moving = new Map<string, Set<Declared>>()
	const verdicts = new Map<Declared, string | true>()
	const lowerings = new Map<string, Lowering>()
	/** Each moving declaration's value as the schema module states it, where its Effect pipeline was lowered. */
	const loweredInits = new Map<Declared, string>()
	const lineOf = (m: Module, at: number): number => m.text.slice(0, at).split("\n").length

	/** Why a module's name cannot be read by a schema module, or true where it can (moving what it needs). */
	/**
	 * The names `take` is resolving, by module: an import cycle reaches one again and stops there, taken as the outer
	 * resolution decides (as takeDeclared marks a declaration taken before it reads what it names).
	 */
	const taking = new Set<string>()
	const take = (m: Module, name: string): string | true => {
		const key = `${m.file}\u0000${name}`
		if (taking.has(key)) {
			return true
		}
		taking.add(key)
		const v = takeOnce(m, name)
		taking.delete(key)
		return v
	}
	const takeOnce = (m: Module, name: string): string | true => {
		const declared = m.consts.get(name)
		if (declared !== undefined) {
			return takeDeclared(m, declared)
		}
		if (m.fixed.has(name)) {
			return `${name} is declared by a statement other than a const (${relative(process.cwd(), m.file)})`
		}
		const i = m.imports.get(name)
		if (i === undefined) {
			return GLOBALS.has(name) || name.startsWith("__v1_")
				? true
				: `${name} is no name of ${basename(m.file)}`
		}
		if (i.typeOnly || SCHEMA_IMPORTS.has(i.specifier)) {
			return true
		}
		const substitute = i.resolved === undefined ? undefined : substitutes.get(i.resolved)
		if (substitute !== undefined) {
			const target = modules.get(substitute.file)
			return target === undefined || !splits(target.file)
				? true
				: takeExport(target, substitute.names.get(i.imported) ?? i.imported)
		}
		const from = i.resolved === undefined ? undefined : modules.get(i.resolved)
		if (from === undefined) {
			return `${name} is imported from ${i.specifier} (in ${relative(configDir, m.file)}), no schema module`
		}
		if (!ported(from.file)) {
			return `${name} is imported from ${i.specifier}, a module not ported`
		}
		if (i.kind === "namespace") {
			const all = [...from.consts.keys()].map((n) => take(from, n))
			return all.find((v) => v !== true) ?? true
		}
		return i.kind === "default"
			? `${name} is ${i.specifier}'s default export`
			: takeExport(from, i.imported)
	}
	/** Why the name a module exports cannot be read by a schema module, or true where it can. */
	const takeExport = (m: Module, name: string): string | true => {
		const at = definer(m, name, new Set())
		return at === undefined
			? `${name} is no export of ${basename(m.file)}`
			: take(at.module, at.name)
	}
	/** Where the name a module exports is declared or imported: the module and its name there. */
	const definer = (
		m: Module,
		name: string,
		seen: ReadonlySet<string>
	): { readonly module: Module; readonly name: string } | undefined => {
		if (seen.has(m.file)) {
			return undefined
		}
		if (m.consts.has(name) || m.imports.has(name) || m.fixed.has(name)) {
			return { module: m, name }
		}
		const again = new Set([...seen, m.file])
		const r = m.reexports.get(name)
		const from = r?.resolved === undefined ? undefined : modules.get(r.resolved)
		if (r !== undefined && from !== undefined) {
			return definer(from, r.imported, again)
		}
		for (const star of m.stars) {
			const sm = modules.get(star)
			const found = sm === undefined ? undefined : definer(sm, name, again)
			if (found !== undefined) {
				return found
			}
		}
		return undefined
	}
	const takeDeclared = (m: Module, declared: Declared): string | true => {
		const had = verdicts.get(declared)
		if (had !== undefined) {
			return had
		}
		verdicts.set(declared, true)
		const init = declared.init
		if (init === undefined) {
			verdicts.set(declared, "a declaration of several declarators")
			return "a declaration of several declarators"
		}
		const lower = lowerings.get(m.file) ?? lowering(m)
		lowerings.set(m.file, lower)
		const free = [...freeNames(init, m.parents)]
		if (free.some((n) => lower.effect.has(n))) {
			const lowered = lower.text(init)
			if (lowered === undefined) {
				const v = `${free.find((n) => lower.effect.has(n)) ?? ""} is imported from effect (in ${relative(configDir, m.file)}) beyond the array pipeline a schema module lowers`
				verdicts.set(declared, v)
				return v
			}
			loweredInits.set(declared, lowered)
		}
		for (const n of free.filter((x) => !lower.effect.has(x))) {
			const v = take(m, n)
			if (v !== true) {
				verdicts.set(declared, v)
				return v
			}
		}
		const set = moving.get(m.file) ?? new Set()
		moving.set(m.file, set.add(declared))
		return true
	}

	for (const file of entries) {
		const m = modules.get(file)
		if (m === undefined) {
			continue
		}
		const g = [...m.imports].flatMap(([local, i]) =>
			SCHEMA_IMPORTS.has(i.specifier) && i.kind === "namespace" ? [local] : []
		)
		for (const declared of new Set(m.consts.values())) {
			const init = declared.init
			const builds =
				init !== undefined && [...freeNames(init, m.parents)].some((n) => g.includes(n))
			const v = takeDeclared(m, declared)
			if (v !== true && builds) {
				gaps.push({
					file,
					line: lineOf(m, declared.statement.start),
					name: declared.names.join(", "),
					cause: v
				})
			}
		}
	}
	/**
	 * A hand port reads the schema it imports from the modules the split writes: each name a substitute's module imports
	 * from a module that splits moves to that module's schema module, as an entry's would.
	 */
	const takeHandPortImports = (): void => {
		for (const sub of new Set([...substitutes.values()].map((x) => x.file))) {
			const m = modules.get(sub)
			for (const [local, i] of m === undefined ? [] : m.imports) {
				const from = i.resolved === undefined ? undefined : modules.get(i.resolved)
				if (from === undefined || !splits(from.file) || i.kind !== "named") {
					continue
				}
				const v = takeExport(from, i.imported)
				if (v !== true) {
					gaps.push({ file: sub, line: 1, name: local, cause: v })
				}
			}
		}
	}
	takeHandPortImports()

	/**
	 * A module that splits takes its policies with it: each exported const of `file` that lists the schema API's policies
	 * moves too, though no entry reads it (a login's policies, which the installation reads by its module's exports
	 * alone). Whether it took any.
	 */
	const takeExports = (file: string): boolean => {
		const m = modules.get(file)
		if (m === undefined || entries.includes(file)) {
			return false
		}
		const g = [...m.imports].flatMap(([local, i]) =>
			SCHEMA_IMPORTS.has(i.specifier) && i.kind === "namespace" ? [local] : []
		)
		let took = false
		for (const declared of new Set(m.consts.values())) {
			const init = declared.init
			const policies =
				init?.type === "ArrayExpression" &&
				childList(init, "elements").every((e) => {
					const callee = e.type === "CallExpression" ? child(e, "callee") : undefined
					return (
						g.includes(
							identName(callee === undefined ? undefined : child(callee, "object")) ?? ""
						) && POLICIES.has(memberName(callee) ?? "")
					)
				})
			if (
				!policies ||
				declared.statement.type !== "ExportNamedDeclaration" ||
				verdicts.has(declared)
			) {
				continue
			}
			const v = takeDeclared(m, declared)
			took = true
			if (v !== true) {
				gaps.push({
					file,
					line: lineOf(m, declared.statement.start),
					name: declared.names.join(", "),
					cause: v
				})
			}
		}
		return took
	}
	for (let grew = true; grew;) {
		grew = false
		for (const file of moving.keys()) {
			grew = takeExports(file) || grew
		}
	}

	/** A layer of the installation (a const built by `g.schema` or `g.layer`), by its module and name. */
	const layerKey = (file: string, name: string): string => `${file}\u0000${name}`
	/**
	 * Where a layer a module names as a base is declared: through its imports, a substitute standing for the v1 module it
	 * names (a den flow's port), and a schema module the split writes read as the module it splits.
	 */
	const baseAt = (
		m: Module,
		name: string,
		depth: number
	): { readonly module: Module; readonly name: string } | undefined => {
		const i = m.imports.get(name)
		if (m.consts.has(name) || i?.resolved === undefined || depth > 16) {
			return m.consts.has(name) ? { module: m, name } : undefined
		}
		const substitute = substitutes.get(i.resolved)
		const file = substitute?.file ?? i.resolved
		const named = substitute?.names.get(i.imported) ?? i.imported
		const from = modules.get(file) ?? modules.get(file.replace(SCHEMA_SUFFIX, ".ts"))
		return from === undefined ? undefined : baseAt(from, named, depth + 1)
	}
	/**
	 * The history's root module: its one export, the root layer over every top layer of the installation (each layer no
	 * other layer of it names as a base), so the installation is that one schema (ROOT-CUT); none where the one top layer
	 * is the root already.
	 */
	const rootModule = (file: string): string | undefined => {
		if ([...substitutes.values()].some((sub) => sub.file === file)) {
			return undefined
		}
		const layers = new Map<
			string,
			{ readonly file: string; readonly name: string; readonly named: string | undefined }
		>()
		const bases = new Set<string>()
		const candidates = [
			...[...moving].flatMap(([f, set]) => [...set].map((d) => [f, d] as const)),
			...[...substitutes.values()].flatMap((sub) =>
				[...(modules.get(sub.file)?.consts.values() ?? [])].map((d) => [sub.file, d] as const)
			)
		]
		for (const [f, d] of candidates) {
			const m = modules.get(f)
			const init = d.init
			const callee = init?.type === "CallExpression" ? child(init, "callee") : undefined
			const kind = memberName(callee)
			const ns = identName(callee === undefined ? undefined : child(callee, "object"))
			const g = m === undefined ? undefined : m.imports.get(ns ?? "")
			const [name] = d.names
			if (
				m === undefined ||
				init === undefined ||
				name === undefined ||
				g === undefined ||
				!SCHEMA_IMPORTS.has(g.specifier) ||
				(kind !== "schema" && kind !== "layer")
			) {
				continue
			}
			layers.set(layerKey(f, name), {
				file: f,
				name,
				named: stringValue(childList(init, "arguments")[kind === "layer" ? 0 : 0])
			})
			const listedBases = kind === "layer" ? childList(init, "arguments")[1] : undefined
			for (const b of listedBases === undefined ? [] : childList(listedBases, "elements")) {
				const at = baseAt(m, identName(b) ?? "", 0)
				if (at !== undefined) {
					bases.add(layerKey(at.module.file, at.name))
				}
			}
		}
		const tops = [...layers]
			.filter(([k]) => !bases.has(k))
			.map(([, l]) => l)
			.toSorted((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
		if (tops.length === 0 || (tops.length === 1 && tops[0]?.named === root)) {
			return undefined
		}
		const imports = tops.map((t) => {
			const target = t.file.endsWith(".schema.ts") ? t.file : schemaFile(t.file)
			return `import { ${t.name} } from ${tsString(specifierOfFile(file, target))}`
		})
		return [
			"/**",
			` * The ${root} history's one root schema: the layer over every top layer of its installation, which the installation is.`,
			" */",
			"",
			`import * as g from "@bjornpagen/grizzle/schema"`,
			...imports,
			"",
			`export const ${root} = g.layer(${tsString(root)}, [${tops.map((t) => t.name).join(", ")}], [], [])`,
			""
		].join("\n")
	}

	const texts = new Map<string, string>()
	const manifests = new Map<string, { [member: string]: Json }>()
	/**
	 * A `#` specifier of `target`'s package, with the package's `imports` entry that maps it to `target` added where no
	 * entry (exact or a `*` pattern) maps it already: the specifier and its map from one source.
	 */
	const importsEntry = (specifier: string, target: string): string => {
		const pkg = packageOf(target)
		if (pkg === undefined) {
			return specifier
		}
		const manifest =
			manifests.get(pkg.manifest) ?? membersOf(jsonValue(readFileSync(pkg.manifest, "utf8")))
		manifests.set(pkg.manifest, manifest)
		const imports = membersOf(manifest["imports"])
		const mapped = Object.keys(imports).some((k) => {
			const [pre, post] = k.split("*")
			return (
				k === specifier ||
				(post !== undefined &&
					pre !== undefined &&
					specifier.startsWith(pre) &&
					specifier.endsWith(post))
			)
		})
		if (!mapped) {
			manifest["imports"] = { ...imports, [specifier]: `./${relative(pkg.root, target)}` }
		}
		return specifier
	}

	/** The specifier a schema module imports `from`'s schema module by, as `i` named `from`. */
	const schemaSpecifier = (i: Imported, from: string): string => {
		const s = i.specifier
		if (NAMES_SCHEMA.test(s)) {
			return s
		}
		if (s.startsWith(".")) {
			return s.endsWith(".ts") ? `${s.slice(0, -".ts".length)}.schema.ts` : `${s}.schema`
		}
		if (s.startsWith("#")) {
			return importsEntry(
				s.endsWith(".ts") ? `${s.slice(0, -".ts".length)}.schema.ts` : `${s}.schema`,
				schemaFile(from)
			)
		}
		const pkg = packageOf(from)
		if (pkg === undefined) {
			return s
		}
		const manifest =
			manifests.get(pkg.manifest) ?? membersOf(jsonValue(readFileSync(pkg.manifest, "utf8")))
		manifests.set(pkg.manifest, manifest)
		const name = manifest["name"]
		if (typeof name !== "string") {
			return s
		}
		const sub = s.slice(name.length)
		const subpath =
			sub === ""
				? "./schema"
				: sub.endsWith(".ts")
					? `.${sub.slice(0, -".ts".length)}.schema.ts`
					: `.${sub}.schema`
		const exportsOf = manifest["exports"]
		const exported = membersOf(exportsOf)
		const wildcard = Object.keys(exported).some((k) => {
			const [pre, post] = k.split("*")
			return (
				post !== undefined && pre !== undefined && subpath.startsWith(pre) && subpath.endsWith(post)
			)
		})
		if (!wildcard && exported[subpath] === undefined) {
			manifest["exports"] = { ...exported, [subpath]: `./${relative(pkg.root, schemaFile(from))}` }
		}
		return `${name}${subpath.slice(1)}`
	}

	/** A schema module as the configuration lists it: its path inside configDir, or its package's specifier. */
	const listing = (file: string): string => {
		const inside = relative(configDir, file)
		return inside.startsWith("..") ? packageSpecifierOf(file) : inside
	}

	/** The specifier another package reads `file` by: its package's name and an `exports` entry, added where none is. */
	const packageSpecifierOf = (file: string): string => {
		const pkg = packageOf(file)
		if (pkg === undefined) {
			return file
		}
		const manifest =
			manifests.get(pkg.manifest) ?? membersOf(jsonValue(readFileSync(pkg.manifest, "utf8")))
		manifests.set(pkg.manifest, manifest)
		const name = manifest["name"]
		if (typeof name !== "string") {
			return file
		}
		const target = `./${relative(pkg.root, file)}`
		const exportsOf = manifest["exports"]
		const exported = membersOf(exportsOf)
		const explicit = Object.entries(exported).find(([, v]) => v === target)
		if (explicit !== undefined) {
			return `${name}${explicit[0].slice(1)}`
		}
		for (const [k, v] of Object.entries(exported)) {
			const [pre, post] = k.split("*")
			const [vpre, vpost] = typeof v === "string" ? v.split("*") : []
			if (
				post !== undefined &&
				pre !== undefined &&
				vpre !== undefined &&
				vpost !== undefined &&
				target.startsWith(vpre) &&
				target.endsWith(vpost)
			) {
				return `${name}${pre.slice(1)}${target.slice(vpre.length, target.length - vpost.length)}${post}`
			}
		}
		const original = Object.entries(exported).find(
			([, v]) => v === target.replace(SCHEMA_SUFFIX, ".ts")
		)
		const sub =
			original === undefined
				? `./${relative(join(pkg.root, "src"), file).replace(TS_SUFFIX, "")}`
				: original[0] === "."
					? "./schema"
					: original[0].endsWith(".ts")
						? `${original[0].slice(0, -".ts".length)}.schema.ts`
						: `${original[0]}.schema`
		manifest["exports"] = { ...exported, [sub]: target }
		return `${name}${sub.slice(1)}`
	}

	/** Where a module's export is declared as a const, past every re-export and import: its module and name. */
	const declaredAt = (
		m: Module,
		name: string
	): { readonly module: Module; readonly name: string } | undefined => {
		let at = definer(m, name, new Set())
		for (
			let hops = 0;
			at !== undefined && !at.module.consts.has(at.name) && hops < modules.size;
			hops++
		) {
			const i = at.module.imports.get(at.name)
			const from = i?.resolved === undefined ? undefined : modules.get(i.resolved)
			at = i === undefined || from === undefined ? undefined : definer(from, i.imported, new Set())
		}
		return at
	}
	/** The specifier `importer` reads `target` by: relative within one package, else the package's. */
	const specifierOfFile = (importer: string, target: string): string => {
		const local =
			packageOf(importer)?.root === packageOf(target)?.root
				? localSpecifier(importer, target)
				: undefined
		return local ?? packageSpecifierOf(target)
	}
	/** Whether a relative specifier of `importer` crosses into another package. */
	const crossesPackage = (importer: string, i: Imported): boolean =>
		i.specifier.startsWith(".") &&
		i.resolved !== undefined &&
		packageOf(importer)?.root !== packageOf(i.resolved)?.root

	for (const [file, set] of moving) {
		const m = modules.get(file)
		if (m === undefined) {
			continue
		}
		const statements = childList(m.tree, "body").filter((s) =>
			[...set].some((d) => d.statement === s)
		)
		const texts0 = statements.map((s) => {
			const doc: unknown = Reflect.get(s, "docStart")
			const start = typeof doc === "number" ? doc : s.start
			const declared = [...set].find((d) => d.statement === s)
			const lowered = declared === undefined ? undefined : loweredInits.get(declared)
			const init = declared?.init
			const own =
				lowered === undefined || init === undefined
					? m.text.slice(s.start, s.end)
					: `${m.text.slice(s.start, init.start)}${lowered}${m.text.slice(init.end, s.end)}`
			return `${m.text.slice(start, s.start)}${s.type === "ExportNamedDeclaration" ? "" : "export "}${own}`
		})
		const moved = new Set([...set].flatMap((d) => d.names))
		const body = texts0.join("\n\n")
		const runtime = new Set(
			[...set].flatMap((d) =>
				d.init === undefined
					? []
					: [...freeNames(d.init, m.parents)].filter(
							(n) => !(lowerings.get(m.file)?.effect.has(n) ?? false)
						)
			)
		)
		const lines: Array<string> = []
		const bySpecifier = new Map<
			string,
			{ named: Array<string>; types: Array<string>; ns: string | undefined }
		>()
		for (const [local, i] of m.imports) {
			if (!WORD(local).test(body)) {
				continue
			}
			const atRun = runtime.has(local) && !i.typeOnly
			const from = i.resolved === undefined ? undefined : modules.get(i.resolved)
			const substitute = i.resolved === undefined ? undefined : substitutes.get(i.resolved)
			const def =
				from === undefined || i.kind !== "named" ? undefined : declaredAt(from, i.imported)
			const through = def !== undefined && from !== undefined && def.module.file !== from.file
			const substituted =
				substitute === undefined
					? undefined
					: splits(substitute.file)
						? schemaFile(substitute.file)
						: substitute.file
			const specifier =
				atRun && substituted !== undefined
					? specifierOfFile(file, substituted)
					: !atRun || SCHEMA_IMPORTS.has(i.specifier) || from === undefined
						? crossesPackage(file, i) && i.resolved !== undefined
							? specifierOfFile(file, i.resolved)
							: i.specifier
						: through
							? specifierOfFile(file, schemaFile(def.module.file))
							: crossesPackage(file, i)
								? specifierOfFile(file, schemaFile(from.file))
								: schemaSpecifier(i, from.file)
			const importedName =
				atRun && substitute !== undefined
					? (substitute.names.get(i.imported) ?? i.imported)
					: atRun && through
						? def.name
						: i.imported
			const entry = bySpecifier.get(specifier) ?? { named: [], types: [], ns: undefined }
			bySpecifier.set(specifier, entry)
			const spec = importedName === local ? local : `${importedName} as ${local}`
			if (i.kind === "namespace") {
				lines.push(`import ${atRun ? "" : "type "}* as ${local} from ${tsString(specifier)}`)
			} else if (i.kind === "default") {
				lines.push(`import ${atRun ? "" : "type "}${local} from ${tsString(specifier)}`)
			} else if (atRun) {
				entry.named.push(spec)
			} else {
				entry.types.push(spec)
			}
		}
		for (const [specifier, e] of bySpecifier) {
			if (e.named.length > 0) {
				lines.push(`import { ${e.named.join(", ")} } from ${tsString(specifier)}`)
			}
			if (e.types.length > 0) {
				lines.push(`import type { ${e.types.join(", ")} } from ${tsString(specifier)}`)
			}
		}
		const stays = [...m.consts.keys(), ...m.fixed].filter(
			(n) => !moved.has(n) && WORD(n).test(body)
		)
		if (stays.length > 0) {
			lines.push(
				`import type { ${stays.join(", ")} } from ${tsString(localSpecifier(schemaFile(file), file) ?? specifierOfFile(schemaFile(file), file))}`
			)
		}
		texts.set(schemaFile(file), `${lines.join("\n")}\n\n${body}\n`)

		const ms = editsOf(m.text)
		const exportAt: Array<number> = []
		for (const stmt of childList(m.tree, "body")) {
			const first = childrenOf(stmt).find((c) => c.type === "Identifier")
			const name = stmt.type === "ExportNamedDeclaration" ? undefined : identName(first)
			const local =
				stmt.type === "VariableDeclaration"
					? childList(stmt, "declarations").flatMap((d) => patternNames(child(d, "id")))
					: name === undefined
						? []
						: [name]
			if (
				local.some((n) => stays.includes(n)) &&
				!statements.includes(stmt) &&
				stmt.type !== "ImportDeclaration" &&
				!m.text.startsWith("export", stmt.start)
			) {
				exportAt.push(stmt.start)
			}
		}
		for (const s of statements) {
			const doc: unknown = Reflect.get(s, "docStart")
			ms.remove(typeof doc === "number" ? doc : s.start, s.end)
		}
		const kept = childList(m.tree, "body").filter(
			(x) => x.type !== "ImportDeclaration" && !statements.includes(x)
		)
		const rest = kept.map((x) => m.text.slice(x.start, x.end)).join("\n")
		const used = [...moved].filter((n) => WORD(n).test(rest))
		for (const decl of childList(m.tree, "body").filter((x) => x.type === "ImportDeclaration")) {
			const specifiers = childList(decl, "specifiers")
			const live = specifiers.filter((x) => WORD(identName(child(x, "local")) ?? "").test(rest))
			if (specifiers.length === 0 || live.length === specifiers.length) {
				continue
			}
			const source = m.text.slice(
				child(decl, "source")?.start ?? decl.end,
				child(decl, "source")?.end ?? decl.end
			)
			const typeOnly = Reflect.get(decl, "typeOnly") === true
			const local = (x: AstNode): string => identName(child(x, "local")) ?? ""
			const named = live
				.filter((x) => x.type === "ImportSpecifier")
				.map((x) => {
					const imported = identName(child(x, "imported")) ?? local(x)
					return `${Reflect.get(x, "typeOnly") === true ? "type " : ""}${imported === local(x) ? imported : `${imported} as ${local(x)}`}`
				})
			const head = [
				...live.filter((x) => x.type === "ImportDefaultSpecifier").map(local),
				...live.filter((x) => x.type === "ImportNamespaceSpecifier").map((x) => `* as ${local(x)}`),
				...(named.length > 0 ? [`{ ${named.join(", ")} }`] : [])
			]
			ms.overwrite(
				decl.start,
				decl.end,
				head.length === 0
					? ""
					: `import ${typeOnly ? "type " : ""}${head.join(", ")} from ${source}`
			)
		}
		const split = tsString(
			localSpecifier(file, schemaFile(file)) ?? specifierOfFile(file, schemaFile(file))
		)
		const lines0 = [
			...(used.length > 0 ? [`import { ${used.join(", ")} } from ${split}`] : []),
			`export * from ${split}`
		]
		const first = kept[0]
		const doc: unknown = first === undefined ? undefined : Reflect.get(first, "docStart")
		const at = first === undefined ? m.text.length : typeof doc === "number" ? doc : first.start
		ms.appendLeft(at, first === undefined ? `\n${lines0.join("\n")}\n` : `${lines0.join("\n")}\n\n`)
		for (const e of exportAt) {
			ms.appendLeft(e, "export ")
		}
		texts.set(file, ms.toString())
	}
	const rootFile = join(configDir, "src", `${root}.schema.ts`)
	const rootText = rootModule(rootFile)
	packageSpecifierOf(rootFile)
	if (rootText !== undefined) {
		texts.set(rootFile, rootText)
	}
	const listed = [
		...(rootText === undefined ? [] : [listing(rootFile)]),
		...[...moving.keys()].map((f) => listing(schemaFile(f))),
		...[...substitutes.values()].flatMap((s) => (splits(s.file) ? [] : [listing(s.file)]))
	]
		.filter((m, i, all) => all.indexOf(m) === i)
		.toSorted()
	for (const [path, manifest] of manifests) {
		texts.set(path, jsonFileText(manifest))
	}
	return { texts, gaps, modules: listed }
}
